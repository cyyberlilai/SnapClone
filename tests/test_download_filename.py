import os
import tempfile
import unittest
from unittest.mock import patch
from urllib.parse import unquote

from fastapi import BackgroundTasks

import main


class DownloadFilenameTests(unittest.TestCase):
    def setUp(self):
        self._tmpdir = tempfile.TemporaryDirectory()
        self._dl_patch = patch.object(main, "DOWNLOADS_DIR", self._tmpdir.name)
        self._dl_patch.start()

    def tearDown(self):
        self._dl_patch.stop()
        self._tmpdir.cleanup()

    def test_resolve_download_filename_variants(self):
        self.assertEqual(
            main.resolve_download_filename("我的高清录像", "fallback", ".mp4"),
            "我的高清录像.mp4",
        )
        self.assertEqual(
            main.resolve_download_filename("demo.mp4", "fallback", ".mp4"),
            "demo.mp4",
        )
        self.assertEqual(
            main.resolve_download_filename("tokyo_live.m3u8", "fallback", ".mp4"),
            "tokyo_live.mp4",
        )
        self.assertEqual(
            main.resolve_download_filename("../../unsafe/name:demo", "fallback", ".mp4"),
            "namedemo.mp4",
        )
        self.assertEqual(
            main.resolve_download_filename("", "fallback_title", ".mp4"),
            "fallback_title.mp4",
        )

    def test_download_best_quality_uses_custom_filename_in_header(self):
        sample_mp4 = os.path.join(self._tmpdir.name, "mock_out.mp4")
        with open(sample_mp4, "wb") as fh:
            fh.write(b"\x00\x00\x00\x18ftypmp42")

        class _FakeYDL:
            def __init__(self, opts):
                pass

            def __enter__(self):
                return self

            def __exit__(self, exc_type, exc, tb):
                return False

            def extract_info(self, url, download=True):
                return {"title": "original_default_title", "id": "vid1"}

        with patch.object(main.yt_dlp, "YoutubeDL", _FakeYDL), patch.object(
            main, "find_downloaded_media_file", return_value=sample_mp4
        ):
            resp = main.download_best_quality(
                "https://cdn.example.com/hls/master.m3u8",
                BackgroundTasks(),
                filename="我的高清录像",
            )

        cd = resp.headers.get("Content-Disposition", "")
        self.assertIn("filename*=UTF-8''", cd)
        decoded = unquote(cd.split("filename*=UTF-8''", 1)[1])
        self.assertEqual(decoded, "我的高清录像.mp4")


if __name__ == "__main__":
    unittest.main()
