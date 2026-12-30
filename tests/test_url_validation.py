import unittest
from unittest.mock import patch

import main


class TestUrlValidationGuard(unittest.TestCase):
    def test_extract_media_info_rejects_invalid_url_before_ytdlp(self):
        with patch("main.yt_dlp.YoutubeDL") as mock_ydl:
            res = main.extract_media_info(main.URLRequest(url="invalid-url-test"))
        self.assertFalse(res["success"])
        self.assertIn("http://", res["error"])
        self.assertNotIn("ERROR: [generic]", res["error"])
        mock_ydl.assert_not_called()

    def test_list_subtitles_rejects_invalid_url_before_ytdlp(self):
        with patch("main.yt_dlp.YoutubeDL") as mock_ydl:
            res = main.list_subtitles(main.URLRequest(url="ftp://example.com/video.mp4"))
        self.assertFalse(res["success"])
        self.assertIn("http://", res["error"])
        self.assertNotIn("ERROR: [generic]", res["error"])
        mock_ydl.assert_not_called()

    def test_strip_youtube_playlist_params_watch_and_short_urls(self):
        self.assertEqual(
            main._strip_youtube_playlist_params(
                "https://www.youtube.com/watch?v=jNQXAC9IVRw&list=PL123&index=2&start_radio=1&t=10"
            ),
            "https://www.youtube.com/watch?v=jNQXAC9IVRw&t=10",
        )
        self.assertEqual(
            main._strip_youtube_playlist_params("https://youtu.be/jNQXAC9IVRw?list=PL123&t=15"),
            "https://youtu.be/jNQXAC9IVRw?t=15",
        )
        # Pure playlist URL without v= is preserved for detection
        self.assertEqual(
            main._strip_youtube_playlist_params("https://www.youtube.com/playlist?list=PL123"),
            "https://www.youtube.com/playlist?list=PL123",
        )

    def test_extract_media_info_strips_list_param_and_returns_hint(self):
        class DummyYdl:
            def __init__(self, opts):
                self.opts = opts

            def __enter__(self):
                return self

            def __exit__(self, exc_type, exc, tb):
                return False

            def extract_info(self, url, download=False):
                self.seen_url = url
                return {
                    "title": "Sample Video",
                    "thumbnail": "https://i.ytimg.com/vi/jNQXAC9IVRw/hqdefault.jpg",
                    "url": "https://example.com/video.mp4",
                    "ext": "mp4",
                    "duration": 19,
                }

        captured = {}

        def fake_ydl_factory(opts):
            inst = DummyYdl(opts)
            captured["inst"] = inst
            return inst

        with patch("main.yt_dlp.YoutubeDL", side_effect=fake_ydl_factory):
            res = main.extract_media_info(
                main.URLRequest(url="https://www.youtube.com/watch?v=jNQXAC9IVRw&list=PL123&index=4")
            )

        self.assertTrue(res["success"])
        self.assertEqual(captured["inst"].seen_url, "https://www.youtube.com/watch?v=jNQXAC9IVRw")
        self.assertEqual(res["original_url"], "https://www.youtube.com/watch?v=jNQXAC9IVRw")
        self.assertIsNotNone(res["playlist_hint"])
        self.assertEqual(res["playlist_hint"]["list_id"], "PL123")
        self.assertTrue(res["playlist_hint"]["is_single_video"])


if __name__ == "__main__":
    unittest.main()
