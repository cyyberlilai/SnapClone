import os
import tempfile
import unittest
from unittest.mock import patch

import main


class DesktopDiagnosticsTests(unittest.TestCase):
    def setUp(self):
        self._tmp_dir = tempfile.TemporaryDirectory()
        self._orig_data_dir = main.DATA_DIR
        main.DATA_DIR = self._tmp_dir.name

    def tearDown(self):
        main.DATA_DIR = self._orig_data_dir
        self._tmp_dir.cleanup()

    def test_diagnostics_payload_includes_versions_and_feedback_urls(self):
        payload = main.desktop_diagnostics()
        self.assertTrue(payload["success"])
        self.assertEqual(payload["app_version"], main.APP_VERSION)
        self.assertIn("/issues", payload["issues_url"])
        self.assertIn("/issues/new", payload["new_issue_url"])
        self.assertIn("/releases", payload["releases_url"])
        self.assertTrue(payload["yt_dlp_version"])
        self.assertEqual(payload["logs_dir"], os.path.abspath(os.path.join(self._tmp_dir.name, "logs")))

    def test_open_logs_folder_writes_diagnostics_and_opens_dir(self):
        with patch("main._open_os_path") as mock_open:
            res = main.desktop_open_logs_folder()

        expected_logs = os.path.abspath(os.path.join(self._tmp_dir.name, "logs"))
        self.assertTrue(res["success"])
        self.assertEqual(res["path"], expected_logs)
        self.assertTrue(os.path.isdir(expected_logs))
        diag_file = os.path.join(expected_logs, "diagnostics.txt")
        self.assertTrue(os.path.isfile(diag_file))
        with open(diag_file, "r", encoding="utf-8") as fh:
            content = fh.read()
        self.assertIn(f"SnapClone Desktop v{main.APP_VERSION}", content)
        self.assertIn("yt-dlp:", content)
        mock_open.assert_called_once_with(expected_logs)


if __name__ == "__main__":
    unittest.main()
