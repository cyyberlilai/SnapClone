"""Cross-platform packager for SnapClone (macOS .app/.dmg and Windows PyInstaller folder)."""

import argparse
import os
import platform
import plistlib
import re
import shutil
import subprocess
import sys
import sysconfig

from PIL import Image, ImageDraw

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PACKAGING_DIR = os.path.dirname(os.path.abspath(__file__))
BUILD_ASSETS_DIR = os.path.join(PACKAGING_DIR, "assets")
DIST_DIR = os.path.join(ROOT_DIR, "dist")
WORK_DIR = os.path.join(ROOT_DIR, "build")


def render_brand_icon(size: int = 1024) -> Image.Image:
    """Render high-res transparent Amber-Gold logo matching static/favicon.svg."""
    scale = size * 2

    def tx(x: float) -> float:
        return (50.0 + (x - 50.0) * 1.25) / 100.0 * scale

    def ty(y: float) -> float:
        return (50.0 + (y - 50.0) * 1.25) / 100.0 * scale

    def ts(v: float) -> float:
        return v * 1.25 / 100.0 * scale

    grad_small = Image.new("RGBA", (256, 256))
    px = grad_small.load()
    c1 = (0xFD, 0xE0, 0x47)  # #fde047
    c2 = (0xF5, 0x9E, 0x0B)  # #f59e0b
    for y in range(256):
        for x in range(256):
            sx = 50.0 + (x / 255.0 * 100.0 - 50.0) / 1.25
            sy = 50.0 + (y / 255.0 * 100.0 - 50.0) / 1.25
            u = max(0.0, min(1.0, (sx - 15.0) / 70.0))
            v = max(0.0, min(1.0, (sy - 20.0) / 60.0))
            t = max(0.0, min(1.0, (u + v) * 0.5))
            px[x, y] = (
                int(round(c1[0] + (c2[0] - c1[0]) * t)),
                int(round(c1[1] + (c2[1] - c1[1]) * t)),
                int(round(c1[2] + (c2[2] - c1[2]) * t)),
                255,
            )
    grad = grad_small.resize((scale, scale), Image.Resampling.BILINEAR)

    mask = Image.new("L", (scale, scale), 0)
    md = ImageDraw.Draw(mask)
    md.rounded_rectangle([tx(15), ty(35), tx(85), ty(80)], radius=ts(5), fill=255)
    md.polygon(
        [(tx(35), ty(35.5)), (tx(40), ty(20)), (tx(60), ty(20)), (tx(65), ty(35.5))],
        fill=255,
    )

    out = Image.new("RGBA", (scale, scale), (0, 0, 0, 0))
    out.paste(grad, (0, 0), mask)

    draw = ImageDraw.Draw(out)
    ink = (0x18, 0x18, 0x1B, 255)  # #18181b
    stroke_w = ts(8)
    r_cap = stroke_w / 2.0

    def draw_capsule(p1: tuple[float, float], p2: tuple[float, float]) -> None:
        draw.line([p1, p2], fill=ink, width=int(round(stroke_w)))
        for p in (p1, p2):
            draw.ellipse([p[0] - r_cap, p[1] - r_cap, p[0] + r_cap, p[1] + r_cap], fill=ink)

    draw_capsule((tx(50), ty(43)), (tx(50), ty(67)))
    draw_capsule((tx(38), ty(55)), (tx(50), ty(67)))
    draw_capsule((tx(50), ty(67)), (tx(62), ty(55)))

    dot_r = ts(4)
    cx, cy = tx(75), ty(48)
    draw.ellipse([cx - dot_r, cy - dot_r, cx + dot_r, cy + dot_r], fill=ink)

    return out.resize((size, size), Image.Resampling.LANCZOS)


def ensure_icons() -> tuple[str, str]:
    """Generate .ico (Windows) and .icns (macOS) icons matching static/favicon.svg."""
    os.makedirs(BUILD_ASSETS_DIR, exist_ok=True)
    ico_path = os.path.join(BUILD_ASSETS_DIR, "SnapClone.ico")
    icns_path = os.path.join(BUILD_ASSETS_DIR, "SnapClone.icns")
    icon128 = os.path.join(ROOT_DIR, "extension", "icons", "icon128.png")

    try:
        img = render_brand_icon(1024)
    except Exception:
        img = Image.open(icon128).convert("RGBA")

    img.save(
        ico_path,
        format="ICO",
        sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)],
    )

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


def get_macho_arches(binary_path: str) -> set[str]:
    """Return Mach-O architectures supported by binary_path using lipo."""
    if sys.platform != "darwin" or not shutil.which("lipo"):
        return set()
    res = subprocess.run(
        ["lipo", "-archs", binary_path],
        capture_output=True,
        text=True,
        check=False,
    )
    if res.returncode != 0:
        return set()
    return set(res.stdout.strip().split())


def verify_python_arch_for_macos(target_arch: str | None) -> None:
    """Fail fast if target_arch cannot be produced by the active Python interpreter."""
    if sys.platform != "darwin" or not target_arch:
        return
    arches = get_macho_arches(sys.executable)
    if arches and target_arch not in arches and "universal2" != target_arch:
        raise RuntimeError(
            f"Active Python ({sys.executable}) supports {sorted(arches)}, not target_arch={target_arch}. "
            f"For x86_64 builds on Apple Silicon, invoke an x86_64 Python via `arch -x86_64`."
        )


def find_ffmpeg_for_bundle(explicit_path: str | None, target_arch: str | None = None) -> str | None:
    if explicit_path:
        if not os.path.isfile(explicit_path):
            raise FileNotFoundError(f"Explicit --ffmpeg binary not found: {explicit_path}")
        resolved = os.path.realpath(explicit_path)
        if sys.platform == "darwin" and target_arch:
            arches = get_macho_arches(resolved)
            if arches and target_arch not in arches:
                raise ValueError(
                    f"FFmpeg binary {resolved} has architectures {sorted(arches)}, expected {target_arch}"
                )
        return resolved

    exe_name = "ffmpeg.exe" if os.name == "nt" else "ffmpeg"
    candidates = [
        os.path.join(PACKAGING_DIR, "bin", exe_name),
        shutil.which("ffmpeg"),
        "/opt/homebrew/bin/ffmpeg",
        "/usr/local/bin/ffmpeg",
    ]
    for c in candidates:
        if c and os.path.isfile(c):
            resolved = os.path.realpath(c)
            if sys.platform == "darwin" and target_arch:
                arches = get_macho_arches(resolved)
                if arches and target_arch not in arches:
                    continue
            return resolved
    return None


def build_pyinstaller(ffmpeg_bin: str | None, ico_path: str, icns_path: str, target_arch: str | None) -> None:
    sep = ";" if os.name == "nt" else ":"
    static_dir = os.path.join(ROOT_DIR, "static")
    extension_dir = os.path.join(ROOT_DIR, "extension")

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
        "--add-data",
        f"{extension_dir}{sep}extension",
        "--collect-submodules",
        "uvicorn",
        "--collect-submodules",
        "fastapi",
        "--collect-submodules",
        "starlette",
        "--collect-submodules",
        "yt_dlp",
        "--collect-submodules",
        "yt_dlp_plugins",
        "--collect-data",
        "yt_dlp_plugins",
        "--collect-submodules",
        "webview",
        "--collect-data",
        "certifi",
        "--collect-data",
        "webview",
        "--hidden-import",
        "multipart",
        "--hidden-import",
        "python_multipart",
    ]

    for base in [sysconfig.get_paths().get("purelib"), sysconfig.get_paths().get("platlib"), *sys.path]:
        if not base:
            continue
        candidate_plugins = os.path.join(base, "yt_dlp_plugins")
        if os.path.isdir(candidate_plugins):
            cmd.extend(["--add-data", f"{candidate_plugins}{sep}yt_dlp_plugins"])
            break

    if sys.platform == "darwin":
        for mod in (
            "webview.platforms.cocoa",
            "objc",
            "WebKit",
            "Cocoa",
            "Quartz",
            "UniformTypeIdentifiers",
        ):
            cmd.extend(["--hidden-import", mod])
    elif os.name == "nt":
        for mod in (
            "webview.platforms.edgechromium",
            "webview.platforms.winforms",
            "clr",
        ):
            cmd.extend(["--hidden-import", mod])
        for pkg in ("pythonnet", "clr_loader"):
            cmd.extend(["--collect-submodules", pkg])
        cmd.extend(["--collect-data", "clr_loader"])

    if ffmpeg_bin:
        exe_name = "ffmpeg.exe" if os.name == "nt" else "ffmpeg"
        staged_bin_dir = os.path.join(WORK_DIR, "staged_bin")
        os.makedirs(staged_bin_dir, exist_ok=True)
        staged_ffmpeg = os.path.join(staged_bin_dir, exe_name)
        shutil.copy2(ffmpeg_bin, staged_ffmpeg)
        os.chmod(staged_ffmpeg, 0o755)
        cmd.extend(["--add-binary", f"{staged_ffmpeg}{sep}bin"])

    for base in [sysconfig.get_paths().get("purelib"), sysconfig.get_paths().get("platlib"), *sys.path]:
        if not base:
            continue
        candidate_plugins = os.path.join(base, "yt_dlp_plugins")
        if os.path.isdir(candidate_plugins):
            cmd.extend(["--add-data", f"{candidate_plugins}{sep}yt_dlp_plugins"])
            break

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


def resolve_and_sync_version(explicit_version: str | None) -> str:
    """Resolve build version from --version, GITHUB_REF_NAME (v* tag), or app_version.py."""
    version_file = os.path.join(ROOT_DIR, "app_version.py")
    raw = (explicit_version or "").strip()
    if not raw:
        ref = os.environ.get("GITHUB_REF_NAME", "").strip()
        if re.match(r"^[vV]?\d+\.\d+(?:\.\d+)?", ref):
            raw = ref
    if raw:
        cleaned = raw.lstrip("vV").strip()
        if os.path.isfile(version_file):
            with open(version_file, "r", encoding="utf-8") as fh:
                content = fh.read()
            new_content = re.sub(
                r'APP_VERSION\s*=\s*"[^"]*"',
                f'APP_VERSION = "{cleaned}"',
                content,
                count=1,
            )
            if new_content != content:
                with open(version_file, "w", encoding="utf-8") as fh:
                    fh.write(new_content)
        return cleaned

    if os.path.isfile(version_file):
        with open(version_file, "r", encoding="utf-8") as fh:
            m = re.search(r'APP_VERSION\s*=\s*"([^"]+)"', fh.read())
            if m:
                return m.group(1).strip()
    return "1.0.0"


def stamp_macos_bundle_version(version: str) -> None:
    """Stamp CFBundleShortVersionString / CFBundleVersion on SnapClone.app Info.plist."""
    plist_path = os.path.join(DIST_DIR, "SnapClone.app", "Contents", "Info.plist")
    if not os.path.isfile(plist_path):
        return
    with open(plist_path, "rb") as fh:
        plist = plistlib.load(fh)
    plist["CFBundleShortVersionString"] = version
    plist["CFBundleVersion"] = version
    with open(plist_path, "wb") as fh:
        plistlib.dump(plist, fh)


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
    parser.add_argument("--version", help="Override build version (e.g. 1.1.0)", default=None)
    parser.add_argument("--skip-dmg", action="store_true", help="Skip macOS DMG generation")
    args = parser.parse_args()

    build_version = resolve_and_sync_version(args.version)
    print("Building version:", build_version)
    verify_python_arch_for_macos(args.target_arch)
    ico_path, icns_path = ensure_icons()
    ffmpeg_bin = find_ffmpeg_for_bundle(args.ffmpeg, args.target_arch)
    print("Bundling ffmpeg:", ffmpeg_bin or "NONE (system PATH fallback)")

    build_pyinstaller(ffmpeg_bin, ico_path, icns_path, args.target_arch)

    if sys.platform == "darwin":
        stamp_macos_bundle_version(build_version)
        if not args.skip_dmg:
            machine = args.target_arch or platform.machine().lower()
            arch_label = "AppleSilicon" if machine in ("arm64", "aarch64") else "Intel"
            create_macos_dmg(arch_label)


if __name__ == "__main__":
    main()
