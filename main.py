from fastapi import FastAPI, HTTPException, BackgroundTasks, UploadFile, File, Form, Request, Query
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, Response, StreamingResponse
from pydantic import BaseModel, Field
import concurrent.futures
import functools
import yt_dlp
import hashlib
import hmac
import html
import ipaddress
import os
import platform
import subprocess
import sys
import io
import glob
import itertools
import uuid
import json
import asyncio
import base64
import secrets
from urllib.parse import parse_qs, parse_qsl, quote, urlencode, urlparse, urlunparse
import requests
import zipfile
import shutil
import tempfile
import time
import mimetypes
from typing import Any, Dict, Optional
import re
import threading
from collections import OrderedDict
from contextlib import contextmanager

from app_version import APP_VERSION, GITHUB_REPO
from updater import DesktopUpdater

app = FastAPI(title="SnapClone Professional API")
app.add_middleware(GZipMiddleware, minimum_size=1000, compresslevel=6)


ACCESS_COOKIE_NAME = "snapclone_access"
PUBLIC_ACTION_MODE_PATHS = {
    "/",
    "/desktop",
    "/health",
    "/favicon.ico",
    "/apple-touch-icon.png",
    "/apple-touch-icon-precomposed.png",
    "/site.webmanifest",
    "/api/auth/state",
    "/api/auth/verify",
    "/api/auth/logout",
    "/api/cookies/status",
    "/api/extension/download",
}


def get_access_password() -> str:
    return os.environ.get("ACCESS_PASSWORD", "").strip()


def get_access_mode() -> str:
    return "full" if os.environ.get("ACCESS_MODE", "").strip().lower() == "full" else "actions"


def is_public_readonly_cookies() -> bool:
    return os.environ.get("PUBLIC_READONLY_COOKIES", "").strip().lower() in ("1", "true", "yes", "on")


DEFAULT_CLOUD_MAX_UPLOAD_MB = 200
DEFAULT_CLOUD_MP3_CONCURRENCY = 2
_mp3_concurrency_lock = threading.Lock()
_mp3_active_jobs = 0


def is_cloud_deployment() -> bool:
    """Detect managed cloud deployment (e.g. Railway) vs unrestricted local runs."""
    cloud_vars = (
        "RAILWAY_ENVIRONMENT",
        "RAILWAY_ENVIRONMENT_NAME",
        "RAILWAY_PROJECT_ID",
        "RAILWAY_SERVICE_ID",
        "RAILWAY_PUBLIC_DOMAIN",
    )
    if any(os.environ.get(var, "").strip() for var in cloud_vars):
        return True
    if os.environ.get("SNAPCLONE_CLOUD_LIMITS", "").strip().lower() in ("1", "true", "yes", "on"):
        return True
    return is_public_readonly_cookies()


def _parse_optional_positive_int_env(name: str, cloud_default: int) -> Optional[int]:
    raw = os.environ.get(name, "").strip()
    if raw:
        try:
            val = int(raw)
        except ValueError:
            val = cloud_default if is_cloud_deployment() else 0
        return val if val > 0 else None
    return cloud_default if is_cloud_deployment() else None


def get_max_upload_mb() -> Optional[int]:
    return _parse_optional_positive_int_env("MAX_UPLOAD_MB", DEFAULT_CLOUD_MAX_UPLOAD_MB)


def get_max_mp3_concurrency() -> Optional[int]:
    return _parse_optional_positive_int_env("MAX_MP3_CONCURRENCY", DEFAULT_CLOUD_MP3_CONCURRENCY)


DOWNLOAD_TOKEN_PATHS = ("/api/download", "/api/download-audio", "/api/proxy-image")


def _hmac_token(password: str, purpose: bytes) -> str:
    key = hashlib.sha256(password.encode("utf-8")).digest()
    return hmac.new(key, purpose, hashlib.sha256).hexdigest()


def _sign_access_token(password: str) -> str:
    return _hmac_token(password, b"snapclone-access-v1")


def _sign_download_token(password: str) -> str:
    return _hmac_token(password, b"snapclone-download-v1")


def _request_is_authorized(request: Request, expected_password: str) -> bool:
    if not expected_password:
        return True

    session_cookie = (request.cookies.get(ACCESS_COOKIE_NAME) or "").strip()
    if session_cookie and secrets.compare_digest(session_cookie, _sign_access_token(expected_password)):
        return True

    if request.method == "GET" and request.url.path in DOWNLOAD_TOKEN_PATHS:
        query_token = (request.query_params.get("access_token") or "").strip()
        if query_token and secrets.compare_digest(query_token, _sign_download_token(expected_password)):
            return True

    header_code = (request.headers.get("X-Access-Code") or "").strip()
    if header_code and secrets.compare_digest(header_code, expected_password):
        return True

    auth_header = request.headers.get("Authorization", "")
    scheme, _, token = auth_header.partition(" ")
    if scheme.lower() == "basic" and token:
        try:
            decoded = base64.b64decode(token.strip(), validate=True).decode("utf-8")
            _, _, password = decoded.partition(":")
            if secrets.compare_digest(password, expected_password):
                return True
        except Exception:
            pass
    return False


def _mp3_upload_preflight_response(request: Request) -> Optional[JSONResponse]:
    """Reject oversized cloud MP3 uploads before FastAPI parses multipart bodies."""
    if request.method != "POST" or request.url.path not in ("/api/convert-mp3", "/api/convert/mp3"):
        return None
    max_upload_mb = get_max_upload_mb()
    if max_upload_mb is None:
        return None
    raw_len = (request.headers.get("content-length") or "").strip()
    if not raw_len:
        return None
    try:
        content_length = int(raw_len)
    except ValueError:
        return None
    max_bytes = max_upload_mb * 1024 * 1024
    if content_length > max_bytes + 64 * 1024:
        return JSONResponse(
            status_code=413,
            content={"detail": f"云端版单文件上限为 {max_upload_mb} MB，当前文件过大，请使用桌面端本地转换"},
        )
    return None


@app.middleware("http")
async def access_password_middleware(request: Request, call_next):
    """Protect routes when ACCESS_PASSWORD is set; defaults to public preview + action lock."""
    expected_password = get_access_password()
    path = request.url.path
    if not expected_password or path == "/health" or path.startswith("/api/auth/"):
        blocked = _mp3_upload_preflight_response(request)
        return blocked if blocked is not None else await call_next(request)

    mode = get_access_mode()
    if mode == "actions" and (path in PUBLIC_ACTION_MODE_PATHS or path.startswith("/static/")):
        blocked = _mp3_upload_preflight_response(request)
        return blocked if blocked is not None else await call_next(request)

    if _request_is_authorized(request, expected_password):
        blocked = _mp3_upload_preflight_response(request)
        return blocked if blocked is not None else await call_next(request)

    if mode == "full":
        return Response(
            content="Unauthorized",
            status_code=401,
            headers={"WWW-Authenticate": 'Basic realm="SnapClone"'},
        )

    return JSONResponse(
        content={"success": False, "auth_required": True, "detail": "请输入访问授权码后继续使用"},
        status_code=401,
    )


CONTENT_SECURITY_POLICY = (
    "default-src 'self'; "
    "script-src 'self'; "
    "style-src 'self' 'unsafe-inline'; "
    "img-src 'self' data: blob: https: http:; "
    "media-src 'self' blob: https: http:; "
    "font-src 'self' data:; "
    "connect-src 'self'; "
    "object-src 'none'; "
    "base-uri 'self'; "
    "form-action 'self'; "
    "frame-ancestors 'self'"
)
SECURITY_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "X-Frame-Options": "SAMEORIGIN",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    "Content-Security-Policy": CONTENT_SECURITY_POLICY,
}


@app.middleware("http")
async def security_headers_middleware(request: Request, call_next):
    """Attach unified HTTP security headers to all responses."""
    response = await call_next(request)
    for header_name, header_val in SECURITY_HEADERS.items():
        response.headers.setdefault(header_name, header_val)
    return response


def get_resource_dir() -> str:
    """Return read-only asset base directory (supports PyInstaller frozen bundles)."""
    if getattr(sys, "frozen", False) and hasattr(sys, "_MEIPASS"):
        return sys._MEIPASS
    return os.path.dirname(os.path.abspath(__file__))


def get_data_dir() -> str:
    """Return writable data directory for downloads and cookies.txt."""
    override = os.environ.get("SNAPCLONE_DATA_DIR")
    if override:
        return override
    if getattr(sys, "frozen", False):
        if sys.platform == "darwin":
            return os.path.expanduser("~/Library/Application Support/SnapClone")
        if os.name == "nt":
            base = os.environ.get("APPDATA") or os.path.expanduser("~")
            return os.path.join(base, "SnapClone")
        return os.path.expanduser("~/.local/share/SnapClone")
    return os.path.dirname(os.path.abspath(__file__))


RESOURCE_DIR = get_resource_dir()
DATA_DIR = get_data_dir()
STATIC_DIR = os.path.join(RESOURCE_DIR, "static")
DOWNLOADS_DIR = os.path.join(DATA_DIR, "downloads")
os.makedirs(DOWNLOADS_DIR, exist_ok=True)


def find_ffmpeg_binary() -> Optional[str]:
    """Locate bundled ffmpeg first, then fall back to system PATH / Homebrew."""
    exe_name = "ffmpeg.exe" if os.name == "nt" else "ffmpeg"
    candidates = [
        os.path.join(RESOURCE_DIR, "bin", exe_name),
        os.path.join(os.path.dirname(sys.executable), "bin", exe_name),
        shutil.which("ffmpeg"),
        "/opt/homebrew/bin/ffmpeg",
        "/usr/local/bin/ffmpeg",
    ]
    for path in candidates:
        if path and os.path.isfile(path):
            return path
    return None


FFMPEG_BIN = find_ffmpeg_binary()
if FFMPEG_BIN:
    ffmpeg_dir = os.path.dirname(FFMPEG_BIN)
    if ffmpeg_dir not in os.environ.get("PATH", ""):
        os.environ["PATH"] = ffmpeg_dir + os.pathsep + os.environ.get("PATH", "")


# Mount static files for the frontend with cache headers
class CachedStaticFiles(StaticFiles):
    async def get_response(self, path: str, scope):
        response = await super().get_response(path, scope)
        if response.status_code == 200 and "cache-control" not in response.headers:
            query_bytes = scope.get("query_string") or b""
            if b"v=" in query_bytes:
                response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
            else:
                response.headers["Cache-Control"] = "public, max-age=3600"
        return response


app.mount("/static", CachedStaticFiles(directory=STATIC_DIR), name="static")

# Progress storage for SSE
# format: { batch_id: { status: "running", percent: 0, speed: "", eta: "", current_item: 0, total: 0, msg: "" } }
progress_data: Dict[str, dict] = {}
batch_cancel_events: Dict[str, threading.Event] = {}


class BatchCancelledError(Exception):
    """Raised inside yt-dlp hooks to abort an active batch task cleanly."""


def _clean_batch_error(exc: object) -> str:
    msg = re.compile(r"\x1B(?:[@-Z\\-_]|\[[0-?]*[ -/]*[@-~])").sub("", str(exc or ""))
    msg = re.sub(r"^\s*ERROR:\s*", "", msg).strip()
    if len(msg) > 220:
        msg = msg[:217].rstrip() + "..."
    return msg or "Download failed"
# Get absolute best quality and merge into mp4 container
BEST_VIDEO_FORMAT = "bestvideo+bestaudio/best"
TEMP_DOWNLOAD_SUFFIXES = (".part", ".temp", ".tmp", ".ytdl")
COOKIE_FILE = os.path.join(DATA_DIR, "cookies.txt")


def restore_default_cookies_from_env() -> bool:
    """Restore cookies.txt on startup from DEFAULT_COOKIES_B64 or DEFAULT_COOKIES when absent."""
    if os.path.isfile(COOKIE_FILE) and os.path.getsize(COOKIE_FILE) > 0:
        return False

    b64_val = os.environ.get("DEFAULT_COOKIES_B64", "").strip()
    raw_val = os.environ.get("DEFAULT_COOKIES", "").strip()
    cookie_text = ""

    if b64_val:
        try:
            compact = "".join(b64_val.split())
            cookie_text = base64.b64decode(compact, validate=True).decode("utf-8")
        except Exception as exc:
            print(f"Failed to decode DEFAULT_COOKIES_B64: {exc}")
            return False
    elif raw_val:
        cookie_text = raw_val.replace("\\n", "\n")

    if not cookie_text.strip():
        return False

    try:
        os.makedirs(os.path.dirname(COOKIE_FILE), exist_ok=True)
        with open(COOKIE_FILE, "w", encoding="utf-8") as fh:
            fh.write(cookie_text.rstrip() + "\n")
        os.chmod(COOKIE_FILE, 0o600)
        return True
    except Exception as exc:
        print(f"Failed to write restored cookies.txt: {exc}")
        return False


restore_default_cookies_from_env()


def get_ytdlp_cookie_opts() -> dict:
    """Pass the locally stored cookies.txt to yt-dlp when available."""
    if os.path.isfile(COOKIE_FILE) and os.path.getsize(COOKIE_FILE) > 0:
        return {"cookiefile": COOKIE_FILE}
    return {}


def get_requests_cookies():
    """Load cookies.txt into a requests cookie jar for the image proxy."""
    jar = requests.cookies.RequestsCookieJar()
    if not os.path.isfile(COOKIE_FILE):
        return jar
    try:
        with open(COOKIE_FILE, 'r', encoding='utf-8', errors='ignore') as fh:
            for raw in fh:
                line = raw.rstrip('\r\n')
                if not line:
                    continue
                http_only = line.startswith('#HttpOnly_')
                if http_only:
                    line = line[len('#HttpOnly_'):]
                elif line.startswith('#'):
                    continue
                parts = line.split('\t')
                if len(parts) < 7:
                    continue
                domain, _, path, secure, expiry, name, value = parts[:7]
                try:
                    expires = int(expiry) if expiry.strip() else None
                except ValueError:
                    expires = None
                if name.strip():
                    jar.set(
                        name.strip(), value.strip(), domain=domain.strip(),
                        path=path.strip() or '/', secure=secure.strip().upper() == 'TRUE',
                        expires=expires, rest={'HttpOnly': http_only},
                    )
    except Exception as exc:
        print("Failed to load cookies.txt:", exc)
    return jar


COMMON_SUBDOMAIN_PREFIXES = ("www.", "m.", "mobile.", "old.", "new.")
COOKIE_COLLAPSE_ROOT_DOMAINS = (
    "bilibili.com",
    "b23.tv",
    "youtube.com",
    "youtu.be",
    "instagram.com",
    "facebook.com",
    "fb.watch",
    "tiktok.com",
    "x.com",
    "twitter.com",
    "reddit.com",
    "pinterest.com",
    "dailymotion.com",
    "threads.com",
    "threads.net",
)


def normalize_cookie_domain(raw_domain: str) -> str:
    """Normalize leading dots, common host prefixes, and known platform subdomains for display."""
    domain = raw_domain.strip().lstrip('.').lower()
    for prefix in COMMON_SUBDOMAIN_PREFIXES:
        if domain.startswith(prefix):
            domain = domain[len(prefix):]
            break
    for root in COOKIE_COLLAPSE_ROOT_DOMAINS:
        if domain == root or domain.endswith("." + root):
            return root
    return domain


def _parse_netscape_cookie_rows(text: str) -> list[tuple[str, str]]:
    """Extract valid Netscape cookie rows and their normalized root domains."""
    rows: list[tuple[str, str]] = []
    for raw in text.splitlines():
        stripped = raw.strip()
        if not stripped:
            continue
        check = stripped[len("#HttpOnly_"):] if stripped.startswith("#HttpOnly_") else stripped
        if not stripped.startswith("#HttpOnly_") and check.startswith("#"):
            continue
        parts = check.split("\t")
        if len(parts) >= 7 and parts[0].strip():
            rows.append((stripped, normalize_cookie_domain(parts[0])))
    return rows


def merge_netscape_cookies(existing_text: str, incoming_text: str, site: Optional[str] = None) -> bytes:
    """Merge incoming site cookies into existing Netscape cookies without wiping unrelated domains."""
    incoming_rows = _parse_netscape_cookie_rows(incoming_text)
    replace_domains = {norm for _, norm in incoming_rows if norm}
    if site:
        norm_site = normalize_cookie_domain(site)
        if norm_site:
            replace_domains.add(norm_site)

    kept_lines: list[str] = []
    for raw_line, norm_domain in _parse_netscape_cookie_rows(existing_text):
        if norm_domain not in replace_domains:
            kept_lines.append(raw_line)

    merged_lines = ["# Netscape HTTP Cookie File", *kept_lines, *(line for line, _ in incoming_rows)]
    return ("\n".join(merged_lines) + "\n").encode("utf-8")


def cookie_file_domains() -> list:
    domains = set()
    if not os.path.isfile(COOKIE_FILE):
        return []
    now = time.time()
    try:
        with open(COOKIE_FILE, 'r', encoding='utf-8', errors='ignore') as fh:
            for raw in fh:
                line = raw.strip()
                if line.startswith('#HttpOnly_'):
                    line = line[len('#HttpOnly_'):]
                elif line.startswith('#') or not line:
                    continue
                parts = line.split('\t')
                if len(parts) >= 7 and parts[0]:
                    try:
                        exp = int(parts[4])
                    except ValueError:
                        exp = 0
                    if exp != 0 and exp <= now:
                        continue
                    domain = normalize_cookie_domain(parts[0])
                    if domain:
                        domains.add(domain)
    except Exception:
        pass
    return sorted(domains)


def has_bilibili_login_cookies() -> bool:
    """Return True if COOKIE_FILE contains an active Bilibili login cookie (SESSDATA / DedeUserID)."""
    if not os.path.isfile(COOKIE_FILE):
        return False
    now = time.time()
    try:
        with open(COOKIE_FILE, "r", encoding="utf-8", errors="ignore") as fh:
            for raw in fh:
                line = raw.strip()
                if line.startswith("#HttpOnly_"):
                    line = line[len("#HttpOnly_"):]
                elif line.startswith("#") or not line:
                    continue
                parts = line.split("\t")
                if len(parts) < 7:
                    continue
                domain, _, _, _, exp_raw, name, val = parts[:7]
                if "bilibili.com" not in domain.lower():
                    continue
                if name in ("SESSDATA", "DedeUserID") and val:
                    try:
                        exp = int(exp_raw)
                    except ValueError:
                        exp = 0
                    if exp == 0 or exp > now:
                        return True
    except Exception:
        pass
    return False


def is_bilibili_url(url: str) -> bool:
    return "bilibili.com" in url or "b23.tv" in url


def should_fallback_to_ffmpeg(url: str, exc: Exception) -> bool:
    if not is_bilibili_url(url):
        return False
    text = str(exc)
    return ("567" in text and "Unknown Status" in text) or "403" in text


def cleanup_download_candidates(dl_dir: str, file_id: str):
    prefix = f"{file_id}."
    try:
        for entry in os.scandir(dl_dir):
            if entry.is_file() and entry.name.startswith(prefix):
                remove_file(entry.path)
    except FileNotFoundError:
        pass


@functools.lru_cache(maxsize=1)
def detect_js_runtimes() -> dict:
    """Locate available JS runtimes (deno, bun, node) for yt-dlp YouTube n-challenges."""
    runtimes = {}
    deno = shutil.which("deno") or next(
        (p for p in (os.path.expanduser("~/.deno/bin/deno"), "/opt/homebrew/bin/deno", "/usr/local/bin/deno") if os.path.isfile(p)),
        None,
    )
    if deno:
        runtimes["deno"] = {"path": deno}

    bun = shutil.which("bun") or next(
        (p for p in (os.path.expanduser("~/.bun/bin/bun"), "/opt/homebrew/bin/bun", "/usr/local/bin/bun") if os.path.isfile(p)),
        None,
    )
    if bun:
        runtimes["bun"] = {"path": bun}

    nvm_nodes = sorted(glob.glob(os.path.expanduser("~/.nvm/versions/node/*/bin/node")), reverse=True)
    node = shutil.which("node") or next(
        (p for p in (*nvm_nodes, "/opt/homebrew/bin/node", "/usr/local/bin/node", "/usr/bin/node") if os.path.isfile(p)),
        None,
    )
    if node:
        runtimes["node"] = {"path": node}

    return runtimes


def _sanitize_http_referer(referer: Optional[str]) -> Optional[str]:
    """Validate and clean an optional HTTP(S) Referer header value."""
    if not referer or not isinstance(referer, str):
        return None
    cleaned = referer.replace("\r", "").replace("\n", "").strip()
    if not cleaned:
        return None
    try:
        parsed = urlparse(cleaned)
    except ValueError:
        return None
    if parsed.scheme.lower() not in ("http", "https") or not parsed.netloc:
        return None
    return cleaned


def build_video_ydl_opts(
    *,
    download: bool,
    outtmpl: Optional[str] = None,
    progress_hooks: Optional[list] = None,
    postprocessor_hooks: Optional[list] = None,
    restrict_filenames: bool = False,
    force_ffmpeg: bool = False,
    chunk_http: bool = False,
    referer: Optional[str] = None,
) -> dict:
    opts = {
        "quiet": True,
        "no_warnings": True,
        "noplaylist": True,
        "format": BEST_VIDEO_FORMAT,
        # Prefer the highest-bitrate stream when several formats share the same
        # resolution/fps. Reddit exposes both HLS (~1738k) and DASH (~2400k)
        # variants at 720p; yt-dlp's default sort would pick the lower one.
        "format_sort": ["br", "fps", "res"],
        "merge_output_format": "mp4",
        "socket_timeout": 20,
        "retries": 3,
        "fragment_retries": 3,
    }
    opts.update(get_ytdlp_cookie_opts())

    if FFMPEG_BIN:
        opts["ffmpeg_location"] = FFMPEG_BIN

    proxy_url = _get_effective_proxy_url()
    if proxy_url:
        opts["proxy"] = proxy_url

    # YouTube requires a JS runtime (deno/bun/node) + EJS solver for signature/n challenges.
    js_runtimes = detect_js_runtimes()
    if js_runtimes:
        opts["js_runtimes"] = js_runtimes
        opts["remote_components"] = ["ejs:github"]

    headers: dict[str, str] = {}
    safe_referer = _sanitize_http_referer(referer)
    if safe_referer:
        headers["Referer"] = safe_referer
        ref_parsed = urlparse(safe_referer)
        headers["Origin"] = f"{ref_parsed.scheme}://{ref_parsed.netloc}"

    if force_ffmpeg:
        # Bilibili CDNs may reject FFmpeg requests without a Range header (403/567).
        opts["external_downloader"] = {"http": "ffmpeg"}
        headers["Range"] = "bytes=0-"
    elif chunk_http:
        # Chunked native HTTP download sends proper Range requests with Referer/cookies
        # and avoids FFmpeg HTTP seeking errors (e.g. exit code 8 / 403) on Bilibili CDNs.
        opts["http_chunk_size"] = 4 * 1024 * 1024

    if headers:
        opts["http_headers"] = headers

    if download:
        if not outtmpl:
            raise ValueError("outtmpl is required when download=True")
        opts["outtmpl"] = outtmpl
        # HLS downloads (e.g. Pinterest) delete one temp fragment per chunk.
        # Keep those fragments under the OS temp dir so sandbox delete guards
        # do not treat them as a bulk delete in the project directory.
        opts["paths"] = {"temp": os.path.join(tempfile.gettempdir(), "snapclone-ytdlp-temp")}
        os.makedirs(opts["paths"]["temp"], exist_ok=True)
        if progress_hooks:
            opts["progress_hooks"] = progress_hooks
            opts["nocolor"] = True
        if postprocessor_hooks:
            opts["postprocessor_hooks"] = postprocessor_hooks
        if restrict_filenames:
            opts["restrictfilenames"] = True
    else:
        opts["extract_flat"] = False
        opts["skip_download"] = True

    return opts


def is_temp_download_file(filename: str) -> bool:
    return filename.startswith(".") or filename.endswith(TEMP_DOWNLOAD_SUFFIXES)


def find_downloaded_media_file(dl_dir: str, file_id: str, info: dict) -> Optional[str]:
    for key in ("filepath", "_filename"):
        path = info.get(key)
        if path and os.path.exists(path) and not is_temp_download_file(os.path.basename(path)):
            return path

    for requested in info.get("requested_downloads") or []:
        for key in ("filepath", "_filename"):
            path = requested.get(key)
            if path and os.path.exists(path) and not is_temp_download_file(os.path.basename(path)):
                return path

    preferred_exts = []
    if info.get("ext"):
        preferred_exts.append(info["ext"].lstrip("."))
    for requested in info.get("requested_downloads") or []:
        ext = requested.get("ext")
        if ext:
            preferred_exts.append(ext.lstrip("."))

    seen_exts = set()
    for ext in preferred_exts:
        if ext in seen_exts:
            continue
        seen_exts.add(ext)
        candidate = os.path.join(dl_dir, f"{file_id}.{ext}")
        if os.path.exists(candidate):
            return candidate

    prefix = f"{file_id}."
    candidates = []
    for entry in os.scandir(dl_dir):
        if not entry.is_file():
            continue
        if not entry.name.startswith(prefix) or is_temp_download_file(entry.name):
            continue
        candidates.append(entry.path)

    if not candidates:
        return None

    candidates.sort(key=os.path.getmtime, reverse=True)
    return candidates[0]


def build_download_name(title: str, ext: str) -> str:
    safe_title = "".join(ch for ch in title if ch.isalnum() or ch in " -_").strip() or "download"
    return f"{safe_title}{ext.lower()}"


def resolve_download_filename(requested_name: Optional[str], fallback_title: str, final_ext: str) -> str:
    """Resolve user-supplied download name safely while keeping the actual output extension."""
    raw = requested_name.strip() if isinstance(requested_name, str) else ""
    if raw:
        base = os.path.basename(raw.replace("\\", "/"))
        stem, ext = os.path.splitext(base)
        if ext and stem.strip() and (ext.lower() == final_ext.lower() or ext.lower() in (".m3u8", ".mpd")):
            base = stem
        return build_download_name(base, final_ext)
    return build_download_name(fallback_title, final_ext)


def guess_media_type(path: str) -> str:
    media_type, _ = mimetypes.guess_type(path)
    return media_type or "application/octet-stream"


def is_dailymotion_url(url: str) -> bool:
    return "dailymotion.com" in url or "dai.ly" in url


def extract_dailymotion_id(url: str) -> str:
    match = re.search(r'(?:dailymotion\.com/video/|dai\.ly/)([a-z0-9]+)', url)
    return match.group(1) if match else ''


def get_dailymotion_vertical_thumbnail(video_id: str) -> str:
    """Fetch the portrait cover that yt-dlp does not expose for Dailymotion."""
    if not video_id:
        return ''
    try:
        resp = requests.get(
            f"https://api.dailymotion.com/video/{video_id}",
            params={"fields": "vertical_thumbnail_url"},
            timeout=10,
        )
        if resp.status_code == 200:
            return resp.json().get('vertical_thumbnail_url') or ''
    except Exception as exc:
        print(f"Failed to fetch Dailymotion vertical thumbnail: {exc}")
    return ''


def is_vertical_video(info: dict) -> bool:
    for fmt in info.get('formats') or []:
        width = fmt.get('width') or 0
        height = fmt.get('height') or 0
        if width and height:
            return height > width
    width = info.get('width') or 0
    height = info.get('height') or 0
    return height > width if width and height else False


def pick_best_thumbnail_url(info: dict, original_url: str = '') -> str:
    # Dailymotion keeps the portrait cover outside yt-dlp's thumbnail list.
    if is_dailymotion_url(original_url) and is_vertical_video(info):
        video_id = info.get('id') or extract_dailymotion_id(original_url)
        vertical = get_dailymotion_vertical_thumbnail(video_id)
        if vertical:
            return vertical

    thumbnails = info.get('thumbnails') or []
    if not thumbnails:
        return info.get('thumbnail') or ''
    sized = [t for t in thumbnails if t.get('width')]
    if sized:
        best = max(sized, key=lambda t: (t.get('width') or 0, t.get('height') or 0))
        return best.get('url') or ''
    # Some sources (e.g. Dailymotion) only report height; pick the tallest
    # instead of the last item, which is often a landscape crop.
    by_height = [t for t in thumbnails if t.get('height')]
    if by_height:
        best = max(by_height, key=lambda t: t.get('height') or 0)
        return best.get('url') or ''
    return thumbnails[-1].get('url') or info.get('thumbnail') or ''


def media_quality_key(media_format: dict) -> tuple:
    return (
        media_format.get("quality") or -1,
        media_format.get("height") or -1,
        media_format.get("width") or -1,
        media_format.get("fps") or -1,
        media_format.get("tbr") or -1,
        media_format.get("filesize") or media_format.get("filesize_approx") or -1,
    )


def pick_best_stream_url(info_dict: dict) -> str:
    direct_url = info_dict.get("url", "")
    if direct_url and info_dict.get("vcodec") != "none":
        return direct_url

    formats = info_dict.get("formats") or []
    av_formats = [
        fmt for fmt in formats
        if fmt.get("url") and fmt.get("vcodec") != "none" and fmt.get("acodec") != "none"
    ]
    if av_formats:
        return max(av_formats, key=media_quality_key).get("url", "")

    video_formats = [fmt for fmt in formats if fmt.get("url") and fmt.get("vcodec") != "none"]
    if video_formats:
        return max(video_formats, key=media_quality_key).get("url", "")

    return direct_url

@app.get("/api/proxy-image")
def proxy_image(url: str, download: bool = False):
    try:
        headers = {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36',
            'Accept': 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8',
            'Accept-Language': 'en-US,en;q=0.9',
        }
        
        # Youtube specific tweak
        if "ytimg.com" in url or "ggpht.com" in url or "youtube.com" in url:
            # Sometimes no referer is better for YT images
            pass
        else:
            if "instagram.com" in url:
                headers['Referer'] = "https://www.instagram.com/"
            elif "facebook.com" in url:
                headers['Referer'] = "https://www.facebook.com/"
            elif "bilibili.com" in url:
                headers['Referer'] = "https://www.bilibili.com/"
            
        resp = requests.get(url, headers=headers, cookies=get_requests_cookies(), proxies=_get_requests_proxies(), timeout=(5, 15), stream=True)
        resp.raise_for_status()
        
        content_type = resp.headers.get('Content-Type', 'image/jpeg')
        headers_to_return = {'Content-Type': content_type}
        if not download:
            headers_to_return['Cache-Control'] = 'public, max-age=3600'
        
        if download:
            ext = mimetypes.guess_extension(content_type) or ".jpg"
            # Use UTF-8 filename encoding
            filename = "thumbnail" + ext
            headers_to_return['Content-Disposition'] = f'attachment; filename="{filename}"'

        def iter_stream():
            try:
                yield from resp.iter_content(chunk_size=8192)
            finally:
                resp.close()

        return StreamingResponse(
            iter_stream(),
            headers=headers_to_return
        )
    except Exception as e:
        print(f"Proxy error: {e}")
        raise HTTPException(status_code=400, detail=str(e))

class AuthVerifyRequest(BaseModel):
    code: str = ""


@app.get("/api/auth/state")
def get_auth_state(request: Request):
    pwd = get_access_password()
    return {
        "success": True,
        "protected": bool(pwd),
        "authenticated": _request_is_authorized(request, pwd) if pwd else True,
        "mode": get_access_mode(),
        "cookies_readonly": is_public_readonly_cookies(),
        "max_upload_mb": get_max_upload_mb(),
        "max_mp3_concurrency": get_max_mp3_concurrency(),
    }


@app.post("/api/auth/verify")
def verify_auth_code(payload: AuthVerifyRequest):
    pwd = get_access_password()
    if not pwd:
        return {"success": True, "protected": False, "authenticated": True, "download_token": ""}

    submitted = (payload.code or "").strip()
    if not submitted or not secrets.compare_digest(submitted, pwd):
        raise HTTPException(status_code=401, detail="访问授权码错误，请核对后重试")

    resp = JSONResponse({
        "success": True,
        "protected": True,
        "authenticated": True,
        "download_token": _sign_download_token(pwd),
    })
    resp.set_cookie(
        key=ACCESS_COOKIE_NAME,
        value=_sign_access_token(pwd),
        httponly=True,
        samesite="lax",
        path="/",
        max_age=60 * 60 * 24 * 30,
    )
    return resp


@app.post("/api/auth/logout")
def logout_auth():
    resp = JSONResponse({"success": True, "authenticated": False})
    resp.delete_cookie(key=ACCESS_COOKIE_NAME, path="/")
    return resp


_cookies_status_cache: dict = {}


def _should_redact_cookies_status(request: Optional[Request]) -> tuple[bool, bool]:
    """Redact cookie domains/login state in public read-only mode or for unauthorized requests."""
    readonly = is_public_readonly_cookies()
    pwd = get_access_password()
    unauthorized = bool(pwd) and (request is None or not _request_is_authorized(request, pwd))
    return (readonly or unauthorized), readonly


def _build_cookies_status_payload(request: Optional[Request] = None) -> dict:
    redact, readonly = _should_redact_cookies_status(request)
    try:
        st = os.stat(COOKIE_FILE)
        configured = st.st_size > 0
        cache_key = (COOKIE_FILE, st.st_mtime_ns, st.st_size, redact, readonly)
    except OSError:
        configured = False
        cache_key = (COOKIE_FILE, 0, 0, redact, readonly)

    slot = _cookies_status_cache.get((redact, readonly))
    if slot and slot.get("key") == cache_key and slot.get("payload") is not None:
        return dict(slot["payload"])

    if redact:
        domain_count = len(cookie_file_domains()) if configured else 0
        payload = {
            "success": True,
            "configured": configured,
            "count": domain_count,
            "readonly": readonly,
        }
    else:
        payload = {
            "success": True,
            "configured": configured,
            "readonly": False,
            "domains": cookie_file_domains() if configured else [],
            "bilibili_logged_in": has_bilibili_login_cookies() if configured else False,
            "size": cache_key[2] if configured else 0,
        }
    _cookies_status_cache[(redact, readonly)] = {"key": cache_key, "payload": payload}
    return dict(payload)


@app.get("/api/cookies/status")
def cookies_status(request: Request):
    return _build_cookies_status_payload(request)


@app.post("/api/cookies/upload")
async def upload_cookies(
    file: UploadFile = File(...),
    merge: bool = Query(False),
    site: Optional[str] = Query(None),
):
    if is_public_readonly_cookies():
        raise HTTPException(status_code=403, detail="公网只读保护已开启，禁止修改或覆盖服务器 Cookies")
    content = await file.read()
    text = content.decode('utf-8', errors='ignore')
    looks_valid = (
        'Netscape HTTP Cookie File' in text
        or bool(_parse_netscape_cookie_rows(text))
    )
    if not looks_valid:
        raise HTTPException(status_code=400, detail="不是有效的 Netscape 格式 cookies.txt 文件")

    if merge and os.path.isfile(COOKIE_FILE):
        with open(COOKIE_FILE, 'r', encoding='utf-8', errors='ignore') as existing_fh:
            existing_text = existing_fh.read()
        final_bytes = merge_netscape_cookies(existing_text, text, site=site)
    else:
        final_bytes = content

    with open(COOKIE_FILE, 'wb') as fh:
        fh.write(final_bytes)
    return {
        "success": True,
        "readonly": False,
        "merged": merge,
        "domains": cookie_file_domains(),
        "bilibili_logged_in": has_bilibili_login_cookies(),
        "size": len(final_bytes),
    }


@app.delete("/api/cookies")
def delete_cookies():
    if is_public_readonly_cookies():
        raise HTTPException(status_code=403, detail="公网只读保护已开启，禁止移除服务器 Cookies")
    if os.path.isfile(COOKIE_FILE):
        os.remove(COOKIE_FILE)
    return {"success": True}


@app.get("/health")
def health_check():
    return {"status": "ok"}


def _static_asset_response(filename: str, media_type: str) -> FileResponse:
    """Serve a root-mounted static asset with long-lived cache headers."""
    file_path = os.path.join(STATIC_DIR, filename)
    if not os.path.isfile(file_path):
        raise HTTPException(status_code=404, detail=f"{filename} not found")
    return FileResponse(
        file_path,
        media_type=media_type,
        headers={"Cache-Control": "public, max-age=86400"},
    )


_index_html_cache: dict = {"mtime_ns": None, "text": None}


def _load_index_html_template() -> str:
    index_path = os.path.join(STATIC_DIR, "index.html")
    mtime_ns = os.stat(index_path).st_mtime_ns
    if _index_html_cache["mtime_ns"] != mtime_ns or _index_html_cache["text"] is None:
        with open(index_path, "r", encoding="utf-8") as fh:
            _index_html_cache["text"] = fh.read()
        _index_html_cache["mtime_ns"] = mtime_ns
    return _index_html_cache["text"]


def _resolve_public_base_url(request: Request) -> str:
    """Resolve the public scheme + host base URL for canonical and social metadata."""
    raw_base = str(request.base_url).rstrip("/")
    parsed = urlparse(raw_base)
    fwd_proto = (request.headers.get("x-forwarded-proto") or "").split(",")[0].strip().lower()
    fwd_host = (request.headers.get("x-forwarded-host") or "").split(",")[0].strip()
    scheme = fwd_proto if fwd_proto in ("http", "https") else (parsed.scheme or "http")
    netloc = fwd_host or parsed.netloc
    return f"{scheme}://{netloc}".rstrip("/")


def _render_index_seo_metadata(html_text: str, request: Request) -> str:
    """Inject absolute canonical, og:url, og:image, twitter:image, and JSON-LD URLs into index HTML."""
    base_url = _resolve_public_base_url(request)
    safe_canonical = html.escape(f"{base_url}/", quote=True)
    safe_og_image = html.escape(f"{base_url}/static/img/og-cover.png?v=1", quote=True)
    safe_json_url = json.dumps(f"{base_url}/").replace("</", "<\\/")
    safe_json_image = json.dumps(f"{base_url}/static/img/og-cover.png?v=1").replace("</", "<\\/")
    rendered = html_text.replace(
        '<link rel="canonical" href="/">',
        f'<link rel="canonical" href="{safe_canonical}">',
        1,
    )
    rendered = rendered.replace(
        '<meta property="og:url" content="/">',
        f'<meta property="og:url" content="{safe_canonical}">',
        1,
    )
    rendered = rendered.replace(
        'content="/static/img/og-cover.png?v=1"',
        f'content="{safe_og_image}"',
    )
    rendered = rendered.replace(
        '"url": "/",',
        f'"url": {safe_json_url},',
        1,
    )
    rendered = rendered.replace(
        '"image": "/static/img/og-cover.png?v=1",',
        f'"image": {safe_json_image},',
        1,
    )
    return rendered


_BUILT_STATIC_ASSETS = {
    "style.css": "dist/style.min.css",
    "desktop.css": "dist/desktop.min.css",
    "theme-init.js": "dist/theme-init.min.js",
    "desktop-titlebar-init.js": "dist/desktop-titlebar-init.min.js",
    "i18n.js": "dist/i18n.min.js",
    "script.js": "dist/script.min.js",
    "desktop-i18n.js": "dist/desktop-i18n.min.js",
    "desktop.js": "dist/desktop.min.js",
}


def _resolve_built_html_assets(html_text: str) -> str:
    """Point static CSS/JS links at compressed static/dist bundles when up to date."""
    if os.environ.get("SNAPCLONE_USE_SRC_ASSETS") == "1":
        return html_text
    tokens_path = os.path.join(STATIC_DIR, "tokens.css")
    tokens_mtime = os.path.getmtime(tokens_path) if os.path.isfile(tokens_path) else 0.0
    rendered = html_text
    css_bundled = False
    for src_rel, dist_rel in _BUILT_STATIC_ASSETS.items():
        src_path = os.path.join(STATIC_DIR, src_rel)
        dist_path = os.path.join(STATIC_DIR, dist_rel)
        if not (os.path.isfile(src_path) and os.path.isfile(dist_path)):
            continue
        effective_src_mtime = os.path.getmtime(src_path)
        if src_rel.endswith(".css"):
            effective_src_mtime = max(effective_src_mtime, tokens_mtime)
        if os.path.getmtime(dist_path) + 1e-6 < effective_src_mtime:
            continue
        if src_rel.endswith(".css") and f"/static/{src_rel}" in rendered:
            css_bundled = True
        rendered = rendered.replace(f"/static/{src_rel}", f"/static/{dist_rel}")
    if css_bundled:
        rendered = re.sub(
            r'\s*<link\b[^>]*href="/static/tokens\.css[^"]*"[^>]*>\s*\n?',
            "\n    ",
            rendered,
        )
    return rendered


@app.api_route("/", methods=["GET", "HEAD"])
def read_root(request: Request):
    html_text = _resolve_built_html_assets(_render_index_seo_metadata(_load_index_html_template(), request))
    init_state = {
        "auth": get_auth_state(request),
        "cookies": _build_cookies_status_payload(request),
    }
    serialized = json.dumps(init_state, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
    init_script = f'<script id="snapcloneInitData" type="application/json">{serialized}</script>'
    if "</body>" in html_text:
        rendered = html_text.replace("</body>", f"    {init_script}\n</body>", 1)
    else:
        rendered = html_text + init_script
    return HTMLResponse(
        content=rendered,
        headers={"Cache-Control": "private, no-cache"},
    )


@app.get("/favicon.ico", include_in_schema=False)
def read_favicon_ico():
    return _static_asset_response("favicon.ico", "image/x-icon")


@app.get("/apple-touch-icon.png", include_in_schema=False)
@app.get("/apple-touch-icon-precomposed.png", include_in_schema=False)
def read_apple_touch_icon():
    return _static_asset_response("apple-touch-icon.png", "image/png")


@app.get("/site.webmanifest", include_in_schema=False)
def read_site_manifest():
    return _static_asset_response("site.webmanifest", "application/manifest+json")


@app.get("/desktop")
def read_desktop():
    desktop_html = os.path.join(STATIC_DIR, "desktop.html")
    if os.path.isfile(desktop_html):
        with open(desktop_html, "r", encoding="utf-8") as fh:
            rendered = _resolve_built_html_assets(fh.read())
        return HTMLResponse(
            content=rendered,
            headers={"Cache-Control": "private, no-cache"},
        )
    return HTMLResponse(
        content=(
            "<!DOCTYPE html><html><head><meta charset='utf-8'><title>SnapClone Desktop</title></head>"
            "<body><h1>SnapClone Desktop Backend Ready</h1>"
            "<p>desktop.html is not present yet. <a href='/'>Open Web UI</a></p></body></html>"
        ),
        status_code=200,
    )


@app.get("/api/extension/download")
def download_extension_zip():
    ext_dir = os.path.join(get_resource_dir(), "extension")
    if not os.path.isdir(ext_dir):
        raise HTTPException(status_code=404, detail="Extension package not found")

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zipf:
        for root, dirs, files in os.walk(ext_dir):
            dirs[:] = [d for d in dirs if d not in ("__pycache__", ".git")]
            for fname in sorted(files):
                if fname == ".DS_Store" or fname.endswith(".pyc"):
                    continue
                full_path = os.path.join(root, fname)
                rel_path = os.path.relpath(full_path, ext_dir)
                zipf.write(full_path, os.path.join("SnapClone-Extension", rel_path))

    return Response(
        content=buf.getvalue(),
        media_type="application/zip",
        headers={"Content-Disposition": 'attachment; filename="SnapClone-Extension.zip"'},
    )

class URLRequest(BaseModel):
    url: str


class PlaylistPreviewRequest(BaseModel):
    url: str
    current_url: Optional[str] = None

def _stream_bytes(entry: dict, duration: float = 0) -> int:
    val = entry.get("filesize") or entry.get("filesize_approx") or 0
    if val and val > 0:
        return int(val)
    tbr = entry.get("tbr") or 0
    if tbr and duration:
        return int((float(tbr) * 1000.0 / 8.0) * float(duration))
    return 0


def _estimate_variant_bytes(info: dict, *, height: Optional[int] = None, audio_only: bool = False) -> int:
    """Estimate output byte size for a selected resolution or audio-only preset."""
    if not info:
        return 0
    duration = float(info.get("duration") or 0)
    formats = info.get("formats") or []
    audio_formats = [f for f in formats if f.get("vcodec") == "none" and f.get("acodec") != "none"]
    best_a_bytes = _stream_bytes(max(audio_formats, key=media_quality_key), duration) if audio_formats else 0

    if audio_only:
        if best_a_bytes > 0:
            return best_a_bytes
        return int((192.0 * 1000.0 / 8.0) * duration) if duration > 0 else 0

    video_formats = [f for f in formats if f.get("vcodec") != "none"]
    if height is not None:
        capped = [f for f in video_formats if 0 < int(f.get("height") or 0) <= height]
        target_pool = capped or video_formats
    else:
        target_pool = video_formats

    if not target_pool:
        return _stream_bytes(info, duration)

    best_v = max(target_pool, key=media_quality_key)
    v_bytes = _stream_bytes(best_v, duration)
    if v_bytes <= 0:
        return 0
    need_audio = best_v.get("acodec") == "none"
    return v_bytes + (best_a_bytes if need_audio else 0)


def extract_media_format_and_size(info_dict: dict) -> tuple[str, int]:
    """Return output container format (e.g. MP4) and estimated total byte size."""
    requested = info_dict.get("requested_formats") or []
    if len(requested) > 1:
        fmt = "MP4"
    else:
        ext = info_dict.get("ext") or (requested[0].get("ext") if requested else None) or "mp4"
        fmt = str(ext).upper()

    duration = info_dict.get("duration") or 0

    if requested:
        total = sum(_stream_bytes(f, duration) for f in requested)
        if total > 0:
            return fmt, total

    direct_size = _stream_bytes(info_dict, duration)
    if direct_size > 0:
        return fmt, direct_size

    est_total = _estimate_variant_bytes(info_dict)
    if est_total > 0:
        return fmt, est_total

    direct_url = pick_best_stream_url(info_dict)
    if direct_url and ".m3u8" not in direct_url.lower() and ".mpd" not in direct_url.lower():
        try:
            headers = dict(info_dict.get("http_headers") or {})
            head = requests.head(
                direct_url,
                headers=headers,
                cookies=get_requests_cookies(),
                allow_redirects=True,
                timeout=3,
            )
            cl = int(head.headers.get("Content-Length") or 0)
            if cl > 0:
                return fmt, cl
        except Exception:
            pass

    return fmt, 0


def extract_bilibili_bvid(url: str, info_dict: Optional[dict] = None) -> Optional[str]:
    candidates = [url or ""]
    if isinstance(info_dict, dict):
        candidates.extend([
            str(info_dict.get("webpage_url") or ""),
            str(info_dict.get("id") or ""),
        ])
    for cand in candidates:
        m = re.search(r"\b(BV[0-9A-Za-z]{10})\b", cand)
        if m:
            return m.group(1)
    return None


def _fetch_bilibili_ugc_season_parts(bvid: str, headers: dict, cookies=None, max_items: int = 50) -> Optional[dict]:
    """Fetch Bilibili ugc_season anthology episodes when a video belongs to a multi-BV collection."""
    view_headers = {
        **headers,
        "Accept": "application/json",
    }
    try:
        resp = requests.get(
            "https://api.bilibili.com/x/web-interface/view",
            params={"bvid": bvid},
            headers=view_headers,
            cookies=cookies,
            timeout=5,
        )
        if resp.status_code != 200:
            return None
        payload = resp.json()
    except Exception:
        return None

    data = payload.get("data") if isinstance(payload, dict) else None
    ugc = data.get("ugc_season") if isinstance(data, dict) else None
    if not isinstance(ugc, dict):
        return None

    items = []
    matched_index = 1
    seen_bvids = set()
    for sec in ugc.get("sections") or []:
        if not isinstance(sec, dict):
            continue
        for ep in sec.get("episodes") or []:
            if not isinstance(ep, dict):
                continue
            ep_bvid = str(ep.get("bvid") or "").strip()
            if not ep_bvid or ep_bvid in seen_bvids:
                continue
            seen_bvids.add(ep_bvid)
            idx = len(items) + 1
            arc = ep.get("arc") if isinstance(ep.get("arc"), dict) else {}
            page = ep.get("page") if isinstance(ep.get("page"), dict) else {}
            ep_title = str(ep.get("title") or arc.get("title") or f"P{idx}").strip()
            ep_dur = int(arc.get("duration") or page.get("duration") or 0)
            items.append({
                "index": idx,
                "title": ep_title,
                "duration": ep_dur,
                "url": f"https://www.bilibili.com/video/{ep_bvid}",
            })
            if ep_bvid == bvid:
                matched_index = idx
            if len(items) >= max_items:
                break
        if len(items) >= max_items:
            break

    if len(items) <= 1:
        return None
    return {
        "kind": "bilibili_parts",
        "collection_title": str(ugc.get("title") or "").strip(),
        "current_index": min(matched_index, len(items)),
        "total": len(items),
        "items": items,
    }


def extract_multi_part_info(url: str, info_dict: Optional[dict] = None) -> Optional[dict]:
    """Detect multi-part / anthology episodes (Bilibili multi-P or ugc_season) for UI part awareness."""
    if is_bilibili_url(url) or (isinstance(info_dict, dict) and "bilibili" in str(info_dict.get("webpage_url") or "").lower()):
        bvid = extract_bilibili_bvid(url, info_dict)
        if bvid:
            parsed_url = urlparse(url or "")
            p_raw = (parse_qs(parsed_url.query).get("p") or [None])[-1]
            try:
                current_p = max(1, int(p_raw)) if p_raw else 1
            except (TypeError, ValueError):
                current_p = 1

            headers = {
                "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36",
                "Referer": "https://www.bilibili.com/",
            }
            cookies = get_requests_cookies() if os.path.isfile(COOKIE_FILE) else None
            try:
                resp = requests.get(
                    "https://api.bilibili.com/x/player/pagelist",
                    params={"bvid": bvid, "jsonp": "jsonp"},
                    headers=headers,
                    cookies=cookies,
                    timeout=5,
                )
                if resp.status_code == 200:
                    payload = resp.json()
                    pages = payload.get("data") if isinstance(payload, dict) else None
                    if isinstance(pages, list) and len(pages) > 1:
                        items = []
                        for idx, page_obj in enumerate(pages, start=1):
                            p_num = int(page_obj.get("page") or idx)
                            items.append({
                                "index": p_num,
                                "title": (page_obj.get("part") or f"P{p_num}").strip(),
                                "duration": int(page_obj.get("duration") or 0),
                                "url": f"https://www.bilibili.com/video/{bvid}?p={p_num}",
                            })
                        return {
                            "kind": "bilibili_parts",
                            "current_index": min(current_p, len(items)),
                            "total": len(items),
                            "items": items,
                        }
            except Exception:
                pass

            ugc_parts = _fetch_bilibili_ugc_season_parts(bvid, headers, cookies=cookies)
            if ugc_parts:
                return ugc_parts

    if isinstance(info_dict, dict):
        entries = info_dict.get("entries")
        if isinstance(entries, list) and len(entries) > 1:
            items = []
            for idx, ent in enumerate(entries[:50], start=1):
                if not isinstance(ent, dict):
                    continue
                ent_url = ent.get("webpage_url") or ent.get("url")
                if not ent_url:
                    continue
                items.append({
                    "index": idx,
                    "title": (ent.get("title") or f"Part {idx}").strip(),
                    "duration": int(ent.get("duration") or 0),
                    "url": ent_url,
                })
            if len(items) > 1:
                cur = int(info_dict.get("playlist_index") or 1)
                return {
                    "current_index": min(max(1, cur), len(items)),
                    "total": len(items),
                    "items": items,
                }
    return None


def _extract_youtube_video_id(raw_url: str) -> str:
    """Extract 11-char YouTube video ID from watch, youtu.be, shorts, or embed URLs."""
    try:
        parsed = urlparse(str(raw_url or "").strip())
    except ValueError:
        return ""
    if not _is_youtube_host(parsed.netloc):
        return ""
    host = (parsed.netloc or "").split(":")[0].lower()
    path = (parsed.path or "").strip("/")
    if host.endswith("youtu.be") and path:
        return path.split("/")[0]
    query_v = (parse_qs(parsed.query).get("v") or [""])[0].strip()
    if query_v:
        return query_v
    for prefix in ("shorts/", "embed/", "live/", "v/"):
        if path.startswith(prefix):
            return path[len(prefix):].split("/")[0]
    return ""


def _fetch_youtube_playlist_parts(
    playlist_url: str,
    *,
    current_video_url: str = "",
    max_items: int = 50,
    raise_on_error: bool = False,
) -> Optional[dict]:
    """Fetch a fast flat entry list for a YouTube playlist URL."""
    ydl_opts = build_video_ydl_opts(download=False)
    ydl_opts["noplaylist"] = False
    ydl_opts["extract_flat"] = "in_playlist"
    ydl_opts["playlistend"] = max_items
    ydl_opts["socket_timeout"] = 12

    try:
        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            info_dict = ydl.extract_info(playlist_url, download=False)
    except Exception:
        if raise_on_error:
            raise
        return None

    if not isinstance(info_dict, dict):
        return None
    raw_entries = info_dict.get("entries")
    if raw_entries is None or isinstance(raw_entries, (str, bytes)):
        return None
    entries = list(itertools.islice(raw_entries, max_items)) if not isinstance(raw_entries, list) else raw_entries[:max_items]

    current_vid = _extract_youtube_video_id(current_video_url)
    items = []
    matched_index = 1
    for ent in entries:
        if not isinstance(ent, dict):
            continue
        raw_entry_url = _resolve_entry_url(ent, playlist_url)
        clean_entry_url = _strip_youtube_playlist_params(raw_entry_url)
        if not clean_entry_url or "/playlist" in urlparse(clean_entry_url).path.lower():
            continue
        idx = len(items) + 1
        ent_title = str(ent.get("title") or "").strip()
        if ent_title in ("[Deleted video]", "[Private video]") and not ent.get("duration"):
            continue
        items.append({
            "index": idx,
            "title": ent_title or f"Video {idx}",
            "duration": int(ent.get("duration") or 0),
            "url": clean_entry_url,
        })
        if current_vid and _extract_youtube_video_id(clean_entry_url) == current_vid:
            matched_index = idx

    if not items:
        return None
    total_count = int(info_dict.get("playlist_count") or len(items))
    return {
        "kind": "youtube_playlist",
        "title": str(info_dict.get("title") or "").strip(),
        "playlist_url": playlist_url,
        "current_index": min(matched_index, len(items)),
        "total": max(total_count, len(items)),
        "items": items,
    }


@app.post("/api/playlist-preview")
def preview_youtube_playlist(request: PlaylistPreviewRequest):
    try:
        clean_url = _validate_http_url(request.url)
    except HTTPException as exc:
        return {"success": False, "error": str(exc.detail), "parts": None}

    playlist_hint = _detect_youtube_playlist_hint(clean_url)
    if not playlist_hint:
        return {"success": False, "parts": None}

    current_url = str(request.current_url or "").strip() or _strip_youtube_playlist_params(clean_url)
    try:
        parts = _fetch_youtube_playlist_parts(
            playlist_hint["playlist_url"],
            current_video_url=current_url,
            max_items=50,
            raise_on_error=True,
        )
    except Exception as exc:
        return {
            "success": False,
            "parts": None,
            "playlist_hint": playlist_hint,
            "error": str(exc),
            **_classify_youtube_web_error(clean_url, exc),
        }

    if not parts or len(parts.get("items") or []) <= 1:
        return {
            "success": False,
            "parts": parts,
            "playlist_hint": playlist_hint,
        }

    return {
        "success": True,
        "parts": parts,
        "playlist_hint": playlist_hint,
    }


@app.post("/api/extract")
def extract_media_info(request: URLRequest):
    try:
        clean_url = _validate_http_url(request.url)
    except HTTPException as exc:
        return {"success": False, "error": str(exc.detail)}

    playlist_hint = _detect_youtube_playlist_hint(clean_url)
    single_url = _strip_youtube_playlist_params(clean_url)
    ydl_opts = build_video_ydl_opts(download=False)
    preloaded_playlist_parts = None

    if playlist_hint and not playlist_hint.get("is_single_video"):
        try:
            preloaded_playlist_parts = _fetch_youtube_playlist_parts(
                playlist_hint["playlist_url"],
                max_items=50,
                raise_on_error=True,
            )
            if not preloaded_playlist_parts or not preloaded_playlist_parts.get("items"):
                raise ValueError("Unable to extract playlist entries")
            single_url = preloaded_playlist_parts["items"][0]["url"]
        except Exception as e:
            return {
                "success": False,
                "error": str(e),
                **_classify_youtube_web_error(clean_url, e),
            }
    elif re.search(r"space\.bilibili\.com/\d+/lists/\d+", clean_url, re.IGNORECASE):
        bili_space = _fetch_bilibili_space_list(clean_url, max_items=50)
        bili_entries = list((bili_space or {}).get("entries") or [])
        if bili_entries:
            items = [
                {
                    "index": idx,
                    "title": str(ent.get("title") or f"P{idx}").strip(),
                    "duration": int(ent.get("duration") or 0),
                    "url": str(ent.get("url") or ent.get("webpage_url") or "").strip(),
                }
                for idx, ent in enumerate(bili_entries, start=1)
                if ent.get("url") or ent.get("webpage_url")
            ]
            if items:
                preloaded_playlist_parts = {
                    "kind": "bilibili_parts",
                    "collection_title": str((bili_space or {}).get("title") or "").strip(),
                    "current_index": 1,
                    "total": len(items),
                    "items": items,
                }
                single_url = items[0]["url"]

    try:
        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            info_dict = ydl.extract_info(single_url, download=False)
            title = info_dict.get('title', 'Unknown_Title')
            
            thumbnail = pick_best_thumbnail_url(info_dict, single_url)

            direct_url = pick_best_stream_url(info_dict)
            media_format, media_filesize = extract_media_format_and_size(info_dict)
            parts_info = extract_multi_part_info(single_url, info_dict)
            if preloaded_playlist_parts and len(preloaded_playlist_parts.get("items") or []) > 1:
                parts_info = preloaded_playlist_parts
            
            return {
                "success": True,
                "title": title,
                "thumbnail": thumbnail,
                "url": direct_url,
                "format": media_format,
                "filesize": media_filesize,
                "duration": info_dict.get("duration") or 0,
                "original_url": single_url,
                "parts": parts_info,
                "playlist_hint": playlist_hint,
            }
    except Exception as e:
        return {
            "success": False,
            "error": str(e),
            **_classify_youtube_web_error(single_url, e),
        }

def build_audio_ydl_opts(
    *,
    outtmpl: str,
    progress_hooks: Optional[list] = None,
    postprocessor_hooks: Optional[list] = None,
    force_ffmpeg: bool = False,
    chunk_http: bool = False,
) -> dict:
    opts = build_video_ydl_opts(
        download=True,
        outtmpl=outtmpl,
        progress_hooks=progress_hooks,
        postprocessor_hooks=postprocessor_hooks,
        force_ffmpeg=force_ffmpeg,
        chunk_http=chunk_http,
    )
    opts.pop("merge_output_format", None)
    opts["format"] = "bestaudio/best"
    opts["postprocessors"] = [
        {
            "key": "FFmpegExtractAudio",
            "preferredcodec": "mp3",
            "preferredquality": "192",
        }
    ]
    return opts


def is_safe_subtitle_url(url: str) -> bool:
    try:
        parsed = urlparse(url)
    except Exception:
        return False
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        return False
    host = parsed.hostname.lower()
    if host in ("localhost", "127.0.0.1", "::1"):
        return False
    try:
        ip = ipaddress.ip_address(host)
        if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved:
            return False
    except ValueError:
        pass
    return True


def format_srt_timestamp(seconds: float) -> str:
    ms_total = max(0, int(round(seconds * 1000)))
    hrs, rem = divmod(ms_total, 3600000)
    mins, rem = divmod(rem, 60000)
    secs, ms = divmod(rem, 1000)
    return f"{hrs:02d}:{mins:02d}:{secs:02d},{ms:03d}"


def format_vtt_timestamp(seconds: float) -> str:
    ms_total = max(0, int(round(seconds * 1000)))
    hrs, rem = divmod(ms_total, 3600000)
    mins, rem = divmod(rem, 60000)
    secs, ms = divmod(rem, 1000)
    return f"{hrs:02d}:{mins:02d}:{secs:02d}.{ms:03d}"


def clean_caption_text(text: str) -> str:
    cleaned = re.sub(r"<[^>]+>", "", text or "")
    cleaned = html.unescape(cleaned)
    lines = [re.sub(r"\s+", " ", ln).strip() for ln in cleaned.splitlines()]
    return "\n".join(ln for ln in lines if ln).strip()


def parse_timestamp_to_seconds(ts: str) -> float:
    ts = ts.strip().replace(",", ".")
    parts = ts.split(":")
    try:
        if len(parts) == 3:
            return int(parts[0]) * 3600 + int(parts[1]) * 60 + float(parts[2])
        if len(parts) == 2:
            return int(parts[0]) * 60 + float(parts[1])
        return float(ts)
    except ValueError:
        return 0.0


def build_subtitle_outputs(cues: list[dict]) -> dict:
    srt_lines = []
    vtt_lines = []
    plain_lines = []
    output_cues = []
    prev_line = ""
    cue_idx = 0
    for cue in cues:
        text = (cue.get("text") or "").strip()
        if not text:
            continue
        cue_idx += 1
        start_val = float(cue.get("start", 0) or 0)
        end_val = max(float(cue.get("end", start_val) or start_val), start_val + 0.1)
        start_srt = format_srt_timestamp(start_val)
        end_srt = format_srt_timestamp(end_val)
        start_vtt = format_vtt_timestamp(start_val)
        end_vtt = format_vtt_timestamp(end_val)

        srt_lines.append(f"{cue_idx}\n{start_srt} --> {end_srt}\n{text}\n")
        vtt_lines.append(f"{start_vtt} --> {end_vtt}\n{text}\n")
        output_cues.append({
            "start": start_srt,
            "end": end_srt,
            "start_sec": round(max(0.0, start_val), 3),
            "text": text,
        })
        for sub_line in text.splitlines():
            line = sub_line.strip()
            if line and line != prev_line:
                plain_lines.append(line)
                prev_line = line

    return {
        "cues": output_cues,
        "plain_text": "\n".join(plain_lines),
        "srt_text": "\n".join(srt_lines),
        "vtt_text": ("WEBVTT\n\n" + "\n".join(vtt_lines)) if vtt_lines else "WEBVTT\n",
    }


def parse_subtitle_payload(raw_text: str, ext: str = "vtt") -> dict:
    ext = (ext or "vtt").lower().lstrip(".")
    stripped = (raw_text or "").lstrip("\ufeff").strip()
    cues: list[dict] = []

    if ext in ("json3", "bcc", "json") or stripped.startswith("{"):
        try:
            data = json.loads(stripped)
            if isinstance(data, dict) and isinstance(data.get("body"), list):
                for item in data["body"]:
                    text = clean_caption_text(item.get("content", ""))
                    if text:
                        cues.append({
                            "start": float(item.get("from", 0)),
                            "end": float(item.get("to", 0)),
                            "text": text,
                        })
                return build_subtitle_outputs(cues)

            if isinstance(data, dict) and isinstance(data.get("events"), list):
                for ev in data["events"]:
                    segs = ev.get("segs") or []
                    text = clean_caption_text("".join(s.get("utf8", "") for s in segs))
                    if not text:
                        continue
                    start_s = (ev.get("tStartMs") or 0) / 1000.0
                    dur_s = (ev.get("dDurationMs") or 2000) / 1000.0
                    cues.append({"start": start_s, "end": start_s + dur_s, "text": text})
                return build_subtitle_outputs(cues)
        except Exception:
            pass

    time_re = re.compile(
        r"(\d{1,2}:)?\d{2}:\d{2}[.,]\d{1,3}\s*-->\s*(\d{1,2}:)?\d{2}:\d{2}[.,]\d{1,3}"
    )
    blocks = re.split(r"\r?\n\r?\n+", stripped)
    for block in blocks:
        lines = [ln.strip() for ln in block.splitlines() if ln.strip()]
        if not lines:
            continue
        if lines[0].startswith(("WEBVTT", "NOTE", "STYLE", "REGION", "Kind:", "Language:")):
            continue
        time_idx = next((i for i, ln in enumerate(lines) if time_re.search(ln)), None)
        if time_idx is None:
            continue
        time_line = lines[time_idx]
        left, _, right = time_line.partition("-->")
        right_ts = right.strip().split(" ")[0]
        start_s = parse_timestamp_to_seconds(left)
        end_s = parse_timestamp_to_seconds(right_ts)
        body = clean_caption_text("\n".join(lines[time_idx + 1:]))
        if body:
            cues.append({"start": start_s, "end": end_s, "text": body})

    if not cues and stripped:
        xml_texts = re.findall(r"<(?:p|text|d)[^>]*>(.*?)</(?:p|text|d)>", stripped, flags=re.S)
        if xml_texts:
            for idx, raw_chunk in enumerate(xml_texts):
                txt = clean_caption_text(raw_chunk)
                if txt:
                    cues.append({"start": float(idx * 3), "end": float(idx * 3 + 3), "text": txt})

    return build_subtitle_outputs(cues)


INLINE_SUBTITLE_LOCK = threading.Lock()
INLINE_SUBTITLE_STORE: "OrderedDict[str, tuple[str, str]]" = OrderedDict()
MAX_INLINE_SUBTITLES = 128


def store_inline_subtitle(raw_text: str, ext: str) -> str:
    token = str(uuid.uuid4())
    with INLINE_SUBTITLE_LOCK:
        INLINE_SUBTITLE_STORE[token] = (raw_text, ext)
        while len(INLINE_SUBTITLE_STORE) > MAX_INLINE_SUBTITLES:
            INLINE_SUBTITLE_STORE.popitem(last=False)
    return f"inline://{token}"


def _merge_parsed_subtitle_dicts(parts: list[dict]) -> dict:
    cues: list[dict] = []
    seen = set()
    for part in parts:
        for cue in part.get("cues") or []:
            text = (cue.get("text") or "").strip()
            if not text:
                continue
            start_raw = cue.get("start")
            end_raw = cue.get("end")
            start_s = float(start_raw) if isinstance(start_raw, (int, float)) else parse_timestamp_to_seconds(str(start_raw or "0"))
            end_s = float(end_raw) if isinstance(end_raw, (int, float)) else parse_timestamp_to_seconds(str(end_raw or "0"))
            if end_s <= start_s:
                end_s = start_s + 2.0
            key = (round(start_s, 2), text)
            if key in seen:
                continue
            seen.add(key)
            cues.append({"start": start_s, "end": end_s, "text": text})
    cues.sort(key=lambda c: c["start"])
    return build_subtitle_outputs(cues)


def fetch_subtitle_text(track_url: str, ext: str) -> dict:
    if track_url.startswith("inline://"):
        token = track_url[len("inline://"):]
        with INLINE_SUBTITLE_LOCK:
            entry = INLINE_SUBTITLE_STORE.get(token)
        if not entry:
            raise HTTPException(status_code=404, detail="Subtitle cache expired, please extract again")
        raw_text, cached_ext = entry
        return parse_subtitle_payload(raw_text, cached_ext or ext)

    if not is_safe_subtitle_url(track_url):
        raise HTTPException(status_code=400, detail="Invalid subtitle URL")
    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36",
    }
    if "bilibili.com" in track_url or "hdslb.com" in track_url:
        headers["Referer"] = "https://www.bilibili.com/"
    resp = requests.get(track_url, headers=headers, cookies=get_requests_cookies(), proxies=_get_requests_proxies(), timeout=20)
    resp.raise_for_status()
    # requests defaults text/* without explicit charset to ISO-8859-1, turning UTF-8 Chinese into mojibake
    if not resp.encoding or resp.encoding.lower() in ("iso-8859-1", "latin-1", "latin1"):
        try:
            text_payload = resp.content.decode("utf-8")
        except UnicodeDecodeError:
            resp.encoding = resp.apparent_encoding or "utf-8"
            text_payload = resp.text
    else:
        text_payload = resp.text

    # Handle YouTube HLS timedtext M3U8 playlists (e.g. auto:en vtt manifest)
    if text_payload.lstrip().startswith("#EXTM3U") or "hls_timedtext_playlist" in track_url:
        seg_urls = [
            ln.strip()
            for ln in text_payload.splitlines()
            if ln.strip() and not ln.strip().startswith("#") and is_safe_subtitle_url(ln.strip())
        ]
        if seg_urls:
            merged_parts = []
            for seg_u in seg_urls[:40]:
                seg_resp = requests.get(seg_u, headers=headers, cookies=get_requests_cookies(), timeout=20)
                seg_resp.raise_for_status()
                seg_resp.encoding = "utf-8"
                seg_ext = "vtt" if "fmt=vtt" in seg_u or seg_resp.text.lstrip().startswith("WEBVTT") else ext
                merged_parts.append(parse_subtitle_payload(seg_resp.text, seg_ext))
            return _merge_parsed_subtitle_dicts(merged_parts)

    return parse_subtitle_payload(text_payload, ext)


def pick_preferred_subtitle_format(entries: list[dict]) -> Optional[dict]:
    if not entries:
        return None
    priority = ("srt", "vtt", "json3", "bcc", "json", "ttml", "srv3", "srv2", "srv1")
    for fmt in priority:
        for item in entries:
            if (item.get("ext") or "").lower() == fmt and (item.get("url") or item.get("data")):
                return item
    for item in entries:
        if item.get("url") or item.get("data"):
            return item
    return None


SUBTITLE_LANG_NAMES_ZH = {
    "zh": "中文",
    "zh-cn": "中文（简体）",
    "zh-hans": "中文（简体）",
    "zh-hant": "中文（繁體）",
    "zh-tw": "中文（繁體）",
    "zh-hk": "中文（香港）",
    "zh-sg": "中文（简体）",
    "en": "英文",
    "en-us": "英文",
    "en-gb": "英文",
    "en-orig": "英文",
    "ja": "日语",
    "ko": "韩语",
    "ar": "阿拉伯语",
    "es": "西班牙语",
    "fr": "法语",
    "de": "德语",
    "pt": "葡萄牙语",
    "ru": "俄语",
    "id": "印尼语",
    "th": "泰语",
    "vi": "越南语",
    "it": "意大利语",
    "tr": "土耳其语",
    "pl": "波兰语",
    "nl": "荷兰语",
    "uk": "乌克兰语",
    "hi": "印地语",
    "ms": "马来语",
    "fil": "菲律宾语",
    "tl": "菲律宾语",
    "sv": "瑞典语",
    "no": "挪威语",
    "nb": "挪威语",
    "da": "丹麦语",
    "fi": "芬兰语",
    "cs": "捷克语",
    "el": "希腊语",
    "he": "希伯来语",
    "iw": "希伯来语",
    "ro": "罗马尼亚语",
    "hu": "匈牙利语",
    "fa": "波斯语",
    "bn": "孟加拉语",
    "ta": "泰米尔语",
    "ur": "乌尔都语",
    "yue": "粤语",
    "und": "未指定语言",
    "unknown": "未指定语言",
}

SUBTITLE_LANG_NAMES = {
    "zh": "中文",
    "zh-cn": "中文（简体）",
    "zh-hans": "中文（简体）",
    "zh-hant": "中文（繁體）",
    "zh-tw": "中文（繁體）",
    "zh-hk": "中文（香港）",
    "zh-sg": "中文（简体）",
    "en": "English",
    "en-us": "English",
    "en-gb": "English",
    "en-orig": "English",
    "ja": "日本語",
    "ko": "한국어",
    "ar": "العربية",
    "es": "Español",
    "fr": "Français",
    "de": "Deutsch",
    "pt": "Português",
    "ru": "Русский",
    "id": "Bahasa Indonesia",
    "th": "ภาษาไทย",
    "vi": "Tiếng Việt",
    "it": "Italiano",
    "tr": "Türkçe",
    "pl": "Polski",
    "nl": "Nederlands",
    "uk": "Українська",
    "hi": "हिन्दी",
    "ms": "Bahasa Melayu",
    "fil": "Filipino",
    "tl": "Filipino",
    "sv": "Svenska",
    "no": "Norsk",
    "nb": "Norsk",
    "da": "Dansk",
    "fi": "Suomi",
    "cs": "Čeština",
    "el": "Ελληνικά",
    "he": "עברית",
    "iw": "עברית",
    "ro": "Română",
    "hu": "Magyar",
    "fa": "فارسی",
    "bn": "বাংলা",
    "ta": "தமிழ்",
    "ur": "اردو",
    "yue": "粵語",
    "und": "未指定语言",
    "unknown": "未指定语言",
}

SUBTITLE_LANG_NAMES_EN = {
    "zh": "Chinese",
    "zh-cn": "Chinese (Simplified)",
    "zh-hans": "Chinese (Simplified)",
    "zh-hant": "Chinese (Traditional)",
    "zh-tw": "Chinese (Traditional)",
    "zh-hk": "Chinese (Hong Kong)",
    "zh-sg": "Chinese (Simplified)",
    "en": "English",
    "en-us": "English",
    "en-gb": "English",
    "en-orig": "English",
    "ja": "Japanese",
    "ko": "Korean",
    "ar": "Arabic",
    "es": "Spanish",
    "fr": "French",
    "de": "German",
    "pt": "Portuguese",
    "ru": "Russian",
    "id": "Indonesian",
    "th": "Thai",
    "vi": "Vietnamese",
    "it": "Italian",
    "tr": "Turkish",
    "pl": "Polish",
    "nl": "Dutch",
    "uk": "Ukrainian",
    "hi": "Hindi",
    "ms": "Malay",
    "fil": "Filipino",
    "tl": "Filipino",
    "sv": "Swedish",
    "no": "Norwegian",
    "nb": "Norwegian",
    "da": "Danish",
    "fi": "Finnish",
    "cs": "Czech",
    "el": "Greek",
    "he": "Hebrew",
    "iw": "Hebrew",
    "ro": "Romanian",
    "hu": "Hungarian",
    "fa": "Persian",
    "bn": "Bengali",
    "ta": "Tamil",
    "ur": "Urdu",
    "yue": "Cantonese",
    "und": "Unspecified",
    "unknown": "Unspecified",
}

_PRESERVED_REGIONAL_SUBTAGS = {
    "zh-cn", "zh-tw", "zh-hk", "zh-sg", "zh-hans", "zh-hant",
    "en-us", "en-gb", "en-au", "en-ca", "en-in", "en-orig",
    "pt-br", "pt-pt", "es-419", "es-es", "de-de", "fr-fr",
}


def _normalize_subtitle_lang_family(lang: Optional[str]) -> str:
    low = (lang or "").strip().lower()
    if low.startswith("ai-"):
        low = low[3:]
    if not low:
        return ""
    if low.startswith("zh") or low.startswith("cmn"):
        return "zh"
    if low == "en" or low.startswith("en-"):
        return "en"
    return low.split("-")[0]


def _extract_translated_target_code(lang: str) -> str:
    low = (lang or "").strip().lower()
    if low.startswith("ai-"):
        low = low[3:]
    for prefix in ("zh-hans-", "zh-hant-", "zh-cn-", "zh-tw-", "zh-hk-", "zh-sg-"):
        if low.startswith(prefix):
            return prefix[:-1]
    if low not in _PRESERVED_REGIONAL_SUBTAGS and "-" in low and not low.endswith("-orig"):
        parts = low.split("-")
        if len(parts) == 2 and 2 <= len(parts[0]) <= 3 and 2 <= len(parts[1]) <= 4:
            return parts[0]
    return low


def _detect_subtitle_track_translation(
    lang: str,
    raw_name: Optional[str],
    track_url: Optional[str],
    kind: str,
) -> bool:
    url_str = str(track_url or "")
    if url_str.startswith(("http://", "https://")):
        qs = parse_qs(urlparse(url_str).query)
        if qs.get("tlang"):
            return True
    if raw_name and " from " in raw_name.lower():
        return True
    low = (lang or "").strip().lower()
    if low.startswith("ai-"):
        low = low[3:]
    if kind == "auto" and low not in _PRESERVED_REGIONAL_SUBTAGS and not low.endswith("-orig"):
        if any(low.startswith(p) for p in ("zh-hans-", "zh-hant-", "zh-cn-", "zh-tw-", "zh-hk-", "zh-sg-")):
            return True
        if "-" in low:
            parts = low.split("-")
            if len(parts) == 2 and 2 <= len(parts[0]) <= 3 and 2 <= len(parts[1]) <= 4:
                return True
    return False


def format_subtitle_lang_label(
    lang: str,
    raw_name: Optional[str],
    is_ai_prefixed: bool,
    *,
    is_translated: bool = False,
    ui_lang: Optional[str] = None,
) -> str:
    low = (lang or "").strip().lower()
    base = low[3:] if is_ai_prefixed else low
    if ui_lang == "zh":
        lang_map = SUBTITLE_LANG_NAMES_ZH
        trans_suffix = "自动翻译"
    elif ui_lang == "en":
        lang_map = SUBTITLE_LANG_NAMES_EN
        trans_suffix = "Auto-Translate"
    else:
        lang_map = SUBTITLE_LANG_NAMES
        trans_suffix = "自动翻译"

    if is_translated:
        target_code = _extract_translated_target_code(base)
        clean_raw_name = re.sub(r"\s+from\s+.+$", "", str(raw_name or ""), flags=re.IGNORECASE).strip()
        friendly = lang_map.get(target_code) or lang_map.get(_normalize_subtitle_lang_family(target_code)) or (clean_raw_name or raw_name or lang)
        return f"{friendly} · {trans_suffix}"

    clean_base = base[:-5] if base.endswith("-orig") else base
    friendly = lang_map.get(base) or lang_map.get(clean_base)
    if not friendly:
        fallback = SUBTITLE_LANG_NAMES_EN.get(clean_base) if ui_lang == "en" else (raw_name or SUBTITLE_LANG_NAMES.get(_normalize_subtitle_lang_family(clean_base)))
        friendly = lang_map.get(_normalize_subtitle_lang_family(clean_base)) or fallback or lang
    return f"{friendly} · AI" if is_ai_prefixed else friendly


def _infer_video_primary_lang_family(info_dict: dict, tracks: list[dict]) -> str:
    explicit = _normalize_subtitle_lang_family(info_dict.get("language"))
    if explicit:
        return explicit
    native_tracks = [t for t in tracks if not t.get("is_translated")]
    for t in native_tracks:
        if (t.get("lang") or "").lower().endswith("-orig"):
            fam = t.get("lang_family") or _normalize_subtitle_lang_family(t.get("lang"))
            if fam:
                return fam
    manual_tracks = [t for t in native_tracks if t.get("kind") != "auto"]
    manual_fams = []
    for t in manual_tracks:
        f = t.get("lang_family") or _normalize_subtitle_lang_family(t.get("lang"))
        if f and f not in manual_fams:
            manual_fams.append(f)
    title_str = str(info_dict.get("title") or "")
    has_cjk_title = bool(re.search(r"[\u4e00-\u9fff]", title_str))
    if len(manual_fams) == 1:
        return manual_fams[0]
    if has_cjk_title and "zh" in manual_fams:
        return "zh"
    if manual_fams:
        return manual_fams[0]
    auto_native = [t for t in native_tracks if t.get("kind") == "auto"]
    if has_cjk_title and any(t.get("lang_family") == "zh" for t in auto_native):
        return "zh"
    if auto_native:
        return auto_native[0].get("lang_family") or ""
    return "zh" if has_cjk_title else ""


def subtitle_lang_sort_key(track: dict, video_family: str = "") -> tuple:
    raw_lang = (track.get("lang") or "").lower()
    fam = track.get("lang_family") or _normalize_subtitle_lang_family(raw_lang)
    is_translated = 1 if track.get("is_translated") else 0
    is_auto = 1 if track.get("kind") == "auto" else 0
    matches_video = 0 if (video_family and fam == video_family) else 1

    if video_family == "en":
        lang_order = {"en": 0, "zh": 1}
    else:
        lang_order = {"zh": 0, "en": 1}
    pref = lang_order.get(fam, 2)
    return (is_translated, is_auto, matches_video, pref, raw_lang)


class SubtitleContentRequest(BaseModel):
    url: str
    ext: str = "vtt"


class SubtitleTranscribeRequest(BaseModel):
    url: str
    lang: str = "auto"
    groq_api_key: Optional[str] = None
    asr_mode: Optional[str] = None
    whisper_model_id: Optional[str] = None


def get_whisper_models_dir() -> str:
    """Return user-writable directory scanned for local Whisper binaries/models."""
    return os.path.join(DATA_DIR, "whisper-models")


def _find_whisper_cli() -> Optional[str]:
    """Locate whisper-cli executable across PATH, Homebrew, bundled bin, and user models dir."""
    exe_name = "whisper-cli.exe" if os.name == "nt" else "whisper-cli"
    models_dir = get_whisper_models_dir()
    candidates = [
        shutil.which("whisper-cli"),
        shutil.which(exe_name),
        os.path.join(models_dir, exe_name),
        os.path.join(DATA_DIR, "whisper-bin", exe_name),
        os.path.join(RESOURCE_DIR, "bin", exe_name),
        os.path.join(os.path.dirname(sys.executable), "bin", exe_name),
        "/opt/homebrew/bin/whisper-cli",
        "/usr/local/bin/whisper-cli",
    ]
    for cand in candidates:
        if cand and os.path.isfile(cand):
            return cand
    return None


def _list_whisper_models() -> list[dict]:
    """Discover all available local Whisper ggml-*.bin models sorted by priority."""
    env_model = os.environ.get("SNAPCLONE_WHISPER_MODEL", "").strip()
    search_dirs = [
        get_whisper_models_dir(),
        os.path.expanduser("~/.cache/hyperframes/whisper/models"),
        os.path.expanduser("~/.unsloth/whisper.cpp/models"),
        os.path.expanduser("~/.cache/whisper"),
        "/opt/homebrew/share/whisper-cpp",
        "/usr/local/share/whisper-cpp",
    ]
    preferred_names = [
        "ggml-large-v3-turbo-q5_0.bin",
        "ggml-large-v3-turbo.bin",
        "ggml-large-v3-turbo-q8_0.bin",
        "ggml-medium.bin",
        "ggml-small.bin",
        "ggml-base.bin",
        "ggml-large-v3.bin",
        "ggml-small.en.bin",
        "ggml-base.en.bin",
    ]
    rank = {name: idx for idx, name in enumerate(preferred_names)}

    found_by_name: dict[str, dict] = {}
    candidate_paths: list[str] = []
    if env_model and os.path.isfile(env_model):
        candidate_paths.append(env_model)
    for d in search_dirs:
        if os.path.isdir(d):
            for cand in sorted(glob.glob(os.path.join(d, "ggml-*.bin"))):
                if os.path.isfile(cand):
                    candidate_paths.append(cand)

    for cand in candidate_paths:
        fname = os.path.basename(cand)
        if fname in found_by_name:
            continue
        try:
            size_mb = max(1, round(os.path.getsize(cand) / (1024 * 1024)))
        except OSError:
            size_mb = 0
        found_by_name[fname] = {
            "id": os.path.splitext(fname)[0],
            "filename": fname,
            "path": cand,
            "size_mb": size_mb,
        }

    return sorted(
        found_by_name.values(),
        key=lambda m: (rank.get(m["filename"], len(preferred_names)), m["filename"]),
    )


def _find_whisper_model() -> Optional[str]:
    models = _list_whisper_models()
    return models[0]["path"] if models else None


def detect_asr_backends() -> dict:
    whisper_bin = _find_whisper_cli()
    whisper_models = _list_whisper_models()
    whisper_model = whisper_models[0]["path"] if whisper_models else None
    groq_key = os.environ.get("GROQ_API_KEY", "").strip()
    models_dir = get_whisper_models_dir()
    platform_name = "macos" if sys.platform == "darwin" else ("windows" if os.name == "nt" else "linux")
    public_models = [
        {"id": m["id"], "filename": m["filename"], "size_mb": m["size_mb"]}
        for m in whisper_models
    ]

    if whisper_bin and whisper_model:
        model_name = os.path.splitext(os.path.basename(whisper_model))[0]
        return {
            "available": True,
            "engine": "whisper-cli",
            "label": f"Whisper ({model_name})",
            "whisper_bin": whisper_bin,
            "whisper_model": whisper_model,
            "whisper_models": whisper_models,
            "asr_models": public_models,
            "has_whisper_bin": True,
            "has_whisper_model": True,
            "has_groq_env": bool(groq_key),
            "models_dir": models_dir,
            "platform": platform_name,
        }
    if groq_key:
        return {
            "available": True,
            "engine": "groq",
            "label": "Groq Whisper",
            "whisper_bin": whisper_bin,
            "whisper_model": whisper_model,
            "whisper_models": whisper_models,
            "asr_models": public_models,
            "has_whisper_bin": bool(whisper_bin),
            "has_whisper_model": bool(whisper_model),
            "has_groq_env": True,
            "models_dir": models_dir,
            "platform": platform_name,
        }
    return {
        "available": False,
        "engine": None,
        "label": "",
        "whisper_bin": whisper_bin,
        "whisper_model": whisper_model,
        "whisper_models": whisper_models,
        "asr_models": public_models,
        "has_whisper_bin": bool(whisper_bin),
        "has_whisper_model": bool(whisper_model),
        "has_groq_env": False,
        "models_dir": models_dir,
        "platform": platform_name,
    }


def _download_audio_for_asr(url: str, work_dir: str, prefix: str) -> tuple[str, str]:
    ffmpeg_bin = FFMPEG_BIN or shutil.which("ffmpeg")
    if not ffmpeg_bin:
        raise HTTPException(status_code=500, detail="FFmpeg 未就绪，无法提取音频用于语音识别")

    outtmpl = os.path.join(work_dir, f"{prefix}_src.%(ext)s")
    opts = build_video_ydl_opts(download=True, outtmpl=outtmpl, chunk_http=is_bilibili_url(url))
    opts.pop("merge_output_format", None)
    opts["format"] = "bestaudio/best"
    with yt_dlp.YoutubeDL(opts) as ydl:
        info = ydl.extract_info(url, download=True)
        title = info.get("title") or info.get("id") or "audio"
        src_path = find_downloaded_media_file(work_dir, f"{prefix}_src", info)
    if not src_path or not os.path.exists(src_path):
        raise FileNotFoundError("未能下载到可用于识别的音频轨道")
    return src_path, title


def transcribe_url_via_asr(
    url: str,
    lang: str = "auto",
    groq_api_key: Optional[str] = None,
    asr_mode: Optional[str] = None,
    whisper_model_id: Optional[str] = None,
) -> dict:
    backends = detect_asr_backends()
    effective_groq_key = (groq_api_key or os.environ.get("GROQ_API_KEY", "")).strip()
    mode = (asr_mode or "").strip().lower()
    whisper_models = backends.get("whisper_models") or []

    chosen_local = None
    if whisper_model_id:
        wanted = whisper_model_id.strip()
        chosen_local = next(
            (m for m in whisper_models if m["id"] == wanted or m["filename"] == wanted),
            None,
        )
    if not chosen_local and whisper_models:
        chosen_local = whisper_models[0]

    local_ready = bool(backends.get("whisper_bin") and chosen_local)
    if mode == "groq":
        use_groq = True
        if not effective_groq_key:
            raise HTTPException(
                status_code=400,
                detail="请先填写你的 Groq API Key（gsk_...）以启用云端 AI 语音识别",
            )
    elif mode == "local":
        use_groq = False
        if not local_ready:
            raise HTTPException(
                status_code=400,
                detail="当前未检测到所选的本地 Whisper 引擎或模型文件，请先完成安装或切换为云端 Groq Key",
            )
    else:
        use_groq = bool(groq_api_key) or (backends["engine"] == "groq" and bool(effective_groq_key))
        if not use_groq and not local_ready:
            raise HTTPException(
                status_code=400,
                detail="请先填写你的 Groq API Key（gsk_...）以启用云端 AI 语音识别",
            )

    ffmpeg_bin = FFMPEG_BIN or shutil.which("ffmpeg")
    os.makedirs(DOWNLOADS_DIR, exist_ok=True)
    job_id = f"asr_{uuid.uuid4().hex[:10]}"
    src_path = None
    wav_path = os.path.join(DOWNLOADS_DIR, f"{job_id}.wav")
    mp3_path = os.path.join(DOWNLOADS_DIR, f"{job_id}.mp3")
    out_prefix = os.path.join(DOWNLOADS_DIR, f"{job_id}_out")
    vtt_out = f"{out_prefix}.vtt"

    try:
        src_path, title = _download_audio_for_asr(url, DOWNLOADS_DIR, job_id)
        if use_groq:
            proc = subprocess.run(
                [ffmpeg_bin, "-y", "-i", src_path, "-vn", "-ar", "16000", "-ac", "1", "-b:a", "64k", mp3_path],
                capture_output=True,
                text=True,
                timeout=180,
            )
            if proc.returncode != 0 or not os.path.exists(mp3_path):
                raise RuntimeError("FFmpeg 压缩音频失败，无法发送至云端识别")
            data_fields = {
                "model": "whisper-large-v3-turbo",
                "response_format": "verbose_json",
            }
            if lang and lang != "auto":
                data_fields["language"] = lang
            with open(mp3_path, "rb") as audio_fh:
                resp = requests.post(
                    "https://api.groq.com/openai/v1/audio/transcriptions",
                    headers={"Authorization": f"Bearer {effective_groq_key}"},
                    files={"file": ("audio.mp3", audio_fh, "audio/mpeg")},
                    data=data_fields,
                    timeout=180,
                )
            if resp.status_code != 200:
                raise RuntimeError(f"Groq ASR error ({resp.status_code}): {resp.text[:200]}")
            payload = resp.json()
            segments = payload.get("segments") or []
            cues = [
                {
                    "start": float(seg.get("start") or 0),
                    "end": float(seg.get("end") or (float(seg.get("start") or 0) + 1.0)),
                    "text": clean_caption_text(seg.get("text") or ""),
                }
                for seg in segments
                if clean_caption_text(seg.get("text") or "")
            ]
            if not cues and payload.get("text"):
                cues = [{"start": 0.0, "end": 5.0, "text": clean_caption_text(payload["text"])}]
            parsed = build_subtitle_outputs(cues)
            vtt_text = parsed["vtt_text"]
            engine_used = "groq"
            engine_label = "Groq Whisper AI"
        else:
            proc = subprocess.run(
                [ffmpeg_bin, "-y", "-i", src_path, "-vn", "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le", wav_path],
                capture_output=True,
                text=True,
                timeout=180,
            )
            if proc.returncode != 0 or not os.path.exists(wav_path):
                raise RuntimeError("FFmpeg 转换 16kHz WAV 失败")
            lang_arg = (lang or "auto").strip() or "auto"
            active_model_path = chosen_local["path"] if chosen_local else backends["whisper_model"]
            active_model_id = chosen_local["id"] if chosen_local else os.path.splitext(os.path.basename(active_model_path))[0]
            w_proc = subprocess.run(
                [
                    backends["whisper_bin"],
                    "-m",
                    active_model_path,
                    "-f",
                    wav_path,
                    "-l",
                    lang_arg,
                    "-ovtt",
                    "-of",
                    out_prefix,
                    "-np",
                ],
                capture_output=True,
                text=True,
                timeout=300,
            )
            if w_proc.returncode != 0 or not os.path.exists(vtt_out):
                tail = (w_proc.stderr or "").strip().splitlines()[-1:] or ["whisper-cli failed"]
                raise RuntimeError(tail[0])
            with open(vtt_out, "r", encoding="utf-8", errors="replace") as fh:
                vtt_text = fh.read()
            parsed = parse_subtitle_payload(vtt_text, "vtt")
            engine_used = "whisper-cli"
            engine_label = f"Whisper ({active_model_id})"

        inline_url = store_inline_subtitle(parsed["vtt_text"] or vtt_text, "vtt")
        return {
            "success": True,
            "title": title,
            "engine": engine_used,
            "engine_label": engine_label,
            "track": {
                "id": f"asr:{engine_used}",
                "lang": lang or "auto",
                "label": engine_label,
                "kind": "auto",
                "ext": "vtt",
                "url": inline_url,
            },
            "content": parsed,
        }
    finally:
        cleanup_download_candidates(DOWNLOADS_DIR, f"{job_id}_src")
        for p in (src_path, wav_path, mp3_path, vtt_out):
            if p:
                remove_file(p)


@app.get("/api/download-audio")
def download_audio_mp3(url: str, background_tasks: BackgroundTasks, filename: Optional[str] = None):
    url = _strip_youtube_playlist_params(_validate_http_url(url))
    dl_dir = DOWNLOADS_DIR
    os.makedirs(dl_dir, exist_ok=True)
    file_id = str(uuid.uuid4())
    outtmpl = os.path.join(dl_dir, f"{file_id}.%(ext)s")

    def do_download(force_ffmpeg: bool = False, chunk_http: bool = False):
        ydl_opts = build_audio_ydl_opts(
            outtmpl=outtmpl,
            force_ffmpeg=force_ffmpeg,
            chunk_http=chunk_http,
        )
        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            info = ydl.extract_info(url, download=True)
            mp3_candidate = os.path.join(dl_dir, f"{file_id}.mp3")
            downloaded_path = mp3_candidate if os.path.exists(mp3_candidate) else find_downloaded_media_file(dl_dir, file_id, info)
            if not downloaded_path or not os.path.exists(downloaded_path):
                raise FileNotFoundError("Extracted audio file not found")

            title = info.get("title") or info.get("id") or "audio"
            final_ext = os.path.splitext(downloaded_path)[1].lower() or ".mp3"
            download_name = resolve_download_filename(filename, title, final_ext)
            encoded_title = quote(download_name.encode("utf-8"))
            media_type = "audio/mpeg" if final_ext == ".mp3" else guess_media_type(downloaded_path)

            background_tasks.add_task(remove_file, downloaded_path)
            return FileResponse(
                path=downloaded_path,
                media_type=media_type,
                headers={"Content-Disposition": f"attachment; filename*=UTF-8''{encoded_title}"},
            )

    try:
        return do_download(chunk_http=is_bilibili_url(url))
    except BaseException as e:
        if should_fallback_to_ffmpeg(url, e):
            cleanup_download_candidates(dl_dir, file_id)
            try:
                return do_download(force_ffmpeg=True)
            except BaseException as fallback_error:
                err_msg = str(fallback_error)
                if "exited with code 8" in err_msg and is_bilibili_url(url):
                    err_msg = f"B 站 CDN 拒绝访问 (HTTP 403 / {err_msg})，可尝试导入有效 cookies.txt 或稍后重试"
                raise HTTPException(status_code=400, detail=err_msg)
        raise HTTPException(status_code=400, detail=str(e))


@app.post("/api/convert-mp3")
async def convert_video_to_mp3(
    request: Request,
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
):
    global _mp3_active_jobs
    ffmpeg_bin = FFMPEG_BIN or shutil.which("ffmpeg")
    if not ffmpeg_bin:
        raise HTTPException(status_code=500, detail="FFmpeg 未就绪，无法转换本地视频")

    max_upload_mb = get_max_upload_mb()
    max_bytes = max_upload_mb * 1024 * 1024 if max_upload_mb else None
    max_concurrency = get_max_mp3_concurrency()

    if max_bytes is not None:
        raw_content_length = (request.headers.get("content-length") or "").strip()
        if raw_content_length:
            try:
                content_length = int(raw_content_length)
            except ValueError:
                content_length = 0
            # Allow 64 KB multipart header/boundary overhead above exact file size.
            if content_length > max_bytes + 64 * 1024:
                raise HTTPException(
                    status_code=413,
                    detail=f"云端版单文件上限为 {max_upload_mb} MB，当前文件过大，请使用桌面端本地转换",
                )

    acquired_slot = False
    with _mp3_concurrency_lock:
        if max_concurrency is not None and _mp3_active_jobs >= max_concurrency:
            raise HTTPException(
                status_code=429,
                detail=f"当前云端转码队列已满（并发上限 {max_concurrency}），请稍后重试或使用桌面端本地转换",
            )
        _mp3_active_jobs += 1
        acquired_slot = True

    dl_dir = DOWNLOADS_DIR
    os.makedirs(dl_dir, exist_ok=True)
    file_id = str(uuid.uuid4())
    orig_name = os.path.basename(file.filename or "video.mp4")
    stem, ext = os.path.splitext(orig_name)
    safe_ext = ext if ext and len(ext) <= 10 else ".mp4"
    in_path = os.path.join(dl_dir, f"{file_id}_in{safe_ext}")
    out_path = os.path.join(dl_dir, f"{file_id}.mp3")

    try:
        total_bytes = 0
        with open(in_path, "wb") as out_fh:
            while chunk := await file.read(1024 * 1024):
                total_bytes += len(chunk)
                if max_bytes is not None and total_bytes > max_bytes:
                    raise HTTPException(
                        status_code=413,
                        detail=f"云端版单文件上限为 {max_upload_mb} MB，当前文件过大，请使用桌面端本地转换",
                    )
                out_fh.write(chunk)

        ffmpeg_cmd = [ffmpeg_bin, "-y"]
        if max_concurrency is not None:
            ffmpeg_cmd.extend(["-threads", "2"])
        ffmpeg_cmd.extend(["-i", in_path, "-vn", "-acodec", "libmp3lame", "-q:a", "2", out_path])

        proc = await asyncio.to_thread(
            subprocess.run,
            ffmpeg_cmd,
            capture_output=True,
            text=True,
            timeout=600,
        )
        if proc.returncode != 0 or not os.path.exists(out_path):
            err_tail = (proc.stderr or "").strip().splitlines()[-1:] or ["FFmpeg conversion failed"]
            raise HTTPException(status_code=400, detail=err_tail[0])

        download_name = build_download_name(stem or "audio", ".mp3")
        encoded_title = quote(download_name.encode("utf-8"))
        background_tasks.add_task(remove_file, out_path)
        return FileResponse(
            path=out_path,
            media_type="audio/mpeg",
            headers={"Content-Disposition": f"attachment; filename*=UTF-8''{encoded_title}"},
        )
    finally:
        if acquired_slot:
            with _mp3_concurrency_lock:
                _mp3_active_jobs = max(0, _mp3_active_jobs - 1)
        remove_file(in_path)


class _SubtitleWarnLogger:
    def __init__(self):
        self.login_required = False

    def debug(self, msg):
        pass

    def info(self, msg):
        pass

    def warning(self, msg):
        lower = str(msg).lower()
        if "only available when logged in" in lower or "need_login_subtitle" in lower:
            self.login_required = True

    def error(self, msg):
        pass


_SUBTITLE_EXT_PRIORITY = {
    "srt": 0,
    "vtt": 1,
    "json3": 2,
    "bcc": 3,
    "json": 4,
    "ttml": 5,
    "srv3": 6,
    "srv2": 7,
    "srv1": 8,
}


def _native_subtitle_track_priority(track: dict) -> tuple:
    raw_lang = (track.get("lang") or "").strip().lower()
    is_orig = 1 if raw_lang.endswith("-orig") else 0
    clean_lang = raw_lang[:-5] if is_orig else raw_lang
    is_regional = 1 if "-" in clean_lang else 0
    ext_rank = _SUBTITLE_EXT_PRIORITY.get((track.get("ext") or "").lower(), 99)
    return (is_orig, is_regional, ext_rank, len(raw_lang), raw_lang)


def _extract_subtitle_tracks(info_dict: dict) -> list[dict]:
    """Extract, label, deduplicate, and sort manual + auto subtitle tracks from a yt-dlp info_dict."""
    raw_tracks = []
    for kind, source_key in (("manual", "subtitles"), ("auto", "automatic_captions")):
        sub_map = info_dict.get(source_key) or {}
        for lang, entries in sub_map.items():
            if not lang or lang.lower() in ("live_chat", "danmaku") or not isinstance(entries, list):
                continue
            chosen = pick_preferred_subtitle_format(entries)
            if not chosen:
                continue
            ext = (chosen.get("ext") or "vtt").lower()
            track_url = chosen.get("url")
            if not track_url and chosen.get("data"):
                track_url = store_inline_subtitle(chosen["data"], ext)
            if not track_url:
                continue
            is_ai_prefixed = lang.lower().startswith("ai-")
            effective_kind = "auto" if is_ai_prefixed else kind
            is_translated = _detect_subtitle_track_translation(lang, chosen.get("name"), track_url, effective_kind)
            lang_family = _normalize_subtitle_lang_family(lang)
            lang_name = format_subtitle_lang_label(
                lang,
                chosen.get("name"),
                is_ai_prefixed,
                is_translated=is_translated,
            )
            lang_name_zh = format_subtitle_lang_label(
                lang,
                chosen.get("name"),
                is_ai_prefixed,
                is_translated=is_translated,
                ui_lang="zh",
            )
            lang_name_en = format_subtitle_lang_label(
                lang,
                chosen.get("name"),
                is_ai_prefixed,
                is_translated=is_translated,
                ui_lang="en",
            )
            src_hint = ""
            if is_translated and "-" in lang:
                src_hint = _normalize_subtitle_lang_family(lang.rsplit("-", 1)[-1])
            raw_tracks.append({
                "id": f"{effective_kind}:{lang}",
                "lang": lang,
                "lang_family": lang_family,
                "label": lang_name,
                "label_zh": lang_name_zh,
                "label_en": lang_name_en,
                "kind": effective_kind,
                "is_translated": is_translated,
                "source_family": src_hint,
                "ext": ext,
                "url": track_url,
            })

    video_family = _infer_video_primary_lang_family(info_dict, raw_tracks)

    # Deduplicate tracks:
    # 1) Non-translated tracks (e.g. YouTube auto `en` + `en-orig`, or `en` + `en-US`) by (kind, canonical lang)
    #    and (kind, display label), preferring canonical non-`-orig` base codes.
    # 2) Auto-translated tracks targeting the same language (e.g. zh-Hans-de vs zh-Hans-en),
    #    preferring translations sourced from the video's primary language.
    deduped_tracks: list[dict] = []
    seen_native_by_lang: dict[tuple[str, str], int] = {}
    seen_native_by_label: dict[tuple[str, str], int] = {}
    seen_native_families: set[tuple[str, str]] = set()
    seen_translated_keys: dict[str, int] = {}
    for tr in raw_tracks:
        tr["video_lang"] = video_family
        if not tr["is_translated"]:
            raw_lang = (tr.get("lang") or "").strip().lower()
            clean_lang = raw_lang[:-5] if raw_lang.endswith("-orig") else raw_lang
            label_key = (tr.get("label") or raw_lang).strip().lower()
            lang_dedup_key = (tr["kind"], clean_lang)
            label_dedup_key = (tr["kind"], label_key)
            if tr.get("lang_family"):
                seen_native_families.add((tr["kind"], tr["lang_family"]))

            existing_idx = seen_native_by_lang.get(lang_dedup_key)
            if existing_idx is None:
                existing_idx = seen_native_by_label.get(label_dedup_key)

            if existing_idx is None:
                idx = len(deduped_tracks)
                deduped_tracks.append(tr)
                seen_native_by_lang[lang_dedup_key] = idx
                seen_native_by_label[label_dedup_key] = idx
            else:
                if _native_subtitle_track_priority(tr) < _native_subtitle_track_priority(deduped_tracks[existing_idx]):
                    deduped_tracks[existing_idx] = tr
                seen_native_by_lang[lang_dedup_key] = existing_idx
                seen_native_by_label[label_dedup_key] = existing_idx
            continue

        # Skip redundant self-translation (e.g. en-en) or translated track whose language already has a native track of same kind
        if tr.get("source_family") and tr["source_family"] == tr.get("lang_family"):
            continue
        if tr.get("lang_family") and (tr["kind"], tr["lang_family"]) in seen_native_families:
            continue

        target_key = (tr.get("label") or _extract_translated_target_code(tr["lang"]) or tr["lang_family"]).strip().lower()
        existing_idx = seen_translated_keys.get(target_key)
        matches_src = bool(video_family and tr.get("source_family") == video_family)
        if existing_idx is None:
            seen_translated_keys[target_key] = len(deduped_tracks)
            deduped_tracks.append(tr)
        elif matches_src and deduped_tracks[existing_idx].get("source_family") != video_family:
            deduped_tracks[existing_idx] = tr

    # Final safety dedup guard across all tracks by id, (kind, label), and url
    final_tracks: list[dict] = []
    seen_ids: set[str] = set()
    seen_kind_labels: set[tuple[str, str]] = set()
    seen_urls: set[str] = set()
    for tr in deduped_tracks:
        tr_id = str(tr.get("id") or "").strip()
        kind_label = (str(tr.get("kind") or ""), str(tr.get("label") or "").strip().lower())
        tr_url = str(tr.get("url") or "").strip()
        if tr_id and tr_id in seen_ids:
            continue
        if kind_label[1] and kind_label in seen_kind_labels:
            continue
        if tr_url and tr_url in seen_urls:
            continue
        if tr_id:
            seen_ids.add(tr_id)
        if kind_label[1]:
            seen_kind_labels.add(kind_label)
        if tr_url:
            seen_urls.add(tr_url)
        final_tracks.append(tr)

    final_tracks.sort(key=lambda t: subtitle_lang_sort_key(t, video_family=video_family))
    return final_tracks


def _asr_payload_fields(asr_info: dict) -> dict:
    """Build normalized ASR fields shared across subtitle endpoints."""
    model_name = (
        os.path.splitext(os.path.basename(asr_info["whisper_model"]))[0]
        if asr_info.get("whisper_model")
        else ""
    )
    return {
        "asr_available": asr_info["available"],
        "asr_engine": asr_info["engine"],
        "asr_label": asr_info["label"],
        "has_whisper_bin": asr_info["has_whisper_bin"],
        "has_whisper_model": asr_info["has_whisper_model"],
        "whisper_model_name": model_name,
        "asr_models": asr_info.get("asr_models") or [],
        "asr_models_dir": asr_info["models_dir"],
        "asr_platform": asr_info["platform"],
    }


@app.post("/api/subtitles")
def list_subtitles(request: URLRequest):
    try:
        clean_url = _strip_youtube_playlist_params(_validate_http_url(request.url))
    except HTTPException as exc:
        asr_info = detect_asr_backends()
        return {
            "success": False,
            "error": str(exc.detail),
            "is_bilibili": False,
            "has_cookies": False,
            "login_required": False,
            **_asr_payload_fields(asr_info),
        }

    ydl_opts = build_video_ydl_opts(download=False)
    ydl_opts["writesubtitles"] = True
    ydl_opts["writeautomaticsub"] = True
    warn_logger = _SubtitleWarnLogger()
    ydl_opts["no_warnings"] = False
    ydl_opts["logger"] = warn_logger
    is_bili = is_bilibili_url(clean_url)
    has_bili_login = has_bilibili_login_cookies() if is_bili else False
    has_cookies = has_bili_login if is_bili else (os.path.isfile(COOKIE_FILE) and os.path.getsize(COOKIE_FILE) > 0)

    try:
        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            info_dict = ydl.extract_info(clean_url, download=False)
            title = info_dict.get("title") or "subtitles"
            tracks = _extract_subtitle_tracks(info_dict)
            default_content = None
            if tracks:
                try:
                    default_content = fetch_subtitle_text(tracks[0]["url"], tracks[0]["ext"])
                except Exception:
                    default_content = None

            asr_info = detect_asr_backends()
            parts_info = extract_multi_part_info(clean_url, info_dict)

            return {
                "success": True,
                "title": title,
                "is_bilibili": is_bili,
                "has_cookies": has_cookies,
                "login_required": warn_logger.login_required,
                "tracks": tracks,
                "default_track_id": tracks[0]["id"] if tracks else None,
                "content": default_content,
                "parts": parts_info,
                **_asr_payload_fields(asr_info),
            }
    except Exception as e:
        asr_info = detect_asr_backends()
        return {
            "success": False,
            "error": str(e),
            **_classify_youtube_web_error(clean_url, e),
            "is_bilibili": is_bili,
            "has_cookies": has_cookies,
            "login_required": warn_logger.login_required,
            **_asr_payload_fields(asr_info),
        }


_WHISPER_DOWNLOAD_CATALOG: Dict[str, dict] = {
    "ggml-large-v3-turbo-q5_0": {
        "id": "ggml-large-v3-turbo-q5_0",
        "filename": "ggml-large-v3-turbo-q5_0.bin",
        "approx_mb": 574,
    },
    "ggml-small": {
        "id": "ggml-small",
        "filename": "ggml-small.bin",
        "approx_mb": 466,
    },
}
_whisper_dl_lock = threading.Lock()
_whisper_dl_jobs: Dict[str, dict] = {}


class WhisperModelDownloadRequest(BaseModel):
    model_id: str
    mirror: str = "auto"


class WhisperModelCancelRequest(BaseModel):
    model_id: str


def _resolve_whisper_download_urls(filename: str, mirror: str = "auto") -> list[tuple[str, str]]:
    hf_mirror = ("hf-mirror", f"https://hf-mirror.com/ggerganov/whisper.cpp/resolve/main/{filename}")
    hf_official = ("huggingface", f"https://huggingface.co/ggerganov/whisper.cpp/resolve/main/{filename}")
    m = (mirror or "auto").strip().lower()
    if m == "hf-mirror":
        return [hf_mirror]
    if m == "huggingface":
        return [hf_official]
    return [hf_mirror, hf_official]


def _serialize_whisper_job(job: dict) -> dict:
    return {
        "model_id": job["model_id"],
        "filename": job["filename"],
        "status": job["status"],
        "downloaded_bytes": job["downloaded_bytes"],
        "total_bytes": job["total_bytes"],
        "percent": job["percent"],
        "speed_bps": job["speed_bps"],
        "source": job.get("source") or "",
        "error": job.get("error"),
    }


def _snapshot_whisper_jobs() -> Dict[str, dict]:
    with _whisper_dl_lock:
        return {k: _serialize_whisper_job(v) for k, v in _whisper_dl_jobs.items()}


def _run_whisper_model_download(model_id: str, mirror: str, cancel_event: threading.Event) -> None:
    meta = _WHISPER_DOWNLOAD_CATALOG[model_id]
    filename = meta["filename"]
    models_dir = os.path.abspath(get_whisper_models_dir())
    os.makedirs(models_dir, exist_ok=True)
    final_path = os.path.join(models_dir, filename)
    part_path = os.path.join(models_dir, f"{filename}.part")

    candidates = _resolve_whisper_download_urls(filename, mirror)
    last_error = "下载失败"

    for source_name, url in candidates:
        if cancel_event.is_set():
            break
        try:
            with _whisper_dl_lock:
                job = _whisper_dl_jobs.get(model_id)
                if job:
                    job["source"] = source_name
                    job["error"] = None
                    job["downloaded_bytes"] = 0
                    job["percent"] = 0.0
                    job["speed_bps"] = 0.0

            with requests.get(
                url,
                stream=True,
                timeout=(12, 30),
                headers={"User-Agent": "SnapClone/1.0"},
            ) as resp:
                resp.raise_for_status()
                header_len = int(resp.headers.get("Content-Length") or 0)
                total_bytes = header_len if header_len > 0 else meta["approx_mb"] * 1024 * 1024
                with _whisper_dl_lock:
                    job = _whisper_dl_jobs.get(model_id)
                    if job:
                        job["total_bytes"] = total_bytes

                downloaded = 0
                started_at = time.monotonic()
                with open(part_path, "wb") as fh:
                    for chunk in resp.iter_content(chunk_size=262144):
                        if cancel_event.is_set():
                            raise InterruptedError("cancelled")
                        if not chunk:
                            continue
                        fh.write(chunk)
                        downloaded += len(chunk)
                        elapsed = max(0.05, time.monotonic() - started_at)
                        speed_bps = downloaded / elapsed
                        pct = min(99.9, round((downloaded / total_bytes) * 100, 1)) if total_bytes > 0 else 0.0
                        with _whisper_dl_lock:
                            job = _whisper_dl_jobs.get(model_id)
                            if job:
                                job["downloaded_bytes"] = downloaded
                                job["total_bytes"] = total_bytes
                                job["percent"] = pct
                                job["speed_bps"] = round(speed_bps, 1)

                if header_len > 0 and downloaded < header_len:
                    raise IOError(f"文件未完整下载 ({downloaded}/{header_len})")

                os.replace(part_path, final_path)
                with _whisper_dl_lock:
                    job = _whisper_dl_jobs.get(model_id)
                    if job:
                        job["status"] = "completed"
                        job["downloaded_bytes"] = downloaded
                        job["total_bytes"] = max(downloaded, total_bytes)
                        job["percent"] = 100.0
                        job["error"] = None
                return
        except InterruptedError:
            try:
                if os.path.exists(part_path):
                    os.remove(part_path)
            except OSError:
                pass
            with _whisper_dl_lock:
                job = _whisper_dl_jobs.get(model_id)
                if job:
                    job["status"] = "cancelled"
                    job["speed_bps"] = 0.0
                    job["error"] = None
            return
        except Exception as exc:
            last_error = f"[{source_name}] {exc}"
            try:
                if os.path.exists(part_path):
                    os.remove(part_path)
            except OSError:
                pass

    with _whisper_dl_lock:
        job = _whisper_dl_jobs.get(model_id)
        if job:
            job["status"] = "cancelled" if cancel_event.is_set() else "error"
            job["speed_bps"] = 0.0
            job["error"] = None if cancel_event.is_set() else last_error


@app.get("/api/subtitles/asr-status")
def get_subtitle_asr_status():
    """Return live local/cloud speech recognition backend status for desktop re-check."""
    return _asr_payload_fields(detect_asr_backends())


@app.get("/api/subtitles/whisper-models/status")
def get_whisper_models_download_status():
    """Return live download progress jobs and current detected ASR models."""
    return {
        "jobs": _snapshot_whisper_jobs(),
        "asr": _asr_payload_fields(detect_asr_backends()),
    }


@app.post("/api/subtitles/whisper-models/download")
def start_whisper_model_download(request: WhisperModelDownloadRequest):
    """Download a whitelisted Whisper GGML model directly into the app's models directory."""
    model_id = (request.model_id or "").strip()
    meta = _WHISPER_DOWNLOAD_CATALOG.get(model_id)
    if not meta:
        raise HTTPException(status_code=400, detail=f"不支持的内置模型 ID: {model_id}")

    existing = {m["id"] for m in _list_whisper_models()}
    if model_id in existing:
        with _whisper_dl_lock:
            _whisper_dl_jobs[model_id] = {
                "model_id": model_id,
                "filename": meta["filename"],
                "status": "completed",
                "downloaded_bytes": meta["approx_mb"] * 1024 * 1024,
                "total_bytes": meta["approx_mb"] * 1024 * 1024,
                "percent": 100.0,
                "speed_bps": 0.0,
                "source": "local",
                "error": None,
                "cancel_event": threading.Event(),
            }
        return {
            "status": "already_installed",
            "job": _serialize_whisper_job(_whisper_dl_jobs[model_id]),
            "asr": _asr_payload_fields(detect_asr_backends()),
        }

    with _whisper_dl_lock:
        current = _whisper_dl_jobs.get(model_id)
        if current and current.get("status") == "downloading":
            return {
                "status": "downloading",
                "job": _serialize_whisper_job(current),
                "asr": _asr_payload_fields(detect_asr_backends()),
            }
        cancel_event = threading.Event()
        job = {
            "model_id": model_id,
            "filename": meta["filename"],
            "status": "downloading",
            "downloaded_bytes": 0,
            "total_bytes": meta["approx_mb"] * 1024 * 1024,
            "percent": 0.0,
            "speed_bps": 0.0,
            "source": "hf-mirror" if request.mirror != "huggingface" else "huggingface",
            "error": None,
            "cancel_event": cancel_event,
        }
        _whisper_dl_jobs[model_id] = job

    worker = threading.Thread(
        target=_run_whisper_model_download,
        args=(model_id, request.mirror, cancel_event),
        daemon=True,
    )
    worker.start()
    return {
        "status": "started",
        "job": _serialize_whisper_job(job),
    }


@app.post("/api/subtitles/whisper-models/cancel")
def cancel_whisper_model_download(request: WhisperModelCancelRequest):
    """Cancel an in-flight built-in Whisper model download."""
    model_id = (request.model_id or "").strip()
    with _whisper_dl_lock:
        job = _whisper_dl_jobs.get(model_id)
        if not job:
            return {"status": "idle"}
        if job.get("cancel_event"):
            job["cancel_event"].set()
        if job.get("status") == "downloading":
            job["status"] = "cancelled"
        return {"status": job["status"], "job": _serialize_whisper_job(job)}


@app.post("/api/subtitles/content")
def get_subtitle_content(request: SubtitleContentRequest):
    try:
        parsed = fetch_subtitle_text(request.url, request.ext)
        return {"success": True, **parsed}
    except HTTPException:
        raise
    except Exception as e:
        payload = {"success": False, "error": str(e)}
        resp = getattr(e, "response", None)
        status_code = getattr(resp, "status_code", None)
        if isinstance(status_code, int):
            payload["status_code"] = status_code
        return payload


@app.post("/api/subtitles/transcribe")
def transcribe_subtitle_fallback(request: SubtitleTranscribeRequest):
    try:
        return transcribe_url_via_asr(
            url=request.url,
            lang=request.lang,
            groq_api_key=request.groq_api_key,
            asr_mode=request.asr_mode,
            whisper_model_id=request.whisper_model_id,
        )
    except HTTPException:
        raise
    except Exception as e:
        return {
            "success": False,
            "error": str(e),
            **_classify_youtube_web_error(request.url, e),
        }


@app.get("/api/subtitles/download")
def download_subtitle_file(url: str, ext: str = "vtt", title: str = "subtitles", fmt: str = "srt"):
    parsed = fetch_subtitle_text(url, ext)
    fmt_clean = (fmt or "srt").lower().strip()
    if fmt_clean == "txt":
        content = parsed["plain_text"]
        file_ext = ".txt"
        media_type = "text/plain; charset=utf-8"
    elif fmt_clean == "vtt":
        content = parsed["vtt_text"]
        file_ext = ".vtt"
        media_type = "text/vtt; charset=utf-8"
    else:
        content = parsed["srt_text"]
        file_ext = ".srt"
        media_type = "text/plain; charset=utf-8"
    download_name = build_download_name(title, file_ext)
    encoded_title = quote(download_name.encode("utf-8"))
    return Response(
        content=content.encode("utf-8"),
        media_type=media_type,
        headers={"Content-Disposition": f"attachment; filename*=UTF-8''{encoded_title}"},
    )


def remove_file(path: str):
    try:
        if os.path.exists(path):
            os.remove(path)
    except Exception:
        pass

def remove_dir(path: str):
    try:
        shutil.rmtree(path, ignore_errors=True)
    except Exception:
        pass

@app.get("/api/download")
def download_best_quality(
    url: str,
    background_tasks: BackgroundTasks,
    filename: Optional[str] = None,
    referer: Optional[str] = None,
):
    url = _strip_youtube_playlist_params(_validate_http_url(url))
    dl_dir = DOWNLOADS_DIR
    os.makedirs(dl_dir, exist_ok=True)
    file_id = str(uuid.uuid4())
    outtmpl = os.path.join(dl_dir, f"{file_id}.%(ext)s")

    def do_download(force_ffmpeg: bool = False, chunk_http: bool = False):
        ydl_opts = build_video_ydl_opts(
            download=True,
            outtmpl=outtmpl,
            force_ffmpeg=force_ffmpeg,
            chunk_http=chunk_http,
            referer=referer,
        )
        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            info = ydl.extract_info(url, download=True)
            downloaded_path = find_downloaded_media_file(dl_dir, file_id, info)
            if not downloaded_path:
                raise FileNotFoundError("Downloaded file not found")

            title = info.get('title') or info.get('id') or 'download'
            final_ext = os.path.splitext(downloaded_path)[1].lower()
            download_name = resolve_download_filename(filename, title, final_ext)
            encoded_title = quote(download_name.encode('utf-8'))
            media_type = guess_media_type(downloaded_path)

            background_tasks.add_task(remove_file, downloaded_path)
            return FileResponse(
                path=downloaded_path,
                media_type=media_type,
                headers={'Content-Disposition': f"attachment; filename*=UTF-8''{encoded_title}"}
            )

    try:
        return do_download(chunk_http=is_bilibili_url(url))
    except BaseException as e:
        # Catch SystemExit too: sandbox/guard hooks may raise it during
        # yt-dlp fragment cleanup, which would otherwise become a bare 500.
        if should_fallback_to_ffmpeg(url, e):
            cleanup_download_candidates(dl_dir, file_id)
            try:
                return do_download(force_ffmpeg=True)
            except BaseException as fallback_error:
                return {"success": False, "error": str(fallback_error)}
        return {"success": False, "error": str(e)}

# --- SINGLE-LINK ASYNC DOWNLOAD WITH REAL-TIME PROGRESS ---

single_download_results: Dict[str, Dict[str, Any]] = {}
_single_results_lock = threading.Lock()
SINGLE_RESULT_TTL_SECONDS = 600


class SingleDownloadStartRequest(BaseModel):
    url: str
    kind: str = "video"
    filename: Optional[str] = None
    referer: Optional[str] = None


def _cleanup_stale_single_results(now_ts: Optional[float] = None) -> None:
    now = now_ts if now_ts is not None else time.time()
    stale_paths: list[str] = []
    with _single_results_lock:
        expired_ids = [
            jid for jid, meta in single_download_results.items()
            if now - float(meta.get("created_at") or 0) > SINGLE_RESULT_TTL_SECONDS
        ]
        for jid in expired_ids:
            meta = single_download_results.pop(jid, None)
            if meta and meta.get("path"):
                stale_paths.append(meta["path"])
    for path in stale_paths:
        remove_file(path)


def run_single_media_download(
    job_id: str,
    url: str,
    kind: str = "video",
    filename: Optional[str] = None,
    referer: Optional[str] = None,
) -> None:
    dl_dir = DOWNLOADS_DIR
    os.makedirs(dl_dir, exist_ok=True)
    file_id = f"single_{job_id}"
    outtmpl = os.path.join(dl_dir, f"{file_id}.%(ext)s")
    seen_streams: list[str] = []

    def progress_hook(d: dict) -> None:
        entry = progress_data.get(job_id)
        if not entry:
            return
        st = d.get("status")
        if st == "downloading":
            stream_key = str(d.get("filename") or d.get("tmpfilename") or "main")
            if stream_key not in seen_streams:
                seen_streams.append(stream_key)
            stream_idx = seen_streams.index(stream_key)

            total = d.get("total_bytes") or d.get("total_bytes_estimate")
            downloaded = d.get("downloaded_bytes") or 0
            frag_count = d.get("fragment_count")
            frag_idx = d.get("fragment_index") or 0
            if total and total > 0:
                raw_pct = min(100.0, float(downloaded) / float(total) * 100.0)
            elif frag_count and frag_count > 0:
                raw_pct = min(100.0, float(frag_idx) / float(frag_count) * 100.0)
            else:
                raw_pct = 0.0

            if kind == "audio":
                mapped_pct = 3.0 + raw_pct * 0.85
            elif stream_idx == 0:
                mapped_pct = 3.0 + raw_pct * 0.79
            else:
                mapped_pct = 82.0 + raw_pct * 0.10

            prev_pct = float(entry.get("percent") or 0.0)
            entry.update({
                "status": "downloading",
                "phase": "downloading",
                "percent": max(prev_pct, round(mapped_pct, 1)),
            })
        elif st == "finished":
            prev_pct = float(entry.get("percent") or 0.0)
            floor_pct = 88.0 if kind == "audio" else (92.0 if len(seen_streams) > 1 else 84.0)
            entry.update({
                "status": "downloading",
                "phase": "downloading",
                "percent": max(prev_pct, floor_pct),
            })

    def pp_hook(d: dict) -> None:
        entry = progress_data.get(job_id)
        if not entry:
            return
        if d.get("status") in ("started", "processing"):
            pp_name = str(d.get("postprocessor") or "")
            phase = "transcoding" if (kind == "audio" or "Audio" in pp_name) else "merging"
            target_pct = 94.0 if phase == "transcoding" else 95.0
            prev_pct = float(entry.get("percent") or 0.0)
            entry.update({
                "status": "processing",
                "phase": phase,
                "percent": max(prev_pct, target_pct),
            })

    def do_download(force_ffmpeg: bool = False, chunk_http: bool = False) -> tuple[str, str, str]:
        if kind == "audio":
            ydl_opts = build_audio_ydl_opts(
                outtmpl=outtmpl,
                progress_hooks=[progress_hook],
                postprocessor_hooks=[pp_hook],
                force_ffmpeg=force_ffmpeg,
                chunk_http=chunk_http,
            )
        else:
            ydl_opts = build_video_ydl_opts(
                download=True,
                outtmpl=outtmpl,
                progress_hooks=[progress_hook],
                postprocessor_hooks=[pp_hook],
                force_ffmpeg=force_ffmpeg,
                chunk_http=chunk_http,
                referer=referer,
            )

        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            info = ydl.extract_info(url, download=True)
            if kind == "audio":
                mp3_candidate = os.path.join(dl_dir, f"{file_id}.mp3")
                downloaded_path = (
                    mp3_candidate
                    if os.path.exists(mp3_candidate)
                    else find_downloaded_media_file(dl_dir, file_id, info)
                )
                if not downloaded_path or not os.path.exists(downloaded_path):
                    raise FileNotFoundError("Extracted audio file not found")
                default_title = info.get("title") or info.get("id") or "audio"
                final_ext = os.path.splitext(downloaded_path)[1].lower() or ".mp3"
                download_name = resolve_download_filename(filename, default_title, final_ext)
                media_type = "audio/mpeg" if final_ext == ".mp3" else guess_media_type(downloaded_path)
            else:
                downloaded_path = find_downloaded_media_file(dl_dir, file_id, info)
                if not downloaded_path or not os.path.exists(downloaded_path):
                    raise FileNotFoundError("Downloaded file not found")
                default_title = info.get("title") or info.get("id") or "download"
                final_ext = os.path.splitext(downloaded_path)[1].lower()
                download_name = resolve_download_filename(filename, default_title, final_ext)
                media_type = guess_media_type(downloaded_path)

            return downloaded_path, download_name, media_type

    try:
        try:
            downloaded_path, download_name, media_type = do_download(chunk_http=is_bilibili_url(url))
        except BaseException as first_err:
            if not should_fallback_to_ffmpeg(url, first_err):
                raise
            cleanup_download_candidates(dl_dir, file_id)
            seen_streams.clear()
            downloaded_path, download_name, media_type = do_download(force_ffmpeg=True)

        with _single_results_lock:
            single_download_results[job_id] = {
                "path": downloaded_path,
                "download_name": download_name,
                "media_type": media_type,
                "created_at": time.time(),
            }
        progress_data[job_id] = {
            "status": "completed",
            "phase": "completed",
            "percent": 100,
            "kind": kind,
            "filename": download_name,
            "file_url": f"/api/single-download/result/{job_id}",
        }
    except BaseException as err:
        cleanup_download_candidates(dl_dir, file_id)
        err_msg = _clean_batch_error(err) if "_clean_batch_error" in globals() else str(err)
        if "exited with code 8" in err_msg and is_bilibili_url(url):
            err_msg = f"B 站 CDN 拒绝访问 (HTTP 403 / {err_msg})，可尝试导入有效 cookies.txt 或稍后重试"
        progress_data[job_id] = {
            "status": "error",
            "phase": "error",
            "percent": 0,
            "kind": kind,
            "msg": err_msg,
            **_classify_youtube_web_error(url, err_msg),
        }


@app.post("/api/single-download/start")
def start_single_download(payload: SingleDownloadStartRequest):
    _cleanup_stale_single_results()
    url = _strip_youtube_playlist_params(_validate_http_url(payload.url))
    kind = "audio" if str(payload.kind or "").lower() == "audio" else "video"
    job_id = str(uuid.uuid4())
    progress_data[job_id] = {
        "status": "preparing",
        "phase": "preparing",
        "percent": 0,
        "kind": kind,
        "msg": "",
        "file_url": None,
    }
    worker = threading.Thread(
        target=run_single_media_download,
        args=(job_id, url, kind, payload.filename, payload.referer),
        daemon=True,
    )
    worker.start()
    return {"success": True, "job_id": job_id}


@app.get("/api/single-download/result/{job_id}")
def get_single_download_result(job_id: str, background_tasks: BackgroundTasks):
    with _single_results_lock:
        meta = single_download_results.pop(job_id, None)
    if not meta or not meta.get("path") or not os.path.exists(meta["path"]):
        raise HTTPException(status_code=404, detail="下载任务不存在或已过期，请重新点击下载")

    file_path = meta["path"]
    download_name = meta["download_name"]
    media_type = meta["media_type"]
    encoded_title = quote(download_name.encode("utf-8"))
    background_tasks.add_task(remove_file, file_path)
    return FileResponse(
        path=file_path,
        media_type=media_type,
        headers={"Content-Disposition": f"attachment; filename*=UTF-8''{encoded_title}"},
    )


# --- BATCH PROGRESS SSE LOGIC ---

def _cleanup_finished_progress(batch_id: str) -> None:
    entry = progress_data.get(batch_id)
    if entry and entry.get("status") in ("completed", "error", "cancelled"):
        progress_data.pop(batch_id, None)
        batch_cancel_events.pop(batch_id, None)


@app.get("/api/progress/{batch_id}")
async def get_progress(batch_id: str):
    async def event_generator():
        while True:
            data = progress_data.get(batch_id)
            if not data:
                yield f"data: {json.dumps({'status': 'not_found'})}\n\n"
                break

            snapshot = dict(data)
            yield f"data: {json.dumps(snapshot)}\n\n"

            if snapshot.get("status") in ("completed", "error", "cancelled"):
                # Close immediately after yielding terminal status so the browser sees HTTP 200 EOF
                # cleanly instead of aborting an idle keep-open chunked stream (net::ERR_ABORTED).
                try:
                    asyncio.get_running_loop().call_later(5.0, _cleanup_finished_progress, batch_id)
                except RuntimeError:
                    _cleanup_finished_progress(batch_id)
                break
            await asyncio.sleep(0.35)  # Update frequency

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache, no-transform",
            "X-Accel-Buffering": "no",
        },
    )


@app.post("/api/batch-cancel/{batch_id}")
def cancel_batch_job(batch_id: str):
    cancel_ev = batch_cancel_events.get(batch_id)
    entry = progress_data.get(batch_id)
    if not cancel_ev or not entry:
        return {"success": False, "error": "Batch task not found or already finished"}
    cancel_ev.set()
    entry["cancelled"] = True
    if entry.get("status") in ("preparing", "downloading"):
        entry["msg"] = "Cancelling batch task..."
    return {"success": True, "batch_id": batch_id}


@app.post("/api/batch-videos")
async def start_batch_videos(background_tasks: BackgroundTasks, file: UploadFile = File(...)):
    content = await file.read()
    urls = [line.strip() for line in content.decode('utf-8', errors='ignore').splitlines() if line.strip()]
    if not urls:
        return {"success": False, "error": "No URLs found"}

    batch_id = str(uuid.uuid4())
    batch_cancel_events[batch_id] = threading.Event()
    progress_data[batch_id] = {
        "status": "preparing", "percent": 0, "speed": "0 KB/s", "eta": "--:--",
        "current_item": 0, "total": len(urls), "succeeded": 0, "failed": 0,
        "failures": [], "cancelled": False, "msg": "Initializing...", "zip_url": None
    }

    background_tasks.add_task(run_batch_video_download, batch_id, urls)
    return {"success": True, "batch_id": batch_id}


def run_batch_video_download(batch_id: str, urls: list):
    dl_dir = DOWNLOADS_DIR
    os.makedirs(dl_dir, exist_ok=True)
    batch_dir = os.path.join(dl_dir, f"batch_{batch_id}")
    os.makedirs(batch_dir, exist_ok=True)
    zip_path = os.path.join(dl_dir, f"videos_{batch_id}.zip")
    cancel_ev = batch_cancel_events.setdefault(batch_id, threading.Event())
    failures: list[dict] = []
    succeeded = 0

    def progress_hook(d):
        if cancel_ev.is_set():
            raise BatchCancelledError("Batch cancelled by user")
        if d['status'] == 'downloading':
            downloaded = d.get('downloaded_bytes', 0)
            total = d.get('total_bytes') or d.get('total_bytes_estimate')
            video_percent = (downloaded / total * 100) if total else 0

            current_idx = progress_data[batch_id]['current_item']
            total_urls = len(urls)
            overall_percent = ((current_idx - 1) / total_urls * 100) + (video_percent / total_urls)

            def clean_str(s):
                if not s:
                    return ""
                return re.compile(r'\x1B(?:[@-Z\\-_]|\[[0-?]*[ -/]*[@-~])').sub('', s).strip()

            progress_data[batch_id].update({
                "status": "downloading",
                "percent": max(progress_data[batch_id].get("percent", 0), round(overall_percent, 1)),
                "speed": clean_str(d.get('_speed_str', 'N/A')),
                "eta": clean_str(d.get('_eta_str', '--:--')),
                "msg": f"Downloading video {current_idx}/{total_urls}"
            })

    try:
        for index, url in enumerate(urls):
            if cancel_ev.is_set():
                break
            progress_data[batch_id]['current_item'] = index + 1
            progress_data[batch_id]['msg'] = f"Processing {index+1}/{len(urls)}..."
            item_opts = build_video_ydl_opts(
                download=True,
                outtmpl=os.path.join(batch_dir, '%(title)s_%(id)s.%(ext)s'),
                progress_hooks=[progress_hook],
                restrict_filenames=True,
                chunk_http=is_bilibili_url(url),
            )
            try:
                with yt_dlp.YoutubeDL(item_opts) as ydl:
                    ydl.download([url])
                succeeded += 1
            except BatchCancelledError:
                break
            except BaseException as e:
                if cancel_ev.is_set():
                    break
                if should_fallback_to_ffmpeg(url, e):
                    progress_data[batch_id]['msg'] = (
                        f"Downloading video {index+1}/{len(urls)} (compatibility mode)"
                    )
                    try:
                        fallback_opts = build_video_ydl_opts(
                            download=True,
                            outtmpl=os.path.join(batch_dir, '%(title)s_%(id)s.%(ext)s'),
                            progress_hooks=[progress_hook],
                            restrict_filenames=True,
                            force_ffmpeg=True,
                        )
                        with yt_dlp.YoutubeDL(fallback_opts) as ydl:
                            ydl.download([url])
                        succeeded += 1
                    except BatchCancelledError:
                        break
                    except BaseException as fb_err:
                        failures.append({"index": index + 1, "url": url, "error": _clean_batch_error(fb_err)})
                else:
                    failures.append({"index": index + 1, "url": url, "error": _clean_batch_error(e)})

            progress_data[batch_id].update({
                "succeeded": succeeded,
                "failed": len(failures),
                "failures": failures,
            })

        if cancel_ev.is_set():
            remove_dir(batch_dir)
            remove_file(zip_path)
            progress_data[batch_id].update({
                "status": "cancelled",
                "succeeded": succeeded,
                "failed": len(failures),
                "failures": failures,
                "zip_url": None,
                "msg": "Batch cancelled by user",
            })
            return

        files_to_zip = []
        for root, _, files in os.walk(batch_dir):
            for f in files:
                if not is_temp_download_file(f):
                    files_to_zip.append((os.path.join(root, f), f))

        if files_to_zip:
            progress_data[batch_id]['status'] = 'zipping'
            progress_data[batch_id]['msg'] = 'Packing files into ZIP...'
            with zipfile.ZipFile(zip_path, 'w', zipfile.ZIP_DEFLATED, compresslevel=1) as zipf:
                for full_p, arc_name in files_to_zip:
                    zipf.write(full_p, arc_name)
            zip_url = f"/api/batch-result/{batch_id}"
        else:
            zip_url = None

        remove_dir(batch_dir)
        progress_data[batch_id].update({
            "status": "completed",
            "percent": 100,
            "succeeded": succeeded,
            "failed": len(failures),
            "failures": failures,
            "msg": "All tasks finished!" if not failures else f"Completed with {len(failures)} failed",
            "zip_url": zip_url,
        })
    except Exception as e:
        progress_data[batch_id].update({
            "status": "error",
            "succeeded": succeeded,
            "failed": len(failures),
            "failures": failures,
            "msg": str(e),
        })
        remove_dir(batch_dir)


@app.get("/api/batch-result/{batch_id}")
def get_batch_result(batch_id: str, background_tasks: BackgroundTasks):
    zip_path_v = os.path.join(DOWNLOADS_DIR, f"videos_{batch_id}.zip")
    zip_path_t = os.path.join(DOWNLOADS_DIR, f"thumbnails_{batch_id}.zip")
    zip_path = zip_path_v if os.path.exists(zip_path_v) else zip_path_t

    if os.path.exists(zip_path):
        background_tasks.add_task(remove_file, zip_path)
        return FileResponse(zip_path, media_type="application/zip", filename="batch_download.zip")
    raise HTTPException(status_code=404, detail="File not found")


@app.post("/api/batch-thumbnails")
async def start_batch_thumbnails(background_tasks: BackgroundTasks, file: UploadFile = File(...)):
    content = await file.read()
    urls = [line.strip() for line in content.decode('utf-8', errors='ignore').splitlines() if line.strip()]
    if not urls:
        return {"success": False, "error": "No URLs found"}

    batch_id = str(uuid.uuid4())
    batch_cancel_events[batch_id] = threading.Event()
    progress_data[batch_id] = {
        "status": "preparing", "percent": 0, "speed": "N/A", "eta": "--:--",
        "current_item": 0, "total": len(urls), "succeeded": 0, "failed": 0,
        "failures": [], "cancelled": False, "msg": "Initializing...", "zip_url": None
    }

    background_tasks.add_task(run_batch_thumbnail_download, batch_id, urls)
    return {"success": True, "batch_id": batch_id}


def run_batch_thumbnail_download(batch_id: str, urls: list):
    dl_dir = DOWNLOADS_DIR
    os.makedirs(dl_dir, exist_ok=True)
    zip_path = os.path.join(dl_dir, f"thumbnails_{batch_id}.zip")
    cancel_ev = batch_cancel_events.setdefault(batch_id, threading.Event())
    total_urls = len(urls)
    failures: list[dict] = []
    succeeded = 0

    try:
        ydl_opts = {'quiet': True, 'extract_flat': False}
        ydl_opts.update(get_ytdlp_cookie_opts())
        with zipfile.ZipFile(zip_path, 'w') as zipf:
            with yt_dlp.YoutubeDL(ydl_opts) as ydl:
                for index, url in enumerate(urls):
                    if cancel_ev.is_set():
                        break
                    current_idx = index + 1
                    progress_data[batch_id].update({
                        "status": "downloading",
                        "current_item": current_idx,
                        "percent": round((index / total_urls) * 100, 1),
                        "msg": f"Fetching thumbnail {current_idx}/{total_urls}..."
                    })
                    try:
                        info = ydl.extract_info(url, download=False)
                        thumb_url = pick_best_thumbnail_url(info, url)
                        if not thumb_url:
                            failures.append({"index": current_idx, "url": url, "error": "No thumbnail URL found"})
                        else:
                            resp = requests.get(thumb_url, timeout=10)
                            if resp.status_code == 200 and resp.content:
                                ext = thumb_url.split('.')[-1]
                                if len(ext) > 4 or '?' in ext:
                                    ext = 'jpg'
                                safe_title = "".join(x for x in (info.get('title') or 'thumb') if x.isalnum() or x in " -_") or 'thumb'
                                zipf.writestr(f"{safe_title}_{index}.{ext}", resp.content)
                                succeeded += 1
                            else:
                                failures.append({"index": current_idx, "url": url, "error": f"HTTP {resp.status_code}"})
                    except Exception as e:
                        failures.append({"index": current_idx, "url": url, "error": _clean_batch_error(e)})

                    progress_data[batch_id].update({
                        "succeeded": succeeded,
                        "failed": len(failures),
                        "failures": failures,
                    })

        if cancel_ev.is_set():
            remove_file(zip_path)
            progress_data[batch_id].update({
                "status": "cancelled",
                "succeeded": succeeded,
                "failed": len(failures),
                "failures": failures,
                "zip_url": None,
                "msg": "Batch cancelled by user",
            })
            return

        if succeeded == 0:
            remove_file(zip_path)
            zip_url = None
        else:
            zip_url = f"/api/batch-result/{batch_id}"

        progress_data[batch_id].update({
            "status": "completed",
            "percent": 100,
            "succeeded": succeeded,
            "failed": len(failures),
            "failures": failures,
            "msg": "All thumbnails finished!" if not failures else f"Completed with {len(failures)} failed",
            "zip_url": zip_url,
        })
    except Exception as e:
        remove_file(zip_path)
        progress_data[batch_id].update({
            "status": "error",
            "succeeded": succeeded,
            "failed": len(failures),
            "failures": failures,
            "msg": str(e),
        })


# ==============================================================================
# DESKTOP APP BACKEND & COMPATIBILITY ALIASES
# ==============================================================================


@app.post("/api/convert/mp3")
async def convert_video_to_mp3_alias(
    request: Request,
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
):
    """Alias for /api/convert-mp3 used by desktop UI."""
    return await convert_video_to_mp3(request=request, background_tasks=background_tasks, file=file)


@app.get("/api/convert/mp3-url")
def download_audio_mp3_get_alias(url: str, background_tasks: BackgroundTasks):
    """GET alias for /api/download-audio used by desktop UI."""
    return download_audio_mp3(url=url, background_tasks=background_tasks)


@app.post("/api/convert/mp3-url")
def download_audio_mp3_post_alias(request: URLRequest, background_tasks: BackgroundTasks):
    """POST alias for /api/download-audio accepting JSON {url}."""
    return download_audio_mp3(url=request.url, background_tasks=background_tasks)


_VALID_AUTO_DOWNLOAD = ("on", "off", "all", "video", "audio", "cover")
_VALID_DEFAULT_FORMATS = ("keep", "best", "height:1080", "height:720", "audio:mp3", "cover:image")
_LEGACY_AUTO_DL_TO_FORMAT = {
    "cover": "cover:image",
    "audio": "audio:mp3",
    "video": "best",
    "all": "keep",
    "off": "keep",
}
_VALID_THEMES = ("light", "dark")
_VALID_LANGS = ("zh", "en")

_IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp", ".gif", ".bmp", ".avif", ".svg", ".ico"}
_AUDIO_EXTS = {".mp3", ".m4a", ".wav", ".flac", ".aac", ".ogg", ".opus", ".wma"}
_VIDEO_EXTS = {".mp4", ".webm", ".mkv", ".mov", ".m4v", ".avi", ".flv", ".ts"}
_SUBTITLE_EXTS = {".srt", ".vtt", ".ass", ".ssa", ".lrc"}
_FILE_EXTS = {".zip", ".tar", ".gz", ".7z", ".rar", ".pdf", ".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx", ".dmg", ".exe", ".iso", ".apk", ".txt", ".json", ".csv"}

_desktop_settings_lock = threading.Lock()
_desktop_tasks_lock = threading.Lock()
_desktop_tasks: "OrderedDict[str, dict]" = OrderedDict()
_desktop_task_events: Dict[str, threading.Event] = {}
_desktop_history_loaded_dir: Optional[str] = None
_DESKTOP_HISTORY_MAX_ITEMS = 100
_desktop_concurrency_cond = threading.Condition()
_desktop_active_slots = 0
_desktop_executor = concurrent.futures.ThreadPoolExecutor(max_workers=12, thread_name_prefix="snapclone-dl")
_ANSI_ESCAPE_RE = re.compile(r"\x1B(?:[@-Z\\-_]|\[[0-?]*[ -/]*[@-~])")

RATE_SENSITIVE_COOLDOWN_SECONDS = 1.8
_PLATFORM_PACE_LOCKS: Dict[str, threading.Lock] = {
    "instagram.com": threading.Lock(),
    "threads.com": threading.Lock(),
    "tiktok.com": threading.Lock(),
}
_PLATFORM_LAST_TS: Dict[str, float] = {}
_PLATFORM_TS_LOCK = threading.Lock()


def _detect_rate_sensitive_platform(url: str) -> str:
    try:
        host = (urlparse(url).hostname or "").lower()
    except Exception:
        host = ""
    if not host:
        return ""
    if host == "threads.net" or host.endswith(".threads.net") or host == "threads.com" or host.endswith(".threads.com"):
        return "threads.com"
    for dom in ("instagram.com", "tiktok.com"):
        if host == dom or host.endswith(f".{dom}"):
            return dom
    return ""


@contextmanager
def _paced_platform_guard(
    url: str,
    cancel_event: Optional[threading.Event] = None,
    min_interval: float = RATE_SENSITIVE_COOLDOWN_SECONDS,
):
    """Serialize & pace requests to rate-sensitive platforms (Instagram/Threads/TikTok) to prevent batch bursts."""
    platform_key = _detect_rate_sensitive_platform(url)
    lock = _PLATFORM_PACE_LOCKS.get(platform_key)
    if not lock:
        yield
        return

    acquired = False
    try:
        while not acquired:
            if cancel_event and cancel_event.is_set():
                raise _DesktopDownloadCancelled("Cancelled by user")
            acquired = lock.acquire(timeout=0.3)

        if min_interval > 0:
            with _PLATFORM_TS_LOCK:
                last_ts = _PLATFORM_LAST_TS.get(platform_key, 0.0)
            wait_s = min_interval - (time.monotonic() - last_ts)
            if wait_s > 0:
                if cancel_event:
                    if cancel_event.wait(wait_s):
                        raise _DesktopDownloadCancelled("Cancelled by user")
                else:
                    time.sleep(wait_s)
        yield
    finally:
        if acquired:
            with _PLATFORM_TS_LOCK:
                _PLATFORM_LAST_TS[platform_key] = time.monotonic()
            lock.release()


def _is_transient_rate_limit_error(exc: BaseException) -> bool:
    low = str(exc or "").lower()
    indicators = (
        "empty media response",
        "please wait a few minutes",
        "too many requests",
        "http error 429",
        "rate limit",
        "ratelimit",
    )
    return any(tok in low for tok in indicators)


def _has_cookies_for_domain(domain: str) -> bool:
    target = (domain or "").strip().lower()
    if not target:
        return False
    return any(d == target or d.endswith(f".{target}") for d in cookie_file_domains())


def _format_rate_limit_guidance(url: str, exc: BaseException) -> str:
    raw = str(exc or "").strip()
    platform_key = _detect_rate_sensitive_platform(url)
    if not platform_key or not _is_transient_rate_limit_error(exc):
        return raw
    platform_names = {
        "instagram.com": "Instagram",
        "threads.com": "Threads",
        "tiktok.com": "TikTok",
    }
    pname = platform_names.get(platform_key, platform_key)
    has_cookie = _has_cookies_for_domain(platform_key)
    if not has_cookie:
        return (
            f"{pname} 触发访问风控或请求过快（已自动排队并重试仍失败，且桌面端暂未导入 {platform_key} 登录 Cookies）。"
            f"建议在浏览器登录 {pname} 后通过扩展同步 Cookies，再点击右侧按钮重试（原错误：{raw}）"
        )
    return (
        f"{pname} 触发频率限制或返回空响应（已自动排队并重试仍失败），建议稍等几秒后点击右侧按钮重试，或刷新同步 {pname} Cookies（原错误：{raw}）"
    )


def _extract_info_with_rate_pacing(
    ydl_opts: dict,
    url: str,
    *,
    download: bool,
    cancel_event: Optional[threading.Event] = None,
    min_interval: float = RATE_SENSITIVE_COOLDOWN_SECONDS,
    retry_delay: float = 3.2,
    before_retry=None,
) -> dict:
    for attempt in (0, 1):
        try:
            with _paced_platform_guard(url, cancel_event=cancel_event, min_interval=min_interval):
                with yt_dlp.YoutubeDL(ydl_opts) as ydl:
                    return ydl.extract_info(url, download=download)
        except _DesktopDownloadCancelled:
            raise
        except Exception as exc:
            if attempt == 0 and _detect_rate_sensitive_platform(url) and _is_transient_rate_limit_error(exc):
                if cancel_event:
                    if cancel_event.wait(retry_delay):
                        raise _DesktopDownloadCancelled("Cancelled by user")
                else:
                    time.sleep(retry_delay)
                if callable(before_retry):
                    before_retry()
                continue
            raise
    raise RuntimeError("Unexpected retry exit")


def _count_active_desktop_tasks() -> int:
    with _desktop_tasks_lock:
        return sum(
            1
            for t in _desktop_tasks.values()
            if t.get("status") in ("queued", "downloading", "processing", "merging")
        )


desktop_updater = DesktopUpdater(
    data_dir=DATA_DIR,
    cloud_check=is_cloud_deployment,
    active_tasks_check=_count_active_desktop_tasks,
)


@app.on_event("startup")
def _start_desktop_updater_on_startup() -> None:
    desktop_updater.start_background_loop()


class _DesktopDownloadCancelled(Exception):
    """Raised inside progress hooks or stream loops when a task is cancelled."""


def _default_save_dir() -> str:
    return os.path.abspath(os.path.expanduser("~/Downloads"))


_MIN_CONCURRENT_DOWNLOADS = 1
_MAX_CONCURRENT_DOWNLOADS = 6
_DEFAULT_CONCURRENT_DOWNLOADS = 3
_VALID_PROXY_SCHEMES = ("http", "https", "socks4", "socks4a", "socks5", "socks5h")


def _default_desktop_settings() -> dict:
    return {
        "save_dir": _default_save_dir(),
        "auto_download": "on",
        "default_format": "keep",
        "theme": "light",
        "theme_explicit": False,
        "lang": "zh",
        "max_concurrent": _DEFAULT_CONCURRENT_DOWNLOADS,
        "proxy_url": "",
        "desktop_notify": "on",
    }


def _normalize_max_concurrent(val: Any) -> Optional[int]:
    if isinstance(val, bool):
        return None
    try:
        num = int(str(val).strip())
    except (TypeError, ValueError):
        return None
    if _MIN_CONCURRENT_DOWNLOADS <= num <= _MAX_CONCURRENT_DOWNLOADS:
        return num
    return None


def _normalize_proxy_url(val: Any) -> Optional[str]:
    if val is None:
        return None
    raw = str(val).strip()
    if not raw:
        return ""
    if any(ch.isspace() for ch in raw):
        return None
    if "://" not in raw:
        raw = f"http://{raw}"
    try:
        parsed = urlparse(raw)
    except ValueError:
        return None
    if parsed.scheme.lower() not in _VALID_PROXY_SCHEMES or not parsed.netloc:
        return None
    return raw


def _get_effective_proxy_url() -> str:
    if is_cloud_deployment():
        return ""
    try:
        return str(_load_desktop_settings().get("proxy_url") or "").strip()
    except Exception:
        return ""


def _get_requests_proxies() -> Optional[dict[str, str]]:
    proxy_url = _get_effective_proxy_url()
    if not proxy_url:
        return None
    return {"http": proxy_url, "https": proxy_url}


def _get_max_concurrent_limit() -> int:
    try:
        val = int(_load_desktop_settings().get("max_concurrent") or _DEFAULT_CONCURRENT_DOWNLOADS)
        return max(_MIN_CONCURRENT_DOWNLOADS, min(_MAX_CONCURRENT_DOWNLOADS, val))
    except Exception:
        return _DEFAULT_CONCURRENT_DOWNLOADS


def _normalize_auto_download_flag(val: Any) -> Optional[str]:
    if isinstance(val, bool):
        return "on" if val else "off"
    if isinstance(val, str):
        low = val.strip().lower()
        if low in ("true", "1", "yes"):
            return "on"
        if low in ("false", "0", "no"):
            return "off"
        if low in _VALID_AUTO_DOWNLOAD:
            return "off" if low == "off" else "on"
    return None


def _desktop_settings_path() -> str:
    return os.path.join(DATA_DIR, "desktop_settings.json")


def _load_desktop_settings() -> dict:
    defaults = _default_desktop_settings()
    path = _desktop_settings_path()
    with _desktop_settings_lock:
        if not os.path.isfile(path):
            return dict(defaults)
        try:
            with open(path, "r", encoding="utf-8") as fh:
                raw = json.load(fh)
            if not isinstance(raw, dict):
                return dict(defaults)
        except Exception:
            return dict(defaults)

    merged = dict(defaults)
    save_dir = raw.get("save_dir")
    if isinstance(save_dir, str) and save_dir.strip():
        candidate_dir = os.path.abspath(os.path.expanduser(save_dir.strip()))
        if os.path.isdir(candidate_dir):
            merged["save_dir"] = candidate_dir
    raw_auto = raw.get("auto_download")
    normalized_auto = _normalize_auto_download_flag(raw_auto)
    if normalized_auto is not None:
        merged["auto_download"] = normalized_auto
    raw_fmt = raw.get("default_format")
    if isinstance(raw_fmt, str) and raw_fmt.strip().lower() in _VALID_DEFAULT_FORMATS:
        merged["default_format"] = raw_fmt.strip().lower()
    elif isinstance(raw_auto, str) and raw_auto.strip().lower() in _LEGACY_AUTO_DL_TO_FORMAT:
        merged["default_format"] = _LEGACY_AUTO_DL_TO_FORMAT[raw_auto.strip().lower()]
    if raw.get("theme") in _VALID_THEMES:
        merged["theme"] = raw["theme"]
    merged["theme_explicit"] = bool(raw.get("theme_explicit") is True)
    if raw.get("lang") in _VALID_LANGS:
        merged["lang"] = raw["lang"]
    mc = _normalize_max_concurrent(raw.get("max_concurrent"))
    if mc is not None:
        merged["max_concurrent"] = mc
    px = _normalize_proxy_url(raw.get("proxy_url"))
    if px is not None:
        merged["proxy_url"] = px
    norm_notify = _normalize_auto_download_flag(raw.get("desktop_notify"))
    if norm_notify is not None:
        merged["desktop_notify"] = norm_notify
    return merged


def _save_desktop_settings(updates: dict) -> dict:
    max_concurrent_changed = False
    with _desktop_settings_lock:
        path = _desktop_settings_path()
        current = _default_desktop_settings()
        if os.path.isfile(path):
            try:
                with open(path, "r", encoding="utf-8") as fh:
                    raw = json.load(fh)
                if isinstance(raw, dict):
                    for key in ("save_dir", "auto_download", "default_format", "theme", "theme_explicit", "lang", "max_concurrent", "proxy_url", "desktop_notify"):
                        if key in raw:
                            current[key] = raw[key]
                    current["theme_explicit"] = bool(current.get("theme_explicit") is True)
                    saved_dir = current.get("save_dir")
                    if not isinstance(saved_dir, str) or not saved_dir.strip() or not os.path.isdir(os.path.abspath(os.path.expanduser(saved_dir.strip()))):
                        current["save_dir"] = defaults_dir = _default_save_dir()
                    else:
                        current["save_dir"] = os.path.abspath(os.path.expanduser(saved_dir.strip()))
                    if "default_format" not in raw and isinstance(raw.get("auto_download"), str):
                        legacy_key = raw["auto_download"].strip().lower()
                        if legacy_key in _LEGACY_AUTO_DL_TO_FORMAT:
                            current["default_format"] = _LEGACY_AUTO_DL_TO_FORMAT[legacy_key]
                    norm_existing = _normalize_auto_download_flag(current.get("auto_download"))
                    if norm_existing is not None:
                        current["auto_download"] = norm_existing
                    norm_notify = _normalize_auto_download_flag(current.get("desktop_notify"))
                    current["desktop_notify"] = norm_notify if norm_notify is not None else "on"
                    norm_mc = _normalize_max_concurrent(current.get("max_concurrent"))
                    current["max_concurrent"] = norm_mc if norm_mc is not None else _DEFAULT_CONCURRENT_DOWNLOADS
                    norm_px = _normalize_proxy_url(current.get("proxy_url"))
                    current["proxy_url"] = norm_px if norm_px is not None else ""
            except Exception:
                pass

        if "save_dir" in updates and updates["save_dir"] is not None:
            raw_dir = str(updates["save_dir"]).strip()
            if not raw_dir:
                raise HTTPException(status_code=400, detail="save_dir cannot be empty")
            expanded = os.path.abspath(os.path.expanduser(raw_dir))
            try:
                os.makedirs(expanded, exist_ok=True)
            except OSError as exc:
                raise HTTPException(status_code=400, detail=f"Invalid save_dir: {exc}")
            if not os.path.isdir(expanded):
                raise HTTPException(status_code=400, detail="save_dir is not a directory")
            current["save_dir"] = expanded

        if "auto_download" in updates and updates["auto_download"] is not None:
            norm_auto = _normalize_auto_download_flag(updates["auto_download"])
            if norm_auto is None:
                raise HTTPException(status_code=400, detail=f"Invalid auto_download: {updates['auto_download']}")
            current["auto_download"] = norm_auto

        if "default_format" in updates and updates["default_format"] is not None:
            fmt_val = str(updates["default_format"]).strip().lower()
            if fmt_val not in _VALID_DEFAULT_FORMATS:
                raise HTTPException(status_code=400, detail=f"Invalid default_format: {fmt_val}")
            current["default_format"] = fmt_val

        if "theme" in updates and updates["theme"] is not None:
            val = str(updates["theme"]).strip().lower()
            if val not in _VALID_THEMES:
                raise HTTPException(status_code=400, detail=f"Invalid theme: {val}")
            current["theme"] = val
            current["theme_explicit"] = True

        if "lang" in updates and updates["lang"] is not None:
            val = str(updates["lang"]).strip().lower()
            if val not in _VALID_LANGS:
                raise HTTPException(status_code=400, detail=f"Invalid lang: {val}")
            current["lang"] = val

        if "max_concurrent" in updates and updates["max_concurrent"] is not None:
            mc_val = _normalize_max_concurrent(updates["max_concurrent"])
            if mc_val is None:
                raise HTTPException(status_code=400, detail=f"Invalid max_concurrent (expected 1-6): {updates['max_concurrent']}")
            if mc_val != current.get("max_concurrent"):
                max_concurrent_changed = True
            current["max_concurrent"] = mc_val

        if "proxy_url" in updates and updates["proxy_url"] is not None:
            px_val = _normalize_proxy_url(updates["proxy_url"])
            if px_val is None:
                raise HTTPException(status_code=400, detail="Invalid proxy URL (use http://host:port or socks5://host:port)")
            current["proxy_url"] = px_val

        if "desktop_notify" in updates and updates["desktop_notify"] is not None:
            dn_val = _normalize_auto_download_flag(updates["desktop_notify"])
            if dn_val is None:
                raise HTTPException(status_code=400, detail=f"Invalid desktop_notify: {updates['desktop_notify']}")
            current["desktop_notify"] = dn_val

        os.makedirs(os.path.dirname(path), exist_ok=True)
        tmp_path = f"{path}.{uuid.uuid4().hex}.tmp"
        with open(tmp_path, "w", encoding="utf-8") as fh:
            json.dump(current, fh, ensure_ascii=False, indent=2)
        os.replace(tmp_path, path)
        result = dict(current)

    if max_concurrent_changed:
        with _desktop_concurrency_cond:
            _desktop_concurrency_cond.notify_all()
    return result


def _settings_response_payload(settings: dict) -> dict:
    ffmpeg_ready = bool(FFMPEG_BIN or shutil.which("ffmpeg"))
    return {
        "success": True,
        **settings,
        "ffmpeg_ready": ffmpeg_ready,
    }


class DesktopSettingsUpdate(BaseModel):
    save_dir: Optional[str] = None
    auto_download: Optional[Any] = None
    default_format: Optional[str] = None
    theme: Optional[str] = None
    lang: Optional[str] = None
    max_concurrent: Optional[Any] = None
    proxy_url: Optional[str] = None
    desktop_notify: Optional[Any] = None


@app.get("/api/desktop/settings")
def get_desktop_settings():
    return _settings_response_payload(_load_desktop_settings())


@app.post("/api/desktop/settings")
def update_desktop_settings(payload: DesktopSettingsUpdate):
    updated = _save_desktop_settings(payload.model_dump(exclude_none=True))
    return _settings_response_payload(updated)


@app.get("/api/desktop/update/status")
def desktop_update_status():
    return desktop_updater.get_status()


@app.post("/api/desktop/update/check")
def desktop_update_check(force: bool = False):
    if force:
        return desktop_updater.check_and_stage_sync(force=True)
    desktop_updater.trigger_check_async(force=False)
    return desktop_updater.get_status()


@app.post("/api/desktop/update/apply")
def desktop_update_apply():
    return desktop_updater.apply_update()


def _pick_native_folder(initial_dir: str) -> tuple[Optional[str], bool, Optional[str]]:
    """Open OS native folder chooser. Returns (chosen_path, cancelled, error)."""
    init_dir = os.path.abspath(os.path.expanduser(initial_dir)) if initial_dir else _default_save_dir()

    if sys.platform == "darwin" and shutil.which("osascript"):
        escaped = init_dir.replace("\\", "\\\\").replace('"', '\\"')
        if os.path.isdir(init_dir):
            script = f'POSIX path of (choose folder with prompt "Select SnapClone Download Folder" default location POSIX file "{escaped}")'
        else:
            script = 'POSIX path of (choose folder with prompt "Select SnapClone Download Folder")'
        try:
            proc = subprocess.run(["osascript", "-e", script], capture_output=True, text=True, timeout=180)
            if proc.returncode == 0:
                chosen = proc.stdout.strip().rstrip("/") or "/"
                return chosen, False, None
            err_text = (proc.stderr or "").strip()
            if "-128" in err_text or "User canceled" in err_text or "cancelled" in err_text.lower():
                return None, True, None
        except subprocess.TimeoutExpired:
            return None, True, None
        except Exception:
            pass

    if os.name == "nt":
        ps_exe = shutil.which("powershell") or shutil.which("pwsh")
        if ps_exe:
            ps_init = init_dir.replace("'", "''")
            ps_script = (
                "Add-Type -AssemblyName System.Windows.Forms; "
                "[System.Windows.Forms.Application]::EnableVisualStyles(); "
                "$dlg = New-Object System.Windows.Forms.FolderBrowserDialog; "
                "$dlg.Description = 'Select SnapClone Download Folder'; "
                f"if (Test-Path '{ps_init}') {{ $dlg.SelectedPath = '{ps_init}'; }} "
                "$res = $dlg.ShowDialog(); "
                "if ($res -eq [System.Windows.Forms.DialogResult]::OK) { Write-Output $dlg.SelectedPath }"
            )
            try:
                proc = subprocess.run(
                    [ps_exe, "-NoProfile", "-STA", "-Command", ps_script],
                    capture_output=True,
                    text=True,
                    timeout=180,
                )
                chosen = proc.stdout.strip()
                if chosen:
                    return chosen, False, None
                if proc.returncode == 0:
                    return None, True, None
            except subprocess.TimeoutExpired:
                return None, True, None
            except Exception:
                pass

    if sys.platform.startswith("linux"):
        for cmd in (
            ["zenity", "--file-selection", "--directory", "--title=Select SnapClone Download Folder"],
            ["kdialog", "--getexistingdirectory", init_dir if os.path.isdir(init_dir) else os.path.expanduser("~")],
        ):
            if shutil.which(cmd[0]):
                try:
                    proc = subprocess.run(cmd, capture_output=True, text=True, timeout=180)
                    if proc.returncode == 0 and proc.stdout.strip():
                        return proc.stdout.strip(), False, None
                    return None, True, None
                except Exception:
                    pass

    try:
        import tkinter as tk
        from tkinter import filedialog

        root = tk.Tk()
        root.withdraw()
        root.attributes("-topmost", True)
        chosen = filedialog.askdirectory(
            initialdir=init_dir if os.path.isdir(init_dir) else os.path.expanduser("~"),
            title="Select SnapClone Download Folder",
        )
        root.destroy()
        if chosen:
            return chosen, False, None
        return None, True, None
    except Exception as exc:
        return None, False, f"Native folder picker unavailable: {exc}"


@app.post("/api/desktop/choose-folder")
async def desktop_choose_folder(request: Request):
    current = _load_desktop_settings()
    supplied_path: Optional[str] = None
    try:
        body = await request.body()
        if body.strip():
            data = json.loads(body.decode("utf-8"))
            if isinstance(data, dict):
                raw_val = data.get("save_dir") or data.get("path")
                if raw_val is not None and str(raw_val).strip():
                    supplied_path = str(raw_val).strip()
    except json.JSONDecodeError:
        raise HTTPException(status_code=400, detail="Invalid JSON payload")

    if supplied_path is not None:
        updated = _save_desktop_settings({"save_dir": supplied_path})
        return {"success": True, "save_dir": updated["save_dir"]}

    chosen, cancelled, err_msg = _pick_native_folder(current["save_dir"])
    if cancelled:
        return {"success": False, "cancelled": True, "save_dir": current["save_dir"]}
    if err_msg or not chosen:
        raise HTTPException(status_code=500, detail=err_msg or "Failed to select folder")

    updated = _save_desktop_settings({"save_dir": chosen})
    return {"success": True, "save_dir": updated["save_dir"]}


def _open_os_path(target: str) -> None:
    """Open a local file or folder in Finder / Explorer / file manager."""
    try:
        if sys.platform == "darwin":
            cmd = ["open", "-R", target] if os.path.isfile(target) else ["open", target]
            subprocess.Popen(cmd)
        elif os.name == "nt":
            if os.path.isfile(target):
                subprocess.Popen(["explorer", f"/select,{os.path.normpath(target)}"])
            else:
                os.startfile(target)  # type: ignore[attr-defined]
        else:
            open_dir = os.path.dirname(target) if os.path.isfile(target) else target
            subprocess.Popen(["xdg-open", open_dir])
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to open path: {exc}")


@app.post("/api/desktop/open-folder")
async def desktop_open_folder(request: Request):
    settings = _load_desktop_settings()
    raw_target: Optional[str] = None
    try:
        body = await request.body()
        if body.strip():
            data = json.loads(body.decode("utf-8"))
            if isinstance(data, dict) and data.get("path"):
                raw_target = str(data["path"]).strip()
    except json.JSONDecodeError:
        raise HTTPException(status_code=400, detail="Invalid JSON payload")

    if not raw_target:
        target = settings["save_dir"]
        os.makedirs(target, exist_ok=True)
    else:
        target = os.path.abspath(os.path.expanduser(raw_target))
        if not os.path.exists(target):
            if target == settings["save_dir"]:
                os.makedirs(target, exist_ok=True)
            else:
                raise HTTPException(status_code=404, detail="Target path not found")

    _open_os_path(target)
    return {"success": True, "path": target}


@app.post("/api/desktop/open-whisper-folder")
def desktop_open_whisper_folder():
    """Ensure local Whisper models folder exists and reveal it in Finder/Explorer."""
    target = os.path.abspath(get_whisper_models_dir())
    os.makedirs(target, exist_ok=True)
    _open_os_path(target)
    return {"success": True, "path": target}


_FFMPEG_VERSION_CACHE: dict[str, str] = {}


def _get_ffmpeg_version(ffmpeg_bin: Optional[str]) -> str:
    if not ffmpeg_bin:
        return ""
    cached = _FFMPEG_VERSION_CACHE.get(ffmpeg_bin)
    if cached is not None:
        return cached
    version_str = ""
    try:
        proc = subprocess.run(
            [ffmpeg_bin, "-version"],
            capture_output=True,
            text=True,
            timeout=5,
        )
        first_line = (proc.stdout or proc.stderr or "").splitlines()[0] if (proc.stdout or proc.stderr) else ""
        m = re.search(r"ffmpeg\s+version\s+([^\s]+)", first_line, re.IGNORECASE)
        if m:
            version_str = m.group(1).strip()
    except Exception:
        version_str = ""
    _FFMPEG_VERSION_CACHE[ffmpeg_bin] = version_str
    return version_str


def _get_logs_dir() -> str:
    return os.path.abspath(os.path.join(DATA_DIR, "logs"))


def _build_diagnostics_payload() -> dict:
    ffmpeg_bin = FFMPEG_BIN or shutil.which("ffmpeg")
    ffmpeg_ver = _get_ffmpeg_version(ffmpeg_bin) if ffmpeg_bin else ""
    yt_dlp_ver = str(getattr(getattr(yt_dlp, "version", None), "__version__", "") or "unknown")
    logs_dir = _get_logs_dir()
    return {
        "success": True,
        "app_version": APP_VERSION,
        "github_repo": GITHUB_REPO,
        "issues_url": f"https://github.com/{GITHUB_REPO}/issues",
        "new_issue_url": f"https://github.com/{GITHUB_REPO}/issues/new",
        "releases_url": f"https://github.com/{GITHUB_REPO}/releases",
        "yt_dlp_version": yt_dlp_ver,
        "ffmpeg_ready": bool(ffmpeg_bin),
        "ffmpeg_version": ffmpeg_ver,
        "platform": f"{platform.system()} {platform.machine()}".strip(),
        "python_version": platform.python_version(),
        "data_dir": os.path.abspath(DATA_DIR),
        "logs_dir": logs_dir,
    }


@app.get("/api/desktop/diagnostics")
def desktop_diagnostics():
    return _build_diagnostics_payload()


@app.post("/api/desktop/open-logs-folder")
def desktop_open_logs_folder():
    """Ensure local logs directory exists, refresh diagnostics.txt, and reveal it."""
    diag = _build_diagnostics_payload()
    logs_dir = diag["logs_dir"]
    os.makedirs(logs_dir, exist_ok=True)
    diag_file = os.path.join(logs_dir, "diagnostics.txt")
    try:
        lines = [
            f"SnapClone Desktop v{diag['app_version']}",
            f"Timestamp: {time.strftime('%Y-%m-%d %H:%M:%S %Z')}",
            f"Platform: {diag['platform']}",
            f"Python: {diag['python_version']}",
            f"yt-dlp: {diag['yt_dlp_version']}",
            f"FFmpeg: {diag['ffmpeg_version'] or ('Ready' if diag['ffmpeg_ready'] else 'Not found')}",
            f"Data Dir: {diag['data_dir']}",
            f"Logs Dir: {logs_dir}",
            f"Issues: {diag['issues_url']}",
        ]
        with open(diag_file, "w", encoding="utf-8") as fh:
            fh.write("\n".join(lines) + "\n")
    except Exception:
        pass
    _open_os_path(logs_dir)
    return {"success": True, "path": logs_dir, "diagnostics_file": diag_file}


def _validate_http_url(url: str) -> str:
    """Ensure incoming media URLs use http:// or https:// with a non-empty host."""
    cleaned = (url or "").strip()
    try:
        parsed = urlparse(cleaned)
    except ValueError:
        raise HTTPException(status_code=400, detail="Only http:// and https:// URLs are supported")
    if parsed.scheme.lower() not in ("http", "https") or not parsed.netloc:
        raise HTTPException(status_code=400, detail="Only http:// and https:// URLs are supported")
    return cleaned


_YOUTUBE_PLAYLIST_STRIP_PARAMS = {"list", "index", "start_radio"}


def _is_youtube_host(host: str) -> bool:
    h = (host or "").strip().lower().split(":")[0]
    return (
        h == "youtu.be"
        or h.endswith(".youtu.be")
        or h == "youtube.com"
        or h.endswith(".youtube.com")
        or h == "youtube-nocookie.com"
        or h.endswith(".youtube-nocookie.com")
    )


def _detect_youtube_playlist_hint(url: str) -> Optional[dict]:
    """Return playlist metadata when a YouTube URL carries a non-empty `list=` parameter."""
    try:
        parsed = urlparse(url)
    except ValueError:
        return None
    if not _is_youtube_host(parsed.netloc):
        return None
    query_items = parse_qsl(parsed.query, keep_blank_values=True)
    list_id = next((val.strip() for key, val in query_items if key.lower() == "list" and val.strip()), "")
    if not list_id:
        return None
    lower_path = (parsed.path or "").lower()
    has_video_param = any(key.lower() == "v" and val.strip() for key, val in query_items)
    is_single_video = (not lower_path.startswith("/playlist")) and (
        has_video_param or (parsed.netloc or "").lower().split(":")[0].endswith("youtu.be")
    )
    return {
        "type": "youtube_playlist",
        "list_id": list_id,
        "playlist_url": f"https://www.youtube.com/playlist?list={quote(list_id, safe='')}",
        "is_single_video": bool(is_single_video),
    }


def _strip_youtube_playlist_params(url: str) -> str:
    """Strip `&list=`, `&index=`, `&start_radio=` from single-video YouTube URLs."""
    try:
        parsed = urlparse(url)
    except ValueError:
        return url
    if not _is_youtube_host(parsed.netloc):
        return url
    lower_path = (parsed.path or "").lower()
    query_items = parse_qsl(parsed.query, keep_blank_values=True)
    has_video_param = any(key.lower() == "v" and val.strip() for key, val in query_items)
    if lower_path.startswith("/playlist") and not has_video_param:
        return url
    filtered = [(k, v) for k, v in query_items if k.lower() not in _YOUTUBE_PLAYLIST_STRIP_PARAMS]
    if len(filtered) == len(query_items):
        return url
    return urlunparse(parsed._replace(query=urlencode(filtered, doseq=True)))


def _classify_youtube_web_error(url: str, raw_error: object) -> dict:
    """Classify YouTube web extraction/download errors and indicate whether desktop recovery applies."""
    try:
        parsed = urlparse(str(url or "").strip())
    except ValueError:
        return {"error_code": None, "suggest_desktop": False}
    if not _is_youtube_host(parsed.netloc):
        return {"error_code": None, "suggest_desktop": False}

    low = str(raw_error or "").strip().lower()
    if any(tok in low for tok in ("is not a valid url", "only http:// and https:// urls are supported")):
        return {"error_code": None, "suggest_desktop": False}

    if any(
        tok in low
        for tok in (
            "video unavailable",
            "this video is unavailable",
            "private video",
            "this video is private",
            "video has been removed",
            "has been terminated",
            "is no longer available",
            "does not exist",
        )
    ):
        return {"error_code": "yt_unavailable", "suggest_desktop": False}

    if any(
        tok in low
        for tok in (
            "confirm you're not a bot",
            "confirm you’re not a bot",
            "not a bot",
            "po token",
            "http error 403",
            "403 forbidden",
        )
    ):
        return {"error_code": "yt_bot_check", "suggest_desktop": True}

    if any(tok in low for tok in ("429", "too many requests", "rate limit", "ratelimit")):
        return {"error_code": "yt_rate_limit", "suggest_desktop": True}

    if any(
        tok in low
        for tok in (
            "confirm your age",
            "age-restricted",
            "members-only",
            "join this channel",
            "login_required",
            "cookies",
            "sign in",
        )
    ):
        return {"error_code": "yt_login_required", "suggest_desktop": True}

    return {"error_code": "yt_blocked", "suggest_desktop": True}


def _normalize_url_list(urls: list[str], single_url: Optional[str] = None) -> list[str]:
    raw_items: list[str] = []
    if single_url:
        raw_items.append(single_url)
    raw_items.extend(urls or [])
    seen = set()
    normalized = []
    for entry in raw_items:
        for line in str(entry or "").splitlines():
            candidate = line.strip()
            if not candidate or candidate in seen:
                continue
            seen.add(candidate)
            normalized.append(candidate)
    return normalized


def _is_collection_url(url: str) -> bool:
    parsed = urlparse(url)
    lower_path = (parsed.path or "").lower()
    lower_query = (parsed.query or "").lower()
    lower_host = (parsed.netloc or "").lower()
    if "space.bilibili.com" in lower_host:
        return True
    if any(seg in lower_path for seg in ("/playlist", "/channel/", "/c/", "/user/", "/videos", "/streams", "/shorts")):
        return True
    if re.search(r"/@[^/]+", lower_path):
        return True
    if "list=" in lower_query and "v=" not in lower_query:
        return True
    return False


def _sanitize_filename(name: str, fallback: str = "download") -> str:
    cleaned = re.sub(r'[\\/:*?"<>|\x00-\x1f]+', "_", (name or "").strip())
    cleaned = re.sub(r"\s+", " ", cleaned).strip(" .")
    if not cleaned:
        return fallback
    return cleaned[:120]


def _unique_target_path(directory: str, stem: str, ext: str) -> str:
    os.makedirs(directory, exist_ok=True)
    safe_stem = _sanitize_filename(stem)
    norm_ext = ext if ext.startswith(".") else (f".{ext}" if ext else "")
    candidate = os.path.join(directory, f"{safe_stem}{norm_ext}")
    if not os.path.exists(candidate):
        return candidate
    idx = 1
    while True:
        alt = os.path.join(directory, f"{safe_stem} ({idx}){norm_ext}")
        if not os.path.exists(alt):
            return alt
        idx += 1


def _filename_from_url(url: str, fallback: str = "download") -> tuple[str, str]:
    parsed = urlparse(url)
    base = os.path.basename(parsed.path.rstrip("/"))
    if not base:
        return fallback, ""
    stem, ext = os.path.splitext(base)
    return _sanitize_filename(stem, fallback), ext.lower()


def _source_type_from_ext(ext: str) -> Optional[str]:
    low = (ext or "").lower()
    if not low.startswith(".") and low:
        low = f".{low}"
    if low in _IMAGE_EXTS:
        return "image"
    if low in _AUDIO_EXTS:
        return "audio"
    if low in _VIDEO_EXTS:
        return "video"
    if low in _SUBTITLE_EXTS:
        return "subtitle"
    if low in _FILE_EXTS:
        return "file"
    return None


def _source_type_from_content_type(content_type: str) -> Optional[str]:
    ct = (content_type or "").split(";")[0].strip().lower()
    if ct.startswith("image/"):
        return "image"
    if ct.startswith("audio/"):
        return "audio"
    if ct.startswith("video/"):
        return "video"
    if ct in ("text/vtt", "application/x-subrip"):
        return "subtitle"
    if ct and ct not in ("text/html", "application/xhtml+xml"):
        return "file"
    return None


def _select_display_subtitle_tracks(subtitle_tracks: Optional[list], limit: int = 2) -> list[dict]:
    """Select up to `limit` native (non-translated) subtitle tracks for the download format menu."""
    tracks = [tr for tr in (subtitle_tracks or []) if not tr.get("is_translated")]
    if not tracks:
        return []
    chosen: list[dict] = []
    chosen_ids: set[str] = set()
    chosen_families: set[str] = set()
    chosen_labels: set[str] = set()

    def _pick(predicate, *, allow_dup_family: bool = False) -> None:
        for tr in tracks:
            if len(chosen) >= limit:
                return
            tid = str(tr.get("id") or tr.get("lang") or "")
            fam = tr.get("lang_family") or _normalize_subtitle_lang_family(tr.get("lang"))
            label_key = str(tr.get("label_zh") or tr.get("label") or tid).strip().lower()
            if not tid or tid in chosen_ids or label_key in chosen_labels:
                continue
            if not allow_dup_family and fam and fam in chosen_families:
                continue
            if predicate(tr):
                chosen.append(tr)
                chosen_ids.add(tid)
                chosen_labels.add(label_key)
                if fam:
                    chosen_families.add(fam)

    # 1) Always surface the top-ranked native / primary subtitle first
    _pick(lambda _tr: True)
    # 2) Ensure native zh and native en appear if available (different family from #1)
    _pick(lambda tr: tr.get("lang_family") == "zh")
    _pick(lambda tr: tr.get("lang_family") == "en")
    # 3) Fill remaining slots with other native languages, then distinct-label variants
    _pick(lambda _tr: True)
    _pick(lambda _tr: True, allow_dup_family=True)
    return chosen


def _formats_for_source_type(source_type: str, info: Optional[dict] = None, subtitle_tracks: Optional[list] = None) -> tuple[list[dict], str]:
    info_dict = info or {}
    if source_type == "image":
        return [{"id": "image:original", "label": "Original Image", "ext": "IMG", "size_bytes": int(info_dict.get("filesize") or 0)}], "image:original"
    if source_type == "subtitle":
        return [
            {"id": "subtitle:srt", "label": "SRT Subtitle", "ext": "SRT", "size_bytes": 0},
            {"id": "subtitle:vtt", "label": "VTT Subtitle", "ext": "VTT", "size_bytes": 0},
            {"id": "subtitle:txt", "label": "TXT Transcript", "ext": "TXT", "size_bytes": 0},
        ], "subtitle:srt"
    if source_type == "file":
        return [{"id": "file:original", "label": "Original File", "ext": str(info_dict.get("ext") or "FILE").upper(), "size_bytes": int(info_dict.get("filesize") or 0)}], "file:original"
    if source_type == "audio":
        a_est = _estimate_variant_bytes(info_dict, audio_only=True)
        out = [
            {"id": "audio:mp3", "label": "Audio MP3", "label_zh": "音频 MP3", "label_en": "Audio MP3", "ext": "MP3", "size_bytes": a_est},
            {"id": "audio:m4a", "label": "Audio M4A", "label_zh": "M4A 音频", "label_en": "Audio M4A", "ext": "M4A", "size_bytes": a_est},
            {"id": "audio:best", "label": "Original Audio", "label_zh": "原音质音频", "label_en": "Original Audio", "ext": str(info_dict.get("ext") or "AUDIO").upper(), "size_bytes": a_est},
        ]
        if info_dict.get("thumbnail") or info_dict.get("thumbnails") or not info_dict.get("formats"):
            out.append({"id": "cover:image", "label": "Cover Image", "label_zh": "封面图片", "label_en": "Cover Image", "ext": "JPG", "size_bytes": 0})
        return out, "audio:mp3"
    if source_type == "live":
        return [
            {"id": "best", "label": "Live Stream (MP4)", "label_zh": "直播流 (MP4)", "label_en": "Live Stream (MP4)", "ext": "MP4", "size_bytes": 0},
            {"id": "audio:mp3", "label": "Live Audio (MP3)", "label_zh": "直播音频 (MP3)", "label_en": "Live Audio (MP3)", "ext": "MP3", "size_bytes": 0},
            {"id": "cover:image", "label": "Cover Image", "label_zh": "封面图片", "label_en": "Cover Image", "ext": "JPG", "size_bytes": 0},
        ], "best"

    best_est = _estimate_variant_bytes(info_dict)
    formats_out: list[dict] = [{"id": "best", "label": "Best Quality (MP4)", "ext": "MP4", "size_bytes": best_est}]
    raw_formats = info_dict.get("formats") or []
    res_map: dict[int, set[str]] = {}
    for fmt in raw_formats:
        if fmt.get("vcodec") == "none":
            continue
        height = fmt.get("height") or 0
        if height < 240:
            continue
        ext = (fmt.get("ext") or "mp4").lower()
        res_map.setdefault(int(height), set()).add(ext)

    if res_map:
        standard_buckets = [
            (4320, "8K"),
            (2160, "4K"),
            (1440, "2K"),
            (1080, "1080P"),
            (720, "720P"),
            (480, "480P"),
            (360, "360P"),
        ]
        added_buckets = set()
        for height in sorted(res_map.keys(), reverse=True):
            exts = res_map[height]
            matched_label = None
            matched_h = height
            for threshold, label in standard_buckets:
                if height >= threshold:
                    matched_h = threshold if threshold in res_map or abs(height - threshold) <= 80 else height
                    matched_label = label if matched_h == threshold else f"{height}P"
                    break
            if not matched_label:
                matched_label = f"{height}P"
            if matched_h in added_buckets:
                continue
            added_buckets.add(matched_h)
            bucket_est = _estimate_variant_bytes(info_dict, height=matched_h)
            if "webm" in exts and "mp4" not in exts:
                formats_out.append({"id": f"height:{matched_h}:webm", "label": f"{matched_label}-WEBM", "ext": "WEBM", "size_bytes": bucket_est})
            else:
                formats_out.append({"id": f"height:{matched_h}", "label": f"{matched_label} MP4", "ext": "MP4", "size_bytes": bucket_est})
                if matched_h >= 2160 and "webm" in exts:
                    formats_out.append({"id": f"height:{matched_h}:webm", "label": f"{matched_label}-WEBM", "ext": "WEBM", "size_bytes": bucket_est})
    else:
        formats_out.extend([
            {"id": "height:1080", "label": "1080P MP4", "ext": "MP4", "size_bytes": best_est},
            {"id": "height:720", "label": "720P MP4", "ext": "MP4", "size_bytes": 0},
        ])

    mp3_est = _estimate_variant_bytes(info_dict, audio_only=True)
    formats_out.append({"id": "audio:mp3", "label": "Audio MP3", "label_zh": "音频 MP3", "label_en": "Audio MP3", "ext": "MP3", "size_bytes": mp3_est})
    if info_dict.get("thumbnail") or info_dict.get("thumbnails") or not raw_formats:
        formats_out.append({"id": "cover:image", "label": "Cover Image", "label_zh": "封面图片", "label_en": "Cover Image", "ext": "JPG", "size_bytes": 0})
    for tr in _select_display_subtitle_tracks(subtitle_tracks, limit=2):
        sub_ext = str(tr.get("ext", "vtt")).upper()
        zh_sub = tr.get("label_zh") or tr.get("label") or tr["lang"]
        en_sub = tr.get("label_en") or tr.get("label") or tr["lang"]
        formats_out.append({
            "id": f"subtitle:track:{tr['lang']}:{tr.get('ext', 'vtt')}",
            "label": f"Subtitle · {tr.get('label') or tr['lang']}",
            "label_zh": f"字幕 · {zh_sub}",
            "label_en": f"Subtitle · {en_sub}",
            "ext": sub_ext,
            "size_bytes": 0,
        })
    return formats_out, "best"


def _detect_source_type(info: dict) -> str:
    if info.get("is_live") or info.get("live_status") in ("is_live", "is_upcoming"):
        return "live"
    ext = (info.get("ext") or "").lower()
    if ext in ("jpg", "jpeg", "png", "webp", "gif", "bmp", "avif", "svg"):
        return "image"
    if ext in ("srt", "vtt", "ass", "ssa", "lrc"):
        return "subtitle"

    raw_formats = info.get("formats") or []
    has_video = any(f.get("vcodec") not in (None, "none") for f in raw_formats)
    has_audio = any(f.get("acodec") not in (None, "none") for f in raw_formats)
    if raw_formats and not has_video and has_audio:
        return "audio"
    if not raw_formats and info.get("vcodec") == "none" and info.get("acodec") not in (None, "none"):
        return "audio"
    if ext in ("mp3", "m4a", "wav", "flac", "aac", "ogg", "opus"):
        return "audio"
    if not raw_formats and not has_video and not has_audio and info.get("thumbnail") and not info.get("duration"):
        # Flat playlist entries lack `formats`; keep them as video unless clearly audio/live
        if info.get("_type") != "url" and not info.get("ie_key"):
            return "image"
    return "video"


def _resolve_entry_url(entry: dict, parent_url: str) -> str:
    raw_url = entry.get("webpage_url") or entry.get("url") or ""
    if raw_url.startswith("http://") or raw_url.startswith("https://"):
        return raw_url
    vid = entry.get("id") or raw_url
    ie_key = (entry.get("ie_key") or "").lower()
    if "youtube" in ie_key or "youtube.com" in parent_url or "youtu.be" in parent_url:
        if vid:
            return f"https://www.youtube.com/watch?v={vid}"
    if "bilibili" in ie_key or "bilibili.com" in parent_url:
        if vid:
            return f"https://www.bilibili.com/video/{vid}"
    return raw_url or parent_url


_desktop_subtitle_tracks_cache: "OrderedDict[str, tuple[float, list[dict], str]]" = OrderedDict()
_desktop_subtitle_cache_lock = threading.Lock()


def _cache_desktop_subtitle_tracks(urls: list[str], tracks: list[dict], title: str) -> None:
    if not tracks:
        return
    now = time.monotonic()
    with _desktop_subtitle_cache_lock:
        for raw in urls:
            key = str(raw or "").strip()
            if not key:
                continue
            _desktop_subtitle_tracks_cache[key] = (now, tracks, title)
            _desktop_subtitle_tracks_cache.move_to_end(key)
        while len(_desktop_subtitle_tracks_cache) > 120:
            _desktop_subtitle_tracks_cache.popitem(last=False)


def _get_cached_desktop_subtitle_tracks(url: str) -> tuple[list[dict], str]:
    key = str(url or "").strip()
    if not key:
        return [], ""
    now = time.monotonic()
    with _desktop_subtitle_cache_lock:
        entry = _desktop_subtitle_tracks_cache.get(key)
        if not entry:
            return [], ""
        ts, tracks, title = entry
        if now - ts > 600:
            _desktop_subtitle_tracks_cache.pop(key, None)
            return [], ""
        return tracks, title


def _format_subtitle_download_error(
    exc: Exception,
    *,
    chosen_track: Optional[dict],
    native_track: Optional[dict],
) -> str:
    raw = str(exc or "").strip()
    low = raw.lower()
    is_429 = "429" in low or "too many requests" in low

    native_fam = (native_track or {}).get("lang_family") or _normalize_subtitle_lang_family((native_track or {}).get("lang"))
    chosen_fam = (chosen_track or {}).get("lang_family") or _normalize_subtitle_lang_family((chosen_track or {}).get("lang"))
    is_mismatch = bool(
        chosen_track
        and native_track
        and (
            chosen_track.get("is_translated")
            or (native_fam and chosen_fam and native_fam != chosen_fam and not native_track.get("is_translated"))
        )
    )
    native_label = (native_track or {}).get("label") or "原语言"
    chosen_label = (chosen_track or {}).get("label") or "所选字幕"

    if is_mismatch and is_429:
        return (
            f"字幕语言不匹配且触发限流 (429)：当前视频原语言字幕为「{native_label}」，"
            f"你选择的「{chosen_label}」属于跨语言翻译字幕，易被平台接口拦截。"
            f"建议改选原语言字幕「{native_label}」下载，或使用「字幕」页本地 AI 识别"
        )
    if is_mismatch:
        return (
            f"字幕下载失败：当前视频原语言字幕为「{native_label}」，"
            f"所选跨语言字幕「{chosen_label}」获取受限（{raw or '无法提取'}）。"
            f"建议改选原语言字幕「{native_label}」下载"
        )
    if is_429:
        return "平台字幕接口触发限流 (429)：请求过于频繁，建议稍后重试或同步登录 Cookies 后再试"
    return raw or "Subtitle download failed"


def _build_parsed_item(info: dict, original_url: str, *, is_flat: bool = False) -> dict:
    item_url = info.get("webpage_url") or original_url
    source_type = _detect_source_type(info)
    subtitle_tracks = [] if is_flat else _extract_subtitle_tracks(info)
    formats, default_format = _formats_for_source_type(source_type, info=info, subtitle_tracks=subtitle_tracks)
    thumbnail = pick_best_thumbnail_url(info, item_url)
    title = info.get("title") or info.get("id") or _filename_from_url(item_url)[0]
    if subtitle_tracks:
        _cache_desktop_subtitle_tracks([item_url, original_url], subtitle_tracks, str(title))
    default_entry = next((f for f in formats if f["id"] == default_format), formats[0] if formats else {})
    est_size = int(default_entry.get("size_bytes") or 0)
    if est_size <= 0 and not is_flat:
        _, est_size = extract_media_format_and_size(info)
    return {
        "id": str(uuid.uuid4()),
        "media_id": str(info.get("id") or ""),
        "title": str(title),
        "url": item_url,
        "original_url": original_url,
        "source_type": source_type,
        "format_ext": str(default_entry.get("ext") or source_type.upper()),
        "filesize": est_size,
        "thumbnail": thumbnail,
        "duration": info.get("duration") or 0,
        "uploader": info.get("uploader") or info.get("channel") or "",
        "formats": formats,
        "subtitle_tracks": subtitle_tracks,
        "default_format": default_format,
    }


def _try_direct_url_item(url: str, *, require_known_ext: bool = False) -> Optional[dict]:
    stem, ext = _filename_from_url(url)
    ext_type = _source_type_from_ext(ext)
    if require_known_ext and ext_type not in ("image", "subtitle", "file"):
        return None

    content_type = ""
    if not ext_type or not require_known_ext:
        try:
            head = requests.head(
                url,
                headers={"User-Agent": "Mozilla/5.0"},
                cookies=get_requests_cookies(),
                allow_redirects=True,
                timeout=8,
            )
            content_type = head.headers.get("Content-Type", "")
        except Exception:
            content_type = ""

    ct_type = _source_type_from_content_type(content_type)
    source_type = ext_type or ct_type
    if not source_type:
        return None
    if ct_type and not ext_type and ct_type in ("image", "audio", "video", "subtitle", "file"):
        source_type = ct_type

    formats, default_format = _formats_for_source_type(source_type)
    thumbnail = url if source_type == "image" else ""
    return {
        "id": str(uuid.uuid4()),
        "media_id": "",
        "title": stem or "download",
        "url": url,
        "original_url": url,
        "source_type": source_type,
        "thumbnail": thumbnail,
        "duration": 0,
        "uploader": urlparse(url).netloc,
        "formats": formats,
        "subtitle_tracks": [],
        "default_format": default_format,
    }


def _normalize_bili_pic(pic: Optional[str]) -> str:
    val = str(pic or "").strip()
    if val.startswith("//"):
        return "https:" + val
    if val.startswith("http://"):
        return "https://" + val[len("http://"):]
    return val


def _fetch_bilibili_uploader_name(mid: str, headers: dict, cookies: Optional[dict]) -> str:
    try:
        resp = requests.get(
            "https://api.bilibili.com/x/web-interface/card",
            params={"mid": mid},
            headers=headers,
            cookies=cookies,
            timeout=4,
        )
        if resp.status_code == 200:
            card = ((resp.json() or {}).get("data") or {}).get("card") or {}
            return str(card.get("name") or "").strip()
    except Exception:
        pass
    return ""


def _fetch_bilibili_space_list(url: str, max_items: int) -> Optional[dict]:
    """Fetch Bilibili space season/series archive list with real titles, durations, covers, and uploader."""
    m = re.search(r"space\.bilibili\.com/(\d+)/lists/(\d+)", url or "", re.IGNORECASE)
    if not m:
        return None
    mid, list_id = m.group(1), m.group(2)
    qs = parse_qs(urlparse(url).query)
    list_type = str((qs.get("type") or ["season"])[-1]).strip().lower()
    headers = {
        "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36",
        "Referer": f"https://space.bilibili.com/{mid}/lists/{list_id}",
    }
    cookies = get_requests_cookies() if os.path.isfile(COOKIE_FILE) else None

    def _call_archives(kind: str) -> tuple[list[dict], dict]:
        if kind == "series":
            api_url = "https://api.bilibili.com/x/series/archives"
            params = {"mid": mid, "series_id": list_id, "pn": 1, "ps": min(max_items, 100)}
        else:
            api_url = "https://api.bilibili.com/x/polymer/web-space/seasons_archives_list"
            params = {"mid": mid, "season_id": list_id, "page_num": 1, "page_size": min(max_items, 100)}
        r = requests.get(api_url, params=params, headers=headers, cookies=cookies, timeout=6)
        if r.status_code != 200:
            return [], {}
        data = (r.json() or {}).get("data") or {}
        return list(data.get("archives") or []), dict(data.get("meta") or {})

    order = ["series", "season"] if list_type == "series" else ["season", "series"]
    archives: list[dict] = []
    meta: dict = {}
    for kind in order:
        try:
            archives, meta = _call_archives(kind)
            if archives:
                break
        except Exception:
            continue
    if not archives:
        return None

    uploader = _fetch_bilibili_uploader_name(mid, headers, cookies)
    entries = []
    for arc in archives[:max_items]:
        bvid = str(arc.get("bvid") or "").strip()
        if not bvid:
            continue
        vid_url = f"https://www.bilibili.com/video/{bvid}"
        entries.append({
            "id": bvid,
            "bvid": bvid,
            "webpage_url": vid_url,
            "url": vid_url,
            "title": str(arc.get("title") or "").strip(),
            "duration": int(arc.get("duration") or 0),
            "thumbnail": _normalize_bili_pic(arc.get("pic")),
            "uploader": uploader,
            "ie_key": "BiliBili",
        })
    if not entries:
        return None
    return {
        "title": str(meta.get("name") or meta.get("title") or "").strip(),
        "uploader": uploader,
        "thumbnail": _normalize_bili_pic(meta.get("cover")) or entries[0].get("thumbnail") or "",
        "entries": entries,
    }


def _apply_clean_entry_fallbacks(
    entry_copy: dict,
    *,
    entry_url: str,
    part_meta: Optional[dict],
    parent_title: str,
    parent_uploader: str,
    parent_thumb: str,
    bili_meta_by_id: dict[str, dict],
    idx: int,
) -> None:
    vid_id = str(entry_copy.get("bvid") or entry_copy.get("id") or "").strip()
    bili_entry = bili_meta_by_id.get(vid_id) if vid_id else None
    raw_title = str(entry_copy.get("title") or "").strip()
    is_placeholder_title = not raw_title or bool(re.fullmatch(r"Part\s+\d+", raw_title, re.IGNORECASE))
    if bili_entry:
        if is_placeholder_title and bili_entry.get("title"):
            entry_copy["title"] = bili_entry["title"]
            is_placeholder_title = False
        if not entry_copy.get("duration") and bili_entry.get("duration"):
            entry_copy["duration"] = bili_entry["duration"]
        if not entry_copy.get("thumbnail") and bili_entry.get("thumbnail"):
            entry_copy["thumbnail"] = bili_entry["thumbnail"]
        if not entry_copy.get("uploader") and bili_entry.get("uploader"):
            entry_copy["uploader"] = bili_entry["uploader"]

    if is_placeholder_title:
        resolved_title = ""
        if part_meta and part_meta.get("title"):
            ep_title = str(part_meta["title"]).strip()
            if ep_title and not re.fullmatch(r"Part\s+\d+", ep_title, re.IGNORECASE):
                resolved_title = ep_title
        if not resolved_title and parent_title:
            resolved_title = f"{parent_title} · #{idx}"
        if resolved_title:
            entry_copy["title"] = resolved_title

    if not entry_copy.get("duration") and part_meta and part_meta.get("duration"):
        entry_copy["duration"] = part_meta["duration"]
    if not entry_copy.get("uploader") and not entry_copy.get("channel") and parent_uploader:
        entry_copy["uploader"] = parent_uploader
    if not pick_best_thumbnail_url(entry_copy, entry_url) and parent_thumb:
        entry_copy["thumbnail"] = parent_thumb


def _probe_entry_detail_item(entry_copy: dict, entry_url: str) -> dict:
    """Fetch full per-video metadata so channel rows carry exact titles, durations, sizes, and uploader."""
    opts = build_video_ydl_opts(download=False)
    opts["noplaylist"] = True
    opts["writesubtitles"] = True
    opts["writeautomaticsub"] = True
    opts["socket_timeout"] = 8
    try:
        with yt_dlp.YoutubeDL(opts) as ydl:
            detail = ydl.extract_info(entry_url, download=False)
        if detail and isinstance(detail, dict):
            merged = dict(detail)
            for key in ("title", "duration", "uploader", "channel", "thumbnail"):
                if not merged.get(key) and entry_copy.get(key):
                    merged[key] = entry_copy[key]
            merged["webpage_url"] = detail.get("webpage_url") or entry_url
            return _build_parsed_item(merged, entry_url, is_flat=False)
    except Exception:
        pass
    return _build_parsed_item(entry_copy, entry_url, is_flat=True)


def _enrich_collection_entries(entry_pairs: list[tuple[dict, str]], enrich_limit: int = 12) -> list[dict]:
    """Concurrently enrich the leading entries of a playlist/channel without stalling large lists."""
    head = entry_pairs[:enrich_limit]
    tail = entry_pairs[enrich_limit:]
    results: list[dict] = []
    if head:
        workers = min(6, len(head))
        with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as pool:
            futures = [pool.submit(_probe_entry_detail_item, ec, eu) for ec, eu in head]
            for fut, (ec, eu) in zip(futures, head):
                try:
                    results.append(fut.result())
                except Exception:
                    results.append(_build_parsed_item(ec, eu, is_flat=True))
    for ec, eu in tail:
        results.append(_build_parsed_item(ec, eu, is_flat=True))
    return results


class DesktopParseRequest(BaseModel):
    urls: list[str] = Field(default_factory=list)
    url: Optional[str] = None
    mode: str = "download"
    max_items: int = 50


def _parse_single_desktop_url(raw_url: str, mode: str, max_items: int) -> tuple[list[dict], list[dict]]:
    url_items: list[dict] = []
    url_errors: list[dict] = []
    try:
        url = _validate_http_url(raw_url)
    except HTTPException as exc:
        return [], [{"url": raw_url, "error": str(exc.detail)}]

    if mode == "download":
        direct_item = _try_direct_url_item(url, require_known_ext=True)
        if direct_item:
            return [direct_item], []

    is_collection = (mode == "channel") or _is_collection_url(url)
    ydl_opts = build_video_ydl_opts(download=False)
    ydl_opts["writesubtitles"] = True
    ydl_opts["writeautomaticsub"] = True
    if is_collection:
        ydl_opts["noplaylist"] = False
        ydl_opts["extract_flat"] = "in_playlist"
        ydl_opts["playlistend"] = max_items
    else:
        ydl_opts["noplaylist"] = True

    bili_space_data = _fetch_bilibili_space_list(url, max_items) if is_collection else None

    try:
        info_dict = None
        yt_err = None
        try:
            info_dict = _extract_info_with_rate_pacing(
                ydl_opts,
                url,
                download=False,
                min_interval=1.2,
                retry_delay=2.5,
            )
        except Exception as exc:
            yt_err = exc

        if not info_dict:
            if bili_space_data:
                info_dict = bili_space_data
            elif yt_err:
                raise yt_err
            else:
                raise ValueError("No media metadata returned")

        entries = info_dict.get("entries")
        if entries is not None:
            entries_list = [e for e in entries if e]
            if not entries_list and bili_space_data:
                entries_list = list(bili_space_data.get("entries") or [])
            multi_parts = extract_multi_part_info(url, {**info_dict, "entries": entries_list})
            part_meta_by_url = {
                p["url"]: p for p in (multi_parts or {}).get("items", []) if p.get("url")
            }
            bili_meta_by_id = {
                str(e.get("id") or ""): e
                for e in ((bili_space_data or {}).get("entries") or [])
                if e.get("id")
            }
            parent_title = str(info_dict.get("title") or (bili_space_data or {}).get("title") or "").strip()
            parent_uploader = str(
                info_dict.get("uploader")
                or info_dict.get("channel")
                or (bili_space_data or {}).get("uploader")
                or ""
            ).strip()
            parent_thumb = pick_best_thumbnail_url(info_dict, url) or str((bili_space_data or {}).get("thumbnail") or "")
            if not parent_thumb and is_bilibili_url(url):
                bvid = extract_bilibili_bvid(url, info_dict)
                if bvid:
                    try:
                        view_resp = requests.get(
                            "https://api.bilibili.com/x/web-interface/view",
                            params={"bvid": bvid},
                            headers={"User-Agent": "Mozilla/5.0", "Referer": "https://www.bilibili.com/"},
                            cookies=get_requests_cookies() if os.path.isfile(COOKIE_FILE) else None,
                            timeout=4,
                        )
                        if view_resp.status_code == 200:
                            pic = ((view_resp.json() or {}).get("data") or {}).get("pic") or ""
                            parent_thumb = _normalize_bili_pic(pic)
                    except Exception:
                        pass

            prepared_entries: list[tuple[dict, str]] = []
            for idx, entry in enumerate(entries_list[:max_items], start=1):
                entry_url = _resolve_entry_url(entry, url)
                entry_copy = dict(entry)
                entry_copy["webpage_url"] = entry_url
                part_meta = part_meta_by_url.get(entry_url)
                _apply_clean_entry_fallbacks(
                    entry_copy,
                    entry_url=entry_url,
                    part_meta=part_meta,
                    parent_title=parent_title,
                    parent_uploader=parent_uploader,
                    parent_thumb=parent_thumb,
                    bili_meta_by_id=bili_meta_by_id,
                    idx=idx,
                )
                prepared_entries.append((entry_copy, entry_url))

            if not prepared_entries:
                url_errors.append({"url": url, "error": "No entries found in playlist/channel"})
            else:
                url_items.extend(_enrich_collection_entries(prepared_entries, enrich_limit=12))
        else:
            single_item = _build_parsed_item(info_dict, url, is_flat=False)
            multi_parts = extract_multi_part_info(url, info_dict)
            if multi_parts and int(multi_parts.get("total") or 0) > 1:
                single_item["multi_parts"] = multi_parts
            else:
                parsed_q = parse_qs(urlparse(url).query)
                list_vals = parsed_q.get("list") or []
                if list_vals and not str(list_vals[0]).upper().startswith("RD"):
                    single_item["collection_hint"] = {"type": "playlist", "url": url}
            url_items.append(single_item)
    except Exception as exc:
        fallback_item = _try_direct_url_item(url, require_known_ext=False)
        if fallback_item:
            url_items.append(fallback_item)
        else:
            url_errors.append({"url": url, "error": str(exc)})
    return url_items, url_errors


@app.post("/api/desktop/parse")
def desktop_parse_urls(payload: DesktopParseRequest):
    urls = _normalize_url_list(payload.urls, payload.url)
    if not urls:
        raise HTTPException(status_code=400, detail="No URLs provided")

    mode = (payload.mode or "download").strip().lower()
    if mode not in ("download", "channel"):
        raise HTTPException(status_code=400, detail="mode must be 'download' or 'channel'")

    max_items = max(1, min(int(payload.max_items or 50), 200))
    items: list[dict] = []
    errors: list[dict] = []

    if len(urls) > 1 and mode == "download":
        workers = min(4, len(urls))
        with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as pool:
            for u_items, u_errs in pool.map(lambda u: _parse_single_desktop_url(u, mode, max_items), urls):
                items.extend(u_items)
                errors.extend(u_errs)
    else:
        for raw_url in urls:
            u_items, u_errs = _parse_single_desktop_url(raw_url, mode, max_items)
            items.extend(u_items)
            errors.extend(u_errs)

    summary = {
        "total": len(items),
        "video": sum(1 for i in items if i["source_type"] == "video"),
        "audio": sum(1 for i in items if i["source_type"] == "audio"),
        "image": sum(1 for i in items if i["source_type"] == "image"),
        "live": sum(1 for i in items if i["source_type"] == "live"),
        "subtitle": sum(1 for i in items if i["source_type"] == "subtitle"),
        "file": sum(1 for i in items if i["source_type"] == "file"),
    }
    return {
        "success": len(items) > 0 or len(errors) == 0,
        "mode": mode,
        "items": items,
        "errors": errors,
        "summary": summary,
    }


def _format_speed(speed_bytes: float) -> str:
    if not speed_bytes or speed_bytes <= 0:
        return ""
    if speed_bytes >= 1024 * 1024:
        return f"{speed_bytes / (1024 * 1024):.1f} MB/s"
    if speed_bytes >= 1024:
        return f"{speed_bytes / 1024:.0f} KB/s"
    return f"{int(speed_bytes)} B/s"


def _format_eta(seconds: Optional[float]) -> str:
    if seconds is None or seconds < 0:
        return ""
    sec = int(seconds)
    mins, rem = divmod(sec, 60)
    hrs, mins = divmod(mins, 60)
    if hrs:
        return f"{hrs:02d}:{mins:02d}:{rem:02d}"
    return f"{mins:02d}:{rem:02d}"


def _clean_ansi(value: Optional[str]) -> str:
    if not value:
        return ""
    return _ANSI_ESCAPE_RE.sub("", str(value)).strip()


def _desktop_history_path() -> str:
    return os.path.join(DATA_DIR, "desktop_history.json")


def _load_desktop_history_locked() -> None:
    global _desktop_history_loaded_dir
    if _desktop_history_loaded_dir == DATA_DIR:
        return
    _desktop_history_loaded_dir = DATA_DIR
    path = _desktop_history_path()
    if not os.path.isfile(path):
        return
    try:
        with open(path, "r", encoding="utf-8") as fh:
            raw = json.load(fh)
        if not isinstance(raw, list):
            return
    except Exception:
        return

    for entry in raw[-_DESKTOP_HISTORY_MAX_ITEMS:]:
        if not isinstance(entry, dict):
            continue
        tid = str(entry.get("task_id") or entry.get("id") or "").strip()
        if not tid or tid in _desktop_tasks:
            continue
        rec = dict(entry)
        rec["task_id"] = tid
        rec["id"] = tid
        if rec.get("status") in ("queued", "downloading", "processing"):
            rec["status"] = "cancelled"
            rec["speed"] = ""
            rec["speed_bytes"] = 0
            rec["error"] = rec.get("error") or "Interrupted before completion"
        _desktop_tasks[tid] = rec


def _save_desktop_history_locked() -> None:
    path = _desktop_history_path()
    try:
        os.makedirs(os.path.dirname(path), exist_ok=True)
        items = [_snapshot_task(t) for t in list(_desktop_tasks.values())[-_DESKTOP_HISTORY_MAX_ITEMS:]]
        tmp_path = f"{path}.{uuid.uuid4().hex}.tmp"
        with open(tmp_path, "w", encoding="utf-8") as fh:
            json.dump(items, fh, ensure_ascii=False, indent=2)
        os.replace(tmp_path, path)
    except Exception:
        pass


def _acquire_desktop_download_slot(cancel_event: threading.Event) -> None:
    global _desktop_active_slots
    with _desktop_concurrency_cond:
        while True:
            if cancel_event.is_set():
                raise _DesktopDownloadCancelled("Cancelled by user")
            limit = _get_max_concurrent_limit()
            if _desktop_active_slots < limit:
                _desktop_active_slots += 1
                return
            _desktop_concurrency_cond.wait(timeout=0.35)


def _release_desktop_download_slot() -> None:
    global _desktop_active_slots
    with _desktop_concurrency_cond:
        _desktop_active_slots = max(0, _desktop_active_slots - 1)
        _desktop_concurrency_cond.notify_all()


def _send_desktop_notification(title: str, body: str) -> bool:
    if is_cloud_deployment():
        return False
    if os.environ.get("SNAPCLONE_DISABLE_NOTIFICATIONS", "").strip().lower() in ("1", "true", "yes", "on"):
        return False
    if "unittest" in sys.modules and os.environ.get("SNAPCLONE_TEST_ALLOW_NOTIFICATIONS", "") != "1":
        return False
    try:
        settings = _load_desktop_settings()
        if settings.get("desktop_notify") == "off":
            return False
    except Exception:
        pass

    clean_title = str(title or "SnapClone").replace("\r", " ").replace("\n", " ").strip()[:80]
    clean_body = str(body or "").replace("\r", " ").replace("\n", " ").strip()[:200]
    if not clean_body:
        return False

    try:
        if sys.platform == "darwin" and shutil.which("osascript"):
            esc_t = clean_title.replace("\\", "\\\\").replace('"', '\\"')
            esc_b = clean_body.replace("\\", "\\\\").replace('"', '\\"')
            script = f'display notification "{esc_b}" with title "{esc_t}"'
            subprocess.Popen(["osascript", "-e", script], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            return True
        if os.name == "nt":
            ps = shutil.which("powershell") or shutil.which("pwsh")
            if ps:
                esc_t = clean_title.replace("'", "''")
                esc_b = clean_body.replace("'", "''")
                ps_script = (
                    "Add-Type -AssemblyName System.Windows.Forms;"
                    "$n=New-Object System.Windows.Forms.NotifyIcon;"
                    "$n.Icon=[System.Drawing.SystemIcons]::Information;"
                    "$n.Visible=$true;"
                    f"$n.ShowBalloonTip(4000,'{esc_t}','{esc_b}',[System.Windows.Forms.ToolTipIcon]::Info);"
                    "Start-Sleep -Milliseconds 4200;$n.Dispose()"
                )
                flags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
                subprocess.Popen(
                    [ps, "-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-Command", ps_script],
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                    creationflags=flags,
                )
                return True
        if shutil.which("notify-send"):
            subprocess.Popen(["notify-send", clean_title, clean_body], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            return True
    except Exception:
        return False
    return False


def _snapshot_task(task: dict) -> dict:
    return dict(task)


def _update_task(task_id: str, **fields) -> Optional[dict]:
    with _desktop_tasks_lock:
        task = _desktop_tasks.get(task_id)
        if not task:
            return None
        prev_status = task.get("status")
        task.update(fields)
        task["updated_at"] = time.time()
        new_status = task.get("status")
        if new_status != prev_status and new_status in ("completed", "cancelled", "failed"):
            _save_desktop_history_locked()
        return _snapshot_task(task)


def _download_direct_http(
    url: str,
    dest_dir: str,
    title: str,
    cancel_event: threading.Event,
    task_id: Optional[str] = None,
    referer_url: Optional[str] = None,
) -> str:
    headers = {
        "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36",
    }
    low_u = (url or "").lower()
    low_ref = (referer_url or "").lower()
    if "hdslb.com" in low_u or "bilibili.com" in low_u or "bilibili.com" in low_ref:
        headers["Referer"] = "https://www.bilibili.com/"
    elif "instagram.com" in low_u or "cdninstagram.com" in low_u:
        headers["Referer"] = "https://www.instagram.com/"
    elif referer_url and "youtube.com" not in low_u and "ytimg.com" not in low_u:
        headers["Referer"] = referer_url

    resp = requests.get(
        url,
        headers=headers,
        cookies=get_requests_cookies(),
        proxies=_get_requests_proxies(),
        stream=True,
        timeout=30,
        allow_redirects=True,
    )
    resp.raise_for_status()
    total = int(resp.headers.get("Content-Length") or 0)
    ct = (resp.headers.get("Content-Type") or "").split(";")[0].strip().lower()
    _, url_ext = _filename_from_url(url)
    guessed_ext = url_ext or (mimetypes.guess_extension(ct) or "")
    if guessed_ext == ".jpe":
        guessed_ext = ".jpg"
    tmp_path = os.path.join(dest_dir, f"{uuid.uuid4().hex}{guessed_ext or '.bin'}")

    downloaded = 0
    start_t = time.monotonic()
    with open(tmp_path, "wb") as fh:
        for chunk in resp.iter_content(chunk_size=64 * 1024):
            if cancel_event.is_set():
                raise _DesktopDownloadCancelled("Cancelled by user")
            if not chunk:
                continue
            fh.write(chunk)
            downloaded += len(chunk)
            if task_id:
                elapsed = max(time.monotonic() - start_t, 0.05)
                speed_b = downloaded / elapsed
                pct = round((downloaded / total) * 100.0, 1) if total > 0 else 0.0
                _update_task(
                    task_id,
                    status="downloading",
                    downloaded_bytes=downloaded,
                    total_bytes=total,
                    percent=min(pct, 99.0) if total > 0 else 0.0,
                    speed_bytes=int(speed_b),
                    speed=_format_speed(speed_b),
                )
    return tmp_path


def _build_desktop_ydl_opts(
    *,
    format_id: str,
    outtmpl: str,
    progress_hooks: list,
    force_ffmpeg: bool = False,
    chunk_http: bool = False,
) -> dict:
    fmt = (format_id or "best").strip()
    if fmt == "audio":
        fmt = "audio:mp3"
    elif fmt.lower() in ("1080p", "720p", "480p", "360p", "2160p", "1440p"):
        fmt = f"height:{fmt[:-1]}"
    if fmt == "audio:mp3":
        return build_audio_ydl_opts(
            outtmpl=outtmpl,
            force_ffmpeg=force_ffmpeg,
            chunk_http=chunk_http,
        ) | {"progress_hooks": progress_hooks, "nocolor": True}

    if fmt == "audio:m4a":
        opts = build_audio_ydl_opts(outtmpl=outtmpl, force_ffmpeg=force_ffmpeg, chunk_http=chunk_http)
        opts["postprocessors"] = [{"key": "FFmpegExtractAudio", "preferredcodec": "m4a", "preferredquality": "192"}]
        opts["progress_hooks"] = progress_hooks
        opts["nocolor"] = True
        return opts

    if fmt == "audio:best":
        opts = build_video_ydl_opts(
            download=True,
            outtmpl=outtmpl,
            progress_hooks=progress_hooks,
            force_ffmpeg=force_ffmpeg,
            chunk_http=chunk_http,
        )
        opts["format"] = "bestaudio/best"
        opts.pop("merge_output_format", None)
        return opts

    opts = build_video_ydl_opts(
        download=True,
        outtmpl=outtmpl,
        progress_hooks=progress_hooks,
        force_ffmpeg=force_ffmpeg,
        chunk_http=chunk_http,
    )
    if fmt.startswith("height:"):
        parts = fmt.split(":")
        try:
            height = int(parts[1])
            opts["format"] = f"bestvideo[height<={height}]+bestaudio/best[height<={height}]/best"
        except (IndexError, ValueError):
            pass
        if len(parts) >= 3 and parts[2] in ("mp4", "webm", "mkv"):
            opts["merge_output_format"] = parts[2]
    elif fmt not in ("best", "best_mp4"):
        opts["format"] = fmt if "+" in fmt or "/" in fmt else f"{fmt}+bestaudio/{fmt}/best"
    return opts


def _run_desktop_download_task(task_id: str) -> None:
    with _desktop_tasks_lock:
        task = _desktop_tasks.get(task_id)
        cancel_event = _desktop_task_events.get(task_id)
        if not task or not cancel_event:
            return
        url = task["url"]
        format_id = task["format_id"]
        source_type = task["source_type"]
        save_dir = task["save_dir"]
        preset_title = task["title"]
        preset_thumbnail = task.get("thumbnail") or ""
        subtitle_url = task.get("subtitle_url") or ""
        subtitle_ext = task.get("subtitle_ext") or "vtt"

    if cancel_event.is_set():
        _update_task(task_id, status="cancelled", error="Cancelled")
        return

    slot_acquired = False
    try:
        _acquire_desktop_download_slot(cancel_event)
        slot_acquired = True
    except _DesktopDownloadCancelled:
        _update_task(task_id, status="cancelled", speed="", speed_bytes=0, error="Cancelled by user")
        return

    _update_task(task_id, status="downloading", percent=0.0, error="")
    staging_dir = tempfile.mkdtemp(prefix="snapclone_dl_")
    file_id = str(uuid.uuid4())
    outtmpl = os.path.join(staging_dir, f"{file_id}.%(ext)s")

    def hook(d: dict) -> None:
        if cancel_event.is_set():
            raise _DesktopDownloadCancelled("Cancelled by user")
        status = d.get("status")
        if status == "downloading":
            downloaded = int(d.get("downloaded_bytes") or 0)
            total = int(d.get("total_bytes") or d.get("total_bytes_estimate") or 0)
            speed_b = d.get("speed") or 0
            pct = round((downloaded / total) * 100.0, 1) if total > 0 else 0.0
            _update_task(
                task_id,
                status="downloading",
                downloaded_bytes=downloaded,
                total_bytes=total,
                percent=min(pct, 99.0) if total > 0 else 0.0,
                speed_bytes=int(speed_b) if speed_b else 0,
                speed=_format_speed(speed_b) or _clean_ansi(d.get("_speed_str")),
                eta=_format_eta(d.get("eta")) or _clean_ansi(d.get("_eta_str")),
            )
        elif status == "finished":
            total = int(d.get("total_bytes") or d.get("downloaded_bytes") or 0)
            _update_task(
                task_id,
                status="processing",
                downloaded_bytes=total,
                total_bytes=total,
                percent=99.0,
                speed="",
                eta="00:00",
            )

    try:
        os.makedirs(save_dir, exist_ok=True)
        final_src: Optional[str] = None
        resolved_title = preset_title or _filename_from_url(url)[0]

        if format_id.startswith("subtitle:") or source_type == "subtitle":
            parts = format_id.split(":")
            out_fmt = parts[1] if len(parts) >= 2 and parts[1] in ("srt", "vtt", "txt") else "srt"
            target_sub_url = subtitle_url or url
            target_sub_ext = subtitle_ext
            chosen_track = None
            native_track = None
            if len(parts) >= 3 and parts[1] == "track":
                lang = parts[2]
                tracks, cached_title = _get_cached_desktop_subtitle_tracks(url)
                if tracks and cached_title:
                    resolved_title = cached_title or resolved_title
                if not tracks:
                    info_opts = build_video_ydl_opts(download=False)
                    info_opts["writesubtitles"] = True
                    info_opts["writeautomaticsub"] = True
                    with yt_dlp.YoutubeDL(info_opts) as ydl:
                        info = ydl.extract_info(url, download=False)
                    resolved_title = info.get("title") or resolved_title
                    tracks = _extract_subtitle_tracks(info)
                    if tracks:
                        _cache_desktop_subtitle_tracks([url], tracks, resolved_title)
                native_track = next((t for t in tracks if not t.get("is_translated")), tracks[0] if tracks else None)
                match = next((t for t in tracks if t["lang"] == lang), tracks[0] if tracks else None)
                if not match:
                    raise ValueError(f"Subtitle track '{lang}' not found")
                chosen_track = match
                target_sub_url = match["url"]
                target_sub_ext = match["ext"]
                out_fmt = "srt"
            try:
                parsed_sub = fetch_subtitle_text(target_sub_url, target_sub_ext)
                if not parsed_sub.get("cues") and not (parsed_sub.get("plain_text") or "").strip():
                    raise ValueError("Empty subtitle payload returned")
            except Exception as sub_exc:
                raise ValueError(
                    _format_subtitle_download_error(
                        sub_exc,
                        chosen_track=chosen_track,
                        native_track=native_track,
                    )
                ) from sub_exc
            text_key = {"srt": "srt_text", "vtt": "vtt_text", "txt": "plain_text"}[out_fmt]
            sub_tmp = os.path.join(staging_dir, f"{file_id}.{out_fmt}")
            with open(sub_tmp, "w", encoding="utf-8") as fh:
                fh.write(parsed_sub[text_key])
            final_src = sub_tmp

        elif format_id in ("cover:image", "cover") or (format_id in ("image:original", "image") and source_type != "image"):
            cover_url = _normalize_bili_pic(preset_thumbnail) if is_bilibili_url(url) or "hdslb.com" in preset_thumbnail else preset_thumbnail
            if not cover_url:
                info_opts = build_video_ydl_opts(download=False)
                with yt_dlp.YoutubeDL(info_opts) as ydl:
                    info = ydl.extract_info(url, download=False)
                resolved_title = info.get("title") or resolved_title
                cover_url = pick_best_thumbnail_url(info, url)
            if not cover_url:
                raise ValueError("未检测到可用封面图片")
            final_src = _download_direct_http(
                cover_url,
                staging_dir,
                resolved_title,
                cancel_event,
                task_id=task_id,
                referer_url=url,
            )

        elif source_type in ("image", "file") or format_id in ("image:original", "image", "file:original", "file"):
            try:
                final_src = _download_direct_http(url, staging_dir, resolved_title, cancel_event, task_id=task_id, referer_url=url)
            except _DesktopDownloadCancelled:
                raise
            except Exception:
                # Fallback to yt-dlp for platform image posts (e.g. Instagram/Pinterest/X)
                opts = _build_desktop_ydl_opts(format_id="best", outtmpl=outtmpl, progress_hooks=[hook])
                with yt_dlp.YoutubeDL(opts) as ydl:
                    info = ydl.extract_info(url, download=True)
                resolved_title = info.get("title") or resolved_title
                final_src = find_downloaded_media_file(staging_dir, file_id, info)

        else:
            def run_ydl(force_ffmpeg: bool = False, chunk_http: bool = False) -> tuple[Optional[str], str]:
                opts = _build_desktop_ydl_opts(
                    format_id=format_id,
                    outtmpl=outtmpl,
                    progress_hooks=[hook],
                    force_ffmpeg=force_ffmpeg,
                    chunk_http=chunk_http,
                )
                info = _extract_info_with_rate_pacing(
                    opts,
                    url,
                    download=True,
                    cancel_event=cancel_event,
                    before_retry=lambda: cleanup_download_candidates(staging_dir, file_id),
                )
                title_out = info.get("title") or info.get("id") or resolved_title
                found = find_downloaded_media_file(staging_dir, file_id, info)
                return found, title_out

            try:
                final_src, resolved_title = run_ydl(chunk_http=is_bilibili_url(url))
            except _DesktopDownloadCancelled:
                raise
            except BaseException as exc:
                if cancel_event.is_set():
                    raise _DesktopDownloadCancelled("Cancelled by user")
                if should_fallback_to_ffmpeg(url, exc):
                    cleanup_download_candidates(staging_dir, file_id)
                    final_src, resolved_title = run_ydl(force_ffmpeg=True)
                else:
                    # Direct HTTP fallback for raw CDN media files when yt-dlp rejects
                    _, url_ext = _filename_from_url(url)
                    if url_ext in _VIDEO_EXTS or url_ext in _AUDIO_EXTS:
                        final_src = _download_direct_http(url, staging_dir, resolved_title, cancel_event, task_id=task_id)
                    else:
                        raise

        if cancel_event.is_set():
            raise _DesktopDownloadCancelled("Cancelled by user")
        if not final_src or not os.path.isfile(final_src):
            raise FileNotFoundError("Downloaded media file not found")

        final_ext = os.path.splitext(final_src)[1].lower() or ".mp4"
        dest_path = _unique_target_path(save_dir, resolved_title, final_ext)
        shutil.move(final_src, dest_path)
        size_bytes = os.path.getsize(dest_path)
        _update_task(
            task_id,
            title=resolved_title,
            status="completed",
            percent=100.0,
            downloaded_bytes=size_bytes,
            total_bytes=size_bytes,
            file_ext=final_ext.lstrip(".").upper(),
            speed="",
            speed_bytes=0,
            eta="00:00",
            output_path=dest_path,
            filename=os.path.basename(dest_path),
            error="",
        )
        _send_desktop_notification("SnapClone", f"下载完成：{resolved_title}")
    except _DesktopDownloadCancelled:
        _update_task(task_id, status="cancelled", speed="", speed_bytes=0, error="Cancelled by user")
    except BaseException as exc:
        if cancel_event.is_set():
            _update_task(task_id, status="cancelled", speed="", speed_bytes=0, error="Cancelled by user")
        else:
            _update_task(task_id, status="failed", speed="", speed_bytes=0, error=_format_rate_limit_guidance(url, exc))
    finally:
        if slot_acquired:
            _release_desktop_download_slot()
        remove_dir(staging_dir)


def _enqueue_desktop_task(
    *,
    url: str,
    format_id: str,
    title: Optional[str],
    source_type: Optional[str],
    thumbnail: Optional[str],
    save_dir: Optional[str],
    subtitle_url: Optional[str] = None,
    subtitle_ext: Optional[str] = None,
    duration: float = 0,
    uploader: Optional[str] = None,
    filesize: int = 0,
) -> dict:
    clean_url = _validate_http_url(url)
    settings = _load_desktop_settings()
    target_dir = os.path.abspath(os.path.expanduser(save_dir.strip())) if save_dir and save_dir.strip() else settings["save_dir"]
    task_id = str(uuid.uuid4())
    now = time.time()
    task_record = {
        "task_id": task_id,
        "id": task_id,
        "url": clean_url,
        "title": (title or "").strip() or _filename_from_url(clean_url)[0],
        "source_type": (source_type or "video").strip().lower(),
        "format_id": (format_id or "best").strip(),
        "thumbnail": thumbnail or "",
        "duration": duration or 0,
        "uploader": (uploader or "").strip(),
        "estimated_bytes": int(filesize or 0),
        "file_ext": "",
        "subtitle_url": subtitle_url or "",
        "subtitle_ext": subtitle_ext or "vtt",
        "status": "queued",
        "percent": 0.0,
        "speed": "",
        "speed_bytes": 0,
        "downloaded_bytes": 0,
        "total_bytes": 0,
        "eta": "",
        "output_path": "",
        "filename": "",
        "save_dir": target_dir,
        "error": "",
        "created_at": now,
        "updated_at": now,
    }
    cancel_event = threading.Event()
    with _desktop_tasks_lock:
        _load_desktop_history_locked()
        _desktop_tasks[task_id] = task_record
        _desktop_task_events[task_id] = cancel_event
        _save_desktop_history_locked()
        snapshot = _snapshot_task(task_record)

    _desktop_executor.submit(_run_desktop_download_task, task_id)
    return snapshot


class DesktopDownloadStartRequest(BaseModel):
    url: str
    format_id: str = "best"
    format: Optional[str] = None
    title: Optional[str] = None
    source_type: Optional[str] = None
    thumbnail: Optional[str] = None
    save_dir: Optional[str] = None
    subtitle_url: Optional[str] = None
    subtitle_ext: Optional[str] = None
    duration: float = 0
    uploader: Optional[str] = None
    filesize: int = 0


class DesktopDownloadBatchItem(BaseModel):
    url: str
    format_id: Optional[str] = None
    format: Optional[str] = None
    title: Optional[str] = None
    source_type: Optional[str] = None
    thumbnail: Optional[str] = None
    subtitle_url: Optional[str] = None
    subtitle_ext: Optional[str] = None
    duration: float = 0
    uploader: Optional[str] = None
    filesize: int = 0


class DesktopDownloadBatchRequest(BaseModel):
    items: list[DesktopDownloadBatchItem]
    format_id: str = "best"
    save_dir: Optional[str] = None


@app.post("/api/desktop/download/start")
def desktop_download_start(payload: DesktopDownloadStartRequest):
    chosen_fmt = payload.format if (payload.format and payload.format_id == "best") else payload.format_id
    task = _enqueue_desktop_task(
        url=payload.url,
        format_id=chosen_fmt,
        title=payload.title,
        source_type=payload.source_type,
        thumbnail=payload.thumbnail,
        save_dir=payload.save_dir,
        subtitle_url=payload.subtitle_url,
        subtitle_ext=payload.subtitle_ext,
        duration=payload.duration,
        uploader=payload.uploader,
        filesize=payload.filesize,
    )
    return {"success": True, "task": task}


@app.post("/api/desktop/download/batch")
def desktop_download_batch(payload: DesktopDownloadBatchRequest):
    if not payload.items:
        raise HTTPException(status_code=400, detail="No download items provided")
    tasks = []
    for item in payload.items:
        chosen_fmt = item.format_id or item.format or payload.format_id or "best"
        task = _enqueue_desktop_task(
            url=item.url,
            format_id=chosen_fmt,
            title=item.title,
            source_type=item.source_type,
            thumbnail=item.thumbnail,
            save_dir=payload.save_dir,
            subtitle_url=item.subtitle_url,
            subtitle_ext=item.subtitle_ext,
            duration=item.duration,
            uploader=item.uploader,
            filesize=item.filesize,
        )
        tasks.append(task)
    return {"success": True, "tasks": tasks, "count": len(tasks)}


@app.get("/api/desktop/tasks")
def desktop_list_tasks():
    with _desktop_tasks_lock:
        _load_desktop_history_locked()
        tasks = [_snapshot_task(t) for t in reversed(_desktop_tasks.values())]
    return {"success": True, "tasks": tasks}


@app.post("/api/desktop/tasks/clear-completed")
def desktop_clear_completed_tasks():
    removed = 0
    with _desktop_tasks_lock:
        _load_desktop_history_locked()
        to_remove = [
            tid for tid, t in _desktop_tasks.items()
            if t.get("status") in ("completed", "cancelled", "failed")
        ]
        for tid in to_remove:
            ev = _desktop_task_events.pop(tid, None)
            if ev:
                ev.set()
            _desktop_tasks.pop(tid, None)
            removed += 1
        if removed:
            _save_desktop_history_locked()
    return {"success": True, "removed": removed}


@app.post("/api/desktop/task/{task_id}/cancel")
def desktop_cancel_task(task_id: str):
    with _desktop_tasks_lock:
        _load_desktop_history_locked()
        task = _desktop_tasks.get(task_id)
        cancel_event = _desktop_task_events.get(task_id)
        if not task:
            raise HTTPException(status_code=404, detail="Task not found")
        if cancel_event:
            cancel_event.set()
        if task["status"] in ("queued", "downloading", "processing"):
            task["status"] = "cancelled"
            task["speed"] = ""
            task["speed_bytes"] = 0
            task["error"] = "Cancelled by user"
            task["updated_at"] = time.time()
            _save_desktop_history_locked()
        snapshot = _snapshot_task(task)
    return {"success": True, "task": snapshot}


@app.delete("/api/desktop/task/{task_id}")
def desktop_delete_task(task_id: str):
    with _desktop_tasks_lock:
        _load_desktop_history_locked()
        task = _desktop_tasks.get(task_id)
        if not task:
            raise HTTPException(status_code=404, detail="Task not found")
        cancel_event = _desktop_task_events.pop(task_id, None)
        if cancel_event:
            cancel_event.set()
        _desktop_tasks.pop(task_id, None)
        _save_desktop_history_locked()
    return {"success": True, "task_id": task_id}


@app.post("/api/desktop/task/{task_id}/delete-file")
def desktop_delete_task_file(task_id: str):
    settings = _load_desktop_settings()
    with _desktop_tasks_lock:
        task = _desktop_tasks.get(task_id)
        if not task:
            raise HTTPException(status_code=404, detail="Task not found")
        output_path = str(task.get("output_path") or "").strip()
        task_save_dir = str(task.get("save_dir") or settings["save_dir"]).strip()

    if not output_path:
        raise HTTPException(status_code=400, detail="No local output file recorded for this task")

    real_file = os.path.realpath(os.path.expanduser(output_path))
    allowed_roots = [
        os.path.realpath(os.path.expanduser(task_save_dir)),
        os.path.realpath(os.path.expanduser(settings["save_dir"])),
    ]
    in_allowed_dir = False
    for root in allowed_roots:
        try:
            if os.path.commonpath([real_file, root]) == root and real_file != root:
                in_allowed_dir = True
                break
        except ValueError:
            continue

    if not in_allowed_dir:
        raise HTTPException(status_code=403, detail="Refusing to delete file outside configured save directory")

    deleted = False
    if os.path.isfile(real_file):
        try:
            os.remove(real_file)
            deleted = True
        except Exception as exc:
            raise HTTPException(status_code=500, detail=f"Failed to delete local file: {exc}")

    with _desktop_tasks_lock:
        cancel_event = _desktop_task_events.pop(task_id, None)
        if cancel_event:
            cancel_event.set()
        _desktop_tasks.pop(task_id, None)
        _save_desktop_history_locked()

    return {
        "success": True,
        "task_id": task_id,
        "deleted": deleted,
        "filename": os.path.basename(real_file),
    }


def _fetch_merge_source(url: str, tmp_dir: str, kind: str) -> tuple[str, str]:
    """Download a video or audio URL into tmp_dir for /api/desktop/merge."""
    clean_url = _validate_http_url(url)
    _, url_ext = _filename_from_url(clean_url)
    if url_ext in _VIDEO_EXTS or url_ext in _AUDIO_EXTS:
        try:
            path = _download_direct_http(clean_url, tmp_dir, kind, threading.Event())
            return path, _filename_from_url(clean_url, kind)[0]
        except Exception:
            pass

    file_id = str(uuid.uuid4())
    outtmpl = os.path.join(tmp_dir, f"{file_id}.%(ext)s")
    opts = build_video_ydl_opts(download=True, outtmpl=outtmpl)
    if kind == "audio":
        opts["format"] = "bestaudio/best"
        opts.pop("merge_output_format", None)
    else:
        opts["format"] = "bestvideo/best"
    with yt_dlp.YoutubeDL(opts) as ydl:
        info = ydl.extract_info(clean_url, download=True)
    path = find_downloaded_media_file(tmp_dir, file_id, info)
    if not path or not os.path.isfile(path):
        raise FileNotFoundError(f"Failed to download {kind} URL")
    return path, str(info.get("title") or kind)


_STREAM_VIDEO_RE = re.compile(r"Stream\s+#\d+:\d+[^:]*:\s*Video:\s*([a-zA-Z0-9_]+)", re.IGNORECASE)
_STREAM_AUDIO_RE = re.compile(r"Stream\s+#\d+:\d+[^:]*:\s*Audio:\s*([a-zA-Z0-9_]+)", re.IGNORECASE)


def _probe_media_stream_codecs(ffmpeg_bin: str, media_path: str) -> dict[str, str]:
    """Detect primary video and audio codec names using bundled ffmpeg."""
    try:
        proc = subprocess.run(
            [ffmpeg_bin, "-hide_banner", "-i", media_path],
            capture_output=True,
            text=True,
            timeout=15,
        )
        info = (proc.stderr or "") + "\n" + (proc.stdout or "")
    except Exception:
        return {"video": "", "audio": ""}

    v_match = _STREAM_VIDEO_RE.search(info)
    a_match = _STREAM_AUDIO_RE.search(info)
    return {
        "video": v_match.group(1).lower() if v_match else "",
        "audio": a_match.group(1).lower() if a_match else "",
    }


@app.post("/api/desktop/merge")
async def desktop_merge_media(request: Request):
    ffmpeg_bin = FFMPEG_BIN or shutil.which("ffmpeg")
    if not ffmpeg_bin:
        raise HTTPException(status_code=500, detail="FFmpeg not available")

    content_type = (request.headers.get("content-type") or "").lower()
    video_upload = None
    audio_upload = None
    video_url = ""
    audio_url = ""
    output_name = ""
    save_dir_override = ""
    return_file = False

    if "application/json" in content_type:
        try:
            data = await request.json()
        except Exception:
            raise HTTPException(status_code=400, detail="Invalid JSON payload")
        if not isinstance(data, dict):
            raise HTTPException(status_code=400, detail="JSON body must be an object")
        video_url = str(data.get("video_url") or "").strip()
        audio_url = str(data.get("audio_url") or "").strip()
        output_name = str(data.get("output_name") or "").strip()
        save_dir_override = str(data.get("save_dir") or "").strip()
        return_file = bool(data.get("return_file", False))
    else:
        form = await request.form()
        v_field = form.get("video_file") or form.get("video")
        a_field = form.get("audio_file") or form.get("audio")
        if hasattr(v_field, "read") and getattr(v_field, "filename", ""):
            video_upload = v_field
        if hasattr(a_field, "read") and getattr(a_field, "filename", ""):
            audio_upload = a_field
        video_url = str(form.get("video_url") or "").strip()
        audio_url = str(form.get("audio_url") or "").strip()
        output_name = str(form.get("output_name") or "").strip()
        save_dir_override = str(form.get("save_dir") or "").strip()
        raw_ret = str(form.get("return_file") or "").strip().lower()
        return_file = raw_ret in ("1", "true", "yes", "on")

    if not video_upload and not video_url:
        raise HTTPException(status_code=400, detail="Video file or video_url is required")
    if not audio_upload and not audio_url:
        raise HTTPException(status_code=400, detail="Audio file or audio_url is required")

    settings = _load_desktop_settings()
    target_dir = os.path.abspath(os.path.expanduser(save_dir_override)) if save_dir_override else settings["save_dir"]
    os.makedirs(target_dir, exist_ok=True)

    tmp_dir = tempfile.mkdtemp(prefix="snapclone_merge_")
    try:
        video_stem = "merged"
        if video_upload is not None:
            orig_v = os.path.basename(video_upload.filename or "video.mp4")
            v_stem, v_ext = os.path.splitext(orig_v)
            video_stem = v_stem or "merged"
            video_path = os.path.join(tmp_dir, f"in_video{v_ext if v_ext and len(v_ext) <= 10 else '.mp4'}")
            with open(video_path, "wb") as fh:
                while chunk := await video_upload.read(1024 * 1024):
                    fh.write(chunk)
        else:
            video_path, video_stem = _fetch_merge_source(video_url, tmp_dir, "video")

        if audio_upload is not None:
            orig_a = os.path.basename(audio_upload.filename or "audio.m4a")
            _, a_ext = os.path.splitext(orig_a)
            audio_path = os.path.join(tmp_dir, f"in_audio{a_ext if a_ext and len(a_ext) <= 10 else '.m4a'}")
            with open(audio_path, "wb") as fh:
                while chunk := await audio_upload.read(1024 * 1024):
                    fh.write(chunk)
        else:
            audio_path, _ = _fetch_merge_source(audio_url, tmp_dir, "audio")

        v_codecs = _probe_media_stream_codecs(ffmpeg_bin, video_path)
        a_codecs = _probe_media_stream_codecs(ffmpeg_bin, audio_path)
        if not v_codecs["video"]:
            raise HTTPException(status_code=400, detail="所选视频文件中未检测到有效视频流")
        if not a_codecs["audio"]:
            raise HTTPException(status_code=400, detail="所选音频文件中未检测到有效音轨")

        v_tag_args = ["-tag:v", "hvc1"] if v_codecs["video"] == "hevc" else []
        out_tmp = os.path.join(tmp_dir, "merged.mp4")

        merge_attempts = []
        # Only raw-copy audio into MP4 when it is already AAC; MP3/Opus/WAV/FLAC copied into MP4
        # play silently on macOS QuickTime / AVFoundation / Safari, so keep video copy and encode audio to AAC.
        if a_codecs["audio"] == "aac":
            merge_attempts.append((
                "copy",
                [ffmpeg_bin, "-y", "-i", video_path, "-i", audio_path, "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy", *v_tag_args, "-c:a", "copy", "-avoid_negative_ts", "make_zero", "-movflags", "+faststart", "-shortest", out_tmp],
            ))
        merge_attempts.append((
            "copy-video-aac",
            [ffmpeg_bin, "-y", "-i", video_path, "-i", audio_path, "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy", *v_tag_args, "-c:a", "aac", "-b:a", "192k", "-avoid_negative_ts", "make_zero", "-movflags", "+faststart", "-shortest", out_tmp],
        ))
        merge_attempts.append((
            "transcode",
            [ffmpeg_bin, "-y", "-i", video_path, "-i", audio_path, "-map", "0:v:0", "-map", "1:a:0", "-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-avoid_negative_ts", "make_zero", "-movflags", "+faststart", "-shortest", out_tmp],
        ))

        codec_mode = ""
        last_err = ""
        for mode_label, cmd in merge_attempts:
            if os.path.exists(out_tmp):
                os.remove(out_tmp)
            proc = subprocess.run(cmd, capture_output=True, text=True, timeout=600)
            if proc.returncode == 0 and os.path.exists(out_tmp) and os.path.getsize(out_tmp) > 0:
                out_codecs = _probe_media_stream_codecs(ffmpeg_bin, out_tmp)
                if out_codecs["video"] and out_codecs["audio"]:
                    codec_mode = mode_label
                    break
                last_err = "合并结果缺少有效视频或音频流"
                continue
            lines = (proc.stderr or "").strip().splitlines()
            last_err = lines[-1] if lines else "FFmpeg merge failed"

        if not codec_mode:
            raise HTTPException(status_code=400, detail=last_err or "FFmpeg merge failed")

        desired_stem = output_name[:-4] if output_name.lower().endswith(".mp4") else output_name
        if not desired_stem:
            desired_stem = f"{video_stem}_merged"
        final_path = _unique_target_path(target_dir, desired_stem, ".mp4")
        shutil.move(out_tmp, final_path)

        if return_file:
            download_name = os.path.basename(final_path)
            encoded_name = quote(download_name.encode("utf-8"))
            return FileResponse(
                path=final_path,
                media_type="video/mp4",
                headers={"Content-Disposition": f"attachment; filename*=UTF-8''{encoded_name}"},
            )

        return {
            "success": True,
            "output_path": final_path,
            "filename": os.path.basename(final_path),
            "filesize": os.path.getsize(final_path),
            "codec_mode": codec_mode,
            "save_dir": target_dir,
        }
    finally:
        remove_dir(tmp_dir)


def _resolve_desktop_save_dir(save_dir_override: str = "") -> str:
    clean_override = (save_dir_override or "").strip()
    if clean_override:
        target_dir = os.path.abspath(os.path.expanduser(clean_override))
    else:
        target_dir = _load_desktop_settings()["save_dir"]
    os.makedirs(target_dir, exist_ok=True)
    return target_dir


_DESKTOP_AUDIO_FORMATS = {
    "mp3": {"ext": ".mp3", "codec": "libmp3lame", "lossy": True},
    "m4a": {"ext": ".m4a", "codec": "aac", "lossy": True},
    "wav": {"ext": ".wav", "codec": "pcm_s16le", "lossy": False},
    "flac": {"ext": ".flac", "codec": "flac", "lossy": False},
}
_DESKTOP_AUDIO_BITRATES = {"128k", "192k", "320k"}


def _build_desktop_audio_transcode_spec(output_format: str, bitrate: str) -> dict:
    """Validate requested format/bitrate and return FFmpeg codec args and extension."""
    fmt = (output_format or "mp3").strip().lower()
    if fmt not in _DESKTOP_AUDIO_FORMATS:
        raise HTTPException(status_code=400, detail=f"Unsupported audio format: {fmt}")
    meta = _DESKTOP_AUDIO_FORMATS[fmt]
    clean_bitrate = (bitrate or "192k").strip().lower()
    if clean_bitrate not in _DESKTOP_AUDIO_BITRATES:
        clean_bitrate = "192k"
    codec_args = ["-vn", "-c:a", meta["codec"]]
    effective_bitrate = None
    if meta["lossy"]:
        codec_args.extend(["-b:a", clean_bitrate])
        effective_bitrate = clean_bitrate
    return {
        "format": fmt,
        "ext": meta["ext"],
        "bitrate": effective_bitrate,
        "codec_args": codec_args,
    }


@app.post("/api/desktop/convert/mp3")
async def desktop_convert_local_mp3(
    file: UploadFile = File(...),
    save_dir: str = Form(""),
    output_format: str = Form("mp3"),
    bitrate: str = Form("192k"),
):
    """Desktop-native local media transcoder saving directly into configured save_dir."""
    ffmpeg_bin = FFMPEG_BIN or shutil.which("ffmpeg")
    if not ffmpeg_bin:
        raise HTTPException(status_code=500, detail="FFmpeg 未就绪，无法转换本地视频")

    # Unwrap FastAPI Form defaults if invoked directly as a Python coroutine in unit tests.
    save_dir_val = save_dir if isinstance(save_dir, str) else ""
    fmt_val = output_format if isinstance(output_format, str) else "mp3"
    bitrate_val = bitrate if isinstance(bitrate, str) else "192k"
    spec = _build_desktop_audio_transcode_spec(fmt_val, bitrate_val)

    target_dir = _resolve_desktop_save_dir(save_dir_val)
    tmp_dir = tempfile.mkdtemp(prefix="snapclone_mp3_")
    orig_name = os.path.basename(file.filename or "audio.mp4")
    stem, ext = os.path.splitext(orig_name)
    safe_ext = ext if ext and len(ext) <= 10 else ".mp4"
    in_path = os.path.join(tmp_dir, f"input{safe_ext}")
    out_tmp = os.path.join(tmp_dir, f"output{spec['ext']}")

    try:
        with open(in_path, "wb") as out_fh:
            while chunk := await file.read(1024 * 1024):
                out_fh.write(chunk)

        ffmpeg_cmd = [ffmpeg_bin, "-y", "-i", in_path, *spec["codec_args"], out_tmp]
        proc = await asyncio.to_thread(
            subprocess.run,
            ffmpeg_cmd,
            capture_output=True,
            text=True,
            timeout=600,
        )
        if proc.returncode != 0 or not os.path.exists(out_tmp):
            err_tail = (proc.stderr or "").strip().splitlines()[-1:] or ["FFmpeg conversion failed"]
            raise HTTPException(status_code=400, detail=err_tail[0])

        safe_stem = _sanitize_filename(stem, fallback="audio")
        final_path = _unique_target_path(target_dir, safe_stem, spec["ext"])
        shutil.move(out_tmp, final_path)
        return {
            "success": True,
            "output_path": final_path,
            "filename": os.path.basename(final_path),
            "filesize": os.path.getsize(final_path),
            "save_dir": target_dir,
            "format": spec["format"],
            "bitrate": spec["bitrate"],
        }
    finally:
        remove_dir(tmp_dir)


@app.post("/api/desktop/convert/mp3-url")
async def desktop_extract_mp3_url(request: Request):
    """Desktop-native URL-to-MP3 extractor saving into save_dir with the video's title."""
    try:
        data = await request.json()
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid JSON payload")
    if not isinstance(data, dict):
        raise HTTPException(status_code=400, detail="JSON body must be an object")

    raw_url = str(data.get("url") or "").strip()
    if not raw_url:
        raise HTTPException(status_code=400, detail="URL is required")
    url = _validate_http_url(raw_url)
    target_dir = _resolve_desktop_save_dir(str(data.get("save_dir") or ""))

    staging_dir = tempfile.mkdtemp(prefix="snapclone_mp3url_")
    file_id = str(uuid.uuid4())
    outtmpl = os.path.join(staging_dir, f"{file_id}.%(ext)s")

    def run_extract(force_ffmpeg: bool = False, chunk_http: bool = False) -> tuple[str, str]:
        ydl_opts = build_audio_ydl_opts(
            outtmpl=outtmpl,
            force_ffmpeg=force_ffmpeg,
            chunk_http=chunk_http,
        )
        info = _extract_info_with_rate_pacing(
            ydl_opts,
            url,
            download=True,
            before_retry=lambda: cleanup_download_candidates(staging_dir, file_id),
        )
        mp3_candidate = os.path.join(staging_dir, f"{file_id}.mp3")
        downloaded_path = mp3_candidate if os.path.exists(mp3_candidate) else find_downloaded_media_file(staging_dir, file_id, info)
        if not downloaded_path or not os.path.exists(downloaded_path):
            raise FileNotFoundError("Extracted audio file not found")
        info_dict = info if isinstance(info, dict) else {}
        title_out = (str(info_dict.get("title") or "").strip() or str(info_dict.get("id") or "").strip() or "audio")
        return downloaded_path, title_out

    try:
        try:
            downloaded_path, title_out = await asyncio.to_thread(run_extract, False, is_bilibili_url(url))
        except BaseException as exc:
            if should_fallback_to_ffmpeg(url, exc):
                cleanup_download_candidates(staging_dir, file_id)
                try:
                    downloaded_path, title_out = await asyncio.to_thread(run_extract, True, False)
                except BaseException as fallback_error:
                    raise HTTPException(status_code=400, detail=_format_rate_limit_guidance(url, fallback_error))
            else:
                raise HTTPException(status_code=400, detail=_format_rate_limit_guidance(url, exc))

        final_ext = os.path.splitext(downloaded_path)[1].lower() or ".mp3"
        safe_stem = _sanitize_filename(title_out, fallback="audio")
        final_path = _unique_target_path(target_dir, safe_stem, final_ext)
        shutil.move(downloaded_path, final_path)
        return {
            "success": True,
            "output_path": final_path,
            "filename": os.path.basename(final_path),
            "title": title_out,
            "filesize": os.path.getsize(final_path),
            "save_dir": target_dir,
        }
    finally:
        remove_dir(staging_dir)


@app.post("/api/desktop/subtitles/save")
async def desktop_save_subtitle(request: Request):
    """Desktop-native subtitle saver writing SRT/VTT/TXT directly into configured save_dir."""
    try:
        data = await request.json()
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid JSON payload")
    if not isinstance(data, dict):
        raise HTTPException(status_code=400, detail="JSON body must be an object")

    fmt_clean = str(data.get("fmt") or "srt").lower().strip()
    if fmt_clean not in ("srt", "vtt", "txt"):
        fmt_clean = "srt"
    title = str(data.get("title") or "").strip() or "subtitles"
    raw_url = str(data.get("url") or "").strip()
    ext = str(data.get("ext") or "vtt").strip() or "vtt"
    provided_content = data.get("content")
    target_dir = _resolve_desktop_save_dir(str(data.get("save_dir") or ""))

    if isinstance(provided_content, str) and provided_content.strip():
        content_text = provided_content
    elif raw_url and not raw_url.startswith("asr://"):
        parsed = await asyncio.to_thread(fetch_subtitle_text, raw_url, ext)
        if fmt_clean == "txt":
            content_text = parsed["plain_text"]
        elif fmt_clean == "vtt":
            content_text = parsed["vtt_text"]
        else:
            content_text = parsed["srt_text"]
    else:
        raise HTTPException(status_code=400, detail="No subtitle content available to save")

    file_ext = f".{fmt_clean}"
    safe_stem = _sanitize_filename(title, fallback="subtitles")
    final_path = _unique_target_path(target_dir, safe_stem, file_ext)
    with open(final_path, "w", encoding="utf-8") as fh:
        fh.write(content_text)

    return {
        "success": True,
        "output_path": final_path,
        "filename": os.path.basename(final_path),
        "filesize": os.path.getsize(final_path),
        "save_dir": target_dir,
        "fmt": fmt_clean,
    }
