"""macOS isolation for the tested, signed Antigravity CLI."""
import ctypes
import hashlib
import json
import os
import platform
import re
import select
import signal
import socket
import socketserver
import subprocess
import tempfile
import threading
from contextlib import contextmanager, suppress
from pathlib import Path
from urllib.parse import urlsplit

if __package__:
    from .providers import TutorError
else:
    from providers import TutorError

# The CLI can update itself. Don't give an untested version a learning context.
TEMP_ROOT = "/private/tmp"
VERSION = "1.6.4"
DIGEST = "13582618a5470511c1fdecfb77f725757076785defb807e6803a06413e43f926"
AGENT = "studio-tutor"
SETTINGS = {"useG1Credits": False, "toolPermission": "strict", "permissions": {
    "deny": [f"{name}(*)" for name in ("read_file", "write_file", "read_url", "execute_url",
                                     "command", "unsandboxed", "mcp")]}}
DEFINITION = """---
name: studio-tutor
description: Plain text course tutor
tools: []
excludeDefaultComponents: true
---
Only answer in plain text. Do not access files, commands, URLs or other tools.
"""
HOSTS = {"daily-cloudcode-pa.googleapis.com", "oauth2.googleapis.com", "www.googleapis.com"}


def executable():
    return Path.home() / ".local/bin/agy"


def available():
    return (platform.system() == "Darwin" and platform.machine() == "arm64"
            and os.access(executable(), os.X_OK) and os.access("/usr/bin/sandbox-exec", os.X_OK))


def upstream():
    value = (os.getenv("https_proxy") or os.getenv("HTTPS_PROXY")
             or os.getenv("all_proxy") or os.getenv("ALL_PROXY"))
    if not value:
        return None
    url = urlsplit(value)
    if (url.scheme != "http" or url.hostname not in {"localhost", "127.0.0.1"}
            or url.username is not None or not url.port):
        raise TutorError("blocked")
    return "127.0.0.1", url.port


def header(sock):
    data = bytearray()
    while not data.endswith(b"\r\n\r\n"):
        chunk = sock.recv(4096)
        if not chunk or len(data) + len(chunk) > 8192:
            raise ValueError
        data.extend(chunk)
    return bytes(data).split(b"\r\n", 1)[0]


class Tunnel(socketserver.BaseRequestHandler):
    """Local CONNECT allowlist. Never terminate TLS or forward arbitrary headers."""
    def handle(self):
        with suppress(ValueError, OSError):
            client = self.request
            client.settimeout(5)
            line = header(client)
            host = next((h for h in HOSTS if line == f"CONNECT {h}:443 HTTP/1.1".encode()), None)
            if not host:
                return
            proxy = self.server.proxy
            with socket.create_connection(proxy or (host, 443), timeout=5) as remote:
                if proxy:
                    remote.sendall(line + f"\r\nHost: {host}:443\r\n\r\n".encode())
                    if header(remote).split()[1:2] != [b"200"]:
                        return
                client.sendall(b"HTTP/1.1 200 Connection Established\r\n\r\n")
                while not self.server.stop.is_set():
                    for source in select.select([client, remote], [], [], .2)[0]:
                        data = source.recv(65536)
                        if not data:
                            return
                        (remote if source is client else client).sendall(data)


@contextmanager
def relay():
    with socketserver.ThreadingTCPServer(("127.0.0.1", 0), Tunnel) as server:
        server.proxy = upstream()
        server.stop = threading.Event()
        thread = threading.Thread(target=server.serve_forever, args=(.1,))
        thread.start()
        try:
            yield server.server_address[1]
        finally:
            server.stop.set()
            server.shutdown()
            thread.join()


def profile(root, port):
    # The two binaries run with different permissions. The helper alone can
    # use the login keychain and can only be started before the rename.
    if not re.fullmatch(r"/Users/[a-zA-Z0-9._-]+", str(Path.home())):
        raise TutorError("blocked")
    return f"""(version 1)
(deny default)
(allow process-exec (literal "{root}/boot"))
(with-filter (process-path "{root}/boot")
  (allow process-fork)
  (allow file-read* file-map-executable process-exec (literal "/usr/bin/security"))
  (allow file-read* (literal "{Path.home()}/Library/Application Support/Antigravity/credential-user-scope")))
(with-filter (process-path "/usr/bin/security")
  (allow file-read* file-map-executable (literal "/usr/bin/security"))
  (allow file-read* (literal "{Path.home()}/Library/Keychains/login.keychain-db")
                    (literal "/Library/Keychains/System.keychain"))
  (allow file-read-metadata (literal "{Path.home()}") (literal "{Path.home()}/Library")
    (literal "{Path.home()}/Library/Keychains") (literal "{Path.home()}/Library/Keychains/login.keychain")
    (literal "/Library") (literal "/Library/Keychains") (literal "/Users")
    (literal "/private/var/run/systemkeychaincheck.done"))
  (allow network-outbound (literal "/private/var/run/systemkeychaincheck.socket"))
  (allow ipc-posix-shm* (ipc-posix-name "com.apple.AppleDatabaseChanged"))
  (allow file-read* (literal "/private/var/db/mds/messages/{os.getuid()}/se_SecurityMessages")))
(allow file-read* file-map-executable (literal "{root}/boot")
  (subpath "/System/Library") (subpath "/usr/lib"))
(allow file-read* (literal "/") (literal "/dev/null") (literal "/dev/random") (literal "/dev/urandom")
  (subpath "/usr/share/zoneinfo") (subpath "/private/var/db/timezone") (subpath "/usr/share/icu")
  (literal "/private/etc/hosts") (literal "/private/var/run/resolv.conf") (literal "/private/etc/ssl/cert.pem")
  (literal "/Library/Preferences/com.apple.security.plist"))
(allow file-read-metadata (literal "/System") (literal "/usr/bin") (literal "/dev")
  (literal "/private") (literal "/private/tmp") (literal "/etc") (literal "/var"))
(allow file-read* (literal "{root}") (literal "{root}/workspace")
  (subpath "{root}/workspace/.agents") (subpath "{root}/.gemini") (subpath "{root}/tmp"))
(allow file-write* (subpath "{root}/.gemini/antigravity-cli") (subpath "{root}/tmp") (literal "/dev/null"))
(deny file-write* (literal "{root}/.gemini/antigravity-cli/settings.json"))
(allow sysctl-read system-info)
(allow process-info* (target self))
(allow signal (target self))
(allow mach-lookup (global-name "com.apple.system.notification_center")
  (global-name "com.apple.system.opendirectoryd.membership") (global-name "com.apple.cfprefsd.daemon")
  (global-name "com.apple.cfprefsd.agent") (global-name "com.apple.system.secinitd")
  (global-name "com.apple.securityd") (global-name "com.apple.trustd") (global-name "com.apple.trustd.agent")
  (global-name "com.apple.SecurityServer") (global-name "com.apple.system.opendirectoryd.libinfo"))
(allow network-bind network-inbound (local tcp "localhost:*"))
(allow network-outbound (remote tcp "localhost:{port}"))
"""


def prepare(root, port, instructions):
    cwd = root / "workspace"
    gemini = root / ".gemini"
    app = gemini / "antigravity-cli"
    config = gemini / "config"
    for directory in (cwd / ".agents/agents", app, root / "tmp", config / "agents", config / "projects"):
        directory.mkdir(parents=True)
    # instructions is the server-generated teaching mode only. The question
    # and any learning materials go through stdin after seal() succeeds.
    agent = DEFINITION + instructions
    files = {app / "settings.json": json.dumps(SETTINGS), config / "config.json": json.dumps(SETTINGS),
             config / "mcp_config.json": '{"mcpServers":{}}', config / f"agents/{AGENT}.md": agent,
             cwd / f".agents/agents/{AGENT}.md": agent}
    for path, content in files.items():
        path.write_text(content, encoding="utf-8")
        os.utime(path, (0, path.stat().st_mtime))
    boot = root / "boot"
    subprocess.run(["/bin/cp", "-c", executable(), boot], check=True, timeout=8,
                   env={"PATH": "/usr/bin:/bin"}, stderr=subprocess.DEVNULL)
    with boot.open("rb") as binary:
        digest = hashlib.sha256()
        for chunk in iter(lambda: binary.read(1024 * 1024), b""):
            digest.update(chunk)
        if digest.hexdigest() != DIGEST:
            raise TutorError("blocked")
    env = dict(GODEBUG="netdns=go", HOME=str(Path.home()), TMPDIR=str(root / "tmp"),
               HTTPS_PROXY=f"http://127.0.0.1:{port}", PATH="/usr/bin:/bin", LANG="en_US.UTF-8")
    cmd = ["/usr/bin/sandbox-exec", "-p", profile(root, port), str(boot), "acp",
           "--gemini-dir", str(gemini), "--app-data-dir", "antigravity-cli",
           "--include-default-customizations=false", "--disable-telemetry", "--agent", AGENT,
           "--log-file", str(app / "run.log")]
    return cmd, env, cwd, files


def decision(pid, operation, path=None):
    try:
        check = ctypes.CDLL("/usr/lib/libsandbox.dylib").sandbox_check
    except (OSError, AttributeError) as exc:
        raise TutorError("blocked") from exc
    check.argtypes = [ctypes.c_int, ctypes.c_char_p, ctypes.c_int]
    # SANDBOX_FILTER_NONE or SANDBOX_FILTER_PATH, respectively.
    return check(pid, operation, 0) if path is None else check(pid, operation, 1, os.fsencode(path))


def seal(proc, cwd, files):
    root = cwd.parent
    if proc.poll() is not None or decision(proc.pid, b"process-fork") != 0:
        raise TutorError("blocked")
    if decision(proc.pid, b"file-read-data", "/usr/bin/security") != 0:
        raise TutorError("blocked")
    # macOS re-evaluates process-path after rename. Neither path can be
    # created or changed by the child. Refuse to proceed on other behaviour.
    (root / "boot").rename(root / "locked")
    for op, path in ((b"process-fork", None), (b"file-read-data", "/usr/bin/security"),
                     (b"file-read-data", cwd / "sample"), (b"file-write-create", cwd / "out"),
                     (b"file-read-data", Path.home() / "Library/Keychains/login.keychain-db")):
        if decision(proc.pid, op, path) != 1:
            raise TutorError("blocked")
    # An unknown --agent is silently accepted by this version. Require the
    # pinned binary to have opened our read-only files, including its agent.
    for path, content in files.items():
        if path.stat().st_atime <= 0 or path.read_text(encoding="utf-8") != content:
            raise TutorError("blocked")


@contextmanager
def isolated(instructions):
    if not available():
        raise TutorError("missing")
    with tempfile.TemporaryDirectory(prefix="studio-agy-", dir=TEMP_ROOT) as folder, relay() as port:
        root = Path(folder)
        cmd, env, cwd, files = prepare(root, port, instructions)
        with subprocess.Popen(cmd, cwd=cwd, env=env, start_new_session=True, bufsize=0,
                              stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL) as proc:
            try:
                yield proc, cwd, files
            finally:
                with suppress(OSError):
                    proc.stdin.close()
                with suppress(ProcessLookupError):
                    os.killpg(proc.pid, signal.SIGKILL)
                proc.wait()
