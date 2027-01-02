import asyncio
import json
import os
import re
import unittest

from starlette.requests import Request

import build_assets
import main

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def _make_request(method: str, path: str, headers: dict | None = None) -> Request:
    raw_headers = [
        (k.lower().encode("latin-1"), v.encode("latin-1"))
        for k, v in (headers or {}).items()
    ]
    scope = {
        "type": "http",
        "scheme": "http",
        "server": ("localhost", 80),
        "method": method,
        "path": path,
        "query_string": b"",
        "headers": raw_headers,
    }
    return Request(scope)


class TestSecurityHeadersAndFrontendAssets(unittest.TestCase):
    def test_dead_webfonts_removed_from_css(self):
        for rel in ("static/tokens.css", "static/style.css", "static/desktop.css"):
            with open(os.path.join(REPO_ROOT, rel), "r", encoding="utf-8") as fh:
                css = fh.read()
            for dead_font in ("'Inter'", "'Plus Jakarta Sans'", "'JetBrains Mono'", "'Noto Sans SC'"):
                self.assertNotIn(dead_font, css, f"Found dead WebFont {dead_font} in {rel}")

    def test_logo_svg_uses_symbol_and_use_reuse(self):
        with open(os.path.join(REPO_ROOT, "static", "index.html"), "r", encoding="utf-8") as fh:
            index_html = fh.read()
        self.assertIn('<symbol id="icon-logo"', index_html)
        self.assertEqual(len(re.findall(r'<use href="#icon-logo"></use>', index_html)), 4)
        self.assertEqual(len(re.findall(r"M 20 35 L 35 35 L 40 20", index_html)), 1)

        with open(os.path.join(REPO_ROOT, "static", "desktop.html"), "r", encoding="utf-8") as fh:
            desktop_html = fh.read()
        self.assertIn('<symbol id="icon-logo"', desktop_html)
        self.assertEqual(len(re.findall(r'<use href="#icon-logo"></use>', desktop_html)), 3)
        self.assertEqual(len(re.findall(r"M 20 35 L 35 35 L 40 20", desktop_html)), 1)

    def test_build_assets_outputs_smaller_valid_bundles_and_html_resolves_them(self):
        summary = build_assets.build_all()
        self.assertGreaterEqual(len(summary), 6)
        for name, info in summary.items():
            self.assertLess(info["dst_bytes"], info["src_bytes"], f"{name} was not compressed")

        req = _make_request("GET", "/", headers={"host": "localhost:8000"})
        root_resp = main.read_root(req)
        root_body = root_resp.body.decode("utf-8")
        self.assertIn("/static/dist/style.min.css", root_body)
        self.assertNotIn("/static/tokens.css", root_body)
        self.assertIn("/static/dist/i18n.min.js", root_body)
        self.assertIn("/static/dist/script.min.js", root_body)

        desktop_resp = main.read_desktop()
        desktop_body = desktop_resp.body.decode("utf-8")
        self.assertIn("/static/dist/desktop.min.css", desktop_body)
        self.assertNotIn("/static/tokens.css", desktop_body)
        self.assertIn("/static/dist/desktop-i18n.min.js", desktop_body)
        self.assertIn("/static/dist/desktop.min.js", desktop_body)

    def test_shared_tokens_inlined_into_both_css_bundles_and_unified_green(self):
        build_assets.build_all()
        with open(os.path.join(REPO_ROOT, "static", "tokens.css"), "r", encoding="utf-8") as fh:
            tokens_css = fh.read()
        with open(os.path.join(REPO_ROOT, "static", "desktop.css"), "r", encoding="utf-8") as fh:
            desktop_css = fh.read()
        with open(os.path.join(REPO_ROOT, "static", "dist", "style.min.css"), "r", encoding="utf-8") as fh:
            style_min = fh.read()
        with open(os.path.join(REPO_ROOT, "static", "dist", "desktop.min.css"), "r", encoding="utf-8") as fh:
            desktop_min = fh.read()

        self.assertIn("--palette-green-500: #22c55e;", tokens_css)
        self.assertIn("--color-success: var(--palette-green-500);", tokens_css)
        self.assertNotIn("#10b981", desktop_css)
        self.assertNotIn("16, 185, 129", desktop_css)
        self.assertRegex(style_min, r"--palette-green-500:\s*#22c55e")
        self.assertRegex(desktop_min, r"--palette-green-500:\s*#22c55e")
        self.assertNotIn("#10b981", desktop_min)

    def test_security_headers_middleware_attaches_required_headers(self):
        async def _pass_through(_req):
            return main.Response(content="ok", status_code=200)

        req = _make_request("GET", "/")
        resp = asyncio.run(main.security_headers_middleware(req, _pass_through))
        self.assertEqual(resp.headers.get("X-Content-Type-Options"), "nosniff")
        self.assertEqual(resp.headers.get("Referrer-Policy"), "strict-origin-when-cross-origin")
        self.assertEqual(resp.headers.get("X-Frame-Options"), "SAMEORIGIN")
        self.assertEqual(
            resp.headers.get("Permissions-Policy"),
            "camera=(), microphone=(), geolocation=()",
        )
        csp = resp.headers.get("Content-Security-Policy", "")
        self.assertIn("default-src 'self'", csp)
        self.assertIn("script-src 'self';", csp)
        self.assertNotIn("script-src 'self' 'unsafe-inline'", csp)
        self.assertIn("frame-ancestors 'self'", csp)

    def test_html_has_no_inline_executable_scripts_and_provides_json_ld(self):
        for rel in ("index.html", "desktop.html"):
            with open(os.path.join(REPO_ROOT, "static", rel), "r", encoding="utf-8") as fh:
                html_text = fh.read()
            self.assertIn('/static/theme-init.js', html_text, f"Missing theme-init.js in {rel}")
            for tag in re.findall(r"<script\b[^>]*>", html_text):
                if 'src="' in tag:
                    continue
                self.assertIn(
                    'type="application/ld+json"',
                    tag,
                    f"Unexpected inline executable <script> in {rel}: {tag}",
                )

        req = _make_request("GET", "/", headers={"host": "snapclone.example.com", "x-forwarded-proto": "https"})
        resp = main.read_root(req)
        self.assertEqual(resp.status_code, 200)
        body = resp.body.decode("utf-8")
        ld_match = re.search(
            r'<script type="application/ld\+json">\s*(\{.*?\})\s*</script>',
            body,
            re.DOTALL,
        )
        self.assertIsNotNone(ld_match, "Missing application/ld+json metadata in rendered /")
        ld_data = json.loads(ld_match.group(1))
        self.assertEqual(ld_data.get("@type"), "WebApplication")
        self.assertEqual(ld_data.get("name"), "SnapClone")
        self.assertEqual(ld_data.get("url"), "https://snapclone.example.com/")
        self.assertEqual(ld_data.get("image"), "https://snapclone.example.com/static/img/og-cover.png?v=1")

    def test_bg_blobs_containment_accessibility_and_mobile_optimization(self):
        with open(os.path.join(REPO_ROOT, "static", "index.html"), "r", encoding="utf-8") as fh:
            index_html = fh.read()
        with open(os.path.join(REPO_ROOT, "static", "style.css"), "r", encoding="utf-8") as fh:
            css = fh.read()

        self.assertIn('<div class="bg-blobs" aria-hidden="true">', index_html)
        self.assertIn("contain: strict;", css)
        self.assertNotIn("right: -120px;", css)
        self.assertNotIn("left: -120px;", css)
        self.assertIn("width: 240px;", css)
        self.assertIn("filter: none;", css)

    def test_lcp_and_i18n_dom_mutation_guards_and_head_route(self):
        with open(os.path.join(REPO_ROOT, "static", "i18n.js"), "r", encoding="utf-8") as fh:
            i18n_js = fh.read()
        self.assertIn("el.textContent !== next", i18n_js)
        self.assertIn("el.innerHTML !== next", i18n_js)

        with open(os.path.join(REPO_ROOT, "static", "desktop-i18n.js"), "r", encoding="utf-8") as fh:
            desktop_i18n_js = fh.read()
        self.assertIn("el.textContent !== val", desktop_i18n_js)
        self.assertIn("el.innerHTML !== val", desktop_i18n_js)

        with open(os.path.join(REPO_ROOT, "static", "style.css"), "r", encoding="utf-8") as fh:
            css = fh.read()
        self.assertIn("content-visibility: auto;", css)
        # Ensure .hero is not gated behind the opacity:0 fadeUpIn animation (protects LCP).
        self.assertNotIn(".hero,\n.main-search-card", css)

        with open(os.path.join(REPO_ROOT, "static", "site.webmanifest"), "r", encoding="utf-8") as fh:
            manifest = json.load(fh)
        for icon in manifest.get("icons", []):
            self.assertIn("?v=", icon.get("src", ""), f"Icon missing cache-busting query: {icon}")

        root_routes = [r for r in main.app.routes if getattr(r, "path", None) == "/"]
        self.assertTrue(root_routes)
        self.assertIn("HEAD", getattr(root_routes[0], "methods", set()))


if __name__ == "__main__":
    unittest.main()
