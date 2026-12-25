"""Synthetic releases only. These tests never start agy or read a real account."""
import json
import shutil
import subprocess
import tempfile
import threading
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from unittest.mock import Mock, patch

from backend import agy_guard as guard, agy_upgrade as upgrade
from backend.providers import Provider, Providers, TutorError


def snapshot(source, dest):
    shutil.copyfile(source, dest)
    return guard.sha256(dest)


class QualificationTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name).resolve()
        self.path = root / "candidate"
        self.path.write_bytes(b"new signed release")
        self.digest = guard.sha256(self.path)
        self.version = self.reported = "1.6.5"
        self.ignored = None
        self.flags = []
        for stub in (patch.object(guard, "TEMP_ROOT", str(root)), patch.object(guard, "clone", snapshot),
                     patch.object(Path, "home", return_value=Path("/Users/test")),
                     patch.object(upgrade.agy_canary, "check"), patch.object(subprocess, "run", self.run_cli)):
            stub.start()
            self.addCleanup(stub.stop)

    def run_cli(self, cmd, **options):
        self.assertEqual(cmd[0], "/usr/bin/sandbox-exec")
        self.assertTrue(cmd[3].endswith("/boot"))
        for grant in ("allow process-fork", "/usr/bin/security", "allow network", "allow mach-lookup"):
            self.assertNotIn(grant, cmd[2])
        if cmd[-1] == "--version":
            return subprocess.CompletedProcess(cmd, 0, self.version.encode(), b"")
        settings = json.loads(cmd[cmd.index("--settings") + 1])
        key = next((k for k, v in settings.items() if v == "invalid"), None)
        if key:
            self.flags.append(key)
            code = 0 if key == self.ignored else 1
            return subprocess.CompletedProcess(cmd, code, b"", f'invalid value for setting "{key}"'.encode())
        self.assertIs(settings["useG1Credits"], False)
        self.assertEqual(settings["toolPermission"], "strict")
        self.assertEqual(json.loads(options["input"])["method"], "initialize")
        result = dict(protocolVersion=1, agentInfo=dict(name="Antigravity ACP Server", version=self.reported))
        return subprocess.CompletedProcess(cmd, 0, json.dumps(dict(jsonrpc="2.0", id=1, result=result)).encode(), b"")

    def test_signed_patch_must_honor_settings_and_match_acp(self):
        self.assertEqual(upgrade.qualify(self.path, self.digest).version, self.version)
        self.assertCountEqual(self.flags, ["useG1Credits", "permissions", "toolPermission"])
        for self.ignored in self.flags.copy():
            with self.subTest(key=self.ignored), self.assertRaisesRegex(TutorError, "upgrade"):
                upgrade.qualify(self.path, self.digest)
        self.ignored = None
        self.reported = "1.6.6"
        with self.assertRaisesRegex(TutorError, "blocked"):
            upgrade.qualify(self.path, self.digest)

    def test_unreviewed_versions_and_repacked_baseline_do_not_pass(self):
        for self.version in ("1.6.3", guard.VERSION, "1.6.05", "1.6.5-beta", "1.7.0", "2.0.0", ""):
            self.reported = self.version
            with self.subTest(version=self.version), self.assertRaisesRegex(TutorError, "upgrade"):
                upgrade.qualify(self.path, self.digest)


class ReleaseTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name).resolve()
        self.cache, self.cli = root / "cache", root / "agy"
        self.cli.write_bytes(b"1.6.4")
        self.clock = 10000000
        self.system = "os1"
        self.gate = upgrade.Gate()
        self.sign = Mock()
        self.qualify = Mock(side_effect=lambda path, digest: guard.Build(path, path.read_text(), digest))
        self.hello = Mock(return_value=["model"])
        for stub in (patch.object(upgrade, "CACHE", self.cache),
                     patch.object(upgrade.time, "time", lambda: self.clock),
                     patch.object(upgrade, "system_build", lambda: self.system),
                     patch.object(guard, "DIGEST", guard.sha256(self.cli)),
                     patch.object(guard, "available", return_value=True),
                     patch.object(guard, "executable", return_value=self.cli),
                     patch.object(guard, "clone", snapshot),
                     patch.object(upgrade, "verify_signature", self.sign),
                     patch.object(upgrade, "qualify", self.qualify)):
            stub.start()
            self.addCleanup(stub.stop)

    def probe(self):
        self.assertEqual(self.gate.probe(self.hello), ["model"])
        return self.gate.current()

    def test_cache_scoped_to_build_policy_validator_and_process(self):
        first = self.probe()
        self.assertNotEqual(first.path, self.cli)
        self.assertEqual(self.probe(), first)
        self.assertEqual(self.qualify.call_count, 1)
        self.assertEqual(self.sign.call_count, 2)
        self.assertEqual([call.args[1] for call in self.hello.call_args_list], [True, False])
        self.system = "os2"
        with self.assertRaisesRegex(TutorError, "upgrade"):
            self.gate.current()
        self.probe()
        with patch.object(upgrade, "POLICY", 2):
            self.probe()
            with patch.object(upgrade, "VALIDATOR", 2):
                self.probe()
                self.gate = upgrade.Gate()
                self.probe()
        self.assertEqual(self.qualify.call_count, 5)

    def test_warm_refresh_keeps_binary_but_rechecks_signature_and_session(self):
        build = self.probe()
        inode = build.path.stat().st_ino
        self.clock += 301
        with patch.object(guard, "sha256", wraps=guard.sha256) as hashes:
            self.assertEqual(self.probe(), build)
        self.assertEqual(build.path.stat().st_ino, inode)
        # Mock handshake omits its own independent boot clone and digest.
        self.assertEqual(hashes.call_count, 1)
        self.assertEqual(self.sign.call_count, 2)
        self.assertEqual(self.hello.call_count, 2)
        self.assertEqual(upgrade.saved(self.cache)[0]["lastSeen"], self.clock)
        self.assertEqual(self.gate.active.last_seen, self.clock)

    def test_warm_refresh_repairs_changed_or_missing_binary_from_verified_install(self):
        build = self.probe()
        for change in ("replace", "delete"):
            with self.subTest(change=change):
                build.path.unlink()
                if change == "replace":
                    build.path.write_bytes(b"other")
                self.assertEqual(self.probe(), build)
                self.assertEqual(guard.sha256(build.path), build.digest)
        build.path.unlink()
        build.path.symlink_to(self.cli)
        with self.assertRaisesRegex(TutorError, "blocked"):
            self.probe()
        self.assertIsNone(self.gate.active)

    def test_changed_cache_during_warm_handshake_cannot_renew_index(self):
        build = self.probe()
        before = upgrade.saved(self.cache)
        self.clock += 1

        def mutate(candidate, fresh):
            build.path.write_bytes(b"other")
            return ["model"]

        self.hello.side_effect = mutate
        with self.assertRaisesRegex(TutorError, "blocked"):
            self.probe()
        self.assertEqual(upgrade.saved(self.cache), before)
        self.assertIsNone(self.gate.active)

    def test_busy_preserves_only_an_already_verified_catalog_without_extending_it(self):
        self.hello.return_value = [dict(id="neon", efforts=["high"])]
        registry = Providers({"antigravity": Provider("Antigravity", guard.available,
                              lambda: self.gate.probe(self.hello), None, status=self.gate.status)})
        choice = dict(provider="antigravity", model="neon", effort="high")
        with upgrade.locked_cache():
            cold, = registry.catalog(refresh=True)
            self.assertEqual((cold["error"], cold["models"]), ("busy", []))
            self.assertIsNone(self.gate.active)
        row, = registry.catalog(refresh=True)
        cached = registry.cache["antigravity"]
        admission = self.gate.active
        self.clock += 10
        with upgrade.locked_cache():
            busy, = registry.catalog(refresh=True)
            self.assertEqual(busy, {**row, "error": "busy"})
            self.assertIs(registry.cache["antigravity"], cached)
            self.assertIs(self.gate.active, admission)
            self.assertEqual(registry.selection(choice).model, "neon")
            self.assertEqual(self.gate.current(), admission.build)
            self.hello.assert_called_once()
        self.hello.side_effect = TutorError("subscription")
        failed, = registry.catalog(refresh=True)
        self.assertEqual((failed["error"], failed["models"]), ("subscription", []))
        self.assertIsNone(self.gate.active)
        with self.assertRaisesRegex(TutorError, "selection"):
            registry.selection(choice)

    def test_busy_never_retains_an_invalid_admission(self):
        for failure in ("expired", "system", "modified"):
            with self.subTest(failure=failure):
                build = self.probe()
                if failure == "expired":
                    self.clock += upgrade.GRACE + 1
                elif failure == "system":
                    self.system = "os2"
                else:
                    build.path.write_bytes(b"modified")
                with upgrade.locked_cache(), self.assertRaises(TutorError):
                    self.gate.probe(self.hello)
                self.assertIsNone(self.gate.active)

    def test_rotation_and_failed_candidate_do_not_replace_verified_copy(self):
        old = self.probe()
        self.cli.write_bytes(b"1.6.5")
        current = self.probe()
        self.assertEqual(old.path.read_bytes(), b"1.6.4")
        self.assertEqual(current.path.read_bytes(), b"1.6.5")
        previous = upgrade.saved(self.cache)
        self.cli.write_bytes(b"1.6.6")
        def reject(build, fresh):
            if build.version == "1.6.6":
                raise TutorError("blocked")
            return ["model"]
        self.hello.side_effect = reject
        self.assertEqual(self.probe(), current)
        self.assertEqual(self.gate.status(), dict(version="1.6.5", fallback=True))
        self.assertEqual(upgrade.saved(self.cache), previous)
        self.hello.side_effect = None
        latest = self.probe()
        self.assertEqual(latest.version, "1.6.6")
        self.assertFalse(old.path.exists())
        self.assertEqual([r["digest"] for r in upgrade.saved(self.cache)], [latest.digest, current.digest])
        self.assertTrue(current.path.exists())
        self.assertFalse(self.gate.status()["fallback"])

    def test_unsigned_release_never_runs_or_extends_fallback(self):
        first = self.probe()
        self.cli.write_bytes(b"unsigned")
        def signature(path):
            if path.read_bytes() == b"unsigned":
                raise subprocess.CalledProcessError(1, "codesign")
        self.sign.side_effect = signature
        self.clock += upgrade.GRACE - 1
        self.assertEqual(self.probe(), first)
        self.assertEqual(self.qualify.call_count, 1)
        self.clock += 2
        with self.assertRaisesRegex(TutorError, "upgrade"):
            self.gate.current()
        with self.assertRaisesRegex(TutorError, "upgrade"):
            self.probe()
        self.assertTrue(first.path.exists())
        self.assertIsNone(self.gate.active)
        self.assertEqual(self.hello.call_count, 2)

    def test_same_version_repack_or_rollback_cannot_advance_index(self):
        self.cli.write_bytes(b"1.6.6")
        current = self.probe()
        for release in (b"1.6.6\n", b"1.6.5"):
            self.cli.write_bytes(release)
            self.qualify.side_effect = lambda p, d: guard.Build(p, p.read_text().strip(), d)
            self.assertEqual(self.probe(), current)
            self.assertTrue(self.gate.status()["fallback"])
            self.assertEqual(len(upgrade.saved(self.cache)), 1)
            self.assertEqual(self.hello.call_args.args[0].digest, current.digest)

    def test_failed_index_publish_preserves_both_slots_and_next_refresh_recovers(self):
        first = self.probe()
        self.cli.write_bytes(b"1.6.5")
        second = self.probe()
        records = upgrade.saved(self.cache)
        files = set(self.cache.iterdir())
        self.cli.write_bytes(b"1.6.6")
        replace = Path.replace

        def fail_index(source, target):
            if source.name == "versions.json":
                raise OSError("disk full")
            return replace(source, target)

        with patch.object(Path, "replace", fail_index), self.assertRaises(OSError):
            self.probe()
        self.assertIsNone(self.gate.active)
        self.assertEqual(set(self.cache.iterdir()), files)
        self.assertEqual(upgrade.saved(self.cache), records)
        for build in (first, second):
            self.assertEqual(guard.sha256(build.path), build.digest)
        self.assertEqual(self.probe().version, "1.6.6")

    def test_interrupted_prune_retries_from_committed_index_across_restart(self):
        old = self.probe()
        self.cli.write_bytes(b"1.6.5")
        backup = self.probe()
        self.cli.write_bytes(b"1.6.6")
        unlink = Path.unlink

        def interrupted(path, *args, **kwargs):
            if path == old.path:
                raise PermissionError
            return unlink(path, *args, **kwargs)

        with patch.object(Path, "unlink", interrupted), self.assertRaises(PermissionError):
            self.probe()
        self.assertIsNone(self.gate.active)
        self.assertTrue(old.path.is_file())
        index = upgrade.saved(self.cache)
        self.assertEqual([r["version"] for r in index], ["1.6.6", "1.6.5"])

        unknown = self.cache / ("f"*64)
        unknown.write_bytes(b"not a snapshot")
        link = self.cache / ("e"*64)
        link.symlink_to(backup.path)
        unsigned = self.cache / guard.sha256(unknown)
        unsigned.write_bytes(unknown.read_bytes())
        def verify(path):
            if path == unsigned:
                raise subprocess.CalledProcessError(1, "codesign")
        self.sign.side_effect = verify
        self.gate = upgrade.Gate()
        latest = self.probe()
        self.assertFalse(old.path.exists())
        self.assertEqual(upgrade.saved(self.cache), index)
        self.assertTrue(link.is_symlink())
        for path in (latest.path, backup.path, unsigned, unknown):
            self.assertTrue(path.is_file())

    def test_changed_candidate_during_handshake_never_published(self):
        old = self.probe()
        self.cli.write_bytes(b"1.6.5")

        def mutate(build, fresh):
            build.path.write_bytes(b"different")
            return ["model"]

        self.hello.side_effect = mutate
        with self.assertRaisesRegex(TutorError, "blocked"):
            self.probe()
        self.assertEqual(upgrade.saved(self.cache)[0]["digest"], old.digest)
        self.assertEqual(guard.sha256(old.path), old.digest)

    def test_failed_recheck_of_current_version_uses_distinct_previous_snapshot(self):
        first = self.probe()
        self.cli.write_bytes(b"1.6.5")
        self.probe()
        self.gate = upgrade.Gate()
        self.hello.reset_mock()
        self.hello.side_effect = [TutorError("blocked"), ["model"]]
        self.assertEqual(self.probe(), first)
        self.assertEqual(self.gate.status(), dict(version="1.6.4", fallback=True))
        self.assertEqual([call.args[0].version for call in self.hello.call_args_list], ["1.6.5", "1.6.4"])

    def test_rotation_retains_the_successful_fallback_across_service_restarts(self):
        old = self.probe()
        seen = self.clock
        self.clock += 10
        self.cli.write_bytes(b"1.6.5")
        broken = self.probe()
        self.clock += 10
        self.hello.side_effect = [TutorError("blocked"), ["model"]]
        self.assertEqual(self.probe(), old)
        self.assertEqual(self.gate.active.last_seen, seen)
        self.assertEqual(upgrade.saved(self.cache)[0]["digest"], broken.digest)
        self.gate = upgrade.Gate()
        self.cli.write_bytes(b"1.6.6")
        self.hello.side_effect = None
        newest = self.probe()
        self.assertEqual([r["digest"] for r in upgrade.saved(self.cache)], [newest.digest, old.digest])
        self.assertFalse(broken.path.exists())
        self.gate = upgrade.Gate()
        self.hello.side_effect = [TutorError("blocked"), ["model"]]
        self.assertEqual(self.probe(), old)
        self.assertEqual(self.gate.active.last_seen, seen)
        self.assertTrue(self.gate.status()["fallback"])

    def test_recovered_head_regains_priority_without_allowing_downgrades(self):
        old = self.probe()
        self.cli.write_bytes(b"1.6.6")
        head = self.probe()
        self.hello.side_effect = [TutorError("blocked"), ["model"]]
        self.assertEqual(self.probe(), old)
        self.hello.side_effect = None
        # An unadmitted intermediate release cannot reset the high-water mark.
        self.cli.write_bytes(b"1.6.5")
        self.assertEqual(self.probe(), old)
        self.assertTrue(self.gate.status()["fallback"])
        self.assertEqual(upgrade.saved(self.cache)[0]["digest"], head.digest)
        self.cli.write_bytes(b"1.6.6")
        self.assertEqual(self.probe(), head)
        self.cli.write_bytes(b"1.6.7")
        self.probe()
        self.assertEqual(upgrade.saved(self.cache)[1]["digest"], head.digest)

    def test_preferred_backup_cannot_retry_an_identical_rejected_downgrade(self):
        old = self.probe()
        self.cli.write_bytes(b"1.6.5")
        head = self.probe()
        self.hello.side_effect = [TutorError("blocked"), ["model"]]
        self.assertEqual(self.probe(), old)
        self.hello.side_effect = None
        self.hello.reset_mock()
        self.cli.write_bytes(b"1.6.4")
        self.assertEqual(self.probe(), head)
        self.hello.assert_called_once()
        self.assertEqual(self.hello.call_args.args[0].digest, head.digest)
        self.assertTrue(self.gate.status()["fallback"])

    def test_expired_preference_is_ignored_and_malformed_preference_rejected(self):
        self.probe()
        self.clock += 10
        self.cli.write_bytes(b"1.6.5")
        head = self.probe()
        self.hello.side_effect = [TutorError("blocked"), ["model"]]
        self.probe()
        self.clock += upgrade.GRACE - 1
        self.cli.write_bytes(b"1.6.6")
        self.hello.side_effect = [TutorError("blocked"), ["model"]]
        self.assertEqual(self.probe(), head)
        rows = upgrade.saved(self.cache)
        self.assertNotIn("preferred", rows[1])
        for slot, marker in ((0, True), (1, 1), (1, "yes")):
            invalid = [r.copy() for r in rows]
            invalid[slot]["preferred"] = marker
            (self.cache / "versions.json").write_text(json.dumps(invalid))
            with self.subTest(slot=slot, marker=marker), self.assertRaisesRegex(TutorError, "blocked"):
                self.probe()
            self.assertIsNone(self.gate.active)

    def test_account_and_proxy_errors_never_retry_across_releases(self):
        self.probe()
        self.cli.write_bytes(b"1.6.5")
        for error in ("subscription", "login", "limit", "proxy", "cancelled"):
            self.hello.reset_mock()
            self.hello.side_effect = TutorError(error)
            with self.subTest(error=error), self.assertRaisesRegex(TutorError, error):
                self.probe()
            self.hello.assert_called_once()
            with self.assertRaisesRegex(TutorError, "upgrade"):
                self.gate.current()
            self.assertEqual(upgrade.saved(self.cache)[0]["version"], guard.VERSION)

    def test_forged_index_and_corrupt_fallback_do_not_authorize_execution(self):
        first = self.probe()
        first.path.write_bytes(b"modified")
        self.cli.write_bytes(b"bad")
        self.sign.side_effect = OSError("invalid signature")
        with self.assertRaises(TutorError):
            self.probe()
        self.hello.assert_called_once()
        index = self.cache / "versions.json"
        for data in ("{}", "[{}]", "[null]", "[", '[{"digest":"../agy"}]'):
            index.write_text(data)
            with self.subTest(data=data), self.assertRaisesRegex(TutorError, "blocked"):
                self.probe()
        index.unlink()
        index.symlink_to(self.cli)
        with self.assertRaisesRegex(TutorError, "blocked"):
            self.probe()
        self.assertEqual(self.cli.read_bytes(), b"bad")

    def test_unsafe_storage_rejected_before_copy_or_probe(self):
        self.cache.mkdir(mode=0o700)
        self.cache.chmod(0o755)
        with self.assertRaisesRegex(TutorError, "blocked"):
            self.probe()
        self.cache.chmod(0o700)
        alias = self.cache.parent / "alias"
        alias.symlink_to(self.cache)
        with patch.object(upgrade, "CACHE", alias), self.assertRaisesRegex(TutorError, "blocked"):
            self.probe()
        self.sign.assert_not_called()

    def test_readers_cannot_see_unverified_candidate_during_concurrent_refresh(self):
        old = self.probe()
        self.cli.write_bytes(b"1.6.5")
        entered, resume = threading.Event(), threading.Event()
        def wait(build, fresh):
            entered.set()
            self.assertTrue(resume.wait(4))
            return ["model"]
        self.hello.side_effect = wait
        with ThreadPoolExecutor(max_workers=1) as pool:
            future = pool.submit(self.probe)
            try:
                self.assertTrue(entered.wait(2))
                self.assertEqual(self.gate.current(), old)
                self.assertEqual(upgrade.saved(self.cache)[0]["digest"], old.digest)
                with self.assertRaisesRegex(TutorError, "busy"):
                    upgrade.Gate().probe(self.hello)
            finally:
                resume.set()
            self.assertEqual(future.result(2).version, "1.6.5")
