# SnapClone 桌面安装包构建指南

本目录包含将 SnapClone 打包为 **Windows 11 安装包（`.exe`）**、**macOS Apple Silicon（M 芯片 `.dmg`）** 与 **macOS Intel（`x86_64 .dmg`）** 的完整脚本与 CI 配置。

## 一键生成全平台三大安装包（GitHub Actions）

仓库已内置 GitHub Actions 工作流 [`.github/workflows/build-installers.yml`](../.github/workflows/build-installers.yml)：

- 触发方式：推送到 GitHub 后，在仓库 **Actions → Build SnapClone Desktop Installers → Run workflow** 点击运行，即可在 Artifacts 下载全部三个成品：
  1. `SnapClone-Windows-x64-Setup.exe`（Windows 11 x64 安装包，内置静态 `ffmpeg.exe`、`pywebview` 与带 `AppUserModelID` 的桌面/开始菜单快捷方式）
  2. `SnapClone-macOS-AppleSilicon.dmg`（Apple Silicon `arm64` 安装镜像，内置静态 `ffmpeg`）
  3. `SnapClone-macOS-Intel.dmg`（Intel `x86_64` 安装镜像，内置静态 `ffmpeg`）

## 本地构建

### 1. macOS Apple Silicon (`arm64 .dmg`)
```bash
uv venv --python cpython-3.13-macos-aarch64-none .venv-arm64
uv pip install --python .venv-arm64/bin/python -r requirements.txt -r packaging/requirements-build.txt
.venv-arm64/bin/python packaging/build.py --target-arch arm64
```
成品输出到 `dist/SnapClone-macOS-AppleSilicon.dmg`。

### 2. macOS Intel (`x86_64 .dmg`, 在 Apple Silicon Mac 上通过 Rosetta 2 + `uv` 本地构建)
需提前准备静态版 `x86_64` `ffmpeg`（如放置到 `packaging/bin/ffmpeg-x86_64`）：
```bash
uv python install cpython-3.13-macos-x86_64-none
uv venv --python cpython-3.13-macos-x86_64-none .venv-x86_64
uv pip install --python .venv-x86_64/bin/python -r requirements.txt -r packaging/requirements-build.txt
arch -x86_64 .venv-x86_64/bin/python packaging/build.py --target-arch x86_64 --ffmpeg packaging/bin/ffmpeg-x86_64
```
成品输出到 `dist/SnapClone-macOS-Intel.dmg`。

### 3. Windows 11 (`x64 Setup .exe`)
macOS 无法交叉编译 Windows PE 二进制文件与 Inno Setup `.exe` 安装包，请在 Windows 11 本机或 GitHub Actions `windows-latest` 运行：
1. 安装 Python 3.13 与 [Inno Setup 6](https://jrsoftware.org/isinfo.php)。
2. 放入静态版 `ffmpeg.exe` 到 `packaging/bin/ffmpeg.exe`。
3. 运行：
   ```powershell
   pip install -r requirements.txt -r packaging/requirements-build.txt
   python packaging/build.py --ffmpeg packaging/bin/ffmpeg.exe
   & "C:\Program Files (x86)\Inno Setup 6\ISCC.exe" packaging\windows\SnapClone.iss
   ```
   成品输出到 `dist/SnapClone-Windows-x64-Setup.exe`。
