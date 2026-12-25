"""Trusted tutor adapters. Browser input can only select advertised options."""
import re
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from dataclasses import asdict, dataclass
from typing import Callable, Generator, Optional, Union


class TutorError(Exception):
    """Only stable error codes may leave an adapter."""

    codes = {"missing", "login", "blocked", "busy", "stale", "cancelled", "timeout",
             "limit", "storage", "selection", "length", "provider", "restart", "subscription", "proxy", "upgrade"}

    def __init__(self, code):
        super().__init__(code if isinstance(code, str) and code in self.codes else "provider")


class RefreshBusy(TutorError):
    """The refresh lock was busy and the adapter revalidated its existing admission."""

    def __init__(self, status):
        super().__init__("busy")
        self.status = status


def provider_failure(error):
    """Classify known protocol fields, never arbitrary numbers in request IDs."""
    if isinstance(error, dict):
        codes = [error.get(k) for k in ("httpStatusCode", "statusCode", "status", "code")]
        info = error.get("codexErrorInfo")
        if isinstance(info, dict):
            codes.extend(v.get("httpStatusCode") for v in info.values() if isinstance(v, dict))
        for code in codes:
            if code in (401, "401", 429, "429"):
                return TutorError("login" if code in (401, "401") else "limit")
        fields = (error.get("message"), error.get("code"), error.get("status"), error.get("type"), info)
        message = " ".join(v for v in fields if isinstance(v, str))
    else:
        message = str(error) if isinstance(error, (int, str)) else ""
    status = re.search(r"(?:^\s*|\b(?:http(?:/\d(?:\.\d)?)?|status(?: code)?)(?:\s+|\s*[:=]\s*))"
                       r"(401|429)(?=$|[\s:,])", message, re.I)
    if status:
        return TutorError("login" if status[1] == "401" else "limit")
    if re.search(r"\b(?:usage[ _]?limit|rate[ _]?limit|resource_exhausted|quota)", message, re.I):
        return TutorError("limit")
    if re.search(r"\b(?:unauthorized|authentication)", message, re.I):
        return TutorError("login")
    return TutorError("provider")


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
    subscription: Optional[str] = None
    status: Optional[Callable[[], dict]] = None
    quota: Optional[Callable[[], list]] = None


def identifier(value):
    return isinstance(value, str) and re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9._:/+-]{0,127}", value)


def quota_snapshot(rows):
    # Validate each display window independently after adapter-level account
    # and envelope checks. Never choose between two conflicting readings.
    windows = {}
    for row in rows:
        if not isinstance(row, (tuple, list)) or len(row) != 3:
            continue
        period, remaining, reset = row
        if (period not in ("5h", "weekly") or type(remaining) not in (int, float)
                or not 0 <= remaining <= 100):
            continue
        if reset is not None and (type(reset) is not int or not 0 < reset < 253402300800):
            continue
        windows[period] = None if period in windows else dict(period=period, remaining=remaining, reset=reset)
    return [windows[key] for key in sorted(windows) if windows[key] is not None]


class Providers:
    """Per-service cache. Probing never holds the chat lock or loads a journal."""

    admission_errors = {"missing", "login", "subscription", "upgrade", "blocked"}

    def __init__(self, adapters):
        self.adapters = adapters
        self.cache = {}
        self.probe_locks = {}
        self.quotas = {}
        self.quota_locks = {}
        self.lock = threading.Lock()

    def _available(self, key):
        try:
            return self.adapters[key].available()
        except Exception:  # Isolate adapter faults, including availability checks.
            return False

    def available(self):
        return any(self._available(key) for key in self.adapters)

    def info(self, key):
        """Cheap local metadata only. Never pick another adapter on the user's behalf."""
        adapter = self.adapters[key]
        available = self._available(key)
        row = {"id": key, "name": adapter.name, "available": available,
               "defaultChoice": asdict(DEFAULT) if available and key == DEFAULT.provider else None}
        if adapter.subscription:
            row["subscription"] = adapter.subscription
        return row

    def catalog(self, refresh=False, provider=None):
        if provider is not None and provider not in self.adapters:
            raise ValueError
        keys = [provider] if provider is not None else list(self.adapters)
        requested = time.monotonic()
        if len(keys) <= 1:
            return [self._probe(key, refresh, requested) for key in keys]
        with ThreadPoolExecutor(max_workers=len(keys)) as pool:
            return list(pool.map(lambda key: self._probe(key, refresh, requested), keys))

    def _probe(self, key, refresh, requested):
        # Coalesce concurrent refreshes for this provider only. Never hold the
        # cache lock across CLI I/O or make a send wait for a pending refresh.
        with self.lock:
            gate = self.probe_locks.setdefault(key, threading.Lock())
        with gate:
            with self.lock:
                original = self.cache.get(key)
                stamp, previous = original or (0, None)
                if (previous is not None and (not refresh or stamp >= requested)
                        and requested - stamp < (15 if previous.get("error") else 300)):
                    return previous
            row = {**self.info(key), "models": []}
            busy = False
            try:
                if not row["available"]:
                    raise TutorError("missing")
                adapter = self.adapters[key]
                models = adapter.probe()
                if adapter.status:
                    row["status"] = adapter.status()
                row["models"] = models
            except TutorError as exc:
                if (isinstance(exc, RefreshBusy) and previous and previous.get("models")
                        and not previous.get("error") and previous.get("status") == exc.status):
                    # A transient warning, not a new probe result or a TTL renewal.
                    busy = True
                row["error"] = str(exc)
            except Exception:
                row["error"] = "provider"
            with self.lock:
                # A turn can revoke admission while this probe is in flight.
                if self.cache.get(key) is not original:
                    return self.cache[key][1]
                if busy:
                    return {**previous, "error": "busy"}
                self.cache[key] = (time.monotonic(), row)
                if self._quota_blocked(key):
                    self.quotas.pop(key, None)
            return row

    def invalidate(self, key, reason):
        if reason not in self.admission_errors:
            return
        row = {**self.info(key), "models": [], "error": reason}
        with self.lock:
            self.cache[key] = (time.monotonic(), row)
            self.quotas.pop(key, None)

    def _quota_blocked(self, key):
        _, row = self.cache.get(key, (0, {}))
        return row.get("error") in self.admission_errors

    def quota(self, key, refresh=False):
        if key not in self.adapters:
            raise ValueError
        requested = time.monotonic()
        with self.lock:
            gate = self.quota_locks.setdefault(key, threading.Lock())
        with gate:
            with self.lock:
                if self._quota_blocked(key):
                    return {"windows": []}
                catalog = self.cache.get(key)
                stamp, result = self.quotas.get(key, (0, None))
                if (result and (not refresh or stamp >= requested)
                        and requested - stamp < (60 if result["windows"] else 10)):
                    return result
            adapter = self.adapters[key]
            try:
                if not adapter.quota or not self._available(key):
                    raise TutorError("missing")
                windows = quota_snapshot(adapter.quota())
                if not windows:
                    raise ValueError
                result = dict(windows=windows, checked=int(time.time()))
            except Exception:
                result = {"windows": []}
            # A login or build change during CLI I/O must not revive a stale snapshot.
            with self.lock:
                if self.cache.get(key) is not catalog:
                    return {"windows": []}
                self.quotas[key] = (time.monotonic(), result)
            return result

    def selection(self, data):
        choice = DEFAULT
        if any(k in data for k in ("provider", "model", "effort")):
            choice = Choice(data["provider"], data["model"], data["effort"])
        if not identifier(choice.provider) or choice.provider not in self.adapters:
            raise ValueError
        if not self._available(choice.provider):
            self.invalidate(choice.provider, "missing")
            raise TutorError("missing")
        if choice == DEFAULT:
            return choice
        if not identifier(choice.model) or (choice.effort is not None and not identifier(choice.effort)):
            raise ValueError
        # Snapshot the last completed probe, including any failure.
        with self.lock:
            _, row = self.cache.get(choice.provider, (0, None))
        if row:
            for model in row["models"]:
                if model["id"] == choice.model and choice.effort in (model["efforts"] or [None]):
                    return choice
        raise TutorError("selection")
