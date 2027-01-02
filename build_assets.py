#!/usr/bin/env python3
"""Build compressed static CSS/JS bundles into static/dist/.

Uses esbuild / lightningcss when available on PATH, and falls back to a
deterministic pure-Python CSS and lexical JS minifier validated by `node --check`.
"""

import os
import re
import shutil
import subprocess
import sys

REPO_ROOT = os.path.dirname(os.path.abspath(__file__))
STATIC_DIR = os.path.join(REPO_ROOT, "static")
DIST_DIR = os.path.join(STATIC_DIR, "dist")

CSS_SHARED_TOKENS = "tokens.css"
CSS_TARGETS = (
    ("style.css", "style.min.css"),
    ("desktop.css", "desktop.min.css"),
)

JS_TARGETS = (
    ("theme-init.js", "theme-init.min.js"),
    ("desktop-titlebar-init.js", "desktop-titlebar-init.min.js"),
    ("i18n.js", "i18n.min.js"),
    ("script.js", "script.min.js"),
    ("desktop-i18n.js", "desktop-i18n.min.js"),
    ("desktop.js", "desktop.min.js"),
)

REGEX_PREV_KEYWORDS = frozenset({
    "return", "typeof", "void", "delete", "throw", "case",
    "in", "instanceof", "new", "else", "do", "yield", "await", "of",
})
REGEX_PREV_PUNCT = frozenset("([{:;,?=!&|^~+-*/%<>")


def minify_css_python(src: str) -> str:
    """Safely minify CSS by stripping comments and unnecessary whitespace."""
    out = []
    i = 0
    n = len(src)
    in_str = ""
    while i < n:
        ch = src[i]
        if in_str:
            out.append(ch)
            if ch == "\\" and i + 1 < n:
                i += 1
                out.append(src[i])
            elif ch == in_str:
                in_str = ""
            i += 1
            continue
        if ch in ("'", '"'):
            in_str = ch
            out.append(ch)
            i += 1
            continue
        if ch == "/" and i + 1 < n and src[i + 1] == "*":
            end = src.find("*/", i + 2)
            if end == -1:
                break
            i = end + 2
            continue
        if ch.isspace():
            if not out or out[-1] not in (" ", "\n"):
                out.append(" ")
            i += 1
            continue
        out.append(ch)
        i += 1

    text = "".join(out).strip()
    # Tighten whitespace around structural punctuation while keeping calc() operators spaced.
    text = re.sub(r"\s*([{}:;,])\s*", r"\1", text)
    text = re.sub(r";\}", "}", text)
    # Restore space after ':' inside media queries only if needed? No, CSS allows (max-width:768px)
    return text


def _is_ident_char(ch: str) -> bool:
    return ch.isalnum() or ch in ("_", "$")


def minify_js_python(src: str) -> str:
    """Lexical JS comment and whitespace minifier preserving strings, templates, regexes, and ASI."""
    out = []
    i = 0
    n = len(src)
    can_start_regex = True
    last_word = ""
    # Stack tracks template brace nesting: each item is brace depth inside ${...}
    template_expr_depths = []

    while i < n:
        ch = src[i]

        # Inside a template literal (`...`) when not inside a ${...} expression
        if template_expr_depths and template_expr_depths[-1] == 0:
            out.append(ch)
            if ch == "\\" and i + 1 < n:
                i += 1
                out.append(src[i])
            elif ch == "`":
                template_expr_depths.pop()
                can_start_regex = False
                last_word = ""
            elif ch == "$" and i + 1 < n and src[i + 1] == "{":
                i += 1
                out.append("{")
                template_expr_depths[-1] = 1
                can_start_regex = True
                last_word = ""
            i += 1
            continue

        # Single / Double quoted string
        if ch in ("'", '"'):
            quote = ch
            out.append(ch)
            i += 1
            while i < n:
                c = src[i]
                out.append(c)
                if c == "\\" and i + 1 < n:
                    i += 1
                    out.append(src[i])
                elif c == quote:
                    i += 1
                    break
                i += 1
            can_start_regex = False
            last_word = ""
            continue

        # Start of template literal
        if ch == "`":
            out.append(ch)
            template_expr_depths.append(0)
            i += 1
            continue

        # Line comment //
        if ch == "/" and i + 1 < n and src[i + 1] == "/":
            nl = src.find("\n", i + 2)
            if nl == -1:
                break
            i = nl  # keep the newline for ASI safety
            continue

        # Block comment /* ... */
        if ch == "/" and i + 1 < n and src[i + 1] == "*":
            end = src.find("*/", i + 2)
            if end == -1:
                break
            comment_body = src[i + 2 : end]
            if "\n" in comment_body:
                if out and out[-1] != "\n":
                    out.append("\n")
            elif out and _is_ident_char(out[-1]):
                out.append(" ")
            i = end + 2
            continue

        # Regex literal /pattern/flags
        if ch == "/" and can_start_regex:
            out.append(ch)
            i += 1
            in_char_class = False
            while i < n:
                c = src[i]
                out.append(c)
                if c == "\\" and i + 1 < n:
                    i += 1
                    out.append(src[i])
                elif c == "[":
                    in_char_class = True
                elif c == "]" and in_char_class:
                    in_char_class = False
                elif c == "/" and not in_char_class:
                    i += 1
                    while i < n and src[i].isalpha():
                        out.append(src[i])
                        i += 1
                    break
                elif c == "\n":
                    i += 1
                    break
                i += 1
            can_start_regex = False
            last_word = ""
            continue

        # Track template ${ ... } brace nesting
        if template_expr_depths and ch == "{":
            template_expr_depths[-1] += 1
        elif template_expr_depths and ch == "}":
            template_expr_depths[-1] -= 1
            if template_expr_depths[-1] == 0:
                out.append(ch)
                i += 1
                continue

        # Whitespace handling (preserve newlines for ASI, collapse spaces/tabs)
        if ch in (" ", "\t", "\r"):
            if out and out[-1] not in (" ", "\n"):
                out.append(" ")
            i += 1
            continue
        if ch == "\n":
            while out and out[-1] == " ":
                out.pop()
            if out and out[-1] != "\n":
                out.append("\n")
            i += 1
            continue

        # Identifier / number token
        if _is_ident_char(ch):
            start = i
            while i < n and _is_ident_char(src[i]):
                i += 1
            word = src[start:i]
            out.append(word)
            last_word = word
            can_start_regex = word in REGEX_PREV_KEYWORDS
            continue

        # Punctuation: remove redundant space before punctuation where safe
        if out and out[-1] == " " and ch in "([{}]);,:?":
            out.pop()
        out.append(ch)
        last_word = ""
        can_start_regex = ch in REGEX_PREV_PUNCT
        i += 1

    # Final pass: remove single spaces right after opening punctuation or delimiters
    joined = "".join(out)
    lines = [line.strip() for line in joined.split("\n") if line.strip()]
    return "\n".join(lines) + "\n"


def _find_esbuild() -> str | None:
    env_bin = os.environ.get("ESBUILD_BIN")
    if env_bin and os.path.isfile(env_bin):
        return env_bin
    on_path = shutil.which("esbuild")
    if on_path:
        return on_path
    exe = "esbuild.cmd" if os.name == "nt" else "esbuild"
    local_bin = os.path.join(REPO_ROOT, "node_modules", ".bin", exe)
    if os.path.isfile(local_bin):
        return local_bin
    return None


def _try_esbuild(src_path: str, dst_path: str) -> bool:
    esbuild = _find_esbuild()
    if not esbuild:
        return False
    proc = subprocess.run(
        [esbuild, src_path, "--minify", "--charset=utf8", f"--outfile={dst_path}"],
        capture_output=True,
        text=True,
    )
    return proc.returncode == 0


def _try_lightningcss(src_path: str, dst_path: str) -> bool:
    lcss = shutil.which("lightningcss")
    if not lcss:
        return False
    proc = subprocess.run(
        [lcss, "--minify", src_path, "-o", dst_path],
        capture_output=True,
        text=True,
    )
    return proc.returncode == 0


def build_all() -> dict:
    os.makedirs(DIST_DIR, exist_ok=True)
    node_bin = shutil.which("node")
    results = {}

    tokens_path = os.path.join(STATIC_DIR, CSS_SHARED_TOKENS)
    tokens_css = ""
    tokens_bytes = 0
    if os.path.isfile(tokens_path):
        with open(tokens_path, "r", encoding="utf-8") as fh:
            tokens_css = fh.read()
        tokens_bytes = os.path.getsize(tokens_path)

    for src_name, dst_name in CSS_TARGETS:
        src_path = os.path.join(STATIC_DIR, src_name)
        dst_path = os.path.join(DIST_DIR, dst_name)
        if not os.path.isfile(src_path):
            continue
        with open(src_path, "r", encoding="utf-8") as fh:
            combined_css = f"{tokens_css}\n{fh.read()}" if tokens_css else fh.read()

        used_tool = "python-css"
        tmp_combined_path = os.path.join(DIST_DIR, f".tmp_{src_name}")
        try:
            with open(tmp_combined_path, "w", encoding="utf-8") as fh:
                fh.write(combined_css)
            if _try_lightningcss(tmp_combined_path, dst_path):
                used_tool = "lightningcss"
            elif _try_esbuild(tmp_combined_path, dst_path):
                used_tool = "esbuild"
            else:
                minified = minify_css_python(combined_css)
                with open(dst_path, "w", encoding="utf-8") as fh:
                    fh.write(minified)
        finally:
            if os.path.exists(tmp_combined_path):
                os.remove(tmp_combined_path)
        results[dst_name] = {
            "tool": used_tool,
            "src_bytes": tokens_bytes + os.path.getsize(src_path),
            "dst_bytes": os.path.getsize(dst_path),
        }

    for src_name, dst_name in JS_TARGETS:
        src_path = os.path.join(STATIC_DIR, src_name)
        dst_path = os.path.join(DIST_DIR, dst_name)
        if not os.path.isfile(src_path):
            continue
        used_tool = "python-js"
        if _try_esbuild(src_path, dst_path):
            used_tool = "esbuild"
        else:
            with open(src_path, "r", encoding="utf-8") as fh:
                minified = minify_js_python(fh.read())
            with open(dst_path, "w", encoding="utf-8") as fh:
                fh.write(minified)
        if node_bin:
            subprocess.run([node_bin, "--check", dst_path], check=True)
        results[dst_name] = {
            "tool": used_tool,
            "src_bytes": os.path.getsize(src_path),
            "dst_bytes": os.path.getsize(dst_path),
        }

    return results


if __name__ == "__main__":
    summary = build_all()
    total_src = sum(v["src_bytes"] for v in summary.values())
    total_dst = sum(v["dst_bytes"] for v in summary.values())
    for name, info in summary.items():
        pct = 100.0 * (1.0 - info["dst_bytes"] / max(1, info["src_bytes"]))
        print(f"{name}: {info['src_bytes']} -> {info['dst_bytes']} bytes (-{pct:.1f}%) [{info['tool']}]")
    total_pct = 100.0 * (1.0 - total_dst / max(1, total_src))
    print(f"Total: {total_src} -> {total_dst} bytes (-{total_pct:.1f}%)")
