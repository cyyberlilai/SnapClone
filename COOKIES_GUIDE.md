# SnapClone Cookies 导出、合并与全端配置指南

本指南整理了从浏览器安全导出保活 `cookies.txt`、将多平台（如 YouTube、Bilibili、Facebook 等）合并为同一份文件，以及分别应用到 **线上 Railway 网页版**、**本地网页版** 和 **本地桌面端** 的完整步骤。

---

## 一、在无痕浏览器中导出保活的 `cookies.txt`

> 适用场景：解决 YouTube `Sign in to confirm you’re not a bot`、B 站 AI/CC 字幕、Facebook / Threads / Instagram 等需要登录态才能解析的内容。

### 为什么推荐用“无痕窗口”导出？
平时日常使用的浏览器只要保持开启，YouTube 等平台就会在后台自动刷新轮换会话密钥（如 `__Secure-1PSIDTS` / `__Secure-3PSIDTS`），导致你刚导出的那份 `cookies.txt` 很快失效。通过**无痕窗口导出后直接关闭整个窗口**，可以最大限度保活 Cookie。

### 第 1 步：允许扩展在无痕模式下运行（首次只需设置一次）
无痕窗口内无法直接访问扩展商店安装插件，需先在**正常窗口**装好 **[Get cookies.txt LOCALLY](https://chromewebstore.google.com/detail/get-cookies-txt-locally/cclelndahbckbenkjhflpdbgdldlbecc)**，再开启权限：

- **Chrome 浏览器**：
  1. 地址栏输入 `chrome://extensions/` 回车（或点击右上角拼图图标 →「管理扩展程序」）；
  2. 找到 **Get cookies.txt LOCALLY**，点击 **「详情」（Details）**；
  3. 向下找到并打开 **「在无痕模式下启用」（Allow in Incognito）** 开关。
- **Edge 浏览器**：
  1. 地址栏输入 `edge://extensions/` 回车；
  2. 找到该扩展，点击 **「详细信息」（Details）**；
  3. 勾选 **「在 InPrivate 模式下允许」**。

> **备选方案（不想改扩展权限）**：点击 Chrome 右上角浏览器头像 → **「+ 添加」** 创建一个不登录同步的空白临时个人资料窗口，在里面装插件、登录小号并导出，导出后直接关闭并删掉该临时个人资料，效果与无痕窗口相同。

### 第 2 步：在无痕窗口登录并导出
1. 按 `Cmd + Shift + N`（Windows 为 `Ctrl + Shift + N`）打开全新的无痕窗口；
2. 打开目标网站（如 `https://www.youtube.com`、`https://www.bilibili.com`、`https://www.facebook.com` —— **随便一个视频页或首页均可**，因为登录态绑定在整个主域名下）；
3. **确认已真正登录**：页面右上角必须看到你的账号头像（建议全部使用**专门注册的小号**，不要使用私人主号）；
4. 点击右上角拼图图标里的 **Get cookies.txt LOCALLY**，导出当前站点的 Netscape 格式文件（可分别命名为 `youtube.txt`、`bilibili.txt`、`facebook.txt`）；
5. **立刻直接关闭整个无痕窗口**（⚠️ **切勿点击网页上的“退出登录”**，直接关掉窗口即可）。

### 第 3 步：确认导出的是“完整有效登录态”（以 YouTube 为例）
用文本编辑器打开导出的文件，或在项目目录下运行下面这条安全命令（**仅查看域名和字段名，不会打印任何隐私 Cookie 值**）：

```bash
./venv/bin/python -c '
import os
p = os.path.expanduser("~/Downloads/cookies.txt")
yt_keys = set()
with open(p, encoding="utf-8", errors="ignore") as f:
    for line in f:
        s = line.strip()
        if not s: continue
        if s.startswith("#HttpOnly_"): s = s[len("#HttpOnly_"):]
        elif s.startswith("#"): continue
        parts = s.split("\t")
        if len(parts) >= 7 and "youtube.com" in parts[0].lower():
            yt_keys.add(parts[5])
auth = {"LOGIN_INFO", "SID", "HSID", "SSID", "APISID", "SAPISID", "__Secure-1PSID", "__Secure-3PSID", "__Secure-3PAPISID"}
print("YouTube auth keys:", sorted(yt_keys & auth))
print("All YouTube keys:", sorted(yt_keys))
'
```

- **有效登录态**：能看到 `LOGIN_INFO` 以及 `SID` / `SAPISID` / `__Secure-1PSID` / `__Secure-3PSID` 等认证字段。
- **无效游客态**：如果只有 `VISITOR_INFO1_LIVE`、`YSC`、`PREF`、`SOCS`、`GPS`，说明导出时并未成功登录，需要重新在无痕窗口登录后导出。

---

## 二、将多平台 Cookies 合并到同一个 `cookies.txt`

`cookies.txt` 本身就是一个**多平台总表**（每行第一列标明了对应域名），可以把 YouTube、B 站、Facebook 等多个平台的 Cookie 放进同一份文件里。常用合并方法有两种：

### 方法 A：利用本地网页 + SnapClone 浏览器扩展按域名自动合并（最省事）

SnapClone 扩展点击同步时调用的是 `/api/cookies/upload?merge=true`，后端 `merge_netscape_cookies()` 会**只替换对应站点域名，完整保留其他已保存平台**。

1. 在本地终端启动网页服务：
   ```bash
   ./venv/bin/python -m uvicorn main:app --host 127.0.0.1 --port 8000 --reload
   ```
2. 浏览器打开 `http://127.0.0.1:8000`，展开页面下方的 **「登录态设置 (Cookies)」**，上传你先导出的第一份文件（例如刚才无痕导出的 **YouTube `cookies.txt`**）作为底稿；
3. 确保 **SnapClone 浏览器扩展** 设置中的服务器地址指向 `http://127.0.0.1:8000`；
4. 在浏览器里分别打开你已登录小号的 **B 站标签页**、**Facebook 标签页**，各点击一次扩展里的 **「同步当前站点 Cookies」**；
5. 完成后，项目根目录下的 `cookies.txt` 就已经是包含 **YouTube + B 站 + Facebook** 的完整合并总表。

### 方法 B：手工导出多个 `.txt` 文件后用脚本合并（最可控，适合全部走无痕窗口导出）

如果你分别在无痕窗口导出了 `youtube.txt`、`bilibili.txt`、`facebook.txt`（例如放在 `~/Downloads/` 下），可以直接调用项目内置的 `merge_netscape_cookies` 把它们合并成项目根目录下的 `cookies.txt`：

```bash
./venv/bin/python -c '
import os
from main import merge_netscape_cookies

files = [
    "~/Downloads/youtube.txt",
    "~/Downloads/bilibili.txt",
    "~/Downloads/facebook.txt",
]

merged = b"# Netscape HTTP Cookie File\n"
for path in files:
    full_path = os.path.expanduser(path)
    if os.path.isfile(full_path):
        with open(full_path, "r", encoding="utf-8", errors="ignore") as f:
            merged = merge_netscape_cookies(merged.decode("utf-8"), f.read())
        print("Merged:", full_path)

with open("cookies.txt", "wb") as out:
    out.write(merged)
print("Saved merged cookies.txt, bytes:", len(merged))
'
```

> ⚠️ **安全提醒**：切勿使用浏览器插件的「Export All Cookies（导出所有网站）」按钮并上传到云端，那样会把你邮箱、网盘、银行等无关网站的隐私 Cookie 全部带进去。只导出并合并你需要下载的视频平台即可。

---

## 三、在线网页（Railway 云端）连接环境变量的方法

线上公网版本建议开启只读保护，通过 **Railway 环境变量** 统一注入这份合并好的多平台 `cookies.txt`，既能防止容器重启丢失，也能防止访客互相覆盖或查看你的登录态。

### 第 1 步：把合并好的 `cookies.txt` 转成单行 Base64
在项目根目录终端执行（不会在屏幕上打印敏感内容，会自动复制到剪贴板）：

```bash
base64 -i cookies.txt | tr -d '\n' | pbcopy
```

*(如果文件在其他位置，把 `cookies.txt` 换成实际路径即可。)*

### 第 2 步：配置 Railway 服务变量
1. 登录 [Railway 控制台](https://railway.com) → 进入你的项目 → 点击 **`SnapClone` 服务卡片**；
2. 切换到顶部 **Variables** 标签页；
3. 确认并设置以下两个变量：
   - **`DEFAULT_COOKIES_B64`**：新建或编辑该变量，直接 `Cmd + V` 粘贴刚才复制的 Base64 字符串并保存；
   - **`PUBLIC_READONLY_COOKIES`**：值设为 `1`（强烈建议保持开启：开启后网页端会隐藏上传/移除按钮和域名明细，防止访客删改服务器共享的 Cookie）。

### 第 3 步：触发重新部署（Redeploy）使新 Cookie 生效
- 保存变量后如果 Railway 没有自动重建部署，请切到 **Deployments** 标签页，点击最新一次部署右侧菜单的 **Redeploy**。
- **为什么必须重启/重部署？** 因为 `main.py` 中的 `restore_default_cookies_from_env()` 只在容器临时磁盘上还不存在 `cookies.txt` 时，才会从 `DEFAULT_COOKIES_B64` 解码写入（权限 `0600`）。重建容器后新的多平台 Cookies 才会立刻生效。

> **关于公网访客与云端 IP 的说明**：
> - 请在 `DEFAULT_COOKIES_B64` 中始终使用**专门的小号**；
> - 不要把 `/desktop` 页面直接作为公开链接挂给陌生访客（`/desktop` 会将文件下载到服务器硬盘，且开启 `ACCESS_PASSWORD` 后该页面无登录弹窗）；
> - 云服务器属于机房 IP，YouTube 对机房 IP 的校验比家用网络更严格；若偶尔遇到云端风控，使用下方本地桌面端通常可以稳定解析。

---

## 四、在本地桌面端与本地网页中的使用步骤

### 1. 本地桌面端（`SnapClone.app` / Windows 安装包）
桌面端将 Cookie 独立保存在各自电脑的用户目录中（不会读取项目源码目录，也不会打包进安装包）：
- **macOS**：`~/Library/Application Support/SnapClone/cookies.txt`
- **Windows**：`%APPDATA%\SnapClone\cookies.txt`

**导入方法（二选一）：**
- **方式 1（导入合并好的 `cookies.txt`）**：
  1. 打开桌面端 `SnapClone`；
  2. 点击左侧边栏底部的 **「Cookies」状态胶囊**（或打开 **设置** 面板向下滚动到 **Cookies Manager**）；
  3. 将合并好的 `cookies.txt` 拖入虚线框（或点击选择文件），再点击 **「Upload Cookies / 上传 Cookies」** 即可立即生效。
- **方式 2（用浏览器扩展逐站同步）**：
  1. 打开浏览器的 **SnapClone 扩展**，在设置中确认服务器地址指向本地桌面端地址；
  2. 打开已登录的目标视频网站页面，点击 **「同步当前站点 Cookies」** 即可按域名追加合并。

### 2. 本地网页版（本地运行 `main.py`）
本地开发运行 `main.py`（未设置 `PUBLIC_READONLY_COOKIES=1`）时，数据目录直接指向**项目根目录下的 `cookies.txt`**：

1. 启动本地 Web 服务：
   ```bash
   ./venv/bin/python -m uvicorn main:app --host 127.0.0.1 --port 8000 --reload
   ```
2. 浏览器打开 `http://127.0.0.1:8000`；
3. 向下滚动展开 **「登录态设置 (Cookies)」** 卡片：
   - **整份替换上传**：将 `cookies.txt` 拖入上传区，点击 **「上传 Cookies」**；
   - **按站点增量合并**：通过浏览器扩展点击「同步当前站点 Cookies」（不会覆盖其他站点）；
   - **恢复游客模式**：点击 **「移除 Cookies」** 即可删除本地 `cookies.txt`。

> **提示**：`.gitignore` 和 `.dockerignore` 均已忽略 `cookies.txt`，本地测试使用的 `cookies.txt` 不会被推送到 GitHub 仓库或打进云端 Docker 镜像。
