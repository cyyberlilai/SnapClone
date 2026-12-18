# SnapClone Chrome 浏览器插件

配合 SnapClone 打造的 Manifest V3 谷歌浏览器扩展：支持**网页音视频流实时嗅探、内置视频预览、一键直接下载**，以及**一键发送网页链接到 SnapClone 原画解析服务**与**同步当前站点 Cookies**。

## 功能特点

1. **实时音视频流嗅探 + 徽标计数**
   - 自动捕获当前标签页加载的 MP4 / WebM / MOV / M3U8 / MPD / MP3 / M4A 等媒体资源与 DOM `<video>` / `<audio>` 标签。
   - 工具栏图标右上角实时显示当前页面嗅探到的媒体数量。
2. **类似参考图的高效弹窗交互**
   - 顶部支持 `Video (N)` / `Audio (N)` 分类过滤、排序切换（最新 / 文件大小）与页面重新扫描。
   - 点击任意条目左侧缩略图，可**在弹窗内直接展开视频/音频播放器预览**。
   - 每条媒体右侧支持**重命名**、**复制直链**、**一键下载**（HLS `.m3u8` 流自动交由 SnapClone 后端合并导出 MP4）。
3. **SnapClone 原画解析 & Cookies 一键同步**
   - 顶部卡片支持一键将当前网页发送给本地 SnapClone 服务（默认 `http://127.0.0.1:8000`）提取最高画质原视频与封面。
   - 底部钥匙图标可将当前浏览站点的登录态 Cookies 一键导出并同步到 SnapClone。
4. **双主题与双语支持**
   - 在设置（`⚙️`）中可切换浅色 / 黑夜模式、简体中文 / English、服务地址与最小文件过滤阈值。

## 安装方法（加载已解压的扩展程序）

1. 打开 Chrome 浏览器，在地址栏输入 `chrome://extensions/` 并回车。
2. 打开右上角的 **开发者模式**（Developer mode）开关。
3. 点击左上角 **加载已解压的扩展程序**（Load unpacked）。
4. 选择本项目的 `extension` 文件夹：
   `/Users/lilai/Desktop/000/WorkBuddy/SnapClone/extension`
5. 建议点击 Chrome 地址栏右侧拼图图标，将 **SnapClone - Media Sniffer & Downloader** 固定到工具栏使用。
