import json
import os
import re
import shutil
import subprocess
import unittest

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
INDEX_HTML_PATH = os.path.join(REPO_ROOT, "static", "index.html")
STYLE_CSS_PATH = os.path.join(REPO_ROOT, "static", "style.css")
SCRIPT_JS_PATH = os.path.join(REPO_ROOT, "static", "script.js")
I18N_JS_PATH = os.path.join(REPO_ROOT, "static", "i18n.js")


class TestPrimaryCtaHierarchyAndSpacing(unittest.TestCase):
    def test_batch_action_btn_starts_as_soft_secondary(self):
        with open(INDEX_HTML_PATH, "r", encoding="utf-8") as fh:
            html = fh.read()
        match = re.search(r'<button[^>]*id="batchActionBtn"[^>]*>', html)
        self.assertIsNotNone(match)
        tag = match.group(0)
        self.assertIn("is-empty-idle", tag)
        self.assertNotIn("btn-primary", tag)

    def test_style_defines_idle_batch_button_and_expanded_spacing(self):
        with open(STYLE_CSS_PATH, "r", encoding="utf-8") as fh:
            css = fh.read()
        self.assertIn(".batch-submit-btn.is-empty-idle", css)
        self.assertIn(":root.dark-mode .batch-submit-btn.is-empty-idle", css)
        self.assertIn("margin-bottom: 3.75rem;", css)
        self.assertIn(".main-search-card { margin-bottom: 2.75rem; }", css)

    def test_script_toggles_primary_vs_idle_by_parsed_urls(self):
        with open(SCRIPT_JS_PATH, "r", encoding="utf-8") as fh:
            script_text = fh.read()
        self.assertIn("const hasValidUrls = parsedUrls.length > 0;", script_text)
        self.assertIn("batchActionBtn.classList.toggle('btn-primary', hasValidUrls);", script_text)
        self.assertIn("batchActionBtn.classList.toggle('is-empty-idle', !hasValidUrls);", script_text)

    def test_batch_toolbar_shows_live_count_badge_and_clear_button(self):
        with open(INDEX_HTML_PATH, "r", encoding="utf-8") as fh:
            html = fh.read()
        with open(I18N_JS_PATH, "r", encoding="utf-8") as fh:
            i18n_text = fh.read()

        footer_match = re.search(
            r'<div class="batch-input-footer">([\s\S]*?)</div>\s*</div>',
            html,
        )
        self.assertIsNotNone(footer_match)
        footer_html = footer_match.group(1)
        self.assertIn('id="batchUrlCountBadge"', footer_html)
        self.assertIn('id="batchClearBtn"', footer_html)
        self.assertNotIn('id="batchClearBtn" class="batch-clear-btn hidden"', footer_html)
        self.assertEqual(len(re.findall(r"\bbatchUrlCountTpl\s*:", i18n_text)), 2)
        self.assertEqual(len(re.findall(r"\bbatchUrlCountDedupTpl\s*:", i18n_text)), 2)

    @unittest.skipUnless(shutil.which("node"), "Node.js is required for JS behavior check")
    def test_batch_url_parser_filters_blanks_invalid_and_duplicates(self):
        with open(SCRIPT_JS_PATH, "r", encoding="utf-8") as fh:
            script_text = fh.read()

        start_host = script_text.index("    function isPlausibleHttpHostname(hostname)")
        end_norm = script_text.index("    function buildExtractErrorSpec(")
        url_helpers = script_text[start_host:end_norm]

        start_batch = script_text.index("    function analyzeBatchUrlsText(rawText)")
        end_batch = script_text.index("    syncBatchCardUi = function ()")
        batch_helpers = script_text[start_batch:end_batch]

        js_probe = f"""
{url_helpers}
{batch_helpers}
const sample = [
    'https://www.youtube.com/watch?v=v4eE-o2QmPI',
    '',
    '   # comment line',
    'https://www.bilibili.com/video/BV1mDkhzoEnA',
    'https://www.youtube.com/watch?v=v4eE-o2QmPI',
    'not-a-valid-link',
    'https://www.tiktok.com/@lunaromantic6/video/7607008059268828430',
    'https://www.bilibili.com/video/BV1mDkhzoEnA',
].join('\\n');
console.log(JSON.stringify(analyzeBatchUrlsText(sample)));
"""
        proc = subprocess.run(["node", "-e", js_probe], capture_output=True, text=True, check=True)
        res = json.loads(proc.stdout.strip())
        self.assertEqual(len(res["urls"]), 3)
        self.assertEqual(res["duplicateCount"], 2)

    def test_batch_card_defaults_collapsed_and_auto_expands_on_triggers(self):
        with open(INDEX_HTML_PATH, "r", encoding="utf-8") as fh:
            html = fh.read()
        with open(SCRIPT_JS_PATH, "r", encoding="utf-8") as fh:
            script_text = fh.read()
        with open(I18N_JS_PATH, "r", encoding="utf-8") as fh:
            i18n_text = fh.read()

        toggle_match = re.search(r'<button[^>]*id="batchToggleBtn"[^>]*>', html)
        self.assertIsNotNone(toggle_match)
        self.assertIn('aria-expanded="false"', toggle_match.group(0))
        self.assertIn('aria-controls="batchBody"', toggle_match.group(0))
        self.assertIn('<div id="batchBody" class="cookies-body batch-body hidden">', html)

        self.assertIn("setBatchExpanded(false);", script_text)
        self.assertIn("if (action === 'batch-download') {\n                    setBatchExpanded(true);", script_text)
        self.assertIn("if (!batchExpanded) setBatchExpanded(true);", script_text)
        for key in ("batchSummary", "batchExpand", "batchCollapse"):
            self.assertEqual(len(re.findall(rf"\b{key}\s*:", i18n_text)), 2)


if __name__ == "__main__":
    unittest.main()
