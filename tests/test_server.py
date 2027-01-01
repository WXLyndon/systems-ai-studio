import http.client
import json
import os
import sqlite3
import tempfile
import threading
import unittest
from contextlib import closing
from pathlib import Path
from unittest.mock import patch

from backend import catalog, server, tutor

from backend.server import Journal, MAX_BYTES, create_server


def study(note="test"):
    return {
        "lesson": 2, "language": "split", "tab": "concepts",
        "entries": {
            "1": {"watched": True},
            "2": {"note": note, "watched": True, "answer": 0},
        },
    }


class JournalTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.path = Path(folder.name) / "local" / "test.sqlite"
        self.server = create_server(0, self.path)
        worker = threading.Thread(target=self.server.serve_forever, args=(0.02,))
        worker.start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(worker.join)
        self.addCleanup(self.server.shutdown)
        self.instance = self.server.instance

    def read_instance(self):
        with closing(http.client.HTTPConnection(*self.server.server_address, timeout=3)) as conn:
            conn.request("GET", "/api/journal")
            response = conn.getresponse()
            self.assertEqual(response.status, 200)
            response.read()
            instance = response.getheader("X-Studio-Instance")
            self.assertTrue(instance)
            return instance

    def request(self, url="/api/journal", payload=None, headers=None):
        connection = http.client.HTTPConnection(*self.server.server_address, timeout=3)
        self.addCleanup(connection.close)
        method = "GET" if payload is None else "PUT"
        connection.request(method, url, payload, headers or {})
        response = connection.getresponse()
        body = response.read()
        return response.status, json.loads(body) if response.getheader("Content-Type") == "application/json" else body

    def put(self, data, revision=0, *, instance=None):
        payload = json.dumps({"revision": revision, "state": data}, ensure_ascii=False, separators=(",", ":"))
        return self.request(payload=payload.encode(), headers={"Content-Type": "application/json",
                            "X-Studio-Instance": instance or self.instance})

    def preview(self, data, origin=True, mime="application/json"):
        connection = http.client.HTTPConnection(*self.server.server_address, timeout=3)
        self.addCleanup(connection.close)
        headers = {"Content-Type": mime}
        if origin:
            headers["Origin"] = f"http://127.0.0.1:{self.server.server_port}"
        body = data if isinstance(data, bytes) else json.dumps(data).encode()
        connection.request("POST", "/api/journal/preview", body, headers)
        response = connection.getresponse()
        return response.status, json.loads(response.read())

    def test_preview_normalizes_original_without_writing_then_uses_revision(self):
        self.put(study("local"))
        original = {**study(), "lesson": 9, "entries": {
            "０２": {"note": "恢复", "l2Answers": {}, "chapters": {"legacy": True}},
            "9": {"note": "archive", "l9Section": 5}, "6": {"torchKnown": [0, 4]},
        }}
        status, preview = self.preview(original)
        self.assertEqual(status, 200)
        self.assertEqual(preview["recoveredLesson"], 9)
        self.assertTrue(preview["normalized"])
        data = preview["state"]
        self.assertEqual(data["lesson"], catalog.DEFAULT_LESSON)
        self.assertEqual(data["entries"]["2"], original["entries"]["０２"])
        self.assertEqual(data["entries"]["9"], original["entries"]["9"])
        self.assertEqual(self.request()[1], {"revision": 1, "state": study("local")})
        self.assertEqual(self.put(data, 0)[0], 409)
        self.assertEqual(self.put(data, 1)[0], 200)
        self.assertEqual(self.request()[1], {"revision": 2, "state": data})
        self.assertEqual(self.preview(data)[1], {"state": data, "normalized": False})

    def test_learning_path_preview_roundtrip_and_invalid_positions_are_atomic(self):
        old = study("before")
        self.assertEqual(self.put(old)[0], 200)
        path = {"lessons": {"1": {"tab": "review", "review": 4, "revisit": [0, 4]},
                            "2": {"tab": "concepts", "sections": [0, 9], "quiz": 8, "recap": True},
                            "6": {"torchExtended": False, "torchOther": 6},
                            "11": {"tinyOther": 7},
                            "12": {"tab": "visualizer"}}, "returnTo": 1}
        new = {**old, "learningPath": path, "tab": "assignment"}
        new["entries"] = {**old["entries"], "2": {**old["entries"]["2"], "foundationsOpen": True,
                                                   "l2Section": 6, "foundationsSection": 4}}
        self.assertEqual(self.preview(new)[1]["state"], new)
        self.assertEqual(self.put(new, 1)[0], 200)
        for invalid in [None, [], {}, {"lessons": []}, {"lessons": {"01": {}}},
                        {"lessons": {"9": {}}}, {**path, "returnTo": True}, {**path, "returnTo": 10},
                        {"lessons": {"13": {"sections": [0]}}},
                        {"lessons": {"5": {"torchOther": 2}}},
                        {"lessons": {"6": {"tinyOther": 3}}},
                        *({"lessons": {"11": {"tinyOther": value}}} for value in [-1, 8, True, "4"]),
                        *({"lessons": {"6": item}} for item in [
                            {"torchExtended": 1}, {"torchOther": -1}, {"torchOther": True},
                            {"torchOther": 7}, {"torchExtended": True, "torchOther": 4}]),
                        *({"lessons": {"1": item}} for item in [
                            None, {"tab": "unknown"}, {"sections": [0, 0]}, {"sections": [[1]]},
                            {"sections": [-1]}, {"sections": [5]}, {"sections": [True]},
                            {"revisit": [5]}, {"revisit": [0, 0]}, {"revisit": [False]},
                            {"revisit": {}}, {"revisit": [[1]]}, {"quiz": 5}, {"review": -1}, {"review": False}, {"recap": 1}])]:
            with self.subTest(invalid=invalid):
                bad = {**new, "learningPath": invalid}
                self.assertEqual(self.preview(bad)[0], 400)
                self.assertEqual(self.put(bad, 2)[0], 400)
        self.assertEqual(self.request()[1], {"revision": 2, "state": new})
        self.assertEqual(self.put(self.preview(old)[1]["state"], 2)[0], 200)
        self.assertEqual(self.request()[1]["state"], old)

    def test_preview_rejects_duplicate_and_invalid_imports_without_side_effects(self):
        self.put(study("keep"))
        for entries in ({"2": {}, "02": {}}, {"²": {}, "０２": {}}):
            self.assertEqual(self.preview({**study(), "entries": entries}), (400, "duplicate"))
        duplicate = json.dumps(study()).replace('"note":', '"note":"first","note":').encode()
        self.assertEqual(self.preview(duplicate), (400, "duplicate"))
        for data in (None, [], b'bad', b'\xff', study(1), {**study(), "lesson": True},
                     {**study(), "course": "other"}, {**study(), "tab": []},
                     {**study(), "entries": {"8": {"l8Known": [1, 1]}}},
                     {**study(), "entries": {"2": {"l2Section": 10}}},
                     {**study(), "entries": {"02": {"answer": 3}}},
                     {**study(), "entries": {"foo": {}}}, study("\ud800")):
            with self.subTest(kind=type(data).__name__):
                self.assertEqual(self.preview(data)[0], 400)
        self.assertEqual(self.preview(study(), origin=False)[0], 403)
        self.assertEqual(self.preview(study(), mime="text/plain")[0], 415)
        with patch.object(server, "MAX_BYTES", 64):
            self.assertEqual(self.preview(study())[0], 413)
        self.assertEqual(self.request()[1], {"revision": 1, "state": study("keep")})

    def test_first_open_save_and_reopen(self):
        self.assertEqual(self.request(), (200, {"revision": 0, "state": None}))
        first = study("笔记\n第二行 🧠 <script>test</script>")
        self.assertEqual(self.put(first), (200, {"revision": 1}))
        self.assertEqual(Journal(self.path).read(), {"state": first, "revision": 1})
        second = study("")
        second["tab"] = "quiz"
        self.assertEqual(self.put(second, 1), (200, {"revision": 2}))
        self.assertEqual(self.request()[1], {"state": second, "revision": 2})

    def test_old_window_cannot_replace_new_notes(self):
        first = study("newest note")
        self.assertEqual(self.put(first)[0], 200)
        self.assertEqual(self.put(study("stale note"))[0], 409)
        self.assertEqual(self.request()[1]["state"], first)

    def test_instance_is_required_and_expires_even_at_same_path_and_revision(self):
        self.assertEqual(self.read_instance(), self.instance)
        self.assertEqual(self.put(study("keep"))[0], 200)
        payload = json.dumps({"revision": 1, "state": study("old client")})
        self.assertEqual(self.request(payload=payload, headers={"Content-Type":"application/json"})[0], 409)
        for path in (self.path, self.path.with_name("other.sqlite")):
            with create_server(0, path) as other:
                if path != self.path:
                    self.assertTrue(other.journal.save(0, study("other")))
                self.assertEqual(other.journal.read()["revision"], 1)
                self.assertNotEqual(other.instance, self.instance)
                self.assertEqual(self.put(study("stale"), 1, instance=other.instance)[0], 409)
                self.assertEqual(self.put({}, 1, instance=other.instance)[0], 409)
                self.assertEqual(self.put({}, 1)[0], 400)
        self.assertEqual(self.request()[1], {"revision": 1, "state": study("keep")})

    def test_course_and_numeric_boundaries_are_shared_by_preview_and_save(self):
        safe = {**study(), "course": catalog.course["course"]}
        safe["entries"]["2"]["chapters"] = {"old": [2**53-1, -(2**53-1), 0.25]}
        self.assertEqual(self.put(self.preview(safe)[1]["state"])[0], 200)
        for bad in [{**study(), "course": course} for course in (None, "", "other")] + [
            {**study(), "entries": {"2": {"chapters": {"ids": [n]}}}}
            for n in (2**53, -(2**53+1), 1e30, float("inf"), float("nan"))
        ]:
            self.assertEqual(self.preview(bad), (400, "invalid" if "course" in bad else "number"))
            self.assertEqual(self.put(bad, 1)[0], 400)
        self.assertEqual(self.request()[1], {"revision": 1, "state": safe})

    def test_incompatible_old_records_offer_original_text_and_block_overwrites(self):
        for reason, record in [("course", {**study(), "course": "other"}),
                               ("number", {**study(), "entries": {"02": {"chapters": [2**53+1]}}})]:
            raw = json.dumps(record, indent=2)
            with closing(sqlite3.connect(self.path)) as db, db:
                db.execute("UPDATE journal SET data=? WHERE id=1", (raw,))
            self.assertEqual(self.request(), (200, {"revision": 0, "readOnly": reason, "original": raw}))
            self.assertEqual(self.put(study())[0], 409)
            self.assertEqual(self.request()[1]["original"], raw)

    def test_backup_limit_is_independent_of_revision_envelope(self):
        def encode(data):
            return json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode()

        room = MAX_BYTES - len(encode(study("笔记")))
        for revision, margin in [(0, 23), (9, 0), (10, 0)]:
            with closing(sqlite3.connect(self.path)) as db, db:
                db.execute("UPDATE journal SET revision=?", (revision,))
            data = study("笔记" + "x"*(room-margin))
            self.assertEqual(len(encode(data)), MAX_BYTES-margin)
            self.assertEqual(self.put(data, revision)[0], 200)
            backup = encode(self.request()[1]["state"])
            self.assertEqual(self.preview(backup), (200, {"state": data, "normalized": False}))
        oversized = study("笔记" + "x"*(room+1))
        self.assertEqual(self.put(oversized, 11)[0], 413)
        # The server rejects oversized uploads before reading any body. Do not
        # race the connection close by sending two megabytes after the headers.
        with closing(http.client.HTTPConnection(*self.server.server_address, timeout=3)) as conn:
            conn.request("POST", "/api/journal/preview", headers={
                "Origin": f"http://127.0.0.1:{self.server.server_port}",
                "Content-Type": "application/json", "Content-Length": str(len(encode(oversized))),
            })
            self.assertEqual(conn.getresponse().status, 413)
        self.assertEqual(self.request()[1]["revision"], 11)

    def test_browser_float_sizes_match_for_backup_preview_and_save(self):
        def backup(numbers, margin):
            # These literals are the original UTF-8 bytes, before Python formats floats.
            raw = ('{"lesson":2,"tab":"concepts","language":"zh","entries":{"2":'
                   '{"chapters":{"weights":[' + numbers + ']},"note":"笔记"}}}').encode()
            return raw.replace("笔记".encode(), "笔记".encode() + b"x"*(MAX_BYTES-margin-len(raw)))

        def put_bytes(raw, revision):
            payload = b'{"revision":' + str(revision).encode() + b',"state":' + raw + b'}'
            return self.request(payload=payload, headers={"Content-Type":"application/json",
                                "X-Studio-Instance":self.instance})[0]

        # Python writes 1e-07. A browser can save these weights even at the exact limit.
        compact = backup(",".join(["1e-7"]*32), 23)
        self.assertEqual(self.preview(compact)[0], 200)
        self.assertEqual(put_bytes(compact, 0), 200)
        self.assertEqual(put_bytes(compact.replace(b'"zh"', b'"en"'), 1), 200)
        exact = backup(",".join(["-1e-7","1e-8","5e-324","0.000001","-0.000012345"]*10), 0)
        self.assertEqual(self.preview(exact)[0], 200)
        self.assertEqual(put_bytes(exact, 2), 200)
        self.assertEqual(put_bytes(exact.replace(b'xx"', b'xxx"'), 3), 413)
        # A short input can grow when JSON.stringify expands 1e-6 to 0.000001.
        self.assertEqual(self.preview(backup(",".join(["1e-6"]*20), 45)), (413, "size"))
        # Dropping .0, the sign of zero, or the optional course marker can offset that growth.
        self.assertEqual(self.preview(backup("-0.0,1.0,1e-6", 0))[0], 200)
        course = b'"course":"cs231n",'
        with_course = b'{' + course + backup("1e-6", len(course))[1:]
        self.assertEqual(self.preview(with_course)[0], 200)
        self.assertEqual(self.request()[1]["revision"], 3)

    def test_catalog_limits_agree_for_journal_and_tutor(self):
        for lesson in catalog.LESSONS:
            self.assertTrue(tutor.valid_lesson(lesson))
            self.assertTrue(server.valid_state({**study(), "lesson": lesson}))
        for key, spec in catalog.course["chapters"].items():
            size = spec["size"]
            for suffix, good, bad in [
                ("Section", size-1, size), ("Known", [size-1], [size]),
                ("Answers", {str(size-1): 0}, {str(size): 0}),
            ]:
                with self.subTest(chapter=key, field=suffix):
                    state = study()
                    record = state["entries"].setdefault(str(spec["lesson"]), {})
                    record[key+suffix] = good
                    self.assertTrue(server.valid_state(state))
                    record[key+suffix] = bad
                    self.assertFalse(server.valid_state(state))

    def test_l1_upgrade_preserves_the_old_answer_and_neighboring_notes(self):
        data = study("next lesson")
        data["lesson"] = 1
        data["entries"]["1"].update(answer=1, note="RGB")
        self.assertEqual(self.put(data)[0], 200)
        data["entries"]["1"].update(l1Section=4, l1Answers={"0": 1, "4": 2}, l1Known=[0, 4])
        self.assertEqual(self.put(data, 1)[0], 200)
        for field, value in [("l1Section", 5), ("l1Answers", {"5": 0}), ("l1Known", [0, 0])]:
            invalid = self.request()[1]["state"]
            invalid["entries"]["1"][field] = value
            self.assertEqual(self.put(invalid, 2)[0], 400)
        self.assertEqual(Journal(self.path).read(), {"state": data, "revision": 2})

    def test_l2_upgrade_preserves_notes_and_l4(self):
        state = study("my notes")
        state["entries"]["4"] = {"l4Known": [7], "l4Answers": {"2": 1}}
        self.assertEqual(self.put(state)[0], 200)
        state["entries"]["2"].update(l2Section=9, l2Known=[0, 9], l2Answers={"0": 0, "9": 2})
        self.assertEqual(self.put(state, 1)[0], 200)
        for field, value in [
            ("l2Section", 10), ("l2Section", True), ("l2Section", -1),
            ("l2Known", [False]), ("l2Known", [0, 0]), ("l2Known", [10]),
            ("l2Answers", {"10": 0}), ("l2Answers", {"1": -1}), ("l2Answers", {"1": True}),
            ("l2Answers", {"01": 1}), ("l2Answers", []),
        ]:
            with self.subTest(field=field, value=value):
                bad = self.request()[1]["state"]
                bad["entries"]["2"][field] = value
                self.assertEqual(self.put(bad, 2)[0], 400)
        self.assertEqual(Journal(self.path).read(), {"state": state, "revision": 2})

    def test_l3_upgrade_keeps_both_neighboring_chapters(self):
        state = study("L2 notes")
        state["lesson"] = 3
        state["entries"]["2"].update(l2Section=9, l2Known=[9], l2Answers={"0": 1})
        state["entries"]["3"] = {"answer": 2, "note": "L3 notes", "watched": False}
        state["entries"]["4"] = {"l4Section": 7, "l4Known": [6, 7], "l4Answers": {"7": 0}}
        self.assertEqual(self.put(state)[0], 200)
        state["entries"]["3"].update(l3Section=9, l3Known=[0, 9], l3Answers={"0": 2, "9": 1})
        self.assertEqual(self.put(state, 1)[0], 200)
        for field, value in [
            ("l3Section", 10), ("l3Section", -1), ("l3Section", False),
            ("l3Known", [0, 0]), ("l3Known", [True]), ("l3Known", [10]),
            ("l3Answers", {"10": 1}), ("l3Answers", {"0": 3}),
            ("l3Answers", {"1": False}), ("l3Answers", {"01": 0}),
        ]:
            with self.subTest(field=field, value=value):
                bad = self.request()[1]["state"]
                bad["entries"]["3"][field] = value
                self.assertEqual(self.put(bad, 2)[0], 400)
        self.assertEqual(Journal(self.path).read(), {"state": state, "revision": 2})

    def test_l4_preserves_legacy_answers_and_rejects_invalid_updates(self):
        legacy = study()
        legacy["lesson"] = 4
        legacy["entries"]["4"] = {"answer": 0, "note": "链式法则"}
        self.assertEqual(self.put(legacy)[0], 200)
        upgraded = self.request()[1]["state"]
        upgraded["entries"]["4"].update(l4Section=7, l4Known=[7, 2], l4Answers={"0": 0, "7": 1})
        self.assertEqual(self.put(upgraded, 1)[0], 200)
        for field, value in [
            ("l4Section", -1), ("l4Section", 8), ("l4Section", False),
            ("l4Known", [1, 1]), ("l4Known", [8]), ("l4Known", "1"),
            ("l4Answers", {"1": True}), ("l4Answers", {"8": 0}), ("l4Answers", {"0": 3}),
        ]:
            with self.subTest(field=field, value=value):
                bad = self.request()[1]["state"]
                bad["entries"]["4"][field] = value
                self.assertEqual(self.put(bad, 2)[0], 400)
        self.assertEqual(Journal(self.path).read(), {"state": upgraded, "revision": 2})

    def test_cnn_and_workshop_progress_preserve_legacy_entries(self):
        state = study("original")
        state["entries"].update({"5": {"answer": 1}, "6": {"answer": 0}})
        self.assertEqual(self.put(state), (200, {"revision": 1}))
        state["entries"]["5"].update(l5Section=7, l5Answers={"0": 1, "7": 2}, l5Known=[2, 7])
        state["entries"]["6"].update(l6Section=2, l6Answers={"0": 0}, l6Known=[3],
                                     torchOpen=True, torchSection=4, torchAnswers={"4": 0}, torchKnown=[4])
        self.assertEqual(self.put(state, 1), (200, {"revision": 2}))
        self.assertEqual(self.preview(state)[1]["state"], state)
        state["entries"]["6"].update(l6Section=9, l6Answers={"0": 0, "8": 1, "9": 2}, l6Known=[3, 8, 9],
                                     torchSection=6, torchAnswers={"4": 0, "5": 0, "6": 1}, torchKnown=[4, 5, 6])
        self.assertEqual(self.preview(state)[1]["state"], state)
        self.assertEqual(self.put(state, 2), (200, {"revision": 3}))
        for lesson, field, value in [
            ("5", "l5Section", 8), ("5", "l5Answers", {"8": 1}), ("5", "l5Known", [1, 1]),
            ("6", "l6Section", True), ("6", "l6Answers", {"0": 3}),
            ("6", "l6Section", 10), ("6", "l6Answers", {"10": 1}), ("6", "l6Known", [10]),
            ("6", "torchOpen", 1), ("6", "torchKnown", [-1]), ("6", "torchAnswers", {"0": False}),
            ("6", "torchSection", 7), ("6", "torchAnswers", {"7": 0}), ("6", "torchKnown", [7]),
        ]:
            with self.subTest(field=field, value=value):
                bad = self.request()[1]["state"]
                bad["entries"][lesson][field] = value
                self.assertEqual(self.preview(bad)[0], 400)
                self.assertEqual(self.put(bad, 3)[0], 400)
        self.assertEqual(Journal(self.path).read(), {"revision": 3, "state": state})

    def test_older_chapter_limits_reject_new_progress_without_changing_the_journal(self):
        earlier = {"l6": 8, "torch": 5, "l7": 8, "l8": 10, "l11": 10}
        original = study()
        original["entries"]["6"] = {"l6Section": 7, "torchKnown": [4]}
        journal = Journal(self.path)
        revision = 0
        for lesson, field, value in [
            ("6", "l6Section", 8), ("6", "torchKnown", [5]), ("7", "l7Known", [8]),
            ("8", "l8Answers", {"10": 1}), ("11", "l11Section", 11),
        ]:
            with self.subTest(field=field):
                expanded = study()
                expanded["entries"][lesson] = {field: value}
                self.assertEqual(self.preview(expanded)[1]["state"], expanded)
                self.assertEqual(self.put(expanded, revision)[0], 200)
                revision += 1
                with patch.dict(catalog.CHAPTER_LENGTHS, earlier):
                    self.assertEqual(self.preview(original)[1]["state"], original)
                    self.assertEqual(self.preview(expanded)[0], 400)
                    with self.assertRaisesRegex(ValueError, "Invalid journal"):
                        journal.read()
                self.assertEqual(journal.read(), {"revision": revision, "state": expanded})

    def test_workshop_backups_round_trip_old_and_new_flags(self):
        data = study()
        data["entries"]["6"] = {"torchOpen": True, "torchSection": 3, "torchKnown": [0, 2]}
        data["entries"]["11"] = {"l11Section": 8, "note": "shared", "l11Answers": {"0": 2}}
        self.assertEqual(self.preview(data)[1]["state"], data)
        self.assertEqual(self.put(data)[0], 200)
        data["entries"]["11"].update(capstoneOpen=True, capstoneSection=5,
                                     capstoneAnswers={"0": 1, "5": 0}, capstoneKnown=[0, 5])
        self.assertEqual(self.put(self.preview(data)[1]["state"], 1)[0], 200)
        for key, value in [("capstoneOpen", 1), ("capstoneSection", 8), ("capstoneKnown", [3, 3]),
                           ("capstoneAnswers", {"8": 0}), ("capstoneAnswers", {"0": 3})]:
            with self.subTest(field=key):
                invalid = self.request()[1]["state"]
                invalid["entries"]["11"][key] = value
                self.assertEqual(self.preview(invalid)[0], 400)
                self.assertEqual(self.put(invalid, 2)[0], 400)
        self.assertEqual(self.request()[1], {"revision": 2, "state": data})
        data["entries"]["11"].update(capstoneSection=7, capstoneAnswers={"0": 1, "5": 0, "6": 2, "7": 1},
                                     capstoneKnown=[0, 5, 6, 7])
        self.assertEqual(self.put(self.preview(data)[1]["state"], 2)[0], 200)
        self.assertEqual(self.request()[1], {"revision": 3, "state": data})

    def test_foundations_and_l2_backup_keep_distinct_boundaries(self):
        old = study("shared notes")
        old["entries"]["2"].update(l2Section=9, l2Known=[0, 9], l2Answers={"9": 1})
        self.assertEqual(self.put(old)[0], 200)
        data = self.request()[1]["state"]
        data["entries"]["2"].update(foundationsOpen=True, foundationsSection=7,
                                    foundationsKnown=[7], foundationsAnswers={"7": 2})
        self.assertEqual(self.put(self.preview(data)[1]["state"], 1)[0], 200)
        for field, value in [("foundationsOpen", 1), ("foundationsSection", 8),
                             ("foundationsKnown", [0, 0]), ("foundationsKnown", [8]),
                             ("foundationsAnswers", {"8": 1}), ("foundationsAnswers", {"7": 3})]:
            with self.subTest(field=field):
                bad = self.request()[1]["state"]
                bad["entries"]["2"][field] = value
                self.assertEqual(self.preview(bad)[0], 400)
                self.assertEqual(self.put(bad, 2)[0], 400)
        self.assertEqual(self.request()[1], {"revision": 2, "state": data})
        self.assertEqual(self.put(self.preview(old)[1]["state"], 2)[0], 200)
        self.assertEqual(self.request()[1]["state"], old)

    def test_sequence_and_distributed_upgrades_round_trip_together(self):
        state = study("earlier notes")
        entries = state["entries"]
        entries["6"] = {"torchSection": 4, "torchKnown": [1]}
        for lesson in (7, 8, 11):
            entries[str(lesson)] = {"note": f"L{lesson}", "answer": 0}
        self.assertEqual(self.put(state), (200, {"revision": 1}))
        for revision, (lesson, last) in enumerate([(7, 7), (8, 9), (11, 9)], 1):
            key = f"l{lesson}"
            state["lesson"] = lesson
            entries[str(lesson)].update({key+"Section": last, key+"Answers": {"0": 0, str(last): 2},
                                         key+"Known": [0, last]})
            self.assertEqual(self.put(state, revision)[0], 200)
            self.assertEqual(Journal(self.path).read(), {"revision": revision+1, "state": state})
        self.assertEqual(self.preview(state)[1]["state"], state)
        for lesson, last in [(7, 9), (8, 10), (11, 11)]:
            key = f"l{lesson}"
            entry = entries[str(lesson)]
            entry[key+"Section"] = last
            entry[key+"Known"].append(last)
            entry[key+"Answers"][str(last)] = 0
        self.assertEqual(self.preview(state)[1]["state"], state)
        self.assertEqual(self.put(state, 4)[0], 200)
        for lesson, size in [(7, 10), (8, 11), (11, 12)]:
            for field, invalid in [("Section", size), ("Known", [size]), ("Answers", {str(size): 1})]:
                with self.subTest(lesson=lesson, field=field):
                    bad = self.request()[1]["state"]
                    bad["entries"][str(lesson)][f"l{lesson}{field}"] = invalid
                    self.assertEqual(self.preview(bad)[0], 400)
                    self.assertEqual(self.put(bad, 5)[0], 400)
        self.assertEqual(Journal(self.path).read(), {"revision": 5, "state": state})

    def test_reject_unknown_lecture_but_recover_legacy_pointer_without_writing(self):
        original = {**study("saved"), "lesson": 9}
        original["entries"]["9"] = {"note": "preserve archived material"}
        for lesson in (9, 10, 0, -1, True, 2.0, "2"):
            with self.subTest(lesson=lesson):
                self.assertEqual(self.put({**original, "lesson": lesson})[0], 400)
        self.assertEqual(self.request()[1], {"revision": 0, "state": None})
        with closing(sqlite3.connect(self.path)) as db, db:
            db.execute("UPDATE journal SET data=?, revision=7 WHERE id=1", (json.dumps(original),))
        recovered = {**original, "lesson": 2}
        self.assertEqual(self.request()[1], {"revision": 7, "state": recovered, "recoveredLesson": 9})
        with closing(sqlite3.connect(self.path)) as db:
            self.assertEqual(json.loads(db.execute("SELECT data FROM journal").fetchone()[0]), original)
        self.assertEqual(self.put(recovered, 6)[0], 409)
        self.assertEqual(self.put(recovered, 7), (200, {"revision": 8}))
        self.assertEqual(self.request()[1], {"revision": 8, "state": recovered})

    def test_legacy_recovery_does_not_hide_other_corruption(self):
        for bad in ({**study(42), "lesson": 9}, {**study(), "lesson": False}):
            with closing(sqlite3.connect(self.path)) as db, db:
                db.execute("UPDATE journal SET data=? WHERE id=1", (json.dumps(bad),))
            self.assertEqual(self.request()[0], 500)

    def test_entry_keys_are_canonical_and_not_limited_to_active_lectures(self):
        data = study()
        data["entries"]["0"] = {}
        data["entries"]["9"] = {"note": "keep"}
        self.assertEqual(self.put(data)[0], 200)
        for key in ["02", "00", "２", "1２", "²", "2\n", "-1", ""]:
            with self.subTest(key=key):
                bad = {**data, "entries": {**data["entries"], key: {}}}
                self.assertEqual(self.put(bad, 1)[0], 400)
        self.assertEqual(self.request()[1]["state"], data)

    def test_read_legacy_keys_and_preserve_collisions_on_edit(self):
        old = study("original")
        old["entries"].update({"02": {"note": "second"}, "²": {"note": "third"},
                               "００３": {"note": "visible"}, "０4": {}, "04": {"note": "ambiguous"}})
        with closing(sqlite3.connect(self.path)) as db, db:
            db.execute("UPDATE journal SET data=? WHERE id=1", (json.dumps(old),))
        data = self.request()[1]
        self.assertEqual(data["originalEntries"], old["entries"])
        self.assertEqual(set(data["conflictingKeys"]), {"02", "²", "０4", "04"})
        self.assertEqual(data["state"]["entries"]["3"]["note"], "visible")
        self.assertEqual(data["state"]["entries"]["2"]["note"], "original")
        self.assertNotIn("4", data["state"]["entries"])
        with closing(sqlite3.connect(self.path)) as db:
            self.assertEqual(json.loads(db.execute("SELECT data FROM journal").fetchone()[0]), old)
        data["state"]["entries"]["2"]["note"] = "edited"
        self.assertEqual(self.put(data["state"])[0], 200)
        self.assertEqual(self.put(data["state"])[0], 409)
        after = self.request()[1]
        self.assertEqual(after["state"], data["state"])
        for key in data["conflictingKeys"]:
            self.assertEqual(after["originalEntries"][key], old["entries"][key])

    def test_stale_build_checks_all_frontend_inputs_with_or_without_open(self):
        root = self.path.parent
        index = root / "dist/index.html"
        index.parent.mkdir()
        index.write_text("built")
        args = ["studio", "--db", str(self.path), "--port", str(self.server.server_port)]
        with patch.object(server, "ROOT", root), patch.object(server, "DIST", index.parent):
            for name in ("index.html", "frontend/main.tsx", "content/course/lesson.ts",
                         "public/icons/logo.svg", "vite.config.ts", "package.json", "package-lock.json"):
                with self.subTest(name=name):
                    source = root / name
                    source.parent.mkdir(parents=True, exist_ok=True)
                    source.touch()
                    os.utime(source, (1, 1))
                    self.assertFalse(server.build_is_stale(index))
                    os.utime(source, (index.stat().st_mtime + 10,) * 2)
                    self.assertTrue(server.build_is_stale(index))
                    os.utime(source, (1, 1))
            os.utime(root / "index.html", (index.stat().st_mtime + 10,) * 2)
            for flag in ([], ["--open"]):
                with patch("sys.argv", args + flag), patch.object(server, "create_server"), \
                        patch.object(server.webbrowser, "open"), patch("builtins.print") as output:
                    server.main()
                    self.assertTrue(any("npm run build" in str(c) for c in output.call_args_list))

    def test_reopen_only_same_studio_and_database(self):
        port = self.server.server_port
        other = self.path.with_name("other.db")
        args = ["studio", "--open", "--port", str(port), "--db", str(self.path)]
        with patch.object(server.webbrowser, "open") as browser, patch.object(server, "DIST", self.path.parent):
            (self.path.parent / "index.html").write_text("test")
            with patch("sys.argv", args):
                server.main()
            browser.assert_called_once_with(f"http://127.0.0.1:{port}/")
            browser.reset_mock()
            with patch("sys.argv", args[:-1] + [str(other)]), patch("sys.stderr"), self.assertRaises(SystemExit):
                server.main()
            browser.assert_not_called()
            self.assertFalse(other.exists())
            with patch.object(server.StudioHandler, "do_GET", lambda handler: handler.reply(200, {"app":"other"})):
                self.assertFalse(server.running_studio(port, self.path))

    def test_invalid_input_leaves_state_untouched(self):
        for malformed in [
            None, {}, {**study(), "entries": []}, {**study(), "tab": "unknown"},
            {**study(), "lesson": False}, study(42), {**study(), "entries":{"2":{"answer":4}}},
        ]:
            with self.subTest(data=malformed):
                self.assertEqual(self.put(malformed)[0], 400)
        self.assertEqual(self.request(payload="bad", headers={"Content-Type":"application/json"})[0], 400)
        self.assertEqual(self.request(payload="{}", headers={"Content-Type":"text/plain"})[0], 415)
        self.assertEqual(self.request(payload="{}", headers={
            "Content-Type":"application/json", "Content-Length":str(server.MAX_PUT_BYTES+1)})[0], 413)
        self.assertEqual(self.request()[1]["revision"], 0)

    def test_server_boundaries(self):
        self.assertEqual(self.server.server_address[0], "127.0.0.1")
        self.assertEqual(self.request(headers={"Host": "unexpected.example"})[0], 403)
        self.assertEqual(self.request(payload="{}", headers={"Origin":"https://other.example"})[0], 403)
        for path in ("/../README.md", "/%2e%2e/README.md", "/local/studio.sqlite", "/.git/config"):
            self.assertEqual(self.request(url=path)[0], 404)
        self.assertEqual(self.request()[1]["revision"], 0)
