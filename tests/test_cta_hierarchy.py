import os
import re
import unittest

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
INDEX_HTML_PATH = os.path.join(REPO_ROOT, "static", "index.html")
STYLE_CSS_PATH = os.path.join(REPO_ROOT, "static", "style.css")
SCRIPT_JS_PATH = os.path.join(REPO_ROOT, "static", "script.js")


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


if __name__ == "__main__":
    unittest.main()
