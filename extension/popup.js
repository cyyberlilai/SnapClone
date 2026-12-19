const I18N = {
  zh: {
    video: 'Video',
    audio: 'Audio',
    orderNewest: '最新',
    orderSize: '大小',
    rescanTooltip: '重新扫描页面',
    snapExtract: 'SnapClone 解析',
    snapExtracting: '解析中...',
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
    cookiesNone: '当前站点未找到可用 Cookies',
    cookiesSyncFail: 'Cookies 同步失败',
    clearedToast: '已清空列表',
    historySectionTitle: '最近解析记录',
    historyBadge: '已解析',
    historyRemoveTooltip: '移除记录',
    historyRemovedToast: '已移除记录',
    settingsSaved: '设置已保存',
    settingsTitle: '插件设置',
    labelServerUrl: 'SnapClone 服务地址',
    labelAccessPassword: '访问密码（可选）',
    accessPasswordPlaceholder: '未设置密码请留空',
    labelMinSize: '过滤小文件',
    labelTheme: '外观主题',
    labelLang: '界面语言',
    saveSettings: '保存设置',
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
    orderNewest: 'Order',
    orderSize: 'Size ↓',
    rescanTooltip: 'Rescan page',
    snapExtract: 'SnapClone Extract',
    snapExtracting: 'Extracting...',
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
    cookiesNone: 'No cookies found for this site',
    cookiesSyncFail: 'Cookie sync failed',
    clearedToast: 'List cleared',
    historySectionTitle: 'Recently Extracted',
    historyBadge: 'Parsed',
    historyRemoveTooltip: 'Remove',
    historyRemovedToast: 'Removed from history',
    settingsSaved: 'Settings saved',
    settingsTitle: 'Extension Settings',
    labelServerUrl: 'SnapClone Server URL',
    labelAccessPassword: 'Access Password (Optional)',
    accessPasswordPlaceholder: 'Leave blank if none',
    labelMinSize: 'Minimum File Size',
    labelTheme: 'Theme',
    labelLang: 'Language',
    saveSettings: 'Save Settings',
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
let thumbObjectUrl = null;
let historyObjectUrls = [];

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

function applyTranslations() {
  document.getElementById('rescanBtn').setAttribute('data-tooltip', t('rescanTooltip'));
  document.getElementById('snapExtractText').textContent = t('snapExtract');
  document.getElementById('snapDownloadVideoBtn').textContent = t('snapDownloadVideo');
  document.getElementById('snapDownloadThumbBtn').textContent = t('snapDownloadThumb');
  document.getElementById('emptyTitle').textContent = t('emptyTitle');
  document.getElementById('emptyHint').textContent = t('emptyHint');
  document.getElementById('settingsTitle').textContent = t('settingsTitle');
  document.getElementById('labelServerUrl').textContent = t('labelServerUrl');
  document.getElementById('labelAccessPassword').textContent = t('labelAccessPassword');
  document.getElementById('accessPasswordInput').placeholder = t('accessPasswordPlaceholder');
  document.getElementById('labelMinSize').textContent = t('labelMinSize');
  document.getElementById('labelTheme').textContent = t('labelTheme');
  document.getElementById('labelLang').textContent = t('labelLang');
  document.getElementById('saveSettingsBtn').textContent = t('saveSettings');
  document.getElementById('openWebBtn').setAttribute('data-tooltip', t('openWebTooltip'));
  document.getElementById('syncCookiesBtn').setAttribute('data-tooltip', t('syncCookiesTooltip'));
  document.getElementById('settingsBtn').setAttribute('data-tooltip', t('settingsTooltip'));
  document.getElementById('clearBtn').setAttribute('data-tooltip', t('clearTooltip'));
  document.getElementById('orderLabel').textContent = sortMode === 'size' ? t('orderSize') : t('orderNewest');
  const historyTitleEl = document.getElementById('historyTitle');
  if (historyTitleEl) historyTitleEl.textContent = t('historySectionTitle');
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
      target: { tabId },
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

    const domItems = results?.[0]?.result || [];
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

function getFilteredItems() {
  const showVideo = document.getElementById('filterVideo').checked;
  const showAudio = document.getElementById('filterAudio').checked;

  const filtered = allItems.filter((item) => {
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
  const validItems = allItems.filter(
    (it) => !(it.sizeBytes > 0 && it.sizeBytes < settings.minSizeBytes)
  );
  const videoCount = validItems.filter((i) => i.kind === 'video').length;
  const audioCount = validItems.filter((i) => i.kind === 'audio').length;
  document.getElementById('labelVideo').textContent = `${t('video')} (${videoCount})`;
  document.getElementById('labelAudio').textContent = `${t('audio')} (${audioCount})`;
}

async function downloadItem(item) {
  const isStream = item.format === 'M3U8' || item.format === 'MPD';
  if (isStream) {
    const targetUrl = `${settings.serverUrl}/api/download?url=${encodeURIComponent(item.url)}`;
    await chrome.tabs.create({ url: targetUrl, active: false });
    showToast(t('hlsSentToast'));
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
    const fallbackUrl = `${settings.serverUrl}/api/download?url=${encodeURIComponent(item.url)}`;
    await chrome.tabs.create({ url: fallbackUrl, active: false });
    showToast(t('hlsSentToast'));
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

function extractHostLabel(rawUrl) {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, '');
  } catch {
    return 'SnapClone';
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
  document.getElementById('snapResultTitle').textContent = data.title || activeTab?.title || 'SnapClone';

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

function renderHistory() {
  for (const url of historyObjectUrls) {
    URL.revokeObjectURL(url);
  }
  historyObjectUrls = [];

  const section = document.getElementById('historySection');
  const listEl = document.getElementById('historyList');
  if (!section || !listEl) return;

  const currentNorm = normalizePageUrl(activeTab?.url);
  const visibleHistory = extractedHistory.filter((item) => {
    if (!extractedData) return true;
    return normalizePageUrl(item.pageUrl) !== currentNorm && item.original_url !== extractedData.original_url;
  });

  listEl.innerHTML = '';
  if (visibleHistory.length === 0) {
    section.classList.add('hidden');
    return;
  }

  const titleEl = document.getElementById('historyTitle');
  if (titleEl) {
    titleEl.textContent = `${t('historySectionTitle')} (${visibleHistory.length})`;
  }
  section.classList.remove('hidden');

  for (const item of visibleHistory) {
    const card = document.createElement('article');
    card.className = 'media-item';

    const row = document.createElement('div');
    row.className = 'media-row';

    const thumbBox = document.createElement('div');
    thumbBox.className = 'media-thumb-btn';
    thumbBox.style.cursor = 'default';
    const fallbackIcon = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="4" width="20" height="16" rx="2"></rect><polygon points="10 9 15 12 10 15 10 9"></polygon></svg>';
    thumbBox.innerHTML = fallbackIcon;
    if (item.thumbnail) {
      const img = document.createElement('img');
      img.className = 'hidden';
      img.alt = item.title;
      thumbBox.innerHTML = '';
      thumbBox.appendChild(img);
      const placeholder = document.createElement('span');
      placeholder.innerHTML = fallbackIcon;
      thumbBox.appendChild(placeholder);
      loadProxiedThumb(item.thumbnail, img, historyObjectUrls).then(() => {
        if (!img.classList.contains('hidden')) placeholder.remove();
      });
    }

    const info = document.createElement('div');
    info.className = 'media-info';

    const titleEl = document.createElement('div');
    titleEl.className = 'media-title';
    titleEl.textContent = item.title || item.original_url;
    titleEl.title = item.original_url;
    info.appendChild(titleEl);

    const metaRow = document.createElement('div');
    metaRow.className = 'media-meta-row';

    const metaText = document.createElement('span');
    metaText.className = 'media-meta';
    const badge = document.createElement('span');
    badge.className = 'history-badge';
    badge.textContent = t('historyBadge');
    metaText.appendChild(badge);
    metaText.appendChild(document.createTextNode(item.host || extractHostLabel(item.original_url)));

    const actions = document.createElement('div');
    actions.className = 'media-actions';

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'action-btn';
    copyBtn.setAttribute('data-tooltip', t('copyTooltip'));
    copyBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>';
    copyBtn.addEventListener('click', async () => {
      await navigator.clipboard.writeText(item.original_url);
      showToast(t('copiedToast'));
    });

    const dlBtn = document.createElement('button');
    dlBtn.type = 'button';
    dlBtn.className = 'action-btn download';
    dlBtn.setAttribute('data-tooltip', t('downloadTooltip'));
    dlBtn.innerHTML = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>';
    dlBtn.addEventListener('click', async () => {
      const dlUrl = `${settings.serverUrl}/api/download?url=${encodeURIComponent(item.original_url)}`;
      await chrome.tabs.create({ url: dlUrl, active: false });
      showToast(t('downloadStarted'));
    });

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'action-btn';
    removeBtn.setAttribute('data-tooltip', t('historyRemoveTooltip'));
    removeBtn.innerHTML = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>';
    removeBtn.addEventListener('click', async () => {
      extractedHistory = extractedHistory.filter((h) => h.original_url !== item.original_url || h.pageUrl !== item.pageUrl);
      await chrome.storage.local.set({ extractedHistory });
      renderList();
      showToast(t('historyRemovedToast'));
    });

    actions.append(copyBtn, dlBtn, removeBtn);
    metaRow.append(metaText, actions);
    info.appendChild(metaRow);

    row.append(thumbBox, info);
    card.appendChild(row);
    listEl.appendChild(card);
  }
}

function renderList() {
  updateCounts();
  const listEl = document.getElementById('mediaList');
  const emptyEl = document.getElementById('emptyState');
  const items = getFilteredItems();

  listEl.innerHTML = '';
  renderHistory();

  const hasHistory = !document.getElementById('historySection')?.classList.contains('hidden');
  if (items.length === 0) {
    if (hasHistory || extractedData) {
      emptyEl.classList.add('hidden');
    } else {
      emptyEl.classList.remove('hidden');
    }
    return;
  }
  emptyEl.classList.add('hidden');

  for (const item of items) {
    const card = document.createElement('article');
    card.className = 'media-item';

    const row = document.createElement('div');
    row.className = 'media-row';

    // Thumbnail / Preview toggle button
    const thumbBtn = document.createElement('button');
    thumbBtn.type = 'button';
    thumbBtn.className = 'media-thumb-btn';
    if (item.poster) {
      const img = document.createElement('img');
      img.src = item.poster;
      img.alt = item.filename;
      thumbBtn.appendChild(img);
    } else if (item.kind === 'video' && item.format !== 'M3U8' && item.format !== 'MPD') {
      const vid = document.createElement('video');
      vid.src = item.url;
      vid.muted = true;
      vid.preload = 'metadata';
      thumbBtn.appendChild(vid);
    } else {
      thumbBtn.innerHTML = item.kind === 'audio'
        ? '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 18V5l12-2v13"></path><circle cx="6" cy="18" r="3"></circle><circle cx="18" cy="16" r="3"></circle></svg>'
        : '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="4" width="20" height="16" rx="2"></rect><polygon points="10 9 15 12 10 15 10 9"></polygon></svg>';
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
        if (nextName && nextName !== item.filename && activeTab) {
          const resp = await chrome.runtime.sendMessage({
            type: 'RENAME_MEDIA',
            tabId: activeTab.id,
            id: item.id,
            filename: nextName
          });
          if (resp?.ok) allItems = resp.items;
          showToast(t('renamedToast'));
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
    const sizeStr = formatBytes(item.sizeBytes);
    metaText.textContent = sizeStr ? `${item.format} · ${sizeStr}` : `${item.format}`;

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
      await navigator.clipboard.writeText(item.url);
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

    listEl.appendChild(card);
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
      pageUrl: activeTab.url,
      title: data.title || activeTab.title || activeTab.url,
      original_url: data.original_url || activeTab.url,
      thumbnail: data.thumbnail || '',
      host: extractHostLabel(activeTab.url),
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

async function syncSiteCookies() {
  if (!activeTab?.url || !/^https?:/i.test(activeTab.url)) return;
  try {
    const parsed = new URL(activeTab.url);
    const parts = parsed.hostname.split('.');
    const rootDomain = parts.length >= 2 ? parts.slice(-2).join('.') : parsed.hostname;
    const cookies = await chrome.cookies.getAll({ domain: rootDomain });
    if (!cookies || cookies.length === 0) {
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

    const resp = await fetch(`${settings.serverUrl}/api/cookies/upload`, {
      method: 'POST',
      headers: buildAuthHeaders(),
      body: fd
    });
    if (resp.status === 401) {
      showToast(t('serverAuthErr'));
      return;
    }
    if (!resp.ok) throw new Error('HTTP ' + resp.status);
    showToast(t('cookiesSynced'));
  } catch {
    showToast(t('cookiesSyncFail'));
  }
}

async function checkServerHealth() {
  const el = document.getElementById('serverHealthBadge');
  el.className = 'server-health';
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
    document.getElementById('orderLabel').textContent = sortMode === 'size' ? t('orderSize') : t('orderNewest');
    renderList();
  });

  document.getElementById('rescanBtn').addEventListener('click', async () => {
    if (!activeTab) return;
    await scanDomMedia(activeTab.id, activeTab.title);
    renderList();
  });

  document.getElementById('snapExtractBtn').addEventListener('click', extractWithSnapClone);

  document.getElementById('snapDownloadVideoBtn').addEventListener('click', async () => {
    if (!extractedData?.original_url) return;
    const dlUrl = `${settings.serverUrl}/api/download?url=${encodeURIComponent(extractedData.original_url)}`;
    await chrome.tabs.create({ url: dlUrl, active: false });
    showToast(t('downloadStarted'));
  });

  document.getElementById('snapDownloadThumbBtn').addEventListener('click', async () => {
    if (!extractedData?.thumbnail) return;
    const thumbUrl = `${settings.serverUrl}/api/proxy-image?url=${encodeURIComponent(extractedData.thumbnail)}&download=true`;
    await chrome.tabs.create({ url: thumbUrl, active: false });
    showToast(t('downloadStarted'));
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

  document.getElementById('saveSettingsBtn').addEventListener('click', async () => {
    const next = {
      serverUrl: (document.getElementById('serverUrlInput').value.trim() || DEFAULT_SETTINGS.serverUrl).replace(/\/+$/, ''),
      accessPassword: document.getElementById('accessPasswordInput').value,
      minSizeBytes: Number(document.getElementById('minSizeSelect').value) || 0,
      theme: document.getElementById('themeSelect').value === 'dark' ? 'dark' : 'light',
      lang: document.getElementById('langSelect').value === 'en' ? 'en' : 'zh'
    };
    await chrome.storage.local.set(next);
    settings = next;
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
    allItems = [];
    expandedId = null;
    extractedData = null;
    extractedHistory = [];
    await chrome.storage.local.set({ extractedHistory: [] });
    document.getElementById('snapResult').classList.add('hidden');
    renderList();
    showToast(t('clearedToast'));
  });
}

document.addEventListener('DOMContentLoaded', init);
