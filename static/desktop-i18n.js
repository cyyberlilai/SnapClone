/* SnapClone Desktop — Bilingual i18n (EN / ZH) */
(function (global) {
    'use strict';

    const TRANSLATIONS = {
        zh: {
            appTitle: 'SnapClone 桌面端',
            brandName: 'SnapClone',
            collapseSidebar: '收起侧边栏',
            expandSidebar: '展开侧边栏',

            // Sidebar Nav
            navDownload: '下载',
            navChannel: '频道',
            navTranscribe: '字幕',
            navConvert: '转换',
            navMerge: '合并',
            navExtension: '扩展',
            navCommunity: '社区 / 反馈',
            navSetting: '设置',

            // Cookies pill
            cookiesGuestShort: 'Cookies: 游客',
            cookiesActiveShort: 'Cookies: {count} 域名',

            // Download Panel
            dlHeaderTitle: '视频 / 图片 / 音频 / 直播下载器',
            dlHeaderSub: '粘贴单个或多个链接，自动识别平台并保留原画质与无损音画合流',
            autoDlLabel: '自动下载:',
            autoDlAll: '默认格式',
            autoDlVideo: '视频 MP4',
            autoDlAudio: '音频 MP3',
            autoDlCover: '封面图片',
            autoDlOff: '关闭',
            urlPlaceholder: '在此粘贴视频、音频、图片或直播链接（每行一个，支持 YouTube、B 站、TikTok、Instagram 等）...',
            pasteBtn: '粘贴',
            clearBtn: '清空',
            parseBtn: '解析链接',
            parseAndDlBtn: '解析并下载',
            parsingBtn: '正在解析...',
            summaryTemplate: '共 {total} 项（{videos} 视频 · {audio} 音频 · {images} 图片）',
            summaryExtraLive: ' · {live} 直播',
            batchFormatLabel: '批量格式:',
            batchFormatKeep: '保持每行所选',
            batchFormatBest: '最高画质视频',
            batchFormat1080: '1080P MP4',
            batchFormat720: '720P MP4',
            batchFormatAudio: '音频 MP3',
            batchFormatImage: '封面图片',
            downloadAllBtn: '全部下载',
            downloadSelectedBtn: '下载所选 ({count})',
            clearCompletedBtn: '清理已完成',
            selectAllLabel: '全选',

            // Queue Table
            colTitle: '标题',
            colType: '类型',
            colAction: '操作',
            emptyQueueTitle: '下载队列为空',
            emptyQueueDesc: '在上方粘贴链接并点击「解析链接」，支持多行批量解析与一键原画下载。',

            // Statuses & Actions
            statusPending: '待下载',
            statusQueued: '排队中...',
            statusDownloading: '下载中',
            statusMerging: '合流处理中...',
            statusCompleted: '已完成',
            statusCancelled: '已取消',
            statusError: '失败',
            actDownload: '下载',
            actRetry: '重试',
            actStop: '停止',
            actCancel: '移除',
            actOpenFolder: '打开文件夹',
            actMore: '更多操作',
            menuCopyUrl: '复制链接',
            menuReparse: '重新解析',
            menuSendTranscribe: '发送到字幕提取',
            menuSendConvert: '发送到 MP3 转换',
            menuRemove: '从列表移除',
            toastCopiedUrl: '链接已复制到剪贴板',
            toastAddedToQueue: '已添加 {count} 项到下载队列',
            toastAutoDlNoMatch: '已解析 {count} 项，但不符合当前自动下载筛选条件，未自动开始',

            // Channel Panel
            channelHeaderTitle: '频道 / 播放列表批量提取',
            channelHeaderSub: '输入频道主页、UP 主空间或播放列表链接，批量解析所有条目并导入下载队列',
            channelInputPlaceholder: '粘贴频道、主页或播放列表链接 (如 youtube.com/@channel, space.bilibili.com/...)',
            channelExtractBtn: '提取频道列表',
            channelExtractingBtn: '正在扫描频道...',
            channelEmptyTitle: '尚未提取频道内容',
            channelEmptyDesc: '输入频道或播放列表链接后，这里将列出所有可下载视频供勾选或批量下载。',
            channelSummary: '已提取 {total} 个条目 · 已选 {selected} 个',
            channelAddQueueBtn: '加入下载队列',
            channelDlSelectedBtn: '立即下载所选',
            channelStopActiveBtn: '停止下载',
            toastChannelDownloadStarted: '已在当前列表开始下载 {count} 项',
            toastChannelStopped: '已停止 {count} 项下载任务',

            // Transcribe Panel
            transcribeHeaderTitle: '字幕 / 逐字稿提取',
            transcribeHeaderSub: '提取 YouTube、B 站等视频的 CC / AI 字幕，支持多格式视图与一键导出',
            transcribePlaceholder: '粘贴视频链接（例如 YouTube、bilibili.com）...',
            extractSubBtn: '提取字幕 / 逐字稿',
            extractSubLoading: '正在提取字幕...',
            subModeTranscript: '文字稿',
            subModeTimestamped: '带时间戳',
            subModeCues: '逐句字幕',
            subCopyBtn: '复制全文',
            subCopiedBtn: '已复制',
            subDlPrefix: '下载 ',
            toastSubSaved: '已保存 {fmt} 字幕到目录',
            subStatsTemplate: '{count} 字 · 约 {mins} 分钟读完',
            subAutoTag: '自动',
            subManualTag: '人工',
            subEmpty: '该视频未提供可用字幕轨道',
            subBilibiliCookiesHint: 'B 站需要登录后才返回该视频的 AI / CC 字幕：当前未检测到有效登录 Cookie（SESSDATA）。请在「设置 → Cookies 管理」中上传登录后的 cookies.txt 再试，或使用 AI 语音识别兜底。',
            subAiTranscribeBtn: 'AI 语音识别生成字幕',
            subAiTranscribing: '正在拉取音频并 AI 识别...',
            subAiDoneHint: '已通过 {engine} 完成 AI 语音识别并生成时间轴字幕',
            subAiEngineLocal: '本地引擎：{label}',
            subAiEngineNeedKey: '自带 Key 云端识别',
            subAiModelLocalOpt: '本地 · {name} ({size} MB)',
            subAiModelLocalOptNoSize: '本地 · {name}',
            subAiModelCloudOpt: '云端 · Groq Whisper (API Key)',
            subAiLocalGroupLabel: '本地离线模型 (Whisper)',
            subAiCloudGroupLabel: '云端识别',
            subAiGroqKeyPlaceholder: '输入 Groq API Key（gsk_...）用于云端语音识别',
            subAiGroqApplyText: '支持 Groq 免费额度 · 仅暂存于本地浏览器 ·',
            subAiGroqApplyLink: '免费申请 Key ↗',
            subAiNeedKeyPrompt: '已选云端识别但未填入 Key：请填写 Groq API Key（gsk_...），或在下拉框切换已装好的本地模型',
            subLocalToggleShow: '下载 / 管理本地 Whisper 模型（Small / Large Q5） ▾',
            subLocalToggleHide: '收起本地安装引导 ▴',
            subLocalTitle: '本地离线 Whisper 模型管理与安装引导',
            subLocalSub: '云端 Groq Key 与多个本地模型均可随时切换；支持将多个 ggml-*.bin 放入模型目录。',
            subLocalBinOk: 'whisper-cli 引擎：已就绪',
            subLocalBinMissing: 'whisper-cli 引擎：未检测到',
            subLocalModelOk: '语音模型：已就绪 {count} 个（当前：{name}）',
            subLocalModelMissing: '语音模型（ggml-*.bin）：未检测到',
            subLocalMacStep1: '1. 在终端用 Homebrew 安装识别引擎：',
            subLocalWinStep1: '1. 下载官方 Windows 编译包（whisper-bin-x64.zip），解压出 whisper-cli.exe 及同目录 .dll 放入模型目录（或 PATH）：',
            subLocalWinReleaseLink: 'GitHub Releases (whisper.cpp) ↗',
            subModelDlTitle: '2. 软件内置一键下载（国内镜像优先，自动保存到模型目录，无需手动拖拽）：',
            subMirrorLabel: '下载源：',
            subMirrorAuto: '自动（国内镜像优先）',
            subMirrorCn: 'hf-mirror.com（国内镜像）',
            subMirrorOfficial: 'huggingface.co（官方源）',
            subModelTagLarge: '推荐 · 高精度',
            subModelTagSmall: '轻快均衡',
            subModelMetaLarge: 'ggml-large-v3-turbo-q5_0.bin · 约 574 MB',
            subModelMetaSmall: 'ggml-small.bin · 约 466 MB',
            subModelDlBtn: '软件内一键下载',
            subModelCancelBtn: '取消',
            subModelInstalled: '已安装 ✓',
            subModelStarting: '正在连接 {source}...',
            subModelDownloadingPct: '{pct}% · {done} / {total} MB · {speed} MB/s · {source}',
            subModelCancelledText: '已取消下载，可随时重新点击下载',
            subModelDlDoneToast: '已下载并自动载入 {model}，无需手动移动文件，现在可直接离线识别！',
            subLocalCopyCmd: '复制命令',
            subLocalCmdCopied: '已复制命令：',
            subLocalOpenDirBtn: '打开模型目录',
            subLocalRecheckBtn: '重新检测环境',
            subLocalRecheckReady: '检测成功！已就绪 {label}，现在可直接点击「AI 语音识别生成字幕」离线转写。',
            subLocalRecheckStillMissing: '暂未完整检测到本地引擎与模型，请确认文件已放入目录，或直接使用上方 Groq API Key 云端识别。',
            subEmptyStateTitle: '等待提取字幕',
            subEmptyStateDesc: '输入视频链接并点击提取，支持纯文本文字稿、带时间戳段落、逐句字幕及 SRT/VTT/TXT 导出。',
            subOpenSettingsCookies: '去设置 Cookies',

            // Convert Panel
            convertHeaderTitle: '视频转 MP3 工具',
            convertHeaderSub: '支持本地视频 FFmpeg 高音质转码，或直接从任意视频链接提取 MP3 音频',
            mp3LocalTitle: '本地视频转 MP3',
            mp3LocalDesc: '选择或拖拽本机 MP4 / MOV / MKV / WEBM 文件，使用本地 FFmpeg 无损音轨提取并转码为 MP3。',
            mp3DropHint: '拖拽本地视频到此处，或点击选择文件',
            chooseFile: '选择文件',
            noFileChosen: '未选择文件',
            mp3ConvertBtn: '转为 MP3 下载',
            mp3Converting: '正在转码为 MP3...',
            mp3ConvertDone: 'MP3 转码完成，已触发下载',
            mp3ConvertSaved: 'MP3 转码完成！已保存至：{path}',
            mp3UrlTitle: '链接直接提取 MP3',
            mp3UrlDesc: '粘贴任意视频或音乐页面链接，直接提取音轨并保存为 MP3。',
            mp3UrlPlaceholder: '粘贴 YouTube / B 站 / 任意视频链接...',
            mp3UrlBtn: '提取并下载 MP3',
            mp3UrlDownloading: '正在提取音频...',
            mp3UrlDone: '音频提取完成，已触发下载',
            mp3UrlSaved: '音频提取完成！已保存至：{path}',

            // Merge Panel
            mergeHeaderTitle: '无损音视频合并 (FFmpeg)',
            mergeHeaderSub: '使用 FFmpeg -c copy 无损封装分离的视频流与音频流，极速合并零画质损失',
            mergeVideoLabel: '视频文件（无声视频流或原视频）',
            mergeAudioLabel: '音频文件（独立音轨 MP3 / M4A / AAC / WAV）',
            mergeDropVideo: '拖拽或选择视频文件 (mp4 / webm / mkv / mov)',
            mergeDropAudio: '拖拽或选择音频文件 (m4a / mp3 / aac / opus / wav)',
            mergeOutputNameLabel: '输出文件名（可选）',
            mergeOutputNamePlaceholder: '留空则自动生成，例如 merged_output.mp4',
            mergeBtn: '开始无损合并',
            mergingBtn: '正在合并...',
            mergeSuccess: '无损合并完成！已保存至：{path}',
            mergeOpenFolder: '在文件夹中显示',
            mergeMissingFiles: '请同时选择视频文件和音频文件',

            // Extension Panel
            extBadge: '浏览器扩展 · Chrome / Edge',
            extHeaderTitle: 'SnapClone 浏览器扩展',
            extHeaderSub: '浏览网页时自动嗅探视频与音频流，支持一键原画解析、M3U8 合流与 Cookies 同步',
            extDownloadZip: '下载扩展安装包 (.zip)',
            extCompat: '兼容 Chrome · Edge · Arc · Brave 等 Chromium 内核浏览器',
            extGuideTitle: '安装步骤',
            extStep1: '点击上方按钮下载并解压 <strong>SnapClone-Extension.zip</strong>。',
            extStep2: '在浏览器地址栏打开 <code>chrome://extensions</code>（Edge 打开 <code>edge://extensions</code>），开启右上角「开发者模式」。',
            extStep3: '点击「加载已解压的扩展程序」，选中解压后的 <strong>SnapClone-Extension</strong> 文件夹即可使用。',
            extFeature1Title: '自动流嗅探',
            extFeature1Desc: '实时捕获页面 MP4、M3U8、音频流与高清封面。',
            extFeature2Title: '一键直连桌面端',
            extFeature2Desc: '配合本地服务快速解析加密页面或同步站点登录态。',
            extFeature3Title: '全平台适配',
            extFeature3Desc: '支持 YouTube、B 站、TikTok、Instagram、X 等主流站点。',

            // Footer
            saveToLabel: '保存至:',
            changeFolderBtn: '更改目录',
            openFolderTooltip: '打开保存目录',
            footerEngine: '本地引擎就绪 · FFmpeg + yt-dlp',

            // Settings Modal
            settingsTitle: '应用设置',
            settingsGeneralGroup: '常规与外观',
            settingsSaveDirLabel: '默认保存目录',
            settingsSaveDirHint: '所有桌面端下载与合并输出的文件都将保存到此文件夹。',
            settingsThemeLabel: '界面主题',
            themeLight: '浅色',
            themeDark: '深色',
            settingsLangLabel: '显示语言',
            langZh: '简体中文',
            langEn: 'English',
            settingsAutoDlLabel: '默认自动下载模式',
            settingsUpdateLabel: '软件更新',
            settingsUpdateHint: '检测到 GitHub 新版本时自动在后台静默下载',
            settingsCheckUpdateBtn: '检查更新',
            settingsCheckingUpdateBtn: '正在检查...',
            restartToUpdate: '重启以更新',
            restartingToUpdate: '正在重启更新...',
            updateAvailableBtn: '发现新版本',
            updateModalTitleReady: '重启以更新',
            updateModalTitleAvailable: '发现新版本',
            updateActiveTasksWarn: '当前仍有 {count} 个下载或处理任务正在进行中，立即重启将会中断这些任务，是否继续更新？',
            updateReadyDesc: '新版本已在后台下载准备就绪，重启软件即可完成更新。',
            updateAvailableDesc: 'GitHub Release 已发布新版本，点击下方按钮前往下载页面获取最新安装包。',
            updateNotesLabel: '更新说明',
            updateNoNotes: '作者未填写本次更新说明。',
            updateCancelBtn: '稍后再说',
            updateOpenReleaseBtn: '前往 GitHub 下载',
            updateOpenedInstallerToast: '已打开更新安装包，请按提示完成覆盖安装',
            updateOpenedReleaseToast: '已在浏览器打开 GitHub Release 页面',
            updateUpToDateToast: '当前已是最新版本',
            updateBgDownloadingToast: '发现新版本，正在后台静默下载中...',
            updateReadyToast: '新版本已准备就绪，请点击右上角「重启以更新」',
            updateCheckFailToast: '检查更新失败：',

            // Cookies in Settings
            cookiesTitle: '登录态设置 (Cookies)',
            cookiesDesc: '公开内容无需配置。如需下载登录可见视频（如 B 站大会员/字幕、Instagram、Reddit），请上传 Netscape 格式 cookies.txt（仅保存在本机）。',
            cookiesStatusNone: '当前状态：未配置（游客模式）',
            cookiesStatusActive: '当前状态：已生效（覆盖：{domains}）',
            cookiesChooseFile: '选择 cookies.txt',
            cookiesDropHint: '拖拽 cookies.txt 到此处，或点击选择',
            cookiesUploadBtn: '上传 Cookies',
            cookiesDeleteBtn: '移除 Cookies',
            cookiesUploadOk: 'Cookies 已保存并生效',
            cookiesDeleted: 'Cookies 已移除',
            cookiesInvalid: '请选择有效的 Netscape 格式 cookies.txt 文件',
            cookiesGuideSummary: '如何导出 cookies.txt？',
            cookiesStep1: '在 Chrome / Edge 安装扩展 <strong>Get cookies.txt LOCALLY</strong>。',
            cookiesStep2: '在浏览器登录目标网站（如 B 站、Instagram）。',
            cookiesStep3: '停留在该网站页面，点扩展图标 → Export（Netscape 格式）保存 cookies.txt 并上传。',

            // Community Modal
            communityTitle: '社区、快捷键与使用指南',
            communityShortcutsTitle: '桌面快捷键',
            shortcutParse: '解析输入框链接',
            shortcutClose: '关闭当前弹窗',
            communityTipsTitle: '常见问题与技巧',
            communityTip1: '支持多行链接批量解析：每行粘贴一个链接，即可统一识别视频、音频、图片和直播。',
            communityTip2: '遇到 B 站高画质 / AI 字幕或 Instagram 需登录内容时，请在「设置」中上传 cookies.txt。',
            communityTip3: '「合并」面板使用 FFmpeg -c copy 无损合流，无需重新编码，秒级完成。',
            closeBtn: '关闭',

            // Errors
            errInvalidUrl: '请输入至少一个有效的链接',
            errParseFail: '解析失败：',
            errDownloadFail: '下载失败：',
            errNetwork: '网络请求失败：',
            errUnknown: '未知错误',
            errSelectFile: '请先选择文件',
            errChooseFolder: '更改目录失败：',
            errOpenFolder: '打开文件夹失败：'
        },
        en: {
            appTitle: 'SnapClone Desktop',
            brandName: 'SnapClone',
            collapseSidebar: 'Collapse sidebar',
            expandSidebar: 'Expand sidebar',

            // Sidebar Nav
            navDownload: 'Download',
            navChannel: 'Channel',
            navTranscribe: 'Transcribe',
            navConvert: 'Convert',
            navMerge: 'Merge',
            navExtension: 'Extension',
            navCommunity: 'Community / Feedback',
            navSetting: 'Setting',

            // Cookies pill
            cookiesGuestShort: 'Cookies: Guest',
            cookiesActiveShort: 'Cookies: {count} domain(s)',

            // Download Panel
            dlHeaderTitle: 'Video/Image/Audio/Live Downloader',
            dlHeaderSub: 'Paste one or multiple URLs to detect streams, preserve source quality, and merge losslessly',
            autoDlLabel: 'Auto Download:',
            autoDlAll: 'Default Format',
            autoDlVideo: 'Video MP4',
            autoDlAudio: 'Audio MP3',
            autoDlCover: 'Cover Image',
            autoDlOff: 'Off',
            urlPlaceholder: 'Paste video, audio, image, or live stream URLs here (one per line — YouTube, Bilibili, TikTok, Instagram...)',
            pasteBtn: 'Paste',
            clearBtn: 'Clear',
            parseBtn: 'Parse',
            parseAndDlBtn: 'Parse & Download',
            parsingBtn: 'Parsing...',
            summaryTemplate: '{total} items ({videos} Videos · {audio} Audio · {images} Images)',
            summaryExtraLive: ' · {live} Live',
            batchFormatLabel: 'Format:',
            batchFormatKeep: 'Keep per row',
            batchFormatBest: 'Best Quality',
            batchFormat1080: '1080P MP4',
            batchFormat720: '720P MP4',
            batchFormatAudio: 'Audio MP3',
            batchFormatImage: 'Cover Image',
            downloadAllBtn: 'Download All',
            downloadSelectedBtn: 'Download Selected ({count})',
            clearCompletedBtn: 'Clear Completed',
            selectAllLabel: 'Select All',

            // Queue Table
            colTitle: 'Title',
            colType: 'TYPE',
            colAction: 'ACTION',
            emptyQueueTitle: 'Download queue is empty',
            emptyQueueDesc: 'Paste one or more URLs above and click Parse to inspect formats or download immediately.',

            // Statuses & Actions
            statusPending: 'Ready',
            statusQueued: 'Queued...',
            statusDownloading: 'Downloading',
            statusMerging: 'Merging...',
            statusCompleted: 'Completed',
            statusCancelled: 'Cancelled',
            statusError: 'Failed',
            actDownload: 'Download',
            actRetry: 'Retry',
            actStop: 'Stop',
            actCancel: 'Remove',
            actOpenFolder: 'Open Folder',
            actMore: 'More actions',
            menuCopyUrl: 'Copy URL',
            menuReparse: 'Re-parse',
            menuSendTranscribe: 'Send to Transcribe',
            menuSendConvert: 'Send to Convert',
            menuRemove: 'Remove from queue',
            toastCopiedUrl: 'URL copied to clipboard',
            toastAddedToQueue: 'Added {count} item(s) to Download queue',
            toastAutoDlNoMatch: 'Parsed {count} item(s); none matched the current Auto Download filter',

            // Channel Panel
            channelHeaderTitle: 'Channel & Playlist Extractor',
            channelHeaderSub: 'Extract all videos from a channel, creator profile, or playlist URL and batch-send to queue',
            channelInputPlaceholder: 'Paste channel, profile, or playlist URL (e.g. youtube.com/@channel, space.bilibili.com/...)',
            channelExtractBtn: 'Extract Channel',
            channelExtractingBtn: 'Scanning Channel...',
            channelEmptyTitle: 'No channel items extracted yet',
            channelEmptyDesc: 'Enter a channel or playlist URL above to inspect and batch-download entries.',
            channelSummary: '{total} items extracted · {selected} selected',
            channelAddQueueBtn: 'Add to Queue',
            channelDlSelectedBtn: 'Download Selected',
            channelStopActiveBtn: 'Stop Active',
            toastChannelDownloadStarted: 'Started downloading {count} item(s) here',
            toastChannelStopped: 'Stopped {count} active download(s)',

            // Transcribe Panel
            transcribeHeaderTitle: 'Subtitle & Transcript Extractor',
            transcribeHeaderSub: 'Extract manual or AI subtitles from YouTube, Bilibili, and more with multi-mode view & export',
            transcribePlaceholder: 'Paste video URL (e.g. YouTube, bilibili.com)...',
            extractSubBtn: 'Extract Subtitles',
            extractSubLoading: 'Extracting subtitles...',
            subModeTranscript: '文字稿 / Transcript',
            subModeTimestamped: '带时间戳 / Timestamped',
            subModeCues: '逐句字幕 / Cues',
            subCopyBtn: 'Copy All',
            subCopiedBtn: 'Copied',
            subDlPrefix: 'Download ',
            toastSubSaved: 'Saved {fmt} subtitle to folder',
            subStatsTemplate: '{count} chars · ~{mins} min read',
            subAutoTag: 'Auto',
            subManualTag: 'Manual',
            subEmpty: 'No subtitle tracks available for this video',
            subBilibiliCookiesHint: 'Bilibili requires a logged-in cookie (SESSDATA) for AI/CC subtitles. Upload your cookies.txt in Setting → Cookies Manager and try again, or use AI speech recognition below.',
            subAiTranscribeBtn: 'Transcribe Audio with AI',
            subAiTranscribing: 'Downloading audio & transcribing...',
            subAiDoneHint: 'Generated timed transcript via {engine}',
            subAiEngineLocal: 'Local Engine: {label}',
            subAiEngineNeedKey: 'BYO Key Cloud ASR',
            subAiModelLocalOpt: 'Local · {name} ({size} MB)',
            subAiModelLocalOptNoSize: 'Local · {name}',
            subAiModelCloudOpt: 'Cloud · Groq Whisper (API Key)',
            subAiLocalGroupLabel: 'Local Offline Models (Whisper)',
            subAiCloudGroupLabel: 'Cloud ASR',
            subAiGroqKeyPlaceholder: 'Paste your Groq API Key (gsk_...)',
            subAiGroqApplyText: 'Works with Groq Free Tier · Stored only in this browser ·',
            subAiGroqApplyLink: 'Get Free Key ↗',
            subAiNeedKeyPrompt: 'Cloud Groq selected without a key — enter a Groq API Key (gsk_...) or switch to a local Whisper model',
            subLocalToggleShow: 'Download / Manage Local Whisper Models (Small / Large Q5) ▾',
            subLocalToggleHide: 'Hide Local Setup Guide ▴',
            subLocalTitle: 'Local Offline Whisper Model Setup & Switcher',
            subLocalSub: 'Keep using your Groq Cloud Key alongside multiple local ggml-*.bin models in your models folder.',
            subLocalBinOk: 'whisper-cli engine: Ready',
            subLocalBinMissing: 'whisper-cli engine: Not found',
            subLocalModelOk: 'Models ready: {count} ({name})',
            subLocalModelMissing: 'Speech model (ggml-*.bin): Missing',
            subLocalMacStep1: '1. Install the whisper.cpp engine in Terminal (Homebrew):',
            subLocalWinStep1: '1. Download whisper-bin-x64.zip, extract whisper-cli.exe + companion .dll files into the model folder (or PATH):',
            subLocalWinReleaseLink: 'GitHub Releases (whisper.cpp) ↗',
            subModelDlTitle: '2. One-Click In-App Download (auto-saved directly to your models folder):',
            subMirrorLabel: 'Source:',
            subMirrorAuto: 'Auto (CN Mirror First)',
            subMirrorCn: 'hf-mirror.com (CN Mirror)',
            subMirrorOfficial: 'huggingface.co (Official)',
            subModelTagLarge: 'High Accuracy',
            subModelTagSmall: 'Fast & Balanced',
            subModelMetaLarge: 'ggml-large-v3-turbo-q5_0.bin · ~574 MB',
            subModelMetaSmall: 'ggml-small.bin · ~466 MB',
            subModelDlBtn: 'Download In App',
            subModelCancelBtn: 'Cancel',
            subModelInstalled: 'Installed ✓',
            subModelStarting: 'Connecting to {source}...',
            subModelDownloadingPct: '{pct}% · {done} / {total} MB · {speed} MB/s · {source}',
            subModelCancelledText: 'Download cancelled',
            subModelDlDoneToast: 'Downloaded & loaded {model} into your models folder!',
            subLocalCopyCmd: 'Copy',
            subLocalCmdCopied: 'Command copied: ',
            subLocalOpenDirBtn: 'Open Model Folder',
            subLocalRecheckBtn: 'Re-check Environment',
            subLocalRecheckReady: 'Ready! Detected {label}. You can now transcribe offline directly.',
            subLocalRecheckStillMissing: 'Local whisper-cli or model file is still missing. Place them in the folder or use a Groq API Key above.',
            subEmptyStateTitle: 'Ready to extract transcripts',
            subEmptyStateDesc: 'Paste a video URL above to read clean transcripts, timestamped paragraphs, or line-by-line cues and export SRT / VTT / TXT.',
            subOpenSettingsCookies: 'Open Cookies Settings',

            // Convert Panel
            convertHeaderTitle: 'Video to MP3 Converter',
            convertHeaderSub: 'Convert local video files with FFmpeg or extract MP3 audio directly from any video URL',
            mp3LocalTitle: 'Local Video to MP3',
            mp3LocalDesc: 'Drop or select an MP4 / MOV / MKV / WEBM file to transcode audio into high-quality MP3 via local FFmpeg.',
            mp3DropHint: 'Drop local video here, or click to browse',
            chooseFile: 'Choose File',
            noFileChosen: 'No file chosen',
            mp3ConvertBtn: 'Convert to MP3',
            mp3Converting: 'Converting to MP3...',
            mp3ConvertDone: 'MP3 conversion finished, download started',
            mp3ConvertSaved: 'MP3 converted! Saved to: {path}',
            mp3UrlTitle: 'Extract MP3 from URL',
            mp3UrlDesc: 'Paste any video or music page URL to extract its audio track as MP3.',
            mp3UrlPlaceholder: 'Paste YouTube / Bilibili / video URL...',
            mp3UrlBtn: 'Extract MP3',
            mp3UrlDownloading: 'Extracting audio...',
            mp3UrlDone: 'Audio extracted, download started',
            mp3UrlSaved: 'Audio extracted! Saved to: {path}',

            // Merge Panel
            mergeHeaderTitle: 'Lossless Video + Audio Merge',
            mergeHeaderSub: 'Combine separate video and audio streams with FFmpeg (-c copy) at zero quality loss',
            mergeVideoLabel: 'Video Stream File',
            mergeAudioLabel: 'Audio Stream File (MP3 / M4A / AAC / WAV)',
            mergeDropVideo: 'Drop or select video file (mp4 / webm / mkv / mov)',
            mergeDropAudio: 'Drop or select audio file (m4a / mp3 / aac / opus / wav)',
            mergeOutputNameLabel: 'Output Filename (optional)',
            mergeOutputNamePlaceholder: 'Leave blank to auto-name, e.g. merged_output.mp4',
            mergeBtn: 'Merge Losslessly',
            mergingBtn: 'Merging...',
            mergeSuccess: 'Lossless merge complete! Saved to: {path}',
            mergeOpenFolder: 'Reveal in Folder',
            mergeMissingFiles: 'Please select both a video file and an audio file',

            // Extension Panel
            extBadge: 'Browser Extension · Chrome / Edge',
            extHeaderTitle: 'SnapClone Browser Extension',
            extHeaderSub: 'Auto-detect video and audio streams on any page with one-click source capture, M3U8 merge, and cookie sync',
            extDownloadZip: 'Download Extension (.zip)',
            extCompat: 'Works on Chrome · Edge · Arc · Brave & Chromium browsers',
            extGuideTitle: 'Installation Guide',
            extStep1: 'Download and unzip <strong>SnapClone-Extension.zip</strong>.',
            extStep2: 'Open <code>chrome://extensions</code> (or <code>edge://extensions</code>) and enable <strong>Developer mode</strong>.',
            extStep3: 'Click <strong>Load unpacked</strong> and select the extracted <strong>SnapClone-Extension</strong> folder.',
            extFeature1Title: 'Stream Sniffer',
            extFeature1Desc: 'Detects MP4, M3U8, audio streams, and HD thumbnails in real time.',
            extFeature2Title: 'Desktop Bridge',
            extFeature2Desc: 'Works seamlessly with your local SnapClone engine and saved cookies.',
            extFeature3Title: '1000+ Sites',
            extFeature3Desc: 'Supports YouTube, Bilibili, TikTok, Instagram, X, and more.',

            // Footer
            saveToLabel: 'Save to:',
            changeFolderBtn: 'Change Folder',
            openFolderTooltip: 'Open Save Folder',
            footerEngine: 'Local Engine Ready · FFmpeg + yt-dlp',

            // Settings Modal
            settingsTitle: 'Settings',
            settingsGeneralGroup: 'General & Appearance',
            settingsSaveDirLabel: 'Default Save Folder',
            settingsSaveDirHint: 'All desktop downloads and merged files will be saved to this directory.',
            settingsThemeLabel: 'Theme',
            themeLight: 'Light',
            themeDark: 'Dark',
            settingsLangLabel: 'Language',
            langZh: '简体中文',
            langEn: 'English',
            settingsAutoDlLabel: 'Default Auto Download',
            settingsUpdateLabel: 'Software Updates',
            settingsUpdateHint: 'Silently downloads new GitHub releases in the background',
            settingsCheckUpdateBtn: 'Check for Updates',
            settingsCheckingUpdateBtn: 'Checking...',
            restartToUpdate: 'Restart to Update',
            restartingToUpdate: 'Restarting...',
            updateAvailableBtn: 'Update Available',
            updateModalTitleReady: 'Restart to Update',
            updateModalTitleAvailable: 'Update Available',
            updateActiveTasksWarn: '{count} download or processing task(s) are currently running. Restarting now will interrupt them. Continue?',
            updateReadyDesc: 'A new version has been downloaded in the background and is ready to install.',
            updateAvailableDesc: 'A new release is available on GitHub. Open the release page to download the latest installer.',
            updateNotesLabel: 'Release Notes',
            updateNoNotes: 'No release notes provided.',
            updateCancelBtn: 'Later',
            updateOpenReleaseBtn: 'Open GitHub Release',
            updateOpenedInstallerToast: 'Update installer opened. Follow the prompt to finish updating.',
            updateOpenedReleaseToast: 'Opened GitHub Release page in browser',
            updateUpToDateToast: 'You are up to date',
            updateBgDownloadingToast: 'New release found — downloading silently in the background...',
            updateReadyToast: 'Update ready — click "Restart to Update" in the top-right corner',
            updateCheckFailToast: 'Update check failed: ',

            // Cookies in Settings
            cookiesTitle: 'Cookies Manager',
            cookiesDesc: 'Most public videos work without cookies. Upload a Netscape-format cookies.txt only when login-gated access is needed (stored locally only).',
            cookiesStatusNone: 'Status: Not configured (Guest mode)',
            cookiesStatusActive: 'Status: Active ({domains})',
            cookiesChooseFile: 'Choose cookies.txt',
            cookiesDropHint: 'Drop cookies.txt here, or click to browse',
            cookiesUploadBtn: 'Upload Cookies',
            cookiesDeleteBtn: 'Remove Cookies',
            cookiesUploadOk: 'Cookies saved and active',
            cookiesDeleted: 'Cookies removed',
            cookiesInvalid: 'Please select a valid Netscape-format cookies.txt file',
            cookiesGuideSummary: 'How to export cookies.txt?',
            cookiesStep1: 'Install <strong>Get cookies.txt LOCALLY</strong> in Chrome or Edge.',
            cookiesStep2: 'Sign in to the target website (e.g., Bilibili, Instagram, Reddit).',
            cookiesStep3: 'Open the extension on that tab → Export (Netscape format) and upload the file here.',

            // Community Modal
            communityTitle: 'Community, Shortcuts & Tips',
            communityShortcutsTitle: 'Keyboard Shortcuts',
            shortcutParse: 'Parse URLs in input box',
            shortcutClose: 'Close active modal',
            communityTipsTitle: 'Quick Tips',
            communityTip1: 'Multi-line batch parsing: paste one URL per line to detect videos, audio, images, and live streams together.',
            communityTip2: 'If Bilibili subtitles or Instagram posts require login, upload cookies.txt in Setting.',
            communityTip3: 'The Merge tab uses FFmpeg (-c copy) for instant lossless remuxing without re-encoding.',
            closeBtn: 'Close',

            // Errors
            errInvalidUrl: 'Please enter at least one valid URL',
            errParseFail: 'Parse failed: ',
            errDownloadFail: 'Download failed: ',
            errNetwork: 'Network error: ',
            errUnknown: 'Unknown error',
            errSelectFile: 'Please select a file first',
            errChooseFolder: 'Failed to change folder: ',
            errOpenFolder: 'Failed to open folder: '
        }
    };

    let currentLang = 'en';

    function normalizeLang(lang) {
        if (!lang) return 'en';
        const low = String(lang).toLowerCase();
        return low.startsWith('zh') ? 'zh' : 'en';
    }

    function dt(key, vars) {
        const dict = TRANSLATIONS[currentLang] || TRANSLATIONS.en;
        let str = dict[key];
        if (str === undefined) {
            str = TRANSLATIONS.en[key];
        }
        if (str === undefined) return key;
        if (vars && typeof vars === 'object') {
            Object.keys(vars).forEach((k) => {
                str = str.replace(new RegExp(`\\{${k}\\}`, 'g'), String(vars[k]));
            });
        }
        return str;
    }

    function applyDesktopI18n(lang) {
        currentLang = normalizeLang(lang);
        try {
            localStorage.setItem('snapclone_desktop_lang', currentLang);
        } catch (_) {
            /* ignore storage errors */
        }
        document.documentElement.lang = currentLang === 'zh' ? 'zh-CN' : 'en';

        document.querySelectorAll('[data-i18n]').forEach((el) => {
            const key = el.getAttribute('data-i18n');
            if (!key) return;
            const val = dt(key);
            if (el.hasAttribute('data-i18n-html')) {
                el.innerHTML = val;
            } else {
                el.textContent = val;
            }
        });

        document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
            const key = el.getAttribute('data-i18n-placeholder');
            if (key) el.setAttribute('placeholder', dt(key));
        });

        document.querySelectorAll('[data-i18n-title]').forEach((el) => {
            const key = el.getAttribute('data-i18n-title');
            if (key) el.setAttribute('title', dt(key));
        });
    }

    function getDesktopLang() {
        return currentLang;
    }

    global.DESKTOP_I18N = TRANSLATIONS;
    global.dt = dt;
    global.applyDesktopI18n = applyDesktopI18n;
    global.getDesktopLang = getDesktopLang;
    global.normalizeDesktopLang = normalizeLang;
})(window);
