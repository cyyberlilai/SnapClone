import io
import json
import os
import subprocess
import tempfile
import unittest
from unittest.mock import patch

from starlette.datastructures import UploadFile
from starlette.requests import Request

import main


def _make_json_request(payload: dict) -> Request:
    body = json.dumps(payload).encode("utf-8")

    async def receive():
        return {"type": "http.request", "body": body, "more_body": False}

    scope = {
        "type": "http",
        "method": "POST",
        "path": "/api/desktop/convert/mp3-url",
        "headers": [(b"content-type", b"application/json")],
    }
    return Request(scope, receive=receive)


class TestDesktopConvertMp3(unittest.IsolatedAsyncioTestCase):
    async def test_desktop_convert_local_mp3_saves_into_configured_save_dir(self):
        with tempfile.TemporaryDirectory() as tmp_dir:
            save_dir = os.path.join(tmp_dir, "custom_saves")
            os.makedirs(save_dir, exist_ok=True)
            upload = UploadFile(filename="真正的 AI PC 来了？黄仁勋视频.mp4", file=io.BytesIO(b"FAKE_MP4"))

            def fake_run(cmd, capture_output=True, text=True, timeout=600):
                out_path = cmd[-1]
                with open(out_path, "wb") as fh:
                    fh.write(b"ID3MOCKMP3DATA")
                return subprocess.CompletedProcess(cmd, 0, "", "")

            with (
                patch.object(main, "FFMPEG_BIN", "/usr/bin/ffmpeg"),
                patch("main._load_desktop_settings", return_value={"save_dir": save_dir}),
                patch("main.subprocess.run", side_effect=fake_run),
            ):
                body = await main.desktop_convert_local_mp3(file=upload)

            self.assertTrue(body["success"])
            self.assertEqual(body["save_dir"], save_dir)
            self.assertEqual(body["filename"], "真正的 AI PC 来了？黄仁勋视频.mp3")
            self.assertEqual(body["output_path"], os.path.join(save_dir, "真正的 AI PC 来了？黄仁勋视频.mp3"))
            self.assertTrue(os.path.isfile(body["output_path"]))

    async def test_desktop_extract_mp3_url_uses_video_title_and_saves_to_save_dir(self):
        with tempfile.TemporaryDirectory() as tmp_dir:
            save_dir = os.path.join(tmp_dir, "custom_saves")
            os.makedirs(save_dir, exist_ok=True)
            req = _make_json_request({"url": "https://www.bilibili.com/video/BV1test123"})

            def fake_extract(ydl_opts, url, *, download, before_retry=None):
                out_mp3 = ydl_opts["outtmpl"].replace("%(ext)s", "mp3")
                with open(out_mp3, "wb") as fh:
                    fh.write(b"ID3EXTRACTEDMP3")
                return {
                    "id": "BV1test123",
                    "title": "杀戮尖塔 2: 全新架构/测试视频",
                    "ext": "mp3",
                }

            with (
                patch("main._load_desktop_settings", return_value={"save_dir": save_dir}),
                patch("main._extract_info_with_rate_pacing", side_effect=fake_extract),
            ):
                body = await main.desktop_extract_mp3_url(req)

            self.assertTrue(body["success"])
            self.assertEqual(body["save_dir"], save_dir)
            self.assertNotEqual(body["filename"], "audio.mp3")
            self.assertEqual(body["filename"], "杀戮尖塔 2_ 全新架构_测试视频.mp3")
            self.assertTrue(body["output_path"].startswith(save_dir + os.sep))
            self.assertTrue(os.path.isfile(body["output_path"]))
