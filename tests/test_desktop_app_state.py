import os
import tempfile
import unittest
from unittest.mock import MagicMock, patch

import desktop_app
import main


class DesktopAppStateAndExitGuardTests(unittest.TestCase):
    def setUp(self):
        self._tmp_dir = tempfile.TemporaryDirectory()
        self._orig_data_dir = main.DATA_DIR
        main.DATA_DIR = self._tmp_dir.name

    def tearDown(self):
        main.DATA_DIR = self._orig_data_dir
        self._tmp_dir.cleanup()

    def test_window_state_save_load_and_clamp(self):
        defaults = desktop_app._load_window_state()
        self.assertEqual(defaults["width"], 1280)
        self.assertEqual(defaults["height"], 840)
        self.assertIsNone(defaults["x"])

        saved = desktop_app._save_window_state(1440, 900, 120, 80)
        self.assertEqual(saved, {"width": 1440, "height": 900, "x": 120, "y": 80})

        reloaded = desktop_app._load_window_state()
        self.assertEqual(reloaded, {"width": 1440, "height": 900, "x": 120, "y": 80})

        # Minimized off-screen coordinates (-32000) and undersized dimensions are normalized safely
        clamped = desktop_app._save_window_state(400, 300, -32000, -32000)
        self.assertEqual(clamped["width"], 960)
        self.assertEqual(clamped["height"], 640)
        self.assertIsNone(clamped["x"])
        self.assertIsNone(clamped["y"])

    def test_confirm_close_protects_active_tasks(self):
        fake_win = MagicMock()
        fake_win.create_confirmation_dialog.return_value = False

        with patch("main._count_active_desktop_tasks", return_value=0):
            self.assertTrue(desktop_app.confirm_close_if_active_tasks(fake_win))
            fake_win.create_confirmation_dialog.assert_not_called()

        with patch("main._count_active_desktop_tasks", return_value=2):
            self.assertFalse(desktop_app.confirm_close_if_active_tasks(fake_win))
            fake_win.create_confirmation_dialog.assert_called_once()

            # Updater-triggered restart skips redundant exit dialog
            self.assertTrue(desktop_app.confirm_close_if_active_tasks(fake_win, is_restarting=True))

        fake_win.create_confirmation_dialog.return_value = True
        with patch("main._count_active_desktop_tasks", return_value=1):
            self.assertTrue(desktop_app.confirm_close_if_active_tasks(fake_win))


if __name__ == "__main__":
    unittest.main()
