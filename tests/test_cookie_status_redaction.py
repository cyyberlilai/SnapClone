import json
import os
import re
import tempfile
import unittest
from unittest.mock import patch

from starlette.requests import Request

import main


def _make_request(path: str, headers: list[tuple[bytes, bytes]] | None = None) -> Request:
    scope = {
        "type": "http",
        "method": "GET",
        "path": path,
        "query_string": b"",
        "headers": headers or [],
    }
    return Request(scope)


def _extract_init_json(html_text: str) -> dict:
    match = re.search(
        r'<script[^>]*id="snapcloneInitData"[^>]*type="application/json"[^>]*>(.*?)</script>',
        html_text,
        re.DOTALL,
    )
    assert match is not None, "Missing snapcloneInitData JSON payload in rendered HTML"
    return json.loads(match.group(1))


class CookieStatusRedactionTests(unittest.TestCase):
    def setUp(self):
        self._tmpdir = tempfile.TemporaryDirectory()
        self.cookie_path = os.path.join(self._tmpdir.name, "cookies.txt")
        with open(self.cookie_path, "w", encoding="utf-8") as fh:
            fh.write(
                "# Netscape HTTP Cookie File\n"
                "#HttpOnly_.bilibili.com\tTRUE\t/\tTRUE\t0\tSESSDATA\tsecret_bili_token\n"
                ".dailymotion.com\tTRUE\t/\tTRUE\t0\tdm_tok\tsecret_dm_token\n"
            )
        self._cookie_patch = patch.object(main, "COOKIE_FILE", self.cookie_path)
        self._cookie_patch.start()
        main._cookies_status_cache.clear()
        self._prev_pw = os.environ.pop("ACCESS_PASSWORD", None)
        self._prev_readonly = os.environ.pop("PUBLIC_READONLY_COOKIES", None)

    def tearDown(self):
        self._cookie_patch.stop()
        main._cookies_status_cache.clear()
        if self._prev_pw is not None:
            os.environ["ACCESS_PASSWORD"] = self._prev_pw
        else:
            os.environ.pop("ACCESS_PASSWORD", None)
        if self._prev_readonly is not None:
            os.environ["PUBLIC_READONLY_COOKIES"] = self._prev_readonly
        else:
            os.environ.pop("PUBLIC_READONLY_COOKIES", None)
        self._tmpdir.cleanup()

    def test_unauthenticated_redacts_when_access_password_is_set(self):
        os.environ["ACCESS_PASSWORD"] = "topsecret"

        anon_status = main.cookies_status(_make_request("/api/cookies/status"))
        self.assertEqual(
            anon_status,
            {"success": True, "configured": True, "count": 2, "readonly": False},
        )
        self.assertNotIn("domains", anon_status)
        self.assertNotIn("bilibili_logged_in", anon_status)
        self.assertNotIn("size", anon_status)

        anon_html = main.read_root(_make_request("/")).body.decode("utf-8")
        init_data = _extract_init_json(anon_html)
        self.assertEqual(
            init_data["cookies"],
            {"success": True, "configured": True, "count": 2, "readonly": False},
        )
        self.assertFalse(init_data["auth"]["authenticated"])

    def test_authorized_request_receives_full_domains_and_sessdata_state(self):
        os.environ["ACCESS_PASSWORD"] = "topsecret"
        token = main._sign_access_token("topsecret")
        auth_headers = [(b"cookie", f"{main.ACCESS_COOKIE_NAME}={token}".encode("utf-8"))]

        # Prime unauthorized cache first to ensure caches never cross-leak
        anon_status = main.cookies_status(_make_request("/api/cookies/status"))
        self.assertNotIn("domains", anon_status)

        auth_status = main.cookies_status(_make_request("/api/cookies/status", headers=auth_headers))
        self.assertTrue(auth_status["configured"])
        self.assertFalse(auth_status["readonly"])
        self.assertEqual(auth_status["domains"], ["bilibili.com", "dailymotion.com"])
        self.assertTrue(auth_status["bilibili_logged_in"])
        self.assertGreater(auth_status["size"], 0)

        auth_html = main.read_root(_make_request("/", headers=auth_headers)).body.decode("utf-8")
        init_data = _extract_init_json(auth_html)
        self.assertTrue(init_data["auth"]["authenticated"])
        self.assertEqual(init_data["cookies"]["domains"], ["bilibili.com", "dailymotion.com"])
        self.assertTrue(init_data["cookies"]["bilibili_logged_in"])

    def test_public_readonly_mode_always_redacts_domains(self):
        os.environ["PUBLIC_READONLY_COOKIES"] = "true"
        status = main.cookies_status(_make_request("/api/cookies/status"))
        self.assertEqual(
            status,
            {"success": True, "configured": True, "count": 2, "readonly": True},
        )
        self.assertNotIn("domains", status)
        self.assertNotIn("bilibili_logged_in", status)

    def test_local_unprotected_mode_returns_full_domains(self):
        status = main.cookies_status(_make_request("/api/cookies/status"))
        self.assertEqual(status["domains"], ["bilibili.com", "dailymotion.com"])
        self.assertTrue(status["bilibili_logged_in"])
        self.assertFalse(status["readonly"])


if __name__ == "__main__":
    unittest.main()
