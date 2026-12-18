# SnapClone 桌面安装包构建指南

本目录包含将 SnapClone 打包为 **Windows 11 安装包（`.exe`）**、**macOS Apple Silicon（M 芯片 `.dmg`）** 与 **macOS Intel（`x86_64 .dmg`）** 的完整脚本与 CI 配置。

## 一键生成全平台三大安装包（推荐）

由于跨系统二进制限制（无法在 Apple Silicon Mac 上直接交叉编译出 Windows `.exe` 或 Intel 二进制包），仓库已内置 GitHub Actions 工作流：

- 配置文件：[`.github/workflows/build-installers.yml`](../.github/workflows/build-installers.yml)
- 触发方式：推送到 GitHub 后，在仓库 **Actions → Build SnapClone Desktop Installers → Run workflow** 点击运行，约 3–5 分钟即可在 Artifacts 下载全部三个成品：
  1. `SnapClone-Windows-x64-Setup.exe`（Windows 11 标准安装包，内置静态 `ffmpeg.exe` 与桌面快捷方式）
  2. `SnapClone-macOS-AppleSilicon.dmg`（M1/M2/M3/M4 芯片 Mac 安装镜像，内置静态 `ffmpeg`）
  3. `SnapClone-macOS-Intel.dmg`（Intel 芯片 Mac 安装镜像，内置静态 `ffmpeg`）

## 本地构建

### 在当前 Apple Silicon Mac 本地构建 M 芯片 DMG
```bash
venv/bin/pip install -r packaging/requirements-build.txt
venv/bin/python packaging/build.py --target-arch arm64
```
成品输出到 `dist/SnapClone-macOS-AppleSilicon.dmg`。

### 在 Windows 11 本地构建 EXE 安装包
1. 安装 Python 3.13 与 [Inno Setup 6](https://jrsoftware.org/isinfo.php)。
2. 放入静态版 `ffmpeg.exe` 到 `packaging/bin/ffmpeg.exe`。
3. 运行：
   ```powershell
   pip install -r requirements.txt -r packaging/requirements-build.txt
   python packaging/build.py --ffmpeg packaging/bin/ffmpeg.exe
   & "C:\Program Files (x86)\Inno Setup 6\ISCC.exe" packaging\windows\SnapClone.iss
   ```
   成品输出到 `dist/SnapClone-Windows-x64-Setup.exe`。
