"""Offline ACP transcript and operating-system boundary tests. No Google account needed."""
import hashlib
import json
import os
import socket
import subprocess
import sys
import tempfile
import threading
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

from backend import agy_guard as guard, antigravity as acp, providers, tutor

CHOICE = providers.Choice("antigravity", "gemini-4-neon", "low")
FAKE = r"""
import json, os, sys, time
from pathlib import Path
case = sys.argv[1]
model, level = "gemini-4-neon", "high"
def send(**packet):
    print(json.dumps(dict(jsonrpc="2.0", **packet)), flush=True)
def event(kind, **body):
    send(method="session/update", params=dict(sessionId="one", update=dict(sessionUpdate=kind, **body)))
def options():
    return dict(configOptions=[
        dict(id="model", type="select", currentValue=model, options=[
            dict(value="gemini-4-neon",name="Neon"), dict(value="gemini-pro-orchestrator",name="Other"),
            dict(value="claude",name="Claude")]),
        dict(id="thought_level", type="select", currentValue=level, options=[dict(value="high"),dict(value="low")]),
        dict(id="mode", type="select", currentValue="auto" if case=="unsafe" else "default")])
for raw in sys.stdin:
    req = json.loads(raw)
    with open(sys.argv[2],"a") as f:
        print(raw.strip(), file=f)
    method, params = req["method"],req["params"]
    if method == "initialize":
        assert params["clientCapabilities"] == {}
        result = dict(protocolVersion=1,agentInfo=dict(name="Antigravity ACP Server", version=sys.argv[3]))
    elif method == "session/new":
        assert params["mcpServers"] == [] and params["cwd"] == os.getcwd()
        variants = ["gemini-4-neon-high","gemini-4-neon-low","claude-high","gemini-pro-orchestrator"]
        if case=="stale": variants.remove("gemini-4-neon-low")
        result = dict(sessionId="one", models=dict(availableModels=[dict(modelId=v) for v in variants]), **options())
        if case!="missing_tier":
            tier = dict(id="g1-pro-tier",name="Google AI Pro")
            if case=="wrong_tier": tier["id"]="free"
            result["_meta"]=dict(antigravity=dict(tier=tier))
    elif method=="session/set_config_option":
        if params["configId"]=="model": model="other" if case=="substitute" else params["value"]
        elif case!="downgrade": level=params["value"]
        result=options()
    elif method=="session/prompt":
        assert params["sessionId"]=="one" and params["prompt"][0]["type"]=="text"
        event("agent_thought_chunk",content=dict(type="text",text="hidden"*9000))
        event("agent_message_chunk",content=dict(type="text",text="十"))
        if case=="permission":send(method="session/request_permission",id=7,params={})
        if case in ("tool_call","tool_call_update","unknown"):event(case)
        if case=="crash":os._exit(2)
        if case=="limit":
            send(id=req["id"],error=dict(code=429,message="quota: /private/account"))
            continue
        if case=="hang":time.sleep(30)
        if case=="drift":
            level="high"
            event("config_option_update",**options())
        if case=="image":event("agent_message_chunk",content=dict(type="image"))
        event("agent_message_chunk",content=dict(type="text",text="二"))
        result=dict(stopReason="cancelled" if case=="cancelled" else "end_turn")
    else:break
    send(id=req["id"],result=result)
    if case=="stall" and req["id"]==4:time.sleep(30)
"""


class AdapterTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name).resolve()
        self.trace = self.root / "trace"
        self.case = "success"
        self.children = []
        self.stop = threading.Event()

        def prepare(root, port, instructions):
            self.children.append(root)
            return [sys.executable, "-B", "-u", "-c", FAKE, self.case, str(self.trace), guard.VERSION], {}, root, {}

        self.seal = Mock()
        for stub in (patch.object(guard, "available", return_value=True), patch.object(guard, "prepare", prepare),
                     patch.object(guard, "seal", self.seal), patch.object(guard, "upstream", return_value=None),
                     patch.object(guard, "TEMP_ROOT", str(self.root))):
            stub.start()
            self.addCleanup(stub.stop)

    def tearDown(self):
        self.assertTrue(all(not root.exists() for root in self.children))

    def requests(self):
        return [json.loads(line) for line in self.trace.read_text().splitlines()]

    def turn(self, timeout=4):
        return acp.stream("tutor", "讲" * 36000, self.stop, CHOICE, timeout=timeout)

    def test_catalog_and_stream(self):
        models = acp.probe()
        self.assertEqual(models, [dict(id=CHOICE.model, name="Neon", efforts=["low","high"], defaultEffort="high")])
        self.assertEqual([r["method"] for r in self.requests()], ["initialize", "session/new"])
        self.assertEqual(list(self.turn()), [CHOICE, "十", "二"])
        self.assertEqual(self.seal.call_count, 2)
        requests = self.requests()
        self.assertTrue(all("讲" not in str(r) for r in requests[:-1]))
        self.assertEqual(requests[-1]["params"]["prompt"], [{"type":"text", "text":"讲" * 36000}])

    def test_fixed_variant_requires_explicit_id_and_no_thinking_option(self):
        fixed = providers.Choice("antigravity", CHOICE.model, None)
        options = [dict(id="model", type="select", currentValue=fixed.model,
                        options=[dict(value=fixed.model, name="Fixed")]),
                   dict(id="mode", type="select", currentValue="default")]
        session = dict(configOptions=options, models=dict(availableModels=[dict(modelId=fixed.model)]),
                       _meta=dict(antigravity=dict(tier=dict(id="g1-pro-tier", name="Google AI Pro"))))
        self.assertEqual(acp.catalog(session)[0]["efforts"], [])
        acp.confirm(session, fixed)
        options.append(dict(id="thought_level", type="select", currentValue="low"))
        with self.assertRaisesRegex(providers.TutorError, "selection"):
            acp.confirm(session, fixed)
        session["models"]["availableModels"] = []
        with self.assertRaisesRegex(providers.TutorError, "selection"):
            acp.catalog(session)

    def test_preflight_never_sends_question_on_failed_check(self):
        for self.case, reason in (("missing_tier","subscription"), ("wrong_tier","subscription"),
                                  ("unsafe","blocked"), ("stale","selection"), ("substitute","selection"),
                                  ("downgrade","selection"), ("seal","blocked")):
            if self.case == "seal":
                self.seal.side_effect = providers.TutorError("blocked")
            with self.subTest(case=self.case), self.assertRaisesRegex(providers.TutorError, reason):
                list(self.turn())
        self.assertNotIn("session/prompt", [r["method"] for r in self.requests()])

    def test_interrupted_turns_are_never_saved_or_retried(self):
        registry = {"codex": providers.Provider("Codex", lambda: True, list, Mock()),
                    "antigravity": providers.Provider("Antigravity", lambda: True, acp.probe, acp.stream)}
        service = tutor.Tutor(self.root / "chat.sqlite", registry)
        service.providers.catalog(provider="antigravity")
        data = dict(lesson=2, session="a"*32, request="b"*32, previous=None, question="synthetic", context="",
                    mode="derive", language="zh", **vars(CHOICE))
        for self.case, reason in (("permission","blocked"), ("tool_call","blocked"), ("tool_call_update","blocked"),
                                  ("image","blocked"), ("unknown","blocked"), ("crash","provider"),
                                  ("cancelled","cancelled"), ("drift","selection"), ("limit","limit")):
            with self.subTest(case=self.case):
                events = []
                service.stream(data, service.begin(data), lambda *e:events.append(e))
                self.assertEqual(events[-1], ("error", reason))
                self.assertEqual(service.history(2, "")["turns"], [])
                self.assertIsNone(service.active)
        self.assertEqual(sum(r["method"]=="session/prompt" for r in self.requests()), 9)
        registry["codex"].stream.assert_not_called()

    def test_timeouts_and_cancellation_clean_up_stalled_child(self):
        for self.case in ("hang","stall"):
            with self.subTest(case=self.case), self.assertRaisesRegex(providers.TutorError,"timeout"):
                list(self.turn(.5))
        self.case = "hang"
        stream = self.turn()
        self.assertEqual(next(stream), CHOICE)
        self.assertEqual(next(stream), "十")
        self.stop.set()
        with self.assertRaisesRegex(providers.TutorError,"cancelled"):
            next(stream)

    def test_registry_exposes_subscription_without_running_acp(self):
        info = tutor.Tutor(self.root / "chat.sqlite").providers.info("antigravity")
        self.assertEqual(info["subscription"], "Google AI Pro")
        self.assertIsNone(info["defaultChoice"])
        self.assertFalse(self.children)


class GuardTests(unittest.TestCase):
    def test_executable_pin_isolated_settings_and_minimal_env(self):
        def copy(args, **opts):
            Path(args[-1]).write_bytes(b"synthetic")
        keys = {"GEMINI_API_KEY": "test", "GOOGLE_API_KEY": "test", "ANTIGRAVITY_API_KEY": "test"}
        with tempfile.TemporaryDirectory() as folder, patch.object(guard.subprocess, "run", copy), \
                patch.object(Path, "home", return_value=Path("/Users/test")), patch.dict(os.environ, keys):
            root = Path(folder)
            with self.assertRaisesRegex(providers.TutorError, "blocked"):
                guard.prepare(root / "bad", 1234, "test")
            with patch.object(guard, "DIGEST", hashlib.sha256(b"synthetic").hexdigest()):
                cmd, env, cwd, _ = guard.prepare(root, 1234, "guide")
            self.assertIn("--include-default-customizations=false", cmd)
            self.assertEqual(set(env), {"PATH","HOME","TMPDIR","GODEBUG","LANG","HTTPS_PROXY"})
            self.assertIn("tools: []", (cwd/".agents/agents/studio-tutor.md").read_text())
            config = json.loads((root/".gemini/antigravity-cli/settings.json").read_text())
            self.assertIs(config["useG1Credits"],False)
            self.assertEqual(config["toolPermission"],"strict")
            self.assertEqual(len(config["permissions"]["deny"]),7)

    def test_unverified_policy_or_unread_agent_blocks(self):
        for checks in ([0,0,0], [0,0,-1], [0,0,1,1,1,1,1]):
            with tempfile.TemporaryDirectory() as folder, patch.object(guard,"decision",side_effect=checks):
                root = Path(folder)
                (root/"boot").touch()
                agent = root/"agent"
                agent.write_text("guide")
                os.utime(agent,(0,0))
                with self.assertRaisesRegex(providers.TutorError,"blocked"):
                    guard.seal(Mock(**{"poll.return_value":None}),root/"workspace",{agent:"guide"})

    def test_proxy_does_not_forward_unknown_destinations(self):
        with patch.object(guard,"upstream",return_value=None), guard.relay() as port:
            for host in ("localhost:22","daily-cloudcode-pa.googleapis.com.invalid:443","www.googleapis.com:80"):
                with socket.create_connection(("127.0.0.1", port), timeout=2) as client:
                    client.sendall(f"CONNECT {host} HTTP/1.1\r\n\r\n".encode())
                    self.assertEqual(client.recv(1), b"")
