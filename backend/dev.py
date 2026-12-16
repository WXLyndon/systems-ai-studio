"""Run Vite and an isolated loopback API for npm run dev."""
import os
import shutil
import signal
import subprocess
import threading

from .server import ROOT, create_server, tutor_path


def main():
    db = ROOT / "local" / "dev" / "studio.sqlite"
    for path in (db, tutor_path(db)):
        if (path.resolve().parent != db.parent or path.is_symlink()
                or (path.exists() and path.stat().st_nlink > 1)):
            raise SystemExit("开发数据库必须位于 local/dev/ 且不能是链接。")

    vite = ROOT / "node_modules" / ".bin" / "vite"
    if not vite.is_file() or not os.access(vite, os.X_OK):
        raise SystemExit("找不到可执行的项目 Vite，请按 README 安装开发依赖。")
    if not shutil.which("node"):
        raise SystemExit("找不到 Node.js，请先在当前终端启用 Node.js 环境。")

    with create_server(0, db) as api:
        worker = threading.Thread(target=api.serve_forever, args=(0.05,))
        worker.start()
        try:
            print("开发模式 · 独立学习库 local/dev/ · Ctrl+C 停止", flush=True)
            env = {**os.environ, "STUDIO_DEV_API_PORT": str(api.server_port)}
            return subprocess.run([str(vite), "--clearScreen", "false"], cwd=ROOT, env=env).returncode
        finally:
            api.shutdown()
            worker.join()


if __name__ == "__main__":
    signal.signal(signal.SIGTERM, signal.default_int_handler)
    try:
        raise SystemExit(main())
    except KeyboardInterrupt:
        pass
