const translations = {
    zh: {
        title: "SnapClone",
        heroBadge: "支持 1000+ 平台 · FFmpeg 无损合流",
        heroTitle: "原画级万能媒体解析引擎",
        subtitle: "粘贴链接即可一键提取最高画质原视频、无损音画合并与原始封面",
        singleExtractTitle: "单链接解析",
        inputPlaceholder: "在此粘贴视频、图片或网页链接 (例如: YouTube, TikTok...)",
        extractBtn: "解析链接",
        parsingLoading: "正在解析资源，请稍候...",
        previewDownloadBtn: "下载原视频",
        dlThumbnailBtn: "下载封面图片",
        downloadHint: "提示：系统会优先保留站点提供的最高画质原始格式；如果站点将音视频分离提供，则会在后台无损合并后再下载到您的设备。",
        batchThumbTitle: "批量下载封面 (TXT)",
        batchThumbDesc: "上传包含视频链接的 .txt 文件 (每行一个链接)，服务器将自动打包所有封面为 ZIP 文件供您下载。",
        batchThumbBtn: "批量下载封面 ZIP",
        batchThumbLoading: "正在后台批量解析并打包封面，可能需要几分钟，请勿刷新页面...",
        batchVideoTitle: "批量下载视频 (TXT)",
        batchVideoDesc: "上传包含视频链接的 .txt 文件 (每行一个链接)，服务器将在后台逐个下载各站点可获取的最高画质原始视频；如遇分离音视频源，将自动无损合并后再打包为 ZIP 文件。",
        batchVideoBtn: "批量下载视频 ZIP",
        batchVideoLoading: "正在后台逐个下载最高画质视频（文件体积较大）；如果站点提供的是分离音视频源，系统会自动无损合并。此过程可能需要较长时间，请耐心等待，切勿刷新页面...",
        
        // File Input
        chooseFile: "选择文件",
        noFileChosen: "未选择文件",

        // Progress translations
        statusPreparing: "准备中...",
        statusDownloading: "正在下载...",
        statusZipping: "正在打包 ZIP...",
        statusCompleted: "已完成",
        statusError: "发生错误",
        labelSpeed: "速度: ",
        labelETA: "剩余时间: ",
        msgZipping: "正在打包 ZIP 文件，请稍候...",
        msgFetchingThumb: "正在提取第 {curr}/{total} 张封面...",
        msgProcessingVideo: "正在准备第 {curr}/{total} 个视频...",
        msgDownloadingVideo: "正在下载第 {curr}/{total} 个视频...",
        msgAllThumbsFinished: "所有封面提取完成！",
        msgAllVideosFinished: "所有视频下载完成！",

        // Theme translations
        themeLight: "浅色模式",
        themeDark: "深色模式",
        toggleTheme: "切换主题",
        switchLanguage: "切换语言",

        // Error messages
        errInvalidUrl: "请输入有效的链接",
        errParseFail: "解析失败: ",
        errNetworkReq: "网络请求失败: ",
        errUnknown: "未知错误",
        errSelectTxt: "请先选择一个包含链接的 .txt 文件",
        errBatchFail: "批量下载失败: ",
        errServerResp: "服务器响应错误: ",

        // Cookies
        cookiesTitle: "登录态设置 (Cookies)",
        cookiesDesc: "绝大多数公开视频无需配置即可直接解析。仅部分内容（如 Reddit 视频、Instagram 特定帖子或私密内容）需要登录态；用下方扩展导出对应网站的 cookies.txt 上传即可（文件仅保存在本机）。",
        cookiesStep1: "在 Chrome / Edge 中安装扩展 <strong>Get cookies.txt LOCALLY</strong>。",
        cookiesStep2: "在该浏览器中登录目标网站（如 Instagram、Reddit）。",
        cookiesStep3: "停留在该网站页面，点扩展图标 → Export（使用默认 Netscape 格式），导出 cookies.txt。",
        cookiesStep4: "回到本工具上传该文件，然后重新解析链接。",
        cookiesChooseFile: "选择 cookies.txt",
        cookiesUploadBtn: "上传 Cookies",
        cookiesDeleteBtn: "移除 Cookies",
        cookiesStatusNone: "当前状态：未配置 cookies（游客模式）",
        cookiesStatusActive: "当前状态：已生效，覆盖域名：{domains}",
        cookiesUploadOk: "Cookies 已保存并生效",
        cookiesDeleted: "Cookies 已移除",
        cookiesInvalid: "请选择有效的 Netscape 格式 cookies.txt 文件",
        cookiesExpand: "展开配置",
        cookiesCollapse: "收起配置",
        cookiesNavGuest: "Cookies：游客模式",
        cookiesNavActive: "Cookies：已生效",
        cookiesNavActiveCount: "Cookies：已生效 ({count})",
        cookiesHelpBtn: "如何导出？",
        cookiesDropHint: "拖拽 cookies.txt 到此处，或点击选择文件",
        cookiesBadgeUnconfigured: "未配置 · 游客模式",
        cookiesBadgeActiveCount: "已启用 {count} 个域名",
        cookiesBadgeActive: "已启用 cookies",
        cookiesLocalNote: "仅部分需登录内容需要，文件仅保存在本机",
        cookiesDomainsPrefix: "覆盖域名：",

        // Footer
        footerCopyright: "© 2027 SnapClone",
        footerPrivacy: "Cookies 仅在本地处理 · 不上传第三方",

        // Extension Showcase
        extBadge: "浏览器扩展 · Chrome / Edge",
        extTitle: "SnapClone Extension",
        extDesc: "无需复制粘贴链接，浏览任意网页时自动嗅探视频与音频流；支持弹窗内嵌预览、一键原画解析、M3U8 无损合流及站点 Cookies 同步。",
        extDownloadZip: "下载扩展安装包 (.zip)",
        extInstallToggle: "安装指南",
        extCompat: "兼容 Chrome · Edge · Arc · Brave 等 Chromium 内核浏览器",
        extStep1: "下载并解压 <strong>SnapClone-Extension.zip</strong> 安装包。",
        extStep2: "浏览器打开 <code>chrome://extensions</code>（Edge 打开 <code>edge://extensions</code>），开启右上角「开发者模式」。",
        extStep3: "点击「加载已解压的扩展程序」，选中解压后的 <strong>SnapClone-Extension</strong> 文件夹；若连云端，在插件设置填入当前网址与密码即可。",
        extMockExtract: "SnapClone 解析",
        extMockOrder: "最新",
        extMockDlVideo: "下载原画视频",
        extMockDlCover: "下载封面",
        extMockPageTitle: "东京雨夜漫步 4K 城市纪实 - YouT...",
        extMockYtTitle: "东京雨夜漫步 4K 城市纪实 · HDR",
        extMockTtTitle: "TikTok · 黄金海岸日落浪花.mp4",
        toolsMenuLabel: "工具",
        toolVideoToMp3: "视频转 MP3",
        toolVideoToMp3Desc: "本地视频或任意链接提取音频",
        toolYoutubeToMp3: "YouTube 转 MP3",
        toolYoutubeToMp3Desc: "一键提取 YouTube 高音质 MP3",
        toolYoutubeTranscript: "YouTube 字幕逐字稿",
        toolYoutubeTranscriptDesc: "提取人工与自动生成 CC 字幕",
        toolBilibiliSubtitles: "B 站字幕提取",
        toolBilibiliSubtitlesDesc: "提取 Bilibili CC 与 AI 字幕",
        dlAudioBtn: "提取 MP3 音频",
        extractSubBtn: "提取字幕 / 逐字稿",
        extractSubLoading: "正在提取字幕...",
        subPanelTitle: "字幕 / 逐字稿",
        subModeTranscript: "文字稿",
        subModeTimestamped: "带时间戳",
        subModeCues: "逐句字幕",
        subCopyBtn: "复制全文",
        subCopiedBtn: "已复制",
        subDlPrefix: "下载 ",
        subStatsTemplate: "{count} 字 · 约 {mins} 分钟读完",
        subAutoTag: "自动",
        subManualTag: "人工",
        subEmpty: "该视频未提供可用字幕轨道",
        subBilibiliCookiesHint: "B 站要求登录后才返回该视频的 AI / CC 字幕：当前 cookies.txt 未检测到有效的 B 站登录 Cookie（SESSDATA，目前仅含游客 Cookie）。请在浏览器登录 bilibili.com 后重新导出 cookies.txt，并在下方「登录态设置」上传后重试。",
        subFetchFail: "字幕获取失败: ",
        mp3Title: "视频转 MP3 (本地 / 链接)",
        mp3Summary: "本地视频 FFmpeg 转码，或直接将任意视频链接提取为 MP3",
        mp3Expand: "展开工具",
        mp3Collapse: "收起工具",
        mp3DropHint: "拖拽本地视频到此处 (mp4 / mov / mkv / webm)，或点击选择",
        mp3ConvertBtn: "转为 MP3 下载",
        mp3Converting: "正在转码为 MP3...",
        mp3ConvertDone: "MP3 转码完成，已开始下载",
        mp3SelectFileErr: "请先选择一个本地视频文件",
        mp3UrlInputPlaceholder: "或粘贴任意视频 / YouTube 链接直接提取 MP3...",
        mp3UrlExtractBtn: "链接转 MP3",
        mp3UrlEmptyErr: "请输入有效的视频链接",
        urlPlaceholderYtMp3: "粘贴 YouTube 视频链接，点击解析后一键下载 MP3...",
        urlPlaceholderYtSub: "粘贴 YouTube 视频链接，解析后自动提取字幕逐字稿...",
        urlPlaceholderBiliSub: "粘贴 B 站 (bilibili.com) 视频链接，自动提取字幕..."
    },
    en: {
        title: "SnapClone",
        heroBadge: "1000+ Platforms · Lossless FFmpeg Merge",
        heroTitle: "Save Anything. In Original Quality.",
        subtitle: "Paste any link to extract source-quality videos, lossless merged streams, and original thumbnails.",
        singleExtractTitle: "Single Link Extraction",
        inputPlaceholder: "Paste video, image, or web link here (e.g., YouTube, TikTok...)",
        extractBtn: "Extract Link",
        parsingLoading: "Parsing resources, please wait...",
        previewDownloadBtn: "Download Video",
        dlThumbnailBtn: "Download Thumbnail",
        downloadHint: "Hint: The downloader keeps the highest-quality source format whenever the site provides one directly. If the site separates video and audio streams, they will be merged losslessly before download.",
        batchThumbTitle: "Batch Download Thumbnails (TXT)",
        batchThumbDesc: "Upload a .txt file containing video links (one link per line), and the server will automatically pack all thumbnails into a ZIP file for you to download.",
        batchThumbBtn: "Batch Download Thumbnails ZIP",
        batchThumbLoading: "Parsing and packing thumbnails in the background, this may take a few minutes, please do not refresh the page...",
        batchVideoTitle: "Batch Download Videos (TXT)",
        batchVideoDesc: "Upload a .txt file containing video links (one per line). The server will download the highest-quality source video available for each site and merge streams losslessly only when the site provides video/audio separately before packing everything into a ZIP file.",
        batchVideoBtn: "Batch Download Videos ZIP",
        batchVideoLoading: "Downloading the highest-quality videos in the background (large files). When a site provides separate video/audio streams, they will be merged losslessly. This may take a long time depending on network speed and video quantity. Please do not refresh the page...",
        
        // File Input
        chooseFile: "Choose File",
        noFileChosen: "No file chosen",

        // Progress translations
        statusPreparing: "Preparing...",
        statusDownloading: "Downloading...",
        statusZipping: "Zipping...",
        statusCompleted: "Completed",
        statusError: "Error",
        labelSpeed: "Speed: ",
        labelETA: "ETA: ",
        msgZipping: "Packing files into ZIP, please wait...",
        msgFetchingThumb: "Fetching thumbnail {curr}/{total}...",
        msgProcessingVideo: "Processing video {curr}/{total}...",
        msgDownloadingVideo: "Downloading video {curr}/{total}...",
        msgAllThumbsFinished: "All thumbnails finished!",
        msgAllVideosFinished: "All videos downloaded!",

        // Theme translations
        themeLight: "Light Mode",
        themeDark: "Dark Mode",
        toggleTheme: "Toggle Theme",
        switchLanguage: "Switch Language",

        // Error messages
        errInvalidUrl: "Please enter a valid link",
        errParseFail: "Extraction failed: ",
        errNetworkReq: "Network request failed: ",
        errUnknown: "Unknown error",
        errSelectTxt: "Please select a .txt file containing links first",
        errBatchFail: "Batch download failed: ",
        errServerResp: "Server response error: ",

        // Cookies
        cookiesTitle: "Login State (Cookies)",
        cookiesDesc: "Most public videos work without cookies. Only certain content (such as Reddit videos, specific Instagram posts, or private content) requires a login; export that site's cookies.txt with the extension below and upload it here (stored locally only).",
        cookiesStep1: "Install the <strong>Get cookies.txt LOCALLY</strong> extension in Chrome / Edge.",
        cookiesStep2: "Log in to the target site in that browser (e.g. Instagram, Reddit).",
        cookiesStep3: "Stay on that site's page, open the extension → Export (keep the default Netscape format), and save cookies.txt.",
        cookiesStep4: "Upload the file here, then parse your link again.",
        cookiesChooseFile: "Choose cookies.txt",
        cookiesUploadBtn: "Upload Cookies",
        cookiesDeleteBtn: "Remove Cookies",
        cookiesStatusNone: "Status: no cookies configured (guest mode)",
        cookiesStatusActive: "Status: active, domains: {domains}",
        cookiesUploadOk: "Cookies saved and active",
        cookiesDeleted: "Cookies removed",
        cookiesInvalid: "Please choose a valid Netscape-format cookies.txt file",
        cookiesExpand: "Configure",
        cookiesCollapse: "Collapse",
        cookiesNavGuest: "Cookies: Guest",
        cookiesNavActive: "Cookies: Active",
        cookiesNavActiveCount: "Cookies: Active ({count})",
        cookiesHelpBtn: "How to export?",
        cookiesDropHint: "Drop cookies.txt here, or click to browse",
        cookiesBadgeUnconfigured: "Not configured · Guest",
        cookiesBadgeActiveCount: "{count} domain(s) active",
        cookiesBadgeActive: "Cookies active",
        cookiesLocalNote: "Only needed for login-gated content · stored locally",
        cookiesDomainsPrefix: "Domains: ",

        // Footer
        footerCopyright: "© 2027 SnapClone",
        footerPrivacy: "Cookies processed locally · No third-party uploads",

        // Extension Showcase
        extBadge: "Browser Extension · Chrome / Edge",
        extTitle: "SnapClone Extension",
        extDesc: "No copy-paste needed — auto-detects video and audio streams on any webpage. Preview inline, extract original quality, merge M3U8 streams, and sync site cookies in one click.",
        extDownloadZip: "Download Extension (.zip)",
        extInstallToggle: "How to Install",
        extCompat: "Works on Chrome · Edge · Arc · Brave & Chromium browsers",
        extStep1: "Download and unzip <strong>SnapClone-Extension.zip</strong>.",
        extStep2: "Open <code>chrome://extensions</code> (or <code>edge://extensions</code>) and enable <strong>Developer mode</strong>.",
        extStep3: "Click <strong>Load unpacked</strong> and select the <strong>SnapClone-Extension</strong> folder; for cloud mode, enter your server URL & password in Extension Settings.",
        extMockExtract: "SnapClone Extract",
        extMockOrder: "Order",
        extMockDlVideo: "Download Best Video",
        extMockDlCover: "Download Cover",
        extMockPageTitle: "Tokyo Rainy Night Walk 4K - YouT...",
        extMockYtTitle: "Tokyo Rainy Night Walk 4K HDR...",
        extMockTtTitle: "TikTok - Golden Sunset Wave.mp4",
        toolsMenuLabel: "Tools",
        toolVideoToMp3: "Video to MP3",
        toolVideoToMp3Desc: "Convert local file or link to MP3",
        toolYoutubeToMp3: "YouTube to MP3",
        toolYoutubeToMp3Desc: "Extract YouTube audio as MP3",
        toolYoutubeTranscript: "YouTube Transcript",
        toolYoutubeTranscriptDesc: "Fetch manual & auto CC captions",
        toolBilibiliSubtitles: "Bilibili subtitles",
        toolBilibiliSubtitlesDesc: "Extract Bilibili CC & AI captions",
        dlAudioBtn: "Download MP3 Audio",
        extractSubBtn: "Extract Subtitles",
        extractSubLoading: "Fetching subtitles...",
        subPanelTitle: "Subtitles / Transcript",
        subModeTranscript: "Transcript",
        subModeTimestamped: "Timestamped",
        subModeCues: "Line by Line",
        subCopyBtn: "Copy All",
        subCopiedBtn: "Copied",
        subDlPrefix: "Download ",
        subStatsTemplate: "{count} chars · ~{mins} min read",
        subAutoTag: "Auto",
        subManualTag: "Manual",
        subEmpty: "No subtitle tracks available for this video",
        subBilibiliCookiesHint: "Bilibili requires an authenticated session (SESSDATA cookie) to return AI / CC subtitles for this video. Your current cookies.txt has no active Bilibili login cookie. Log in at bilibili.com, re-export cookies.txt, upload it in Login State (Cookies) below, and retry.",
        subFetchFail: "Subtitle extraction failed: ",
        mp3Title: "Video to MP3 (Local / URL)",
        mp3Summary: "Transcode a local video via FFmpeg or extract MP3 from any URL",
        mp3Expand: "Expand Tool",
        mp3Collapse: "Collapse Tool",
        mp3DropHint: "Drag a local video here (mp4 / mov / mkv / webm), or click to browse",
        mp3ConvertBtn: "Convert to MP3",
        mp3Converting: "Converting to MP3...",
        mp3ConvertDone: "MP3 ready — download started",
        mp3SelectFileErr: "Please select a local video file first",
        mp3UrlInputPlaceholder: "Or paste any video / YouTube URL to extract MP3...",
        mp3UrlExtractBtn: "URL to MP3",
        mp3UrlEmptyErr: "Please enter a valid video URL",
        urlPlaceholderYtMp3: "Paste a YouTube link to extract & download MP3...",
        urlPlaceholderYtSub: "Paste a YouTube link to fetch Transcript / CC captions...",
        urlPlaceholderBiliSub: "Paste a Bilibili video URL to extract subtitles..."
    }
};

let currentLang = localStorage.getItem('snapclone_lang') || 'zh';

window.setLanguage = function(lang) {
    if (!translations[lang]) lang = 'zh';
    currentLang = lang;
    localStorage.setItem('snapclone_lang', lang);
    
    document.querySelectorAll('[data-i18n]').forEach(el => {
        const key = el.getAttribute('data-i18n');
        if (translations[lang][key]) {
            el.innerHTML = translations[lang][key]; // Using innerHTML if there's any HTML formatting inside, or textContent
        }
    });

    document.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
        const key = el.getAttribute('data-i18n-placeholder');
        if (translations[lang][key]) {
            el.placeholder = translations[lang][key];
        }
    });

    document.querySelectorAll('[data-i18n-title]').forEach(el => {
        const key = el.getAttribute('data-i18n-title');
        if (translations[lang][key]) {
            el.title = translations[lang][key];
        }
    });

    document.querySelectorAll('[data-i18n-tooltip]').forEach(el => {
        const key = el.getAttribute('data-i18n-tooltip');
        if (translations[lang][key]) {
            el.setAttribute('data-tooltip', translations[lang][key]);
        }
    });

    document.documentElement.lang = lang;
}

window.t = function(key) {
    return translations[currentLang][key] || key;
};
