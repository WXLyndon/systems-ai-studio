"""Single-user, same-origin server for the compiled studio and its study journal."""
import argparse
import errno
import hashlib
import http.client
import json
import mimetypes
import re
import secrets
import sqlite3
import unicodedata
import webbrowser
from contextlib import closing
from decimal import Decimal
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

if __package__:
    from . import catalog, tutor
else:
    import catalog
    import tutor

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "dist"
DEFAULT_DB = ROOT / "local" / "studio.sqlite"
DEFAULT_LESSON = catalog.DEFAULT_LESSON
MAX_BYTES = 2 * 1024 * 1024
MAX_REVISION = 2**63 - 1
# The 2 MiB limit applies to the importable state, independent of revision digits.
MAX_PUT_BYTES = MAX_BYTES + len('{"revision":' + str(MAX_REVISION) + ',"state":}')
INSTANCE_HEADER = "X-Studio-Instance"
TABS = ("lecture", "concepts", "visualizer", "assignment", "quiz", "review")


def valid_chapter(record, prefix, size):
    indices = range(size)
    section = record.get(prefix + "Section", 0)
    answers = record.get(prefix + "Answers", {})
    known = record.get(prefix + "Known", [])
    if type(section) is not int or section not in indices:
        return False
    keys = {str(i) for i in indices}
    if not isinstance(answers, dict) or any(
        k not in keys or type(v) is not int or v not in range(3)
        for k, v in answers.items()
    ):
        return False
    if not isinstance(known, list) or any(type(i) is not int or i not in indices for i in known):
        return False
    return len(set(known)) == len(known)


ENTRY_ID = re.compile(r"0|[1-9][0-9]*")


def legacy_entries(entries):
    # Older versions accepted all str.isdigit keys. Promote only unambiguous
    # aliases and keep conflicting records under their original keys on disk.
    canonical = {k: v for k, v in entries.items() if ENTRY_ID.fullmatch(k)}
    aliases = {}
    for key in entries:
        if key in canonical:
            continue
        if not key.isdigit():
            raise ValueError("Invalid entry key")
        digits = "".join(str(unicodedata.digit(c)) for c in key)
        aliases.setdefault(digits.lstrip("0") or "0", []).append(key)
    conflicts = {}
    for target, keys in aliases.items():
        if target in canonical or len(keys) > 1:
            conflicts.update((k, entries[k]) for k in keys)
        else:
            canonical[target] = entries[keys[0]]
    return canonical, conflicts


def safe_numbers(value):
    # Include opaque extensions. A browser must never round them on its next save.
    if type(value) in (int, float):
        return abs(value) <= 2**53 - 1
    if isinstance(value, list):
        return all(map(safe_numbers, value))
    if isinstance(value, dict):
        return all(map(safe_numbers, value.values()))
    return True


def read_only_reason(state):
    if isinstance(state, dict) and state.get("course", catalog.course["course"]) != catalog.course["course"]:
        return "course"
    if not safe_numbers(state):
        return "number"


def browser_number_delta(value):
    """Byte difference from JSON.stringify for finite, safe-range JSON numbers."""
    if isinstance(value, dict):
        return sum(map(browser_number_delta, value.values()))
    if isinstance(value, list):
        return sum(map(browser_number_delta, value))
    if type(value) is not float:
        return 0
    # Both encoders use shortest round-trip digits. JavaScript drops .0 and
    # negative zero, spells 1e-06 as 0.000001, and spells 1e-07 as 1e-7.
    text = repr(value)
    if value.is_integer():
        browser = str(int(value))
    elif "e" in text and abs(value) >= 1e-6:
        browser = format(Decimal(text), "f")
    else:
        browser = text.replace("e-0", "e-")
    return len(browser) - len(text)


def check_state_size(state):
    payload = json.dumps(state, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    if len(payload.encode("utf-8")) + browser_number_delta(state) > MAX_BYTES:
        raise OverflowError


def valid_learning_path(path):
    if not isinstance(path, dict) or not isinstance(path.get("lessons"), dict):
        return False
    if "returnTo" in path and not tutor.valid_lesson(path["returnTo"]):
        return False
    for key, position in path["lessons"].items():
        if key not in catalog.LESSON_KEYS or not isinstance(position, dict):
            return False
        if "tab" in position and position["tab"] not in TABS:
            return False
        if "recap" in position and type(position["recap"]) is not bool:
            return False
        if "tinyOther" in position:
            other = position["tinyOther"]
            if key != "11" or type(other) is not int or other not in range(catalog.CHAPTER_LENGTHS["capstone"]):
                return False
        if "torchExtended" in position or "torchOther" in position:
            if key != "6" or type(position.get("torchExtended", False)) is not bool:
                return False
            other = position.get("torchOther", 0)
            limit = 4 if position.get("torchExtended") else catalog.CHAPTER_LENGTHS["torch"]
            if type(other) is not int or other not in range(limit):
                return False
        size = catalog.LECTURE_SIZES.get(key, 0)
        for field in ("sections", "revisit"):
            indices = position.get(field, [])
            if (not isinstance(indices, list) or len(indices) > size
                    or any(type(i) is not int or i not in range(size) for i in indices)
                    or len(set(indices)) != len(indices)):
                return False
        for field in ("quiz", "review"):
            if field in position and (type(position[field]) is not int or position[field] not in range(size)):
                return False
    return True


def valid_state(state, *, legacy=False):
    if not isinstance(state, dict) or not tutor.valid_lesson(state.get("lesson")):
        return False
    if not legacy and read_only_reason(state):
        return False
    if "learningPath" in state and not valid_learning_path(state["learningPath"]):
        return False
    if state.get("tab") not in TABS or state.get("language") not in ("stack", "split", "en", "zh"):
        return False
    entries = state.get("entries")
    if not isinstance(entries, dict):
        return False
    for key, record in entries.items():
        if not (key.isdigit() if legacy else ENTRY_ID.fullmatch(key)) or not isinstance(record, dict):
            return False
        for field in ("watched", "read", "lab", "practice", "favorite", "reviewed", *catalog.WORKSHOP_FLAGS):
            if not isinstance(record.get(field, False), bool):
                return False
        if not isinstance(record.get("note", ""), str):
            return False
        if "answer" in record and (type(record["answer"]) is not int or record["answer"] not in range(3)):
            return False
        if not all(valid_chapter(record, prefix, size) for prefix, size in catalog.CHAPTER_LENGTHS.items()):
            return False
    return True


def journal_view(state):
    result = {"state": state}
    # Old releases accepted any integer as the active lecture. Recover only
    # the pointer in the response. Keep the original row and all entries.
    if isinstance(state, dict) and type(state.get("lesson")) is int and not tutor.valid_lesson(state["lesson"]):
        result["recoveredLesson"] = state["lesson"]
        result["state"] = {**state, "lesson": DEFAULT_LESSON}
    if state is not None:
        if not valid_state(result["state"], legacy=True):
            raise ValueError("Invalid journal")
        entries = state["entries"]
        if any(not ENTRY_ID.fullmatch(key) for key in entries):
            cleaned, conflicts = legacy_entries(entries)
            result["originalEntries"] = entries
            result["conflictingKeys"] = sorted(conflicts)
            result["state"] = {**result["state"], "entries": cleaned}
    return result


class DuplicateKey(ValueError):
    pass


class UnsafeNumber(ValueError):
    pass


def unique_fields(pairs):
    obj = dict(pairs)
    if len(obj) != len(pairs):
        raise DuplicateKey
    return obj


def preview_import(raw):
    # Read the original bytes so duplicate JSON keys are still detectable.
    state = json.loads(raw.decode("utf-8-sig"), object_pairs_hook=unique_fields)
    reason = read_only_reason(state)
    if reason == "number":
        raise UnsafeNumber
    if not isinstance(state, dict) or reason:
        raise ValueError
    result = journal_view(state)
    if result.get("conflictingKeys"):
        raise DuplicateKey
    result["normalized"] = "originalEntries" in result
    result.pop("originalEntries", None)
    clean = result["state"]
    if not valid_state(clean):
        raise ValueError
    # writeStudy removes the optional course marker after verifying it.
    check_state_size({key: value for key, value in clean.items() if key != "course"})
    return result


class Journal:
    def __init__(self, path):
        self.path = path
        path.parent.mkdir(parents=True, exist_ok=True)
        with closing(sqlite3.connect(path)) as db, db:
            db.execute("""CREATE TABLE IF NOT EXISTS journal (
                id INTEGER PRIMARY KEY CHECK (id=1), revision INTEGER NOT NULL, data TEXT NOT NULL
            )""")
            db.execute("INSERT OR IGNORE INTO journal VALUES (1, 0, 'null')")

    def read(self):
        with closing(sqlite3.connect(self.path)) as db:
            version, raw = db.execute("SELECT revision, data FROM journal WHERE id=1").fetchone()
        state = json.loads(raw)
        reason = read_only_reason(state)
        if reason:
            # Keep the original JSON as text, before the browser parses any numbers.
            return {"revision": version, "readOnly": reason, "original": raw}
        return {"revision": version, **journal_view(state)}

    def save(self, revision, state):
        with closing(sqlite3.connect(self.path)) as db, db:
            # Clients only receive editable canonical IDs. Reattach hidden
            # collisions from this exact revision, never from a stale window.
            row = db.execute("SELECT data FROM journal WHERE id=1 AND revision=?", (revision,)).fetchone()
            if row is None:
                return False
            previous = json.loads(row[0])
            if previous is not None:
                if read_only_reason(previous):
                    return False
                if not isinstance(previous, dict) or not isinstance(previous.get("entries"), dict):
                    raise ValueError("Invalid saved entries")
                _, conflicts = legacy_entries(previous["entries"])
                if conflicts:
                    state = {**state, "entries": {**state["entries"], **conflicts}}
            result = db.execute(
                "UPDATE journal SET data=?, revision=revision+1 WHERE id=1 AND revision=?",
                (json.dumps(state, ensure_ascii=False), revision),
            )
            return result.rowcount == 1


class StudioHandler(BaseHTTPRequestHandler):
    def reply(self, status, data, mime="application/json", *, instance=None):
        body = data if isinstance(data, bytes) else json.dumps(data).encode()
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(body)))
        if instance is not None:
            self.send_header(INSTANCE_HEADER, instance)
        self.send_header("Cache-Control", "no-store" if mime == "application/json" else "no-cache")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Referrer-Policy", "strict-origin-when-cross-origin")
        self.end_headers()
        self.wfile.write(body)

    def allowed(self):
        hosts = {f"{name}:{self.server.server_port}" for name in ("127.0.0.1", "localhost")}
        host = self.headers.get("Host")
        return host in hosts and self.headers.get("Origin", f"http://{host}") == f"http://{host}"

    def same_instance(self):
        return self.headers.get(INSTANCE_HEADER) == self.server.instance

    def do_GET(self):
        if not self.allowed():
            return self.reply(403, "Invalid host or origin")
        path = urlsplit(self.path).path
        if path == "/api/studio":
            return self.reply(200, studio_info(self.server.journal.path))
        if path == "/api/journal":
            try:
                result = self.server.journal.read()
            except (sqlite3.Error, ValueError, RecursionError):
                return self.reply(500, "Unable to read journal")
            return self.reply(200, result, instance=self.server.instance)
        if path in ("/api/tutor", "/api/tutor/status", "/api/tutor/providers", "/api/tutor/quota") and not self.same_instance():
            return self.reply(409, "instance")
        if path == "/api/tutor/status":
            return self.reply(200, {"available": self.server.tutor.providers.available()})
        if path == "/api/tutor/quota":
            query = parse_qs(urlsplit(self.path).query, keep_blank_values=True)
            if (set(query) - {"provider", "refresh"} or len(query.get("provider", [])) != 1
                    or query.get("refresh", ["1"]) != ["1"]):
                return self.reply(400, "invalid")
            try:
                result = self.server.tutor.providers.quota(query["provider"][0], "refresh" in query)
            except ValueError:
                return self.reply(400, "invalid")
            return self.reply(200, result)
        if path == "/api/tutor/providers":
            query = parse_qs(urlsplit(self.path).query, keep_blank_values=True)
            keys = query.get("provider", [None])
            if len(keys) != 1:
                return self.reply(400, "invalid")
            try:
                rows = self.server.tutor.providers.catalog(query.get("refresh") == ["1"], keys[0])
            except ValueError:
                return self.reply(400, "invalid")
            return self.reply(200, rows)
        if path == "/api/tutor":
            try:
                query = parse_qs(urlsplit(self.path).query)
                data = self.server.tutor.history(int(query["lesson"][0]), query.get("session", [None])[0])
            except (KeyError, ValueError):
                return self.reply(400, "invalid")
            except sqlite3.Error:
                return self.reply(500, "storage")
            return self.reply(200, data)
        target = (DIST / ("index.html" if path == "/" else path.lstrip("/"))).resolve()
        if not target.is_relative_to(DIST) or not target.is_file():
            return self.reply(404, "Not found")
        self.reply(200, target.read_bytes(), mimetypes.guess_type(target)[0] or "application/octet-stream")

    def do_POST(self):
        if not self.allowed() or not self.headers.get("Origin"):
            return self.reply(403, "origin")
        if self.path == "/api/journal/preview":
            if self.headers.get_content_type() != "application/json":
                return self.reply(415, "invalid")
            try:
                size = int(self.headers.get("Content-Length", 0))
                if not 0 < size <= MAX_BYTES:
                    return self.reply(413, "size")
                preview = preview_import(self.rfile.read(size))
            except DuplicateKey:
                return self.reply(400, "duplicate")
            except UnsafeNumber:
                return self.reply(400, "number")
            except OverflowError:
                return self.reply(413, "size")
            except (ValueError, TypeError, RecursionError):
                return self.reply(400, "invalid")
            return self.reply(200, preview)
        if self.path not in ("/api/tutor/ask", "/api/tutor/cancel"):
            return self.reply(404, "invalid")
        if self.headers.get_content_type() != "application/json":
            return self.reply(415, "invalid")
        service = self.server.tutor
        try:
            size = int(self.headers.get("Content-Length", 0))
            if not 0 < size <= 256 * 1024:
                return self.reply(413, "length")
            # Consume a bounded upload before replying so even a long stale
            # question receives the conflict response instead of a reset.
            raw = self.rfile.read(size)
            if not self.same_instance():
                return self.reply(409, "instance")
            data = json.loads(raw, object_pairs_hook=unique_fields)
            if self.path == "/api/tutor/cancel":
                if not tutor.valid_id(data["request"]):
                    raise ValueError
                return self.reply(200, {"cancelled": service.cancel(data["request"])})
            job = service.begin(data)
        except (ValueError, KeyError, TypeError, RecursionError):
            return self.reply(400, "invalid")
        except tutor.TutorError as exc:
            return self.reply(409, str(exc))
        except sqlite3.Error:
            return self.reply(500, "storage")

        def emit(kind, text=""):
            if kind == "start":
                self.send_response(200)
                self.send_header("Content-Type", "application/x-ndjson")
                self.send_header("Cache-Control", "no-store")
                self.send_header("X-Content-Type-Options", "nosniff")
                self.end_headers()
            event = {"type": kind, "text": text}
            if kind == "done" and isinstance(text, dict):
                event = {"type": kind, "text": "", **text}
            self.wfile.write((json.dumps(event) + "\n").encode())
            self.wfile.flush()

        try:
            service.stream(data, job, emit)
        except OSError:
            job.stop.set()  # browser disconnected

    def do_PUT(self):
        if not self.allowed():
            return self.reply(403, "Invalid host or origin")
        if self.path != "/api/journal":
            return self.reply(404, "Not found")
        if self.headers.get_content_type() != "application/json":
            return self.reply(415, "Expected JSON")
        try:
            size = int(self.headers.get("Content-Length", 0))
            if not 0 < size <= MAX_PUT_BYTES:
                return self.reply(413, "Invalid size")
            request = json.loads(self.rfile.read(size), object_pairs_hook=unique_fields)
            revision, state = request["revision"], request["state"]
            if type(revision) is not int or not 0 <= revision < MAX_REVISION or not valid_state(state):
                raise ValueError
            check_state_size(state)
            if not self.same_instance():
                return self.reply(409, "Studio restarted")
            if not self.server.journal.save(revision, state):
                return self.reply(409, "Journal changed in another window")
        except OverflowError:
            return self.reply(413, "Invalid size")
        except (ValueError, KeyError, TypeError, RecursionError):
            return self.reply(400, "Invalid journal request")
        except sqlite3.Error:
            return self.reply(500, "Unable to save journal")
        self.reply(200, {"revision": revision + 1})


def tutor_path(db_path):
    # Only the built-in journal has a known legacy owner. Custom stems may
    # already be shared, so keep new filenames separate from all old sidecars.
    db_path = db_path.resolve()
    if db_path == DEFAULT_DB.resolve():
        return DEFAULT_DB.with_suffix(".tutor.sqlite").resolve()
    return db_path.with_name(db_path.name + ".tutor.sqlite3")


def studio_info(db_path):
    identity = f"{ROOT}\0{db_path.resolve()}".encode()
    return {"app": "systems-ai-studio", "instance": hashlib.sha256(identity).hexdigest()}


def running_studio(port, db_path):
    # Probe only the loopback listener. Don't follow redirects or read a journal.
    try:
        with closing(http.client.HTTPConnection("127.0.0.1", port, timeout=1)) as client:
            client.request("GET", "/api/studio")
            reply = client.getresponse()
            return (reply.status == 200 and reply.getheader("Content-Type") == "application/json"
                    and json.loads(reply.read(1024)) == studio_info(db_path))
    except (OSError, http.client.HTTPException, ValueError):
        return False


def create_server(port, db_path):
    server = ThreadingHTTPServer(("127.0.0.1", port), StudioHandler)
    try:
        # Unlike the launcher's stable path identity, this expires even after
        # restoring a copy of the same database at the same revision.
        server.instance = secrets.token_hex(16)
        server.journal = Journal(db_path)
        server.tutor = tutor.Tutor(tutor_path(db_path))
    except Exception:
        server.server_close()
        raise
    return server


def build_is_stale(index):
    built = index.stat().st_mtime_ns
    sources = [ROOT / name for name in ("index.html", "vite.config.ts", "package.json", "package-lock.json")]
    for folder in ("frontend", "content", "public"):
        sources.extend((ROOT / folder).rglob("*"))
    return any(p.is_file() and not p.name.startswith(".") and p.stat().st_mtime_ns > built
               for p in sources)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=2310)
    parser.add_argument("--db", type=Path, default=DEFAULT_DB)
    parser.add_argument("--open", action="store_true", help="Open the local studio in a browser")
    args = parser.parse_args()
    index = DIST / "index.html"
    if not index.is_file():
        parser.error("Build the frontend with npm run build first.")
    if build_is_stale(index):
        print("前端源码比当前构建新。请运行 npm run build 后刷新页面。", flush=True)
    try:
        server = create_server(args.port, args.db)
    except OSError as exc:
        if exc.errno != errno.EADDRINUSE:
            raise
        if args.open and running_studio(args.port, args.db):
            webbrowser.open(f"http://127.0.0.1:{args.port}/")
            return
        parser.error(f"端口 {args.port} 已被占用，请检查现有服务或使用 --port 指定其他端口。")
    with server:
        legacy = args.db.with_suffix(".tutor.sqlite")
        if legacy.exists() and not server.tutor.path.exists() and legacy.resolve() != server.tutor.path:
            print(f"检测到旧版对话库 {legacy}，因可能由多个学习库共用，已保留原件。"
                  f"当前对话库为 {server.tutor.path}，恢复方法见 README。", flush=True)
        address = f"http://127.0.0.1:{server.server_port}"
        print(f"Systems & AI Studio  {address}   Ctrl+C to stop", flush=True)
        if args.open:
            webbrowser.open(address)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
