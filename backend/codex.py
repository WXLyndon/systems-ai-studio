"""One ephemeral Codex App Server connection per question. No shell or remote listener."""
import json
import os
import selectors
import shutil
import subprocess
import tempfile
import time
from contextlib import suppress


class TutorError(Exception):
    """Only stable error codes may leave the adapter."""


def executable():
    return shutil.which("codex") or shutil.which("codex", path="/opt/homebrew/bin:/usr/local/bin")


def command():
    binary = executable()
    if not binary:
        raise TutorError("missing")
    args = [binary, "app-server", "--stdio", "-c", 'web_search="disabled"',
            "-c", "project_doc_max_bytes=0"]
    for flag in ("shell_tool", "unified_exec", "shell_snapshot", "apps", "plugins",
                 "hooks", "memories", "multi_agent"):
        args.extend(["--disable", flag])
    return args


def failure(error):
    # Provider errors may contain input, account details and local paths.
    info = str(error).lower()
    if any(x in info for x in ("usage_limit", "usagelimit", "usage limit", "rate limit", "429")):
        return TutorError("limit")
    if any(x in info for x in ("unauthorized", "authentication", "401")):
        return TutorError("login")
    return TutorError("provider")


def exchange(proc, cwd, instructions, text, cancelled, timeout):
    def send(method, params, seq=None):
        packet = {"method": method, "params": params}
        if seq is not None:
            packet["id"] = seq
        proc.stdin.write(json.dumps(packet, ensure_ascii=False).encode() + b"\n")
        proc.stdin.flush()

    send("initialize", {"clientInfo": {"name": "systems_ai_studio", "version": "1.0.0"},
                        "capabilities": {"experimentalApi": True}}, 1)
    deadline = time.monotonic() + timeout
    tick = time.monotonic()
    thread = turn = None
    cursors = set()  # check every page before turn/start, fail closed on cycles
    buffer = b""
    message = ""
    with selectors.DefaultSelector() as poll:
        poll.register(proc.stdout, selectors.EVENT_READ)
        while True:
            now = time.monotonic()
            if cancelled.is_set() or now > deadline:
                if turn:
                    with suppress(OSError):  # the child may already have closed stdin
                        send("turn/interrupt", {"threadId": thread, "turnId": turn}, 7)
                raise TutorError("cancelled" if cancelled.is_set() else "timeout")
            if now - tick > 2:
                yield None  # also detect browser disconnects during startup or reasoning
                tick = now
            if b"\n" not in buffer:
                if not poll.select(.15):
                    continue
                chunk = os.read(proc.stdout.fileno(), 65536)
                if not chunk or len(buffer) > 4 * 1024 * 1024:
                    raise TutorError("provider")
                buffer += chunk
                continue
            line, buffer = buffer.split(b"\n", 1)
            packet = json.loads(line)
            method, seq = packet.get("method"), packet.get("id")
            if method and seq is not None:
                raise TutorError("blocked")  # never grant tool, auth or permission requests
            if packet.get("error"):
                raise failure(packet["error"])
            result = packet.get("result")
            if seq == 1:
                send("initialized", {})
                send("account/read", {"refreshToken": False}, 2)
            elif seq == 2:
                if (result.get("account") or {}).get("type") != "chatgpt":
                    raise TutorError("login")
                send("config/read", {"includeLayers": False, "cwd": cwd}, 3)
            elif seq == 3:
                # Empty maps merge with user settings. Disable each configured server by name.
                disabled = {name: {"enabled": False} for name in (result["config"].get("mcp_servers") or {})}
                send("thread/start", {
                    "config": {"mcp_servers": disabled},
                    "cwd": cwd, "ephemeral": True, "environments": [], "useSearchMcp": False,
                    "sandbox": "read-only", "approvalPolicy": "never", "modelProvider": "openai",
                    "developerInstructions": instructions,
                }, 4)
            elif seq == 4:
                sandbox = result["sandbox"]
                if (result["modelProvider"] != "openai" or result["approvalPolicy"] != "never"
                        or sandbox["type"] != "readOnly" or sandbox.get("networkAccess")):
                    raise TutorError("blocked")
                thread = result["thread"]["id"]
                send("mcpServerStatus/list", {"threadId": thread, "detail": "toolsAndAuthOnly"}, 5)
            elif seq == 5:
                servers = result["data"]
                if not isinstance(servers, list) or any(
                    server.get("tools") != {} or server.get("toolsError") is not None for server in servers
                ):
                    raise TutorError("blocked")
                cursor = result.get("nextCursor")
                if cursor is not None:
                    if not isinstance(cursor, str) or not cursor or cursor in cursors:
                        raise TutorError("blocked")
                    cursors.add(cursor)
                    send("mcpServerStatus/list", {"threadId": thread, "detail": "toolsAndAuthOnly",
                                                  "cursor": cursor}, 5)
                    continue
                send("turn/start", {"threadId": thread, "environments": [], "effort": "low",
                                    "input": [{"type": "text", "text": text}]}, 6)
            elif seq == 6:
                turn = result["turn"]["id"]
            else:
                data = packet.get("params") or {}
                if not turn or data.get("threadId") != thread or data.get("turnId", turn) != turn:
                    continue
                if method == "item/started":
                    kind = data["item"]["type"]
                    if kind not in ("userMessage", "agentMessage", "reasoning"):
                        raise TutorError("blocked")
                elif method == "item/agentMessage/delta":
                    message += data["delta"]
                    yield data["delta"]
                elif method == "item/completed" and data["item"]["type"] == "agentMessage":
                    final = data["item"]["text"]
                    if final.startswith(message) and len(final) > len(message):
                        yield final[len(message):]
                    message = ""
                elif method == "turn/completed" and data["turn"]["id"] == turn:
                    if data["turn"]["status"] != "completed":
                        raise failure(data["turn"].get("error"))
                    return


def answer(instructions, text, cancelled, timeout=150):
    env = {k: v for k, v in os.environ.items() if k not in
           ("OPENAI_API_KEY", "CODEX_API_KEY", "OPENAI_BASE_URL", "CODEX_THREAD_ID")}
    try:
        with tempfile.TemporaryDirectory(prefix="studio-tutor-") as cwd:
            with subprocess.Popen(command(), cwd=cwd, env=env, stdin=subprocess.PIPE,
                                  stdout=subprocess.PIPE, stderr=subprocess.DEVNULL) as proc:
                try:
                    yield from exchange(proc, cwd, instructions, text, cancelled, timeout)
                finally:
                    with suppress(OSError):
                        proc.stdin.close()
                    try:
                        proc.wait(timeout=1)
                    except subprocess.TimeoutExpired:
                        proc.kill()
    except (OSError, ValueError, TypeError, KeyError, AttributeError) as exc:
        raise TutorError("provider") from exc
