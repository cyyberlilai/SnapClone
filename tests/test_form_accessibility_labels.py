import os
import re
import unittest

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
INDEX_HTML_PATH = os.path.join(REPO_ROOT, "static", "index.html")
DESKTOP_HTML_PATH = os.path.join(REPO_ROOT, "static", "desktop.html")
I18N_JS_PATH = os.path.join(REPO_ROOT, "static", "i18n.js")
DESKTOP_I18N_PATH = os.path.join(REPO_ROOT, "static", "desktop-i18n.js")


def find_unlabeled_form_controls(html_text):
    labels_for = set(re.findall(r'<label[^>]*\bfor=["\']([^"\']+)["\']', html_text))
    unlabeled = []
    for match in re.finditer(r"<(input|textarea|select)\b([^>]*)>", html_text, re.IGNORECASE | re.DOTALL):
        tag = match.group(1).lower()
        attrs = match.group(2)
        if re.search(r'\btype=["\']hidden["\']', attrs, re.I):
            continue
        id_match = re.search(r'\bid=["\']([^"\']+)["\']', attrs)
        ctrl_id = id_match.group(1) if id_match else ""
        has_aria_label = bool(re.search(r"\baria-label=", attrs))
        has_aria_labelledby = bool(re.search(r"\baria-labelledby=", attrs))
        has_for_label = ctrl_id in labels_for
        before = html_text[: match.start()]
        inside_label = before.rfind("<label") > before.rfind("</label")
        if not (has_aria_label or has_aria_labelledby or has_for_label or inside_label):
            line = before.count("\n") + 1
            unlabeled.append((line, tag, ctrl_id))
    return unlabeled


class TestFormAccessibilityLabels(unittest.TestCase):
    def test_index_html_has_zero_unlabeled_form_controls(self):
        with open(INDEX_HTML_PATH, "r", encoding="utf-8") as fh:
            html = fh.read()
        self.assertEqual(find_unlabeled_form_controls(html), [])
        for key in ("ariaUrlInput", "ariaBatchUrlsInput", "ariaSubGroqKeyInput", "ariaAccessCodeInput"):
            self.assertIn(f'data-i18n-aria-label="{key}"', html)

    def test_desktop_html_has_zero_unlabeled_form_controls(self):
        with open(DESKTOP_HTML_PATH, "r", encoding="utf-8") as fh:
            html = fh.read()
        self.assertEqual(find_unlabeled_form_controls(html), [])
        for key in (
            "ariaDlUrlInput",
            "ariaChUrlInput",
            "ariaChSearchInput",
            "ariaSubUrlInput",
            "ariaSubTrackSelect",
            "ariaSubGroqKeyInput",
            "settingsDefaultFmtLabel",
            "settingsMaxConcurrentLabel",
            "settingsProxyLabel",
        ):
            self.assertIn(f'data-i18n-aria-label="{key}"', html)

    def test_all_i18n_aria_label_keys_exist_in_zh_and_en(self):
        with open(INDEX_HTML_PATH, "r", encoding="utf-8") as fh:
            index_html = fh.read()
        with open(I18N_JS_PATH, "r", encoding="utf-8") as fh:
            i18n_js = fh.read()
        for key in sorted(set(re.findall(r'data-i18n-aria-label="([^"]+)"', index_html))):
            occurrences = len(re.findall(rf"\b{re.escape(key)}\s*:", i18n_js))
            self.assertEqual(occurrences, 2, f"index i18n key {key} found {occurrences} times")

        with open(DESKTOP_HTML_PATH, "r", encoding="utf-8") as fh:
            desktop_html = fh.read()
        with open(DESKTOP_I18N_PATH, "r", encoding="utf-8") as fh:
            desktop_i18n = fh.read()
        for key in sorted(set(re.findall(r'data-i18n-aria-label="([^"]+)"', desktop_html))):
            occurrences = len(re.findall(rf"\b{re.escape(key)}\s*:", desktop_i18n))
            self.assertEqual(occurrences, 2, f"desktop i18n key {key} found {occurrences} times")


if __name__ == "__main__":
    unittest.main()
