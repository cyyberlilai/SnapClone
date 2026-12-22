const I18N = {
  zh: {
    video: 'Video',
    audio: 'Audio',
    orderNewest: '最新',
    orderSize: '大小',
    rescanTooltip: '重新扫描页面',
    snapExtract: 'SnapClone 解析',
    snapExtracting: '解析中...',
    quickMp3: '提取 MP3',
    quickSubtitles: '提取字幕 / 逐字稿',
    mp3StartedToast: '已开始提取 MP3 音频',
    subSentToast: '已打开 SnapClone 提取字幕',
    noPageUrlErr: '当前标签页无可用网页链接',
    snapDownloadVideo: '下载原画视频',
    snapDownloadThumb: '下载封面',
    snapOffline: '未连接到本地 SnapClone 服务，可直接下载下方嗅探流或在设置中检查服务地址。',
    snapExtractFail: '解析失败',
    emptyTitle: '暂未嗅探到音视频流',
    emptyHint: '播放页面中的视频，或点击右上角「SnapClone 解析」提取原画。',
    editTooltip: '重命名',
    copyTooltip: '复制链接',
    downloadTooltip: '下载',
    copiedToast: '已复制链接',
    renamedToast: '文件名已更新',
    downloadStarted: '已开始下载',
    hlsSentToast: '已交给 SnapClone 合并下载',
    hlsPreviewNote: 'HLS 流媒体不支持原生直接预览，请点击下载图标交由 SnapClone 合并导出 MP4。',
    cookiesSynced: '已同步当前站点 Cookies',
    cookiesSyncedSites: '已同步 {domain}（共 {count} 个站点）',
    cookiesNone: '当前站点未找到可用 Cookies',
    cookiesReadonlyErr: '公网只读保护，禁止同步 (403)',
    cookiesSyncFail: 'Cookies 同步失败',
    clearedToast: '已清空当前页列表',
    historyTitle: '历史解析',
    historyClear: '清空历史',
    historyClearedToast: '已清空历史解析',
    settingsSaved: '设置已保存',
    settingsTitle: '插件设置',
    labelServerUrl: 'SnapClone 服务地址',
    labelAccessPassword: '访问密码（可选）',
    accessPasswordPlaceholder: '未设置密码请留空',
    labelMinSize: '过滤小文件',
    labelTheme: '外观主题',
    labelLang: '界面语言',
    saveSettings: '保存设置',
    minSizeNoFilter: '不过滤 (0 KB)',
    themeLightOpt: '浅色模式 (Light)',
    themeDarkOpt: '黑夜模式 (Dark)',
    serverChecking: '检测中...',
    serverOk: '服务在线',
    serverAuthErr: '访问密码错误或未填写（401）',
    serverErr: '无法连接服务（直链嗅探仍可用）',
    openWebTooltip: '打开 SnapClone 网页版',
    syncCookiesTooltip: '同步当前站点 Cookies',
    settingsTooltip: '设置',
    clearTooltip: '清空列表'
  },
  en: {
    video: 'Video',
    audio: 'Audio',
    orderNewest: 'Newest',
    orderSize: 'Size',
    rescanTooltip: 'Rescan page',
    snapExtract: 'SnapClone Extract',
    snapExtracting: 'Extracting...',
    quickMp3: 'Extract MP3',
    quickSubtitles: 'Extract Subtitles',
    mp3StartedToast: 'Extracting MP3 audio...',
    subSentToast: 'Opening subtitle extractor...',
    noPageUrlErr: 'No webpage URL available',
    snapDownloadVideo: 'Download Best Video',
    snapDownloadThumb: 'Download Cover',
    snapOffline: 'SnapClone server unreachable. Direct sniffed downloads still work, or check URL in Settings.',
    snapExtractFail: 'Extraction failed',
    emptyTitle: 'No media streams detected yet',
    emptyHint: 'Play the video on this page, or click "SnapClone Extract" above.',
    editTooltip: 'Rename',
    copyTooltip: 'Copy URL',
    downloadTooltip: 'Download',
    copiedToast: 'URL copied',
    renamedToast: 'Filename updated',
    downloadStarted: 'Download started',
    hlsSentToast: 'Sent to SnapClone for merge & download',
    hlsPreviewNote: 'HLS streams cannot preview natively here. Click Download to merge via SnapClone.',
    cookiesSynced: 'Site cookies synced to SnapClone',
    cookiesSyncedSites: 'Synced {domain} ({count} sites saved)',
    cookiesNone: 'No cookies found for this site',
    cookiesReadonlyErr: 'Server cookies are read-only (403)',
    cookiesSyncFail: 'Cookie sync failed',
    clearedToast: 'Cleared current tab list',
    historyTitle: 'History',
    historyClear: 'Clear',
    historyClearedToast: 'History cleared',
    settingsSaved: 'Settings saved',
    settingsTitle: 'Extension Settings',
    labelServerUrl: 'SnapClone Server URL',
    labelAccessPassword: 'Access Password (Optional)',
    accessPasswordPlaceholder: 'Leave blank if none',
    labelMinSize: 'Minimum File Size',
    labelTheme: 'Theme',
    labelLang: 'Language',
    saveSettings: 'Save Settings',
    minSizeNoFilter: 'No filter (0 KB)',
    themeLightOpt: 'Light Mode',
    themeDarkOpt: 'Dark Mode',
    serverChecking: 'Checking...',
    serverOk: 'Server online',
    serverAuthErr: 'Invalid or missing access password (401)',
    serverErr: 'Server offline (direct downloads still work)',
    openWebTooltip: 'Open SnapClone Web',
    syncCookiesTooltip: 'Sync site cookies to SnapClone',
    settingsTooltip: 'Settings',
    clearTooltip: 'Clear list'
  }
};

const DEFAULT_SETTINGS = {
  serverUrl: 'http://127.0.0.1:8000',
  accessPassword: '',
  minSizeBytes: 0,
  theme: 'light',
  lang: 'zh'
};

let settings = { ...DEFAULT_SETTINGS };
let activeTab = null;
let allItems = [];
let sortMode = 'newest'; // 'newest' | 'size'
let expandedId = null;
let editingId = null;
let extractedData = null;
let extractedHistory = [];
let historyOpen = false;
let thumbObjectUrl = null;
let listThumbObjectUrls = [];
let cachedDownloadAuth = null;

function encodeBasicAuth(password) {
  const bytes = new TextEncoder().encode(`snapclone:${password}`);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return `Basic ${btoa(bin)}`;
}

function buildAuthHeaders(extra = {}) {
  const headers = { ...extra };
  if (settings.accessPassword) {
    headers.Authorization = encodeBasicAuth(settings.accessPassword);
  }
  return headers;
}

async function getDownloadAccessToken() {
  if (!settings.accessPassword) return '';
  if (
    cachedDownloadAuth &&
    cachedDownloadAuth.serverUrl === settings.serverUrl &&
    cachedDownloadAuth.accessPassword === settings.accessPassword
  ) {
    return cachedDownloadAuth.token;
  }

  const resp = await fetch(`${settings.serverUrl}/api/auth/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code: settings.accessPassword })
  });
  if (resp.status === 401) {
    throw new Error('AUTH_401');
  }
  if (!resp.ok) {
    throw new Error(`HTTP ${resp.status}`);
  }
  const data = await resp.json();
  const token = (data && data.download_token) || '';
  cachedDownloadAuth = {
    serverUrl: settings.serverUrl,
    accessPassword: settings.accessPassword,
    token
  };
  return token;
}

async function openSnapCloneTabDownload(endpointPath, paramsObj, toastKey) {
  const targetUrl = new URL(`${settings.serverUrl}${endpointPath}`);
  for (const [k, v] of Object.entries(paramsObj || {})) {
    if (v !== undefined && v !== null) {
      targetUrl.searchParams.set(k, String(v));
    }
  }
  if (settings.accessPassword) {
    try {
      const token = await getDownloadAccessToken();
      if (token) {
        targetUrl.searchParams.set('access_token', token);
      }
    } catch (err) {
      if (err && err.message === 'AUTH_401') {
        showToast(t('serverAuthErr'));
      } else {
        showToast(t('serverErr'));
      }
      return;
    }
  }
  await chrome.tabs.create({ url: targetUrl.toString(), active: false });
  showToast(t(toastKey));
}

function t(key) {
  const dict = I18N[settings.lang] || I18N.zh;
  return dict[key] || I18N.en[key] || key;
}

function formatBytes(bytes) {
  if (!bytes || bytes <= 0) return '';
  const units = ['B', 'KB', 'MB', 'GB'];
  let val = bytes;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  const numStr = val >= 100 || idx === 0
    ? String(Math.round(val))
    : String(Number(val.toFixed(val >= 10 ? 1 : 2)));
  return `${numStr} ${units[idx]}`;
}

function applyTheme(theme) {
  document.documentElement.classList.toggle('dark-mode', theme === 'dark');
}

function updateOrderButton() {
  const labelEl = document.getElementById('orderLabel');
  const iconEl = document.getElementById('orderIcon');
  if (labelEl) {
    labelEl.textContent = sortMode === 'size' ? t('orderSize') : t('orderNewest');
  }
  if (iconEl) {
    iconEl.innerHTML = sortMode === 'size'
      ? '<path d="M3 6h13"></path><path d="M3 12h9"></path><path d="M3 18h5"></path><path d="M18 8v12"></path><path d="m15 17 3 3 3-3"></path>'
      : '<circle cx="12" cy="12" r="9"></circle><polyline points="12 7 12 12 15.5 14"></polyline>';
  }
}

function applyTranslations() {
  document.getElementById('rescanBtn').setAttribute('data-tooltip', t('rescanTooltip'));
  document.getElementById('snapExtractText').textContent = t('snapExtract');
  const quickMp3El = document.getElementById('snapQuickMp3Text');
  if (quickMp3El) quickMp3El.textContent = t('quickMp3');
  const quickSubEl = document.getElementById('snapQuickSubText');
  if (quickSubEl) quickSubEl.textContent = t('quickSubtitles');
  document.getElementById('snapDownloadVideoBtn').textContent = t('snapDownloadVideo');
  document.getElementById('snapDownloadThumbBtn').textContent = t('snapDownloadThumb');
  document.getElementById('emptyTitle').textContent = t('emptyTitle');
  document.getElementById('emptyHint').textContent = t('emptyHint');
  const historyTitleEl = document.getElementById('historyTitle');
  if (historyTitleEl) historyTitleEl.textContent = t('historyTitle');
  const historyClearEl = document.getElementById('historyClearBtn');
  if (historyClearEl) historyClearEl.textContent = t('historyClear');
  document.getElementById('settingsTitle').textContent = t('settingsTitle');
  document.getElementById('labelServerUrl').textContent = t('labelServerUrl');
  document.getElementById('labelAccessPassword').textContent = t('labelAccessPassword');
  document.getElementById('accessPasswordInput').placeholder = t('accessPasswordPlaceholder');
  document.getElementById('labelMinSize').textContent = t('labelMinSize');
  document.getElementById('labelTheme').textContent = t('labelTheme');
  document.getElementById('labelLang').textContent = t('labelLang');
  document.getElementById('saveSettingsBtn').textContent = t('saveSettings');
  const minFilterOpt = document.querySelector('#minSizeSelect option[value="0"]');
  if (minFilterOpt) minFilterOpt.textContent = t('minSizeNoFilter');
  const lightOpt = document.querySelector('#themeSelect option[value="light"]');
  if (lightOpt) lightOpt.textContent = t('themeLightOpt');
  const darkOpt = document.querySelector('#themeSelect option[value="dark"]');
  if (darkOpt) darkOpt.textContent = t('themeDarkOpt');
  const healthBadge = document.getElementById('serverHealthBadge');
  if (healthBadge && !healthBadge.classList.contains('is-ok') && !healthBadge.classList.contains('is-err')) {
    healthBadge.textContent = t('serverChecking');
  }
  document.getElementById('openWebBtn').setAttribute('data-tooltip', t('openWebTooltip'));
  document.getElementById('syncCookiesBtn').setAttribute('data-tooltip', t('syncCookiesTooltip'));
  document.getElementById('settingsBtn').setAttribute('data-tooltip', t('settingsTooltip'));
  document.getElementById('clearBtn').setAttribute('data-tooltip', t('clearTooltip'));
  updateOrderButton();
}

let toastTimer = null;
function showToast(msg) {
  const el = document.getElementById('toastMsg');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), 2200);
}

async function loadSettings() {
  const stored = await chrome.storage.local.get(DEFAULT_SETTINGS);
  settings = {
    serverUrl: (stored.serverUrl || DEFAULT_SETTINGS.serverUrl).replace(/\/+$/, ''),
    accessPassword: stored.accessPassword || '',
    minSizeBytes: Number(stored.minSizeBytes) || 0,
    theme: stored.theme === 'dark' ? 'dark' : 'light',
    lang: stored.lang === 'en' ? 'en' : 'zh'
  };
  applyTheme(settings.theme);
  applyTranslations();
}

async function scanDomMedia(tabId, tabTitle) {
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId, allFrames: true },
      func: () => {
        const found = [];
        const pagePoster = document.querySelector('meta[property="og:image"]')?.content || '';
        const ogVideo = document.querySelector('meta[property="og:video"]')?.content
          || document.querySelector('meta[property="og:video:secure_url"]')?.content;

        if (ogVideo && /^https?:/i.test(ogVideo)) {
          found.push({ url: ogVideo, kind: 'video', format: 'MP4', poster: pagePoster });
        }

        document.querySelectorAll('video').forEach((v) => {
          const poster = v.poster || pagePoster;
          if (v.currentSrc && /^https?:/i.test(v.currentSrc)) {
            found.push({ url: v.currentSrc, kind: 'video', format: 'MP4', poster });
          }
          if (v.src && /^https?:/i.test(v.src)) {
            found.push({ url: v.src, kind: 'video', format: 'MP4', poster });
          }
          v.querySelectorAll('source').forEach((s) => {
            if (s.src && /^https?:/i.test(s.src)) {
              found.push({ url: s.src, kind: 'video', format: 'MP4', poster });
            }
          });
        });

        document.querySelectorAll('audio').forEach((a) => {
          if (a.currentSrc && /^https?:/i.test(a.currentSrc)) {
            found.push({ url: a.currentSrc, kind: 'audio', format: 'MP3' });
          }
          if (a.src && /^https?:/i.test(a.src)) {
            found.push({ url: a.src, kind: 'audio', format: 'MP3' });
          }
          a.querySelectorAll('source').forEach((s) => {
            if (s.src && /^https?:/i.test(s.src)) {
              found.push({ url: s.src, kind: 'audio', format: 'MP3' });
            }
          });
        });

        return found;
      }
    });

    const seenDomUrls = new Set();
    const domItems = [];
    for (const frameRes of results || []) {
      if (!Array.isArray(frameRes?.result)) continue;
      for (const entry of frameRes.result) {
        if (!entry?.url || seenDomUrls.has(entry.url)) continue;
        seenDomUrls.add(entry.url);
        domItems.push(entry);
      }
    }
    if (domItems.length > 0) {
      const resp = await chrome.runtime.sendMessage({
        type: 'MERGE_DOM_MEDIA',
        tabId,
        tabTitle,
        items: domItems
      });
      if (resp?.ok) allItems = resp.items;
    }
  } catch {
    // Restricted pages (chrome://, Chrome Web Store) cannot be scripted
  }
}

function getCurrentTabItems() {
  return [...allItems];
}

function getHistoryItems() {
  const currentNorm = normalizePageUrl(activeTab?.url);
  const seenUrls = new Set(allItems.map((i) => i.url));
  const historyItems = [];

  for (const h of extractedHistory) {
    const hNorm = normalizePageUrl(h.pageUrl);
    if (currentNorm && hNorm === currentNorm) continue;
    if (extractedData && (h.original_url === extractedData.original_url || h.url === extractedData.original_url)) {
      continue;
    }
    const targetUrl = h.original_url || h.url;
    if (seenUrls.has(targetUrl) || (h.url && seenUrls.has(h.url))) continue;
    historyItems.push({
      id: h.id || `hist-${h.timestamp || Math.random().toString(36).slice(2, 8)}`,
      url: h.url || targetUrl,
      original_url: targetUrl,
      pageUrl: h.pageUrl || '',
      thumbnail: h.thumbnail || '',
      kind: h.kind || 'video',
      format: h.format || 'MP4',
      sizeBytes: Number(h.sizeBytes) || 0,
      duration: Number(h.duration) || 0,
      filename: h.filename || h.title || targetUrl,
      poster: h.thumbnail || '',
      source: 'snapclone',
      timestamp: h.timestamp || 0
    });
  }
  return historyItems;
}

function filterAndSortItems(rawItems) {
  const showVideo = document.getElementById('filterVideo').checked;
  const showAudio = document.getElementById('filterAudio').checked;

  const filtered = rawItems.filter((item) => {
    if (item.sizeBytes > 0 && item.sizeBytes < settings.minSizeBytes) return false;
    if (item.kind === 'video' && !showVideo) return false;
    if (item.kind === 'audio' && !showAudio) return false;
    return true;
  });

  if (sortMode === 'size') {
    return [...filtered].sort((a, b) => (b.sizeBytes || 0) - (a.sizeBytes || 0));
  }
  return [...filtered].sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
}

function updateCounts() {
  const validItems = getCurrentTabItems().filter(
    (it) => !(it.sizeBytes > 0 && it.sizeBytes < settings.minSizeBytes)
  );
  const videoCount = validItems.filter((i) => i.kind === 'video').length;
  const audioCount = validItems.filter((i) => i.kind === 'audio').length;
  document.getElementById('labelVideo').textContent = `${t('video')} (${videoCount})`;
  document.getElementById('labelAudio').textContent = `${t('audio')} (${audioCount})`;
}

async function downloadItem(item) {
  const customFilename = (item.filename || '').trim();
  if (item.source === 'snapclone') {
    await openSnapCloneTabDownload(
      '/api/download',
      {
        url: item.original_url || item.url,
        ...(customFilename ? { filename: customFilename } : {})
      },
      'downloadStarted'
    );
    return;
  }

  const pageReferer = (item.pageUrl || activeTab?.url || '').trim();
  const refererParam = /^https?:/i.test(pageReferer) ? { referer: pageReferer } : {};

  const isStream = item.format === 'M3U8' || item.format === 'MPD';
  if (isStream) {
    await openSnapCloneTabDownload(
      '/api/download',
      {
        url: item.url,
        ...(customFilename ? { filename: customFilename } : {}),
        ...refererParam
      },
      'hlsSentToast'
    );
    return;
  }

  try {
    await chrome.downloads.download({
      url: item.url,
      filename: item.filename || undefined,
      saveAs: false
    });
    showToast(t('downloadStarted'));
  } catch {
    await openSnapCloneTabDownload(
      '/api/download',
      {
        url: item.url,
        ...(customFilename ? { filename: customFilename } : {}),
        ...refererParam
      },
      'hlsSentToast'
    );
  }
}

function normalizePageUrl(rawUrl) {
  if (!rawUrl) return '';
  try {
    const parsed = new URL(rawUrl);
    parsed.hash = '';
    return parsed.toString();
  } catch {
    return rawUrl;
  }
}

async function loadHistory() {
  const data = await chrome.storage.local.get({ extractedHistory: [] });
  extractedHistory = Array.isArray(data.extractedHistory) ? data.extractedHistory : [];
}

async function saveHistoryEntry(entry) {
  const normPage = normalizePageUrl(entry.pageUrl);
  const filtered = extractedHistory.filter(
    (it) => normalizePageUrl(it.pageUrl) !== normPage && it.original_url !== entry.original_url
  );
  extractedHistory = [{ ...entry, pageUrl: normPage }, ...filtered].slice(0, 20);
  await chrome.storage.local.set({ extractedHistory });
}

async function loadProxiedThumb(thumbUrl, imgEl, trackUrls) {
  if (!thumbUrl || !imgEl) return;
  const proxyUrl = `${settings.serverUrl}/api/proxy-image?url=${encodeURIComponent(thumbUrl)}`;
  try {
    const resp = await fetch(proxyUrl, { headers: buildAuthHeaders() });
    if (!resp.ok) return;
    const blob = await resp.blob();
    const objUrl = URL.createObjectURL(blob);
    if (Array.isArray(trackUrls)) {
      trackUrls.push(objUrl);
    } else {
      if (thumbObjectUrl) URL.revokeObjectURL(thumbObjectUrl);
      thumbObjectUrl = objUrl;
    }
    imgEl.src = objUrl;
    imgEl.classList.remove('hidden');
  } catch {
    // Server offline or unauthorized; keep placeholder
  }
}

async function renderExtractedCard(data) {
  const resultEl = document.getElementById('snapResult');
  const thumbEl = document.getElementById('snapThumb');
  const thumbBtn = document.getElementById('snapDownloadThumbBtn');

  extractedData = data;
  document.getElementById('snapResultTitle').textContent = data.title || data.filename || activeTab?.title || 'SnapClone';

  if (thumbObjectUrl) {
    URL.revokeObjectURL(thumbObjectUrl);
    thumbObjectUrl = null;
  }
  thumbEl.classList.add('hidden');
  thumbEl.removeAttribute('src');

  if (data.thumbnail) {
    thumbBtn.classList.remove('hidden');
    loadProxiedThumb(data.thumbnail, thumbEl, null);
  } else {
    thumbBtn.classList.add('hidden');
  }

  resultEl.classList.remove('hidden');
}

function formatDuration(sec) {
  const s = Math.floor(Number(sec) || 0);
  if (!Number.isFinite(s) || s <= 0) return '';
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

function buildMediaMetaText(item) {
  const durStr = formatDuration(item.duration);
  const sizeStr = formatBytes(item.sizeBytes);
  return [item.format, durStr, sizeStr].filter(Boolean).join(' · ');
}

function revealThumbMedia(thumbBtn, mediaEl) {
  if (!thumbBtn.contains(mediaEl)) return;
  mediaEl.classList.remove('hidden');
  thumbBtn.classList.remove('is-placeholder');
  const svg = Array.from(thumbBtn.children).find((el) => el.tagName.toLowerCase() === 'svg');
  if (svg) svg.remove();
}

function createMediaCard(item) {
    const card = document.createElement('article');
    card.className = 'media-item';

    const row = document.createElement('div');
    row.className = 'media-row';

    // Thumbnail / Preview toggle button
    const thumbBtn = document.createElement('button');
    thumbBtn.type = 'button';
    thumbBtn.className = 'media-thumb-btn';
    const fallbackSvg = item.kind === 'audio'
      ? '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 18V5l12-2v13"></path><circle cx="6" cy="18" r="3"></circle><circle cx="18" cy="16" r="3"></circle></svg>'
      : '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="4" width="20" height="16" rx="2"></rect><polygon points="10 9 15 12 10 15 10 9"></polygon></svg>';

    if (item.source === 'snapclone' && item.thumbnail) {
      thumbBtn.classList.add('is-placeholder');
      thumbBtn.innerHTML = fallbackSvg;
      const img = document.createElement('img');
      img.className = 'hidden';
      img.alt = item.filename;
      thumbBtn.appendChild(img);
      loadProxiedThumb(item.thumbnail, img, listThumbObjectUrls).then(() => {
        if (!img.classList.contains('hidden')) {
          revealThumbMedia(thumbBtn, img);
        }
      });
    } else if (item.poster) {
      thumbBtn.classList.add('is-placeholder');
      thumbBtn.innerHTML = fallbackSvg;
      const img = document.createElement('img');
      img.className = 'hidden';
      img.alt = item.filename;
      img.addEventListener('load', () => {
        if (img.naturalWidth > 0) revealThumbMedia(thumbBtn, img);
      }, { once: true });
      img.addEventListener('error', () => {
        if (thumbBtn.contains(img)) img.remove();
      }, { once: true });
      img.src = item.poster;
      thumbBtn.appendChild(img);
      if (img.complete && img.naturalWidth > 0) {
        revealThumbMedia(thumbBtn, img);
      }
    } else if (item.kind === 'video' && item.format !== 'M3U8' && item.format !== 'MPD') {
      thumbBtn.classList.add('is-placeholder');
      thumbBtn.innerHTML = fallbackSvg;
      const vid = document.createElement('video');
      vid.className = 'hidden';
      vid.muted = true;
      vid.playsInline = true;
      vid.preload = 'metadata';
      vid.addEventListener('loadeddata', () => {
        if (vid.videoWidth > 0 && vid.videoHeight > 0) {
          revealThumbMedia(thumbBtn, vid);
        } else if (thumbBtn.contains(vid)) {
          vid.remove();
        }
        if (Number.isFinite(vid.duration) && vid.duration > 0 && !item.duration) {
          item.duration = Math.floor(vid.duration);
          const metaEl = card.querySelector('.media-meta');
          if (metaEl) metaEl.textContent = buildMediaMetaText(item);
        }
      }, { once: true });
      vid.addEventListener('error', () => {
        if (thumbBtn.contains(vid)) vid.remove();
      }, { once: true });
      vid.src = item.url;
      thumbBtn.appendChild(vid);
    } else {
      thumbBtn.classList.add('is-placeholder');
      thumbBtn.innerHTML = fallbackSvg;
    }

    const playOverlay = document.createElement('span');
    playOverlay.className = 'thumb-play-badge';
    playOverlay.innerHTML = expandedId === item.id
      ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1"></rect><rect x="14" y="5" width="4" height="14" rx="1"></rect></svg>'
      : '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><polygon points="8 5 19 12 8 19 8 5"></polygon></svg>';
    thumbBtn.appendChild(playOverlay);
    thumbBtn.addEventListener('click', () => {
      expandedId = expandedId === item.id ? null : item.id;
      renderList();
    });

    // Middle metadata & filename
    const info = document.createElement('div');
    info.className = 'media-info';

    if (editingId === item.id) {
      const input = document.createElement('input');
      input.type = 'text';
      input.className = 'media-rename-input';
      input.value = item.filename;
      const commitRename = async () => {
        const nextName = input.value.trim();
        editingId = null;
        if (nextName && nextName !== item.filename) {
          if (item.source === 'snapclone') {
            extractedHistory = extractedHistory.map((h) =>
              (h.id === item.id || h.original_url === item.original_url) ? { ...h, filename: nextName, title: nextName } : h
            );
            if (extractedData && (extractedData.id === item.id || extractedData.original_url === item.original_url)) {
              extractedData = { ...extractedData, filename: nextName, title: nextName };
              const resTitle = document.getElementById('snapResultTitle');
              if (resTitle) resTitle.textContent = nextName;
            }
            await chrome.storage.local.set({ extractedHistory });
            showToast(t('renamedToast'));
          } else if (activeTab) {
            const resp = await chrome.runtime.sendMessage({
              type: 'RENAME_MEDIA',
              tabId: activeTab.id,
              id: item.id,
              filename: nextName
            });
            if (resp?.ok) allItems = resp.items;
            showToast(t('renamedToast'));
          }
        }
        renderList();
      };
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') commitRename();
        if (e.key === 'Escape') {
          editingId = null;
          renderList();
        }
      });
      input.addEventListener('blur', commitRename);
      info.appendChild(input);
      requestAnimationFrame(() => input.focus());
    } else {
      const titleEl = document.createElement('div');
      titleEl.className = 'media-title';
      titleEl.textContent = item.filename;
      titleEl.title = item.url;
      info.appendChild(titleEl);
    }

    const metaRow = document.createElement('div');
    metaRow.className = 'media-meta-row';

    const metaText = document.createElement('span');
    metaText.className = 'media-meta';
    metaText.textContent = buildMediaMetaText(item);
    metaText.title = item.url || '';

    const actions = document.createElement('div');
    actions.className = 'media-actions';

    // Rename
    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'action-btn';
    editBtn.setAttribute('data-tooltip', t('editTooltip'));
    editBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"></path><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path></svg>';
    editBtn.addEventListener('click', () => {
      editingId = item.id;
      renderList();
    });

    // Copy URL
    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'action-btn';
    copyBtn.setAttribute('data-tooltip', t('copyTooltip'));
    copyBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>';
    copyBtn.addEventListener('click', async () => {
      await navigator.clipboard.writeText(item.original_url || item.url);
      showToast(t('copiedToast'));
    });

    // Download
    const dlBtn = document.createElement('button');
    dlBtn.type = 'button';
    dlBtn.className = 'action-btn download';
    dlBtn.setAttribute('data-tooltip', t('downloadTooltip'));
    dlBtn.innerHTML = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>';
    dlBtn.addEventListener('click', () => downloadItem(item));

    actions.append(editBtn, copyBtn, dlBtn);
    metaRow.append(metaText, actions);
    info.appendChild(metaRow);

    row.append(thumbBtn, info);
    card.appendChild(row);

    // Inline player preview (like middle card in reference screenshot)
    if (expandedId === item.id) {
      const preview = document.createElement('div');
      preview.className = 'media-preview-box';
      if (item.format === 'M3U8' || item.format === 'MPD') {
        const note = document.createElement('div');
        note.className = 'preview-note';
        note.textContent = t('hlsPreviewNote');
        preview.appendChild(note);
      } else if (item.kind === 'audio') {
        const audio = document.createElement('audio');
        audio.src = item.url;
        audio.controls = true;
        audio.autoplay = true;
        preview.appendChild(audio);
      } else {
        const video = document.createElement('video');
        video.src = item.url;
        video.controls = true;
        video.autoplay = true;
        if (item.poster) video.poster = item.poster;
        preview.appendChild(video);
      }
      card.appendChild(preview);
    }

    return card;
}

function renderList() {
  for (const url of listThumbObjectUrls) {
    URL.revokeObjectURL(url);
  }
  listThumbObjectUrls = [];

  updateCounts();
  const listEl = document.getElementById('mediaList');
  const emptyEl = document.getElementById('emptyState');
  const items = filterAndSortItems(getCurrentTabItems());

  listEl.innerHTML = '';
  if (items.length === 0) {
    if (extractedData) {
      emptyEl.classList.add('hidden');
    } else {
      emptyEl.classList.remove('hidden');
    }
  } else {
    emptyEl.classList.add('hidden');
    for (const item of items) {
      listEl.appendChild(createMediaCard(item));
    }
  }

  const historySection = document.getElementById('historySection');
  const historyListEl = document.getElementById('historyList');
  const historyToggleBtn = document.getElementById('historyToggleBtn');
  const historyBadge = document.getElementById('historyCountBadge');
  const historyClearBtn = document.getElementById('historyClearBtn');
  if (!historySection || !historyListEl || !historyToggleBtn || !historyBadge || !historyClearBtn) return;

  const historyItems = [...getHistoryItems()].sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
  historyListEl.innerHTML = '';
  if (historyItems.length === 0) {
    historyOpen = false;
    historySection.classList.add('hidden');
    historyListEl.classList.add('hidden');
    historyClearBtn.classList.add('hidden');
    historyToggleBtn.setAttribute('aria-expanded', 'false');
    return;
  }

  historySection.classList.remove('hidden');
  historyBadge.textContent = String(historyItems.length);
  historyToggleBtn.setAttribute('aria-expanded', String(historyOpen));
  historyListEl.classList.toggle('hidden', !historyOpen);
  historyClearBtn.classList.toggle('hidden', !historyOpen);

  if (historyOpen) {
    for (const item of historyItems) {
      historyListEl.appendChild(createMediaCard(item));
    }
  }
}

async function extractWithSnapClone() {
  if (!activeTab?.url || !/^https?:/i.test(activeTab.url)) return;
  const btn = document.getElementById('snapExtractBtn');
  const textEl = document.getElementById('snapExtractText');
  const statusEl = document.getElementById('snapStatusMsg');
  const resultEl = document.getElementById('snapResult');

  btn.disabled = true;
  textEl.textContent = t('snapExtracting');
  statusEl.classList.add('hidden');
  statusEl.classList.remove('is-error');
  resultEl.classList.add('hidden');

  try {
    const resp = await fetch(`${settings.serverUrl}/api/extract`, {
      method: 'POST',
      headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ url: activeTab.url })
    });
    if (resp.status === 401) {
      throw new Error(t('serverAuthErr'));
    }
    const data = await resp.json();
    if (!resp.ok || !data.success) {
      throw new Error(data.error || data.detail || t('snapExtractFail'));
    }

    const entry = {
      id: `hist-${Date.now()}`,
      pageUrl: activeTab.url,
      title: data.title || activeTab.title || activeTab.url,
      filename: data.title || activeTab.title || activeTab.url,
      url: data.url || data.original_url || activeTab.url,
      original_url: data.original_url || activeTab.url,
      thumbnail: data.thumbnail || '',
      kind: 'video',
      format: data.format || 'MP4',
      sizeBytes: Number(data.filesize) || 0,
      duration: Number(data.duration) || 0,
      source: 'snapclone',
      timestamp: Date.now()
    };
    await saveHistoryEntry(entry);
    await renderExtractedCard(data);
    renderList();
  } catch (err) {
    statusEl.textContent = err.message.includes('Failed to fetch')
      ? t('snapOffline')
      : `${t('snapExtractFail')}: ${err.message}`;
    statusEl.classList.add('is-error');
    statusEl.classList.remove('hidden');
  } finally {
    btn.disabled = false;
    textEl.textContent = t('snapExtract');
  }
}

const SECOND_LEVEL_PUBLIC_SUFFIXES = new Set([
  'co.uk', 'org.uk', 'ac.uk', 'gov.uk', 'me.uk', 'net.uk',
  'co.jp', 'ne.jp', 'or.jp', 'ac.jp', 'go.jp', 'ed.jp', 'gr.jp',
  'com.cn', 'net.cn', 'org.cn', 'gov.cn', 'edu.cn', 'ac.cn',
  'com.hk', 'org.hk', 'net.hk', 'edu.hk',
  'com.tw', 'org.tw', 'net.tw', 'edu.tw',
  'com.au', 'net.au', 'org.au', 'edu.au',
  'co.kr', 'or.kr', 'ne.kr', 'pe.kr',
  'com.br', 'net.br', 'org.br',
  'com.sg', 'org.sg', 'com.my', 'co.nz', 'org.nz',
  'co.in', 'net.in', 'org.in', 'co.za', 'co.id', 'or.id',
  'com.mx', 'com.tr', 'com.vn', 'co.th', 'com.ar',
  'com.ph', 'com.eg', 'com.sa', 'com.ng', 'co.ke', 'com.pk', 'com.bd', 'com.ua', 'com.pl'
]);

function extractRootDomain(hostname) {
  const host = (hostname || '').trim().toLowerCase().replace(/\.+$/, '');
  if (!host || !host.includes('.') || host.includes(':') || /^\d+(?:\.\d+){3}$/.test(host)) {
    return host;
  }
  const parts = host.split('.');
  if (parts.length <= 2) return host;
  const lastTwo = parts.slice(-2).join('.');
  if (SECOND_LEVEL_PUBLIC_SUFFIXES.has(lastTwo) && parts.length >= 3) {
    return parts.slice(-3).join('.');
  }
  return lastTwo;
}

async function syncSiteCookies() {
  if (!activeTab?.url || !/^https?:/i.test(activeTab.url)) return;
  try {
    const parsed = new URL(activeTab.url);
    const rootDomain = extractRootDomain(parsed.hostname);
    const [domainCookies, urlCookies] = await Promise.all([
      chrome.cookies.getAll({ domain: rootDomain }),
      chrome.cookies.getAll({ url: activeTab.url }).catch(() => [])
    ]);
    const mergedMap = new Map();
    for (const c of [...(domainCookies || []), ...(urlCookies || [])]) {
      const key = `${c.domain}|${c.path || '/'}|${c.name}`;
      if (!mergedMap.has(key)) mergedMap.set(key, c);
    }
    const cookies = Array.from(mergedMap.values());
    if (cookies.length === 0) {
      showToast(t('cookiesNone'));
      return;
    }

    const lines = ['# Netscape HTTP Cookie File'];
    for (const c of cookies) {
      const domain = c.domain.startsWith('.') ? c.domain : `.${c.domain}`;
      const flag = domain.startsWith('.') ? 'TRUE' : 'FALSE';
      const secure = c.secure ? 'TRUE' : 'FALSE';
      const expiry = c.expirationDate ? Math.floor(c.expirationDate) : 0;
      const prefix = c.httpOnly ? '#HttpOnly_' : '';
      lines.push(`${prefix}${domain}\t${flag}\t${c.path || '/'}\t${secure}\t${expiry}\t${c.name}\t${c.value}`);
    }

    const blob = new Blob([lines.join('\n') + '\n'], { type: 'text/plain' });
    const fd = new FormData();
    fd.append('file', blob, 'cookies.txt');

    const uploadUrl = `${settings.serverUrl}/api/cookies/upload?merge=true&site=${encodeURIComponent(rootDomain)}`;
    const resp = await fetch(uploadUrl, {
      method: 'POST',
      headers: buildAuthHeaders(),
      body: fd
    });
    if (resp.status === 401) {
      showToast(t('serverAuthErr'));
      return;
    }
    if (resp.status === 403) {
      showToast(t('cookiesReadonlyErr'));
      return;
    }
    if (!resp.ok) {
      let detail = `HTTP ${resp.status}`;
      try {
        const errData = await resp.json();
        if (errData?.detail) detail = errData.detail;
      } catch {}
      showToast(`${t('cookiesSyncFail')}: ${detail}`);
      return;
    }
    const data = await resp.json().catch(() => ({}));
    const siteCount = Array.isArray(data?.domains) ? data.domains.length : 0;
    if (siteCount > 0) {
      showToast(
        t('cookiesSyncedSites')
          .replace('{domain}', rootDomain)
          .replace('{count}', String(siteCount))
      );
    } else {
      showToast(t('cookiesSynced'));
    }
  } catch (err) {
    showToast(err?.message ? `${t('cookiesSyncFail')}: ${err.message}` : t('cookiesSyncFail'));
  }
}

async function checkServerHealth() {
  const el = document.getElementById('serverHealthBadge');
  el.className = 'server-health';
  el.textContent = t('serverChecking');
  try {
    const resp = await fetch(`${settings.serverUrl}/api/cookies/status`, {
      headers: buildAuthHeaders()
    });
    if (resp.ok) {
      el.textContent = t('serverOk');
      el.classList.add('is-ok');
      return;
    }
    if (resp.status === 401) {
      el.textContent = t('serverAuthErr');
      el.classList.add('is-err');
      return;
    }
  } catch {
    // Fall through
  }
  el.textContent = t('serverErr');
  el.classList.add('is-err');
}

function toggleSettings(show) {
  document.getElementById('topbar')?.classList.toggle('hidden', show);
  document.getElementById('mainView').classList.toggle('hidden', show);
  document.getElementById('settingsView').classList.toggle('hidden', !show);
  if (show) {
    document.getElementById('serverUrlInput').value = settings.serverUrl;
    document.getElementById('accessPasswordInput').value = settings.accessPassword || '';
    document.getElementById('minSizeSelect').value = String(settings.minSizeBytes);
    document.getElementById('themeSelect').value = settings.theme;
    document.getElementById('langSelect').value = settings.lang;
    checkServerHealth();
  }
}

async function init() {
  await loadSettings();
  await loadHistory();

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  activeTab = tab || null;

  if (activeTab) {
    document.getElementById('snapPageTitle').textContent = activeTab.title || 'SnapClone';
    try {
      document.getElementById('snapPageHost').textContent = new URL(activeTab.url).hostname;
    } catch {
      document.getElementById('snapPageHost').textContent = activeTab.url || '';
    }

    const currentNorm = normalizePageUrl(activeTab.url);
    const matchedHistory = extractedHistory.find(
      (it) => normalizePageUrl(it.pageUrl) === currentNorm || it.original_url === activeTab.url
    );
    if (matchedHistory) {
      await renderExtractedCard(matchedHistory);
    }

    const resp = await chrome.runtime.sendMessage({ type: 'GET_TAB_MEDIA', tabId: activeTab.id });
    if (resp?.ok) allItems = resp.items;
    await scanDomMedia(activeTab.id, activeTab.title);
  }

  renderList();

  chrome.runtime.onMessage.addListener((message) => {
    if (
      message?.type === 'MEDIA_UPDATED' &&
      activeTab &&
      message.tabId === activeTab.id &&
      Array.isArray(message.items)
    ) {
      allItems = message.items;
      if (!editingId) renderList();
    }
  });

  document.getElementById('filterVideo').addEventListener('change', renderList);
  document.getElementById('filterAudio').addEventListener('change', renderList);

  document.getElementById('orderBtn').addEventListener('click', () => {
    sortMode = sortMode === 'newest' ? 'size' : 'newest';
    updateOrderButton();
    renderList();
  });

  document.getElementById('rescanBtn').addEventListener('click', async () => {
    if (!activeTab) return;
    await scanDomMedia(activeTab.id, activeTab.title);
    renderList();
  });

  document.getElementById('snapExtractBtn').addEventListener('click', extractWithSnapClone);

  document.getElementById('snapQuickMp3Btn').addEventListener('click', async () => {
    const currentNorm = normalizePageUrl(activeTab?.url);
    const matched = extractedData && (!currentNorm || normalizePageUrl(extractedData.pageUrl || activeTab?.url) === currentNorm);
    const targetUrl = (matched && extractedData.original_url) || activeTab?.url || '';
    if (!/^https?:/i.test(targetUrl)) {
      showToast(t('noPageUrlErr'));
      return;
    }
    const customName = matched ? (extractedData.filename || extractedData.title || '').trim() : '';
    await openSnapCloneTabDownload(
      '/api/download-audio',
      {
        url: targetUrl,
        ...(customName ? { filename: customName } : {})
      },
      'mp3StartedToast'
    );
  });

  document.getElementById('snapQuickSubBtn').addEventListener('click', async () => {
    const currentNorm = normalizePageUrl(activeTab?.url);
    const matched = extractedData && (!currentNorm || normalizePageUrl(extractedData.pageUrl || activeTab?.url) === currentNorm);
    const targetUrl = (matched && extractedData.original_url) || activeTab?.url || '';
    if (!/^https?:/i.test(targetUrl)) {
      showToast(t('noPageUrlErr'));
      return;
    }
    const webUrl = new URL(settings.serverUrl);
    webUrl.searchParams.set('url', targetUrl);
    webUrl.searchParams.set('tool', 'subtitles');
    await chrome.tabs.create({ url: webUrl.toString(), active: true });
    showToast(t('subSentToast'));
  });

  document.getElementById('snapDownloadVideoBtn').addEventListener('click', async () => {
    if (!extractedData?.original_url) return;
    const customName = (extractedData.filename || extractedData.title || '').trim();
    await openSnapCloneTabDownload(
      '/api/download',
      {
        url: extractedData.original_url,
        ...(customName ? { filename: customName } : {})
      },
      'downloadStarted'
    );
  });

  document.getElementById('snapDownloadThumbBtn').addEventListener('click', async () => {
    if (!extractedData?.thumbnail) return;
    await openSnapCloneTabDownload(
      '/api/proxy-image',
      { url: extractedData.thumbnail, download: 'true' },
      'downloadStarted'
    );
  });

  document.getElementById('openWebBtn').addEventListener('click', () => {
    chrome.tabs.create({ url: settings.serverUrl });
  });

  document.getElementById('syncCookiesBtn').addEventListener('click', syncSiteCookies);

  document.getElementById('settingsBtn').addEventListener('click', () => {
    const isHidden = document.getElementById('settingsView').classList.contains('hidden');
    toggleSettings(isHidden);
  });

  document.getElementById('closeSettingsBtn').addEventListener('click', () => toggleSettings(false));

  document.getElementById('settingsForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const next = {
      serverUrl: (document.getElementById('serverUrlInput').value.trim() || DEFAULT_SETTINGS.serverUrl).replace(/\/+$/, ''),
      accessPassword: document.getElementById('accessPasswordInput').value,
      minSizeBytes: Number(document.getElementById('minSizeSelect').value) || 0,
      theme: document.getElementById('themeSelect').value === 'dark' ? 'dark' : 'light',
      lang: document.getElementById('langSelect').value === 'en' ? 'en' : 'zh'
    };
    await chrome.storage.local.set(next);
    settings = next;
    cachedDownloadAuth = null;
    applyTheme(settings.theme);
    applyTranslations();
    renderList();
    toggleSettings(false);
    showToast(t('settingsSaved'));
  });

  document.getElementById('clearBtn').addEventListener('click', async () => {
    if (activeTab) {
      await chrome.runtime.sendMessage({ type: 'CLEAR_TAB_MEDIA', tabId: activeTab.id });
    }
    const currentNorm = normalizePageUrl(activeTab?.url);
    const prevExtractedUrl = extractedData?.original_url || '';
    allItems = [];
    expandedId = null;
    extractedData = null;
    extractedHistory = extractedHistory.filter((h) => {
      const hNorm = normalizePageUrl(h.pageUrl);
      if (currentNorm && hNorm === currentNorm) return false;
      if (prevExtractedUrl && (h.original_url === prevExtractedUrl || h.url === prevExtractedUrl)) return false;
      return true;
    });
    await chrome.storage.local.set({ extractedHistory });
    document.getElementById('snapResult').classList.add('hidden');
    renderList();
    showToast(t('clearedToast'));
  });

  document.getElementById('historyToggleBtn')?.addEventListener('click', () => {
    historyOpen = !historyOpen;
    renderList();
  });

  document.getElementById('historyClearBtn')?.addEventListener('click', async () => {
    const currentNorm = normalizePageUrl(activeTab?.url);
    extractedHistory = extractedHistory.filter((h) => {
      const hNorm = normalizePageUrl(h.pageUrl);
      if (currentNorm && hNorm === currentNorm) return true;
      if (extractedData && (h.original_url === extractedData.original_url || h.url === extractedData.original_url)) return true;
      return false;
    });
    historyOpen = false;
    await chrome.storage.local.set({ extractedHistory });
    renderList();
    showToast(t('historyClearedToast'));
  });
}

document.addEventListener('DOMContentLoaded', init);
