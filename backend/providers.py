"""Trusted tutor adapters. Browser input can only select advertised options."""
import re
import threading
import time
from dataclasses import dataclass
from typing import Callable, Generator, Optional, Union


class TutorError(Exception):
    """Only stable error codes may leave an adapter."""

    codes = {"missing", "login", "blocked", "busy", "stale", "cancelled", "timeout",
             "limit", "storage", "selection", "length", "provider"}

    def __init__(self, code):
        super().__init__(code if isinstance(code, str) and code in self.codes else "provider")


@dataclass(frozen=True)
class Choice:
    provider: str
    model: Optional[str]
    effort: Optional[str]


DEFAULT = Choice("codex", None, "high")


@dataclass(frozen=True)
class Provider:
    name: str
    available: Callable[[], bool]
    probe: Callable[[], list]
    # Only final-answer text, heartbeats (None) and confirmed model metadata.
    stream: Callable[[str, str, threading.Event, Choice], Generator[Union[str, None, Choice], None, None]]


def identifier(value):
    return isinstance(value, str) and re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9._:/+-]{0,127}", value)


class Providers:
    """Per-service cache. Probing never holds the chat lock or loads a journal."""

    def __init__(self, adapters):
        self.adapters = adapters
        self.cache = {}
        self.lock = threading.Lock()

    def available(self):
        return any(adapter.available() for adapter in self.adapters.values())

    def catalog(self, refresh=False):
        requested = time.monotonic()
        with self.lock:
            result = []
            for key, adapter in self.adapters.items():
                stamp, row = self.cache.get(key, (0, None))
                # Coalesce simultaneous refreshes, including failures.
                if (row is None or (refresh and stamp < requested)
                        or requested - stamp >= (15 if row.get("error") else 300)):
                    row = {"id": key, "name": adapter.name, "models": []}
                    try:
                        if not adapter.available():
                            raise TutorError("missing")
                        row["models"] = adapter.probe()
                    except TutorError as exc:
                        row["error"] = str(exc)
                    self.cache[key] = (time.monotonic(), row)
                result.append(row)
            return result

    def selection(self, data):
        choice = DEFAULT
        if any(k in data for k in ("provider", "model", "effort")):
            choice = Choice(data["provider"], data["model"], data["effort"])
        if not identifier(choice.provider) or choice.provider not in self.adapters:
            raise ValueError
        if choice == DEFAULT:
            return choice
        if not identifier(choice.model) or (choice.effort is not None and not identifier(choice.effort)):
            raise ValueError
        # A custom selection must come from this service's last successful
        # picker response. Never start a probe or substitute a model on send.
        _, row = self.cache.get(choice.provider, (0, None))
        if row:
            for model in row["models"]:
                if model["id"] == choice.model and choice.effort in (model["efforts"] or [None]):
                    return choice
        raise TutorError("selection")
