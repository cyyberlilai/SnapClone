import os
import tempfile
import unittest
from unittest.mock import MagicMock, patch

import main
import updater


class UpdaterUnitTests(unittest.TestCase):
    def test_version_parsing_and_comparison(self):
        self.assertEqual(updater.parse_version("v1.2.3"), (1, 2, 3))
        self.assertEqual(updater.parse_version("1.2"), (1, 2, 0))
        self.assertTrue(updater.is_newer_version("v1.0.1", "1.0.0"))
        self.assertTrue(updater.is_newer_version("v1.1.0", "1.0.9"))
        self.assertFalse(updater.is_newer_version("v1.0.0", "1.0.0"))
        self.assertFalse(updater.is_newer_version("v0.9.9", "1.0.0"))
        self.assertFalse(updater.is_newer_version("not-a-version", "1.0.0"))

    def test_asset_selection_across_platforms(self):
        assets = [
            {"name": "SnapClone-Windows-x64-Setup.exe", "browser_download_url": "https://example.com/win.exe", "size": 100},
            {"name": "SnapClone-macOS-AppleSilicon.dmg", "browser_download_url": "https://example.com/arm.dmg", "size": 200},
            {"name": "SnapClone-macOS-Intel.dmg", "browser_download_url": "https://example.com/intel.dmg", "size": 300},
            {"name": "checksums.sha256", "browser_download_url": "https://example.com/sha256", "size": 10},
        ]
        self.assertEqual(
            updater.select_release_asset(assets, "macos-arm64")["name"],
            "SnapClone-macOS-AppleSilicon.dmg",
        )
        self.assertEqual(
            updater.select_release_asset(assets, "macos-intel")["name"],
            "SnapClone-macOS-Intel.dmg",
        )
        self.assertEqual(
            updater.select_release_asset(assets, "windows-x64")["name"],
            "SnapClone-Windows-x64-Setup.exe",
        )

    def test_silent_background_download_transitions_to_ready(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            u = updater.DesktopUpdater(data_dir=tmpdir, current_version="1.0.0", github_repo="cyyberlilai/SnapClone")
            fake_payload = b"DMGDATA" * 64

            release_resp = MagicMock()
            release_resp.status_code = 200
            release_resp.raise_for_status = MagicMock()
            release_resp.json.return_value = {
                "tag_name": "v1.2.0",
                "name": "v1.2.0",
                "body": "Added silent updates",
                "html_url": "https://github.com/cyyberlilai/SnapClone/releases/tag/v1.2.0",
                "draft": False,
                "prerelease": False,
                "assets": [
                    {
                        "name": "SnapClone-macOS-AppleSilicon.dmg",
                        "browser_download_url": "https://github.com/cyyberlilai/SnapClone/releases/download/v1.2.0/SnapClone-macOS-AppleSilicon.dmg",
                        "size": len(fake_payload),
                    }
                ],
            }

            dl_resp = MagicMock()
            dl_resp.raise_for_status = MagicMock()
            dl_resp.headers = {"Content-Length": str(len(fake_payload))}
            dl_resp.iter_content.return_value = [fake_payload[:100], fake_payload[100:]]
            dl_cm = MagicMock()
            dl_cm.__enter__.return_value = dl_resp
            dl_cm.__exit__.return_value = False

            with (
                patch.object(u, "_is_frozen", return_value=True),
                patch.object(u, "_resolve_install_mode", return_value=("macos_bundle", True)),
                patch("updater.select_release_asset", return_value=release_resp.json.return_value["assets"][0]),
                patch("updater.requests.get", side_effect=[release_resp, dl_cm]),
            ):
                status = u.check_and_stage_sync(force=True)

            self.assertEqual(status["status"], "ready")
            self.assertTrue(status["ready"])
            self.assertTrue(status["can_auto_restart"])
            staged_file = os.path.join(tmpdir, "updates", "v1.2.0", "SnapClone-macOS-AppleSilicon.dmg")
            self.assertTrue(os.path.isfile(staged_file))
            self.assertEqual(os.path.getsize(staged_file), len(fake_payload))

    def test_source_mode_falls_back_to_available_without_downloading(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            u = updater.DesktopUpdater(data_dir=tmpdir, current_version="1.0.0", github_repo="cyyberlilai/SnapClone")
            release_resp = MagicMock()
            release_resp.status_code = 200
            release_resp.raise_for_status = MagicMock()
            release_resp.json.return_value = {
                "tag_name": "v1.1.0",
                "name": "v1.1.0",
                "body": "Bug fixes",
                "html_url": "https://github.com/cyyberlilai/SnapClone/releases/tag/v1.1.0",
                "draft": False,
                "prerelease": False,
                "assets": [
                    {
                        "name": "SnapClone-Windows-x64-Setup.exe",
                        "browser_download_url": "https://github.com/cyyberlilai/SnapClone/releases/download/v1.1.0/SnapClone-Windows-x64-Setup.exe",
                        "size": 1234,
                    }
                ],
            }

            with (
                patch.object(u, "_is_frozen", return_value=False),
                patch("updater.select_release_asset", return_value=release_resp.json.return_value["assets"][0]),
                patch("updater.requests.get", return_value=release_resp),
            ):
                status = u.check_and_stage_sync(force=True)

            self.assertEqual(status["status"], "available")
            self.assertFalse(status["ready"])
            self.assertTrue(status["available"])
            self.assertEqual(status["install_mode"], "browser_release")

    def test_cloud_deployment_disables_updater_and_routes(self):
        prev = os.environ.get("RAILWAY_ENVIRONMENT")
        os.environ["RAILWAY_ENVIRONMENT"] = "production"
        try:
            body = main.desktop_update_status()
            self.assertTrue(body["success"])
            self.assertFalse(body["enabled"])
            self.assertEqual(body["status"], "disabled")
            apply_res = main.desktop_update_apply()
            self.assertFalse(apply_res["success"])
        finally:
            if prev is None:
                os.environ.pop("RAILWAY_ENVIRONMENT", None)
            else:
                os.environ["RAILWAY_ENVIRONMENT"] = prev


if __name__ == "__main__":
    unittest.main()
