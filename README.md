# SnapClone

**SnapClone** 是一款支持 1000+ 主流音视频与图片平台的多媒体解析与下载工具，提供 **Web 网页端**、**桌面客户端（Windows 11 / macOS M 系列 / macOS Intel）** 与 **Chrome / Edge 浏览器扩展**三种使用方式。整体界面采用「琥珀金 + 暖白 / 曜石黑」双主题设计，集成 `yt-dlp` 与 `FFmpeg` 无损合流及转码能力，无需任何第三方付费 API Key 即可开箱使用。

---

## ✨ 网页端核心功能

1. **单链接原画解析与下载**
   - 支持粘贴 YouTube、TikTok、Instagram、Facebook、Bilibili、小红书、Twitter/X、Reddit 等 1000+ 平台的视频、短视频、音频或图片链接。
   - 自动提取最高画质视频流与音频流，并在后台通过 FFmpeg 无损合流输出原画 MP4，同时支持原图封面下载。
2. **字幕 / 逐字稿提取与多格式导出**
   - 支持提取视频的人工字幕与自动 CC / AI 字幕，可按轨道语言切换。
   - 提供三种阅读与复制模式：**文字稿**（自动聚合成自然段落并统计字数与预计阅读时间）、**带时间戳**（每段开头标注 `[MM:SS]`）、**逐句字幕**（按条对齐时间轴）。
   - 支持一键复制当前视图全文，以及通过下拉按钮下载 **`SRT`**、**`VTT`**、**`TXT`** 三种格式字幕文件。
3. **视频 / 链接转 MP3**
   - 顶部主搜索框内置 **原画解析 / 提取 MP3 / 提取字幕** 轻量模式切换，粘贴任意在线视频链接即可直接提取高品质 MP3 音频；
   - 下方 **本地视频转 MP3** 工具卡支持拖拽本地视频（`mp4` / `mov` / `mkv` / `webm` 等）通过 FFmpeg 转码为 MP3 下载。
4. **批量下载（封面 ZIP / 原画视频 ZIP）**
   - 单个 **批量下载** 卡片内支持一键切换 **封面 ZIP** 与 **原画视频 ZIP**，同时支持**多行直接粘贴链接**或**拖入 / 导入 `.txt` 链接清单**（自动过滤空行与 `#` 备注）。
   - 采用 **SSE（Server-Sent Events）** 实时推送任务完成百分比、处理计数、当前网速与预计剩余时间（ETA）。
5. **浏览器扩展（Manifest V3）**
   - 网页内置扩展展示区与一键下载安装包（`SnapClone-Extension.zip`）及安装指引。
   - 扩展支持页面媒体流自动嗅探、弹窗内嵌预览、M3U8 无损合并导出、一键发送到 SnapClone 原画解析，以及同步当前网站 Cookies。
6. **主题、双语与访客访问控制**
   - 支持**浅色 / 深色双主题**与 **简体中文 / English** 一键切换并自动记忆偏好，桌面端与 `390px` 手机端自适应布局。
   - 内置图片防盗链代理（`/api/proxy-image`），解决 Instagram、B 站等平台封面无法加载的问题。
   - 支持设置环境变量 `ACCESS_PASSWORD` 开启全局 HTTP Basic Auth 访问密码（适合公网云端托管）。

> 💡 项目同时提供仿桌面客户端体验的独立工作台路由 `/desktop`（批量解析队列、频道/合集提取、音画合并、系统文件夹选择与原生桌面窗口启动），安装包构建方式见 [packaging/README.md](packaging/README.md)。

---

## 🛠️ 技术栈

- **后端引擎**：[FastAPI](https://fastapi.tiangolo.com/) + [Uvicorn](https://www.uvicorn.org/) + Pydantic + Requests + Python-Multipart
- **解析核心**：[yt-dlp](https://github.com/yt-dlp/yt-dlp) + `yt-dlp-threads`
- **音视频处理**：[FFmpeg](https://ffmpeg.org/)（无损音画重封装合并、HLS/M3U8 流处理、MP3 音频转码）
- **JS 运行时自动探测**：自动检测本地 `deno` / `bun` / `node` 用于处理 YouTube 签名校验
- **前端界面**：原生 HTML5 + CSS3（双主题与毛玻璃质感）+ Vanilla JavaScript + 内联 SVG + SSE 实时进度流
- **跨平台打包与扩展**：`PyInstaller` + `pywebview` + Inno Setup（Windows 11）、GitHub Actions 自动构建、Chrome Extension Manifest V3
- **容器部署**：`Dockerfile`（Python 3.13 Slim + `ffmpeg` + `nodejs`），适配 Railway 一键托管（详见 [RAILWAY_DEPLOY.md](RAILWAY_DEPLOY.md)）

---

## 💻 环境要求

- **Python**：建议 Python `3.10+`（推荐 `3.13`）
- **FFmpeg（必需）**：用于高清音视频合并与 MP3 转码；未安装时部分平台只能获取无声流或无法转码 MP3
- **Node.js / Deno / Bun（强烈推荐）**：任意安装其一即可，用于完整解析 YouTube 等站点的 JS 挑战
- **操作系统**：macOS（Apple Silicon / Intel）、Windows 10/11 或 Linux

---

## 🚀 安装与运行方式

### 方式一：本地运行 Web 服务（推荐开发与自部署）

```bash
# 1. 克隆仓库
git clone https://github.com/cyyberlilai/SnapClone.git
cd SnapClone

# 2. 创建并激活虚拟环境
python3 -m venv venv
source venv/bin/activate        # Windows PowerShell 请运行: .\venv\Scripts\Activate.ps1

# 3. 安装 Python 依赖
pip install -r requirements.txt

# 4. 启动服务（可选：设置 ACCESS_PASSWORD 开启访问密码）
uvicorn main:app --host 127.0.0.1 --port 8000 --reload
```

> **Windows 11 本地安装 FFmpeg / Node.js 示例**：`winget install Gyan.FFmpeg OpenJS.NodeJS.LTS`
> **macOS 本地安装 FFmpeg / Node.js 示例**：`brew install ffmpeg node`

### 方式二：本地启动桌面版窗口

在完成上述依赖安装后，可直接运行桌面端启动器（或从 GitHub Releases 下载对应系统的 `.exe` / `.dmg` 安装包）：

```bash
python desktop_app.py
```

### 方式三：Docker / Railway 云端部署

仓库根目录已提供完整 [Dockerfile](Dockerfile) 与 [RAILWAY_DEPLOY.md](RAILWAY_DEPLOY.md) 部署指南，内置 `ffmpeg` 与 `nodejs`：

```bash
docker build -t snapclone .
docker run -p 8000:8000 -e ACCESS_PASSWORD=your_password snapclone
```

---

## 🌐 本地访问地址

服务启动后，在浏览器打开：

- **Web 主界面**：`http://127.0.0.1:8000`
- **桌面工作台界面**：`http://127.0.0.1:8000/desktop`
- **服务健康检查**：`http://127.0.0.1:8000/health`

---

## 🔐 Cookies 登录态配置

绝大多数公开视频无需登录即可直接解析；当遇到需要账号身份的内容（如部分 Instagram 帖子、B 站高画质或 AI/CC 字幕、YouTube 年龄/会员限制或风控拦截等）时，请按以下任一方式配置 **Netscape 格式的 `cookies.txt`**：

### 方法 A：在网页端直接配置（推荐）

1. 在 Chrome / Edge 中安装 **Get cookies.txt LOCALLY** 扩展，或安装本项目自带的 **SnapClone 扩展**。
2. 在浏览器里登录你需要解析的目标网站（如 `youtube.com` 或 `bilibili.com`）。
3. 停留在目标网站页面：
   - 使用 **Get cookies.txt LOCALLY**：点击扩展图标 → **Export**，导出默认 Netscape 格式的 `cookies.txt` 文件，继续执行第 4 步上传；
   - 或在 **SnapClone 扩展** 底部点击钥匙图标，一键将当前站点 Cookies 同步至服务端（无需手动上传文件）。
4. 在 SnapClone 网页点击顶部导航栏 **Cookies** 状态胶囊（或展开下方 **登录态设置 (Cookies)** 卡片），将导出的 `cookies.txt` 文件拖拽至上传区域（或点击选择文件），再点击 **上传 Cookies**。
5. 顶部状态胶囊显示绿色圆点与已生效站点数量后，重新解析链接即可。无需使用时可随时在卡片中点击 **移除 Cookies**。

### 方法 B：放入本地目录或环境变量

- 也可直接将导出文件命名为 `cookies.txt` 放入项目根目录（或环境变量 `SNAPCLONE_DATA_DIR` 指定的数据目录），后端会自动读取。
- `cookies.txt` 等同于您的登录凭证，请勿泄露；该项目 `.gitignore` 已默认排除 `cookies.txt`，不会提交到 Git 仓库。

---

## 💡 常见问题

- **Q：为什么提示安装 Node.js 或解析 YouTube 报人机验证 / JS Challenge？**
  A：YouTube 需要 JS 运行时解算参数且对部分 IP/请求会校验登录态。请先确保本机已安装 `node`（或 `deno`/`bun`），必要时按上方步骤导入已登录 YouTube 的 `cookies.txt`，并可运行 `pip install -U yt-dlp` 升级解析引擎。
- **Q：B 站视频能解析，但提取字幕为空？**
  A：B 站 AI / CC 字幕接口要求包含有效的 `SESSDATA` 登录 Cookie（游客 Cookie 会被拦截）。请登录 `bilibili.com` 后重新导出并上传 `cookies.txt`。
- **Q：如何把自建网页分享给别人但防止被他人消耗流量？**
  A：在启动环境变量中配置 `ACCESS_PASSWORD`（例如在 Railway 的 Variables 中设置），全站接口、Web 页面及浏览器扩展请求均会校验该密码。

---

## 📜 免责声明

本工具仅供个人学习与合法素材备份使用，请严格遵守目标平台服务条款与原创作者版权，严禁将下载内容用于任何侵权或非法商业用途。
