import asyncio
import json
import os
import unittest

from PIL import Image
from starlette.requests import Request

import main


def _make_request(method: str, path: str) -> Request:
    scope = {
        "type": "http",
        "method": method,
        "path": path,
        "query_string": b"",
        "headers": [],
    }
    return Request(scope)


class BrandAssetsTests(unittest.TestCase):
    def setUp(self):
        self._prev_pw = os.environ.get("ACCESS_PASSWORD")
        self._prev_mode = os.environ.get("ACCESS_MODE")

    def tearDown(self):
        if self._prev_pw is not None:
            os.environ["ACCESS_PASSWORD"] = self._prev_pw
        else:
            os.environ.pop("ACCESS_PASSWORD", None)
        if self._prev_mode is not None:
            os.environ["ACCESS_MODE"] = self._prev_mode
        else:
            os.environ.pop("ACCESS_MODE", None)

    def test_generated_brand_images_and_manifest(self):
        static_dir = main.STATIC_DIR
        for rel in (
            "favicon.svg",
            "favicon.ico",
            "favicon-16x16.png",
            "favicon-32x32.png",
            "apple-touch-icon.png",
            "icon-192.png",
            "icon-512.png",
            "icon-maskable-512.png",
            "site.webmanifest",
            os.path.join("img", "og-cover.png"),
        ):
            self.assertTrue(os.path.isfile(os.path.join(static_dir, rel)), f"Missing {rel}")

        with Image.open(os.path.join(static_dir, "apple-touch-icon.png")) as apple_img:
            self.assertEqual(apple_img.size, (180, 180))
            self.assertEqual(apple_img.mode, "RGB")

        with Image.open(os.path.join(static_dir, "img", "og-cover.png")) as og_img:
            self.assertEqual(og_img.size, (1200, 630))
            self.assertEqual(og_img.mode, "RGB")

        with open(os.path.join(static_dir, "site.webmanifest"), "r", encoding="utf-8") as fh:
            manifest = json.load(fh)
        self.assertEqual(manifest["short_name"], "SnapClone")
        self.assertEqual(len(manifest["icons"]), 3)

    def test_root_asset_handlers_and_public_actions_allowlist(self):
        for fn, expected_ct in (
            (main.read_favicon_ico, "image/x-icon"),
            (main.read_apple_touch_icon, "image/png"),
            (main.read_site_manifest, "application/manifest+json"),
        ):
            resp = fn()
            self.assertEqual(resp.media_type, expected_ct)
            self.assertTrue(os.path.isfile(resp.path))
            self.assertEqual(resp.headers.get("cache-control"), "public, max-age=86400")

        os.environ["ACCESS_PASSWORD"] = "secret123"
        os.environ["ACCESS_MODE"] = "actions"

        async def _pass_through(_req):
            return main.Response(content="ok", status_code=200)

        for public_path in (
            "/favicon.ico",
            "/apple-touch-icon.png",
            "/apple-touch-icon-precomposed.png",
            "/site.webmanifest",
        ):
            req = _make_request("GET", public_path)
            resp = asyncio.run(main.access_password_middleware(req, _pass_through))
            self.assertEqual(resp.status_code, 200, f"Unexpected status for {public_path}")

    def test_index_and_desktop_html_link_brand_icons_and_og_tags(self):
        with open(os.path.join(main.STATIC_DIR, "index.html"), "r", encoding="utf-8") as fh:
            html = fh.read()
        for snippet in (
            "/static/favicon.svg",
            "/static/favicon-32x32.png",
            "/static/favicon-16x16.png",
            "/static/favicon.ico",
            "/static/apple-touch-icon.png",
            "/static/site.webmanifest",
            'property="og:image" content="/static/img/og-cover.png',
            'name="twitter:image" content="/static/img/og-cover.png',
        ):
            self.assertIn(snippet, html)

        with open(os.path.join(main.STATIC_DIR, "desktop.html"), "r", encoding="utf-8") as fh:
            desktop_html = fh.read()
        for snippet in (
            "/static/favicon.svg",
            "/static/favicon-32x32.png",
            "/static/favicon.ico",
            "/static/apple-touch-icon.png",
        ):
            self.assertIn(snippet, desktop_html)


if __name__ == "__main__":
    unittest.main()
