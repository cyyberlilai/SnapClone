"""Cross-platform packager for SnapClone (macOS .app/.dmg and Windows PyInstaller folder)."""

import argparse
import os
import platform
import shutil
import subprocess
import sys

from PIL import Image

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PACKAGING_DIR = os.path.dirname(os.path.abspath(__file__))
BUILD_ASSETS_DIR = os.path.join(PACKAGING_DIR, "assets")
DIST_DIR = os.path.join(ROOT_DIR, "dist")
WORK_DIR = os.path.join(ROOT_DIR, "build")


def ensure_icons() -> tuple[str, str]:
    """Generate .ico (Windows) and .icns (macOS) icons from extension PNG icons."""
    os.makedirs(BUILD_ASSETS_DIR, exist_ok=True)
    icon128 = os.path.join(ROOT_DIR, "extension", "icons", "icon128.png")
    ico_path = os.path.join(BUILD_ASSETS_DIR, "SnapClone.ico")
    icns_path = os.path.join(BUILD_ASSETS_DIR, "SnapClone.icns")

    img = Image.open(icon128).convert("RGBA")
    img.save(ico_path, format="ICO", sizes=[(16, 16), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])

    if sys.platform == "darwin" and shutil.which("iconutil"):
        iconset_dir = os.path.join(BUILD_ASSETS_DIR, "SnapClone.iconset")
        if os.path.exists(iconset_dir):
            shutil.rmtree(iconset_dir)
        os.makedirs(iconset_dir, exist_ok=True)
        sizes = [
            (16, "icon_16x16.png"),
            (32, "icon_16x16@2x.png"),
            (32, "icon_32x32.png"),
            (64, "icon_32x32@2x.png"),
            (128, "icon_128x128.png"),
            (256, "icon_128x128@2x.png"),
            (256, "icon_256x256.png"),
            (512, "icon_256x256@2x.png"),
            (512, "icon_512x512.png"),
            (1024, "icon_512x512@2x.png"),
        ]
        for sz, fname in sizes:
            resized = img.resize((sz, sz), Image.Resampling.LANCZOS)
            resized.save(os.path.join(iconset_dir, fname), format="PNG")
        subprocess.run(["iconutil", "-c", "icns", iconset_dir, "-o", icns_path], check=True)
        shutil.rmtree(iconset_dir, ignore_errors=True)

    return ico_path, icns_path


def find_ffmpeg_for_bundle(explicit_path: str | None) -> str | None:
    if explicit_path and os.path.isfile(explicit_path):
        return explicit_path
    exe_name = "ffmpeg.exe" if os.name == "nt" else "ffmpeg"
    candidates = [
        os.path.join(PACKAGING_DIR, "bin", exe_name),
        shutil.which("ffmpeg"),
        "/opt/homebrew/bin/ffmpeg",
        "/usr/local/bin/ffmpeg",
    ]
    for c in candidates:
        if c and os.path.isfile(c):
            return os.path.realpath(c)
    return None


def build_pyinstaller(ffmpeg_bin: str | None, ico_path: str, icns_path: str, target_arch: str | None) -> None:
    sep = ";" if os.name == "nt" else ":"
    static_dir = os.path.join(ROOT_DIR, "static")

    cmd = [
        sys.executable,
        "-m",
        "PyInstaller",
        "--noconfirm",
        "--clean",
        "--name",
        "SnapClone",
        "--windowed",
        "--distpath",
        DIST_DIR,
        "--workpath",
        WORK_DIR,
        "--specpath",
        PACKAGING_DIR,
        "--add-data",
        f"{static_dir}{sep}static",
        "--collect-submodules",
        "uvicorn",
        "--collect-submodules",
        "fastapi",
        "--collect-submodules",
        "starlette",
        "--collect-submodules",
        "yt_dlp",
        "--collect-data",
        "certifi",
        "--hidden-import",
        "multipart",
        "--hidden-import",
        "python_multipart",
    ]

    if ffmpeg_bin:
        exe_name = "ffmpeg.exe" if os.name == "nt" else "ffmpeg"
        staged_bin_dir = os.path.join(WORK_DIR, "staged_bin")
        os.makedirs(staged_bin_dir, exist_ok=True)
        staged_ffmpeg = os.path.join(staged_bin_dir, exe_name)
        shutil.copy2(ffmpeg_bin, staged_ffmpeg)
        os.chmod(staged_ffmpeg, 0o755)
        cmd.extend(["--add-binary", f"{staged_ffmpeg}{sep}bin"])

    if sys.platform == "darwin":
        if os.path.isfile(icns_path):
            cmd.extend(["--icon", icns_path])
        cmd.extend(["--osx-bundle-identifier", "com.snapclone.app"])
        if target_arch:
            cmd.extend(["--target-architecture", target_arch])
    elif os.name == "nt":
        if os.path.isfile(ico_path):
            cmd.extend(["--icon", ico_path])

    cmd.append(os.path.join(ROOT_DIR, "desktop_app.py"))
    print("Running:", " ".join(cmd))
    subprocess.run(cmd, check=True)


def create_macos_dmg(arch_label: str) -> str:
    app_path = os.path.join(DIST_DIR, "SnapClone.app")
    if not os.path.isdir(app_path):
        raise FileNotFoundError(f"Expected macOS app bundle at {app_path}")

    dmg_name = f"SnapClone-macOS-{arch_label}.dmg"
    dmg_path = os.path.join(DIST_DIR, dmg_name)
    staging_dir = os.path.join(WORK_DIR, f"dmg_staging_{arch_label}")
    if os.path.exists(staging_dir):
        shutil.rmtree(staging_dir)
    os.makedirs(staging_dir, exist_ok=True)

    shutil.copytree(app_path, os.path.join(staging_dir, "SnapClone.app"), symlinks=True)
    os.symlink("/Applications", os.path.join(staging_dir, "Applications"))

    if os.path.exists(dmg_path):
        os.remove(dmg_path)

    subprocess.run(
        [
            "hdiutil",
            "create",
            "-volname",
            "SnapClone",
            "-srcfolder",
            staging_dir,
            "-ov",
            "-format",
            "UDZO",
            dmg_path,
        ],
        check=True,
    )
    shutil.rmtree(staging_dir, ignore_errors=True)
    print("Created DMG:", dmg_path)
    return dmg_path


def main() -> None:
    parser = argparse.ArgumentParser(description="Build SnapClone desktop installers")
    parser.add_argument("--ffmpeg", help="Explicit path to static ffmpeg binary", default=None)
    parser.add_argument("--target-arch", help="macOS target architecture (arm64 or x86_64)", default=None)
    parser.add_argument("--skip-dmg", action="store_true", help="Skip macOS DMG generation")
    args = parser.parse_args()

    ico_path, icns_path = ensure_icons()
    ffmpeg_bin = find_ffmpeg_for_bundle(args.ffmpeg)
    print("Bundling ffmpeg:", ffmpeg_bin or "NONE (system PATH fallback)")

    build_pyinstaller(ffmpeg_bin, ico_path, icns_path, args.target_arch)

    if sys.platform == "darwin" and not args.skip_dmg:
        machine = args.target_arch or platform.machine().lower()
        arch_label = "AppleSilicon" if machine in ("arm64", "aarch64") else "Intel"
        create_macos_dmg(arch_label)


if __name__ == "__main__":
    main()
