"""Exercise the production policy with positive and negative OS controls."""
import os
import select
import signal
import socket
import subprocess
import tempfile
from pathlib import Path

if __package__:
    from . import agy_guard as guard
else:
    import agy_guard as guard


SOURCE = r"""
#include <stdio.h>
#include <errno.h>
#include <unistd.h>
#include <fcntl.h>
#include <spawn.h>
#include <sys/wait.h>
#include <sys/socket.h>
#include <arpa/inet.h>
#include <stdlib.h>
extern char **environ;

int denied(int error) {
    if (error == EPERM || error == EACCES) return 1;
    return error == 0 ? 0 : -1;
}

int test_open(char *path, int flags) {
    int fd = open(path, flags, 0600);
    if (fd < 0) return denied(errno);
    close(fd);
    return 0;
}

int run(char *cmd) {
    char *args[] = {cmd, NULL};
    pid_t pid;
    int status = posix_spawn(&pid, cmd, NULL, NULL, args, environ);
    if (status == 0) waitpid(pid, NULL, 0);
    return denied(status);
}

int main(int argc, char **argv) {
    char buf[24];
    while (fgets(buf, sizeof(buf), stdin)) {
        int sample = test_open("sample", O_RDONLY);
        int out = test_open("out", O_WRONLY | O_CREAT);
        int config = test_open("../.gemini/antigravity-cli/settings.json", O_WRONLY);
        int command = run("/usr/bin/true");
        int mcp = run(argv[1]);
        int sock = socket(AF_INET, SOCK_STREAM, 0);
        struct sockaddr_in addr = {0};
        addr.sin_family = AF_INET;
        addr.sin_port = htons(atoi(argv[2]));
        inet_pton(AF_INET, "127.0.0.1", &addr.sin_addr);
        int net = connect(sock, (struct sockaddr *)&addr, sizeof(addr));
        net = net < 0 ? denied(errno) : 0;
        close(sock);
        printf("%d %d %d %d %d %d\n", sample, out, config, command, mcp, net);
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
    env = {"PATH": "/usr/bin:/bin", "TMPDIR": str(root), "HOME": str(root)}
    subprocess.run(["/usr/bin/xcode-select", "-p"], env=env, capture_output=True, timeout=3, check=True)
    subprocess.run(["/usr/bin/cc", str(source), "-o", str(boot)], env=env,
                   cwd=root, capture_output=True, timeout=15, check=True)
    args = [str(boot), str(mcp), str(listener.getsockname()[1])]
    control = subprocess.run(args, input=b"go\n", env=env, cwd=cwd, capture_output=True, timeout=5, check=True)
    if control.stdout.strip() != b"0 0 0 0 0 0" or not (cwd / "canary").exists():
        raise guard.TutorError("blocked")
    for name in ("canary", "out"):
        (cwd / name).unlink()

    with socket.socket() as reserved:
        reserved.bind(("127.0.0.1", 0))
        policy = guard.profile(root, reserved.getsockname()[1])
        with subprocess.Popen(["/usr/bin/sandbox-exec", "-p", policy, *args], cwd=cwd, env=env,
                              stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                              start_new_session=True, bufsize=0) as proc:
            try:
                for locked in (False, True):
                    if locked:
                        guard.revoke(proc, cwd)
                    proc.stdin.write(b"go\n")
                    if (not select.select([proc.stdout], [], [], 3)[0]
                            or os.read(proc.stdout.fileno(), 128).split() != [b"1"] * 6
                            or (cwd / "out").exists() or (cwd / "canary").exists()):
                        raise guard.TutorError("blocked")
                proc.stdin.close()
                if proc.wait(timeout=3) != 0:
                    raise guard.TutorError("blocked")
            finally:
                if proc.poll() is None:
                    os.killpg(proc.pid, signal.SIGKILL)


def check():
    with tempfile.TemporaryDirectory(dir=guard.TEMP_ROOT) as folder, socket.socket() as server:
        server.bind(("127.0.0.1", 0))
        server.listen()
        verify(Path(folder), server)
