import os
import re
import unittest
from unittest.mock import patch

import main

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


class TestYouTubeUnifiedPlaylistBackend(unittest.TestCase):
    def test_extract_youtube_video_id_variants(self):
        self.assertEqual(main._extract_youtube_video_id("https://www.youtube.com/watch?v=jNQXAC9IVRw&list=PL1"), "jNQXAC9IVRw")
        self.assertEqual(main._extract_youtube_video_id("https://youtu.be/jNQXAC9IVRw?t=5"), "jNQXAC9IVRw")
        self.assertEqual(main._extract_youtube_video_id("https://www.youtube.com/shorts/abc123XYZ"), "abc123XYZ")
        self.assertEqual(main._extract_youtube_video_id("https://www.bilibili.com/video/BV1xx411c7mD"), "")

    def test_preview_youtube_playlist_returns_items_and_current_index(self):
        class FlatYdl:
            def __init__(self, opts):
                self.opts = opts

            def __enter__(self):
                return self

            def __exit__(self, exc_type, exc, tb):
                return False

            def extract_info(self, url, download=False):
                self.seen_url = url
                return {
                    "title": "Sample Playlist",
                    "playlist_count": 3,
                    "entries": [
                        {"id": "vid111", "title": "Episode 1", "duration": 45},
                        {"id": "vid222", "title": "Episode 2", "duration": 120},
                        {"id": "vid333", "title": "Episode 3", "duration": 90},
                    ],
                }

        with patch("main.yt_dlp.YoutubeDL", side_effect=lambda opts: FlatYdl(opts)):
            res = main.preview_youtube_playlist(
                main.PlaylistPreviewRequest(
                    url="https://www.youtube.com/watch?v=vid222&list=PL999",
                    current_url="https://www.youtube.com/watch?v=vid222",
                )
            )

        self.assertTrue(res["success"])
        parts = res["parts"]
        self.assertEqual(parts["kind"], "youtube_playlist")
        self.assertEqual(parts["current_index"], 2)
        self.assertEqual(parts["total"], 3)
        self.assertEqual(len(parts["items"]), 3)
        self.assertEqual(parts["items"][0]["url"], "https://www.youtube.com/watch?v=vid111")

    def test_preview_youtube_playlist_degrades_gracefully_on_ytdlp_error(self):
        class FailingYdl:
            def __init__(self, opts):
                pass

            def __enter__(self):
                return self

            def __exit__(self, exc_type, exc, tb):
                return False

            def extract_info(self, url, download=False):
                raise RuntimeError("Sign in to confirm you're not a bot.")

        with patch("main.yt_dlp.YoutubeDL", side_effect=lambda opts: FailingYdl(opts)):
            res = main.preview_youtube_playlist(
                main.PlaylistPreviewRequest(url="https://www.youtube.com/watch?v=vid111&list=PL999")
            )

        self.assertFalse(res["success"])
        self.assertIsNone(res["parts"])
        self.assertEqual(res["error_code"], "yt_bot_check")
        self.assertTrue(res["suggest_desktop"])

    def test_extract_media_info_handles_pure_youtube_playlist_url(self):
        seen = []

        class DualYdl:
            def __init__(self, opts):
                self.opts = opts

            def __enter__(self):
                return self

            def __exit__(self, exc_type, exc, tb):
                return False

            def extract_info(self, url, download=False):
                seen.append((url, self.opts.get("extract_flat")))
                if self.opts.get("extract_flat") == "in_playlist":
                    return {
                        "title": "My YT Collection",
                        "playlist_count": 2,
                        "entries": [
                            {"id": "firstVid1", "title": "First Video", "duration": 30},
                            {"id": "secondVid2", "title": "Second Video", "duration": 60},
                        ],
                    }
                return {
                    "title": "First Video",
                    "thumbnail": "https://i.ytimg.com/vi/firstVid1/hqdefault.jpg",
                    "url": "https://example.com/first.mp4",
                    "ext": "mp4",
                    "duration": 30,
                }

        with patch("main.yt_dlp.YoutubeDL", side_effect=lambda opts: DualYdl(opts)):
            res = main.extract_media_info(
                main.URLRequest(url="https://www.youtube.com/playlist?list=PLpure")
            )

        self.assertTrue(res["success"])
        self.assertEqual(seen[0], ("https://www.youtube.com/playlist?list=PLpure", "in_playlist"))
        self.assertEqual(seen[1][0], "https://www.youtube.com/watch?v=firstVid1")
        self.assertEqual(res["original_url"], "https://www.youtube.com/watch?v=firstVid1")
        self.assertEqual(res["parts"]["kind"], "youtube_playlist")
        self.assertEqual(len(res["parts"]["items"]), 2)

    def test_extract_multi_part_info_falls_back_to_bilibili_ugc_season(self):
        class FakeResp:
            def __init__(self, status_code, data):
                self.status_code = status_code
                self._data = data

            def json(self):
                return self._data

        def fake_get(url, **kwargs):
            if "pagelist" in url:
                return FakeResp(200, {"code": 0, "data": [{"page": 1, "part": "Only 1 page", "duration": 161}]})
            if "web-interface/view" in url:
                return FakeResp(
                    200,
                    {
                        "code": 0,
                        "data": {
                            "bvid": "BV183M86dE8m",
                            "ugc_season": {
                                "title": "杀戮尖塔2技术拆解",
                                "sections": [
                                    {
                                        "title": "正片",
                                        "episodes": [
                                            {"bvid": "BV1SmT96sEg3", "title": "第1集", "arc": {"duration": 161}},
                                            {"bvid": "BV183M86dE8m", "title": "第2集", "arc": {"duration": 185}},
                                            {"bvid": "BV1MXNE6EEJV", "title": "第3集", "arc": {"duration": 190}},
                                        ],
                                    }
                                ],
                            },
                        },
                    },
                )
            return FakeResp(404, {})

        with patch("main.requests.get", side_effect=fake_get):
            parts = main.extract_multi_part_info("https://www.bilibili.com/video/BV183M86dE8m")

        self.assertIsNotNone(parts)
        self.assertEqual(parts["kind"], "bilibili_parts")
        self.assertEqual(parts["current_index"], 2)
        self.assertEqual(parts["total"], 3)
        self.assertEqual(parts["items"][1]["url"], "https://www.bilibili.com/video/BV183M86dE8m")

    def test_extract_media_info_handles_bilibili_space_season_url(self):
        fake_space = {
            "title": "测试合集",
            "uploader": "测试UP",
            "thumbnail": "https://example.com/cover.jpg",
            "entries": [
                {"bvid": "BV1SmT96sEg3", "title": "第一集", "duration": 161, "url": "https://www.bilibili.com/video/BV1SmT96sEg3"},
                {"bvid": "BV183M86dE8m", "title": "第二集", "duration": 185, "url": "https://www.bilibili.com/video/BV183M86dE8m"},
            ],
        }
        seen_urls = []

        class EpYdl:
            def __init__(self, opts):
                pass

            def __enter__(self):
                return self

            def __exit__(self, exc_type, exc, tb):
                return False

            def extract_info(self, url, download=False):
                seen_urls.append(url)
                return {
                    "title": "第一集",
                    "thumbnail": "https://example.com/ep1.jpg",
                    "url": "https://example.com/ep1.mp4",
                    "ext": "mp4",
                    "duration": 161,
                    "filesize": 12345678,
                }

        with (
            patch("main._fetch_bilibili_space_list", return_value=fake_space),
            patch("main.yt_dlp.YoutubeDL", side_effect=lambda opts: EpYdl(opts)),
            patch("main.extract_multi_part_info", return_value=None),
        ):
            res = main.extract_media_info(
                main.URLRequest(url="https://space.bilibili.com/97178918/lists/8518692?type=season")
            )

        self.assertTrue(res["success"])
        self.assertEqual(seen_urls, ["https://www.bilibili.com/video/BV1SmT96sEg3"])
        self.assertEqual(res["original_url"], "https://www.bilibili.com/video/BV1SmT96sEg3")
        self.assertEqual(res["duration"], 161)
        self.assertEqual(res["parts"]["kind"], "bilibili_parts")
        self.assertEqual(len(res["parts"]["items"]), 2)


class TestUnifiedPlaylistFrontendAssets(unittest.TestCase):
    def test_top_playlist_banner_removed_and_unified_part_bar_present(self):
        with open(os.path.join(REPO_ROOT, "static", "index.html"), "r", encoding="utf-8") as fh:
            html = fh.read()
        self.assertNotIn('id="playlistHintBanner"', html)
        self.assertNotIn('id="mediaPartPlatformChip"', html)
        for elem_id in ("mediaPartBar", "mediaPartBadge", "mediaPartSelect", "mediaPartAddBatchBtn", "mediaPartDownloadAllBtn", "mediaPartDesktopBtn"):
            self.assertIn(f'id="{elem_id}"', html)

    def test_unified_playlist_i18n_keys_present_in_zh_and_en(self):
        with open(os.path.join(REPO_ROOT, "static", "i18n.js"), "r", encoding="utf-8") as fh:
            text = fh.read()
        for key in (
            "ytPlaylistBadgeTpl",
            "ytPlaylistDownloadAllBtn",
            "mediaPartDesktopBtn",
            "ytPlaylistLoading",
            "ytPlaylistFallbackNote",
        ):
            count = len(re.findall(rf"\b{key}\s*:", text))
            self.assertEqual(count, 2, f"Expected 2 occurrences for {key}, got {count}")
        self.assertNotIn("ytPlaylistCopiedUrl", text)


if __name__ == "__main__":
    unittest.main()
