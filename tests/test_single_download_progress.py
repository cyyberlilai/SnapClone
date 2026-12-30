import os
import tempfile
import unittest
from unittest.mock import patch
from urllib.parse import unquote

from fastapi import BackgroundTasks, HTTPException

import main


class SingleDownloadProgressTests(unittest.TestCase):
    def setUp(self):
        self._tmp_dir = tempfile.TemporaryDirectory()
        self._orig_dl_dir = main.DOWNLOADS_DIR
        main.DOWNLOADS_DIR = self._tmp_dir.name
        main.single_download_results.clear()

    def tearDown(self):
        main.DOWNLOADS_DIR = self._orig_dl_dir
        main.single_download_results.clear()
        self._tmp_dir.cleanup()

    def test_video_progress_lifecycle_and_result_delivery(self):
        job_id = "test-video-job"
        main.progress_data[job_id] = {
            "status": "preparing",
            "phase": "preparing",
            "percent": 0,
            "kind": "video",
        }
        observed_snapshots = []

        class FakeYDL:
            def __init__(self_ydl, opts):
                self_ydl.opts = opts

            def __enter__(self_ydl):
                return self_ydl

            def __exit__(self_ydl, exc_type, exc, tb):
                return False

            def extract_info(self_ydl, url, download=True):
                p_hooks = self_ydl.opts.get("progress_hooks") or []
                pp_hooks = self_ydl.opts.get("postprocessor_hooks") or []

                # Stream 1 (video): 50% -> 100%
                for hook in p_hooks:
                    hook({
                        "status": "downloading",
                        "filename": "v.f137.mp4",
                        "downloaded_bytes": 500,
                        "total_bytes": 1000,
                    })
                observed_snapshots.append(dict(main.progress_data[job_id]))

                for hook in p_hooks:
                    hook({
                        "status": "downloading",
                        "filename": "v.f137.mp4",
                        "downloaded_bytes": 1000,
                        "total_bytes": 1000,
                    })
                    hook({"status": "finished", "filename": "v.f137.mp4"})

                # Stream 2 (audio): 100%
                for hook in p_hooks:
                    hook({
                        "status": "downloading",
                        "filename": "v.f140.m4a",
                        "downloaded_bytes": 200,
                        "total_bytes": 200,
                    })
                observed_snapshots.append(dict(main.progress_data[job_id]))

                # FFmpeg lossless merge phase
                for pph in pp_hooks:
                    pph({"status": "started", "postprocessor": "FFmpegMerger"})
                observed_snapshots.append(dict(main.progress_data[job_id]))

                out_file = os.path.join(main.DOWNLOADS_DIR, f"single_{job_id}.mp4")
                with open(out_file, "wb") as fh:
                    fh.write(b"fake-mp4-bytes")
                return {"id": "vid1", "title": "东京雨夜漫步 4K", "ext": "mp4"}

        with patch.object(main.yt_dlp, "YoutubeDL", FakeYDL):
            main.run_single_media_download(job_id, "https://example.com/watch?v=1", kind="video")

        # Monotonic progression across downloading -> secondary stream -> merging -> completed
        self.assertEqual(observed_snapshots[0]["phase"], "downloading")
        self.assertGreater(observed_snapshots[0]["percent"], 40.0)
        self.assertGreater(observed_snapshots[1]["percent"], observed_snapshots[0]["percent"])
        self.assertEqual(observed_snapshots[2]["phase"], "merging")
        self.assertGreaterEqual(observed_snapshots[2]["percent"], 95.0)

        final_state = main.progress_data.pop(job_id)
        self.assertEqual(final_state["status"], "completed")
        self.assertEqual(final_state["percent"], 100)
        self.assertEqual(final_state["file_url"], f"/api/single-download/result/{job_id}")

        bg = BackgroundTasks()
        resp = main.get_single_download_result(job_id, bg)
        disp = unquote(resp.headers["content-disposition"])
        self.assertIn("东京雨夜漫步 4K.mp4", disp)

        # Second claim on consumed job_id must return 404
        with self.assertRaises(HTTPException) as ctx:
            main.get_single_download_result(job_id, BackgroundTasks())
        self.assertEqual(ctx.exception.status_code, 404)

    def test_audio_transcoding_phase_and_stale_cleanup(self):
        job_id = "test-audio-job"
        main.progress_data[job_id] = {
            "status": "preparing",
            "phase": "preparing",
            "percent": 0,
            "kind": "audio",
        }
        transcode_snapshot = {}

        class FakeAudioYDL:
            def __init__(self_ydl, opts):
                self_ydl.opts = opts

            def __enter__(self_ydl):
                return self_ydl

            def __exit__(self_ydl, exc_type, exc, tb):
                return False

            def extract_info(self_ydl, url, download=True):
                for pph in self_ydl.opts.get("postprocessor_hooks") or []:
                    pph({"status": "started", "postprocessor": "FFmpegExtractAudio"})
                transcode_snapshot.update(main.progress_data[job_id])
                out_file = os.path.join(main.DOWNLOADS_DIR, f"single_{job_id}.mp3")
                with open(out_file, "wb") as fh:
                    fh.write(b"fake-mp3")
                return {"id": "aud1", "title": "测试音频", "ext": "m4a"}

        with patch.object(main.yt_dlp, "YoutubeDL", FakeAudioYDL):
            main.run_single_media_download(job_id, "https://example.com/watch?v=2", kind="audio")

        self.assertEqual(transcode_snapshot["phase"], "transcoding")
        self.assertGreaterEqual(transcode_snapshot["percent"], 94.0)
        final_state = main.progress_data.pop(job_id)
        self.assertEqual(final_state["status"], "completed")
        self.assertEqual(final_state["filename"], "测试音频.mp3")

        # Verify TTL cleanup removes expired unclaimed file
        saved_path = main.single_download_results[job_id]["path"]
        self.assertTrue(os.path.exists(saved_path))
        main._cleanup_stale_single_results(now_ts=main.single_download_results[job_id]["created_at"] + 601)
        self.assertNotIn(job_id, main.single_download_results)
        self.assertFalse(os.path.exists(saved_path))

    def test_progress_sse_closes_immediately_on_terminal_states(self):
        import asyncio
        import json
        import time

        async def _consume(job_id):
            resp = await main.get_progress(job_id)
            chunks = []
            async for part in resp.body_iterator:
                chunks.append(part.decode() if isinstance(part, bytes) else part)
            return resp, chunks

        for status in ("completed", "error", "cancelled"):
            job_id = f"sse-term-{status}"
            main.progress_data[job_id] = {"status": status, "percent": 100 if status == "completed" else 0}
            started = time.monotonic()
            resp, chunks = asyncio.run(_consume(job_id))
            elapsed = time.monotonic() - started
            self.assertLess(elapsed, 0.5)
            self.assertEqual(resp.headers.get("cache-control"), "no-cache, no-transform")
            self.assertEqual(len(chunks), 1)
            payload = json.loads(chunks[0].removeprefix("data: ").strip())
            self.assertEqual(payload["status"], status)
            main._cleanup_finished_progress(job_id)
            self.assertNotIn(job_id, main.progress_data)


if __name__ == "__main__":
    unittest.main()
