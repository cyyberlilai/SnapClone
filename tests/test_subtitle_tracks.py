import unittest
from unittest.mock import MagicMock, patch

import requests

import main


class TestSubtitleTrackLanguageAndErrors(unittest.TestCase):
    def test_english_video_puts_english_first_and_marks_translated_chinese(self):
        info = {
            "title": "Why Type Systems Matter",
            "language": "en",
            "subtitles": {},
            "automatic_captions": {
                "en": [{"ext": "vtt", "url": "https://manifest.googlevideo.com/api/manifest/hls_timedtext_playlist/1"}],
                "zh-Hans-de": [{"ext": "srt", "name": "Chinese (Simplified) from German", "url": "https://www.youtube.com/api/timedtext?v=1&lang=de&tlang=zh-Hans"}],
                "zh-Hans-en": [{"ext": "srt", "name": "Chinese (Simplified) from English", "url": "https://www.youtube.com/api/timedtext?v=1&lang=en&tlang=zh-Hans"}],
            },
        }
        tracks = main._extract_subtitle_tracks(info)
        self.assertGreaterEqual(len(tracks), 2)
        self.assertEqual(tracks[0]["lang"], "en")
        self.assertFalse(tracks[0]["is_translated"])
        self.assertEqual(tracks[0]["label"], "English")

        zh_tracks = [t for t in tracks if t["lang_family"] == "zh"]
        self.assertEqual(len(zh_tracks), 1)
        self.assertEqual(zh_tracks[0]["lang"], "zh-Hans-en")
        self.assertTrue(zh_tracks[0]["is_translated"])
        self.assertEqual(zh_tracks[0]["label"], "中文（简体） · 自动翻译")

    def test_chinese_video_keeps_chinese_first_and_english_translated_after(self):
        info = {
            "title": "深入理解异步编程",
            "language": "zh-Hans",
            "subtitles": {},
            "automatic_captions": {
                "zh-Hans": [{"ext": "vtt", "url": "https://www.youtube.com/api/timedtext?v=2&lang=zh-Hans"}],
                "en": [{"ext": "srt", "name": "English from Chinese (Simplified)", "url": "https://www.youtube.com/api/timedtext?v=2&lang=zh-Hans&tlang=en"}],
            },
        }
        tracks = main._extract_subtitle_tracks(info)
        self.assertEqual(tracks[0]["lang"], "zh-Hans")
        self.assertFalse(tracks[0]["is_translated"])
        self.assertEqual(tracks[0]["label"], "中文（简体）")
        self.assertEqual(tracks[1]["lang"], "en")
        self.assertTrue(tracks[1]["is_translated"])
        self.assertEqual(tracks[1]["label"], "English · 自动翻译")

    def test_bilingual_manual_video_keeps_both_native_tracks(self):
        info = {
            "title": "中文双语教程",
            "language": "zh-CN",
            "subtitles": {
                "en": [{"ext": "srt", "name": "English", "url": "https://www.youtube.com/api/timedtext?v=3&lang=en"}],
                "zh-CN": [{"ext": "srt", "name": "中文（简体）", "url": "https://www.youtube.com/api/timedtext?v=3&lang=zh-CN"}],
            },
            "automatic_captions": {},
        }
        tracks = main._extract_subtitle_tracks(info)
        self.assertEqual([t["lang"] for t in tracks], ["zh-CN", "en"])
        self.assertFalse(tracks[0]["is_translated"])
        self.assertFalse(tracks[1]["is_translated"])

    def test_format_subtitle_download_error_explains_mismatch_and_429(self):
        native = {"lang": "en", "lang_family": "en", "label": "English", "is_translated": False}
        chosen = {"lang": "zh-Hans-en", "lang_family": "zh", "label": "中文（简体） · 自动翻译", "is_translated": True}
        msg = main._format_subtitle_download_error(
            RuntimeError("429 Client Error: Too Many Requests for url: https://www.youtube.com/api/timedtext"),
            chosen_track=chosen,
            native_track=native,
        )
        self.assertIn("429", msg)
        self.assertIn("English", msg)
        self.assertIn("中文（简体） · 自动翻译", msg)
        self.assertIn("改选原语言字幕", msg)

    def test_formats_exclude_translated_subtitles_and_format_native_labels(self):
        info = {
            "title": "Why Type Systems Matter",
            "language": "en",
            "subtitles": {
                "en": [{"ext": "srt", "name": "English", "url": "https://www.youtube.com/api/timedtext?v=1&lang=en"}],
                "und": [{"ext": "vtt", "name": "und", "url": "https://www.youtube.com/api/timedtext?v=1&lang=und"}],
            },
            "automatic_captions": {
                "en-orig": [{"ext": "vtt", "url": "https://manifest.googlevideo.com/api/manifest/hls_timedtext_playlist/1"}],
                "aa-en": [{"ext": "srt", "name": "Afar from English", "url": "https://www.youtube.com/api/timedtext?v=1&lang=en&tlang=aa"}],
                "zh-Hans-en": [{"ext": "srt", "name": "Chinese (Simplified) from English", "url": "https://www.youtube.com/api/timedtext?v=1&lang=en&tlang=zh-Hans"}],
            },
        }
        tracks = main._extract_subtitle_tracks(info)
        formats, _ = main._formats_for_source_type("video", info=info, subtitle_tracks=tracks)
        sub_fmts = [f for f in formats if f["id"].startswith("subtitle:track:")]
        self.assertEqual(len(sub_fmts), 2)
        self.assertEqual(sub_fmts[0]["label_zh"], "字幕 · 英文")
        self.assertEqual(sub_fmts[0]["label_en"], "Subtitle · English")
        self.assertEqual(sub_fmts[1]["label_zh"], "字幕 · 未指定语言")
        self.assertEqual(sub_fmts[1]["label_en"], "Subtitle · Unspecified")

    def test_formats_limit_display_subtitles_to_two(self):
        info = {
            "title": "Multilingual Video",
            "language": "en",
            "subtitles": {
                "en": [{"ext": "srt", "name": "English", "url": "https://www.youtube.com/api/timedtext?v=2&lang=en"}],
                "zh-CN": [{"ext": "srt", "name": "中文（简体）", "url": "https://www.youtube.com/api/timedtext?v=2&lang=zh-CN"}],
                "fr": [{"ext": "srt", "name": "French", "url": "https://www.youtube.com/api/timedtext?v=2&lang=fr"}],
                "ja": [{"ext": "srt", "name": "Japanese", "url": "https://www.youtube.com/api/timedtext?v=2&lang=ja"}],
            },
            "automatic_captions": {},
        }
        tracks = main._extract_subtitle_tracks(info)
        formats, _ = main._formats_for_source_type("video", info=info, subtitle_tracks=tracks)
        sub_fmts = [f for f in formats if f["id"].startswith("subtitle:track:")]
        self.assertEqual(len(sub_fmts), 2)
        self.assertEqual([f["label_zh"] for f in sub_fmts], ["字幕 · 英文", "字幕 · 中文（简体）"])

    def test_get_subtitle_content_exposes_error_and_status_code_on_429(self):
        fake_resp = MagicMock()
        fake_resp.status_code = 429
        http_err = requests.HTTPError(
            "429 Client Error: Too Many Requests for url: https://www.youtube.com/api/timedtext?v=1&tlang=zh-Hans",
            response=fake_resp,
        )
        req = main.SubtitleContentRequest(
            url="https://www.youtube.com/api/timedtext?v=1&tlang=zh-Hans",
            ext="srt",
        )
        with patch("main.fetch_subtitle_text", side_effect=http_err):
            result = main.get_subtitle_content(req)
        self.assertFalse(result["success"])
        self.assertIn("429", result["error"])
        self.assertEqual(result["status_code"], 429)

    def test_dedupes_native_auto_en_and_en_orig_and_regional_duplicates(self):
        info = {
            "title": "Why Type Systems Matter",
            "language": "en",
            "subtitles": {
                "en": [{"ext": "srt", "name": "English", "url": "https://www.youtube.com/api/timedtext?v=9&lang=en&manual=1"}],
            },
            "automatic_captions": {
                "en-orig": [{"ext": "srt", "name": "English (Original)", "url": "https://www.youtube.com/api/timedtext?v=9&lang=en-orig"}],
                "en-US": [{"ext": "vtt", "name": "English (US)", "url": "https://www.youtube.com/api/timedtext?v=9&lang=en-US"}],
                "en": [{"ext": "vtt", "name": "English", "url": "https://manifest.googlevideo.com/api/manifest/hls_timedtext_playlist/9"}],
                "zh-Hans-en": [{"ext": "srt", "name": "Chinese (Simplified) from English", "url": "https://www.youtube.com/api/timedtext?v=9&lang=en&tlang=zh-Hans"}],
            },
        }
        tracks = main._extract_subtitle_tracks(info)
        en_manual = [t for t in tracks if t["kind"] == "manual" and t["label"] == "English"]
        en_auto = [t for t in tracks if t["kind"] == "auto" and t["label"] == "English"]
        self.assertEqual(len(en_manual), 1)
        self.assertEqual(len(en_auto), 1)
        self.assertEqual(en_auto[0]["lang"], "en")

    def test_dedupes_orig_for_unlisted_lang_while_keeping_distinct_chinese_scripts(self):
        info = {
            "title": "Multilingual Clip",
            "subtitles": {
                "zh-CN": [{"ext": "srt", "name": "中文（简体）", "url": "https://example.com/zh-cn.srt"}],
                "zh-TW": [{"ext": "srt", "name": "中文（繁体）", "url": "https://example.com/zh-tw.srt"}],
                "zh-Hans": [{"ext": "vtt", "name": "Chinese (Simplified)", "url": "https://example.com/zh-hans.vtt"}],
            },
            "automatic_captions": {
                "sw-orig": [{"ext": "vtt", "name": "Swahili (Original)", "url": "https://example.com/sw-orig.vtt"}],
                "sw": [{"ext": "vtt", "name": "Swahili", "url": "https://example.com/sw.vtt"}],
            },
        }
        tracks = main._extract_subtitle_tracks(info)
        zh_manual_labels = [t["label"] for t in tracks if t["kind"] == "manual" and t["lang_family"] == "zh"]
        self.assertEqual(zh_manual_labels, ["中文（简体）", "中文（繁體）"])
        sw_auto = [t for t in tracks if t["kind"] == "auto" and t["lang_family"] == "sw"]
        self.assertEqual(len(sw_auto), 1)
        self.assertEqual(sw_auto[0]["lang"], "sw")

    def test_dedupes_self_translated_and_multi_source_unlisted_translations(self):
        info = {
            "title": "Me at the zoo",
            "language": "en",
            "subtitles": {
                "en": [{"ext": "vtt", "name": "English", "url": "https://example.com/en-manual.vtt"}],
                "de": [{"ext": "vtt", "name": "German", "url": "https://example.com/de-manual.vtt"}],
            },
            "automatic_captions": {
                "en": [{"ext": "vtt", "name": "English", "url": "https://example.com/en-auto.vtt"}],
                "en-orig": [{"ext": "vtt", "name": "English (Original)", "url": "https://example.com/en-orig.vtt"}],
                "en-en": [{"ext": "vtt", "name": "English from English", "url": "https://example.com/en-en.vtt"}],
                "aa-de": [{"ext": "vtt", "name": "Afar from German", "url": "https://example.com/aa-de.vtt"}],
                "aa-en": [{"ext": "vtt", "name": "Afar from English", "url": "https://example.com/aa-en.vtt"}],
            },
        }
        tracks = main._extract_subtitle_tracks(info)
        en_auto = [t for t in tracks if t["kind"] == "auto" and t["lang_family"] == "en"]
        self.assertEqual(len(en_auto), 1)
        self.assertEqual(en_auto[0]["lang"], "en")
        self.assertFalse(en_auto[0]["is_translated"])

        aa_tracks = [t for t in tracks if t["lang_family"] == "aa"]
        self.assertEqual(len(aa_tracks), 1)
        self.assertEqual(aa_tracks[0]["lang"], "aa-en")
        self.assertEqual(aa_tracks[0]["label"], "Afar · 自动翻译")


if __name__ == "__main__":
    unittest.main()
