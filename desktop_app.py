"""Desktop launcher for packaged SnapClone (.app / .exe)."""

import argparse
import ctypes
import json
import multiprocessing
import os
import shutil
import socket
import subprocess
import sys
import threading
import time
import urllib.request
import webbrowser
from typing import Optional

import uvicorn

from main import DATA_DIR, FFMPEG_BIN, app, desktop_updater


def set_windows_app_id() -> None:
    """Register an explicit AppUserModelID on Windows 10/11 for clean taskbar grouping."""
    if os.name != "nt":
        return
    try:
        ctypes.windll.shell32.SetCurrentProcessExplicitAppUserModelID("com.snapclone.app")  # type: ignore[attr-defined]
    except Exception:
        pass


def is_port_free(host: str, port: int) -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.settimeout(0.3)
        return sock.connect_ex((host, port)) != 0


def choose_port(host: str = "127.0.0.1", preferred: int = 8000) -> int:
    if preferred > 0 and is_port_free(host, preferred):
        return preferred
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind((host, 0))
        return sock.getsockname()[1]


def wait_for_health(url: str, timeout: float = 15.0) -> bool:
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        try:
            with urllib.request.urlopen(f"{url}/health", timeout=1.0) as resp:
                if resp.status == 200:
                    return True
        except Exception:
            time.sleep(0.15)
    return False


def open_folder(path: str) -> None:
    os.makedirs(path, exist_ok=True)
    if sys.platform == "darwin":
        subprocess.Popen(["open", path])
    elif os.name == "nt":
        os.startfile(path)  # type: ignore[attr-defined]
    else:
        subprocess.Popen(["xdg-open", path])


def find_app_browser() -> Optional[str]:
    """Find Chrome/Edge/Chromium executable capable of running `--app=<url>`."""
    if sys.platform == "darwin":
        candidates = [
            "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
            os.path.expanduser("~/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"),
            "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
            os.path.expanduser("~/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"),
            "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
            "/Applications/Chromium.app/Contents/MacOS/Chromium",
        ]
    elif os.name == "nt":
        candidates = [
            shutil.which("msedge"),
            shutil.which("chrome"),
            os.path.expandvars(r"%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"),
            os.path.expandvars(r"%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"),
            os.path.expandvars(r"%ProgramFiles%\Google\Chrome\Application\chrome.exe"),
            os.path.expandvars(r"%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"),
            os.path.expandvars(r"%LocalAppData%\Google\Chrome\Application\chrome.exe"),
        ]
    else:
        candidates = [
            shutil.which("google-chrome"),
            shutil.which("microsoft-edge"),
            shutil.which("chromium"),
            shutil.which("chromium-browser"),
        ]

    for path in candidates:
        if path and os.path.isfile(path):
            return path
    return None


def _append_query_param(url: str, key: str, value: str) -> str:
    sep = "&" if "?" in url else "?"
    return f"{url}{sep}{key}={value}"


def _configure_macos_titlebar(window: object) -> None:
    """Enable transparent full-size unified titlebar while keeping native macOS traffic lights."""
    if sys.platform != "darwin" or window is None:
        return
    try:
        import AppKit  # type: ignore[import-not-found]

        ns_window = getattr(window, "native", None)
        if ns_window is None:
            return
        ns_window.setTitlebarAppearsTransparent_(True)
        if hasattr(AppKit, "NSWindowTitleHidden"):
            ns_window.setTitleVisibility_(AppKit.NSWindowTitleHidden)

        if hasattr(AppKit, "NSToolbar") and ns_window.toolbar() is None:
            toolbar = AppKit.NSToolbar.alloc().initWithIdentifier_("SnapCloneUnifiedToolbar")
            if hasattr(toolbar, "setShowsBaselineSeparator_"):
                toolbar.setShowsBaselineSeparator_(False)
            ns_window.setToolbar_(toolbar)
        if hasattr(ns_window, "setToolbarStyle_") and hasattr(AppKit, "NSWindowToolbarStyleUnified"):
            ns_window.setToolbarStyle_(AppKit.NSWindowToolbarStyleUnified)
        if hasattr(ns_window, "setTitlebarSeparatorStyle_") and hasattr(AppKit, "NSTitlebarSeparatorStyleNone"):
            ns_window.setTitlebarSeparatorStyle_(AppKit.NSTitlebarSeparatorStyleNone)

        for btn_type in (
            AppKit.NSWindowCloseButton,
            AppKit.NSWindowMiniaturizeButton,
            AppKit.NSWindowZoomButton,
        ):
            btn = ns_window.standardWindowButton_(btn_type)
            if btn is not None:
                btn.setHidden_(False)

        if hasattr(AppKit, "NSWindowCollectionBehaviorFullScreenPrimary"):
            ns_window.setCollectionBehavior_(
                ns_window.collectionBehavior() | AppKit.NSWindowCollectionBehaviorFullScreenPrimary
            )
    except Exception as exc:
        print(f"macOS titlebar setup skipped: {exc}", file=sys.stderr)


def _sync_macos_fullscreen_class(window: object) -> None:
    """Reflect native macOS fullscreen state onto html.macos-fullscreen so CSS adjusts left inset."""
    if sys.platform != "darwin" or window is None:
        return
    try:
        import AppKit  # type: ignore[import-not-found]

        ns_window = getattr(window, "native", None)
        events = getattr(window, "events", None)
        loaded = getattr(events, "loaded", None)
        if ns_window is None or loaded is None or not loaded.is_set():
            return
        fs_mask = getattr(AppKit, "NSWindowStyleMaskFullScreen", 1 << 14)
        is_fs = bool(ns_window.styleMask() & fs_mask)
        window.evaluate_js(  # type: ignore[attr-defined]
            f"document.documentElement.classList.toggle('macos-fullscreen', {'true' if is_fs else 'false'});"
        )
    except Exception:
        pass


def run_pywebview(desktop_url: str, server: uvicorn.Server) -> bool:
    """Open /desktop inside a native pywebview window. Returns False if unavailable."""
    try:
        import webview  # type: ignore[import-not-found]
    except Exception:
        return False

    try:
        if hasattr(webview, "settings"):
            webview.settings["ALLOW_DOWNLOADS"] = True  # type: ignore[index]

        is_macos = sys.platform == "darwin"
        target_url = _append_query_param(desktop_url, "native_titlebar", "macos") if is_macos else desktop_url

        window = webview.create_window(
            "SnapClone",
            target_url,
            width=1280,
            height=840,
            min_size=(960, 640),
            frameless=is_macos,
            easy_drag=False,
        )

        def on_closed() -> None:
            server.should_exit = True

        def shutdown_webview() -> None:
            server.should_exit = True
            if window is not None:
                try:
                    window.destroy()
                except Exception:
                    pass

        desktop_updater.register_shutdown_callback(shutdown_webview)

        if window is not None and hasattr(window, "events"):
            if hasattr(window.events, "closed"):
                window.events.closed += on_closed
            if is_macos:
                if hasattr(window.events, "before_show"):
                    window.events.before_show += lambda: _configure_macos_titlebar(window)
                for ev_name in ("loaded", "maximized", "restored"):
                    ev = getattr(window.events, ev_name, None)
                    if ev is not None:
                        ev += lambda: _sync_macos_fullscreen_class(window)

        webview.start()
        return True
    except Exception as exc:
        print(f"pywebview fallback triggered: {exc}", file=sys.stderr)
        return False
    finally:
        server.should_exit = True


def run_browser_app_mode(desktop_url: str, server: uvicorn.Server) -> bool:
    """Open /desktop in Chrome/Edge standalone `--app` window and wait until it closes."""
    browser = find_app_browser()
    if not browser:
        return False

    profile_dir = os.path.join(DATA_DIR, "app_browser_profile")
    os.makedirs(profile_dir, exist_ok=True)
    cmd = [
        browser,
        f"--app={desktop_url}",
        f"--user-data-dir={profile_dir}",
        "--window-size=1280,840",
        "--no-first-run",
        "--no-default-browser-check",
    ]
    try:
        started = time.monotonic()
        proc = subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

        def shutdown_browser_app() -> None:
            server.should_exit = True
            try:
                if proc.poll() is None:
                    proc.terminate()
            except Exception:
                pass

        desktop_updater.register_shutdown_callback(shutdown_browser_app)
        rc = proc.wait()
        elapsed = time.monotonic() - started
        # If Chrome handed off to an already-running instance and exited immediately,
        # keep the backend alive via the tkinter control window fallback.
        if elapsed < 1.5 and rc == 0:
            return False
        return True
    except Exception:
        return False


def run_gui(desktop_url: str, server: uvicorn.Server) -> None:
    """Small tkinter fallback launcher window when neither pywebview nor Chrome --app is used."""
    import tkinter as tk

    root = tk.Tk()
    root.title("SnapClone")
    root.geometry("420x250")
    root.resizable(False, False)
    root.configure(bg="#09090b")

    root.update_idletasks()
    x = (root.winfo_screenwidth() - 420) // 2
    y = (root.winfo_screenheight() - 250) // 2
    root.geometry(f"+{x}+{y}")

    frame = tk.Frame(root, bg="#18181b", padx=24, pady=20, highlightthickness=1, highlightbackground="#27272a")
    frame.pack(fill="both", expand=True, padx=14, pady=14)

    title = tk.Label(frame, text="SnapClone 本地引擎运行中", font=("Helvetica", 15, "bold"), fg="#facc15", bg="#18181b")
    title.pack(anchor="w")

    url_label = tk.Label(frame, text=f"访问地址：{desktop_url}", font=("Menlo", 10), fg="#fafafa", bg="#18181b")
    url_label.pack(anchor="w", pady=(8, 2))

    ffmpeg_state = "内置 FFmpeg 已就绪" if FFMPEG_BIN else "未检测到 FFmpeg（将仅支持直链）"
    ff_label = tk.Label(frame, text=ffmpeg_state, font=("Helvetica", 10), fg="#a1a1aa", bg="#18181b")
    ff_label.pack(anchor="w", pady=(0, 16))

    btn_row = tk.Frame(frame, bg="#18181b")
    btn_row.pack(fill="x", pady=(4, 8))

    open_btn = tk.Button(
        btn_row,
        text="打开桌面界面",
        command=lambda: webbrowser.open(desktop_url),
        bg="#f59e0b",
        fg="#18181b",
        activebackground="#fde047",
        relief="flat",
        padx=14,
        pady=7,
        font=("Helvetica", 11, "bold"),
        cursor="hand2",
    )
    open_btn.pack(side="left", padx=(0, 8))

    data_btn = tk.Button(
        btn_row,
        text="数据目录",
        command=lambda: open_folder(DATA_DIR),
        bg="#27272a",
        fg="#fafafa",
        activebackground="#3f3f46",
        relief="flat",
        padx=12,
        pady=7,
        font=("Helvetica", 11),
        cursor="hand2",
    )
    data_btn.pack(side="left")

    def shutdown() -> None:
        server.should_exit = True
        root.destroy()

    def shutdown_tk() -> None:
        server.should_exit = True
        try:
            root.after(0, shutdown)
        except Exception:
            pass

    desktop_updater.register_shutdown_callback(shutdown_tk)

    quit_btn = tk.Button(
        frame,
        text="退出 SnapClone 服务",
        command=shutdown,
        bg="#27272a",
        fg="#fca5a5",
        activebackground="#451a1a",
        relief="flat",
        padx=12,
        pady=6,
        font=("Helvetica", 10),
        cursor="hand2",
    )
    quit_btn.pack(fill="x", pady=(6, 0))

    root.protocol("WM_DELETE_WINDOW", shutdown)
    root.mainloop()


def run_smoke_test(base_url: str) -> int:
    """Verify /health, /desktop, and /api/desktop/settings respond cleanly."""
    if not wait_for_health(base_url, timeout=15.0):
        print(json.dumps({"ok": False, "error": "health check timed out"}), file=sys.stderr)
        return 1

    checks: dict[str, int] = {}
    try:
        with urllib.request.urlopen(f"{base_url}/health", timeout=5.0) as resp:
            checks["health"] = resp.status
            health_body = json.loads(resp.read().decode("utf-8"))
            if health_body.get("status") != "ok":
                raise RuntimeError(f"Unexpected /health body: {health_body}")

        with urllib.request.urlopen(f"{base_url}/desktop", timeout=5.0) as resp:
            checks["desktop"] = resp.status
            ct = resp.headers.get("Content-Type", "")
            if resp.status != 200 or "text/html" not in ct:
                raise RuntimeError(f"Unexpected /desktop response: {resp.status} {ct}")

        with urllib.request.urlopen(f"{base_url}/api/desktop/settings", timeout=5.0) as resp:
            checks["settings"] = resp.status
            settings_body = json.loads(resp.read().decode("utf-8"))
            if not settings_body.get("success"):
                raise RuntimeError(f"Unexpected /api/desktop/settings body: {settings_body}")

        with urllib.request.urlopen(f"{base_url}/api/desktop/update/status", timeout=5.0) as resp:
            checks["update_status"] = resp.status
            update_body = json.loads(resp.read().decode("utf-8"))
            if not update_body.get("success"):
                raise RuntimeError(f"Unexpected /api/desktop/update/status body: {update_body}")

        with urllib.request.urlopen(f"{base_url}/api/extension/download", timeout=5.0) as resp:
            checks["extension_zip"] = resp.status
            zip_ct = resp.headers.get("Content-Type", "")
            zip_bytes = resp.read()
            if resp.status != 200 or "zip" not in zip_ct or len(zip_bytes) < 1000:
                raise RuntimeError(f"Unexpected /api/extension/download response: {resp.status} {zip_ct} ({len(zip_bytes)} bytes)")

        print(json.dumps({"ok": True, "url": base_url, "checks": checks}))
        return 0
    except Exception as exc:
        print(json.dumps({"ok": False, "url": base_url, "checks": checks, "error": str(exc)}), file=sys.stderr)
        return 1


def main() -> None:
    multiprocessing.freeze_support()
    set_windows_app_id()

    parser = argparse.ArgumentParser(description="SnapClone Desktop Launcher")
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument("--no-browser", action="store_true")
    parser.add_argument("--no-gui", action="store_true")
    parser.add_argument("--smoke-test", action="store_true")
    parser.add_argument("--browser-app", action="store_true")
    args, _ = parser.parse_known_args()

    if args.smoke_test:
        os.environ["SNAPCLONE_DISABLE_UPDATER"] = "1"

    host = "127.0.0.1"
    port = choose_port(host, args.port)
    base_url = f"http://{host}:{port}"
    desktop_url = f"{base_url}/desktop"

    config = uvicorn.Config(app, host=host, port=port, log_level="warning")
    server = uvicorn.Server(config)

    thread = threading.Thread(target=server.run, daemon=True)
    thread.start()

    if args.smoke_test:
        exit_code = 1
        try:
            exit_code = run_smoke_test(base_url)
        finally:
            server.should_exit = True
            thread.join(timeout=5)
        sys.exit(exit_code)

    ready = wait_for_health(base_url)

    if args.no_gui:
        if ready and not args.no_browser:
            webbrowser.open(desktop_url)
        try:
            while thread.is_alive():
                thread.join(timeout=0.5)
        except KeyboardInterrupt:
            server.should_exit = True
            thread.join(timeout=3)
        return

    try:
        opened = False
        if ready and not args.no_browser:
            if not args.browser_app:
                opened = run_pywebview(desktop_url, server)
            if not opened:
                opened = run_browser_app_mode(desktop_url, server)

        if not opened:
            if ready and not args.no_browser:
                webbrowser.open(desktop_url)
            try:
                run_gui(desktop_url, server)
            except Exception:
                while thread.is_alive():
                    thread.join(timeout=0.5)
    except KeyboardInterrupt:
        pass
    finally:
        server.should_exit = True
        thread.join(timeout=3)


if __name__ == "__main__":
    main()
