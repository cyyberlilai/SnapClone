import asyncio
import os
import tempfile
import unittest
from unittest.mock import patch

from fastapi import HTTPException

import main


class _MemoryUploadFile:
    """Minimal async UploadFile stand-in for cookie upload tests."""

    def __init__(self, payload: bytes, filename: str = "cookies.txt"):
        self._payload = payload

    async def read(self, size: int = -1) -> bytes:
        return self._payload


class CookieSyncMergeTests(unittest.TestCase):
    def setUp(self):
        self._tmpdir = tempfile.TemporaryDirectory()
        self.cookie_path = os.path.join(self._tmpdir.name, "cookies.txt")
        self._cookie_patch = patch.object(main, "COOKIE_FILE", self.cookie_path)
        self._cookie_patch.start()
        self._prev_readonly = os.environ.pop("PUBLIC_READONLY_COOKIES", None)

    def tearDown(self):
        self._cookie_patch.stop()
        if self._prev_readonly is not None:
            os.environ["PUBLIC_READONLY_COOKIES"] = self._prev_readonly
        else:
            os.environ.pop("PUBLIC_READONLY_COOKIES", None)
        self._tmpdir.cleanup()

    def test_merge_preserves_other_domains_and_refreshes_target(self):
        bili = (
            "# Netscape HTTP Cookie File\n"
            "#HttpOnly_.bilibili.com\tTRUE\t/\tTRUE\t0\tSESSDATA\tbili_old_token\n"
            ".youtube.com\tTRUE\t/\tTRUE\t0\tSAPISID\tyt_token\n"
        )
        r1 = asyncio.run(main.upload_cookies(_MemoryUploadFile(bili.encode("utf-8")), merge=False))
        self.assertEqual(r1["domains"], ["bilibili.com", "youtube.com"])

        reddit = (
            "# Netscape HTTP Cookie File\n"
            "#HttpOnly_.reddit.com\tTRUE\t/\tTRUE\t0\treddit_session\tred_token\n"
        )
        r2 = asyncio.run(
            main.upload_cookies(_MemoryUploadFile(reddit.encode("utf-8")), merge=True, site="reddit.com")
        )
        self.assertTrue(r2["merged"])
        self.assertEqual(r2["domains"], ["bilibili.com", "reddit.com", "youtube.com"])

        with open(self.cookie_path, "r", encoding="utf-8") as fh:
            saved = fh.read()
        self.assertIn("bili_old_token", saved)
        self.assertIn("red_token", saved)
        self.assertIn("yt_token", saved)

        # Syncing Bilibili again refreshes Bilibili while keeping Reddit and YouTube intact
        bili_new = (
            "# Netscape HTTP Cookie File\n"
            "#HttpOnly_.bilibili.com\tTRUE\t/\tTRUE\t0\tSESSDATA\tbili_fresh_token\n"
        )
        r3 = asyncio.run(
            main.upload_cookies(_MemoryUploadFile(bili_new.encode("utf-8")), merge=True, site="bilibili.com")
        )
        self.assertEqual(r3["domains"], ["bilibili.com", "reddit.com", "youtube.com"])
        with open(self.cookie_path, "r", encoding="utf-8") as fh:
            saved_after = fh.read()
        self.assertNotIn("bili_old_token", saved_after)
        self.assertIn("bili_fresh_token", saved_after)
        self.assertIn("red_token", saved_after)
        self.assertIn("yt_token", saved_after)

    def test_merge_supports_second_level_public_suffixes(self):
        asyncio.run(
            main.upload_cookies(
                _MemoryUploadFile(
                    b"# Netscape HTTP Cookie File\n.bilibili.com\tTRUE\t/\tTRUE\t0\tSESSDATA\tbili_keep\n"
                ),
                merge=False,
            )
        )
        res = asyncio.run(
            main.upload_cookies(
                _MemoryUploadFile(
                    b"# Netscape HTTP Cookie File\n.bbc.co.uk\tTRUE\t/\tTRUE\t0\tckns_policy\t111\n"
                ),
                merge=True,
                site="bbc.co.uk",
            )
        )
        self.assertEqual(res["domains"], ["bbc.co.uk", "bilibili.com"])

    def test_upload_readonly_returns_403_and_leaves_file_untouched(self):
        with open(self.cookie_path, "w", encoding="utf-8") as fh:
            fh.write("# Netscape HTTP Cookie File\n.bilibili.com\tTRUE\t/\tTRUE\t0\tSESSDATA\tkeep_me\n")
        os.environ["PUBLIC_READONLY_COOKIES"] = "1"

        with self.assertRaises(HTTPException) as ctx:
            asyncio.run(
                main.upload_cookies(
                    _MemoryUploadFile(
                        b"# Netscape HTTP Cookie File\n.reddit.com\tTRUE\t/\tTRUE\t0\treddit_session\txxx\n"
                    ),
                    merge=True,
                    site="reddit.com",
                )
            )
        self.assertEqual(ctx.exception.status_code, 403)
        self.assertIn("只读", ctx.exception.detail)
        with open(self.cookie_path, "r", encoding="utf-8") as fh:
            self.assertIn("keep_me", fh.read())


if __name__ == "__main__":
    unittest.main()
