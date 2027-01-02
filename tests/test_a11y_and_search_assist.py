import json
import os
import re
import shutil
import subprocess
import unittest

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
INDEX_HTML_PATH = os.path.join(REPO_ROOT, "static", "index.html")
SCRIPT_JS_PATH = os.path.join(REPO_ROOT, "static", "script.js")
I18N_JS_PATH = os.path.join(REPO_ROOT, "static", "i18n.js")


class TestAccessibilityAndSearchAssist(unittest.TestCase):
    def test_error_containers_declare_alert_live_region(self):
        with open(INDEX_HTML_PATH, "r", encoding="utf-8") as fh:
            html = fh.read()

        for elem_id in ("error", "batchError", "mp3Error", "cookiesError", "accessModalError"):
            match = re.search(rf'<div[^>]*id="{elem_id}"[^>]*>', html)
            self.assertIsNotNone(match, f"Missing element #{elem_id}")
            tag = match.group(0)
            self.assertIn('role="alert"', tag, f"#{elem_id} missing role='alert'")
            self.assertIn('aria-live="polite"', tag, f"#{elem_id} missing aria-live='polite'")

    def test_mac_arch_buttons_declare_and_sync_aria_pressed(self):
        with open(INDEX_HTML_PATH, "r", encoding="utf-8") as fh:
            html = fh.read()
        with open(SCRIPT_JS_PATH, "r", encoding="utf-8") as fh:
            script_text = fh.read()

        arm_tag = re.search(r'<button[^>]*id="deskMacArmBtn"[^>]*>', html)
        intel_tag = re.search(r'<button[^>]*id="deskMacIntelBtn"[^>]*>', html)
        self.assertIsNotNone(arm_tag)
        self.assertIsNotNone(intel_tag)
        self.assertIn('aria-pressed="true"', arm_tag.group(0))
        self.assertIn('aria-pressed="false"', intel_tag.group(0))

        self.assertIn("deskMacArmBtn.setAttribute('aria-pressed', String(!isIntel));", script_text)
        self.assertIn("deskMacIntelBtn.setAttribute('aria-pressed', String(isIntel));", script_text)

    def test_search_assist_i18n_keys_exist_in_zh_and_en(self):
        with open(I18N_JS_PATH, "r", encoding="utf-8") as fh:
            i18n_text = fh.read()

        expected_keys = (
            "ariaSampleLinks",
            "quickSamplesLabel",
            "sampleYoutubeBtn",
            "sampleBilibiliBtn",
            "sampleTiktokBtn",
            "sampleFilledHint",
            "ariaRecentHistory",
            "recentHistoryToggle",
            "recentHistoryTitle",
            "recentHistoryClear",
            "recentHistoryFill",
            "recentHistoryEmpty",
        )
        for key in expected_keys:
            occurrences = len(re.findall(rf"\b{key}\s*:", i18n_text))
            self.assertEqual(occurrences, 2, f"Expected zh and en entries for {key}, found {occurrences}")

    @unittest.skipUnless(shutil.which("node"), "Node.js is required for JS behavior check")
    def test_recent_history_dedupes_and_caps_at_ten_in_node(self):
        with open(SCRIPT_JS_PATH, "r", encoding="utf-8") as fh:
            script_text = fh.read()

        # Extract helper functions from getRecentHistoryConfig through recordRecentParseHistory
        start = script_text.index("    function getRecentHistoryConfig()")
        end = script_text.index("    document.querySelectorAll('#searchAssistBar")
        helper_block = script_text[start:end]

        js_probe = f"""
const store = {{}};
const localStorage = {{
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => {{ store[k] = String(v); }},
    removeItem: (k) => {{ delete store[k]; }},
}};
const document = {{ getElementById: () => null }};
const window = {{ t: (k) => k }};
const urlInput = null;
function syncUrlClearBtn() {{}}
function syncPlaylistHintFromInput() {{}}
function hideMainErrorDisplays() {{}}

{helper_block}

for (let i = 1; i <= 12; i++) {{
    recordRecentParseHistory(`https://www.youtube.com/watch?v=vid${{i}}`, `Video ${{i}}`);
}}
// Re-recording vid3 should move it to index 0 without duplicating
recordRecentParseHistory('https://www.youtube.com/watch?v=vid3', 'Video 3 Updated');
const items = loadRecentParseHistory();
console.log(JSON.stringify({{
    count: items.length,
    firstUrl: items[0].url,
    firstTitle: items[0].title,
    firstPlatform: items[0].platform,
    lastUrl: items[items.length - 1].url,
}}));
"""
        proc = subprocess.run(["node", "-e", js_probe], capture_output=True, text=True, check=True)
        res = json.loads(proc.stdout.strip())
        self.assertEqual(res["count"], 10)
        self.assertEqual(res["firstUrl"], "https://www.youtube.com/watch?v=vid3")
        self.assertEqual(res["firstTitle"], "Video 3 Updated")
        self.assertEqual(res["firstPlatform"], "YouTube")
        # vid1 and vid2 were evicted; vid3 moved to top, so vid4 is now oldest kept
        self.assertEqual(res["lastUrl"], "https://www.youtube.com/watch?v=vid4")

    def test_quick_sample_focuses_cta_pulses_and_shows_status_notice(self):
        with open(INDEX_HTML_PATH, "r", encoding="utf-8") as fh:
            html = fh.read()
        with open(SCRIPT_JS_PATH, "r", encoding="utf-8") as fh:
            script_text = fh.read()

        notice_match = re.search(r'<div[^>]*id="sampleAssistNotice"[^>]*>', html)
        self.assertIsNotNone(notice_match, "Missing #sampleAssistNotice element")
        self.assertIn('role="status"', notice_match.group(0))
        self.assertIn('aria-live="polite"', notice_match.group(0))
        self.assertIn('data-i18n="sampleFilledHint"', html)

        self.assertIn("fillSearchInputFromAssist(sampleUrl, { focusTarget: 'cta' });", script_text)
        self.assertIn("extractBtn.classList.add('is-sample-pulse');", script_text)
        self.assertIn("extractBtn.focus({ preventScroll: true });", script_text)
        self.assertIn("sampleAssistNotice.classList.remove('hidden');", script_text)

    def test_web_touch_targets_meet_minimum_hit_area_rules(self):
        with open(os.path.join(REPO_ROOT, "static", "style.css"), "r", encoding="utf-8") as fh:
            css = fh.read()
        self.assertIn("#themeToggleBtn,\n#langToggleBtn {", css)
        self.assertIn("min-width: 36px;", css)
        self.assertIn("min-height: 36px;", css)
        self.assertIn(".assist-chip-btn,\n    .assist-history-btn {", css)
        self.assertIn("inset: -5px 0;", css)

    def test_all_tabs_declare_aria_controls_matching_tabpanels_and_arrow_nav(self):
        for rel in ("static/index.html", "static/desktop.html"):
            with open(os.path.join(REPO_ROOT, rel), "r", encoding="utf-8") as fh:
                html = fh.read()

            tabs = re.findall(r'<button\b[^>]*role="tab"[^>]*>', html)
            self.assertGreater(len(tabs), 0, f"No role='tab' found in {rel}")
            for tag in tabs:
                ctrl = re.search(r'aria-controls="([^"]+)"', tag)
                tab_id = re.search(r'id="([^"]+)"', tag)
                self.assertIsNotNone(ctrl, f"Tab missing aria-controls in {rel}: {tag}")
                self.assertIsNotNone(tab_id, f"Tab missing id in {rel}: {tag}")
                panel_id = ctrl.group(1)
                panel_match = re.search(rf'<[a-z0-9]+\b[^>]*id="{re.escape(panel_id)}"[^>]*>', html)
                self.assertIsNotNone(panel_match, f"Missing target panel #{panel_id} in {rel}")
                panel_tag = panel_match.group(0)
                self.assertIn('role="tabpanel"', panel_tag, f"#{panel_id} missing role='tabpanel' in {rel}")
                self.assertIn("aria-labelledby=", panel_tag, f"#{panel_id} missing aria-labelledby in {rel}")

        with open(SCRIPT_JS_PATH, "r", encoding="utf-8") as fh:
            web_js = fh.read()
        with open(os.path.join(REPO_ROOT, "static", "desktop.js"), "r", encoding="utf-8") as fh:
            desktop_js = fh.read()

        for js_text in (web_js, desktop_js):
            self.assertIn("bindTablistKeyboardNav", js_text)
            self.assertIn("ArrowRight", js_text)
            self.assertIn("ArrowLeft", js_text)
        self.assertIn("ArrowDown", desktop_js)
        self.assertIn("ArrowUp", desktop_js)

    def test_single_h1_strict_heading_hierarchy_and_skip_links(self):
        for rel in ("static/index.html", "static/desktop.html"):
            with open(os.path.join(REPO_ROOT, rel), "r", encoding="utf-8") as fh:
                html = fh.read()

            self.assertIn('<a class="skip-link" href="#mainContent"', html, f"Missing skip link in {rel}")
            self.assertIn('id="mainContent"', html, f"Missing #mainContent target in {rel}")
            body_idx = html.index("<body")
            skip_idx = html.index('<a class="skip-link"')
            self.assertLess(skip_idx - body_idx, 120, f"Skip link should be first child of body in {rel}")

            levels = [int(lv) for lv in re.findall(r"<h([1-6])\b", html)]
            self.assertEqual(levels.count(1), 1, f"Expected exactly 1 <h1> in {rel}, found {levels.count(1)}")
            prev = 0
            for lv in levels:
                self.assertLessEqual(lv - prev, 1, f"Heading level skipped from h{prev} to h{lv} in {rel}: {levels}")
                prev = lv

        with open(I18N_JS_PATH, "r", encoding="utf-8") as fh:
            web_i18n = fh.read()
        with open(os.path.join(REPO_ROOT, "static", "desktop-i18n.js"), "r", encoding="utf-8") as fh:
            desk_i18n = fh.read()
        self.assertEqual(len(re.findall(r"\bskipToMain\s*:", web_i18n)), 2)
        self.assertEqual(len(re.findall(r"\bskipToMain\s*:", desk_i18n)), 2)
        self.assertEqual(len(re.findall(r"\bdesktopMainHeading\s*:", desk_i18n)), 2)

    def test_no_placeholder_hash_links_and_thumbnail_has_explicit_dimensions(self):
        for rel in ("static/index.html", "static/desktop.html"):
            with open(os.path.join(REPO_ROOT, rel), "r", encoding="utf-8") as fh:
                html = fh.read()
            self.assertNotIn('href="#"', html, f"Found placeholder href='#' in {rel}")

        with open(INDEX_HTML_PATH, "r", encoding="utf-8") as fh:
            index_html = fh.read()
        thumb_match = re.search(r'<img\b[^>]*id="thumbnail"[^>]*>', index_html)
        self.assertIsNotNone(thumb_match)
        self.assertIn('width="640"', thumb_match.group(0))
        self.assertIn('height="360"', thumb_match.group(0))

        with open(os.path.join(REPO_ROOT, "static", "style.css"), "r", encoding="utf-8") as fh:
            style_css = fh.read()
        self.assertIn("aspect-ratio: 16 / 9;", style_css)

    def test_desktop_supports_reduced_motion_and_dynamic_theme_color(self):
        with open(os.path.join(REPO_ROOT, "static", "desktop.html"), "r", encoding="utf-8") as fh:
            desktop_html = fh.read()
        with open(os.path.join(REPO_ROOT, "static", "theme-init.js"), "r", encoding="utf-8") as fh:
            theme_init_js = fh.read()
        with open(os.path.join(REPO_ROOT, "static", "desktop.js"), "r", encoding="utf-8") as fh:
            desktop_js = fh.read()
        with open(os.path.join(REPO_ROOT, "static", "desktop.css"), "r", encoding="utf-8") as fh:
            desktop_css = fh.read()

        self.assertIn('<meta name="theme-color" content="#fcfcfb">', desktop_html)
        self.assertIn('/static/theme-init.js', desktop_html)
        self.assertIn("querySelector('meta[name=\"theme-color\"]')", theme_init_js)
        self.assertIn("querySelector('meta[name=\"theme-color\"]')", desktop_js)
        self.assertIn("resolved === 'dark' ? '#09090b' : '#fcfcfb'", theme_init_js)
        self.assertIn("isDark ? '#09090b' : '#fcfcfb'", desktop_js)

        rm_idx = desktop_css.rfind("@media (prefers-reduced-motion: reduce)")
        self.assertGreater(rm_idx, -1)
        rm_block = desktop_css[rm_idx:]
        for selector in (
            "scroll-behavior: auto;",
            ".view-panel",
            ".collection-banner",
            ".toolbox-pane",
            ".toast",
            ".btn-spinner",
            ".act-spinner",
            ".footer-engine-btn.is-error .engine-status-dot",
        ):
            self.assertIn(selector, rm_block)


if __name__ == "__main__":
    unittest.main()
