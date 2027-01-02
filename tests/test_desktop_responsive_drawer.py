import os
import re
import unittest

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DESKTOP_HTML_PATH = os.path.join(REPO_ROOT, "static", "desktop.html")
DESKTOP_CSS_PATH = os.path.join(REPO_ROOT, "static", "desktop.css")
DESKTOP_JS_PATH = os.path.join(REPO_ROOT, "static", "desktop.js")
DESKTOP_I18N_PATH = os.path.join(REPO_ROOT, "static", "desktop-i18n.js")


class TestDesktopMobileResponsiveDrawer(unittest.TestCase):
    def test_desktop_html_has_mobile_drawer_controls_and_backdrop(self):
        with open(DESKTOP_HTML_PATH, "r", encoding="utf-8") as fh:
            html = fh.read()
        self.assertIn('id="mobileDrawerBackdrop"', html)
        self.assertIn('id="mobileDrawerOpenBtn"', html)
        self.assertIn('aria-controls="sidebar"', html)
        self.assertIn('class="mobile-drawer-topbar"', html)

    def test_desktop_css_defines_768px_drawer_and_wrap_rules(self):
        with open(DESKTOP_CSS_PATH, "r", encoding="utf-8") as fh:
            css = fh.read()
        self.assertIn("@media (max-width: 768px)", css)
        idx = css.index("@media (max-width: 768px)")
        mobile_block = css[idx:]
        self.assertIn("transform: translateX(-100%);", mobile_block)
        self.assertIn(".sidebar.is-mobile-open", mobile_block)
        self.assertIn("flex-wrap: wrap;", mobile_block)
        self.assertIn(".main-shell", mobile_block)
        self.assertIn(".queue-toolbar", mobile_block)
        self.assertIn(".footer-path", mobile_block)

    def test_desktop_js_and_i18n_handle_mobile_drawer(self):
        with open(DESKTOP_JS_PATH, "r", encoding="utf-8") as fh:
            js = fh.read()
        with open(DESKTOP_I18N_PATH, "r", encoding="utf-8") as fh:
            i18n_text = fh.read()

        self.assertIn("setMobileDrawerOpen", js)
        self.assertIn("isMobileDrawerViewport", js)
        self.assertIn("is-mobile-open", js)
        for key in ("openNavDrawer", "closeNavDrawer"):
            self.assertEqual(len(re.findall(rf"\b{key}\s*:", i18n_text)), 2)


if __name__ == "__main__":
    unittest.main()
