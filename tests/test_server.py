import http.client
import json
import tempfile
import threading
import unittest
from pathlib import Path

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

    def request(self, url="/api/journal", payload=None, headers=None):
        connection = http.client.HTTPConnection(*self.server.server_address, timeout=3)
        self.addCleanup(connection.close)
        method = "GET" if payload is None else "PUT"
        connection.request(method, url, payload, headers or {})
        response = connection.getresponse()
        body = response.read()
        return response.status, json.loads(body) if response.getheader("Content-Type") == "application/json" else body

    def put(self, data, revision=0):
        payload = json.dumps({"revision": revision, "state": data})
        return self.request(payload=payload, headers={"Content-Type": "application/json"})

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
        for lesson, field, value in [
            ("5", "l5Section", 8), ("5", "l5Answers", {"8": 1}), ("5", "l5Known", [1, 1]),
            ("6", "l6Section", True), ("6", "l6Answers", {"0": 3}), ("6", "l6Known", [8]),
            ("6", "torchOpen", 1), ("6", "torchSection", 5), ("6", "torchKnown", [-1]),
            ("6", "torchAnswers", {"0": False}),
        ]:
            with self.subTest(field=field):
                bad = self.request()[1]["state"]
                bad["entries"][lesson][field] = value
                self.assertEqual(self.put(bad, 2)[0], 400)
        self.assertEqual(Journal(self.path).read(), {"revision": 2, "state": state})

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
            "Content-Type":"application/json", "Content-Length":str(MAX_BYTES+1)})[0], 413)
        self.assertEqual(self.request()[1]["revision"], 0)

    def test_server_boundaries(self):
        self.assertEqual(self.server.server_address[0], "127.0.0.1")
        self.assertEqual(self.request(headers={"Host": "unexpected.example"})[0], 403)
        self.assertEqual(self.request(payload="{}", headers={"Origin":"https://other.example"})[0], 403)
        for path in ("/../README.md", "/%2e%2e/README.md", "/local/studio.sqlite", "/.git/config"):
            self.assertEqual(self.request(url=path)[0], 404)
        self.assertEqual(self.request()[1]["revision"], 0)
