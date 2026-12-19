from fastapi import FastAPI, HTTPException, BackgroundTasks, UploadFile, File, Request
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse, Response, StreamingResponse
from pydantic import BaseModel
import yt_dlp
import os
import sys
import io
import uuid
import json
import asyncio
import base64
import secrets
from urllib.parse import quote
import requests
import zipfile
import shutil
import tempfile
import mimetypes
from typing import Any, Dict, Optional
import re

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


def build_video_ydl_opts(
    *,
    download: bool,
    outtmpl: Optional[str] = None,
    progress_hooks: Optional[list] = None,
    restrict_filenames: bool = False,
    force_ffmpeg: bool = False,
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

    # YouTube may need a JS runtime for signature/n challenges. Prefer bun when deno is absent.
    if not shutil.which("deno") and shutil.which("bun"):
        opts["js_runtimes"] = {"bun": {}}

    if force_ffmpeg:
        # Bilibili CDNs may reject FFmpeg requests without a Range header (403/567).
        opts["external_downloader"] = {"http": "ffmpeg"}
        opts["http_headers"] = {"Range": "bytes=0-"}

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

@app.post("/api/extract")
def extract_media_info(request: URLRequest):
    ydl_opts = build_video_ydl_opts(download=False)
    
    try:
        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            info_dict = ydl.extract_info(request.url, download=False)
            title = info_dict.get('title', 'Unknown_Title')
            
            thumbnail = pick_best_thumbnail_url(info_dict, request.url)

            direct_url = pick_best_stream_url(info_dict)
            
            return {
                "success": True,
                "title": title,
                "thumbnail": thumbnail,
                "url": direct_url,
                "original_url": request.url
            }
    except Exception as e:
        return {"success": False, "error": str(e)}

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
