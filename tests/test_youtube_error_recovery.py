import os
import re
import unittest
from unittest.mock import patch

import main

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


class TestYouTubeErrorClassification(unittest.TestCase):
    def test_non_youtube_url_does_not_suggest_desktop(self):
        res = main._classify_youtube_web_error(
            "https://www.bilibili.com/video/BV1xx411c7mD",
            "HTTP Error 403: Forbidden",
        )
        self.assertEqual(res, {"error_code": None, "suggest_desktop": False})

    def test_youtube_bot_check_suggests_desktop(self):
        res = main._classify_youtube_web_error(
            "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
            "ERROR: [youtube] dQw4w9WgXcQ: Sign in to confirm you're not a bot.",
        )
        self.assertEqual(res["error_code"], "yt_bot_check")
        self.assertTrue(res["suggest_desktop"])

    def test_youtube_rate_limit_suggests_desktop(self):
        res = main._classify_youtube_web_error(
            "https://youtu.be/dQw4w9WgXcQ",
            "HTTP Error 429: Too Many Requests",
        )
        self.assertEqual(res["error_code"], "yt_rate_limit")
        self.assertTrue(res["suggest_desktop"])

    def test_youtube_age_or_members_gate_suggests_desktop(self):
        res = main._classify_youtube_web_error(
            "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
            "ERROR: Sign in to confirm your age. This video may be inappropriate for some users.",
        )
        self.assertEqual(res["error_code"], "yt_login_required")
        self.assertTrue(res["suggest_desktop"])

    def test_youtube_unavailable_does_not_suggest_desktop(self):
        for msg in (
            "ERROR: [youtube] abc: Video unavailable",
            "ERROR: [youtube] abc: Private video. Sign in if you've been granted access",
            "This video has been removed by the uploader",
        ):
            res = main._classify_youtube_web_error(
                "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
                msg,
            )
            self.assertEqual(res["error_code"], "yt_unavailable")
            self.assertFalse(res["suggest_desktop"])

    def test_extract_media_info_returns_youtube_error_metadata(self):
        class FailingYdl:
            def __init__(self, opts):
                pass

            def __enter__(self):
                return self

            def __exit__(self, exc_type, exc, tb):
                return False

            def extract_info(self, url, download=False):
                raise RuntimeError("ERROR: [youtube] dQw4w9WgXcQ: Sign in to confirm you're not a bot.")

        with patch("main.yt_dlp.YoutubeDL", side_effect=lambda opts: FailingYdl(opts)):
            res = main.extract_media_info(
                main.URLRequest(url="https://www.youtube.com/watch?v=dQw4w9WgXcQ")
            )

        self.assertFalse(res["success"])
        self.assertEqual(res["error_code"], "yt_bot_check")
        self.assertTrue(res["suggest_desktop"])

    def test_list_subtitles_returns_youtube_error_metadata(self):
        class FailingYdl:
            def __init__(self, opts):
                pass

            def __enter__(self):
                return self

            def __exit__(self, exc_type, exc, tb):
                return False

            def extract_info(self, url, download=False):
                raise RuntimeError("HTTP Error 429: Too Many Requests")

        with patch("main.yt_dlp.YoutubeDL", side_effect=lambda opts: FailingYdl(opts)):
            res = main.list_subtitles(
                main.URLRequest(url="https://www.youtube.com/watch?v=dQw4w9WgXcQ")
            )

        self.assertFalse(res["success"])
        self.assertEqual(res["error_code"], "yt_rate_limit")
        self.assertTrue(res["suggest_desktop"])


class TestYouTubeRecoveryFrontendAssets(unittest.TestCase):
    def test_index_html_contains_recovery_card_without_redundant_buttons(self):
        with open(os.path.join(REPO_ROOT, "static", "index.html"), "r", encoding="utf-8") as fh:
            html = fh.read()
        for elem_id in (
            "ytErrorRecoveryCard",
            "ercPlatformTag",
            "ercPrimaryBtn",
            "ercTechDetails",
        ):
            self.assertIn(f'id="{elem_id}"', html)
        for removed_id in (
            "ercStatusTag",
            "ercCopyBtn",
            "ercRetryBtn",
            "ercCookiesBtn",
        ):
            self.assertNotIn(f'id="{removed_id}"', html)
        self.assertNotIn("同步 Cookies 后重试", html)

    def test_i18n_keys_match_between_zh_and_en(self):
        with open(os.path.join(REPO_ROOT, "static", "i18n.js"), "r", encoding="utf-8") as fh:
            i18n_text = fh.read()
        keys = set(re.findall(r"\b(ytErr[A-Za-z0-9]+)\s*:", i18n_text))
        self.assertGreaterEqual(len(keys), 20)
        for k in keys:
            occurrences = len(re.findall(rf"\b{k}\s*:", i18n_text))
            self.assertEqual(occurrences, 2, f"Expected zh and en entries for {k}, found {occurrences}")


if __name__ == "__main__":
    unittest.main()
