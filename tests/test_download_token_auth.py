import os
import unittest
from urllib.parse import urlencode

from starlette.requests import Request

import main


def _make_request(method: str, path: str, query_params: dict | None = None, headers: list | None = None) -> Request:
    qs = urlencode(query_params or {}).encode("utf-8")
    scope = {
        "type": "http",
        "method": method,
        "path": path,
        "query_string": qs,
        "headers": headers or [],
    }
    return Request(scope)


class DownloadTokenAuthTests(unittest.TestCase):
    def setUp(self):
        self._prev_pw = os.environ.get("ACCESS_PASSWORD")
        os.environ["ACCESS_PASSWORD"] = "secret123"

    def tearDown(self):
        if self._prev_pw is not None:
            os.environ["ACCESS_PASSWORD"] = self._prev_pw
        else:
            os.environ.pop("ACCESS_PASSWORD", None)

    def test_verify_returns_scoped_download_token_distinct_from_password(self):
        res = main.verify_auth_code(main.AuthVerifyRequest(code="secret123"))
        body = res.body.decode("utf-8")
        self.assertIn("download_token", body)
        self.assertNotIn("secret123", body)

        token = main._sign_download_token("secret123")
        self.assertNotEqual(token, "secret123")
        self.assertNotEqual(token, main._sign_access_token("secret123"))

    def test_download_token_authorizes_only_download_get_routes(self):
        token = main._sign_download_token("secret123")
        for path in main.DOWNLOAD_TOKEN_PATHS:
            req = _make_request("GET", path, {"url": "https://example.com/v", "access_token": token})
            self.assertTrue(main._request_is_authorized(req, "secret123"))

        # Must not authorize non-download APIs or POST methods
        self.assertFalse(
            main._request_is_authorized(
                _make_request("POST", "/api/extract", {"access_token": token}),
                "secret123",
            )
        )
        self.assertFalse(
            main._request_is_authorized(
                _make_request("GET", "/", {"access_token": token}),
                "secret123",
            )
        )
        self.assertFalse(
            main._request_is_authorized(
                _make_request("GET", "/api/download", {"access_token": "wrong-token"}),
                "secret123",
            )
        )
        self.assertFalse(
            main._request_is_authorized(
                _make_request("GET", "/api/download", {"access_token": main._sign_access_token("secret123")}),
                "secret123",
            )
        )


if __name__ == "__main__":
    unittest.main()
