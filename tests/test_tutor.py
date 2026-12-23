import http.client
import json
import sys
import tempfile
import threading
import time
import unittest
from pathlib import Path
from unittest.mock import patch

from backend import codex, server, tutor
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
        worker = threading.Thread(target=self.server.serve_forever, args=(.02,))
        worker.start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(worker.join)
        self.addCleanup(self.server.shutdown)
        self.origin = f"http://127.0.0.1:{self.server.server_port}"
        # Tests must never reach the installed Codex or a real account.
        mock = patch.object(codex, "answer", side_effect=lambda *_: (s for s in ["2", "w"]))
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

    def test_cancel_during_stream_and_retry(self):
        def slow(_, __, stop):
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
        self.answer.side_effect = lambda *_: (s for s in ["retry"])
        self.assertEqual(self.ask()[-1]["type"], "done")

    def test_timeout_discards_partial_reply_and_allows_retry(self):
        def timed_out(*_):
            yield None  # heartbeat during reasoning
            yield "partial"
            raise codex.TutorError("timeout")

        self.answer.side_effect = timed_out
        events = self.ask()
        self.assertEqual([e["type"] for e in events], ["start", "ping", "delta", "error"])
        self.assertEqual(events[-1]["text"], "timeout")
        self.assertEqual(self.history()["turns"], [])

        self.answer.side_effect = lambda *_: (s for s in ["retry"])
        self.assertEqual(self.ask()[-1]["type"], "done")
        self.assertEqual([turn["answer"] for turn in self.history()["turns"]], ["retry"])

    def test_two_instances_cannot_commit_replies_to_the_same_previous_turn(self):
        self.ask()
        first = self.server.tutor
        second = tutor.Tutor(first.path)
        a = question(previous="a"*32, request="c"*32)
        b = question(previous="a"*32, request="d"*32)
        # Both initial checks pass. Only the first completed reply may commit.
        stop_a, stop_b = first.begin(a), second.begin(b)
        events = []
        def emit(kind, text=""):
            events.append((kind, text))
        first.stream(a, tutor.prompt(a), stop_a, emit)
        self.assertEqual(events[-1], ("done", ""))
        second.stream(b, tutor.prompt(b), stop_b, emit)
        self.assertEqual(events[-1], ("error", "stale"))
        self.assertIsNone(second.active)
        self.assertEqual([turn["request"] for turn in self.history()["turns"]], ["a"*32, "c"*32])
        self.assertEqual(self.ask(previous="c"*32, request="d"*32)[-1]["type"], "done")

    def test_error_never_saves_partial_and_does_not_lock(self):
        def failing(*_):
            yield "partial"
            raise codex.failure("401 secret detail")
        self.answer.side_effect = failing
        self.assertEqual(self.ask()[-1], {"type": "error", "text": "login"})
        self.answer.side_effect = lambda *_: (s for s in [])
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
                default.tutor.stream(data, tutor.prompt(data), default.tutor.begin(data), lambda *_: None)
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


class AdapterTests(unittest.TestCase):
    def test_modes_and_levels(self):
        prompts = {tutor.prompt(question(mode=m, level=1))[0] for m in tutor.MODES}
        self.assertEqual(len(prompts), 7)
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
read('config/read')
reply(3,config={'mcp_servers':{'example':{'enabled':True}}})
thread=read('thread/start')
assert thread['config']['mcp_servers']=={'example':{'enabled':False}}
assert thread['ephemeral'] and thread['environments']==[] and thread['sandbox']=='read-only'
reply(4,thread={'id':'t'},sandbox={'type':'readOnly','networkAccess':scenario=='unsafe'},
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

    def run_protocol(self, scenario, *, text="question", stop=None, timeout=3):
        with self.mock_server(scenario):
            return list(codex.answer("test", text, stop or threading.Event(),
                                     timeout=.55 if scenario in ("timeout", "broken") else timeout))

    def test_all_modes_send_high_reasoning_effort(self):
        with self.mock_server("effort"):
            for mode in tutor.MODES:
                with self.subTest(mode=mode):
                    args = tutor.prompt(question(mode=mode, level=1))
                    self.assertEqual(list(codex.answer(*args, threading.Event(), timeout=3)), ["high"])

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

    def test_no_cli(self):
        with patch.object(codex, "executable", return_value=None), self.assertRaisesRegex(codex.TutorError, "missing"):
            list(codex.answer("test", "question", threading.Event()))
