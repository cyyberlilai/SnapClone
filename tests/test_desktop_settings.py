import json
import os
import tempfile
import unittest
from unittest.mock import patch

from fastapi import HTTPException

import main


class DesktopSettingsTests(unittest.TestCase):
    def setUp(self):
        self._tmp_dir = tempfile.TemporaryDirectory()
        self._orig_data_dir = main.DATA_DIR
        self._orig_hist_dir = main._desktop_history_loaded_dir
        with main._desktop_tasks_lock:
            self._orig_tasks = dict(main._desktop_tasks)
            main._desktop_tasks.clear()
        main.DATA_DIR = self._tmp_dir.name
        main._desktop_history_loaded_dir = None

    def tearDown(self):
        with main._desktop_tasks_lock:
            main._desktop_tasks.clear()
            main._desktop_tasks.update(self._orig_tasks)
        main._desktop_history_loaded_dir = self._orig_hist_dir
        main.DATA_DIR = self._orig_data_dir
        self._tmp_dir.cleanup()

    def test_defaults_and_boolean_switch_persistence(self):
        defaults = main._load_desktop_settings()
        self.assertEqual(defaults["auto_download"], "on")
        self.assertEqual(defaults["default_format"], "keep")
        self.assertEqual(defaults["max_concurrent"], 3)
        self.assertEqual(defaults["proxy_url"], "")
        self.assertEqual(defaults["desktop_notify"], "on")

        saved = main._save_desktop_settings({
            "auto_download": False,
            "default_format": "height:1080",
            "max_concurrent": 5,
            "proxy_url": "socks5://127.0.0.1:1080",
            "desktop_notify": False,
        })
        self.assertEqual(saved["auto_download"], "off")
        self.assertEqual(saved["default_format"], "height:1080")
        self.assertEqual(saved["max_concurrent"], 5)
        self.assertEqual(saved["proxy_url"], "socks5://127.0.0.1:1080")
        self.assertEqual(saved["desktop_notify"], "off")

        reloaded = main._load_desktop_settings()
        self.assertEqual(reloaded["auto_download"], "off")
        self.assertEqual(reloaded["default_format"], "height:1080")
        self.assertEqual(reloaded["max_concurrent"], 5)
        self.assertEqual(reloaded["proxy_url"], "socks5://127.0.0.1:1080")
        self.assertEqual(reloaded["desktop_notify"], "off")

    def test_legacy_auto_download_cover_migrates_to_on_plus_default_format(self):
        path = main._desktop_settings_path()
        with open(path, "w", encoding="utf-8") as fh:
            json.dump({"auto_download": "cover", "theme": "dark", "lang": "zh"}, fh)

        loaded = main._load_desktop_settings()
        self.assertEqual(loaded["auto_download"], "on")
        self.assertEqual(loaded["default_format"], "cover:image")

        updated = main._save_desktop_settings({"auto_download": "off"})
        self.assertEqual(updated["auto_download"], "off")
        self.assertEqual(updated["default_format"], "cover:image")

    def test_proxy_validation_and_ydl_opts_injection(self):
        with self.assertRaises(HTTPException):
            main._save_desktop_settings({"proxy_url": "file:///etc/passwd"})
        with self.assertRaises(HTTPException):
            main._save_desktop_settings({"max_concurrent": 99})

        main._save_desktop_settings({"proxy_url": "127.0.0.1:7890"})
        opts = main.build_video_ydl_opts(download=False)
        self.assertEqual(opts.get("proxy"), "http://127.0.0.1:7890")
        self.assertEqual(main._get_requests_proxies(), {
            "http": "http://127.0.0.1:7890",
            "https": "http://127.0.0.1:7890",
        })

        main._save_desktop_settings({"proxy_url": ""})
        opts_clear = main.build_video_ydl_opts(download=False)
        self.assertNotIn("proxy", opts_clear)
        self.assertIsNone(main._get_requests_proxies())

    def test_desktop_history_persistence_restores_and_clears(self):
        hist_path = main._desktop_history_path()
        with open(hist_path, "w", encoding="utf-8") as fh:
            json.dump([
                {
                    "task_id": "hist-done-1",
                    "url": "https://example.com/1.mp4",
                    "title": "Done Item",
                    "status": "completed",
                    "percent": 100.0,
                },
                {
                    "task_id": "hist-running-2",
                    "url": "https://example.com/2.mp4",
                    "title": "Interrupted Item",
                    "status": "downloading",
                    "percent": 40.0,
                },
            ], fh)

        res = main.desktop_list_tasks()
        by_id = {t["task_id"]: t for t in res["tasks"]}
        self.assertIn("hist-done-1", by_id)
        self.assertEqual(by_id["hist-done-1"]["status"], "completed")
        self.assertIn("hist-running-2", by_id)
        self.assertEqual(by_id["hist-running-2"]["status"], "cancelled")

        clr = main.desktop_clear_completed_tasks()
        self.assertEqual(clr["removed"], 2)
        with open(hist_path, "r", encoding="utf-8") as fh:
            remaining = json.load(fh)
        self.assertEqual(remaining, [])

    def test_desktop_notification_respects_toggle(self):
        main._save_desktop_settings({"desktop_notify": "off"})
        with patch.dict(os.environ, {"SNAPCLONE_TEST_ALLOW_NOTIFICATIONS": "1"}), patch("subprocess.Popen") as mock_popen:
            sent = main._send_desktop_notification("SnapClone", "Done")
            self.assertFalse(sent)
            mock_popen.assert_not_called()

        main._save_desktop_settings({"desktop_notify": "on"})
        with patch.dict(os.environ, {"SNAPCLONE_TEST_ALLOW_NOTIFICATIONS": "1"}), patch("subprocess.Popen") as mock_popen:
            sent = main._send_desktop_notification("SnapClone", "下载完成：Demo")
            self.assertTrue(sent)
            mock_popen.assert_called_once()

    def test_missing_save_dir_falls_back_to_default_downloads(self):
        missing_dir = os.path.join(self._tmp_dir.name, "nonexistent_tmp_dir")
        path = main._desktop_settings_path()
        with open(path, "w", encoding="utf-8") as fh:
            json.dump({"save_dir": missing_dir, "lang": "zh"}, fh)

        loaded = main._load_desktop_settings()
        self.assertEqual(loaded["save_dir"], main._default_save_dir())
        self.assertTrue(os.path.isdir(loaded["save_dir"]))

        updated = main._save_desktop_settings({"theme": "dark"})
        self.assertEqual(updated["save_dir"], main._default_save_dir())

        valid_dir = os.path.join(self._tmp_dir.name, "valid_downloads")
        os.makedirs(valid_dir, exist_ok=True)
        saved_valid = main._save_desktop_settings({"save_dir": valid_dir})
        self.assertEqual(saved_valid["save_dir"], os.path.abspath(valid_dir))
        self.assertEqual(main._load_desktop_settings()["save_dir"], os.path.abspath(valid_dir))

    def test_theme_explicit_flag_and_desktop_html_prefers_color_scheme_fallback(self):
        # Default / unrelated setting save does not mark theme as explicitly chosen
        defaults = main._load_desktop_settings()
        self.assertFalse(defaults["theme_explicit"])
        after_unrelated = main._save_desktop_settings({"max_concurrent": 4})
        self.assertFalse(after_unrelated["theme_explicit"])

        # Explicit theme save marks theme_explicit True and persists
        after_theme = main._save_desktop_settings({"theme": "dark"})
        self.assertEqual(after_theme["theme"], "dark")
        self.assertTrue(after_theme["theme_explicit"])
        self.assertTrue(main._load_desktop_settings()["theme_explicit"])

        repo_root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        with open(os.path.join(repo_root, "static", "desktop.html"), "r", encoding="utf-8") as fh:
            desktop_html = fh.read()
        with open(os.path.join(repo_root, "static", "theme-init.js"), "r", encoding="utf-8") as fh:
            theme_init_js = fh.read()
        with open(os.path.join(repo_root, "static", "desktop.js"), "r", encoding="utf-8") as fh:
            desktop_js = fh.read()

        self.assertIn('/static/theme-init.js', desktop_html)
        self.assertIn("window.matchMedia('(prefers-color-scheme: dark)')", theme_init_js)
        self.assertIn('id="themeLightBtn" data-theme-val="light" aria-pressed=', desktop_html)
        self.assertIn('id="themeDarkBtn" data-theme-val="dark" aria-pressed=', desktop_html)
        self.assertIn("lightBtn.setAttribute('aria-pressed', String(!isDark));", desktop_js)
        self.assertIn("darkBtn.setAttribute('aria-pressed', String(isDark));", desktop_js)


if __name__ == "__main__":
    unittest.main()
