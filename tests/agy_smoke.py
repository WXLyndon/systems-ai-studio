"""Opt-in Apple Silicon check with the signed CLI and Google AI Pro empty sessions.

Run with python3 -B tests/agy_smoke.py. No inference, journal or persistent cache.
"""
import sys
import tempfile
import time
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from backend import agy_guard as guard, agy_upgrade as upgrade, antigravity, providers


def check(root):
    gate = upgrade.gate
    registry = providers.Providers({"antigravity": antigravity.ADAPTER})
    encode = antigravity.encode

    def empty_only(method, *args):
        if method not in ("initialize", "session/new"):
            raise AssertionError("Unexpected ACP method")
        return encode(method, *args)

    def verify(name, fallback):
        start = time.monotonic()
        with patch.object(guard, "sha256", wraps=guard.sha256) as hashes:
            row, = registry.catalog(refresh=True)
        if row.get("error"):
            raise RuntimeError(row["error"])
        if name == "warm":
            assert [call.args[0].name for call in hashes.call_args_list] == ["candidate", "boot"]
        build = gate.current()
        assert row["status"] == {"version": build.version, "fallback": fallback}
        assert row["models"] and guard.sha256(build.path) == build.digest
        print(name, build.version, len(row["models"]), "models", round(time.monotonic() - start, 1), "s")
        return build

    with patch.object(upgrade, "CACHE", root / "cache"), patch.object(antigravity, "encode", empty_only), \
            patch.object(upgrade, "qualify", wraps=upgrade.qualify) as qualify:
        original = verify("cold", False)
        identity = upgrade.file_identity(original.path)
        with upgrade.locked_cache():
            busy, = registry.catalog(refresh=True)
            assert busy["error"] == "busy" and busy["models"] and gate.current() == original
        assert verify("warm", False) == original
        assert upgrade.file_identity(original.path) == identity
        before = upgrade.saved(upgrade.CACHE)
        unsigned = root / "agy"
        marker = root / "unexpected"
        unsigned.write_text(f'#!/bin/sh\necho started > "{marker}"\n')
        unsigned.chmod(0o700)
        with patch.object(guard, "executable", return_value=unsigned):
            assert verify("rejected update", True) == original
        assert not marker.exists() and upgrade.saved(upgrade.CACHE) == before
        assert qualify.call_count == 1


if __name__ == "__main__":
    if not __debug__ or not guard.available():
        raise SystemExit("Requires macOS arm64, agy and Python assertions enabled.")
    with tempfile.TemporaryDirectory(dir=guard.TEMP_ROOT) as folder:
        check(Path(folder))
