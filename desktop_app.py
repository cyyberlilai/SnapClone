"""Desktop launcher for packaged SnapClone (.app / .exe)."""

import argparse
import multiprocessing
import os
import socket
import subprocess
import sys
import threading
import time
import urllib.request
import webbrowser

import uvicorn

from main import DATA_DIR, FFMPEG_BIN, app


def is_port_free(host: str, port: int) -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.settimeout(0.3)
        return sock.connect_ex((host, port)) != 0


def choose_port(host: str = "127.0.0.1", preferred: int = 8000) -> int:
    if is_port_free(host, preferred):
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


def run_gui(url: str, server: uvicorn.Server) -> None:
    import tkinter as tk

    root = tk.Tk()
    root.title("SnapClone")
    root.geometry("420x250")
    root.resizable(False, False)
    root.configure(bg="#09090b")

    # Center window
    root.update_idletasks()
    x = (root.winfo_screenwidth() - 420) // 2
    y = (root.winfo_screenheight() - 250) // 2
    root.geometry(f"+{x}+{y}")

    frame = tk.Frame(root, bg="#18181b", padx=24, pady=20, highlightthickness=1, highlightbackground="#27272a")
    frame.pack(fill="both", expand=True, padx=14, pady=14)

    title = tk.Label(frame, text="SnapClone 本地引擎运行中", font=("Helvetica", 15, "bold"), fg="#facc15", bg="#18181b")
    title.pack(anchor="w")

    url_label = tk.Label(frame, text=f"访问地址：{url}", font=("Menlo", 11), fg="#fafafa", bg="#18181b")
    url_label.pack(anchor="w", pady=(8, 2))

    ffmpeg_state = "内置 FFmpeg 已就绪" if FFMPEG_BIN else "未检测到 FFmpeg（将仅支持直链）"
    ff_label = tk.Label(frame, text=ffmpeg_state, font=("Helvetica", 10), fg="#a1a1aa", bg="#18181b")
    ff_label.pack(anchor="w", pady=(0, 16))

    btn_row = tk.Frame(frame, bg="#18181b")
    btn_row.pack(fill="x", pady=(4, 8))

    open_btn = tk.Button(
        btn_row,
        text="打开网页界面",
        command=lambda: webbrowser.open(url),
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


def main() -> None:
    multiprocessing.freeze_support()

    parser = argparse.ArgumentParser(description="SnapClone Desktop Launcher")
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument("--no-browser", action="store_true")
    parser.add_argument("--no-gui", action="store_true")
    args, _ = parser.parse_known_args()

    host = "127.0.0.1"
    port = choose_port(host, args.port)
    url = f"http://{host}:{port}"

    config = uvicorn.Config(app, host=host, port=port, log_level="warning")
    server = uvicorn.Server(config)

    thread = threading.Thread(target=server.run, daemon=True)
    thread.start()

    ready = wait_for_health(url)
    if ready and not args.no_browser:
        webbrowser.open(url)

    if args.no_gui:
        try:
            while thread.is_alive():
                thread.join(timeout=0.5)
        except KeyboardInterrupt:
            server.should_exit = True
            thread.join(timeout=3)
        return

    try:
        run_gui(url, server)
    except Exception:
        while thread.is_alive():
            thread.join(timeout=0.5)
    finally:
        server.should_exit = True
        thread.join(timeout=3)


if __name__ == "__main__":
    main()
