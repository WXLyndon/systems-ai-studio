"""One Google AI Pro ACP session per catalog probe or tutor turn."""
import json
import os
import selectors
import subprocess
import threading
import time
from contextlib import suppress

if __package__:
    from . import agy_guard
    from .providers import Provider, TutorError
else:
    import agy_guard
    from providers import Provider, TutorError

# Only the direct Gemini families verified with this subscription. Names and
# eligible variants still have to be present in this session's ACP catalog.
FAMILIES = ("gemini-4-neon", "gemini-4-carbon", "gemini-helium", "gemini-4-hydrogen")
LEVELS = ("low", "medium", "high", "xhigh")
SUBSCRIPTION = "Google AI Pro"
MAX_PACKET = 4 * 1024 * 1024


def option(data, key):
    matches = [row for row in data["configOptions"] if row["id"] == key]
    if len(matches) != 1 or matches[0]["type"] != "select":
        raise TutorError("selection")
    return matches[0]


def catalog(session):
    tier = session.get("_meta", {}).get("antigravity", {}).get("tier", {})
    if tier.get("id") != "g1-pro-tier" or tier.get("name") != SUBSCRIPTION:
        raise TutorError("subscription")
    variants = {row["modelId"] for row in session["models"]["availableModels"]}
    names = {row["value"]: row["name"] for row in option(session, "model")["options"]}
    models = []
    for family in FAMILIES:
        if not isinstance(names.get(family), str) or not names[family]:
            continue
        efforts = [level for level in LEVELS if f"{family}-{level}" in variants]
        # A bare variant explicitly advertises a fixed model. Missing
        # variant information alone never grants a choice.
        if efforts or family in variants:
            models.append({"id": family, "name": names[family], "efforts": efforts,
                           "defaultEffort": "high" if "high" in efforts else next(iter(efforts), None)})
    if not models:
        raise TutorError("selection")
    return models


def confirm(data, choice, *, require_effort=True):
    if option(data, "mode")["currentValue"] != "default":
        raise TutorError("blocked")
    if option(data, "model")["currentValue"] != choice.model:
        raise TutorError("selection")
    if choice.effort is None:
        if any(row["id"] == "thought_level" for row in data["configOptions"]):
            raise TutorError("selection")
        return
    levels = option(data, "thought_level")
    if (choice.effort not in [row["value"] for row in levels["options"]]
            or (require_effort and levels["currentValue"] != choice.effort)):
        raise TutorError("selection")


def failure(error):
    info = str(error).lower()
    if any(s in info for s in ("quota", "resource_exhausted", "rate limit", "429")):
        return TutorError("limit")
    if error.get("code") == -32000 or "authentication" in info or "401" in info:
        return TutorError("login")
    if error.get("code") == -32602:
        return TutorError("selection")
    return TutorError("provider")


def encode(method, params, seq=None):
    packet = {"jsonrpc": "2.0", "method": method, "params": params}
    if seq is not None:
        packet["id"] = seq
    return json.dumps(packet, ensure_ascii=False).encode() + b"\n"


class Channel:
    """Bound both pipe directions, including while the CLI stops reading."""

    def __init__(self, proc, poll, stop, deadline):
        self.proc, self.poll, self.stop, self.deadline = proc, poll, stop, deadline
        self.tick = time.monotonic()
        self.buffer = bytearray()
        self.session = None
        self.choice = None
        self.streaming = False
        self.prompt_sent = False
        os.set_blocking(proc.stdin.fileno(), False)
        poll.register(proc.stdout, selectors.EVENT_READ)

    def update(self, params):
        update = params["update"]
        kind = update["sessionUpdate"]
        if self.session and params["sessionId"] != self.session:
            raise TutorError("blocked")
        if kind in ("available_commands_update", "usage_update", "session_info_update", "agent_thought_chunk"):
            return
        if kind == "config_option_update":
            if self.streaming:
                confirm(update, self.choice)
            return
        if kind == "agent_message_chunk" and self.streaming:
            content = update["content"]
            if content["type"] == "text" and isinstance(content["text"], str):
                yield content["text"]
                return
        # Includes tool_call, tool_call_update and any new interaction type.
        raise TutorError("blocked")

    def call(self, seq, method, **params):
        pending = memoryview(encode(method, params, seq))
        self.poll.register(self.proc.stdin, selectors.EVENT_WRITE)
        while True:
            now = time.monotonic()
            if self.stop.is_set() or now >= self.deadline:
                raise TutorError("cancelled" if self.stop.is_set() else "timeout")
            if now - self.tick >= 2:
                self.tick = now
                yield None
                continue
            end = self.buffer.find(b"\n")
            if end < 0:
                if len(self.buffer) > MAX_PACKET:
                    raise TutorError("length")
                for key, _ in self.poll.select(min(.1, self.deadline - now)):
                    if key.fileobj is self.proc.stdin:
                        with suppress(BlockingIOError):
                            pending = pending[os.write(key.fd, pending):]
                            if not pending:
                                self.poll.unregister(self.proc.stdin)
                                self.prompt_sent = method == "session/prompt"
                    else:
                        block = os.read(key.fd, 65536)
                        if not block:
                            raise TutorError("provider")
                        self.buffer.extend(block)
                continue
            if end > MAX_PACKET:
                raise TutorError("length")
            packet = json.loads(self.buffer[:end])
            del self.buffer[:end + 1]
            if packet.get("jsonrpc") != "2.0":
                raise TutorError("provider")
            if "method" in packet:
                if packet["method"] != "session/update" or "id" in packet:
                    raise TutorError("blocked")
                yield from self.update(packet["params"])
                continue
            if pending or type(packet.get("id")) is not int or packet["id"] != seq:
                raise TutorError("provider")
            if "error" in packet:
                raise failure(packet["error"])
            return packet["result"]


def exchange(channel, cwd, files, choice, text):
    init = yield from channel.call(1, "initialize", protocolVersion=1, clientCapabilities={})
    agent = init["agentInfo"]
    if (init["protocolVersion"] != 1 or agent["name"] != "Antigravity ACP Server"
            or agent["version"] != agy_guard.VERSION):
        raise TutorError("blocked")
    session = yield from channel.call(2, "session/new", cwd=str(cwd), mcpServers=[])
    models = catalog(session)
    agy_guard.seal(channel.proc, cwd, files)
    sid = session["sessionId"]
    if not isinstance(sid, str) or not sid or option(session, "mode")["currentValue"] != "default":
        raise TutorError("blocked")
    channel.session = sid
    if choice is None:
        return models
    if choice.provider != "antigravity" or not any(
            choice.model == row["id"] and choice.effort in (row["efforts"] or [None]) for row in models):
        raise TutorError("selection")
    for seq, config, value in ((3, "model", choice.model), (4, "thought_level", choice.effort)):
        if value is None:
            continue
        applied = yield from channel.call(seq, "session/set_config_option", sessionId=sid,
                                          configId=config, value=value)
        confirm(applied, choice, require_effort=config == "thought_level")
    yield choice
    channel.choice = choice
    channel.streaming = True
    try:
        result = yield from channel.call(5, "session/prompt", sessionId=sid,
                                         prompt=[{"type": "text", "text": text}])
    finally:
        # Don't append a second JSON object to a partially written prompt.
        if channel.prompt_sent and (channel.stop.is_set() or time.monotonic() >= channel.deadline):
            with suppress(OSError):
                os.write(channel.proc.stdin.fileno(), encode("session/cancel", {"sessionId": sid}))
                channel.proc.stdin.close()
                with suppress(subprocess.TimeoutExpired):
                    channel.proc.wait(timeout=.25)
    if result["stopReason"] != "end_turn":
        raise TutorError({"cancelled": "cancelled", "max_tokens": "length"}.get(result["stopReason"], "provider"))


def stream(instructions, text, stop, choice, timeout=240):
    deadline = time.monotonic() + timeout
    try:
        with agy_guard.isolated(instructions) as (proc, cwd, files), selectors.DefaultSelector() as poll:
            return (yield from exchange(Channel(proc, poll, stop, deadline), cwd, files, choice, text))
    except (OSError, subprocess.SubprocessError, AttributeError, TypeError, ValueError, KeyError,
            RecursionError) as exc:
        raise TutorError("provider") from exc


def probe():
    iterator = stream("", "", threading.Event(), None, timeout=20)
    while True:
        try:
            next(iterator)
        except StopIteration as result:
            return result.value


ADAPTER = Provider("Antigravity", agy_guard.available, probe, stream, SUBSCRIPTION)
