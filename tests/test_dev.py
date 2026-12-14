import http.client
import json
import tempfile
import unittest
from contextlib import closing
from pathlib import Path
from subprocess import CompletedProcess
from unittest.mock import patch

from backend import dev, server


class DevelopmentTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name).resolve()
        root = patch.object(dev, "ROOT", self.root)
        root.start()
        self.addCleanup(root.stop)

    def test_vite_uses_isolated_api_and_failure_releases_it(self):
        db = self.root / "local/dev/studio.sqlite"

        def vite(cmd, *, cwd, env):
            self.assertEqual(cwd, self.root)
            port = int(env["STUDIO_DEV_API_PORT"])
            self.assertTrue(server.running_studio(port, db))
            with closing(http.client.HTTPConnection("127.0.0.1", port, timeout=3)) as conn:
                conn.request("GET", "/api/tutor?lesson=2")
                self.assertEqual(json.loads(conn.getresponse().read())["sessions"], [])
            return CompletedProcess(cmd, 1)

        with patch.object(dev.subprocess, "run", side_effect=vite) as launch:
            self.assertEqual(dev.main(), 1)
        port = int(launch.call_args.kwargs["env"]["STUDIO_DEV_API_PORT"])
        self.assertFalse(server.running_studio(port, db))
        self.assertTrue(db.is_file())
        self.assertTrue(server.tutor_path(db).is_file())
        self.assertEqual(list(db.parent.parent.iterdir()), [db.parent])

    def test_link_to_regular_database_directory_is_refused_before_writes(self):
        folder = self.root / "local"
        folder.mkdir()
        (folder / "dev").symlink_to(folder, target_is_directory=True)
        with patch.object(dev.subprocess, "run") as launch, self.assertRaises(SystemExit):
            dev.main()
        launch.assert_not_called()
        self.assertFalse((folder / "studio.sqlite").exists())
