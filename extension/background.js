/**
 * SnapClone Chrome Extension - Background Service Worker
 * Sniffs video/audio network responses per tab and manages per-tab state & badge counts.
 */

const STORAGE_PREFIX = 'tabMedia:';

const MEDIA_EXTENSIONS = new Set([
  'mp4', 'webm', 'mov', 'm4v', 'mkv', 'flv', 'avi',
  'm3u8', 'mpd',
  'mp3', 'm4a', 'aac', 'ogg', 'opus', 'wav', 'flac'
]);

const AUDIO_EXTENSIONS = new Set(['mp3', 'm4a', 'aac', 'ogg', 'opus', 'wav', 'flac']);

const SEGMENT_PATTERNS = [
  /\.ts(\?|$)/i,
  /\.m4s(\?|$)/i,
  /(?:seg|chunk|frag)[_-]?\d+/i,
  /range=\d+-\d+/i
];

function storageKey(tabId) {
  return `${STORAGE_PREFIX}${tabId}`;
}

async function getTabMedia(tabId) {
  if (tabId < 0) return [];
  const data = await chrome.storage.session.get(storageKey(tabId));
  return Array.isArray(data[storageKey(tabId)]) ? data[storageKey(tabId)] : [];
}

async function setTabMedia(tabId, items) {
  if (tabId < 0) return;
  await chrome.storage.session.set({ [storageKey(tabId)]: items });
  await updateBadge(tabId, items.length);
}

async function updateBadge(tabId, count) {
  try {
    const text = count > 0 ? (count > 99 ? '99+' : String(count)) : '';
    await chrome.action.setBadgeText({ tabId, text });
    await chrome.action.setBadgeBackgroundColor({ tabId, color: '#facc15' });
    await chrome.action.setBadgeTextColor({ tabId, color: '#18181b' });
  } catch {
    // Tab may already be closed
  }
}

function getHeader(headers, name) {
  if (!Array.isArray(headers)) return '';
  const target = name.toLowerCase();
  const match = headers.find((h) => h.name && h.name.toLowerCase() === target);
  return match && match.value ? match.value.trim() : '';
}

function parseContentRangeTotal(contentRange) {
  if (!contentRange) return 0;
  const match = /\/\s*(\d+)\s*$/i.exec(contentRange);
  if (!match) return 0;
  const total = parseInt(match[1], 10);
  return Number.isFinite(total) && total > 0 ? total : 0;
}

function extractSizeFromHeaders(headers) {
  const totalFromRange = parseContentRangeTotal(getHeader(headers, 'content-range'));
  if (totalFromRange > 0) return totalFromRange;
  const contentLengthRaw = getHeader(headers, 'content-length');
  const len = contentLengthRaw ? parseInt(contentLengthRaw, 10) : 0;
  return Number.isFinite(len) && len > 0 ? len : 0;
}

function extractExtension(url) {
  try {
    const parsed = new URL(url);
    const pathname = parsed.pathname.toLowerCase();
    const dotIdx = pathname.lastIndexOf('.');
    if (dotIdx === -1) return '';
    const ext = pathname.slice(dotIdx + 1).replace(/[^a-z0-9]/g, '');
    return MEDIA_EXTENSIONS.has(ext) ? ext : '';
  } catch {
    return '';
  }
}

function inferMediaInfo(url, contentType) {
  const mime = (contentType || '').split(';')[0].trim().toLowerCase();
  const ext = extractExtension(url);

  if (SEGMENT_PATTERNS.some((re) => re.test(url))) {
    return null;
  }

  let kind = '';
  let format = ext ? ext.toUpperCase() : '';

  if (mime.startsWith('video/')) {
    kind = 'video';
    if (!format) {
      if (mime.includes('mp4')) format = 'MP4';
      else if (mime.includes('webm')) format = 'WEBM';
      else if (mime.includes('quicktime')) format = 'MOV';
      else format = 'VIDEO';
    }
  } else if (mime.startsWith('audio/')) {
    kind = 'audio';
    if (!format) {
      if (mime.includes('mpeg')) format = 'MP3';
      else if (mime.includes('mp4') || mime.includes('aac')) format = 'M4A';
      else if (mime.includes('ogg')) format = 'OGG';
      else if (mime.includes('wav')) format = 'WAV';
      else format = 'AUDIO';
    }
  } else if (mime.includes('mpegurl') || ext === 'm3u8') {
    kind = 'video';
    format = 'M3U8';
  } else if (mime.includes('dash+xml') || ext === 'mpd') {
    kind = 'video';
    format = 'MPD';
  } else if (ext) {
    kind = AUDIO_EXTENSIONS.has(ext) ? 'audio' : 'video';
    format = ext.toUpperCase();
  }

  if (!kind) return null;
  return { kind, format, mime };
}

function deriveFilename(url, format, tabTitle) {
  const ext = (format && format !== 'VIDEO' && format !== 'AUDIO')
    ? format.toLowerCase()
    : 'mp4';
  try {
    const parsed = new URL(url);
    const seg = parsed.pathname.split('/').filter(Boolean).pop() || '';
    const cleaned = decodeURIComponent(seg).replace(/[\\/:*?"<>|]/g, '_').trim();
    if (cleaned && cleaned.includes('.') && cleaned.length <= 80) {
      return cleaned;
    }
  } catch {
    // Fallback below
  }
  const baseTitle = (tabTitle || 'media')
    .replace(/[\\/:*?"<>|]/g, '_')
    .trim()
    .slice(0, 60) || 'media';
  return `${baseTitle}.${ext}`;
}

let configuredServerOrigin = '';

function updateServerOrigin(serverUrl) {
  try {
    configuredServerOrigin = serverUrl ? new URL(serverUrl).origin.toLowerCase() : '';
  } catch {
    configuredServerOrigin = '';
  }
}

chrome.storage.local.get({ serverUrl: '' }, (data) => {
  updateServerOrigin(data.serverUrl);
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === 'local' && changes.serverUrl) {
    updateServerOrigin(changes.serverUrl.newValue);
  }
});

function isInternalSnapCloneUrl(url) {
  if (/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/api\//i.test(url)) {
    return true;
  }
  if (configuredServerOrigin) {
    try {
      const parsed = new URL(url);
      if (parsed.origin.toLowerCase() === configuredServerOrigin && parsed.pathname.startsWith('/api/')) {
        return true;
      }
    } catch {
      return false;
    }
  }
  return false;
}

chrome.webRequest.onHeadersReceived.addListener(
  async (details) => {
    if (details.tabId < 0 || !details.url || !details.url.startsWith('http')) return;
    if (isInternalSnapCloneUrl(details.url)) return;
    if (details.statusCode && details.statusCode >= 400) return;

    const contentType = getHeader(details.responseHeaders, 'content-type');
    const info = inferMediaInfo(details.url, contentType);
    if (!info) return;

    const sizeBytes = extractSizeFromHeaders(details.responseHeaders);

    let tabTitle = '';
    try {
      const tab = await chrome.tabs.get(details.tabId);
      tabTitle = tab?.title || '';
    } catch {
      tabTitle = '';
    }

    const items = await getTabMedia(details.tabId);
    const existingIdx = items.findIndex((item) => item.url === details.url);

    if (existingIdx !== -1) {
      if (sizeBytes > (items[existingIdx].sizeBytes || 0)) {
        items[existingIdx].sizeBytes = sizeBytes;
        await setTabMedia(details.tabId, items);
      }
      return;
    }

    const item = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      url: details.url,
      kind: info.kind,
      format: info.format,
      mime: info.mime,
      sizeBytes: Number.isFinite(sizeBytes) ? sizeBytes : 0,
      filename: deriveFilename(details.url, info.format, tabTitle),
      poster: '',
      source: 'network',
      timestamp: Date.now()
    };

    const next = [item, ...items].slice(0, 120);
    await setTabMedia(details.tabId, next);
  },
  { urls: ['<all_urls>'] },
  ['responseHeaders']
);

const tabRouteUrls = new Map();
const tabMainFrameResetAt = new Map();
const SPA_SWITCH_GRACE_MS = 1200;

function normalizeTabRouteUrl(rawUrl) {
  if (!rawUrl) return '';
  try {
    const parsed = new URL(rawUrl);
    parsed.hash = '';
    return parsed.toString();
  } catch {
    return rawUrl;
  }
}

chrome.webRequest.onBeforeRequest.addListener(
  async (details) => {
    if (details.tabId < 0 || !details.url || !details.url.startsWith('http')) return;
    tabRouteUrls.set(details.tabId, normalizeTabRouteUrl(details.url));
    tabMainFrameResetAt.set(details.tabId, Date.now());
    await setTabMedia(details.tabId, []);
  },
  { urls: ['<all_urls>'], types: ['main_frame'] }
);

chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  const now = Date.now();
  const nextUrl = changeInfo.url || tab?.url || '';
  const nextNorm = normalizeTabRouteUrl(nextUrl);
  const prevNorm = tabRouteUrls.get(tabId) || '';

  if (changeInfo.url && nextNorm && nextNorm !== prevNorm) {
    tabRouteUrls.set(tabId, nextNorm);
    const current = await getTabMedia(tabId);
    const cutoff = now - SPA_SWITCH_GRACE_MS;
    const kept = current.filter((it) => (it.timestamp || 0) >= cutoff);
    if (kept.length !== current.length) {
      await setTabMedia(tabId, kept);
    }
    return;
  }

  // Fallback for same-URL reloads where main_frame listener did not already reset recently
  if (changeInfo.status === 'loading' && !changeInfo.url) {
    const recentMainReset = now - (tabMainFrameResetAt.get(tabId) || 0) < SPA_SWITCH_GRACE_MS;
    if (!recentMainReset) {
      tabMainFrameResetAt.set(tabId, now);
      await setTabMedia(tabId, []);
    }
  }
});

chrome.tabs.onRemoved.addListener(async (tabId) => {
  tabRouteUrls.delete(tabId);
  tabMainFrameResetAt.delete(tabId);
  await chrome.storage.session.remove(storageKey(tabId));
});

const probedUrls = new Set();

async function fetchMediaSize(url) {
  if (!/^https?:/i.test(url)) return 0;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const headResp = await fetch(url, { method: 'HEAD', signal: controller.signal });
    if (headResp.ok) {
      const len = parseInt(headResp.headers.get('content-length') || '0', 10);
      if (Number.isFinite(len) && len > 0) return len;
    }
  } catch {
    // Fallback to 1-byte Range request below
  } finally {
    clearTimeout(timer);
  }

  const rangeController = new AbortController();
  const rangeTimer = setTimeout(() => rangeController.abort(), 5000);
  try {
    const rangeResp = await fetch(url, {
      method: 'GET',
      headers: { Range: 'bytes=0-0' },
      signal: rangeController.signal
    });
    const total = parseContentRangeTotal(rangeResp.headers.get('content-range') || '');
    if (total > 0) {
      rangeController.abort();
      return total;
    }
    if (rangeResp.status === 200) {
      const len = parseInt(rangeResp.headers.get('content-length') || '0', 10);
      rangeController.abort();
      if (Number.isFinite(len) && len > 0) return len;
    }
  } catch {
    // Ignore probe errors
  } finally {
    clearTimeout(rangeTimer);
  }
  return 0;
}

async function probeMissingSizes(tabId, items) {
  if (tabId < 0 || !Array.isArray(items)) return;
  const targets = items.filter(
    (it) =>
      it &&
      (!it.sizeBytes || it.sizeBytes <= 0) &&
      it.format !== 'M3U8' &&
      it.format !== 'MPD' &&
      !isInternalSnapCloneUrl(it.url) &&
      !probedUrls.has(it.url)
  );
  if (targets.length === 0) return;

  if (probedUrls.size > 500) probedUrls.clear();
  for (const t of targets) probedUrls.add(t.url);

  await Promise.allSettled(
    targets.slice(0, 10).map(async (target) => {
      const size = await fetchMediaSize(target.url);
      if (size <= 0) return;
      const latest = await getTabMedia(tabId);
      let changed = false;
      const updated = latest.map((it) => {
        if (it.url === target.url && (!it.sizeBytes || it.sizeBytes <= 0)) {
          changed = true;
          return { ...it, sizeBytes: size };
        }
        return it;
      });
      if (changed) {
        await setTabMedia(tabId, updated);
        try {
          await chrome.runtime.sendMessage({ type: 'MEDIA_UPDATED', tabId, items: updated });
        } catch {
          // Popup may be closed
        }
      }
    })
  );
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  (async () => {
    const { type, tabId } = message || {};
    if (type === 'GET_TAB_MEDIA') {
      const items = await getTabMedia(tabId);
      sendResponse({ ok: true, items });
      probeMissingSizes(tabId, items);
      return;
    }
    if (type === 'MERGE_DOM_MEDIA') {
      const current = await getTabMedia(tabId);
      const byUrl = new Map(current.map((i) => [i.url, i]));
      const added = [];
      let enriched = false;
      for (const raw of (message.items || [])) {
        if (!raw || !raw.url) continue;
        if (!/^https?:/i.test(raw.url)) continue;
        const existing = byUrl.get(raw.url);
        if (existing) {
          if (raw.poster && !existing.poster) {
            existing.poster = raw.poster;
            enriched = true;
          }
          continue;
        }
        const item = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          url: raw.url,
          kind: raw.kind || 'video',
          format: raw.format || 'MP4',
          mime: raw.mime || '',
          sizeBytes: raw.sizeBytes || 0,
          filename: raw.filename || deriveFilename(raw.url, raw.format, message.tabTitle),
          poster: raw.poster || '',
          source: 'dom',
          timestamp: Date.now()
        };
        byUrl.set(raw.url, item);
        added.push(item);
      }
      if (added.length > 0 || enriched) {
        const next = [...added, ...current].slice(0, 120);
        await setTabMedia(tabId, next);
        sendResponse({ ok: true, items: next });
        probeMissingSizes(tabId, next);
      } else {
        sendResponse({ ok: true, items: current });
        probeMissingSizes(tabId, current);
      }
      return;
    }
    if (type === 'RENAME_MEDIA') {
      const current = await getTabMedia(tabId);
      const next = current.map((it) =>
        it.id === message.id ? { ...it, filename: message.filename } : it
      );
      await setTabMedia(tabId, next);
      sendResponse({ ok: true, items: next });
      return;
    }
    if (type === 'REMOVE_MEDIA') {
      const current = await getTabMedia(tabId);
      const next = current.filter((it) => it.id !== message.id);
      await setTabMedia(tabId, next);
      sendResponse({ ok: true, items: next });
      return;
    }
    if (type === 'CLEAR_TAB_MEDIA') {
      await setTabMedia(tabId, []);
      sendResponse({ ok: true, items: [] });
      return;
    }
    sendResponse({ ok: false });
  })();
  return true;
});
