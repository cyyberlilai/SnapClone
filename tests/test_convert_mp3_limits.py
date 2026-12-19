import asyncio
import http.client
import json
import os
import socket
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from unittest.mock import patch

from fastapi import BackgroundTasks, HTTPException

import main


class _MemoryUploadFile:
    """Minimal async UploadFile stand-in for streaming chunk tests."""

    def __init__(self, payload: bytes, filename: str = "sample.mp4"):
        self._payload = payload
        self._offset = 0
        self.filename = filename

    async def read(self, size: int = -1) -> bytes:
        if self._offset >= len(self._payload):
            return b""
        if size is None or size < 0:
            chunk = self._payload[self._offset :]
            self._offset = len(self._payload)
            return chunk
        chunk = self._payload[self._offset : self._offset + size]
        self._offset += len(chunk)
        return chunk


def _make_request(headers: dict[str, str] | None = None):
    raw_headers = [
        (k.lower().encode("latin-1"), v.encode("latin-1"))
        for k, v in (headers or {}).items()
    ]
    scope = {
        "type": "http",
        "method": "POST",
        "path": "/api/convert-mp3",
        "headers": raw_headers,
    }
    return main.Request(scope)


def _fake_ffmpeg_success_factory(gate: threading.Event | None = None, started_cb=None):
    def _runner(cmd, capture_output=True, text=True, timeout=600):
        if started_cb:
            started_cb(cmd)
        if gate is not None:
            gate.wait(timeout=5)
        out_path = cmd[-1]
        with open(out_path, "wb") as fh:
            fh.write(b"ID3-TEST-MP3")
        return subprocess.CompletedProcess(cmd, 0, stdout="", stderr="")

    return _runner


class ConvertMp3LimitsTest(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self._saved_env = os.environ.copy()
        for key in (
            "RAILWAY_ENVIRONMENT",
            "RAILWAY_ENVIRONMENT_NAME",
            "RAILWAY_PROJECT_ID",
            "RAILWAY_SERVICE_ID",
            "RAILWAY_PUBLIC_DOMAIN",
            "PUBLIC_READONLY_COOKIES",
            "SNAPCLONE_CLOUD_LIMITS",
            "MAX_UPLOAD_MB",
            "MAX_MP3_CONCURRENCY",
        ):
            os.environ.pop(key, None)
        with main._mp3_concurrency_lock:
            main._mp3_active_jobs = 0

    def tearDown(self):
        os.environ.clear()
        os.environ.update(self._saved_env)
        with main._mp3_concurrency_lock:
            main._mp3_active_jobs = 0

    async def test_local_mode_has_no_limits_and_allows_high_content_length_and_concurrency(self):
        state = main.get_auth_state(_make_request())
        self.assertIsNone(state["max_upload_mb"])
        self.assertIsNone(state["max_mp3_concurrency"])

        gate = threading.Event()
        entered = 0
        entered_lock = threading.Lock()
        all_three_entered = threading.Event()

        def on_enter(_cmd):
            nonlocal entered
            with entered_lock:
                entered += 1
                if entered >= 3:
                    all_three_entered.set()

        with tempfile.TemporaryDirectory() as tmpdir, patch.object(
            main, "DOWNLOADS_DIR", tmpdir
        ), patch.object(main, "FFMPEG_BIN", "/usr/bin/ffmpeg"), patch.object(
            main.subprocess,
            "run",
            side_effect=_fake_ffmpeg_success_factory(gate=gate, started_cb=on_enter),
        ):
            # Local mode must NOT block a 1.2 GB Content-Length header or >2 concurrent jobs
            big_header = {"content-length": str(1200 * 1024 * 1024)}
            tasks = [
                asyncio.create_task(
                    main.convert_video_to_mp3(
                        request=_make_request(big_header),
                        background_tasks=BackgroundTasks(),
                        file=_MemoryUploadFile(b"LOCAL_DATA", f"clip_{idx}.mp4"),
                    )
                )
                for idx in range(3)
            ]

            for _ in range(50):
                if all_three_entered.is_set():
                    break
                await asyncio.sleep(0.02)
            self.assertTrue(
                all_three_entered.is_set(),
                "Expected all 3 concurrent jobs to run in unrestricted local mode",
            )
            gate.set()
            responses = await asyncio.gather(*tasks)
            for resp in responses:
                self.assertEqual(resp.status_code, 200)
                self.assertEqual(resp.media_type, "audio/mpeg")
                if os.path.exists(resp.path):
                    os.remove(resp.path)

    async def test_cloud_defaults_and_413_header_preflight(self):
        os.environ["RAILWAY_ENVIRONMENT"] = "production"
        state = main.get_auth_state(_make_request())
        self.assertEqual(state["max_upload_mb"], 200)
        self.assertEqual(state["max_mp3_concurrency"], 2)

        with tempfile.TemporaryDirectory() as tmpdir, patch.object(
            main, "DOWNLOADS_DIR", tmpdir
        ), patch.object(main, "FFMPEG_BIN", "/usr/bin/ffmpeg"), patch.object(
            main.subprocess, "run"
        ) as mock_run:
            # 250 MB (> 200 MB + 64 KB overhead) must be rejected immediately with 413
            oversized_req = _make_request({"content-length": str(250 * 1024 * 1024)})
            with self.assertRaises(HTTPException) as ctx:
                await main.convert_video_to_mp3(
                    request=oversized_req,
                    background_tasks=BackgroundTasks(),
                    file=_MemoryUploadFile(b"SMALL", "huge.mp4"),
                )
            self.assertEqual(ctx.exception.status_code, 413)
            self.assertIn("200 MB", ctx.exception.detail)
            mock_run.assert_not_called()
            self.assertEqual(os.listdir(tmpdir), [])

            # Exact 200 MB + 1 KB multipart header overhead should pass header preflight
            exact_boundary_req = _make_request(
                {"content-length": str(200 * 1024 * 1024 + 1024)}
            )
            mock_run.side_effect = _fake_ffmpeg_success_factory()
            resp = await main.convert_video_to_mp3_alias(
                request=exact_boundary_req,
                background_tasks=BackgroundTasks(),
                file=_MemoryUploadFile(b"OK_BODY", "exact.mp4"),
            )
            self.assertEqual(resp.status_code, 200)
            if os.path.exists(resp.path):
                os.remove(resp.path)

    async def test_cloud_streaming_413_cleans_up_temp_file(self):
        os.environ["RAILWAY_ENVIRONMENT"] = "production"
        os.environ["MAX_UPLOAD_MB"] = "1"  # 1 MB threshold for fast real-byte stream test

        with tempfile.TemporaryDirectory() as tmpdir, patch.object(
            main, "DOWNLOADS_DIR", tmpdir
        ), patch.object(main, "FFMPEG_BIN", "/usr/bin/ffmpeg"), patch.object(
            main.subprocess, "run"
        ) as mock_run:
            # No Content-Length header (chunked stream) with 1.5 MB payload
            streamed_payload = b"X" * (1536 * 1024)
            with self.assertRaises(HTTPException) as ctx:
                await main.convert_video_to_mp3(
                    request=_make_request(),
                    background_tasks=BackgroundTasks(),
                    file=_MemoryUploadFile(streamed_payload, "streamed.mp4"),
                )
            self.assertEqual(ctx.exception.status_code, 413)
            self.assertIn("1 MB", ctx.exception.detail)
            mock_run.assert_not_called()
            self.assertEqual(
                os.listdir(tmpdir),
                [],
                "Partial upload file must be deleted after 413 abort",
            )

    async def test_cloud_concurrency_limit_returns_429_and_recovers(self):
        os.environ["RAILWAY_ENVIRONMENT"] = "production"
        gate = threading.Event()
        entered = 0
        entered_lock = threading.Lock()
        two_active = threading.Event()

        def on_enter(_cmd):
            nonlocal entered
            with entered_lock:
                entered += 1
                if entered >= 2:
                    two_active.set()

        with tempfile.TemporaryDirectory() as tmpdir, patch.object(
            main, "DOWNLOADS_DIR", tmpdir
        ), patch.object(main, "FFMPEG_BIN", "/usr/bin/ffmpeg"), patch.object(
            main.subprocess,
            "run",
            side_effect=_fake_ffmpeg_success_factory(gate=gate, started_cb=on_enter),
        ):
            t1 = asyncio.create_task(
                main.convert_video_to_mp3(
                    request=_make_request(),
                    background_tasks=BackgroundTasks(),
                    file=_MemoryUploadFile(b"A", "one.mp4"),
                )
            )
            t2 = asyncio.create_task(
                main.convert_video_to_mp3(
                    request=_make_request(),
                    background_tasks=BackgroundTasks(),
                    file=_MemoryUploadFile(b"B", "two.mp4"),
                )
            )

            for _ in range(50):
                if two_active.is_set():
                    break
                await asyncio.sleep(0.02)
            self.assertTrue(two_active.is_set())

            with self.assertRaises(HTTPException) as ctx:
                await main.convert_video_to_mp3(
                    request=_make_request(),
                    background_tasks=BackgroundTasks(),
                    file=_MemoryUploadFile(b"C", "three.mp4"),
                )
            self.assertEqual(ctx.exception.status_code, 429)
            self.assertIn("2", ctx.exception.detail)

            gate.set()
            r1, r2 = await asyncio.gather(t1, t2)
            for resp in (r1, r2):
                self.assertEqual(resp.status_code, 200)
                if os.path.exists(resp.path):
                    os.remove(resp.path)

            # Slot counter must recover to 0 so subsequent uploads succeed
            self.assertEqual(main._mp3_active_jobs, 0)
            r3 = await main.convert_video_to_mp3(
                request=_make_request(),
                background_tasks=BackgroundTasks(),
                file=_MemoryUploadFile(b"D", "four.mp4"),
            )
            self.assertEqual(r3.status_code, 200)
            if os.path.exists(r3.path):
                os.remove(r3.path)

    def test_live_ephemeral_cloud_server_http_413(self):
        sock = socket.socket()
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
        sock.close()

        env = os.environ.copy()
        env["RAILWAY_ENVIRONMENT"] = "production"
        proc = subprocess.Popen(
            [
                sys.executable,
                "-m",
                "uvicorn",
                "main:app",
                "--host",
                "127.0.0.1",
                "--port",
                str(port),
            ],
            env=env,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        try:
            deadline = time.time() + 10
            ready = False
            while time.time() < deadline:
                try:
                    conn = http.client.HTTPConnection("127.0.0.1", port, timeout=1)
                    conn.request("GET", "/api/auth/state")
                    res = conn.getresponse()
                    body = res.read()
                    conn.close()
                    if res.status == 200:
                        data = json.loads(body)
                        self.assertEqual(data["max_upload_mb"], 200)
                        self.assertEqual(data["max_mp3_concurrency"], 2)
                        ready = True
                        break
                except Exception:
                    time.sleep(0.15)
            self.assertTrue(ready, "Ephemeral cloud uvicorn failed to start")

            # Send oversized Content-Length over real HTTP without writing 250 MB body
            conn = http.client.HTTPConnection("127.0.0.1", port, timeout=3)
            conn.putrequest("POST", "/api/convert-mp3")
            conn.putheader("Content-Type", "multipart/form-data; boundary=----TestBoundary")
            conn.putheader("Content-Length", str(250 * 1024 * 1024))
            conn.endheaders()
            res = conn.getresponse()
            body = json.loads(res.read().decode("utf-8"))
            conn.close()
            self.assertEqual(res.status, 413)
            self.assertIn("200 MB", body["detail"])
        finally:
            proc.terminate()
            try:
                proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                proc.kill()
                proc.wait(timeout=5)


if __name__ == "__main__":
    unittest.main()
