# SnapClone 云端托管与上线指南（Railway 部署手册）

---

## 一、Railway 是什么？它在这个项目里起什么作用？

**一句话理解：**
**Railway 是一个“免运维的云端服务器托管平台”。** 平时你在自己电脑上运行 `uvicorn main:app` 时，网站只能在本地打开；只要把代码托管到 Railway，它就会在云端帮你开一台 24 小时在线的机器，自动把代码打包跑起来，并免费分配一个任何设备都能打开的 `https://` 公网网页链接。

### 为什么 SnapClone 需要用 Railway？
SnapClone 不是一个普通的纯静态网页，它的后台（`main.py`）依赖几个关键能力：
1. **运行 Python + FastAPI 后端**：接收前端提交的视频链接，并在内存中实时维护批量下载的 SSE 进度条（`progress_data`）。
2. **调用系统软件 `ffmpeg`**：很多平台（如 YouTube、Bilibili）的高清视频和音频是分开的，必须在后台用 `ffmpeg` 无损合并成完整 MP4。
3. **临时读写文件与打包 ZIP**：单链接下载和批量下载需要在容器临时目录里合成视频或打包 ZIP，再完整返回给用户（不受 4.5 MB 响应体大小限制）。

Railway 原生支持通过项目根目录的 `Dockerfile` 自动安装 Python、`ffmpeg`、`nodejs` 并启动 FastAPI，因此你可以**直接把现有代码零改造部署上线**。

---

## 二、项目里已准备好的关键文件

在部署前，本项目已经为你配好了以下部署文件与机制：

| 文件 | 作用 |
| :--- | :--- |
| `Dockerfile` | 告诉 Railway 如何构建运行环境：基于 `python:3.13-slim`，自动安装 `ffmpeg`、`nodejs` 和 `requirements.txt` 依赖，并监听 `$PORT` 启动单进程 `uvicorn`。 |
| `.dockerignore` | 构建云端镜像时忽略本地 `venv/`、`downloads/`、`cookies.txt`、`.workbuddy/` 等，防止隐私 Cookie 或几百 MB 虚拟环境被打进镜像。 |
| `.gitignore` | 防止把本地 `cookies.txt`、`downloads/`、`.env` 和 `.workbuddy/` 误推送到 GitHub。 |
| `main.py` | 新增了可选的 `ACCESS_PASSWORD` 访问密码校验（HTTP Basic Auth）以及免鉴权健康检查接口 `GET /health`。 |

---

## 三、手把手上线步骤（约 3 分钟）

### 第 1 步：确认代码已推送到 GitHub
确保包含 `Dockerfile`、`.dockerignore` 和最新 `main.py` 的代码已经推送到 GitHub 仓库（`cyyberlilai/SnapClone` 的 `master` 分支）。后续每次你更新代码，只要执行 `git push`，Railway 就会自动重新构建上线。

### 第 2 步：登录 Railway 并创建新项目
1. 打开 [Railway 官网](https://railway.com)，点击右上角 **Login**，选择 **Continue with GitHub** 登录。
2. 登录后在控制台点击 **New Project**。
3. 在弹出的选项中选择 **Deploy from GitHub repo**。
4. 在仓库列表中找到并选择 **`cyyberlilai/SnapClone`**（如果是首次连接，按页面提示授权 Railway 读取该仓库即可）。
5. 选择后，Railway 会自动检测到根目录的 `Dockerfile` 并开始构建与部署。

### 第 3 步：在服务器变量中设置访问授权码与安全选项（强烈推荐）
因为免费额度有限，且服务器的 `cookies.txt` 是全局共享的，建议第一时间给网站加上访问授权保护：
1. **先回到项目画布（Architecture）**，点击中间你的 **`SnapClone` 服务卡片**（⚠️ 注意：不要进项目右上角的 `Project Settings → Shared Variables`，那个是给多服务共用的项目级共享变量；我们需要点进 **`SnapClone` 服务卡片本身**）。
2. 在弹出的 `SnapClone` 服务面板顶部，切换到 **Variables** 标签页（与 `Deployments`、`Metrics`、`Settings` 并排）。
3. 点击 **New Variable**，建议添加以下变量：
   - **`ACCESS_PASSWORD`**（必填）：设置你的访问授权码（例如 `MySnap2026!`）。
     - **默认体验（`ACCESS_MODE=actions`）**：所有人打开网址都能**直接浏览完整展示页**（不再一上来被浏览器原生密码框拦截）；只有点击「解析链接」「下载原视频」「提取 MP3」「提取字幕」「批量下载」时，才弹出与网站同风格的**输入访问授权码**弹窗（验证一次后浏览器自动记住）。
     - 如仍需老版“一打开首页就整站弹密码框”的效果，可额外增加变量 `ACCESS_MODE` = `full`。
   - **`PUBLIC_READONLY_COOKIES`**（公网展示强烈推荐，值填 `1`）：
     - 开启后，网页上的「上传 Cookies / 移除 Cookies」按钮与后台接口会被锁定并隐藏，防止访客删改或覆盖你挂在服务器上的登录 Cookie（同时隐藏账号覆盖域名明细）。

> **小贴士**：Chrome / Edge 浏览器扩展在设置中填写同一个 `ACCESS_PASSWORD` 后仍可正常连接云端。本地运行且不配置 `ACCESS_PASSWORD` 时不会触发任何验证。

#### 可选：永久保存服务器 `cookies.txt`（防重启/重新部署丢失）
如果你需要让 B 站 AI/CC 字幕、YouTube 等登录态在 Railway 重新部署或休眠重启后自动保留，可在同一个 **Variables** 页面再新增一条变量：
- 在本地 Mac 终端进入项目目录执行下面命令，会把 `cookies.txt` 编码后直接复制到剪贴板（不会把敏感内容打印到终端）：
  ```bash
  base64 -i cookies.txt | tr -d '\n' | pbcopy
  ```
- 回到 Railway 服务的 **Variables → New Variable**：
  - **Variable Name**：`DEFAULT_COOKIES_B64`
  - **Value**：直接粘贴（`Cmd + V`）刚才复制的一整串 Base64 文本，点击 **Add / Deploy**。
- 容器每次启动时若未找到本地 `cookies.txt`，会自动从该环境变量还原并写入（权限 `600`）。

### 第 4 步：生成公网网页链接
1. 依然在该服务的页面中，切换到 **Settings**（设置）标签页。
2. 向下找到 **Networking（网络）** 区域，点击 **Generate Domain**。
3. Railway 会自动生成一个免费的 HTTPS 域名（格式类似 `https://snapclone-production-xxxx.up.railway.app`）。
4. 等待服务状态变为绿色的 **Online / Active** 后，点击该链接即可在手机或电脑上随时访问。

### 第 5 步：配置健康检查与自动休眠（省额度）
在 **Settings** 页面还可以顺手打开两项优化：
- **Healthcheck Path**：填写 `/health`（用于让 Railway 自动确认后端是否正常启动）。
- **Serverless / App Sleeping**：开启闲置休眠，这样无人使用 5–10 分钟后容器会自动暂停，不消耗免费额度；下次打开网页时会自动唤醒。

---

## 四、额度说明与日常使用注意事项

1. **免费额度与费用机制（不绑卡不会欠费）**
   - **前 30 天试用期（Trial）**：新账号赠送一次性 **$5 美元**额度，有效期 30 天（单服务最高 2 vCPU / 1 GB 内存）。
   - **30 天后永久免费版（Free Plan）**：不绑卡也能继续保留使用，转为每月 **$1 美元**循环额度（当月清零），单服务限制为 1 vCPU / 0.5 GB（512 MB）内存 / 1 GB 临时盘。
   - **硬性停服保护**：只要**不绑定银行卡**，额度用完后服务只会暂停到下个计费周期重置，**绝不会产生欠费或自动扣款**。

2. **临时文件与 Cookies 重置**
   - 云端容器磁盘是临时性的。每次推送新代码重新部署，或容器重启后，`downloads/` 临时缓存及仅通过网页上传的 `cookies.txt` 都会清空；如需重启后自动恢复，建议按上文第 3 步配置 `DEFAULT_COOKIES_B64` 环境变量。

3. **视频平台机房 IP 提示**
   - 云服务器的机房 IP 比家用宽带更容易遇到 YouTube、Instagram 的风控校验；如果遇到解析提示需要登录，在网页底部展开「登录态设置 (Cookies)」上传导出的 `cookies.txt` 即可恢复。

---

## 五、绑定 Cloudflare 自定义域名

如果你想用自己在 Cloudflare 买的域名（例如 `dl.example.com`）直接访问服务，**不需要改动代码**，只需在 Railway 和 Cloudflare 分别操作 3 步：

### 1. 在 Railway 添加域名
1. 点进 **`SnapClone` 服务卡片** → 切换到 **Settings** 标签页。
2. 找到 **Networking / Public Networking**，点击 **+ Custom Domain**。
3. 输入你的域名（如 `dl.example.com` 或根域名 `example.com`）。
4. 复制页面给出的 **CNAME 目标地址**（类似 `xxxx.up.railway.app`）以及（如有提示的）**TXT 验证记录**。
   *(注：Railway 免费版每个服务支持绑定 1 个自定义域名，并会自动签发 Let's Encrypt HTTPS 证书。)*

### 2. 在 Cloudflare 添加 DNS 解析
1. 登录 Cloudflare 控制台，点进你的域名 → **DNS → Records**。
2. 添加一条 **CNAME** 记录：
   - **Type**：`CNAME`
   - **Name**：填前缀（如 `dl`；若绑定根域名则填 `@`）
   - **Target**：粘贴 Railway 给你的 `.up.railway.app` 地址
   - **Proxy status**：**推荐直接关闭代理，选灰色云朵（DNS only）**
3. 若 Railway 要求校验所有权，按其提示再添加对应的 **TXT** 记录；回到 Railway 等待几分钟，状态变为绿色通过（证书签发完成）即可访问。

### 3. 选灰色云朵（DNS only）时的避坑提醒
- **为什么更推荐灰云**：大视频下载与 `ffmpeg` 合并耗时较长，灰云直连 Railway 不会触发 Cloudflare 免费版约 100 秒的 `524` 代理超时，也不会因为 Cloudflare 的 `SSL/TLS` 模式选错导致重定向死循环。
- **刚绑定时稍等几分钟**：CNAME 生效后 Railway 需要 1–5 分钟自动签发 Let's Encrypt 证书；刚绑定立刻访问若提示证书未就绪，等 Railway 面板里的域名状态变绿再刷新即可。
- **记得设置 `ACCESS_PASSWORD`**：灰云不经过 Cloudflare 代理防护，请务必确认已在 Railway 服务的 **Variables** 里配置 `ACCESS_PASSWORD`。
- *(补充：如果你后续确实需要开启橙色云朵 Proxied，务必在 Cloudflare **SSL/TLS → Overview** 将模式设为 **`Full`**，切勿选 `Flexible` 或 `Full (strict)`。)*

