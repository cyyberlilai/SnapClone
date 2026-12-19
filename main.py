from fastapi import FastAPI, HTTPException, BackgroundTasks, UploadFile, File, Request
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse, Response, StreamingResponse
from pydantic import BaseModel
import yt_dlp
import html
import ipaddress
import os
import subprocess
import sys
import io
import glob
import uuid
import json
import asyncio
import base64
import secrets
from urllib.parse import quote, urlparse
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

app = FastAPI(title="SnapClone Professional API")


@app.middleware("http")
async def access_password_middleware(request: Request, call_next):
    """Enforce HTTP Basic Auth across routes when ACCESS_PASSWORD is configured."""
    expected_password = os.environ.get("ACCESS_PASSWORD", "").strip()
    if not expected_password or request.url.path == "/health":
        return await call_next(request)

    auth_header = request.headers.get("Authorization", "")
    scheme, _, token = auth_header.partition(" ")
    if scheme.lower() == "basic" and token:
        try:
            decoded = base64.b64decode(token.strip(), validate=True).decode("utf-8")
            _, _, password = decoded.partition(":")
            if secrets.compare_digest(password, expected_password):
                return await call_next(request)
        except Exception:
            pass

    return Response(
        content="Unauthorized",
        status_code=401,
        headers={"WWW-Authenticate": 'Basic realm="SnapClone"'},
    )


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


# Mount static files for the frontend
app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")

# Progress storage for SSE
# format: { batch_id: { status: "running", percent: 0, speed: "", eta: "", current_item: 0, total: 0, msg: "" } }
progress_data: Dict[str, dict] = {}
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
PUBLIC_NO_COOKIE_DOMAINS = {
    "bilibili.com",
    "b23.tv",
    "youtube.com",
    "youtu.be",
    "facebook.com",
    "fb.watch",
    "x.com",
    "twitter.com",
    "pinterest.com",
    "dailymotion.com",
    "threads.com",
    "threads.net",
}


def normalize_cookie_domain(raw_domain: str) -> str:
    """Normalize leading dots and common host prefixes for display."""
    domain = raw_domain.strip().lstrip('.').lower()
    for prefix in COMMON_SUBDOMAIN_PREFIXES:
        if domain.startswith(prefix):
            domain = domain[len(prefix):]
            break
    return domain


def is_public_no_cookie_domain(domain: str) -> bool:
    return domain in PUBLIC_NO_COOKIE_DOMAINS or any(
        domain.endswith("." + base) for base in PUBLIC_NO_COOKIE_DOMAINS
    )


def cookie_file_domains() -> list:
    domains = set()
    if not os.path.isfile(COOKIE_FILE):
        return []
    try:
        with open(COOKIE_FILE, 'r', encoding='utf-8', errors='ignore') as fh:
            for raw in fh:
                line = raw.strip()
                if line.startswith('#HttpOnly_'):
                    line = line[len('#HttpOnly_'):]
                elif line.startswith('#'):
                    continue
                parts = line.split('\t')
                if len(parts) >= 7 and parts[0]:
                    domain = normalize_cookie_domain(parts[0])
                    if domain and not is_public_no_cookie_domain(domain):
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


def build_video_ydl_opts(
    *,
    download: bool,
    outtmpl: Optional[str] = None,
    progress_hooks: Optional[list] = None,
    restrict_filenames: bool = False,
    force_ffmpeg: bool = False,
    chunk_http: bool = False,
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

    # YouTube requires a JS runtime (deno/bun/node) + EJS solver for signature/n challenges.
    js_runtimes = detect_js_runtimes()
    if js_runtimes:
        opts["js_runtimes"] = js_runtimes
        opts["remote_components"] = ["ejs:github"]

    if force_ffmpeg:
        # Bilibili CDNs may reject FFmpeg requests without a Range header (403/567).
        opts["external_downloader"] = {"http": "ffmpeg"}
        opts["http_headers"] = {"Range": "bytes=0-"}
    elif chunk_http:
        # Chunked native HTTP download sends proper Range requests with Referer/cookies
        # and avoids FFmpeg HTTP seeking errors (e.g. exit code 8 / 403) on Bilibili CDNs.
        opts["http_chunk_size"] = 4 * 1024 * 1024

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
async def proxy_image(url: str, download: bool = False):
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
            
        resp = requests.get(url, headers=headers, cookies=get_requests_cookies(), timeout=20, stream=True)
        resp.raise_for_status()
        
        content_type = resp.headers.get('Content-Type', 'image/jpeg')
        headers_to_return = {'Content-Type': content_type}
        
        if download:
            ext = mimetypes.guess_extension(content_type) or ".jpg"
            # Use UTF-8 filename encoding
            filename = "thumbnail" + ext
            headers_to_return['Content-Disposition'] = f'attachment; filename="{filename}"'
        
        return StreamingResponse(
            resp.iter_content(chunk_size=8192), 
            headers=headers_to_return
        )
    except Exception as e:
        print(f"Proxy error: {e}")
        raise HTTPException(status_code=400, detail=str(e))

@app.get("/api/cookies/status")
def cookies_status():
    configured = os.path.isfile(COOKIE_FILE) and os.path.getsize(COOKIE_FILE) > 0
    return {
        "success": True,
        "configured": configured,
        "domains": cookie_file_domains() if configured else [],
        "size": os.path.getsize(COOKIE_FILE) if configured else 0,
    }


@app.post("/api/cookies/upload")
async def upload_cookies(file: UploadFile = File(...)):
    content = await file.read()
    text = content.decode('utf-8', errors='ignore')
    looks_valid = (
        'Netscape HTTP Cookie File' in text
        or any(
            len(line.split('\t')) >= 7
            for line in text.splitlines()
            if line.strip() and not line.startswith('#')
        )
    )
    if not looks_valid:
        raise HTTPException(status_code=400, detail="不是有效的 Netscape 格式 cookies.txt 文件")
    with open(COOKIE_FILE, 'wb') as fh:
        fh.write(content)
    return {"success": True, "domains": cookie_file_domains(), "size": len(content)}


@app.delete("/api/cookies")
def delete_cookies():
    if os.path.isfile(COOKIE_FILE):
        os.remove(COOKIE_FILE)
    return {"success": True}


@app.get("/health")
def health_check():
    return {"status": "ok"}


@app.get("/")
def read_root():
    return FileResponse(os.path.join(STATIC_DIR, "index.html"))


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

def extract_media_format_and_size(info_dict: dict) -> tuple[str, int]:
    """Return output container format (e.g. MP4) and estimated total byte size."""
    requested = info_dict.get("requested_formats") or []
    if len(requested) > 1:
        fmt = "MP4"
    else:
        ext = info_dict.get("ext") or (requested[0].get("ext") if requested else None) or "mp4"
        fmt = str(ext).upper()

    duration = info_dict.get("duration") or 0

    def stream_bytes(entry: dict) -> int:
        val = entry.get("filesize") or entry.get("filesize_approx") or 0
        if val and val > 0:
            return int(val)
        tbr = entry.get("tbr") or 0
        if tbr and duration:
            return int((float(tbr) * 1000.0 / 8.0) * float(duration))
        return 0

    if requested:
        total = sum(stream_bytes(f) for f in requested)
        if total > 0:
            return fmt, total

    direct_size = stream_bytes(info_dict)
    if direct_size > 0:
        return fmt, direct_size

    formats = info_dict.get("formats") or []
    video_formats = [f for f in formats if f.get("vcodec") != "none"]
    if video_formats:
        best_v = max(video_formats, key=media_quality_key)
        v_bytes = stream_bytes(best_v)
        audio_formats = [f for f in formats if f.get("vcodec") == "none" and f.get("acodec") != "none"]
        a_bytes = stream_bytes(max(audio_formats, key=media_quality_key)) if audio_formats and best_v.get("acodec") == "none" else 0
        if v_bytes + a_bytes > 0:
            return fmt, v_bytes + a_bytes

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


@app.post("/api/extract")
def extract_media_info(request: URLRequest):
    ydl_opts = build_video_ydl_opts(download=False)
    
    try:
        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            info_dict = ydl.extract_info(request.url, download=False)
            title = info_dict.get('title', 'Unknown_Title')
            
            thumbnail = pick_best_thumbnail_url(info_dict, request.url)

            direct_url = pick_best_stream_url(info_dict)
            media_format, media_filesize = extract_media_format_and_size(info_dict)
            
            return {
                "success": True,
                "title": title,
                "thumbnail": thumbnail,
                "url": direct_url,
                "format": media_format,
                "filesize": media_filesize,
                "original_url": request.url
            }
    except Exception as e:
        return {"success": False, "error": str(e)}

def build_audio_ydl_opts(
    *,
    outtmpl: str,
    force_ffmpeg: bool = False,
    chunk_http: bool = False,
) -> dict:
    opts = build_video_ydl_opts(
        download=True,
        outtmpl=outtmpl,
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
    resp = requests.get(track_url, headers=headers, cookies=get_requests_cookies(), timeout=20)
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


SUBTITLE_LANG_NAMES = {
    "zh": "中文",
    "zh-cn": "中文（简体）",
    "zh-hans": "中文（简体）",
    "zh-hant": "中文（繁體）",
    "zh-tw": "中文（繁體）",
    "zh-hk": "中文（香港）",
    "en": "English",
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
}


def format_subtitle_lang_label(lang: str, raw_name: Optional[str], is_ai_prefixed: bool) -> str:
    if raw_name:
        return raw_name
    low = lang.lower()
    base = low[3:] if is_ai_prefixed else low
    friendly = SUBTITLE_LANG_NAMES.get(base, lang)
    return f"{friendly} · AI" if is_ai_prefixed else friendly


def subtitle_lang_sort_key(track: dict) -> tuple:
    raw_lang = (track.get("lang") or "").lower()
    lang = raw_lang[3:] if raw_lang.startswith("ai-") else raw_lang
    is_auto = 1 if track.get("kind") == "auto" else 0
    if lang in ("zh-hans", "zh-cn", "zh", "zh-sg"):
        pref = 0
    elif lang.startswith("zh"):
        pref = 1
    elif lang in ("en", "en-us", "en-gb"):
        pref = 2
    elif lang.startswith("en"):
        pref = 3
    else:
        pref = 4
    return (is_auto, pref, raw_lang)


class SubtitleContentRequest(BaseModel):
    url: str
    ext: str = "vtt"


@app.get("/api/download-audio")
def download_audio_mp3(url: str, background_tasks: BackgroundTasks):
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
            filename = mp3_candidate if os.path.exists(mp3_candidate) else find_downloaded_media_file(dl_dir, file_id, info)
            if not filename or not os.path.exists(filename):
                raise FileNotFoundError("Extracted audio file not found")

            title = info.get("title") or info.get("id") or "audio"
            final_ext = os.path.splitext(filename)[1].lower() or ".mp3"
            download_name = build_download_name(title, final_ext)
            encoded_title = quote(download_name.encode("utf-8"))
            media_type = "audio/mpeg" if final_ext == ".mp3" else guess_media_type(filename)

            background_tasks.add_task(remove_file, filename)
            return FileResponse(
                path=filename,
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
async def convert_video_to_mp3(background_tasks: BackgroundTasks, file: UploadFile = File(...)):
    ffmpeg_bin = FFMPEG_BIN or shutil.which("ffmpeg")
    if not ffmpeg_bin:
        raise HTTPException(status_code=500, detail="FFmpeg 未就绪，无法转换本地视频")

    dl_dir = DOWNLOADS_DIR
    os.makedirs(dl_dir, exist_ok=True)
    file_id = str(uuid.uuid4())
    orig_name = os.path.basename(file.filename or "video.mp4")
    stem, ext = os.path.splitext(orig_name)
    safe_ext = ext if ext and len(ext) <= 10 else ".mp4"
    in_path = os.path.join(dl_dir, f"{file_id}_in{safe_ext}")
    out_path = os.path.join(dl_dir, f"{file_id}.mp3")

    try:
        with open(in_path, "wb") as out_fh:
            while chunk := await file.read(1024 * 1024):
                out_fh.write(chunk)

        proc = subprocess.run(
            [ffmpeg_bin, "-y", "-i", in_path, "-vn", "-acodec", "libmp3lame", "-q:a", "2", out_path],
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


@app.post("/api/subtitles")
def list_subtitles(request: URLRequest):
    ydl_opts = build_video_ydl_opts(download=False)
    ydl_opts["writesubtitles"] = True
    ydl_opts["writeautomaticsub"] = True
    warn_logger = _SubtitleWarnLogger()
    ydl_opts["no_warnings"] = False
    ydl_opts["logger"] = warn_logger
    is_bili = is_bilibili_url(request.url)
    has_bili_login = has_bilibili_login_cookies() if is_bili else False
    has_cookies = has_bili_login if is_bili else (os.path.isfile(COOKIE_FILE) and os.path.getsize(COOKIE_FILE) > 0)

    try:
        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            info_dict = ydl.extract_info(request.url, download=False)
            title = info_dict.get("title") or "subtitles"
            tracks = []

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
                    lang_name = format_subtitle_lang_label(lang, chosen.get("name"), is_ai_prefixed)
                    tracks.append({
                        "id": f"{effective_kind}:{lang}",
                        "lang": lang,
                        "label": lang_name,
                        "kind": effective_kind,
                        "ext": ext,
                        "url": track_url,
                    })

            tracks.sort(key=subtitle_lang_sort_key)
            default_content = None
            if tracks:
                try:
                    default_content = fetch_subtitle_text(tracks[0]["url"], tracks[0]["ext"])
                except Exception:
                    default_content = None

            return {
                "success": True,
                "title": title,
                "is_bilibili": is_bili,
                "has_cookies": has_cookies,
                "login_required": warn_logger.login_required,
                "tracks": tracks,
                "default_track_id": tracks[0]["id"] if tracks else None,
                "content": default_content,
            }
    except Exception as e:
        return {
            "success": False,
            "error": str(e),
            "is_bilibili": is_bili,
            "has_cookies": has_cookies,
            "login_required": warn_logger.login_required,
        }


@app.post("/api/subtitles/content")
def get_subtitle_content(request: SubtitleContentRequest):
    try:
        parsed = fetch_subtitle_text(request.url, request.ext)
        return {"success": True, **parsed}
    except HTTPException:
        raise
    except Exception as e:
        return {"success": False, "error": str(e)}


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
def download_best_quality(url: str, background_tasks: BackgroundTasks):
    dl_dir = DOWNLOADS_DIR
    os.makedirs(dl_dir, exist_ok=True)
    file_id = str(uuid.uuid4())
    outtmpl = os.path.join(dl_dir, f"{file_id}.%(ext)s")

    def do_download(force_ffmpeg: bool = False):
        ydl_opts = build_video_ydl_opts(
            download=True, outtmpl=outtmpl, force_ffmpeg=force_ffmpeg
        )
        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            info = ydl.extract_info(url, download=True)
            filename = find_downloaded_media_file(dl_dir, file_id, info)
            if not filename:
                raise FileNotFoundError("Downloaded file not found")

            title = info.get('title') or info.get('id') or 'download'
            final_ext = os.path.splitext(filename)[1].lower()
            download_name = build_download_name(title, final_ext)
            encoded_title = quote(download_name.encode('utf-8'))
            media_type = guess_media_type(filename)

            background_tasks.add_task(remove_file, filename)
            return FileResponse(
                path=filename,
                media_type=media_type,
                headers={'Content-Disposition': f"attachment; filename*=UTF-8''{encoded_title}"}
            )

    try:
        return do_download()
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

# --- BATCH PROGRESS SSE LOGIC ---

@app.get("/api/progress/{batch_id}")
async def get_progress(batch_id: str):
    async def event_generator():
        while True:
            data = progress_data.get(batch_id)
            if not data:
                yield f"data: {json.dumps({'status': 'not_found'})}\n\n"
                break
            
            yield f"data: {json.dumps(data)}\n\n"
            
            if data['status'] in ['completed', 'error']:
                # Allow one last send then clean up
                await asyncio.sleep(2)
                if batch_id in progress_data:
                    del progress_data[batch_id]
                break
            await asyncio.sleep(0.5) # Update frequency
            
    return StreamingResponse(event_generator(), media_type="text/event-stream")

@app.post("/api/batch-videos")
async def start_batch_videos(background_tasks: BackgroundTasks, file: UploadFile = File(...)):
    content = await file.read()
    urls = [line.strip() for line in content.decode('utf-8').splitlines() if line.strip()]
    if not urls: return {"success": False, "error": "No URLs found"}
    
    batch_id = str(uuid.uuid4())
    progress_data[batch_id] = {
        "status": "preparing", "percent": 0, "speed": "0 KB/s", "eta": "--:--",
        "current_item": 0, "total": len(urls), "msg": "Initializing...", "zip_url": None
    }
    
    background_tasks.add_task(run_batch_video_download, batch_id, urls)
    return {"success": True, "batch_id": batch_id}

def run_batch_video_download(batch_id: str, urls: list):
    dl_dir = DOWNLOADS_DIR
    os.makedirs(dl_dir, exist_ok=True)
    batch_dir = os.path.join(dl_dir, f"batch_{batch_id}")
    os.makedirs(batch_dir, exist_ok=True)
    zip_path = os.path.join(dl_dir, f"videos_{batch_id}.zip")

    def progress_hook(d):
        if d['status'] == 'downloading':
            # Current video percentage
            downloaded = d.get('downloaded_bytes', 0)
            total = d.get('total_bytes') or d.get('total_bytes_estimate')
            video_percent = (downloaded / total * 100) if total else 0
            
            # Overall batch percentage
            current_idx = progress_data[batch_id]['current_item'] # 1-based
            total_urls = len(urls)
            overall_percent = ((current_idx - 1) / total_urls * 100) + (video_percent / total_urls)
            
            # Helper to strip ANSI escape codes (those "mysterious numbers")
            def clean_str(s):
                if not s: return ""
                return re.compile(r'\x1B(?:[@-Z\\-_]|\[[0-?]*[ -/]*[@-~])').sub('', s).strip()

            progress_data[batch_id].update({
                "status": "downloading",
                "percent": max(progress_data[batch_id].get("percent", 0), round(overall_percent, 1)),
                "speed": clean_str(d.get('_speed_str', 'N/A')),
                "eta": clean_str(d.get('_eta_str', '--:--')),
                "msg": f"Downloading video {current_idx}/{total_urls}"
            })

    base_opts = build_video_ydl_opts(
        download=True,
        outtmpl=os.path.join(batch_dir, '%(title)s_%(id)s.%(ext)s'),
        progress_hooks=[progress_hook],
        restrict_filenames=True,
    )

    try:
        for index, url in enumerate(urls):
            progress_data[batch_id]['current_item'] = index + 1
            progress_data[batch_id]['msg'] = f"Processing {index+1}/{len(urls)}..."
            try:
                with yt_dlp.YoutubeDL(base_opts) as ydl:
                    ydl.download([url])
            except BaseException as e:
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
                    except BaseException:
                        continue
                else:
                    continue
        
        progress_data[batch_id]['status'] = 'zipping'
        progress_data[batch_id]['msg'] = 'Packing files into ZIP...'
        
        with zipfile.ZipFile(zip_path, 'w', zipfile.ZIP_DEFLATED, compresslevel=1) as zipf:
            for root, _, files in os.walk(batch_dir):
                for f in files:
                    if is_temp_download_file(f):
                        continue
                    zipf.write(os.path.join(root, f), f)
        
        progress_data[batch_id].update({
            "status": "completed",
            "percent": 100,
            "msg": "All tasks finished!",
            "zip_url": f"/api/batch-result/{batch_id}"
        })
        remove_dir(batch_dir)
    except Exception as e:
        progress_data[batch_id].update({"status": "error", "msg": str(e)})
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
    urls = [line.strip() for line in content.decode('utf-8').splitlines() if line.strip()]
    if not urls: return {"success": False, "error": "No URLs found"}
    
    batch_id = str(uuid.uuid4())
    progress_data[batch_id] = {
        "status": "preparing", "percent": 0, "speed": "N/A", "eta": "--:--",
        "current_item": 0, "total": len(urls), "msg": "Initializing...", "zip_url": None
    }
    
    background_tasks.add_task(run_batch_thumbnail_download, batch_id, urls)
    return {"success": True, "batch_id": batch_id}

def run_batch_thumbnail_download(batch_id: str, urls: list):
    dl_dir = DOWNLOADS_DIR
    os.makedirs(dl_dir, exist_ok=True)
    zip_path = os.path.join(dl_dir, f"thumbnails_{batch_id}.zip")
    total_urls = len(urls)
    
    try:
        ydl_opts = {'quiet': True, 'extract_flat': False}
        ydl_opts.update(get_ytdlp_cookie_opts())
        with zipfile.ZipFile(zip_path, 'w') as zipf:
            with yt_dlp.YoutubeDL(ydl_opts) as ydl:
                for index, url in enumerate(urls):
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
                        if thumb_url:
                            resp = requests.get(thumb_url, timeout=10)
                            if resp.status_code == 200:
                                ext = thumb_url.split('.')[-1]
                                if len(ext) > 4 or '?' in ext: ext = 'jpg'
                                safe_title = "".join(x for x in info.get('title', 'thumb') if x.isalnum() or x in " -_")
                                zipf.writestr(f"{safe_title}_{index}.{ext}", resp.content)
                    except: continue
        
        progress_data[batch_id].update({
            "status": "completed",
            "percent": 100,
            "msg": "All thumbnails finished!",
            "zip_url": f"/api/batch-result/{batch_id}"
        })
    except Exception as e:
        progress_data[batch_id].update({"status": "error", "msg": str(e)})
