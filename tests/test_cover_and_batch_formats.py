import os
import tempfile
import unittest
from unittest.mock import patch

import main


class TestCoverAndBatchFormats(unittest.TestCase):
    def test_formats_include_cover_image_for_video_audio_live_and_flat(self):
        vid_fmts, _ = main._formats_for_source_type("video", info={"thumbnail": "https://example.com/t.jpg", "formats": [{"vcodec": "h264", "height": 1080, "ext": "mp4"}]})
        self.assertTrue(any(f["id"] == "cover:image" and f["label_zh"] == "封面图片" and f["label_en"] == "Cover Image" for f in vid_fmts))

        flat_fmts, _ = main._formats_for_source_type("video", info={})
        self.assertTrue(any(f["id"] == "cover:image" for f in flat_fmts))

        aud_fmts, _ = main._formats_for_source_type("audio", info={"thumbnail": "https://example.com/a.jpg"})
        self.assertTrue(any(f["id"] == "cover:image" for f in aud_fmts))

        live_fmts, _ = main._formats_for_source_type("live", info={})
        self.assertTrue(any(f["id"] == "cover:image" for f in live_fmts))

    def test_build_desktop_ydl_opts_accepts_legacy_aliases(self):
        audio_opts = main._build_desktop_ydl_opts(format_id="audio", outtmpl="/tmp/x.%(ext)s", progress_hooks=[])
        self.assertEqual(audio_opts.get("postprocessors", [{}])[0].get("key"), "FFmpegExtractAudio")

        hd_opts = main._build_desktop_ydl_opts(format_id="1080p", outtmpl="/tmp/x.%(ext)s", progress_hooks=[])
        self.assertIn("height<=1080", hd_opts["format"])

    @patch("main._download_direct_http")
    def test_desktop_download_cover_image_saves_file_and_completes(self, mock_direct_dl):
        with tempfile.TemporaryDirectory() as tmp_dir:
            orig_data_dir = main.DATA_DIR
            orig_hist_dir = main._desktop_history_loaded_dir
            main.DATA_DIR = tmp_dir
            main._desktop_history_loaded_dir = tmp_dir
            try:
                def fake_dl(url, dest_dir, title, cancel_event, task_id=None, referer_url=None):
                    out = os.path.join(dest_dir, "cover_raw.jpg")
                    with open(out, "wb") as fh:
                        fh.write(b"\xff\xd8\xff\xe0MOCK_JPG")
                    return out

                mock_direct_dl.side_effect = fake_dl
                task = main._enqueue_desktop_task(
                    url="https://www.bilibili.com/video/BV1wCKA6AE8u",
                    format_id="cover:image",
                    title="杀戮尖塔测试",
                    source_type="video",
                    thumbnail="http://i0.hdslb.com/bfs/archive/test.jpg",
                    save_dir=tmp_dir,
                )
                # Clear queue event & run synchronously in test
                main._run_desktop_download_task(task["task_id"])
                snap = main._desktop_tasks[task["task_id"]]
                self.assertEqual(snap["status"], "completed")
                self.assertTrue(snap["output_path"].endswith(".jpg"))
                self.assertTrue(os.path.isfile(snap["output_path"]))
                # Verify http:// Bilibili cover was upgraded to https:// and Referer passed
                called_url = mock_direct_dl.call_args.args[0]
                self.assertTrue(called_url.startswith("https://"))
                self.assertEqual(mock_direct_dl.call_args.kwargs.get("referer_url"), "https://www.bilibili.com/video/BV1wCKA6AE8u")
            finally:
                main.DATA_DIR = orig_data_dir
                main._desktop_history_loaded_dir = orig_hist_dir


if __name__ == "__main__":
    unittest.main()
