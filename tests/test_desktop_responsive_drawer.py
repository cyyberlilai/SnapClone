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
        for key in ("openNavDrawer", "closeNavDrawer", "footerEngineAbnormal", "footerEngineError"):
            self.assertEqual(len(re.findall(rf"\b{key}\s*:", i18n_text)), 2)

    def test_narrow_footer_keeps_compact_engine_status_dot_and_diagnostics_link(self):
        with open(DESKTOP_HTML_PATH, "r", encoding="utf-8") as fh:
            html = fh.read()
        with open(DESKTOP_CSS_PATH, "r", encoding="utf-8") as fh:
            css = fh.read()
        with open(DESKTOP_JS_PATH, "r", encoding="utf-8") as fh:
            js = fh.read()

        self.assertIn('id="footerEngineStatusBtn"', html)
        self.assertIn("renderFooterEngineStatus", js)
        self.assertIn("$('footerEngineStatusBtn').addEventListener('click'", js)
        self.assertNotIn(".footer-right {\n        display: none;", css)
        self.assertIn(".footer-engine-btn.is-error", css)
        self.assertIn(".footer-engine-text {\n        display: none;", css)

    def test_desktop_toolbar_and_icon_buttons_meet_32px_target(self):
        with open(DESKTOP_CSS_PATH, "r", encoding="utf-8") as fh:
            css = fh.read()
        self.assertIn(".btn-ghost-sm {\n    display: inline-flex;\n    align-items: center;\n    gap: 5px;\n    min-height: 32px;", css)
        self.assertIn(".icon-btn-xs {\n    width: 32px;\n    height: 32px;", css)

    def test_desktop_empty_states_fill_remaining_height_and_show_guide_chips(self):
        with open(DESKTOP_HTML_PATH, "r", encoding="utf-8") as fh:
            html = fh.read()
        with open(DESKTOP_CSS_PATH, "r", encoding="utf-8") as fh:
            css = fh.read()
        with open(DESKTOP_I18N_PATH, "r", encoding="utf-8") as fh:
            i18n_text = fh.read()

        self.assertEqual(html.count('class="empty-guide-chips"'), 3)
        self.assertIn("#view-download.view-panel.is-active", css)
        self.assertIn("#view-download .table-card", css)
        self.assertIn(".empty-guide-chip", css)
        self.assertIn(":root.dark-mode .empty-guide-chip", css)
        for key in (
            "dlGuidePlatforms",
            "dlGuidePasteShortcut",
            "dlGuideDropTxt",
            "chGuidePlatforms",
            "chGuideFilter",
            "chGuideBatch",
            "subGuideSources",
            "subGuideExports",
            "subGuideAi",
        ):
            self.assertEqual(len(re.findall(rf"\b{key}\s*:", i18n_text)), 2, f"Missing zh/en key {key}")


if __name__ == "__main__":
    unittest.main()
