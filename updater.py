"""GitHub Releases silent background updater for SnapClone Desktop."""

from __future__ import annotations

import json
import os
import platform
import re
import shlex
import shutil
import signal
import subprocess
import sys
import tempfile
import threading
import time
import urllib.parse
import webbrowser
from typing import Any, Callable, Optional

import requests

from app_version import APP_VERSION, GITHUB_REPO

CHECK_INTERVAL_SECONDS = 4 * 3600
CHECK_COOLDOWN_SECONDS = 600
REQUEST_TIMEOUT_SECONDS = 15
DOWNLOAD_CHUNK_BYTES = 256 * 1024

_SEMVER_RE = re.compile(r"^\s*[vV]?(\d+)(?:\.(\d+))?(?:\.(\d+))?(?:[-+].*)?$")


def parse_version(raw: str) -> Optional[tuple[int, int, int]]:
    """Parse a tag/version string like 'v1.2.3' or '1.2' into a (major, minor, patch) tuple."""
    if not raw:
        return None
    match = _SEMVER_RE.match(str(raw).strip())
    if not match:
        return None
    major = int(match.group(1))
    minor = int(match.group(2) or 0)
    patch = int(match.group(3) or 0)
    return (major, minor, patch)


def is_newer_version(latest: str, current: str = APP_VERSION) -> bool:
    """Return True only when `latest` parses as strictly newer than `current`."""
    latest_v = parse_version(latest)
    current_v = parse_version(current)
    if latest_v is None or current_v is None:
        return False
    return latest_v > current_v


def detect_platform_key() -> str:
    """Identify the current OS/architecture bucket used to match GitHub Release assets."""
    machine = platform.machine().lower()
    if sys.platform == "darwin":
        if machine in ("arm64", "aarch64"):
            return "macos-arm64"
        return "macos-intel"
    if os.name == "nt" or sys.platform.startswith("win"):
        return "windows-x64"
    return "linux"


def _asset_score(name: str, platform_key: str) -> int:
    low = name.lower()
    if low.endswith((".sha256", ".sig", ".asc", ".txt", ".json", ".blockmap")):
        return -1

    if platform_key == "macos-arm64":
        if low == "snapclone-macos-applesilicon.zip":
            return 100
        if low == "snapclone-macos-applesilicon.dmg":
            return 95
        if ("applesilicon" in low or "arm64" in low or "aarch64" in low) and low.endswith(".zip"):
            return 85
        if ("applesilicon" in low or "arm64" in low or "aarch64" in low) and low.endswith(".dmg"):
            return 80
        if "mac" in low and "intel" not in low and "x86_64" not in low and "amd64" not in low:
            if low.endswith(".zip"):
                return 60
            if low.endswith(".dmg"):
                return 55
        return -1

    if platform_key == "macos-intel":
        if low == "snapclone-macos-intel.zip":
            return 100
        if low == "snapclone-macos-intel.dmg":
            return 95
        if ("intel" in low or "x86_64" in low or "amd64" in low) and low.endswith(".zip"):
            return 85
        if ("intel" in low or "x86_64" in low or "amd64" in low) and low.endswith(".dmg"):
            return 80
        if "mac" in low and "arm64" not in low and "applesilicon" not in low:
            if low.endswith(".zip"):
                return 60
            if low.endswith(".dmg"):
                return 55
        return -1

    if platform_key == "windows-x64":
        if low == "snapclone-windows-x64-setup.exe":
            return 100
        if low.endswith(".exe") and ("setup" in low or "installer" in low or "snapclone" in low):
            return 85
        if low.endswith(".exe"):
            return 75
        if low.endswith(".zip") and ("win" in low or "x64" in low):
            return 50
        return -1

    return -1


def select_release_asset(assets: list[dict[str, Any]], platform_key: Optional[str] = None) -> Optional[dict[str, Any]]:
    """Select the best matching binary asset from GitHub Release assets."""
    if not assets:
        return None
    key = platform_key or detect_platform_key()
    best_asset: Optional[dict[str, Any]] = None
    best_score = -1
    for asset in assets:
        if not isinstance(asset, dict):
            continue
        name = str(asset.get("name") or "")
        dl_url = str(asset.get("browser_download_url") or "")
        if not name or not dl_url:
            continue
        score = _asset_score(name, key)
        if score > best_score:
            best_score = score
            best_asset = asset
    return best_asset


def resolve_macos_app_bundle(executable_path: Optional[str] = None) -> Optional[str]:
    """Return the enclosing `.app` bundle path when running from a frozen macOS `.app`."""
    if sys.platform != "darwin":
        return None
    exe = os.path.abspath(executable_path or sys.executable)
    parts = exe.split(os.sep)
    for idx in range(len(parts) - 1, -1, -1):
        if parts[idx].endswith(".app"):
            candidate = os.sep.join(parts[: idx + 1]) or "/"
            if os.path.isdir(candidate):
                return candidate
    return None


def _is_writable_bundle_target(app_bundle: str) -> bool:
    real = os.path.realpath(app_bundle)
    if real.startswith("/Volumes/"):
        return False
    parent = os.path.dirname(real)
    return os.access(real, os.W_OK) and os.access(parent, os.W_OK)


class DesktopUpdater:
    """Manages GitHub Releases polling, silent download, and restart-to-update."""

    def __init__(
        self,
        data_dir: str,
        current_version: str = APP_VERSION,
        github_repo: str = GITHUB_REPO,
        cloud_check: Optional[Callable[[], bool]] = None,
        active_tasks_check: Optional[Callable[[], int]] = None,
    ) -> None:
        self.data_dir = data_dir
        self.current_version = current_version
        self.github_repo = github_repo
        self._cloud_check = cloud_check or (lambda: False)
        self._active_tasks_check = active_tasks_check or (lambda: 0)
        self._shutdown_callbacks: list[Callable[[], None]] = []
        self._lock = threading.Lock()
        self._bg_started = False
        self._stop_event = threading.Event()
        self._state: dict[str, Any] = {
            "status": "idle",  # idle | checking | up_to_date | downloading | ready | available | error
            "latest_tag": "",
            "release_name": "",
            "release_notes": "",
            "release_url": "",
            "asset_name": "",
            "asset_path": "",
            "asset_size": 0,
            "downloaded_bytes": 0,
            "progress": 0,
            "can_auto_restart": False,
            "install_mode": "none",  # macos_bundle | macos_dmg_open | windows_installer | browser_release | none
            "last_checked_at": 0.0,
            "error": "",
        }

    def updates_root(self) -> str:
        return os.path.join(self.data_dir, "updates")

    def register_shutdown_callback(self, cb: Callable[[], None]) -> None:
        with self._lock:
            if cb not in self._shutdown_callbacks:
                self._shutdown_callbacks.append(cb)

    def _is_enabled(self) -> bool:
        if self._cloud_check():
            return False
        if os.environ.get("SNAPCLONE_DISABLE_UPDATER", "").strip().lower() in ("1", "true", "yes", "on"):
            return False
        return True

    def _is_frozen(self) -> bool:
        return bool(getattr(sys, "frozen", False))

    def _resolve_install_mode(self, asset_name: str) -> tuple[str, bool]:
        """Determine how an update asset can be applied on this system."""
        low = (asset_name or "").lower()
        if not self._is_frozen() or not low:
            return "browser_release", False

        if sys.platform == "darwin":
            app_bundle = resolve_macos_app_bundle()
            if app_bundle and _is_writable_bundle_target(app_bundle) and low.endswith((".dmg", ".zip")):
                return "macos_bundle", True
            if low.endswith(".dmg"):
                return "macos_dmg_open", True
            return "browser_release", False

        if os.name == "nt":
            if low.endswith(".exe"):
                return "windows_installer", True
            return "browser_release", False

        return "browser_release", False

    def _prune_old_updates(self, keep_tag: str) -> None:
        root = self.updates_root()
        if not os.path.isdir(root):
            return
        safe_keep = re.sub(r"[^A-Za-z0-9._-]+", "_", keep_tag)
        for entry in os.listdir(root):
            if entry == safe_keep:
                continue
            full = os.path.join(root, entry)
            try:
                if os.path.isdir(full):
                    shutil.rmtree(full, ignore_errors=True)
                else:
                    os.remove(full)
            except Exception:
                pass

    def get_status(self) -> dict[str, Any]:
        enabled = self._is_enabled()
        with self._lock:
            snap = dict(self._state)
        active_tasks = 0
        try:
            active_tasks = int(self._active_tasks_check() or 0)
        except Exception:
            active_tasks = 0
        return {
            "success": True,
            "enabled": enabled,
            "current_version": self.current_version,
            "github_repo": self.github_repo,
            "status": snap["status"] if enabled else "disabled",
            "ready": enabled and snap["status"] == "ready",
            "available": enabled and snap["status"] in ("ready", "available"),
            "can_auto_restart": enabled and bool(snap["can_auto_restart"]),
            "install_mode": snap["install_mode"] if enabled else "none",
            "release_name": snap["release_name"],
            "release_notes": snap["release_notes"],
            "release_url": snap["release_url"],
            "progress": snap["progress"],
            "active_tasks": active_tasks,
            "last_checked_at": snap["last_checked_at"],
            "error": snap["error"],
        }

    def start_background_loop(self) -> None:
        """Launch a daemon thread that silently checks GitHub Releases on startup and periodically."""
        if not self._is_enabled():
            return
        with self._lock:
            if self._bg_started:
                return
            self._bg_started = True

        def _loop() -> None:
            # Delay initial check slightly so local UI/server startup stays instant.
            if self._stop_event.wait(3.0):
                return
            while not self._stop_event.is_set():
                try:
                    self.check_and_stage_sync(force=False)
                except Exception:
                    pass
                if self._stop_event.wait(CHECK_INTERVAL_SECONDS):
                    return

        thread = threading.Thread(target=_loop, name="snapclone-updater", daemon=True)
        thread.start()

    def trigger_check_async(self, force: bool = False) -> None:
        if not self._is_enabled():
            return
        with self._lock:
            status = self._state["status"]
            elapsed = time.time() - float(self._state["last_checked_at"] or 0.0)
            if status in ("checking", "downloading"):
                return
            if not force and status == "ready":
                return
            if not force and elapsed < CHECK_COOLDOWN_SECONDS:
                return

        thread = threading.Thread(
            target=self.check_and_stage_sync,
            kwargs={"force": force},
            name="snapclone-update-check",
            daemon=True,
        )
        thread.start()

    def check_and_stage_sync(self, force: bool = False) -> dict[str, Any]:
        """Check GitHub Releases API; if newer version exists with binary asset, silently download it."""
        if not self._is_enabled():
            return self.get_status()

        with self._lock:
            status = self._state["status"]
            elapsed = time.time() - float(self._state["last_checked_at"] or 0.0)
            if status in ("checking", "downloading"):
                return self.get_status()
            if not force and elapsed < CHECK_COOLDOWN_SECONDS and status in ("up_to_date", "ready", "available"):
                return self.get_status()
            prev_ready_tag = self._state["latest_tag"] if status == "ready" else ""
            prev_ready_path = self._state["asset_path"] if status == "ready" else ""
            if status not in ("ready", "available"):
                self._state["status"] = "checking"
                self._state["error"] = ""

        api_url = f"https://api.github.com/repos/{self.github_repo}/releases/latest"
        headers = {
            "Accept": "application/vnd.github+json",
            "User-Agent": "SnapClone-Desktop-Updater",
        }

        try:
            resp = requests.get(api_url, headers=headers, timeout=REQUEST_TIMEOUT_SECONDS)
            if resp.status_code == 404:
                with self._lock:
                    self._state.update({
                        "status": "up_to_date",
                        "last_checked_at": time.time(),
                        "error": "",
                    })
                return self.get_status()
            resp.raise_for_status()
            release = resp.json()
        except Exception as exc:
            with self._lock:
                # Preserve ready/available state if a periodic recheck fails offline.
                if self._state["status"] not in ("ready", "available"):
                    self._state["status"] = "idle"
                self._state["last_checked_at"] = time.time()
                self._state["error"] = str(exc)
            return self.get_status()

        if release.get("draft") or release.get("prerelease"):
            with self._lock:
                self._state.update({"status": "up_to_date", "last_checked_at": time.time(), "error": ""})
            return self.get_status()

        tag_name = str(release.get("tag_name") or "").strip()
        if not is_newer_version(tag_name, self.current_version):
            with self._lock:
                self._state.update({
                    "status": "up_to_date",
                    "latest_tag": tag_name,
                    "last_checked_at": time.time(),
                    "error": "",
                })
            return self.get_status()

        release_name = str(release.get("name") or tag_name).strip()
        release_notes = str(release.get("body") or "").strip()
        release_url = str(release.get("html_url") or f"https://github.com/{self.github_repo}/releases/latest").strip()
        assets = release.get("assets") if isinstance(release.get("assets"), list) else []
        asset = select_release_asset(assets)

        if not asset:
            with self._lock:
                self._state.update({
                    "status": "available",
                    "latest_tag": tag_name,
                    "release_name": release_name,
                    "release_notes": release_notes,
                    "release_url": release_url,
                    "asset_name": "",
                    "asset_path": "",
                    "asset_size": 0,
                    "downloaded_bytes": 0,
                    "progress": 0,
                    "can_auto_restart": False,
                    "install_mode": "browser_release",
                    "last_checked_at": time.time(),
                    "error": "",
                })
            return self.get_status()

        asset_name = os.path.basename(str(asset.get("name") or "update.bin"))
        asset_url = str(asset.get("browser_download_url") or "")
        expected_size = int(asset.get("size") or 0)
        install_mode, can_auto = self._resolve_install_mode(asset_name)

        # If running from source or platform cannot auto-download/install, surface release availability.
        if not self._is_frozen() or install_mode == "browser_release":
            with self._lock:
                self._state.update({
                    "status": "available",
                    "latest_tag": tag_name,
                    "release_name": release_name,
                    "release_notes": release_notes,
                    "release_url": release_url,
                    "asset_name": asset_name,
                    "asset_path": "",
                    "asset_size": expected_size,
                    "downloaded_bytes": 0,
                    "progress": 0,
                    "can_auto_restart": False,
                    "install_mode": "browser_release",
                    "last_checked_at": time.time(),
                    "error": "",
                })
            return self.get_status()

        safe_tag = re.sub(r"[^A-Za-z0-9._-]+", "_", tag_name) or "latest"
        stage_dir = os.path.join(self.updates_root(), safe_tag)
        os.makedirs(stage_dir, exist_ok=True)
        target_path = os.path.join(stage_dir, asset_name)

        # Reuse already-staged file if same tag and valid size.
        if (
            os.path.isfile(target_path)
            and os.path.getsize(target_path) > 0
            and (expected_size <= 0 or os.path.getsize(target_path) == expected_size)
        ) or (prev_ready_tag == tag_name and prev_ready_path and os.path.isfile(prev_ready_path)):
            staged = target_path if os.path.isfile(target_path) else prev_ready_path
            size_now = os.path.getsize(staged)
            with self._lock:
                self._state.update({
                    "status": "ready",
                    "latest_tag": tag_name,
                    "release_name": release_name,
                    "release_notes": release_notes,
                    "release_url": release_url,
                    "asset_name": asset_name,
                    "asset_path": staged,
                    "asset_size": size_now,
                    "downloaded_bytes": size_now,
                    "progress": 100,
                    "can_auto_restart": can_auto,
                    "install_mode": install_mode,
                    "last_checked_at": time.time(),
                    "error": "",
                })
            return self.get_status()

        self._prune_old_updates(tag_name)

        with self._lock:
            self._state.update({
                "status": "downloading",
                "latest_tag": tag_name,
                "release_name": release_name,
                "release_notes": release_notes,
                "release_url": release_url,
                "asset_name": asset_name,
                "asset_path": "",
                "asset_size": expected_size,
                "downloaded_bytes": 0,
                "progress": 0,
                "can_auto_restart": can_auto,
                "install_mode": install_mode,
                "last_checked_at": time.time(),
                "error": "",
            })

        part_path = f"{target_path}.part"
        try:
            with requests.get(
                asset_url,
                headers={"User-Agent": "SnapClone-Desktop-Updater"},
                stream=True,
                timeout=(REQUEST_TIMEOUT_SECONDS, 60),
                allow_redirects=True,
            ) as dl_resp:
                dl_resp.raise_for_status()
                header_len = int(dl_resp.headers.get("Content-Length") or 0)
                total_size = expected_size or header_len
                downloaded = 0
                with open(part_path, "wb") as fh:
                    for chunk in dl_resp.iter_content(chunk_size=DOWNLOAD_CHUNK_BYTES):
                        if self._stop_event.is_set():
                            raise RuntimeError("Updater stopped")
                        if not chunk:
                            continue
                        fh.write(chunk)
                        downloaded += len(chunk)
                        pct = int(downloaded * 100 / total_size) if total_size > 0 else 0
                        with self._lock:
                            self._state["downloaded_bytes"] = downloaded
                            self._state["asset_size"] = total_size
                            self._state["progress"] = min(99, max(0, pct))

            actual_size = os.path.getsize(part_path)
            if actual_size <= 0:
                raise RuntimeError("Downloaded update file is empty")
            if expected_size > 0 and actual_size != expected_size:
                raise RuntimeError(f"Update size mismatch: {actual_size} != {expected_size}")

            os.replace(part_path, target_path)
            with self._lock:
                self._state.update({
                    "status": "ready",
                    "asset_path": target_path,
                    "asset_size": actual_size,
                    "downloaded_bytes": actual_size,
                    "progress": 100,
                    "last_checked_at": time.time(),
                    "error": "",
                })
        except Exception as exc:
            try:
                if os.path.exists(part_path):
                    os.remove(part_path)
            except Exception:
                pass
            with self._lock:
                # Fall back to 'available' so user can still open the GitHub Release page manually.
                self._state.update({
                    "status": "available",
                    "asset_path": "",
                    "downloaded_bytes": 0,
                    "progress": 0,
                    "can_auto_restart": False,
                    "install_mode": "browser_release",
                    "last_checked_at": time.time(),
                    "error": str(exc),
                })

        return self.get_status()

    def _schedule_process_exit(self) -> None:
        callbacks = list(self._shutdown_callbacks)

        def _exit_worker() -> None:
            time.sleep(0.35)
            for cb in callbacks:
                try:
                    cb()
                except Exception:
                    pass
            time.sleep(0.25)
            try:
                os.kill(os.getpid(), signal.SIGTERM)
            except Exception:
                pass
            time.sleep(0.8)
            os._exit(0)

        threading.Thread(target=_exit_worker, name="snapclone-update-exit", daemon=True).start()

    def _spawn_macos_bundle_updater(self, asset_path: str, target_app: str) -> None:
        pid = os.getpid()
        fd, script_path = tempfile.mkstemp(prefix="snapclone_update_", suffix=".sh")
        os.close(fd)

        q_asset = shlex.quote(asset_path)
        q_target = shlex.quote(os.path.realpath(target_app))
        q_script = shlex.quote(script_path)
        is_dmg = asset_path.lower().endswith(".dmg")

        if is_dmg:
            extract_block = f"""
MNT=$(mktemp -d /tmp/snapclone_mnt.XXXXXX)
cleanup() {{
  hdiutil detach "$MNT" -quiet >/dev/null 2>&1 || true
  rm -rf "$MNT" "$STAGE" {q_script} >/dev/null 2>&1 || true
}}
trap cleanup EXIT
hdiutil attach {q_asset} -nobrowse -readonly -mountpoint "$MNT" >/dev/null 2>&1
NEW_APP="$MNT/SnapClone.app"
if [ ! -d "$NEW_APP" ]; then
  NEW_APP=$(find "$MNT" -maxdepth 2 -name "*.app" -type d | head -n 1)
fi
"""
        else:
            extract_block = f"""
cleanup() {{
  rm -rf "$STAGE" {q_script} >/dev/null 2>&1 || true
}}
trap cleanup EXIT
ditto -xk {q_asset} "$STAGE" >/dev/null 2>&1
NEW_APP=$(find "$STAGE" -maxdepth 3 -name "*.app" -type d | head -n 1)
"""

        script = f"""#!/bin/sh
set -e
PID={pid}
TARGET_APP={q_target}
STAGE=$(mktemp -d /tmp/snapclone_stage.XXXXXX)
i=0
while kill -0 "$PID" 2>/dev/null; do
  i=$((i + 1))
  if [ "$i" -ge 150 ]; then
    break
  fi
  sleep 0.1
done
{extract_block}
if [ -z "$NEW_APP" ] || [ ! -d "$NEW_APP" ]; then
  open {q_asset} >/dev/null 2>&1 || true
  exit 1
fi
BACKUP_APP="${{TARGET_APP}}.bak.$$"
rm -rf "$BACKUP_APP"
if [ -d "$TARGET_APP" ]; then
  mv "$TARGET_APP" "$BACKUP_APP"
fi
if ditto "$NEW_APP" "$TARGET_APP"; then
  rm -rf "$BACKUP_APP"
  xattr -dr com.apple.quarantine "$TARGET_APP" >/dev/null 2>&1 || true
  open -n "$TARGET_APP" >/dev/null 2>&1 || true
else
  rm -rf "$TARGET_APP"
  if [ -d "$BACKUP_APP" ]; then
    mv "$BACKUP_APP" "$TARGET_APP"
  fi
  open {q_asset} >/dev/null 2>&1 || true
  exit 1
fi
"""
        with open(script_path, "w", encoding="utf-8") as fh:
            fh.write(script)
        os.chmod(script_path, 0o700)
        subprocess.Popen(
            ["/bin/sh", script_path],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            start_new_session=True,
        )

    def _spawn_windows_installer_updater(self, installer_path: str, exe_path: str) -> None:
        pid = os.getpid()
        fd, script_path = tempfile.mkstemp(prefix="snapclone_update_", suffix=".ps1")
        os.close(fd)

        ps_installer = installer_path.replace("'", "''")
        ps_exe = exe_path.replace("'", "''")
        ps_self = script_path.replace("'", "''")

        ps_script = f"""$ErrorActionPreference = 'SilentlyContinue'
$targetPid = {pid}
for ($i = 0; $i -lt 150; $i++) {{
    if (-not (Get-Process -Id $targetPid -ErrorAction SilentlyContinue)) {{ break }}
    Start-Sleep -Milliseconds 150
}}
$proc = Start-Process -FilePath '{ps_installer}' -ArgumentList '/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART','/CLOSEAPPLICATIONS' -Wait -PassThru
if (Test-Path '{ps_exe}') {{
    Start-Process -FilePath '{ps_exe}'
}}
Remove-Item -LiteralPath '{ps_self}' -Force -ErrorAction SilentlyContinue
"""
        with open(script_path, "w", encoding="utf-8") as fh:
            fh.write(ps_script)

        ps_bin = shutil.which("powershell") or shutil.which("pwsh") or "powershell.exe"
        creation_flags = getattr(subprocess, "DETACHED_PROCESS", 0) | getattr(subprocess, "CREATE_NEW_PROCESS_GROUP", 0)
        subprocess.Popen(
            [ps_bin, "-NoProfile", "-ExecutionPolicy", "Bypass", "-WindowStyle", "Hidden", "-File", script_path],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            creationflags=creation_flags,
        )

    def apply_update(self) -> dict[str, Any]:
        """Apply the staged update and trigger clean restart, or open release page fallback."""
        if not self._is_enabled():
            return {"success": False, "detail": "Updater is disabled in cloud deployment."}

        with self._lock:
            snap = dict(self._state)

        if snap["status"] == "available" or snap["install_mode"] == "browser_release":
            release_url = snap.get("release_url") or f"https://github.com/{self.github_repo}/releases/latest"
            parsed = urllib.parse.urlparse(release_url)
            if parsed.scheme in ("http", "https"):
                try:
                    webbrowser.open(release_url)
                except Exception:
                    pass
            return {
                "success": True,
                "action": "opened_release",
                "restarting": False,
                "release_url": release_url,
            }

        if snap["status"] != "ready" or not snap["asset_path"] or not os.path.isfile(snap["asset_path"]):
            return {"success": False, "detail": "No downloaded update is ready yet."}

        asset_path = snap["asset_path"]
        mode = snap["install_mode"]

        if mode == "macos_bundle":
            target_app = resolve_macos_app_bundle()
            if not target_app or not _is_writable_bundle_target(target_app):
                subprocess.Popen(["open", asset_path])
                return {
                    "success": True,
                    "action": "opened_installer",
                    "restarting": False,
                    "asset_path": asset_path,
                }
            self._spawn_macos_bundle_updater(asset_path, target_app)
            self._schedule_process_exit()
            return {"success": True, "action": "restarting", "restarting": True}

        if mode == "macos_dmg_open":
            subprocess.Popen(["open", asset_path])
            return {
                "success": True,
                "action": "opened_installer",
                "restarting": False,
                "asset_path": asset_path,
            }

        if mode == "windows_installer":
            self._spawn_windows_installer_updater(asset_path, sys.executable)
            self._schedule_process_exit()
            return {"success": True, "action": "restarting", "restarting": True}

        release_url = snap.get("release_url") or f"https://github.com/{self.github_repo}/releases/latest"
        try:
            webbrowser.open(release_url)
        except Exception:
            pass
        return {
            "success": True,
            "action": "opened_release",
            "restarting": False,
            "release_url": release_url,
        }
