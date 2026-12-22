import concurrent.futures
import threading
import time
import unittest
from unittest.mock import patch

import main


class TestRateSensitivePacing(unittest.TestCase):
    def test_detect_rate_sensitive_platform(self):
        self.assertEqual(main._detect_rate_sensitive_platform("https://www.instagram.com/reel/C9uOEkBu3_1/"), "instagram.com")
        self.assertEqual(main._detect_rate_sensitive_platform("https://www.threads.com/@u/post/abc"), "threads.com")
        self.assertEqual(main._detect_rate_sensitive_platform("https://www.threads.net/t/abc"), "threads.com")
        self.assertEqual(main._detect_rate_sensitive_platform("https://www.tiktok.com/@u/video/123"), "tiktok.com")
        self.assertEqual(main._detect_rate_sensitive_platform("https://www.youtube.com/watch?v=123"), "")
        self.assertEqual(main._detect_rate_sensitive_platform("https://www.bilibili.com/video/BV1xx"), "")

    def test_paced_platform_guard_serializes_instagram_requests(self):
        active = 0
        max_active = 0
        lock = threading.Lock()
        starts = []

        def worker(idx):
            nonlocal active, max_active
            with main._paced_platform_guard(f"https://www.instagram.com/reel/{idx}/", min_interval=0.08):
                with lock:
                    active += 1
                    max_active = max(max_active, active)
                    starts.append(time.monotonic())
                time.sleep(0.05)
                with lock:
                    active -= 1

        main._PLATFORM_LAST_TS.pop("instagram.com", None)
        with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
            list(pool.map(worker, range(3)))

        self.assertEqual(max_active, 1)
        self.assertEqual(len(starts), 3)

    @patch("main.yt_dlp.YoutubeDL")
    def test_extract_info_with_rate_pacing_retries_once_on_empty_media_response(self, mock_ydl_cls):
        calls = {"n": 0, "cleaned": 0}

        class FakeYDL:
            def __init__(self, opts):
                pass
            def __enter__(self):
                return self
            def __exit__(self, *args):
                pass
            def extract_info(self, url, download=False):
                calls["n"] += 1
                if calls["n"] == 1:
                    raise RuntimeError("ERROR: [Instagram] C9uOEkBu3_1: Instagram sent an empty media response.")
                return {"title": "Recovered Video", "id": "C9uOEkBu3_1"}

        mock_ydl_cls.side_effect = FakeYDL
        main._PLATFORM_LAST_TS.pop("instagram.com", None)
        info = main._extract_info_with_rate_pacing(
            {"quiet": True},
            "https://www.instagram.com/reel/C9uOEkBu3_1/",
            download=True,
            min_interval=0.01,
            retry_delay=0.02,
            before_retry=lambda: calls.__setitem__("cleaned", calls["cleaned"] + 1),
        )
        self.assertEqual(calls["n"], 2)
        self.assertEqual(calls["cleaned"], 1)
        self.assertEqual(info["title"], "Recovered Video")

    @patch("main.cookie_file_domains", return_value=["youtube.com", "threads.com"])
    def test_format_rate_limit_guidance_mentions_missing_cookies(self, _mock_domains):
        msg = main._format_rate_limit_guidance(
            "https://www.instagram.com/reel/C9uOEkBu3_1/",
            RuntimeError("Instagram sent an empty media response"),
        )
        self.assertIn("Instagram", msg)
        self.assertIn("Cookies", msg)
        self.assertIn("instagram.com", msg)


if __name__ == "__main__":
    unittest.main()
