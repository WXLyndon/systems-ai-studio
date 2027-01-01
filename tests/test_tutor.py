import http.client
import json
import sqlite3
import sys
import tempfile
import threading
import time
import unittest
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from pathlib import Path
from unittest.mock import patch

from backend import codex, providers, server, tutor
from backend.server import create_server


def question(**fields):
    return dict({"lesson": 3, "session": "b"*32, "request": "a"*32, "previous": None,
                 "mode": "derive", "language": "both", "question": "求导", "context": "private snippet"},
                **fields)


class TutorTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.db = Path(folder.name) / "test.sqlite"
        self.server = create_server(0, self.db)
        # Explicit single-provider fixture. No live ACP probes in offline tests.
        self.server.tutor.providers.adapters = {"codex": codex.ADAPTER}
        worker = threading.Thread(target=self.server.serve_forever, args=(.02,))
        worker.start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(worker.join)
        self.addCleanup(self.server.shutdown)
        self.origin = f"http://127.0.0.1:{self.server.server_port}"
        # Tests must never reach the installed Codex or a real account.
        installed = patch.object(codex, "executable", return_value="mock-codex")
        installed.start()
        self.addCleanup(installed.stop)
        mock = patch.object(codex, "answer", side_effect=lambda *args, **kwargs: (s for s in ["2", "w"]))
        self.answer = mock.start()
        self.addCleanup(mock.stop)

    def request(self, route, data=None, origin=None, mime="application/json", *, instance=None):
        conn = http.client.HTTPConnection(*self.server.server_address, timeout=4)
        self.addCleanup(conn.close)
        headers = {"Content-Type": mime, "Origin": self.origin if origin is None else origin}
        if instance != "":
            headers["X-Studio-Instance"] = self.server.instance if instance is None else instance
        conn.request("GET" if data is None else "POST", "/api/tutor"+route,
                     None if data is None else json.dumps(data), headers)
        return conn.getresponse()

    def ask(self, **fields):
        response = self.request("/ask", question(**fields))
        self.assertEqual(response.status, 200)
        return [json.loads(line) for line in response]

    def history(self, lesson=3, session=""):
        return json.load(self.request(f"?lesson={lesson}&session={session}"))

    def test_quota_is_instance_bound_cached_and_sanitized(self):
        route = "/quota?provider=codex"
        registry = self.server.tutor.providers
        from dataclasses import replace
        from unittest.mock import Mock
        quota = Mock(return_value=[("5h", 4, None)])
        registry.adapters["codex"] = replace(codex.ADAPTER, quota=quota)
        self.assertEqual(self.request(route, instance="").status, 409)
        for invalid in ("/quota", route+"&key=x", route+"&provider=codex", "/quota?provider=unknown"):
            self.assertEqual(self.request(invalid).status, 400)
        quota.assert_not_called()
        data = json.load(self.request(route))
        self.assertEqual(data["windows"], [{"period":"5h", "remaining":4, "reset":None}])
        self.assertEqual(json.load(self.request(route)), data)
        quota.assert_called_once()
        quota.side_effect = RuntimeError("private")
        self.assertEqual(json.load(self.request(route+"&refresh=1")), {"windows":[]})
        self.assertFalse(registry.cache)
        quota.side_effect = None
        for bad in (float("nan"), True, -1, 101, "private"):
            quota.return_value = [("weekly", bad, 999)]
            self.assertEqual(json.load(self.request(route+"&refresh=1")), {"windows":[]})
        self.assertEqual(self.ask()[-1]["type"], "done")

    def test_confirmed_session_progress_is_opt_in(self):
        self.answer.side_effect = lambda *a, **kw: (x for x in [providers.Choice("codex", "demo", "high"), "ok"])
        self.assertEqual([e["type"] for e in self.ask(progress=True)], ["start","ready","delta","done"])
        events = self.ask(request="c"*32, previous="a"*32)
        self.assertEqual([e["type"] for e in events], ["start","delta","done"])

    def test_tutor_rejects_missing_and_stale_instances_before_accessing_chats(self):
        with create_server(0, self.db.with_name("another.sqlite")) as other:
            for instance in ("", other.instance):
                for route, body in [("/status", None), ("?lesson=3", None), ("/ask", question(context="讲"*32000))]:
                    with self.subTest(route=route, missing=not instance):
                        response = self.request(route, body, instance=instance)
                        self.assertEqual(response.status, 409)
                        self.assertEqual(json.load(response), "instance")
        self.answer.assert_not_called()
        self.assertFalse(self.server.tutor.path.exists())
        self.assertEqual(self.request("/status").status, 200)
        self.assertEqual(self.ask()[-1]["type"], "done")
        self.assertEqual(self.history()["turns"][0]["answer"], "2w")

    def add_provider(self, name="other"):
        seen = []
        def probe():
            return [{"id": "brief", "name": "Brief", "efforts": [], "defaultEffort": None},
                    {"id": "think", "name": "Think", "efforts": ["low", "high"], "defaultEffort": "low"}]
        def stream(instructions, text, stop, choice):
            seen.append((json.loads(text), choice))
            yield None
            yield "other answer"
        registry = self.server.tutor.providers
        registry.adapters["codex"] = providers.Provider("Codex", lambda: True, list, codex.stream)
        registry.adapters[name] = providers.Provider("Other", lambda: True, probe, stream)
        return seen

    def test_protocol_mismatch_stops_before_calling_provider(self):
        history = self.history()
        self.assertEqual(history["protocol"], 1)
        self.assertEqual(history["providers"], [
            {"id":"codex", "name":"Codex", "available":True,
             "defaultChoice":{"provider":"codex", "model":None, "effort":"high"}}])
        for version in (True, 1.0, "1", None, 2):
            response = self.request("/ask", question(protocol=version))
            self.assertEqual(response.status, 409)
            self.assertEqual(json.load(response), "restart")
        self.answer.assert_not_called()
        self.assertEqual(self.history()["turns"], [])
        self.assertEqual(self.ask(protocol=history["protocol"])[-1]["type"], "done")

    def test_missing_default_requires_explicit_selection(self):
        seen = self.add_provider("example")
        registry = self.server.tutor.providers
        registry.adapters["codex"] = providers.Provider("Codex", lambda: False, None, None)
        history = self.history()
        self.assertTrue(history["available"])
        self.assertEqual([p["available"] for p in history["providers"]], [False, True])
        self.assertTrue(all(p["defaultChoice"] is None for p in history["providers"]))
        self.assertEqual(registry.cache, {})
        for query in ("provider=nope", "provider=", "provider=example&provider=codex"):
            self.assertEqual(self.request("/providers?" + query).status, 400)
        rows = json.load(self.request("/providers?provider=example"))
        self.assertEqual([p["name"] for p in rows], ["Other"])
        self.assertEqual(list(registry.cache), ["example"])
        self.assertEqual(json.load(self.request("/ask", question())), "missing")
        self.assertFalse(seen)
        self.ask(protocol=1, provider="example", model="think", effort="high")
        self.assertEqual(len(seen), 1)
        self.answer.assert_not_called()

    def test_provider_catalog_is_independent_scoped_cached_and_refreshable(self):
        registry = self.server.tutor.providers
        calls = []
        def probe():
            calls.append(True)
            if len(calls) == 1:
                raise providers.TutorError("login")
            return []
        registry.adapters["codex"] = providers.Provider("Codex", lambda: True, probe, None)
        for instance in ("", "another"):
            self.assertEqual(self.request("/providers?refresh=1", instance=instance).status, 409)
        self.assertEqual(self.request("/providers", origin="https://other.site").status, 403)
        self.assertTrue(self.history()["available"])
        self.assertEqual(calls, [])
        self.assertEqual(json.load(self.request("/providers"))[0]["error"], "login")
        self.assertEqual(json.load(self.request("/providers"))[0]["error"], "login")
        self.assertEqual(len(calls), 1)
        self.assertNotIn("error", json.load(self.request("/providers?refresh=1"))[0])
        self.assertEqual(len(calls), 2)
        with patch.object(providers.time, "monotonic", return_value=time.monotonic()+301):
            registry.catalog()
        self.assertEqual(len(calls), 3)
        self.answer.assert_not_called()

    def test_explicit_selection_requires_advertised_pair_and_no_fallback(self):
        seen = self.add_provider()
        choice = dict(provider="other", model="think", effort="low")
        self.assertEqual(self.request("/ask", question(**choice)).status, 409)
        json.load(self.request("/providers"))
        for bad in ({"provider":"unknown"}, {"provider":"antigravity"}, {"model":"other"},
                    {"effort":"xhigh"}, {"effort":[]}, {"model":"brief"}, {"model":"../fake"},
                    {"provider":None}, {"model":None}, {"effort":None}, {"shareHistory":1},
                    {"history":"bad"}, {"history":["a"*32]*7}):
            with self.subTest(bad=bad):
                self.assertIn(self.request("/ask", question(**{**choice, **bad})).status, (400, 409))
        self.assertEqual(self.request("/ask", question(provider="other")).status, 400)
        self.assertFalse(seen)
        events = self.ask(**choice)
        self.assertEqual(events[-1], {"type":"done", "text":"", **choice})
        self.assertEqual(seen[0][1], providers.Choice(**choice))
        turn = self.history()["turns"][0]
        self.assertEqual({k:turn[k] for k in choice}, choice)
        def limit(*args):
            raise providers.TutorError("limit")
        self.server.tutor.providers.adapters["other"] = providers.Provider("Other", lambda:True, list, limit)
        self.assertEqual(self.ask(request="c"*32, previous="a"*32, **choice)[-1]["text"], "limit")
        self.assertEqual(len(self.history()["turns"]), 1)
        # A refresh that removes a model invalidates the previous selection.
        json.load(self.request("/providers?refresh=1"))
        self.assertEqual(self.request("/ask", question(request="c"*32, previous="a"*32, **choice)).status, 409)
        self.answer.assert_not_called()

    def test_history_windows_rebuild_exact_suffix_and_reject_old_ids(self):
        ids = []
        for index, size in enumerate((0, 1, 0, 3, 1, 2, 6)):
            request = f"{index:032x}"
            turns = ids[-size:] if size else []
            context = "[Concept]\nX" if index % 2 == 0 else ""
            self.ask(request=request, previous=ids[-1] if ids else None,
                     question="Q" + str(index), context=context, history=turns)
            pairs = [f"Student: Q{n}\nTutor: 2w" for n in range(index-size, index)]
            history = "[Recent chat]\n" + "\n\n".join(pairs) if pairs else ""
            self.assertEqual(json.loads(self.answer.call_args.args[1])["reference"],
                             "\n\n".join(filter(None, [context, history])))
            ids.append(request)
        stale = question(previous=ids[-1], history=ids[-4:-1])
        self.assertEqual(self.request("/ask", stale).status, 409)
        self.assertEqual(self.answer.call_count, len(ids))

    def test_foreign_history_requires_fresh_consent_on_every_turn(self):
        seen = self.add_provider()
        json.load(self.request("/providers"))
        a, b, c, d = (letter*32 for letter in "abcd")
        choice = dict(provider="other", model="brief", effort=None)
        self.ask(question="old private Codex question")
        def next_turn(**kw):
            return question(**{**choice, "previous":a, "request":b, "context":"lesson", **kw})
        for extra in (dict(history=[a]), dict(session="f"*32, previous=None, history=[a], shareHistory=True),
                      dict(lesson=4, previous=None, history=[a], shareHistory=True)):
            self.assertEqual(self.request("/ask", next_turn(**extra)).status, 409)
        self.assertFalse(seen)
        self.ask(**next_turn(question="new question"))
        self.assertEqual(seen[0][0]["reference"], "lesson")
        self.assertEqual(self.request("/ask", next_turn(request=c, previous=b, history=[b], context="x"*32000)).status, 400)
        self.ask(**next_turn(request=c, previous=b, history=[a,b], shareHistory=True))
        self.assertIn("old private Codex question", seen[1][0]["reference"])
        self.assertEqual(self.request("/ask", next_turn(request=d, previous=c, history=[a,b,c])).status, 409)
        self.ask(**next_turn(request=d, previous=c, history=[b,c]))
        self.assertEqual(seen[2][0]["reference"],
                         "lesson\n\n[Recent chat]\nStudent: new question\nTutor: other answer"
                         "\n\nStudent: 求导\nTutor: other answer")
        self.assertEqual(self.answer.call_count, 1)

    def test_legacy_turns_migrate_once_and_remain_usable_by_old_writers(self):
        service = self.server.tutor
        with closing(sqlite3.connect(service.path)) as db, db:
            db.execute("""CREATE TABLE turns (id INTEGER PRIMARY KEY, lesson INTEGER, session TEXT,
                       request TEXT UNIQUE, mode TEXT, question TEXT, answer TEXT, created TEXT)""")
            old = "INSERT INTO turns(lesson,session,request,mode,question,answer) VALUES (3,?,?,'derive','q','a')"
            db.execute(old, ("b"*32,"a"*32))
        first = self.history()["turns"][0]
        self.assertEqual((first["provider"], first["model"], first["effort"]), ("codex", None, None))
        self.answer.side_effect = lambda *args, **kwargs: (item for item in [providers.Choice("codex", "resolved", "high"), "first"])
        meta = self.ask(request="c"*32, previous="a"*32, history=["a"*32],
                        provider="codex", model=None, effort="high")[-1]
        self.assertEqual(meta["model"], "resolved")
        with closing(sqlite3.connect(service.path)) as db, db:
            db.execute(old, ("b"*32,"d"*32))
            self.assertEqual(db.execute("SELECT provider FROM turns WHERE id=1").fetchone(), (None,))
        turns = tutor.Tutor(service.path).history(3, None)["turns"]
        self.assertEqual([t["answer"] for t in turns], ["a","first","a"])
        self.assertEqual([t["effort"] for t in turns], [None,"high",None])

    def test_concurrent_open_finishes_partial_schema_without_changing_provenance(self):
        path = self.server.tutor.path
        with closing(sqlite3.connect(path)) as db, db:
            db.execute("""CREATE TABLE turns (id INTEGER PRIMARY KEY, lesson INTEGER, session TEXT,
                       request TEXT UNIQUE, mode TEXT, question TEXT, answer TEXT, created TEXT, provider TEXT)""")
            db.execute("""INSERT INTO turns(lesson,session,request,mode,question,answer,provider)
                       VALUES (3,?,?,'derive','q','a','other')""", ("b"*32, "a"*32))
        barrier = threading.Barrier(3)
        def read(_):
            barrier.wait(timeout=3)
            return tutor.Tutor(path).history(3, None)["turns"][0]
        with ThreadPoolExecutor(max_workers=3) as pool:
            for row in pool.map(read, range(3)):
                self.assertEqual((row["provider"], row["model"], row["effort"]), ("other", None, None))
        self.answer.assert_not_called()

    def test_sessions_are_local_complete_and_lecture_scoped(self):
        events = self.ask()
        self.assertEqual([e["type"] for e in events], ["start", "delta", "delta", "done"])
        self.assertEqual("".join(e["text"] for e in events), "2w")
        self.assertIn("private snippet", self.answer.call_args.args[1])
        self.ask(request="c"*32, previous="a"*32, question="继续")
        self.ask(session="d"*32, request="e"*32, question="其他")
        history = self.history()
        self.assertEqual([s["count"] for s in history["sessions"]], [1, 2])
        self.assertEqual(history["sessions"][1]["title"], "求导")
        self.assertEqual(history["turns"][0]["question"], "其他")
        original = self.history(session="b"*32)
        self.assertEqual([t["question"] for t in original["turns"]], ["求导", "继续"])
        self.assertNotIn("private snippet", str(original))
        self.assertEqual(self.history(4, "b"*32)["turns"], [])
        self.assertEqual(self.request("/ask", question(lesson=4, request="1"*32, previous="c"*32)).status, 409)
        self.assertEqual(self.request("/ask", question(request="2"*32, previous="a"*32)).status, 409)
        self.assertEqual(self.request("/ask", question()).status, 409)
        self.assertEqual(self.server.journal.read(), {"revision": 0, "state": None})
        self.assertNotIn(b"private snippet", self.server.tutor.path.read_bytes())
        self.assertEqual(self.answer.call_args.kwargs["choice"], providers.DEFAULT)

    def test_cancel_during_stream_and_retry(self):
        def slow(_, __, stop, *, choice):
            self.assertEqual(choice, providers.DEFAULT)
            yield "片段"
            stop.wait(3)
            yield "晚到的内容"
        self.answer.side_effect = slow
        response = self.request("/ask", question())
        self.assertEqual(json.loads(response.readline())["type"], "start")
        self.assertEqual(json.loads(response.readline())["text"], "片段")
        self.assertEqual(self.request("/ask", question(request="c"*32)).status, 409)
        for instance in ("", "old-window"):
            denied = self.request("/cancel", {"request": "a"*32}, instance=instance)
            self.assertEqual(denied.status, 409)
            self.assertEqual(json.load(denied), "instance")
        self.assertFalse(json.load(self.request("/cancel", {"request": "c"*32}))["cancelled"])
        self.assertTrue(json.load(self.request("/cancel", {"request": "a"*32}))["cancelled"])
        self.assertEqual(json.loads(response.read()), {"type": "error", "text": "cancelled"})
        self.assertEqual(self.history()["sessions"], [])
        self.answer.side_effect = lambda *args, **kwargs: (s for s in ["retry"])
        self.assertEqual(self.ask()[-1]["type"], "done")

    def test_timeout_discards_partial_reply_and_allows_retry(self):
        def timed_out(*args, **kwargs):
            yield None  # heartbeat during reasoning
            yield "partial"
            raise codex.TutorError("timeout")

        self.answer.side_effect = timed_out
        events = self.ask()
        self.assertEqual([e["type"] for e in events], ["start", "ping", "delta", "error"])
        self.assertEqual(events[-1]["text"], "timeout")
        self.assertEqual(self.history()["turns"], [])

        self.answer.side_effect = lambda *args, **kwargs: (s for s in ["retry"])
        self.assertEqual(self.ask()[-1]["type"], "done")
        self.assertEqual([turn["answer"] for turn in self.history()["turns"]], ["retry"])

    def test_two_instances_cannot_commit_replies_to_the_same_previous_turn(self):
        self.ask()
        first = self.server.tutor
        second = tutor.Tutor(first.path)
        a = question(previous="a"*32, request="c"*32)
        b = question(previous="a"*32, request="d"*32)
        # Both initial checks pass. Only the first completed reply may commit.
        job_a, job_b = first.begin(a), second.begin(b)
        events = []
        def emit(kind, text=""):
            events.append((kind, text))
        first.stream(a, job_a, emit)
        self.assertEqual(events[-1], ("done", ""))
        second.stream(b, job_b, emit)
        self.assertEqual(events[-1], ("error", "stale"))
        self.assertIsNone(second.active)
        self.assertEqual([turn["request"] for turn in self.history()["turns"]], ["a"*32, "c"*32])
        self.assertEqual(self.ask(previous="c"*32, request="d"*32)[-1]["type"], "done")

    def test_error_never_saves_partial_and_does_not_lock(self):
        def failing(*args, **kwargs):
            yield "partial"
            raise codex.failure("401 secret detail")
        self.answer.side_effect = failing
        self.assertEqual(self.ask()[-1], {"type": "error", "text": "login"})
        self.answer.side_effect = lambda *args, **kwargs: (s for s in [])
        self.assertEqual(self.ask()[-1]["text"], "provider")
        self.assertEqual(self.history()["turns"], [])
        self.assertIsNone(self.server.tutor.active)

    def test_bad_requests_cannot_start_provider(self):
        for origin in ("http://other.site", "null", ""):
            self.assertEqual(self.request("/ask", question(), origin=origin).status, 403)
        self.assertEqual(self.request("/ask", question(), mime="text/plain").status, 415)
        self.assertEqual(self.request("/ask", question(context="a"*270000)).status, 413)
        for fields in ({"question": "  "}, {"question": "x"*4001}, {"context": "x"*32001},
                       {"lesson": True}, {"lesson": 9}, {"mode": "run"}, {"mode": "hint", "level": 4},
                       {"session": "../../"}, {"request": "bad"}, {"language": ["zh"]}):
            with self.subTest(fields=list(fields)):
                self.assertEqual(self.request("/ask", question(**fields)).status, 400)
        self.answer.assert_not_called()

    def test_same_stem_different_extensions_keep_chats_separate(self):
        self.assertEqual(self.ask()[-1]["type"], "done")
        for name in ("test.db", "test", "test.db.sqlite"):
            with self.subTest(name=name), create_server(0, self.db.with_name(name)) as other:
                self.assertNotEqual(other.tutor.path, self.server.tutor.path)
                self.assertEqual(other.tutor.history(3, None)["turns"], [])
        with create_server(0, self.db) as reopened:
            self.assertEqual(reopened.tutor.history(3, None)["turns"][0]["answer"], "2w")

    def test_legacy_chat_kept_for_default_only(self):
        path = self.db.with_name("study.sqlite")
        legacy = path.with_suffix(".tutor.sqlite")
        with patch.object(server, "DEFAULT_DB", path):
            with create_server(0, path) as default:
                self.assertEqual(default.tutor.path, legacy.resolve())
                data = question()
                default.tutor.stream(data, default.tutor.begin(data), lambda *_: None)
            before = legacy.read_bytes()
            with create_server(0, path.with_suffix(".db")) as custom:
                self.assertEqual(custom.tutor.history(3, None)["turns"], [])
            with create_server(0, path) as reopened:
                self.assertEqual(reopened.tutor.history(3, None)["turns"][0]["question"], "求导")
        with create_server(0, path) as ambiguous:
            self.assertEqual(ambiguous.tutor.history(3, None)["turns"], [])
        self.assertEqual(legacy.read_bytes(), before)

    def test_storage_unavailable_leaves_journal_usable(self):
        self.server.tutor.path.mkdir()
        self.assertEqual(self.request("?lesson=3").status, 500)
        self.assertEqual(self.request("/ask", question()).status, 500)
        self.assertIsNone(self.server.journal.read()["state"])
        self.answer.assert_not_called()


class ProviderTests(unittest.TestCase):
    def test_stream_rejection_wins_over_late_probe_and_quota(self):
        started, reading, release = threading.Event(), threading.Event(), threading.Event()
        def delay(signal, value):
            signal.set()
            release.wait(4)
            return value
        registry = providers.Providers({"demo": providers.Provider(
            "Demo", lambda: True, lambda: delay(started, ["old"]), None,
            quota=lambda: delay(reading, [("5h", 99, None)]))})
        with ThreadPoolExecutor(max_workers=2) as pool:
            models = pool.submit(registry.catalog)
            usage = pool.submit(registry.quota, "demo")
            try:
                self.assertTrue(started.wait(2) and reading.wait(2))
                registry.invalidate("demo", "blocked")
            finally:
                release.set()
            self.assertEqual(models.result(2)[0]["error"], "blocked")
            self.assertEqual(usage.result(2)["windows"], [])
        self.assertEqual(registry.catalog()[0]["models"], [])
        self.assertEqual(registry.quota("demo")["windows"], [])

    def test_quota_keeps_only_unambiguous_individually_valid_windows(self):
        weekly = ("weekly", 52, None)
        expected = [dict(period="weekly", remaining=52, reset=None)]
        for bad in (None, ("5h",), ("5h", False, None), ("5h", float("nan"), None),
                    ("5h", 10, True), ("5h", 10, -1), ("5h", 10, 253402300800), ("other", 1, None)):
            with self.subTest(bad=bad):
                self.assertEqual(providers.quota_snapshot([bad, weekly]), expected)
        self.assertEqual(providers.quota_snapshot([("5h", 1, None), weekly, ("5h", 2, None)]), expected)
        self.assertEqual(providers.quota_snapshot([weekly, weekly]), [])

    def test_quota_invalidated_by_admission_errors_and_late_results(self):
        from unittest.mock import Mock
        probe = Mock(return_value=[])
        quota = Mock(return_value=[("5h", 99, None)])
        registry = providers.Providers({"demo":providers.Provider("Demo", lambda: True, probe, None, quota=quota)})
        for reason in ("login", "missing", "subscription", "blocked", "upgrade"):
            with self.subTest(reason=reason):
                probe.side_effect = None
                registry.catalog(refresh=True)
                self.assertTrue(registry.quota("demo")["windows"])
                probe.side_effect = providers.TutorError(reason)
                registry.catalog(refresh=True)
                self.assertEqual(registry.quota("demo")["windows"], [])
                self.assertEqual(registry.quota("demo", refresh=True)["windows"], [])
        self.assertEqual(quota.call_count, 5)

        started, release = threading.Event(), threading.Event()

        def slow():
            started.set()
            release.wait(3)
            return [("5h", 98, None)]

        probe.side_effect = None
        registry.catalog(refresh=True)
        quota.side_effect = slow
        with ThreadPoolExecutor(max_workers=1) as pool:
            result = pool.submit(registry.quota, "demo")
            self.assertTrue(started.wait(2))
            try:
                probe.side_effect = providers.TutorError("login")
                registry.catalog(refresh=True)
                probe.side_effect = None
                registry.catalog(refresh=True)
            finally:
                release.set()
            self.assertEqual(result.result(2)["windows"], [])
        quota.side_effect = None
        self.assertEqual(registry.quota("demo")["windows"][0]["remaining"], 99)

    def test_local_errors_are_isolated_from_other_providers_and_redacted(self):
        def fail():
            raise OSError("private path")
        registry = providers.Providers({
            "absent": providers.Provider("Absent", fail, None, None),
            "broken": providers.Provider("Broken", lambda: True, fail, None),
            "ok": providers.Provider("Working", lambda: True, list, None),
        })
        self.assertTrue(registry.available())
        rows = registry.catalog()
        self.assertEqual([row.get("error") for row in rows], ["missing","provider",None])
        self.assertNotIn("private path", json.dumps(rows))

    def test_probe_exceptions_do_not_escape_or_disrupt_neighbors(self):
        def fault():
            raise RuntimeError("sensitive")
        registry = providers.Providers({
            "bad": providers.Provider("Bad", lambda: True, fault, None),
            "other": providers.Provider("Other", fault, list, None),
            "ok": providers.Provider("OK", lambda: True, list, None)})
        rows = registry.catalog()
        self.assertEqual([r.get("error") for r in rows], ["provider","missing",None])
        self.assertNotIn("sensitive", json.dumps(rows))

    def test_slow_refresh_does_not_block_other_probes_or_cached_selections(self):
        started, release, fast = threading.Event(), threading.Event(), threading.Event()
        def slow_probe():
            started.set()
            if not release.wait(4):
                raise AssertionError("timed out waiting for release")
            raise providers.TutorError("timeout")
        def fast_probe():
            fast.set()
            return [{"id":"one", "efforts":[]}]
        registry = providers.Providers({
            "slow": providers.Provider("Slow", lambda: True, fast_probe, None),
            "fast": providers.Provider("Fast", lambda: True, fast_probe, None),
        })
        registry.catalog(provider="slow")
        fast.clear()
        registry.adapters["slow"] = providers.Provider("Slow", lambda: True, slow_probe, None)
        choice = dict(provider="slow", model="one", effort=None)
        with ThreadPoolExecutor(max_workers=3) as pool:
            result = pool.submit(registry.catalog, True)
            try:
                self.assertTrue(started.wait(1))
                self.assertTrue(fast.wait(1))
                row = pool.submit(registry.catalog, provider="fast").result(1)[0]
                self.assertEqual(row["models"][0]["id"], "one")
                self.assertEqual(pool.submit(registry.selection, choice).result(1).model, "one")
            finally:
                release.set()
            rows = result.result(1)
        self.assertEqual([p["id"] for p in rows], ["slow","fast"])
        self.assertEqual(rows[0]["error"], "timeout")
        self.assertEqual(rows[1], row)
        with self.assertRaisesRegex(providers.TutorError, "selection"):
            registry.selection(choice)

    def test_simultaneous_refreshes_share_a_single_failed_probe(self):
        calls = []
        def probe():
            calls.append(1)
            raise providers.TutorError("login")
        registry = providers.Providers({"a": providers.Provider("A",lambda: True,probe,None)})
        barrier = threading.Barrier(4)
        original = registry._probe
        def synchronize(*args):
            barrier.wait(2)
            return original(*args)
        with patch.object(registry, "_probe", synchronize), ThreadPoolExecutor(max_workers=4) as pool:
            rows = list(pool.map(registry.catalog, [True]*4))
        self.assertEqual(calls, [1])
        self.assertEqual([r[0]["error"] for r in rows], ["login"]*4)


class AdapterTests(unittest.TestCase):
    def test_status_codes_are_not_substrings_of_identifiers(self):
        from backend import antigravity
        for failure in (codex.failure, antigravity.failure):
            for error, expected in (
                    ({"code": 500, "message": "request d33b429f401"}, "provider"),
                    ({"message": "request id-401-429-xyz", "trace": 429}, "provider"),
                    ({"message": "unavailable", "code": 429}, "limit"),
                    ({"message": "HTTP/2 401 Unauthorized"}, "login"),
                    ({"message": "unexpected status 429: retry later"}, "limit"),
                    ({"statusCode": "401"}, "login"), ({"status": "RESOURCE_EXHAUSTED"}, "limit"),
                    ({"message": "rate limit exceeded"}, "limit"), ("401 secret detail", "login")):
                with self.subTest(adapter=failure.__module__, expected=expected):
                    self.assertEqual(str(failure(error)), expected)
        self.assertEqual(str(codex.failure({"codexErrorInfo": "usageLimitExceeded"})), "limit")
        self.assertEqual(str(codex.failure({"codexErrorInfo": {"httpConnectionFailed": {"httpStatusCode": 401}}})), "login")
        self.assertEqual(str(antigravity.failure({"code": -32000})), "login")
        self.assertEqual(str(antigravity.failure({"code": -32602})), "selection")

    def test_modes_and_levels(self):
        prompts = {tutor.prompt(question(mode=m, level=1))[0] for m in tutor.MODES}
        self.assertEqual(len(prompts), 7)
        self.assertIn("short unless the learner asks for detail", tutor.prompt(question(mode="explain"))[0])
        self.assertIn("Derive step by step", tutor.prompt(question(mode="derive"))[0])
        for n in [1, 2, 3]:
            self.assertIn(f"level {n}", tutor.prompt(question(mode="hint", level=n))[0])

    def mock_server(self, scenario):
        fake = r"""
import json,sys
def read(method):
    r = json.loads(input())
    assert r['method'] == method
    return r['params']
def send(**args):
    print(json.dumps(args),flush=True)
def reply(i,**args):
    send(id=i,result=args)
scenario=sys.argv[1]
read('initialize')
reply(1)
read('initialized')
read('account/read')
reply(2,account={'type':'apiKey' if scenario=='login' else 'chatgpt'})
if scenario=='quota':
    read('account/rateLimits/read')
    reply(9,rateLimitsByLimitId={'codex':dict(limitId='codex',primary=dict(usedPercent=88,
        windowDurationMins=300,resetsAt=123),secondary=dict(usedPercent=5,windowDurationMins=10080))})
    sys.exit()
if scenario.startswith('models'):
    first=read('model/list')
    assert first['modelProvider']=='openai' and first['includeHidden'] is False
    item=dict(id='picker-key',model='actual-slug',displayName='Visible',defaultReasoningEffort='low',
              supportedReasoningEfforts=[dict(reasoningEffort=e) for e in ('low','high')])
    incomplete = [None, {}, {'hidden':True}, {'inputModalities':['audio']}, {'model':'missing'},
                  dict(item,inputModalities=None), dict(item,supportedReasoningEfforts=None),
                  dict(item,supportedReasoningEfforts=[{}]), dict(item,supportedReasoningEfforts=[None]),
                  dict(item,model='bad id'), dict(item,model='ambiguous')]
    reply(8,data=[item,dict(item,hidden=True),dict(item,inputModalities=['audio']),*incomplete],nextCursor='more')
    assert read('model/list')['cursor']=='more'
    reply(8,data=[dict(item,model='fixed',supportedReasoningEfforts=[]),dict(item,model='ambiguous')],
          nextCursor='more' if scenario=='models-cycle' else None)
    assert sys.stdin.read()==''
    sys.exit()
read('config/read')
reply(3,config={'mcp_servers':{'example':{'enabled':True}}})
thread=read('thread/start')
assert thread['config']['mcp_servers']=={'example':{'enabled':False}}
assert thread['ephemeral'] and thread['environments']==[] and thread['sandbox']=='read-only'
if scenario in ('chosen','mismatch'):
    assert thread['model']=='selected'
else:
    assert 'model' not in thread
reply(4,model='selected' if scenario=='chosen' else None,thread={'id':'t'},sandbox={'type':'readOnly','networkAccess':scenario=='unsafe'},
      modelProvider='openai',approvalPolicy='never')
assert read('mcpServerStatus/list')['threadId']=='t'
if scenario in ('pages','late_tools','cycle','unverified'):
    reply(5,data=[{'tools':{}}],nextCursor='second')
    assert read('mcpServerStatus/list')==dict(cursor='second',threadId='t',detail='toolsAndAuthOnly')
    reply(5,data=[dict(tools={'x':{}} if scenario=='late_tools' else {},
                       toolsError='unavailable' if scenario=='unverified' else None)],
          nextCursor='second' if scenario=='cycle' else None)
else:
    reply(5,data=[{'tools':{'external':{}} if scenario=='tools' else {}}])
if scenario=='stalled':
    import time
    time.sleep(5)
    sys.exit()
turn=read('turn/start')
assert turn['threadId']=='t' and turn['environments']==[]
if scenario=='chosen':
    assert turn['effort']=='low'
if scenario=='long':
    assert turn['input'][0]['text']=='讲'*32000
if scenario=='broken':
    import os,time
    os.close(0)
    reply(6,turn={'id':'a'})
    time.sleep(1)
    sys.exit()
reply(6,turn={'id':'a'})
if scenario=='effort':
    send(method='item/agentMessage/delta',params=dict(threadId='t',turnId='a',delta=turn.get('effort')))
    send(method='turn/completed',params=dict(threadId='t',turn={'id':'a','status':'completed'}))
    sys.exit()
if scenario=='request':
    send(id=100,method='item/commandExecution/requestApproval',params={})
if scenario=='timeout':
    assert read('turn/interrupt')==dict(threadId='t',turnId='a')
    sys.exit()
send(method='item/agentMessage/delta',params=dict(threadId='wrong',turnId='a',delta='no'))
if scenario=='phases':
    def complete(phase,text):
        send(method='item/completed',params=dict(threadId='t',turnId='a',
             item={'type':'agentMessage','phase':phase,'text':text}))
    complete('commentary','Checking.')
    complete(None,'')
    send(method='item/agentMessage/delta',params=dict(threadId='t',turnId='a',delta='Res'))
    send(method='item/agentMessage/delta',params=dict(threadId='t',turnId='a',delta='ult'))
    complete('final_answer','Result: 2')
    send(method='turn/completed',params=dict(threadId='t',turn={'id':'a','status':'completed'}))
    sys.exit()
send(method='item/agentMessage/delta',params=dict(threadId='t',turnId='a',delta='yes'))
send(method='item/completed',params=dict(threadId='t',turnId='a',item={'type':'agentMessage','text':'yes!'}))
send(method='turn/completed',params=dict(threadId='t',turn={'id':'a','status':'completed'}))
"""
        return patch.object(codex, "command", return_value=[sys.executable, "-c", fake, scenario])

    def run_protocol(self, scenario, *, instructions="test", text="question", stop=None, timeout=8):
        with self.mock_server(scenario):
            events = codex.answer(instructions, text, stop or threading.Event(),
                                  timeout=.55 if scenario in ("timeout", "broken") else timeout)
            return [event for event in events if event is not None]

    def test_slow_start_heartbeat_is_not_answer_text(self):
        # The first two readings set the deadline and heartbeat origin. Simulate
        # a busy machine without sleeping or changing the production deadline.
        start = time.monotonic()
        initial = iter([start, start])
        with patch.object(codex, "time") as clock:
            clock.monotonic.side_effect = lambda: next(initial, time.monotonic() + 3.2)
            self.assertEqual(self.run_protocol("effort"), ["high"])

    def test_quota_never_starts_a_thread(self):
        with self.mock_server("quota"):
            self.assertEqual(codex.quota(), [("5h", 12, 123), ("weekly", 95, None)])
        with self.mock_server("login"), self.assertRaisesRegex(providers.TutorError, "login"):
            codex.quota()

    def test_codex_quota_normalizes_only_unambiguous_boundary_values(self):
        weekly = dict(windowDurationMins=10080, usedPercent=55)
        def read(used, reset):
            primary = dict(windowDurationMins=300, usedPercent=used, resetsAt=reset)
            result = dict(rateLimits=dict(limitId="codex", primary=primary, secondary=weekly))
            return providers.quota_snapshot(codex.quota_windows(result))

        valid = dict(period="weekly", remaining=45, reset=None)
        for used, reset, remaining, stamp in ((100.00001, 0, 0, None), (-0.00001, 0.0, 100, None),
                                             (42.25, 1798123456.0, 57.75, 1798123456)):
            with self.subTest(used=used, reset=reset):
                windows = read(used, reset)
                self.assertEqual(windows, [dict(period="5h", remaining=remaining, reset=stamp), valid])
                if stamp is not None:
                    self.assertIs(type(windows[0]["reset"]), int)
        for bad in (None, True, "2", 100.0001, -0.0001, float("nan"), float("inf")):
            self.assertEqual(read(bad, None), [valid])
        for bad in (False, "0", 123.5, float("inf"), -3):
            self.assertEqual(read(25, bad), [valid])
        with self.assertRaisesRegex(codex.TutorError, "provider"):
            list(codex.quota_windows(dict(rateLimits=dict(limitId="other", secondary=weekly))))

    def test_catalog_paginates_without_starting_a_thread(self):
        with self.mock_server("models"):
            self.assertEqual(codex.probe(), [
                {"id":"actual-slug", "name":"Visible", "efforts":["low","high"], "defaultEffort":"low"},
                {"id":"fixed", "name":"Visible", "efforts":[], "defaultEffort":None},
            ])
        with self.mock_server("models-cycle"), self.assertRaisesRegex(codex.TutorError, "provider"):
            codex.probe()

    def test_selected_model_must_be_confirmed_before_sending_question(self):
        choice = providers.Choice("codex", "selected", "low")
        with self.mock_server("chosen"):
            events = codex.stream("guide", "test", threading.Event(), choice)
            self.assertEqual([event for event in events if event is not None], [choice,"yes","!"])
        with self.mock_server("mismatch"), self.assertRaisesRegex(codex.TutorError, "selection"):
            list(codex.stream("guide", "test", threading.Event(), choice))

    def test_all_modes_send_high_reasoning_effort(self):
        for mode in tutor.MODES:
            with self.subTest(mode=mode):
                guide, text = tutor.prompt(question(mode=mode, level=1))
                self.assertEqual(self.run_protocol("effort", instructions=guide, text=text), ["high"])

    def test_default_deadline_is_240_seconds(self):
        with self.mock_server("ok"), patch.object(codex, "time") as clock:
            clock.monotonic.return_value = 0
            stream = codex.answer("test", "question", threading.Event())
            self.addCleanup(stream.close)
            self.assertEqual(next(stream), "yes")
            clock.monotonic.return_value = 239.9
            self.assertIsNone(next(stream))  # heartbeat while still within the deadline
            self.assertEqual(next(stream), "!")
            clock.monotonic.return_value = 240
            with self.assertRaisesRegex(codex.TutorError, "timeout"):
                next(stream)

    def test_message_boundaries_and_completion_suffix(self):
        self.assertEqual("".join(self.run_protocol("phases")), "Checking.\n\nResult: 2")

    def test_large_prompt_writes_are_complete_and_interruptible(self):
        text = "讲"*32000
        self.assertEqual(self.run_protocol("long", text=text), ["yes", "!"])
        for reason in ("timeout", "cancelled"):
            with self.subTest(reason=reason):
                stop = threading.Event()
                if reason == "cancelled":
                    timer = threading.Timer(.5, stop.set)
                    timer.start()
                    self.addCleanup(timer.cancel)
                start = time.monotonic()
                with self.assertRaisesRegex(codex.TutorError, reason):
                    self.run_protocol("stalled", text=text, stop=stop, timeout=.6 if reason=="timeout" else 10)
                # Includes the one-second grace period before killing a stuck child.
                self.assertLess(time.monotonic()-start, 3.5)

    def test_stdio_protocol_and_safety(self):
        self.assertEqual(self.run_protocol("ok"), ["yes", "!"])
        for case, code in (("login", "login"), ("unsafe", "blocked"), ("request", "blocked"),
                           ("tools", "blocked"), ("timeout", "timeout")):
            with self.subTest(case=case), self.assertRaisesRegex(codex.TutorError, code):
                self.run_protocol(case)

    def test_every_mcp_page_must_be_verified(self):
        self.assertEqual(self.run_protocol("pages"), ["yes", "!"])
        for case in ("late_tools", "cycle", "unverified"):
            with self.subTest(case=case), self.assertRaisesRegex(codex.TutorError, "blocked"):
                self.run_protocol(case)

    def test_timeout_survives_closed_interrupt_pipe(self):
        with self.assertRaisesRegex(codex.TutorError, "timeout"):
            self.run_protocol("broken")

    def test_unrecognized_errors_do_not_expose_adapter_details(self):
        self.assertEqual(str(providers.TutorError("untrusted personal details")), "provider")

    def test_no_cli(self):
        with patch.object(codex, "executable", return_value=None), self.assertRaisesRegex(codex.TutorError, "missing"):
            list(codex.answer("test", "question", threading.Event()))
