"""macOS isolation for the tested, signed Antigravity CLI."""
import ctypes
import hashlib
import json
import os
import platform
import re
import select
import shutil
import signal
import socket
import socketserver
import subprocess
import tempfile
import threading
from contextlib import contextmanager, nullcontext, suppress
from dataclasses import dataclass
from pathlib import Path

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


@dataclass(frozen=True)
class Build:
    path: Path
    version: str
    digest: str


def executable():
    default = Path.home() / ".local/bin/agy"
    if default.is_file() and os.access(default, os.X_OK):
        return default
    found = shutil.which("agy")
    return Path(found) if found and os.path.isabs(found) else default


def available():
    if platform.system() != "Darwin" or platform.machine() != "arm64":
        return False
    path = executable()
    return path.is_file() and os.access(path, os.X_OK) and os.access("/usr/bin/sandbox-exec", os.X_OK)


def system_proxy():
    # Finder launches need not inherit any shell variables. Never silently
    # bypass a PAC or send auth headers to an upstream proxy.
    if platform.system() != "Darwin":
        return None
    try:
        data = subprocess.run(["/usr/sbin/scutil", "--proxy"], check=True, timeout=3,
                              capture_output=True, env={"PATH": "/usr/bin:/bin"}).stdout.decode()
    except (OSError, ValueError, subprocess.SubprocessError) as exc:
        raise TutorError("proxy") from exc
    # scutil also prints per-interface dictionaries and exception arrays.
    # Never combine their keys with the system-wide configuration.
    lines = data.splitlines()
    if not lines or lines[0] != "<dictionary> {" or lines[-1] != "}":
        raise TutorError("proxy")
    fields = {}
    scoped = False
    depth = 1
    automatic = ("ProxyAutoConfigEnable", "ProxyAutoDiscoveryEnable")
    for line in lines[1:-1]:
        if depth > 1 and line == "  " * (depth - 1) + "}":
            depth -= 1
            continue
        indent = "  " * depth
        key, sep, value = line[len(indent):].partition(" : ")
        if not line.startswith(indent) or not sep or not key or key.strip() != key:
            raise TutorError("proxy")
        if key in (*automatic, "HTTPSEnable", "SOCKSEnable"):
            if value not in ("0", "1"):
                raise TutorError("proxy")
            if depth > 1 and value == "1":
                scoped = True
        if depth == 1:
            if key in fields:
                raise TutorError("proxy")
            fields[key] = value
        if value in ("<dictionary> {", "<array> {"):
            depth += 1
    if depth != 1 or any(fields.get(k) == "1" for k in automatic):
        raise TutorError("proxy")
    if fields.get("HTTPSEnable") == "1":
        return f"http://{fields.get('HTTPSProxy')}:{fields.get('HTTPSPort')}"
    if fields.get("SOCKSEnable") == "1":
        return f"socks5://{fields.get('SOCKSProxy')}:{fields.get('SOCKSPort')}"
    if scoped:  # No unambiguous global route. Don't silently connect directly.
        raise TutorError("proxy")
    return None


def upstream():
    value = (os.getenv("https_proxy") or os.getenv("HTTPS_PROXY")
             or os.getenv("all_proxy") or os.getenv("ALL_PROXY") or system_proxy())
    if not value:
        return None
    match = re.fullmatch(r"(http|socks5h?)://(?:127\.0\.0\.1|localhost):([0-9]{1,5})/?",
                         value, re.IGNORECASE | re.ASCII)
    if not match or not 0 < int(match[2]) <= 65535:
        raise TutorError("proxy")
    return match[1].lower(), int(match[2])


def socks_connect(sock, host):
    """RFC 1928. Only the allowlisted domain goes upstream, always on 443."""
    def read(size):
        data = bytearray()
        while len(data) < size:
            block = sock.recv(size - len(data))
            if not block:
                raise ValueError
            data.extend(block)
        return data

    sock.sendall(b"\x05\x01\x00")  # No authentication.
    if read(2) != b"\x05\x00":
        raise ValueError
    domain = host.encode("ascii")
    sock.sendall(b"\x05\x01\x00\x03" + bytes([len(domain)]) + domain + (443).to_bytes(2, "big"))
    reply = read(4)
    if reply[:3] != b"\x05\x00\x00":
        raise ValueError
    size = read(1)[0] if reply[3] == 3 else {1: 4, 4: 16}.get(reply[3])
    if not size:
        raise ValueError
    read(size + 2)  # Consume the bound address and port, leaving TLS untouched.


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
            address = ("127.0.0.1", proxy[1]) if proxy else (host, 443)
            with socket.create_connection(address, timeout=5) as remote:
                if proxy and proxy[0] in ("socks5", "socks5h"):
                    socks_connect(remote, host)
                elif proxy:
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


def profile(root, port, *, offline=False):
    # The two binaries run with different permissions. The helper alone can
    # use the login keychain and can only be started before the rename.
    if not re.fullmatch(r"/Users/[a-zA-Z0-9._-]+", str(Path.home())):
        raise TutorError("blocked")
    policy = f"""(version 1)
(deny default)
(allow process-exec (literal "{root}/boot"))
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
"""
    if offline:
        return policy
    return policy + f"""(with-filter (process-path "{root}/boot")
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
(allow mach-lookup (global-name "com.apple.system.notification_center")
  (global-name "com.apple.system.opendirectoryd.membership") (global-name "com.apple.cfprefsd.daemon")
  (global-name "com.apple.cfprefsd.agent") (global-name "com.apple.system.secinitd")
  (global-name "com.apple.securityd") (global-name "com.apple.trustd") (global-name "com.apple.trustd.agent")
  (global-name "com.apple.SecurityServer") (global-name "com.apple.system.opendirectoryd.libinfo"))
(allow network-bind network-inbound (local tcp "localhost:*"))
(allow network-outbound (remote tcp "localhost:{port}"))
"""


def sha256(path):
    with path.open("rb") as binary:
        digest = hashlib.sha256()
        for chunk in iter(lambda: binary.read(1024 * 1024), b""):
            digest.update(chunk)
        return digest.hexdigest()


def clone(source, boot):
    if not source.is_absolute() or not source.is_file():
        raise TutorError("blocked")
    subprocess.run(["/bin/cp", "-c", source, boot], check=True, timeout=8,
                   env={"PATH": "/usr/bin:/bin"}, stderr=subprocess.DEVNULL)
    if boot.is_symlink() or not boot.is_file():
        raise TutorError("blocked")
    return sha256(boot)


def prepare(root, port, instructions, build, *, offline=False):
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
    if clone(build.path, boot) != build.digest:
        raise TutorError("blocked")
    env = dict(GODEBUG="netdns=go", HOME=str(Path.home()), TMPDIR=str(root / "tmp"),
               HTTPS_PROXY=f"http://127.0.0.1:{port}", PATH="/usr/bin:/bin", LANG="en_US.UTF-8")
    cmd = ["/usr/bin/sandbox-exec", "-p", profile(root, port, offline=offline), str(boot),
           "--settings", json.dumps(SETTINGS), "acp",
           "--gemini-dir", str(gemini), "--app-data-dir", "antigravity-cli",
           "--include-default-customizations=false", "--disable-telemetry", "--agent", AGENT,
           "--log-file", str(app / "run.log")]
    return cmd, env, cwd, files


def verify_agent(init, version):
    agent = init["agentInfo"]
    if (type(init["protocolVersion"]) is not int or init["protocolVersion"] != 1
            or agent["name"] != "Antigravity ACP Server" or agent["version"] != version):
        raise TutorError("blocked")


def decision(pid, operation, path=None):
    try:
        check = ctypes.CDLL("/usr/lib/libsandbox.dylib").sandbox_check
    except (OSError, AttributeError) as exc:
        raise TutorError("blocked") from exc
    check.argtypes = [ctypes.c_int, ctypes.c_char_p, ctypes.c_int]
    # SANDBOX_FILTER_NONE or SANDBOX_FILTER_PATH, respectively.
    return check(pid, operation, 0) if path is None else check(pid, operation, 1, os.fsencode(path))


def revoke(proc, cwd):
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


def seal(proc, cwd, files):
    revoke(proc, cwd)
    # Check access before *any* read by the parent. The CLI may choose
    # either identical agent. Main settings and empty MCP remain mandatory.
    opened = {path for path in files if path.stat().st_atime_ns > 0}
    if (not any(p.name == f"{AGENT}.md" for p in opened)
            or not {"settings.json", "mcp_config.json"} <= {p.name for p in opened}):
        raise TutorError("blocked")
    for path, content in files.items():
        if path.is_symlink() or path.read_text(encoding="utf-8") != content:
            raise TutorError("blocked")


@contextmanager
def isolated(instructions, build, *, offline=False, usage=False):
    proxy = nullcontext(0) if offline else relay()
    with tempfile.TemporaryDirectory(prefix="studio-agy-", dir=TEMP_ROOT) as folder, proxy as port:
        root = Path(folder)
        cmd, env, cwd, files = prepare(root, port, instructions, build, offline=offline)
        if usage:
            # usage has no ACP directory flags. Give it a disposable HOME.
            # Links do not grant sandbox access: only security can read the keychain.
            if offline or instructions:
                raise TutorError("blocked")
            home = root / "tmp/home"
            for relative in ("Library/Application Support/Antigravity/credential-user-scope", "Library/Keychains"):
                dest = home / relative
                dest.parent.mkdir(parents=True, exist_ok=True)
                dest.symlink_to(Path.home() / relative)
            (home / ".gemini").symlink_to(root / ".gemini")
            env["HOME"] = str(home)
            cmd = cmd[:cmd.index("acp")] + ["--log-file", cmd[-1], "usage", "--json"]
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
