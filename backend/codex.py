"""One ephemeral Codex App Server connection per question. No shell or remote listener."""
import json
import os
import selectors
import shutil
import subprocess
import tempfile
import threading
import time
from contextlib import suppress

if __package__:
    from .providers import Choice, DEFAULT, Provider, TutorError, identifier
else:
    from providers import Choice, DEFAULT, Provider, TutorError, identifier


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


def picker_model(item):
    if not isinstance(item, dict) or item.get("hidden"):
        return None
    modalities = item.get("inputModalities", ["text"])
    if not isinstance(modalities, list) or "text" not in modalities:
        return None
    model = item.get("model")
    efforts = item.get("supportedReasoningEfforts")
    # Only an explicit empty list advertises a fixed model. An incomplete
    # entry must not enable an unverified choice or discard its neighbours.
    if not identifier(model) or not isinstance(efforts, list):
        return None
    levels = []
    for entry in efforts:
        if not isinstance(entry, dict) or not identifier(entry.get("reasoningEffort")):
            return None
        levels.append(entry["reasoningEffort"])
    name = item.get("displayName")
    default = item.get("defaultReasoningEffort")
    return {"id": model, "name": name if isinstance(name, str) and name else model,
            "efforts": list(dict.fromkeys(levels)),
            "defaultEffort": default if default in levels else next(iter(levels), None)}


def exchange(proc, cwd, instructions, text, cancelled, timeout, choice, models, limits=None):
    deadline = time.monotonic() + timeout
    os.set_blocking(proc.stdin.fileno(), False)
    pending = bytearray()

    def send(method, params, seq=None):
        packet = {"method": method, "params": params}
        if seq is not None:
            packet["id"] = seq
        if not pending:
            poll.register(proc.stdin, selectors.EVENT_WRITE)
        pending.extend(json.dumps(packet, ensure_ascii=False).encode() + b"\n")

    def list_models(cursor=None):
        send("model/list", {"modelProvider": "openai", "includeHidden": False, "cursor": cursor}, 8)

    tick = time.monotonic()
    thread = turn = None
    cursors = set()  # check every page before turn/start, fail closed on cycles
    catalog = {}
    buffer = b""
    message = ""
    separate = False
    with selectors.DefaultSelector() as poll:
        poll.register(proc.stdout, selectors.EVENT_READ)
        send("initialize", {"clientInfo": {"name": "systems_ai_studio", "version": "1.0.0"},
                            "capabilities": {"experimentalApi": True}}, 1)
        while True:
            now = time.monotonic()
            if cancelled.is_set() or now >= deadline:
                if turn and not pending:
                    with suppress(OSError):  # best effort only, never wait for a stalled child
                        send("turn/interrupt", {"threadId": thread, "turnId": turn}, 7)
                        os.write(proc.stdin.fileno(), pending)
                raise TutorError("cancelled" if cancelled.is_set() else "timeout")
            if now - tick > 2:
                yield None  # also detect browser disconnects during startup or reasoning
                tick = now
            if b"\n" not in buffer:
                # Drain stdout even when the child has stopped reading a long prompt.
                for key, _ in poll.select(min(.15, deadline-now)):
                    if key.fileobj is proc.stdin:
                        with suppress(BlockingIOError):
                            written = os.write(key.fd, pending)
                            del pending[:written]
                            if not pending:
                                poll.unregister(proc.stdin)
                    else:
                        chunk = os.read(key.fd, 65536)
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
                if limits is not None:
                    send("account/rateLimits/read", {}, 9)
                    continue
                if models is not None:
                    list_models()
                    continue
                send("config/read", {"includeLayers": False, "cwd": cwd}, 3)
            elif limits is not None:
                if seq == 9:
                    limits.extend(quota_windows(result))
                    return
                if seq is not None:
                    raise TutorError("provider")
            elif seq == 8 and models is not None:
                if not isinstance(result["data"], list):
                    raise TutorError("provider")
                for item in result["data"]:
                    model = picker_model(item)
                    if model:
                        # Keep ambiguous IDs out of the allowlist across all pages.
                        key = model["id"]
                        catalog[key] = None if key in catalog else model
                cursor = result.get("nextCursor")
                if cursor is None:
                    models.extend(item for item in catalog.values() if item is not None)
                    return
                if not isinstance(cursor, str) or not cursor or cursor in cursors:
                    raise TutorError("provider")
                cursors.add(cursor)
                list_models(cursor)
            elif models is not None:
                if seq is not None:
                    raise TutorError("provider")
            elif seq == 3:
                # Empty maps merge with user settings. Disable each configured server by name.
                disabled = {name: {"enabled": False} for name in (result["config"].get("mcp_servers") or {})}
                send("thread/start", {
                    **({"model": choice.model} if choice.model else {}),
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
                actual = result.get("model")
                if choice.model and actual != choice.model:
                    raise TutorError("selection")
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
                if identifier(actual):
                    yield Choice("codex", actual, choice.effort)
                send("turn/start", {"threadId": thread, "environments": [],
                                    **({"effort": choice.effort} if choice.effort else {}),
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
                elif method == "item/agentMessage/delta" or (
                        method == "item/completed" and data["item"]["type"] == "agentMessage"):
                    # An item may arrive as deltas, just a completion, or both.
                    # Separate successive messages, never chunks of one message.
                    if method == "item/completed":
                        final = data["item"]["text"]
                        delta = final[len(message):] if final.startswith(message) else ""
                    else:
                        delta = data["delta"]
                    if delta:
                        yield ("\n\n" if separate else "") + delta
                        separate = False
                        message += delta
                    if method == "item/completed" and message:
                        separate = True
                        message = ""
                elif method == "turn/completed" and data["turn"]["id"] == turn:
                    if data["turn"]["status"] != "completed":
                        raise failure(data["turn"].get("error"))
                    return


def answer(instructions, text, cancelled, timeout=240, *, choice=DEFAULT, models=None, limits=None):
    env = {k: v for k, v in os.environ.items() if k not in
           ("OPENAI_API_KEY", "CODEX_API_KEY", "OPENAI_BASE_URL", "CODEX_THREAD_ID")}
    try:
        with tempfile.TemporaryDirectory(prefix="studio-tutor-") as cwd:
            with subprocess.Popen(command(), cwd=cwd, env=env, stdin=subprocess.PIPE,
                                  stdout=subprocess.PIPE, stderr=subprocess.DEVNULL) as proc:
                try:
                    yield from exchange(proc, cwd, instructions, text, cancelled, timeout, choice, models, limits)
                finally:
                    with suppress(OSError):
                        proc.stdin.close()
                    try:
                        proc.wait(timeout=1)
                    except subprocess.TimeoutExpired:
                        proc.kill()
    except (OSError, ValueError, TypeError, KeyError, AttributeError) as exc:
        raise TutorError("provider") from exc


def probe():
    models = []
    # This branch stops at model/list, before config/read or thread/start.
    for _ in answer("", "", threading.Event(), timeout=10, models=models):
        pass
    return models


def stream(instructions, text, stop, choice):
    return answer(instructions, text, stop, choice=choice)


# Absolute percentage points. Only absorb roundoff at the two endpoints.
PERCENT_TOLERANCE = 0.00001


def quota_windows(result):
    limits = (result.get("rateLimitsByLimitId") or {}).get("codex") or result["rateLimits"]
    if limits.get("limitId") != "codex":
        raise TutorError("provider")
    for key in ("primary", "secondary"):
        row = limits.get(key)
        if not isinstance(row, dict):
            continue
        minutes = row.get("windowDurationMins")
        used = row.get("usedPercent")
        if (minutes not in (300, 10080) or type(used) not in (int, float)
                or not -PERCENT_TOLERANCE <= used <= 100 + PERCENT_TOLERANCE):
            continue
        reset = row.get("resetsAt")
        if type(reset) is float and reset.is_integer():
            reset = int(reset)
        if type(reset) is int and reset == 0:
            reset = None
        period = "5h" if minutes == 300 else "weekly"
        yield period, 100 - min(100, max(0, used)), reset


def quota():
    limits = []
    for _ in answer("", "", threading.Event(), timeout=12, limits=limits):
        pass
    return limits


ADAPTER = Provider("Codex", lambda: bool(executable()), probe, stream, quota=quota)
