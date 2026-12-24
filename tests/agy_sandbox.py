"""Opt-in macOS enforcement check. Run with python3 -B tests/agy_sandbox.py.

Requires the system C compiler. No agy, accounts, external network or tokens.
The diagnostic takes the CLI's executable slot in the exact production profile.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from backend import agy_canary

if __name__ == "__main__":
    if sys.platform != "darwin":
        raise SystemExit("Run on macOS.")
    agy_canary.check()
    print("bootstrap and locked blocked read, write, settings change, command, MCP and direct network")
