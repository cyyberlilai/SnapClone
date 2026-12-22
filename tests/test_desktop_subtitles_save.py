import json
import os
import tempfile
import unittest
from unittest.mock import patch

from starlette.requests import Request

import main


def _make_json_request(payload: dict) -> Request:
    body = json.dumps(payload).encode("utf-8")

    async def receive():
        return {"type": "http.request", "body": body, "more_body": False}

    scope = {
        "type": "http",
        "method": "POST",
        "path": "/api/desktop/subtitles/save",
        "headers": [(b"content-type", b"application/json")],
    }
    return Request(scope, receive=receive)


class TestDesktopSubtitlesSave(unittest.IsolatedAsyncioTestCase):
    async def test_desktop_save_subtitle_writes_srt_vtt_txt_to_save_dir(self):
        with tempfile.TemporaryDirectory() as tmp_dir:
            save_dir = os.path.join(tmp_dir, "sub_saves")
            os.makedirs(save_dir, exist_ok=True)

            with patch("main._load_desktop_settings", return_value={"save_dir": save_dir}):
                for fmt, content in (
                    ("srt", "1\n00:00:00,000 --> 00:00:02,000\n测试字幕\n"),
                    ("vtt", "WEBVTT\n\n00:00:00.000 --> 00:00:02.000\n测试字幕\n"),
                    ("txt", "测试字幕\n"),
                ):
                    req = _make_json_request({
                        "fmt": fmt,
                        "title": "Waves 17/新出失真器: 测试",
                        "content": content,
                    })
                    body = await main.desktop_save_subtitle(req)
                    self.assertTrue(body["success"])
                    self.assertEqual(body["save_dir"], save_dir)
                    self.assertEqual(body["filename"], f"Waves 17_新出失真器_ 测试.{fmt}")
                    self.assertEqual(body["output_path"], os.path.join(save_dir, f"Waves 17_新出失真器_ 测试.{fmt}"))
                    with open(body["output_path"], "r", encoding="utf-8") as fh:
                        self.assertEqual(fh.read(), content)

    async def test_desktop_save_subtitle_fetches_remote_track_when_content_omitted(self):
        with tempfile.TemporaryDirectory() as tmp_dir:
            save_dir = os.path.join(tmp_dir, "sub_saves")
            os.makedirs(save_dir, exist_ok=True)
            req = _make_json_request({
                "fmt": "vtt",
                "title": "远程字幕测试",
                "url": "https://example.com/sub.vtt",
                "ext": "vtt",
            })

            with (
                patch("main._load_desktop_settings", return_value={"save_dir": save_dir}),
                patch("main.fetch_subtitle_text", return_value={
                    "srt_text": "1\n00:00:00,000 --> 00:00:01,000\nHi\n",
                    "vtt_text": "WEBVTT\n\n00:00:00.000 --> 00:00:01.000\nHi\n",
                    "plain_text": "Hi\n",
                }),
            ):
                body = await main.desktop_save_subtitle(req)

            self.assertTrue(body["success"])
            self.assertEqual(body["filename"], "远程字幕测试.vtt")
            self.assertTrue(os.path.isfile(body["output_path"]))
