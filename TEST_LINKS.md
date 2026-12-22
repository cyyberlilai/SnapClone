# 测试视频链接清单

用于 SnapClone 各平台下载与合集/频道解析功能的回归测试。单条链接可直接粘贴到「下载」输入框，合集/播放列表链接可用于「频道」或批量解析测试。

## 单视频 / 帖子链接

| # | 平台 | 测试链接 | 平台备注 |
|---|---|---|---|
| 1 | YouTube Shorts | https://www.youtube.com/shorts/8ykBtNVCYxU | 短视频（Shorts）解析与竖屏封面验证 |
| 2 | Bilibili | https://www.bilibili.com/video/BV1mDkhzoEnA/?spm_id_from=333.1365.list.card_archive.click&vd_source=44e1eb87bcf0d329494f47dfe63fb41c | CDN 偶发 567/403，代码已加 FFmpeg 回退 + Range 头 |
| 3 | YouTube | https://www.youtube.com/watch?v=v4eE-o2QmPI | 签名挑战需 JS runtime，代码已配置 bun |
| 4 | X (Twitter) | https://x.com/leaf_sanren/status/2128338279980519907/video/1 | — |
| 5 | Facebook | https://www.facebook.com/reel/2761926207320638 | 公开视频通常无需 cookies |
| 6 | TikTok | https://www.tiktok.com/@lunaromantic6/video/7607008059268828430 | 封面优先取 `info['thumbnail']`，避免选到裁剪图 |
| 7 | Instagram | https://www.instagram.com/p/C9uOEkBu3_1 | 多数内容需要 cookies |
| 8 | Pinterest | https://au.pinterest.com/pin/947796684101156761 | 对外转码上限 720p，标称 1080p/4K 只是原片元数据 |
| 9 | Dailymotion | https://www.dailymotion.com/video/xbt4kmq | 竖屏视频走官方 API 取竖屏封面 |
| 10 | Reddit | https://packaged-media.redd.it/a217jcpzrl4i1/pb/m2-res_572p.mp4?m=DASHPlaylist.mpd&var=sgpssan&v=1&e=1796569200&s=9b5192ef80485bbba2942feb88348ec59259cd81 | 帖子链接需要 cookies；此直链带签名会过期，建议改用帖子页链接 |
| 11 | Threads | https://www.threads.com/@kellie.fesler/post/DgkylwQFnRR/media | 依赖 `yt-dlp-threads` 插件；该帖实际链接到一条 Instagram Reel |

## 频道 / 合集 / 播放列表链接

| # | 平台 | 测试链接 | 平台备注 |
|---|---|---|---|
| 1 | Bilibili 合集 | https://space.bilibili.com/97178918/lists/8518692?type=season | 用于测试 B 站合集（Season）列表解析、UP 主信息与批量下载 |
| 2 | YouTube Playlists | https://www.youtube.com/watch?v=9hWEtE56KSg&list=PLK8rVA0_KzOe9M2DlCl_oiFc9z9GCEoVy | 用于测试带 `list=` 的播放列表解析与多条视频抓取 |

## 使用说明

- **需要 cookies 的平台**：Instagram、Reddit（可在网页端 Cookies 卡片上传 `cookies.txt`，或在桌面端「设置」/ 浏览器扩展中同步）。
- **Reddit 直链**：单视频第 10 条是 CDN 签名直链，带有效期参数，过期后请从 Reddit 帖子页重新复制帖子链接。
- **Threads**：插件只在服务进程启动时加载，若刚安装插件需重启服务。
- 网页端下载文件默认输出到项目根目录的 `downloads/`，桌面端输出到界面底部「保存至」所配置的目录。
