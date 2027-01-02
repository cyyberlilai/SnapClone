import os
import re
import shutil
import subprocess
import unittest

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SCRIPT_JS_PATH = os.path.join(REPO_ROOT, "static", "script.js")
I18N_JS_PATH = os.path.join(REPO_ROOT, "static", "i18n.js")


class TestDynamicErrorI18nRefresh(unittest.TestCase):
    def test_script_uses_dataset_error_keys_and_refreshes_on_language_switch(self):
        with open(SCRIPT_JS_PATH, "r", encoding="utf-8") as fh:
            script_text = fh.read()

        self.assertIn("el.dataset.i18nErrorKey = i18nKey;", script_text)
        self.assertIn("el.dataset.i18nErrorParams = JSON.stringify(i18nParams);", script_text)
        self.assertIn("delete el.dataset.i18nErrorKey;", script_text)
        self.assertIn("delete el.dataset.i18nErrorParams;", script_text)
        self.assertIn("document.querySelectorAll('.error-msg:not(.hidden)')", script_text)

        apply_lang_match = re.search(
            r"function applyLanguage\(lang\)\s*\{([\s\S]*?)\n    \}",
            script_text,
        )
        self.assertIsNotNone(apply_lang_match)
        self.assertIn("refreshVisibleErrorMessages()", apply_lang_match.group(1))

        # No showError call should pass a pre-evaluated window.t(...) string directly.
        self.assertIsNone(
            re.search(r"showError\([^\n;]*window\.t\(", script_text),
            "showError callers should pass an i18n key spec instead of pre-evaluated window.t(...)",
        )

    def test_all_referenced_error_keys_exist_in_zh_and_en(self):
        with open(SCRIPT_JS_PATH, "r", encoding="utf-8") as fh:
            script_text = fh.read()
        with open(I18N_JS_PATH, "r", encoding="utf-8") as fh:
            i18n_text = fh.read()

        keys = set(re.findall(r"key:\s*'([A-Za-z0-9_]+)'", script_text))
        keys.update(re.findall(r"suffixKey:\s*'([A-Za-z0-9_]+)'", script_text))
        self.assertIn("errEmptyBatchUrls", keys)
        self.assertIn("mp3FileTooLargeErr", keys)

        for key in sorted(keys):
            occurrences = len(re.findall(rf"\b{re.escape(key)}\s*:", i18n_text))
            self.assertEqual(
                occurrences,
                2,
                f"Expected zh and en translations for error key {key}, found {occurrences}",
            )

    @unittest.skipUnless(shutil.which("node"), "Node.js is required for JS behavior check")
    def test_node_simulates_error_i18n_formatting_across_zh_and_en(self):
        with open(SCRIPT_JS_PATH, "r", encoding="utf-8") as fh:
            script_text = fh.read()
        with open(I18N_JS_PATH, "r", encoding="utf-8") as fh:
            i18n_text = fh.read()

        fn_match = re.search(
            r"(function formatI18nErrorText\(key, params = null\) \{[\s\S]*?\n    \})",
            script_text,
        )
        self.assertIsNotNone(fn_match)
        format_fn = fn_match.group(1)

        js_probe = f"""
const window = {{}};
const localStorage = {{ getItem: () => 'zh', setItem: () => {{}} }};
const document = {{
    querySelectorAll: () => [],
    documentElement: {{ lang: 'zh' }},
}};
{i18n_text}
{format_fn}

window.setLanguage('zh');
const zhEmpty = formatI18nErrorText('errEmptyBatchUrls', null);
const zhLarge = formatI18nErrorText('mp3FileTooLargeErr', {{ max: '200', size: '245.3' }});
const zhParse = formatI18nErrorText('errParseFail', {{ suffixKey: 'errInvalidUrl' }});

window.setLanguage('en');
const enEmpty = formatI18nErrorText('errEmptyBatchUrls', null);
const enLarge = formatI18nErrorText('mp3FileTooLargeErr', {{ max: '200', size: '245.3' }});
const enParse = formatI18nErrorText('errParseFail', {{ suffixKey: 'errInvalidUrl' }});

console.log(JSON.stringify({{ zhEmpty, enEmpty, zhLarge, enLarge, zhParse, enParse }}));
"""
        proc = subprocess.run(
            ["node", "-e", js_probe],
            capture_output=True,
            text=True,
            check=True,
        )
        import json

        data = json.loads(proc.stdout.strip())
        self.assertIn("请先粘贴至少一条有效链接", data["zhEmpty"])
        self.assertIn("Please paste at least one valid link", data["enEmpty"])
        self.assertIn("200 MB", data["zhLarge"])
        self.assertIn("245.3 MB", data["zhLarge"])
        self.assertIn("Cloud limit is 200 MB", data["enLarge"])
        self.assertIn("245.3 MB", data["enLarge"])
        self.assertTrue(data["zhParse"].startswith("解析失败: 请输入有效的 http/https 链接"))
        self.assertTrue(data["enParse"].startswith("Extraction failed: Please enter a valid http/https URL"))


if __name__ == "__main__":
    unittest.main()
