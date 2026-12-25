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
from concurrent.futures import ThreadPoolExecutor
from contextlib import nullcontext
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
        result = dict(protocolVersion=1,agentInfo=dict(name="Antigravity ACP Server", version="1.7.0" if case=="version" else sys.argv[3]))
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

        build = guard.Build(self.root/"agy", guard.VERSION, guard.DIGEST)
        def prepare(root, port, instructions, selected, *, offline=False):
            self.assertEqual(selected, build)
            self.children.append(root)
            return [sys.executable, "-B", "-u", "-c", FAKE, self.case, str(self.trace), guard.VERSION], {}, root, {}

        self.seal = Mock()
        for stub in (patch.object(acp.agy_upgrade.gate, "current", return_value=build),
                     patch.object(acp.agy_upgrade.gate, "probe", lambda callback:callback(build, False)),
                     patch.object(guard, "available", return_value=True), patch.object(guard, "prepare", prepare),
                     patch.object(guard, "seal", self.seal), patch.object(guard, "upstream", return_value=None),
                     patch.object(guard, "TEMP_ROOT", str(self.root))):
            stub.start()
            self.addCleanup(stub.stop)

    def tearDown(self):
        self.assertTrue(all(not root.exists() for root in self.children))

    def requests(self):
        return [json.loads(line) for line in self.trace.read_text().splitlines()]

    def turn(self, timeout=8):
        events = acp.stream("tutor", "讲" * 36000, self.stop, CHOICE, timeout=timeout)
        return (event for event in events if event is not None)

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
        for self.case, reason in (("version","blocked"), ("missing_tier","subscription"), ("wrong_tier","subscription"),
                                  ("unsafe","blocked"), ("stale","selection"), ("substitute","selection"),
                                  ("downgrade","selection"), ("seal","blocked")):
            if self.case == "seal":
                self.seal.side_effect = providers.TutorError("blocked")
            with self.subTest(case=self.case), self.assertRaisesRegex(providers.TutorError, reason):
                list(self.turn())
        self.assertNotIn("session/prompt", [r["method"] for r in self.requests()])

    def test_turn_rejecting_tier_revokes_only_its_catalog_and_quota(self):
        quota = Mock(return_value=[("5h", 91, None)])
        registry = {"codex": providers.Provider("Codex", lambda: True, list, Mock(), quota=quota),
                    "antigravity": providers.Provider("Antigravity", lambda: True, acp.probe, acp.stream,
                                                       status=lambda: {"version": guard.VERSION}, quota=quota)}
        service = tutor.Tutor(self.root / "chat.sqlite", registry)
        cache = service.providers
        self.assertTrue(cache.catalog()[1]["models"])
        for key in registry:
            self.assertTrue(cache.quota(key)["windows"])
        data = dict(lesson=2, session="a"*32, request="b"*32, previous=None, question="synthetic",
                    context="", mode="derive", language="zh", **vars(CHOICE))
        self.case = "wrong_tier"
        events = []
        service.stream(data, service.begin(data), lambda *event: events.append(event))
        self.assertEqual(events[-1], ("error", "subscription"))
        self.case = "success"
        row = cache.catalog(provider="antigravity")[0]
        self.assertEqual(row["error"], "subscription")
        self.assertEqual(row["models"], [])
        self.assertNotIn("status", row)
        self.assertEqual(cache.quota("antigravity", refresh=True)["windows"], [])
        self.assertTrue(cache.quota("codex")["windows"])
        self.assertEqual(quota.call_count, 2)
        with self.assertRaisesRegex(providers.TutorError, "selection"):
            service.begin(data)
        self.assertNotIn("session/prompt", [r["method"] for r in self.requests()])
        self.assertTrue(cache.catalog(refresh=True, provider="antigravity")[0]["models"])
        self.assertEqual(cache.selection(data), CHOICE)
        self.assertTrue(cache.quota("antigravity")["windows"])
        self.assertEqual(quota.call_count, 3)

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
                if reason == "blocked":
                    self.assertEqual(service.providers.catalog(provider="antigravity")[0]["models"], [])
                    self.case = "success"
                    service.providers.catalog(refresh=True, provider="antigravity")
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
    def test_quota_only_reports_gemini_without_inference(self):
        from backend.antigravity import quota_windows
        groups = [{"name":"Other", "buckets":[]}, {"name":"Gemini Models","buckets":[
            {"window":"5h","remaining_fraction":0.25,"reset_time":"2026-01-01T00:00:00Z"},
            {"window":"weekly","remaining_fraction":1}]}]
        data = dict(status="SUCCESS", num_turns=0, usage={"total_tokens":0},
                    command={"name":"usage","data":{"groups":groups}})
        self.assertEqual(list(quota_windows(data)), [("5h",25,1767225600), ("weekly",100,None)])
        for bad in (dict(num_turns=1), dict(num_turns=False), dict(num_turns=0.0),
                    dict(usage={"total_tokens":1}), dict(usage={"total_tokens":False}),
                    dict(usage={"total_tokens":0.0}), dict(status="ERROR")):
            with self.assertRaises(providers.TutorError):
                list(quota_windows({**data, **bad}))
        primary = groups[1]["buckets"][0]
        primary["reset_time"] = ""
        self.assertEqual(list(quota_windows(data)), [("5h",25,None), ("weekly",100,None)])
        # A malformed bucket must neither invent a reset nor hide its neighbour.
        for bad in ("not-a-date", "2026-01-01T00:00:00", 0, False, []):
            primary["reset_time"] = bad
            self.assertEqual(list(quota_windows(data)), [("weekly",100,None)])
        primary["reset_time"] = None
        for bad in (-0.1, 1.1, True, float("nan"), "0.2"):
            primary["remaining_fraction"] = bad
            self.assertEqual(list(quota_windows(data)), [("weekly",100,None)])
        groups[1]["buckets"][1]["remaining_fraction"] = False
        self.assertEqual(list(quota_windows(data)), [])

    def test_usage_process_is_disposable_bounded_and_has_no_learning_input(self):
        # Substitute the executable only. Exercise the production usage command,
        # isolation setup, pipes and process-group cleanup with synthetic output.
        build = guard.Build(Path("/fake/agy"), guard.VERSION, guard.DIGEST)
        packet = dict(status="SUCCESS", num_turns=0, usage={"total_tokens": 0},
                      command={"name":"usage", "data":{"groups":[{"name":"Gemini Models",
                               "buckets":[{"window":"5h", "remaining_fraction":0.125}]}]}})
        original, read = subprocess.Popen, acp.read_usage
        children = []

        def launch(cmd, **options):
            env = options["env"]
            self.assertEqual(cmd[:2], ["/usr/bin/sandbox-exec", "-p"])
            self.assertEqual(cmd[-2:], ["usage", "--json"])
            self.assertNotIn("acp", cmd)
            self.assertIs(json.loads(cmd[cmd.index("--settings")+1])["useG1Credits"], False)
            self.assertTrue(options["start_new_session"])
            self.assertEqual(set(env), {"HOME","TMPDIR","PATH","LANG","GODEBUG","HTTPS_PROXY"})
            self.assertEqual(env["HTTPS_PROXY"], "http://127.0.0.1:1234")
            root = options["cwd"].parent
            home = Path(env["HOME"])
            self.assertEqual(home, root / "tmp/home")
            self.assertEqual(os.readlink(home / ".gemini"), str(root / ".gemini"))
            for name in ("Library/Keychains", "Library/Application Support/Antigravity/credential-user-scope"):
                self.assertEqual(os.readlink(home / name), "/Users/test/" + name)
            code = "import sys,time,os; assert sys.stdin.read()==''; " + script
            proc = original([sys.executable, "-I", "-B", "-u", "-c", code], **options)
            children.append(proc)
            return proc

        with tempfile.TemporaryDirectory() as folder, patch.object(guard, "TEMP_ROOT", folder), \
                patch.object(Path, "home", return_value=Path("/Users/test")), \
                patch.object(guard, "clone", return_value=build.digest), \
                patch.object(guard, "relay", side_effect=lambda: nullcontext(1234)), \
                patch.object(acp.agy_upgrade.gate, "current", return_value=build), \
                patch.object(guard.subprocess, "Popen", side_effect=launch), \
                patch.object(acp, "MAX_PACKET", 1024):
            for script, failure in [(f"print({json.dumps(packet)!r})", None),
                                    ("sys.exit(1)", "provider"),
                                    ("print('x'*2048); time.sleep(10)", "provider"),
                                    ("time.sleep(10)", "timeout"),
                                    ("os.close(1); time.sleep(10)", "timeout")]:
                timeout = 0.2 if failure == "timeout" else 3
                with self.subTest(script=script), patch.object(acp, "read_usage", lambda p: read(p, timeout)):
                    if failure:
                        with self.assertRaisesRegex(providers.TutorError, failure):
                            acp.quota()
                    else:
                        self.assertEqual(acp.quota(), [("5h",12.5,None)])
                    self.assertIsNotNone(children[-1].returncode)
                    with self.assertRaises(ProcessLookupError):
                        os.killpg(children[-1].pid, 0)
                    self.assertEqual(list(Path(folder).iterdir()), [])

    def test_executable_pin_isolated_settings_and_minimal_env(self):
        def copy(args, **opts):
            Path(args[-1]).write_bytes(b"synthetic")
        keys = {"GEMINI_API_KEY": "test", "GOOGLE_API_KEY": "test", "ANTIGRAVITY_API_KEY": "test"}
        with tempfile.TemporaryDirectory() as folder, patch.object(guard.subprocess, "run", copy), \
                patch.object(Path, "home", return_value=Path("/Users/test")), patch.dict(os.environ, keys):
            root = Path(folder)
            source = root / "agy"
            source.touch()
            with self.assertRaisesRegex(providers.TutorError, "blocked"):
                guard.prepare(root / "bad", 1234, "test", guard.Build(source, guard.VERSION, guard.DIGEST))
            with patch.object(guard, "DIGEST", hashlib.sha256(b"synthetic").hexdigest()):
                cmd, env, cwd, _ = guard.prepare(root, 1234, "guide", guard.Build(source, guard.VERSION, guard.DIGEST))
            self.assertIn("--include-default-customizations=false", cmd)
            self.assertEqual(set(env), {"PATH","HOME","TMPDIR","GODEBUG","LANG","HTTPS_PROXY"})
            self.assertIn("tools: []", (cwd/".agents/agents/studio-tutor.md").read_text())
            config = json.loads((root/".gemini/antigravity-cli/settings.json").read_text())
            self.assertEqual(json.loads(cmd[cmd.index("--settings")+1]), config)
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

    def test_agent_and_settings_evidence_is_required_before_parent_reads(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(guard, "revoke"):
            root = Path(tmp)
            settings, mcp, legacy = (root / name for name in ("settings.json", "mcp_config.json", "config.json"))
            agents = [root / which / "studio-tutor.md" for which in ("workspace", "global")]
            files = {path:"expected" for path in (settings, mcp, legacy, *agents)}
            for path in files:
                path.parent.mkdir(exist_ok=True)
                path.write_text(files[path])

            def access(*opened):
                for path in files:
                    os.utime(path, (1 if path in opened else 0, 1))
                guard.seal(Mock(), root, files)

            for agent in agents:
                access(settings, mcp, agent)
            for opened in ((settings, mcp), (settings, *agents), (legacy, mcp, *agents)):
                with self.assertRaisesRegex(providers.TutorError, "blocked"):
                    access(*opened)
            for path in (legacy, agents[1]):
                path.write_text("altered")
                with self.assertRaisesRegex(providers.TutorError, "blocked"):
                    access(settings, mcp, agents[0])
                path.write_text(files[path])

    def test_prefer_standard_install_then_absolute_path(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(Path, "home", return_value=Path(tmp)):
            home = Path(tmp)
            default, other = home / ".local/bin/agy", home / "bin/agy"
            for path in (default, other):
                path.parent.mkdir(parents=True)
                path.touch(mode=0o700)
            with patch.dict(os.environ, {"PATH":str(other.parent)}):
                self.assertEqual(guard.executable(), default)
                default.unlink()
                self.assertEqual(guard.executable(), other)
                with patch.object(guard.shutil, "which", return_value="./agy"):
                    self.assertEqual(guard.executable(), default)

    def test_proxy_priority_and_invalid_configuration_never_bypass_proxy(self):
        with patch.dict(os.environ, {"HTTPS_PROXY":"http://localhost:9876",
                                    "ALL_PROXY":"socks5://127.0.0.1:1234"}, clear=True), \
                patch.object(guard, "system_proxy") as system:
            self.assertEqual(guard.upstream(), ("http", 9876))
            del os.environ["HTTPS_PROXY"]
            self.assertEqual(guard.upstream(), ("socks5", 1234))
            for address in ("http://user@localhost:9999","http://remote.test:123","http://localhost:99999",
                            "socks5://127.0.0.1:0","https://localhost:123","http://[","http://localhost:9/path"):
                os.environ["ALL_PROXY"] = address
                with self.assertRaisesRegex(providers.TutorError, "proxy"):
                    guard.upstream()
            system.assert_not_called()

    def test_finder_system_proxy_or_no_proxy(self):
        with patch.dict(os.environ, {}, clear=True), patch.object(guard.platform, "system", return_value="Darwin"), \
                patch.object(guard.subprocess, "run") as command:
            def configure(text):
                command.return_value.stdout = ("<dictionary> {\n" + text + "}\n").encode()
                return guard.upstream()
            self.assertIsNone(configure(""))
            for prefix, scheme in (("HTTPS","http"), ("SOCKS","socks5")):
                self.assertEqual(configure(f"  {prefix}Enable : 1\n  {prefix}Proxy : localhost\n  {prefix}Port : 8800\n"),
                                 (scheme, 8800))
            for fields in ("  ProxyAutoConfigEnable : 1\n", "  ProxyAutoDiscoveryEnable : 1\n",
                           "  HTTPSEnable : 1\n  HTTPSProxy : example.org\n  HTTPSPort : 1234\n"):
                with self.assertRaisesRegex(providers.TutorError, "proxy"):
                    configure(fields)

    def test_scoped_proxy_cannot_disable_or_redirect_the_global_proxy(self):
        global_proxy = "  HTTPSEnable : 1\n  HTTPSProxy : localhost\n  HTTPSPort : 8888\n"
        scoped = ("  __SCOPED__ : <dictionary> {\n    en0 : <dictionary> {\n"
                  "      HTTPSEnable : 1\n      HTTPSProxy : localhost\n      HTTPSPort : 9999\n"
                  "    }\n  }\n")
        exceptions = "  ExceptionsList : <array> {\n    0 : *.local\n  }\n"
        with patch.dict(os.environ, {}, clear=True), patch.object(guard.platform, "system", return_value="Darwin"), \
                patch.object(guard.subprocess, "run") as command:
            def configure(text):
                command.return_value.stdout = ("<dictionary> {\n" + text + "}\n").encode()
                return guard.upstream()
            self.assertIsNone(configure(exceptions))
            for nested in (scoped, scoped.replace("Enable : 1", "Enable : 0")):
                self.assertEqual(configure(exceptions + global_proxy + nested), ("http", 8888))
            for bad in (scoped, global_proxy + "  HTTPSEnable : 0\n", "  HTTPSEnable : yes\n",
                        "    HTTPSEnable : 1\n", global_proxy + "  ProxyAutoConfigEnable : 1\n",
                        "  __SCOPED__ : <dictionary> {\n", "  HTTPSEnable : 1\n" + scoped):
                with self.subTest(fields=bad), self.assertRaisesRegex(providers.TutorError, "proxy"):
                    configure(bad)

    def test_loopback_proxy_only_gets_the_allowed_destination(self):
        host = b"www.googleapis.com"
        request = b"CONNECT " + host + b":443 HTTP/1.1\r\n"
        for scheme in ("socks5h", "http"):
            with self.subTest(scheme=scheme), socket.socket() as server, ThreadPoolExecutor(1) as pool:
                server.bind(("127.0.0.1", 0))
                server.listen()
                server.settimeout(3)
                def serve():
                    conn, _ = server.accept()
                    with conn:
                        conn.settimeout(3)
                        if scheme == "http":
                            expected = request + b"Host: " + host + b":443\r\n\r\n"
                            self.assertEqual(conn.recv(len(expected), socket.MSG_WAITALL), expected)
                            conn.sendall(b"HTTP/1.1 200 OK\r\n\r\n")
                        else:
                            self.assertEqual(conn.recv(3, socket.MSG_WAITALL), b"\x05\x01\x00")
                            conn.sendall(b"\x05\x00")
                            expected = b"\x05\x01\x00\x03" + bytes([len(host)]) + host + b"\x01\xbb"
                            self.assertEqual(conn.recv(len(expected), socket.MSG_WAITALL), expected)
                            conn.sendall(b"\x05\x00\x00\x01" + b"\x00" * 6)
                        self.assertEqual(conn.recv(4, socket.MSG_WAITALL), b"ping")
                        conn.sendall(b"pong")
                task = pool.submit(serve)
                with patch.object(guard, "upstream", return_value=(scheme, server.getsockname()[1])), \
                        guard.relay() as port:
                    with socket.create_connection(("127.0.0.1", port), timeout=2) as denied:
                        denied.sendall(b"CONNECT localhost:2310 HTTP/1.1\r\n\r\n")
                        self.assertEqual(denied.recv(1), b"")
                    with socket.create_connection(("127.0.0.1", port), timeout=2) as client:
                        client.sendall(request + b"Proxy-Authorization: dummy\r\n\r\n")
                        self.assertIn(b"200", guard.header(client))
                        client.sendall(b"ping")
                        self.assertEqual(client.recv(4, socket.MSG_WAITALL), b"pong")
                    task.result(3)
