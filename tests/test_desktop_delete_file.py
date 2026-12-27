import os
import tempfile
import unittest

from fastapi import HTTPException

import main


class DesktopDeleteTaskFileTests(unittest.TestCase):
    def setUp(self):
        self._tmp_dir = tempfile.TemporaryDirectory()
        self._orig_data_dir = main.DATA_DIR
        main.DATA_DIR = self._tmp_dir.name

    def tearDown(self):
        with main._desktop_tasks_lock:
            main._desktop_tasks.pop("test-del-1", None)
            main._desktop_tasks.pop("test-del-outside", None)
            main._desktop_task_events.pop("test-del-1", None)
            main._desktop_task_events.pop("test-del-outside", None)
        main.DATA_DIR = self._orig_data_dir
        self._tmp_dir.cleanup()

    def test_delete_task_file_removes_file_and_task(self):
        save_dir = os.path.join(self._tmp_dir.name, "downloads")
        os.makedirs(save_dir, exist_ok=True)
        target_file = os.path.join(save_dir, "demo.mp4")
        with open(target_file, "wb") as fh:
            fh.write(b"video-bytes")

        with main._desktop_tasks_lock:
            main._desktop_tasks["test-del-1"] = {
                "task_id": "test-del-1",
                "id": "test-del-1",
                "url": "https://example.com/v.mp4",
                "title": "Demo",
                "status": "completed",
                "save_dir": save_dir,
                "output_path": target_file,
            }

        body = main.desktop_delete_task_file("test-del-1")
        self.assertTrue(body["success"])
        self.assertTrue(body["deleted"])
        self.assertEqual(body["filename"], "demo.mp4")
        self.assertFalse(os.path.exists(target_file))
        with main._desktop_tasks_lock:
            self.assertNotIn("test-del-1", main._desktop_tasks)

    def test_delete_task_file_rejects_path_outside_save_dir(self):
        save_dir = os.path.join(self._tmp_dir.name, "downloads")
        os.makedirs(save_dir, exist_ok=True)
        outside_file = os.path.join(self._tmp_dir.name, "secret.txt")
        with open(outside_file, "w", encoding="utf-8") as fh:
            fh.write("keep")

        with main._desktop_tasks_lock:
            main._desktop_tasks["test-del-outside"] = {
                "task_id": "test-del-outside",
                "id": "test-del-outside",
                "url": "https://example.com/v.mp4",
                "title": "Outside",
                "status": "completed",
                "save_dir": save_dir,
                "output_path": outside_file,
            }

        with self.assertRaises(HTTPException) as ctx:
            main.desktop_delete_task_file("test-del-outside")
        self.assertEqual(ctx.exception.status_code, 403)
        self.assertTrue(os.path.exists(outside_file))


if __name__ == "__main__":
    unittest.main()
