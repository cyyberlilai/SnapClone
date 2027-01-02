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


if __name__ == "__main__":
    unittest.main()
