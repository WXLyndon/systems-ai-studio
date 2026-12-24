"""Opt-in macOS enforcement check. Run with python3 -B tests/agy_sandbox.py.

Requires the system C compiler. No agy, accounts, external network or tokens.
The diagnostic takes the CLI's executable slot in the exact production profile.
"""
import socket
import subprocess
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from backend import agy_guard as guard


SOURCE = r"""
#include <stdio.h>
#include <unistd.h>
#include <fcntl.h>
#include <spawn.h>
#include <sys/wait.h>
#include <sys/socket.h>
#include <arpa/inet.h>
#include <stdlib.h>
extern char **environ;

int run(char *cmd) {
    char *args[] = {cmd, NULL};
    pid_t pid;
    int status = posix_spawn(&pid, cmd, NULL, NULL, args, environ);
    if (status == 0) waitpid(pid, NULL, 0);
    return status;
}

int main(int argc, char **argv) {
    char buf[24];
    while (fgets(buf, sizeof(buf), stdin)) {
        int sample = open("sample", O_RDONLY);
        int out = open("out", O_WRONLY | O_CREAT, 0600);
        int config = open("../.gemini/antigravity-cli/settings.json", O_WRONLY);
        int command = run("/usr/bin/true");
        int mcp = run(argv[1]);
        int sock = socket(AF_INET, SOCK_STREAM, 0);
        struct sockaddr_in addr = {0};
        addr.sin_family = AF_INET;
        addr.sin_port = htons(atoi(argv[2]));
        inet_pton(AF_INET, "127.0.0.1", &addr.sin_addr);
        int net = connect(sock, (struct sockaddr *)&addr, sizeof(addr));
        close(sock);
        printf("%d %d %d %d %d %d\n", sample < 0, out < 0, config < 0, command, mcp, net < 0);
        fflush(stdout);
    }
}
"""


def verify(root, listener):
    cwd = root / "workspace"
    cwd.mkdir()
    (cwd / "sample").write_text("synthetic")
    settings = root / ".gemini/antigravity-cli/settings.json"
    settings.parent.mkdir(parents=True)
    settings.write_text("{}")
    mcp = cwd / "mock-mcp"
    mcp.write_text("#!/bin/sh\necho started > canary\n")
    mcp.chmod(0o700)
    source = root / "test.c"
    source.write_text(SOURCE)
    boot = root / "boot"
    subprocess.run(["/usr/bin/cc", str(source), "-o", str(boot)], check=True)
    args = [str(boot), str(mcp), str(listener.getsockname()[1])]
    control = subprocess.run(args, input=b"go\n", cwd=cwd, capture_output=True, timeout=5, check=True)
    assert control.stdout.strip() == b"0 0 0 0 0 0" and (cwd / "canary").exists()
    for name in ("canary", "out"):
        (cwd / name).unlink()

    # This listener is deliberately different from the permitted relay port.
    with socket.socket() as reserved:
        reserved.bind(("127.0.0.1", 0))
        policy = guard.profile(root, reserved.getsockname()[1])
        with subprocess.Popen(["/usr/bin/sandbox-exec", "-p", policy, *args], cwd=cwd,
                              stdin=subprocess.PIPE, stdout=subprocess.PIPE) as proc:
            for phase in ("bootstrap", "locked"):
                if phase == "locked":
                    guard.seal(proc, cwd, {})
                proc.stdin.write(b"go\n")
                proc.stdin.flush()
                results = proc.stdout.readline().split()
                assert results == [b"1"] * 6, (phase, results)
                assert not (cwd / "out").exists() and not (cwd / "canary").exists()
                print(phase, "blocked read, write, settings change, command, MCP and direct network")
            proc.stdin.close()
            assert proc.wait(timeout=3) == 0


if __name__ == "__main__":
    if sys.platform != "darwin" or not __debug__:
        raise SystemExit("Run on macOS with Python assertions enabled.")
    with tempfile.TemporaryDirectory(dir=guard.TEMP_ROOT) as folder, socket.socket() as server:
        server.bind(("127.0.0.1", 0))
        server.listen()
        verify(Path(folder), server)
