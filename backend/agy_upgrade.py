"""Qualify a private CLI snapshot before exposing it to any learning data."""
import json
import os
import re
import subprocess
import tempfile
import threading
import time
from contextlib import contextmanager
from dataclasses import dataclass, replace
from pathlib import Path

if __package__:
    from . import agy_canary, agy_guard as guard
    from .providers import TutorError
else:
    import agy_canary
    import agy_guard as guard
    from providers import TutorError

REQUIREMENT = ('identifier "cli" and anchor apple generic and '
               'certificate 1[field.1.2.840.113635.100.6.2.6] exists and '
               'certificate leaf[field.1.2.840.113635.100.6.1.13] exists and '
               'certificate leaf[subject.OU] = "EQHXZ8M8AV"')
POLICY = 1
VALIDATOR = 1
GRACE = 30 * 86400
CACHE = Path(__file__).resolve().parents[1] / "local/agy"
SAFE_ENV = {"PATH": "/usr/bin:/bin"}


def system_build():
    result = subprocess.run(["/usr/bin/sw_vers", "-buildVersion"], env=SAFE_ENV, check=True,
                            timeout=3, capture_output=True, text=True).stdout.strip()
    if not re.fullmatch("[A-Za-z0-9]+", result):
        raise TutorError("blocked")
    return result


def patch_number(version):
    match = re.fullmatch(r"1\.6\.(0|[1-9][0-9]{0,5})", version)
    if not match or int(match[1]) < int(guard.VERSION.split(".")[-1]):
        raise TutorError("upgrade")
    return int(match[1])


def verify_signature(path):
    subprocess.run(["/usr/bin/codesign", "--verify", "--strict", "--all-architectures",
                    "-R=" + REQUIREMENT, path], check=True, timeout=12, env=SAFE_ENV, capture_output=True)


def qualify(path, digest):
    """Only called after signature verification. No network or login during these checks."""
    agy_canary.check()
    with tempfile.TemporaryDirectory(dir=guard.TEMP_ROOT) as temp:
        root = Path(temp)
        cmd, env, cwd, _ = guard.prepare(root, 0, "", guard.Build(path, "", digest), offline=True)

        def run(args, data=b""):
            return subprocess.run(args, cwd=cwd, env=env, input=data, capture_output=True, timeout=6)

        settings = cmd.index("--settings")
        result = run(cmd[:settings] + ["--version"])
        version = result.stdout.decode().strip()
        patch_number(version)
        if result.returncode or (version == guard.VERSION) != (digest == guard.DIGEST):
            raise TutorError("upgrade")

        # An ignored key or ignored --settings flag would pass a positive test.
        for key in guard.SETTINGS:
            invalid = cmd.copy()
            invalid[settings + 1] = json.dumps({**guard.SETTINGS, key: "invalid"})
            negative = run(invalid)
            expected = f'invalid value for setting "{key}"'.encode()
            if negative.returncode != 1 or expected not in negative.stderr:
                raise TutorError("upgrade")
        hello = run(cmd, b'{"jsonrpc":"2.0","id":1,"method":"initialize",'
                    b'"params":{"protocolVersion":1,"clientCapabilities":{}}}\n')
        packet = json.loads(hello.stdout)
        if (hello.returncode or packet["jsonrpc"] != "2.0" or type(packet["id"]) is not int
                or packet["id"] != 1 or "error" in packet):
            raise TutorError("upgrade")
        guard.verify_agent(packet["result"], version)
    return guard.Build(path, version, digest)


@contextmanager
def locked_cache():
    import fcntl

    if CACHE.resolve() != CACHE:
        raise TutorError("blocked")
    CACHE.mkdir(mode=0o700, parents=True, exist_ok=True)
    info = CACHE.stat()
    if CACHE.is_symlink() or info.st_uid != os.getuid() or info.st_mode & 0o077:
        raise TutorError("blocked")
    fd = os.open(CACHE / "lock", os.O_CREAT | os.O_WRONLY | os.O_NOFOLLOW | os.O_NONBLOCK, 0o600)
    with os.fdopen(fd, "w") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError as exc:
            raise TutorError("busy") from exc
        yield CACHE


def saved(root):
    # Disk only supplies candidates. It never grants admission to the runtime.
    index = root / "versions.json"
    if index.is_symlink():
        raise TutorError("blocked")
    if not index.exists():
        return []
    try:
        if not index.is_file() or index.stat().st_size > 4096:
            raise ValueError
        rows = json.loads(index.read_bytes())
        if not isinstance(rows, list) or not 1 <= len(rows) <= 2:
            raise ValueError
        for row in rows:
            if (not re.fullmatch("[a-f0-9]{64}", row["digest"]) or type(row["lastSeen"]) is not int
                    or not 0 < row["lastSeen"] <= time.time() or (root / row["digest"]).is_symlink()
                    or (row["version"] == guard.VERSION) != (row["digest"] == guard.DIGEST)):
                raise ValueError
        versions = [patch_number(r["version"]) for r in rows]
        if versions != sorted(set(versions), reverse=True) or len({r["digest"] for r in rows}) != len(rows):
            raise ValueError
        return rows
    except (ValueError, KeyError, TypeError, RecursionError) as exc:
        raise TutorError("blocked") from exc


def publish(root, stage, build, rows):
    """Publish the index last. A failed validation never rotates the two slots."""
    record = dict(version=build.version, digest=build.digest, lastSeen=int(time.time()))
    keep = [record] + [r for r in rows if r["digest"] != build.digest][:1]
    dest = root / build.digest
    index = stage / "versions.json"
    index.write_text(json.dumps(keep))
    if build.path.is_symlink() or guard.sha256(build.path) != build.digest:
        raise TutorError("blocked")
    new_file = not dest.exists()
    build.path.replace(dest)
    try:
        index.replace(root / "versions.json")
    except OSError:
        if new_file:
            dest.unlink(missing_ok=True)
        raise
    retained = {r["digest"] for r in keep}
    for row in rows:
        if row["digest"] not in retained:
            (root / row["digest"]).unlink(missing_ok=True)
    return record


@dataclass(frozen=True)
class Admission:
    build: guard.Build
    key: tuple
    last_seen: int
    fallback: bool


class Gate:
    """Cache checks in this process only. Readers see one immutable snapshot."""

    def __init__(self):
        self.lock = threading.Lock()
        self.active = None

    def current(self):
        entry = self.active
        if not entry or not 0 <= time.time() - entry.last_seen <= GRACE:
            raise TutorError("upgrade")
        try:
            if entry.key != (system_build(), entry.build.digest, POLICY, VALIDATOR):
                raise TutorError("upgrade")
        except (OSError, subprocess.SubprocessError) as exc:
            raise TutorError("upgrade") from exc
        return entry.build

    def status(self):
        entry = self.active
        if not entry:
            raise TutorError("upgrade")
        return {"version": entry.build.version, "fallback": entry.fallback}

    def probe(self, handshake):
        with self.lock:
            try:
                if not guard.available():
                    raise TutorError("missing")
                with locked_cache() as root:
                    return self._refresh(root, handshake)
            except Exception:
                self.active = None
                raise

    def _inspect(self, path, digest, system):
        verify_signature(path)
        key = (system, digest, POLICY, VALIDATOR)
        entry = self.active
        if entry and entry.key == key and 0 <= time.time() - entry.last_seen <= GRACE:
            return replace(entry.build, path=path), key, False
        return qualify(path, digest), key, True

    def _refresh(self, root, handshake):
        system = system_build()
        rows = saved(root)
        attempted = None
        failure = "upgrade"
        # Only try a different snapshot on a failed upgrade. A failed check
        # of the backup itself, account or quota ends this probe.
        for prior in [None, *rows]:
            if prior:
                if time.time() - prior["lastSeen"] > GRACE:
                    break
                if prior["digest"] == attempted:
                    continue
            source = root / prior["digest"] if prior else guard.executable()
            with tempfile.TemporaryDirectory(dir=root) as tmp:
                stage = Path(tmp)
                path = stage / "candidate"
                try:
                    digest = guard.clone(source, path)
                    if prior and digest != prior["digest"]:
                        raise TutorError("blocked")
                    attempted = digest
                    build, key, fresh = self._inspect(path, digest, system)
                    if any(digest == r["digest"] and build.version != r["version"] for r in rows):
                        raise TutorError("blocked")
                    if not prior and rows and digest != rows[0]["digest"]:
                        if patch_number(build.version) <= patch_number(rows[0]["version"]):
                            continue
                    models = handshake(build, fresh)
                    if not models:
                        raise TutorError("selection")
                except TutorError as exc:
                    if prior or str(exc) in ("login", "subscription", "proxy", "limit", "cancelled"):
                        raise
                    failure = str(exc)
                    continue
                except (OSError, subprocess.SubprocessError, ValueError, KeyError, TypeError) as exc:
                    if prior:
                        raise TutorError("upgrade") from exc
                    continue
                record = prior or publish(root, stage, build, rows)
                self.active = Admission(replace(build, path=root / digest), key, record["lastSeen"], bool(prior))
                return models
        raise TutorError(failure)


gate = Gate()
