/* SnapClone Desktop Application Logic */
(function () {
    'use strict';

    // --- STATE ---
    const state = {
        activeView: 'download',
        sidebarCollapsed: false,
        settings: {
            save_dir: '~/Downloads',
            auto_download: 'all',
            theme: 'light',
            lang: 'en',
        },
        cookies: {
            configured: false,
            domains: [],
        },
        queue: [], // Download queue items
        channelItems: [],
        pollTimer: null,
        activeMenuRowId: null,
        subtitles: {
            title: 'subtitles',
            tracks: [],
            content: { cues: [], plain_text: '', srt_text: '', vtt_text: '' },
            mode: 'transcript',
            downloadFmt: 'srt',
            asrInfo: null,
            localGuideOpen: false,
            localGuideOs: 'macos',
            localGuideOsPinned: false,
            whisperDlJobs: {},
            whisperDlTimer: null,
        },
        files: {
            mp3: null,
            mergeVideo: null,
            mergeAudio: null,
            cookies: null,
        },
    };

    // --- DOM HELPERS ---
    const $ = (id) => document.getElementById(id);

    function t(key, vars) {
        return typeof window.dt === 'function' ? window.dt(key, vars) : key;
    }

    function escapeHtml(text) {
        return String(text || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function extractHost(rawUrl) {
        try {
            return new URL(rawUrl).hostname.replace(/^www\./, '');
        } catch (_) {
            return '';
        }
    }

    function formatDuration(sec) {
        const total = Math.floor(Number(sec));
        if (!Number.isFinite(total) || total <= 0) return '';
        const h = Math.floor(total / 3600);
        const m = Math.floor((total % 3600) / 60);
        const s = total % 60;
        const mm = String(m).padStart(2, '0');
        const ss = String(s).padStart(2, '0');
        return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
    }

    function formatBytes(bytes) {
        const n = Number(bytes);
        if (!Number.isFinite(n) || n <= 0) return '';
        const units = ['B', 'KB', 'MB', 'GB'];
        let val = n;
        let idx = 0;
        while (val >= 1024 && idx < units.length - 1) {
            val /= 1024;
            idx += 1;
        }
        return `${val.toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
    }

    function showToast(message) {
        const container = $('toastContainer');
        if (!container || !message) return;
        const el = document.createElement('div');
        el.className = 'toast';
        el.textContent = message;
        container.appendChild(el);
        setTimeout(() => {
            el.remove();
        }, 2800);
    }

    function showInlineAlert(el, message, kind) {
        if (!el) return;
        if (!message) {
            el.classList.add('hidden');
            el.textContent = '';
            return;
        }
        el.className = 'inline-alert';
        if (kind === 'error') el.classList.add('inline-alert-error');
        else if (kind === 'success') el.classList.add('inline-alert-success');
        else if (kind === 'warn') el.classList.add('inline-alert-warn');
        el.textContent = message;
        el.classList.remove('hidden');
    }

    async function apiJson(url, options) {
        const resp = await fetch(url, options);
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok || data.success === false) {
            const msg = data.detail || data.error || data.message || `HTTP ${resp.status}`;
            throw new Error(msg);
        }
        return data;
    }

    function setButtonBusy(btn, spinnerEl, textEl, isBusy, busyLabelKey, idleLabelKey) {
        if (btn) btn.disabled = isBusy;
        if (spinnerEl) spinnerEl.classList.toggle('hidden', !isBusy);
        if (textEl) {
            textEl.textContent = t(isBusy ? busyLabelKey : idleLabelKey);
        }
    }

    // --- THEME, LANGUAGE & SETTINGS ---
    function applyTheme(theme) {
        const isDark = theme === 'dark';
        state.settings.theme = isDark ? 'dark' : 'light';
        document.documentElement.classList.toggle('dark-mode', isDark);
        try {
            localStorage.setItem('snapclone_desktop_theme', state.settings.theme);
        } catch (_) {}

        const sun = $('themeIconSun');
        const moon = $('themeIconMoon');
        if (sun) sun.classList.toggle('hidden', !isDark);
        if (moon) moon.classList.toggle('hidden', isDark);

        const lightBtn = $('themeLightBtn');
        const darkBtn = $('themeDarkBtn');
        if (lightBtn) lightBtn.classList.toggle('is-active', !isDark);
        if (darkBtn) darkBtn.classList.toggle('is-active', isDark);
    }

    function applyLanguage(lang) {
        const normalized = typeof window.normalizeDesktopLang === 'function'
            ? window.normalizeDesktopLang(lang)
            : (String(lang).toLowerCase().startsWith('zh') ? 'zh' : 'en');
        state.settings.lang = normalized;
        if (typeof window.applyDesktopI18n === 'function') {
            window.applyDesktopI18n(normalized);
        }

        const quickLangText = $('quickLangText');
        if (quickLangText) quickLangText.textContent = normalized === 'zh' ? '中' : 'EN';

        const zhBtn = $('langZhBtn');
        const enBtn = $('langEnBtn');
        if (zhBtn) zhBtn.classList.toggle('is-active', normalized === 'zh');
        if (enBtn) enBtn.classList.toggle('is-active', normalized === 'en');

        updateParseButtonLabel();
        renderQueue();
        renderChannelTable();
        renderCookiesUI();
        refreshSubtitleLabels();
    }

    function applySaveDir(dirPath) {
        const clean = dirPath || '~/Downloads';
        state.settings.save_dir = clean;
        const footerPath = $('footerSaveDir');
        const settingsPath = $('settingsSaveDir');
        if (footerPath) {
            footerPath.textContent = clean;
            footerPath.title = clean;
        }
        if (settingsPath) {
            settingsPath.textContent = clean;
            settingsPath.title = clean;
        }
    }

    function applyAutoDownload(mode) {
        const valid = ['all', 'video', 'audio', 'off'].includes(mode) ? mode : 'all';
        state.settings.auto_download = valid;
        const headerSel = $('autoDownloadSelect');
        const modalSel = $('settingsAutoDlSelect');
        if (headerSel) headerSel.value = valid;
        if (modalSel) modalSel.value = valid;
        updateParseButtonLabel();
    }

    function updateParseButtonLabel() {
        const label = $('dlParseBtnText');
        if (!label) return;
        const btn = $('dlParseBtn');
        if (btn && btn.disabled) return;
        const key = state.settings.auto_download === 'off' ? 'parseBtn' : 'parseAndDlBtn';
        label.textContent = t(key);
    }

    async function loadDesktopSettings() {
        let initialTheme = 'light';
        let initialLang = 'en';
        try {
            initialTheme = localStorage.getItem('snapclone_desktop_theme') || 'light';
            initialLang = localStorage.getItem('snapclone_desktop_lang') || (navigator.language && navigator.language.toLowerCase().startsWith('zh') ? 'zh' : 'en');
        } catch (_) {}

        try {
            const data = await apiJson('/api/desktop/settings');
            const s = data.settings || data;
            if (s.save_dir) applySaveDir(s.save_dir);
            if (s.auto_download) applyAutoDownload(s.auto_download);
            if (typeof s.ffmpeg_ready === 'boolean') {
                const dot = document.querySelector('.engine-status-dot');
                if (dot) dot.style.background = s.ffmpeg_ready ? 'var(--color-success)' : 'var(--color-warn)';
            }
            applyTheme(s.theme || initialTheme);
            applyLanguage(s.lang || initialLang);
        } catch (_) {
            applyTheme(initialTheme);
            applyLanguage(initialLang);
        }
    }

    async function saveDesktopSettings(patch) {
        Object.assign(state.settings, patch);
        try {
            const data = await apiJson('/api/desktop/settings', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(state.settings),
            });
            const s = data.settings || data;
            if (s.save_dir) applySaveDir(s.save_dir);
        } catch (_) {
            /* keep local UI state responsive even if backend settings save is unavailable */
        }
    }

    async function chooseFolder() {
        try {
            const resp = await fetch('/api/desktop/choose-folder', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({}),
            });
            const data = await resp.json().catch(() => ({}));
            if (data.cancelled) return;
            if (!resp.ok || data.success === false) {
                throw new Error(data.detail || data.error || `HTTP ${resp.status}`);
            }
            if (data.save_dir) {
                applySaveDir(data.save_dir);
                showToast(data.save_dir);
            }
        } catch (err) {
            showToast(t('errChooseFolder') + err.message);
        }
    }

    async function openFolder(targetPath) {
        try {
            await apiJson('/api/desktop/open-folder', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(targetPath ? { path: targetPath } : {}),
            });
        } catch (err) {
            showToast(t('errOpenFolder') + err.message);
        }
    }

    // --- NAVIGATION & SIDEBAR ---
    function switchView(viewName) {
        state.activeView = viewName;
        document.querySelectorAll('.sidebar-nav .nav-item').forEach((btn) => {
            const active = btn.dataset.view === viewName;
            btn.classList.toggle('is-active', active);
            btn.setAttribute('aria-selected', String(active));
        });
        document.querySelectorAll('.view-panel').forEach((panel) => {
            panel.classList.toggle('is-active', panel.id === `view-${viewName}`);
        });
    }

    function openModal(modalId) {
        const el = $(modalId);
        if (el) el.classList.remove('hidden');
    }

    function closeModal(modalId) {
        const el = $(modalId);
        if (el) el.classList.add('hidden');
    }

    function toggleSidebar() {
        state.sidebarCollapsed = !state.sidebarCollapsed;
        const sidebar = $('sidebar');
        const toggleBtn = $('sidebarToggleBtn');
        if (sidebar) sidebar.classList.toggle('is-collapsed', state.sidebarCollapsed);
        if (toggleBtn) {
            toggleBtn.title = t(state.sidebarCollapsed ? 'expandSidebar' : 'collapseSidebar');
        }
    }

    // --- PARSE ITEMS & QUEUE MANAGEMENT ---
    function normalizeParsedItem(raw, idx) {
        const url = raw.url || raw.webpage_url || '';
        const sourceType = normalizeSourceType(raw.source_type || raw.type);
        const formats = Array.isArray(raw.formats) && raw.formats.length
            ? raw.formats.map((f) => ({
                id: String(f.id ?? f.format_id ?? f.value ?? 'best'),
                label: String(f.label ?? f.name ?? f.id ?? 'Best'),
            }))
            : defaultFormatsForType(sourceType);
        const selectedFormat = String(raw.default_format || (formats[0] && formats[0].id) || 'best');

        return {
            id: String(raw.id || `item_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 7)}`),
            taskId: raw.task_id ? String(raw.task_id) : null,
            url,
            originalUrl: raw.original_url || url,
            title: raw.title || url || 'Untitled Media',
            uploader: raw.uploader || '',
            duration: raw.duration || 0,
            sourceType,
            thumbnail: raw.thumbnail || '',
            formats,
            selectedFormat,
            subtitleTracks: Array.isArray(raw.subtitle_tracks) ? raw.subtitle_tracks : [],
            status: 'pending', // pending | queued | downloading | merging | completed | cancelled | error
            percent: 0,
            speed: '',
            eta: '',
            bytesText: '',
            outputPath: '',
            error: '',
            selected: true,
        };
    }

    function normalizeSourceType(val) {
        const low = String(val || 'video').toLowerCase();
        if (['video', 'audio', 'image', 'live', 'subtitle', 'file'].includes(low)) return low;
        if (low.includes('audio') || low.includes('mp3')) return 'audio';
        if (low.includes('img') || low.includes('image') || low.includes('photo')) return 'image';
        if (low.includes('live')) return 'live';
        if (low.includes('sub')) return 'subtitle';
        return 'video';
    }

    function defaultFormatsForType(sourceType) {
        if (sourceType === 'audio') return [{ id: 'audio', label: 'Audio MP3' }];
        if (sourceType === 'image') return [{ id: 'image', label: 'Image' }];
        if (sourceType === 'live') return [{ id: 'live', label: 'Live' }];
        if (sourceType === 'subtitle') return [{ id: 'subtitle', label: 'Subtitle' }];
        if (sourceType === 'file') return [{ id: 'file', label: 'File' }];
        return [
            { id: 'best', label: 'Best Quality' },
            { id: '1080p', label: '1080P MP4' },
            { id: '720p', label: '720P MP4' },
            { id: 'audio', label: 'Audio MP3' },
        ];
    }

    function parseUrlLines(rawText) {
        return String(rawText || '')
            .split(/\r?\n/)
            .map((line) => line.trim())
            .filter(Boolean);
    }

    function isAutoDownloadMatch(item) {
        const mode = state.settings.auto_download;
        if (mode === 'off') return false;
        if (mode === 'all') return true;
        if (mode === 'video') return item.sourceType === 'video' || item.sourceType === 'live';
        if (mode === 'audio') return item.sourceType === 'audio';
        return false;
    }

    async function handleParseUrls() {
        const input = $('dlUrlInput');
        const errEl = $('dlErrorBanner');
        showInlineAlert(errEl, '');

        const urls = parseUrlLines(input ? input.value : '');
        if (!urls.length) {
            showInlineAlert(errEl, t('errInvalidUrl'), 'error');
            return;
        }

        const btn = $('dlParseBtn');
        const spinner = $('dlParseSpinner');
        const icon = $('dlParseIcon');
        const btnText = $('dlParseBtnText');

        if (icon) icon.classList.add('hidden');
        setButtonBusy(btn, spinner, btnText, true, 'parsingBtn', state.settings.auto_download === 'off' ? 'parseBtn' : 'parseAndDlBtn');

        try {
            const data = await apiJson('/api/desktop/parse', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ urls, mode: 'download' }),
            });
            const rawItems = Array.isArray(data.items) ? data.items : (Array.isArray(data) ? data : []);
            const parseErrors = Array.isArray(data.errors) ? data.errors : [];
            if (!rawItems.length) {
                const firstErr = parseErrors[0] && parseErrors[0].error;
                throw new Error(firstErr || data.error || t('errUnknown'));
            }
            if (parseErrors.length) {
                const msg = parseErrors.map((e) => e.error || e.url).filter(Boolean).slice(0, 2).join('; ');
                if (msg) showInlineAlert(errEl, t('errParseFail') + msg, 'warn');
            }

            const newItems = rawItems.map((it, idx) => normalizeParsedItem(it, idx));
            state.queue.unshift(...newItems);
            renderQueue();

            const autoItems = newItems.filter(isAutoDownloadMatch);
            if (autoItems.length) {
                await startBatchDownload(autoItems);
            }
        } catch (err) {
            showInlineAlert(errEl, t('errParseFail') + err.message, 'error');
        } finally {
            if (icon) icon.classList.remove('hidden');
            if (btn) btn.disabled = false;
            if (spinner) spinner.classList.add('hidden');
            updateParseButtonLabel();
        }
    }

    function applyBatchFormatChoice(item, batchFormat) {
        if (!batchFormat || batchFormat === 'keep') return item.selectedFormat;
        const match = item.formats.find((f) => f.id.toLowerCase() === batchFormat.toLowerCase());
        if (match) return match.id;
        return batchFormat;
    }

    function buildDownloadPayload(item, formatOverride) {
        const formatId = formatOverride || item.selectedFormat || 'best';
        const subMatch = (item.subtitleTracks || []).find(
            (tr) => tr.id === formatId || `subtitle:${tr.id}` === formatId || tr.url === formatId
        );
        const payload = {
            url: item.originalUrl || item.url,
            title: item.title,
            format_id: formatId,
            source_type: item.sourceType,
            thumbnail: item.thumbnail || '',
        };
        if (subMatch) {
            payload.subtitle_url = subMatch.url;
            payload.subtitle_ext = subMatch.ext || 'vtt';
        }
        return payload;
    }

    async function startSingleDownload(item) {
        const errEl = $('dlErrorBanner');
        showInlineAlert(errEl, '');
        item.taskId = null;
        item.status = 'queued';
        item.percent = 0;
        item.error = '';
        renderQueue();

        try {
            const data = await apiJson('/api/desktop/download/start', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(buildDownloadPayload(item)),
            });
            const task = data.task || data;
            item.taskId = String(task.task_id || task.id || item.id);
            applyTaskSnapshot(item, task);
            renderQueue();
            ensurePolling();
        } catch (err) {
            item.status = 'error';
            item.error = err.message;
            renderQueue();
            showInlineAlert(errEl, t('errDownloadFail') + err.message, 'error');
        }
    }

    async function startBatchDownload(targetItems) {
        const list = targetItems && targetItems.length ? targetItems : getDownloadableQueueItems();
        if (!list.length) return;

        const batchFmt = ($('dlBatchFormatSelect') && $('dlBatchFormatSelect').value) || 'keep';
        const payloadItems = list.map((item) => {
            const chosenFmt = applyBatchFormatChoice(item, batchFmt);
            item.selectedFormat = chosenFmt;
            item.taskId = null;
            item.status = 'queued';
            item.percent = 0;
            item.error = '';
            return buildDownloadPayload(item, chosenFmt);
        });
        renderQueue();

        try {
            const data = await apiJson('/api/desktop/download/batch', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ items: payloadItems }),
            });
            const tasks = Array.isArray(data.tasks) ? data.tasks : [];
            tasks.forEach((task, idx) => {
                const match = list.find((q) => !q.taskId && (q.originalUrl === task.url || q.url === task.url)) || list[idx];
                if (match) {
                    match.taskId = String(task.task_id || task.id);
                    applyTaskSnapshot(match, task);
                }
            });
            renderQueue();
            ensurePolling();
        } catch (err) {
            // Fallback to individual starts if batch endpoint rejects
            for (const item of list) {
                await startSingleDownload(item);
            }
        }
    }

    async function cancelOrRemoveItem(item, removeRow) {
        if (item.taskId && ['queued', 'downloading', 'merging'].includes(item.status)) {
            item.status = 'cancelled';
            if (!removeRow) renderQueue();
            try {
                await fetch(`/api/desktop/task/${encodeURIComponent(item.taskId)}/cancel`, { method: 'POST' });
            } catch (_) {}
        }
        if (removeRow) {
            state.queue = state.queue.filter((q) => q.id !== item.id);
            renderQueue();
            if (item.taskId) {
                try {
                    await fetch(`/api/desktop/task/${encodeURIComponent(item.taskId)}`, { method: 'DELETE' });
                } catch (_) {}
            }
            return;
        }
        renderQueue();
    }

    function applyTaskSnapshot(item, task) {
        if (!task) return;
        if (task.status) {
            const st = String(task.status).toLowerCase();
            if (['pending', 'queued', 'downloading', 'merging', 'completed', 'cancelled', 'error'].includes(st)) {
                item.status = st;
            } else if (st === 'processing') {
                item.status = 'merging';
            } else if (st === 'done' || st === 'finished') {
                item.status = 'completed';
            } else if (st === 'failed') {
                item.status = 'error';
            }
        }
        if (typeof task.percent === 'number') item.percent = Math.max(0, Math.min(100, task.percent));
        if (task.speed) item.speed = String(task.speed);
        if (task.eta) item.eta = String(task.eta);
        if (task.downloaded_bytes || task.total_bytes || task.bytes) {
            const dl = formatBytes(task.downloaded_bytes || task.bytes);
            const tot = formatBytes(task.total_bytes);
            item.bytesText = tot ? `${dl} / ${tot}` : dl;
        }
        if (task.output_path || task.file_path) item.outputPath = String(task.output_path || task.file_path);
        if (task.error) item.error = String(task.error);
    }

    function ensurePolling() {
        if (state.pollTimer) return;
        state.pollTimer = setInterval(pollTasks, 900);
    }

    function stopPollingIfIdle() {
        const hasActive = state.queue.some((q) => ['queued', 'downloading', 'merging'].includes(q.status));
        if (!hasActive && state.pollTimer) {
            clearInterval(state.pollTimer);
            state.pollTimer = null;
        }
    }

    async function pollTasks() {
        try {
            const data = await apiJson('/api/desktop/tasks');
            const tasks = Array.isArray(data.tasks) ? data.tasks : (Array.isArray(data) ? data : []);
            let changed = false;
            tasks.forEach((task) => {
                const tid = String(task.task_id || task.id || '');
                const match = state.queue.find((q) => (tid && q.taskId === tid) || (task.item_id && q.id === task.item_id));
                if (match) {
                    applyTaskSnapshot(match, task);
                    changed = true;
                }
            });
            if (changed) renderQueue();
            stopPollingIfIdle();
        } catch (_) {
            stopPollingIfIdle();
        }
    }

    function getDownloadableQueueItems() {
        const selected = state.queue.filter((q) => q.selected && !['downloading', 'merging', 'queued'].includes(q.status));
        if (selected.length) return selected;
        return state.queue.filter((q) => q.status === 'pending' || q.status === 'error' || q.status === 'cancelled');
    }

    function renderQueue() {
        const tbody = $('dlQueueBody');
        const table = $('dlQueueTable');
        const empty = $('dlEmptyState');
        const summary = $('dlSummaryText');
        const selectAll = $('dlSelectAll');
        const dlAllBtn = $('dlDownloadAllBtn');
        const dlAllLabel = $('dlDownloadAllLabel');
        const clearDoneBtn = $('dlClearCompletedBtn');
        if (!tbody) return;

        const total = state.queue.length;
        const counts = { video: 0, audio: 0, image: 0, live: 0 };
        state.queue.forEach((q) => {
            if (q.sourceType === 'audio') counts.audio += 1;
            else if (q.sourceType === 'image') counts.image += 1;
            else if (q.sourceType === 'live') counts.live += 1;
            else counts.video += 1;
        });

        if (summary) {
            let text = t('summaryTemplate', {
                total,
                videos: counts.video,
                audio: counts.audio,
                images: counts.image,
            });
            if (counts.live > 0) text += t('summaryExtraLive', { live: counts.live });
            summary.textContent = text;
        }

        const hasCompleted = state.queue.some((q) => q.status === 'completed' || q.status === 'cancelled');
        if (clearDoneBtn) clearDoneBtn.classList.toggle('hidden', !hasCompleted);

        const selectedCount = state.queue.filter((q) => q.selected).length;
        if (selectAll) {
            selectAll.checked = total > 0 && selectedCount === total;
            selectAll.indeterminate = selectedCount > 0 && selectedCount < total;
        }

        if (dlAllBtn && dlAllLabel) {
            dlAllBtn.disabled = total === 0;
            dlAllLabel.textContent = selectedCount > 0 && selectedCount < total
                ? t('downloadSelectedBtn', { count: selectedCount })
                : t('downloadAllBtn');
        }

        if (table) table.classList.toggle('hidden', total === 0);
        if (empty) empty.classList.toggle('hidden', total > 0);

        if (total === 0) {
            tbody.innerHTML = '';
            return;
        }

        tbody.innerHTML = state.queue.map((item, idx) => renderQueueRowHtml(item, idx)).join('');
    }

    function renderQueueRowHtml(item, idx) {
        const thumbSrc = item.thumbnail ? `/api/proxy-image?url=${encodeURIComponent(item.thumbnail)}` : '';
        const thumbHtml = thumbSrc
            ? `<img class="item-thumb" src="${escapeHtml(thumbSrc)}" alt="" loading="lazy" onerror="this.style.display='none'">`
            : `<div class="item-thumb-placeholder" aria-hidden="true">
                   <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg>
               </div>`;

        const formatOpts = item.formats.map((f) => {
            const sel = f.id === item.selectedFormat ? ' selected' : '';
            return `<option value="${escapeHtml(f.id)}"${sel}>${escapeHtml(f.label)}</option>`;
        }).join('');

        const isActive = ['queued', 'downloading', 'merging'].includes(item.status);
        const sublineHtml = buildRowSublineHtml(item);
        const actionHtml = buildRowActionsHtml(item, isActive);

        return `
            <tr data-row-id="${escapeHtml(item.id)}">
                <td>
                    <div class="row-index-cell">
                        <label class="checkbox-wrap">
                            <input type="checkbox" class="row-checkbox" data-id="${escapeHtml(item.id)}"${item.selected ? ' checked' : ''}>
                        </label>
                        <span class="row-num">${idx + 1}</span>
                    </div>
                </td>
                <td>
                    <div class="title-cell-wrap">
                        ${thumbHtml}
                        <div class="item-meta">
                            <div class="item-title-line">
                                <span class="item-title" title="${escapeHtml(item.title)}">${escapeHtml(item.title)}</span>
                                <span class="source-badge">${escapeHtml(item.sourceType)}</span>
                            </div>
                            <div class="item-subline">${sublineHtml}</div>
                        </div>
                    </div>
                </td>
                <td>
                    <select class="type-select" data-format-id="${escapeHtml(item.id)}"${isActive ? ' disabled' : ''}>
                        ${formatOpts}
                    </select>
                </td>
                <td class="col-action">
                    <div class="action-cell-group">${actionHtml}</div>
                </td>
            </tr>
        `;
    }

    function buildRowSublineHtml(item) {
        const host = escapeHtml(extractHost(item.url));
        const dur = formatDuration(item.duration);
        const metaParts = [item.uploader, dur, host].filter(Boolean).map(escapeHtml);
        const metaSpan = metaParts.length ? `<span class="item-url-host">${metaParts.join(' · ')}</span>` : '';

        if (item.status === 'downloading' || item.status === 'merging') {
            const pct = Math.round(item.percent || 0);
            const stats = [
                item.status === 'merging' ? t('statusMerging') : `${pct}%`,
                item.speed,
                item.bytesText,
                item.eta ? `ETA ${item.eta}` : '',
            ].filter(Boolean).join(' · ');
            return `
                <div class="mini-progress-track"><div class="mini-progress-fill" style="width:${pct}%"></div></div>
                <span class="status-text">${escapeHtml(stats)}</span>
            `;
        }
        if (item.status === 'queued') {
            return `${metaSpan}<span class="status-text">${escapeHtml(t('statusQueued'))}</span>`;
        }
        if (item.status === 'completed') {
            return `${metaSpan}<span class="status-text is-done">${escapeHtml(t('statusCompleted'))}</span>`;
        }
        if (item.status === 'error') {
            return `<span class="status-text is-error" title="${escapeHtml(item.error)}">${escapeHtml(t('statusError'))}: ${escapeHtml(item.error || t('errUnknown'))}</span>`;
        }
        if (item.status === 'cancelled') {
            return `${metaSpan}<span class="status-text">${escapeHtml(t('statusCancelled'))}</span>`;
        }
        return `${metaSpan}<span class="status-text">${escapeHtml(t('statusPending'))}</span>`;
    }

    function buildRowActionsHtml(item, isActive) {
        const id = escapeHtml(item.id);
        let primaryBtns = '';

        if (isActive) {
            primaryBtns = `
                <span class="act-btn" title="${escapeHtml(t('statusDownloading'))}"><span class="act-spinner"></span></span>
                <button type="button" class="act-btn act-btn-danger" data-row-act="stop" data-id="${id}" title="${escapeHtml(t('actStop'))}">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="2"></rect></svg>
                </button>
            `;
        } else if (item.status === 'completed') {
            primaryBtns = `
                <button type="button" class="act-btn" data-row-act="open-folder" data-id="${id}" title="${escapeHtml(t('actOpenFolder'))}">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path></svg>
                </button>
                <button type="button" class="act-btn act-btn-danger" data-row-act="remove" data-id="${id}" title="${escapeHtml(t('actCancel'))}">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
                </button>
            `;
        } else {
            const titleKey = item.status === 'error' ? 'actRetry' : 'actDownload';
            primaryBtns = `
                <button type="button" class="act-btn act-btn-primary" data-row-act="download" data-id="${id}" title="${escapeHtml(t(titleKey))}">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>
                </button>
                <button type="button" class="act-btn act-btn-danger" data-row-act="remove" data-id="${id}" title="${escapeHtml(t('actCancel'))}">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
                </button>
            `;
        }

        const moreBtn = `
            <button type="button" class="act-btn" data-row-act="more" data-id="${id}" title="${escapeHtml(t('actMore'))}">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5" r="1.8"></circle><circle cx="12" cy="12" r="1.8"></circle><circle cx="12" cy="19" r="1.8"></circle></svg>
            </button>
        `;

        return primaryBtns + moreBtn;
    }

    function openRowMoreMenu(rowId, anchorBtn) {
        const menu = $('rowMoreMenu');
        if (!menu || !anchorBtn) return;
        state.activeMenuRowId = rowId;
        const rect = anchorBtn.getBoundingClientRect();
        menu.classList.remove('hidden');
        const menuWidth = menu.offsetWidth || 180;
        const left = Math.min(window.innerWidth - menuWidth - 12, Math.max(12, rect.right - menuWidth));
        const top = Math.min(window.innerHeight - menu.offsetHeight - 12, rect.bottom + 6);
        menu.style.left = `${left}px`;
        menu.style.top = `${top}px`;
    }

    function closeRowMoreMenu() {
        const menu = $('rowMoreMenu');
        if (menu) menu.classList.add('hidden');
        state.activeMenuRowId = null;
    }

    // --- CHANNEL PANEL ---
    async function extractChannel() {
        const input = $('chUrlInput');
        const errEl = $('chErrorBanner');
        showInlineAlert(errEl, '');

        const url = input ? input.value.trim() : '';
        if (!url) {
            showInlineAlert(errEl, t('errInvalidUrl'), 'error');
            return;
        }

        setButtonBusy($('chExtractBtn'), $('chSpinner'), $('chExtractBtnText'), true, 'channelExtractingBtn', 'channelExtractBtn');
        try {
            const data = await apiJson('/api/desktop/parse', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ urls: [url], mode: 'channel' }),
            });
            const rawItems = Array.isArray(data.items) ? data.items : (Array.isArray(data) ? data : []);
            state.channelItems = rawItems.map((it, idx) => normalizeParsedItem(it, idx));
            renderChannelTable();
        } catch (err) {
            showInlineAlert(errEl, t('errParseFail') + err.message, 'error');
        } finally {
            setButtonBusy($('chExtractBtn'), $('chSpinner'), $('chExtractBtnText'), false, 'channelExtractingBtn', 'channelExtractBtn');
        }
    }

    function renderChannelTable() {
        const toolbar = $('chToolbar');
        const table = $('chTable');
        const tbody = $('chTableBody');
        const empty = $('chEmptyState');
        const summary = $('chSummaryText');
        const selectAll = $('chSelectAll');
        if (!tbody) return;

        const total = state.channelItems.length;
        const selectedCount = state.channelItems.filter((c) => c.selected).length;
        if (toolbar) toolbar.classList.toggle('hidden', total === 0);
        if (table) table.classList.toggle('hidden', total === 0);
        if (empty) empty.classList.toggle('hidden', total > 0);
        if (summary) summary.textContent = t('channelSummary', { total, selected: selectedCount });
        if (selectAll) {
            selectAll.checked = total > 0 && selectedCount === total;
            selectAll.indeterminate = selectedCount > 0 && selectedCount < total;
        }

        tbody.innerHTML = state.channelItems.map((item, idx) => {
            const thumbSrc = item.thumbnail ? `/api/proxy-image?url=${encodeURIComponent(item.thumbnail)}` : '';
            const thumbHtml = thumbSrc
                ? `<img class="item-thumb" src="${escapeHtml(thumbSrc)}" alt="" loading="lazy" onerror="this.style.display='none'">`
                : `<div class="item-thumb-placeholder" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg></div>`;
            const formatOpts = item.formats.map((f) => `<option value="${escapeHtml(f.id)}"${f.id === item.selectedFormat ? ' selected' : ''}>${escapeHtml(f.label)}</option>`).join('');

            return `
                <tr>
                    <td>
                        <div class="row-index-cell">
                            <label class="checkbox-wrap">
                                <input type="checkbox" class="ch-checkbox" data-id="${escapeHtml(item.id)}"${item.selected ? ' checked' : ''}>
                            </label>
                            <span class="row-num">${idx + 1}</span>
                        </div>
                    </td>
                    <td>
                        <div class="title-cell-wrap">
                            ${thumbHtml}
                            <div class="item-meta">
                                <div class="item-title-line">
                                    <span class="item-title" title="${escapeHtml(item.title)}">${escapeHtml(item.title)}</span>
                                    <span class="source-badge">${escapeHtml(item.sourceType)}</span>
                                </div>
                                <div class="item-subline"><span class="item-url-host">${escapeHtml(extractHost(item.url))}</span></div>
                            </div>
                        </div>
                    </td>
                    <td>
                        <select class="type-select ch-format-select" data-id="${escapeHtml(item.id)}">${formatOpts}</select>
                    </td>
                    <td class="col-action">
                        <div class="action-cell-group">
                            <button type="button" class="act-btn act-btn-primary" data-ch-dl="${escapeHtml(item.id)}" title="${escapeHtml(t('actDownload'))}">
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>
                            </button>
                        </div>
                    </td>
                </tr>
            `;
        }).join('');
    }

    async function sendChannelItemsToQueue(downloadNow) {
        const picked = state.channelItems.filter((c) => c.selected);
        if (!picked.length) return;
        const cloned = picked.map((c) => ({ ...c, id: `ch_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`, selected: true }));
        state.queue.unshift(...cloned);
        renderQueue();
        switchView('download');
        showToast(t('toastAddedToQueue', { count: cloned.length }));
        if (downloadNow) {
            await startBatchDownload(cloned);
        }
    }

    // --- TRANSCRIBE (SUBTITLES) PANEL ---
    function parseTimestampSeconds(val) {
        if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
        if (typeof val === 'string') {
            const cleaned = val.trim().replace(',', '.');
            if (cleaned.includes(':')) {
                const parts = cleaned.split(':');
                if (parts.length === 3) return (Number(parts[0]) || 0) * 3600 + (Number(parts[1]) || 0) * 60 + (parseFloat(parts[2]) || 0);
                if (parts.length === 2) return (Number(parts[0]) || 0) * 60 + (parseFloat(parts[1]) || 0);
            }
            return Number(cleaned) || 0;
        }
        return 0;
    }

    function formatCueTimestamp(val) {
        const total = Math.max(0, Math.floor(parseTimestampSeconds(val)));
        const h = Math.floor(total / 3600);
        const m = Math.floor((total % 3600) / 60);
        const s = total % 60;
        const mm = String(m).padStart(2, '0');
        const ss = String(s).padStart(2, '0');
        return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
    }

    function appendSubtitleFragment(existingText, fragment) {
        const cleanFrag = String(fragment || '').replace(/\s+/g, ' ').trim();
        if (!existingText) return cleanFrag;
        if (!cleanFrag) return existingText;
        const lastChar = existingText.slice(-1);
        const firstChar = cleanFrag.charAt(0);
        const isCjk = (ch) => /[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af\uff00-\uffef]/.test(ch);
        const cjkEnd = isCjk(lastChar) || /[，。！？、；：）】》」』]/.test(lastChar);
        const cjkStart = isCjk(firstChar) || /[，。！？、；：（【《「『]/.test(firstChar);
        return (cjkEnd && cjkStart) ? `${existingText}${cleanFrag}` : `${existingText} ${cleanFrag}`;
    }

    function getCleanSubtitleCues() {
        const rawCues = Array.isArray(state.subtitles.content.cues) ? state.subtitles.content.cues : [];
        const cleaned = [];
        let prevLine = '';
        for (const cue of rawCues) {
            const lines = String(cue.text || '').split(/\r?\n/).map((ln) => ln.replace(/\s+/g, ' ').trim()).filter(Boolean);
            const uniqueLines = [];
            for (const ln of lines) {
                if (ln !== prevLine) {
                    uniqueLines.push(ln);
                    prevLine = ln;
                }
            }
            if (!uniqueLines.length) continue;
            const startSec = parseTimestampSeconds(cue.start_sec ?? cue.start);
            const endSec = Math.max(startSec + 0.1, parseTimestampSeconds(cue.end ?? startSec));
            cleaned.push({
                startSec,
                endSec,
                text: uniqueLines.reduce((acc, ln) => appendSubtitleFragment(acc, ln), ''),
            });
        }
        return cleaned;
    }

    function groupSubtitleParagraphs(cleanCues) {
        if (!cleanCues.length) {
            const plain = (state.subtitles.content.plain_text || '').trim();
            if (!plain) return [];
            return plain.split(/\r?\n\s*\r?\n+/).map((b) => b.trim()).filter(Boolean).map((text) => ({ startSec: 0, text }));
        }
        const paragraphs = [];
        let current = null;
        let prevEnd = 0;
        for (const cue of cleanCues) {
            const gap = current ? (cue.startSec - prevEnd) : 0;
            const elapsed = current ? (cue.startSec - current.startSec) : 0;
            if (current && (gap >= 2.8 || (elapsed >= 90 && current.text.length >= 180) || current.text.length >= 420)) {
                paragraphs.push(current);
                current = null;
            }
            if (!current) current = { startSec: cue.startSec, text: cue.text };
            else current.text = appendSubtitleFragment(current.text, cue.text);
            prevEnd = cue.endSec;
        }
        if (current && current.text) paragraphs.push(current);
        return paragraphs;
    }

    function buildSubtitleDownloadUrl(fmt) {
        const sel = $('subTrackSelect');
        const opt = sel && sel.options[sel.selectedIndex];
        if (!opt || !opt.value) return '#';
        const ext = opt.dataset.ext || 'vtt';
        return `/api/subtitles/download?url=${encodeURIComponent(opt.value)}&ext=${encodeURIComponent(ext)}&title=${encodeURIComponent(state.subtitles.title)}&fmt=${encodeURIComponent(fmt)}`;
    }

    function updateSubtitleDownloadLinks() {
        const sel = $('subTrackSelect');
        const opt = sel && sel.options[sel.selectedIndex];
        const hasTrack = Boolean(opt && opt.value);
        const split = $('subDlSplit');
        if (split) split.classList.toggle('hidden', !hasTrack);

        [
            { el: $('subDlSrtOpt'), fmt: 'srt' },
            { el: $('subDlVttOpt'), fmt: 'vtt' },
            { el: $('subDlTxtOpt'), fmt: 'txt' },
        ].forEach(({ el, fmt }) => {
            if (!el) return;
            el.href = buildSubtitleDownloadUrl(fmt);
            el.classList.toggle('is-selected', fmt === state.subtitles.downloadFmt);
        });

        const mainBtn = $('subDlMainBtn');
        const mainLabel = $('subDlMainLabel');
        if (mainBtn) mainBtn.href = buildSubtitleDownloadUrl(state.subtitles.downloadFmt);
        if (mainLabel) mainLabel.textContent = `${t('subDlPrefix')}${state.subtitles.downloadFmt.toUpperCase()}`;
    }

    function renderSubtitleContent() {
        const box = $('subPreviewBox');
        const stats = $('subStatsBar');
        if (!box) return;

        [
            { btn: $('subModeTranscriptBtn'), mode: 'transcript' },
            { btn: $('subModeTimestampedBtn'), mode: 'timestamped' },
            { btn: $('subModeCuesBtn'), mode: 'cues' },
        ].forEach(({ btn, mode }) => {
            if (btn) btn.classList.toggle('is-active', state.subtitles.mode === mode);
        });

        const cleanCues = getCleanSubtitleCues();
        const paragraphs = groupSubtitleParagraphs(cleanCues);
        const plainFallback = (state.subtitles.content.plain_text || '').trim();
        const hasContent = cleanCues.length > 0 || paragraphs.length > 0 || Boolean(plainFallback);

        box.classList.toggle('hidden', !hasContent);
        const copyBtn = $('subCopyBtn');
        if (copyBtn) copyBtn.disabled = !hasContent;

        if (state.subtitles.mode === 'cues' && cleanCues.length > 0) {
            box.innerHTML = cleanCues.map((c) => `
                <div class="subtitle-cue-row">
                    <span class="subtitle-cue-time">[${formatCueTimestamp(c.startSec)}]</span>
                    <span>${escapeHtml(c.text)}</span>
                </div>
            `).join('');
        } else if (state.subtitles.mode === 'timestamped' && paragraphs.length > 0) {
            box.innerHTML = paragraphs.map((p) => `
                <p class="subtitle-paragraph"><span class="subtitle-inline-time">[${formatCueTimestamp(p.startSec)}]</span>${escapeHtml(p.text)}</p>
            `).join('');
        } else if (paragraphs.length > 0) {
            box.innerHTML = paragraphs.map((p) => `<p class="subtitle-paragraph">${escapeHtml(p.text)}</p>`).join('');
        } else {
            box.textContent = '';
        }

        if (stats) {
            const fullText = paragraphs.length
                ? paragraphs.map((p) => p.text).join('')
                : (cleanCues.length ? cleanCues.map((c) => c.text).join('') : (state.subtitles.content.plain_text || ''));
            const charCount = fullText.replace(/\s+/g, '').length;
            if (!charCount) {
                stats.classList.add('hidden');
            } else {
                const mins = Math.max(1, Math.round(charCount / 400));
                stats.textContent = t('subStatsTemplate', { count: charCount, mins });
                stats.classList.remove('hidden');
            }
        }
    }

    function refreshSubtitleLabels() {
        const sel = $('subTrackSelect');
        if (sel && state.subtitles.tracks.length) {
            const prev = sel.value;
            sel.innerHTML = '';
            state.subtitles.tracks.forEach((tr) => {
                const opt = document.createElement('option');
                opt.value = tr.url;
                opt.dataset.ext = tr.ext || 'vtt';
                const tag = tr.kind === 'auto' ? t('subAutoTag') : t('subManualTag');
                opt.textContent = `${tr.label} (${tag})`;
                if (tr.url === prev) opt.selected = true;
                sel.appendChild(opt);
            });
        }
        updateSubtitleDownloadLinks();
        if (state.subtitles.tracks.length) renderSubtitleContent();
        if (state.subtitles.asrInfo && $('subAiFallbackRow') && !$('subAiFallbackRow').classList.contains('hidden')) {
            applyAsrInfoToUi(state.subtitles.asrInfo);
            setLocalGuideOpen(state.subtitles.localGuideOpen);
        }
    }

    function setLocalGuideOs(osName) {
        const isWin = osName === 'windows';
        state.subtitles.localGuideOs = isWin ? 'windows' : 'macos';
        if ($('subOsMacBtn')) $('subOsMacBtn').classList.toggle('is-active', !isWin);
        if ($('subOsWinBtn')) $('subOsWinBtn').classList.toggle('is-active', isWin);
        if ($('subLocalStepsMac')) $('subLocalStepsMac').classList.toggle('hidden', isWin);
        if ($('subLocalStepsWin')) $('subLocalStepsWin').classList.toggle('hidden', !isWin);
    }

    function setLocalGuideOpen(isOpen) {
        const open = Boolean(isOpen);
        state.subtitles.localGuideOpen = open;
        if ($('subLocalWhisperGuide')) $('subLocalWhisperGuide').classList.toggle('hidden', !open);
        const toggle = $('subLocalWhisperToggle');
        if (toggle) {
            toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
            toggle.textContent = t(open ? 'subLocalToggleHide' : 'subLocalToggleShow');
        }
        if (open) {
            renderWhisperModelCards(state.subtitles.asrInfo, state.subtitles.whisperDlJobs);
            refreshWhisperDownloadStatus();
        }
    }

    function renderWhisperModelCards(asrInfo, jobsMap) {
        const models = Array.isArray(asrInfo && asrInfo.asr_models) ? asrInfo.asr_models : [];
        const installedIds = new Set(models.map((m) => m.id));
        const jobs = jobsMap || {};
        ['ggml-large-v3-turbo-q5_0', 'ggml-small'].forEach((modelId) => {
            const job = jobs[modelId] || null;
            const isInstalled = installedIds.has(modelId);
            const status = job ? job.status : 'idle';
            const isDownloading = status === 'downloading' && !isInstalled;

            const readyPill = document.querySelector(`[data-model-ready="${modelId}"]`);
            const dlBtn = document.querySelector(`[data-model-dl="${modelId}"]`);
            const cancelBtn = document.querySelector(`[data-model-cancel="${modelId}"]`);
            const progWrap = document.querySelector(`[data-model-progress="${modelId}"]`);
            const barFill = document.querySelector(`[data-model-bar="${modelId}"]`);
            const metaEl = document.querySelector(`[data-model-meta="${modelId}"]`);

            if (readyPill) readyPill.classList.toggle('hidden', !isInstalled);
            if (dlBtn) dlBtn.classList.toggle('hidden', isInstalled || isDownloading);
            if (cancelBtn) cancelBtn.classList.toggle('hidden', !isDownloading);

            const showProgress = !isInstalled && (isDownloading || status === 'error' || status === 'cancelled');
            if (progWrap) progWrap.classList.toggle('hidden', !showProgress);
            if (barFill) {
                const pct = isDownloading ? Math.max(2, Number(job.percent || 0)) : 0;
                barFill.style.width = `${Math.min(100, pct)}%`;
            }
            if (metaEl) {
                metaEl.classList.toggle('is-error', status === 'error');
                if (status === 'error') {
                    metaEl.textContent = job.error || 'Download failed';
                } else if (status === 'cancelled') {
                    metaEl.textContent = t('subModelCancelledText');
                } else if (isDownloading) {
                    const doneMb = ((job.downloaded_bytes || 0) / (1024 * 1024)).toFixed(1);
                    const totalMb = ((job.total_bytes || 0) / (1024 * 1024)).toFixed(0);
                    const speedMb = ((job.speed_bps || 0) / (1024 * 1024)).toFixed(1);
                    const src = job.source || 'hf-mirror';
                    if ((job.downloaded_bytes || 0) <= 0) {
                        metaEl.textContent = t('subModelStarting', { source: src });
                    } else {
                        metaEl.textContent = t('subModelDownloadingPct', {
                            pct: Number(job.percent || 0).toFixed(1),
                            done: doneMb,
                            total: totalMb,
                            speed: speedMb,
                            source: src,
                        });
                    }
                } else {
                    metaEl.textContent = '';
                }
            }
        });
    }

    function stopWhisperDownloadPolling() {
        if (state.subtitles.whisperDlTimer) {
            clearTimeout(state.subtitles.whisperDlTimer);
            state.subtitles.whisperDlTimer = null;
        }
    }

    async function refreshWhisperDownloadStatus() {
        try {
            const prevJobs = state.subtitles.whisperDlJobs || {};
            const data = await apiJson('/api/subtitles/whisper-models/status');
            const nextJobs = data.jobs || {};
            const newlyCompleted = Object.keys(nextJobs).find(
                (id) => nextJobs[id] && nextJobs[id].status === 'completed'
                    && prevJobs[id] && prevJobs[id].status === 'downloading'
            );
            state.subtitles.whisperDlJobs = nextJobs;
            if (data.asr) {
                applyAsrInfoToUi(data.asr);
            } else {
                renderWhisperModelCards(state.subtitles.asrInfo, nextJobs);
            }
            if (newlyCompleted) {
                const sel = $('subAsrEngineSelect');
                if (sel) {
                    const targetVal = `local:${newlyCompleted}`;
                    const hasOpt = Array.from(sel.options).some((o) => o.value === targetVal);
                    if (hasOpt) {
                        sel.value = targetVal;
                        try { localStorage.setItem('snapclone_asr_engine', targetVal); } catch (_) {}
                        syncAsrCloudHighlight();
                    }
                }
                showToast(t('subModelDlDoneToast', { model: newlyCompleted }));
            }
            const hasActive = Object.values(nextJobs).some((j) => j && j.status === 'downloading');
            stopWhisperDownloadPolling();
            if (hasActive) {
                state.subtitles.whisperDlTimer = setTimeout(refreshWhisperDownloadStatus, 650);
            }
        } catch (_) {
            stopWhisperDownloadPolling();
        }
    }

    function syncAsrCloudHighlight() {
        const sel = $('subAsrEngineSelect');
        const groqInput = $('subGroqKeyInput');
        if (!groqInput) return;
        const isCloud = !sel || sel.value === 'groq';
        groqInput.classList.toggle('is-cloud-active', isCloud);
        if (!isCloud) groqInput.classList.remove('is-needs-key');
    }

    function renderLocalAsrDiagnostics(data) {
        const info = data || {};
        const hasBin = Boolean(info.has_whisper_bin);
        const models = Array.isArray(info.asr_models) ? info.asr_models : [];
        const hasModel = Boolean(info.has_whisper_model || models.length);
        const binEl = $('subAsrBinStatus');
        if (binEl) {
            binEl.classList.toggle('is-ok', hasBin);
            binEl.classList.toggle('is-missing', !hasBin);
            binEl.textContent = t(hasBin ? 'subLocalBinOk' : 'subLocalBinMissing');
        }
        const modelEl = $('subAsrModelStatus');
        if (modelEl) {
            modelEl.classList.toggle('is-ok', hasModel);
            modelEl.classList.toggle('is-missing', !hasModel);
            const activeName = info.whisper_model_name || (models[0] && models[0].id) || 'ggml';
            modelEl.textContent = hasModel
                ? t('subLocalModelOk', { count: models.length || 1, name: activeName })
                : t('subLocalModelMissing');
        }
        const pathEl = $('subWhisperModelsPath');
        if (pathEl && info.asr_models_dir) {
            pathEl.textContent = info.asr_models_dir;
            pathEl.title = info.asr_models_dir;
        }
        if (!state.subtitles.localGuideOsPinned) {
            const detectedOs = info.asr_platform === 'windows' ? 'windows' : 'macos';
            setLocalGuideOs(detectedOs);
        }
        renderWhisperModelCards(info, state.subtitles.whisperDlJobs);
    }

    function applyAsrInfoToUi(data) {
        state.subtitles.asrInfo = data || null;
        const engineSel = $('subAsrEngineSelect');
        const groqInput = $('subGroqKeyInput');
        const groqGuide = $('subGroqGuide');
        const info = data || {};
        const hasBin = Boolean(info.has_whisper_bin);
        const models = Array.isArray(info.asr_models) ? info.asr_models : [];
        const localModels = hasBin ? models : [];

        if (engineSel) {
            let savedChoice = '';
            try {
                savedChoice = localStorage.getItem('snapclone_asr_engine') || '';
            } catch (_) {}
            const prevChoice = engineSel.value || savedChoice;

            engineSel.innerHTML = '';
            if (localModels.length) {
                const localGroup = document.createElement('optgroup');
                localGroup.label = t('subAiLocalGroupLabel');
                localModels.forEach((m) => {
                    const opt = document.createElement('option');
                    opt.value = `local:${m.id}`;
                    opt.textContent = m.size_mb
                        ? t('subAiModelLocalOpt', { name: m.id, size: m.size_mb })
                        : t('subAiModelLocalOptNoSize', { name: m.id });
                    localGroup.appendChild(opt);
                });
                engineSel.appendChild(localGroup);
            }

            const cloudGroup = document.createElement('optgroup');
            cloudGroup.label = t('subAiCloudGroupLabel');
            const cloudOpt = document.createElement('option');
            cloudOpt.value = 'groq';
            cloudOpt.textContent = t('subAiModelCloudOpt');
            cloudGroup.appendChild(cloudOpt);
            engineSel.appendChild(cloudGroup);

            const validValues = Array.from(engineSel.options).map((o) => o.value);
            if (prevChoice && validValues.includes(prevChoice)) {
                engineSel.value = prevChoice;
            } else if (localModels.length) {
                engineSel.value = `local:${localModels[0].id}`;
            } else {
                engineSel.value = 'groq';
            }
        }

        if (groqInput) {
            groqInput.classList.remove('hidden');
            groqInput.classList.remove('is-needs-key');
        }
        if (groqGuide) groqGuide.classList.remove('hidden');
        syncAsrCloudHighlight();
        renderLocalAsrDiagnostics(data);
    }

    async function extractSubtitles() {
        const input = $('subUrlInput');
        const errEl = $('subErrorBanner');
        const hintBanner = $('subHintBanner');
        const hintText = $('subHintText');
        const openCookiesBtn = $('subOpenCookiesBtn');
        const aiRow = $('subAiFallbackRow');
        const groqGuide = $('subGroqGuide');
        showInlineAlert(errEl, '');
        if (hintBanner) {
            hintBanner.classList.add('hidden');
            hintBanner.classList.remove('inline-alert-success');
            hintBanner.classList.add('inline-alert-warn');
        }
        if (hintText) hintText.textContent = '';
        if (openCookiesBtn) openCookiesBtn.classList.add('hidden');
        if (aiRow) aiRow.classList.add('hidden');
        if (groqGuide) groqGuide.classList.add('hidden');
        setLocalGuideOpen(false);

        const url = input ? input.value.trim() : '';
        if (!url) {
            showInlineAlert(errEl, t('errInvalidUrl'), 'error');
            return;
        }

        setButtonBusy($('subExtractBtn'), $('subSpinner'), $('subExtractBtnText'), true, 'extractSubLoading', 'extractSubBtn');
        try {
            const data = await apiJson('/api/subtitles', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ url }),
            });

            state.subtitles.title = data.title || 'subtitles';
            state.subtitles.tracks = Array.isArray(data.tracks) ? data.tracks : [];
            state.subtitles.content = data.content || { cues: [], plain_text: '', srt_text: '', vtt_text: '' };

            const titleEl = $('subVideoTitle');
            if (titleEl) titleEl.textContent = state.subtitles.title;

            const sel = $('subTrackSelect');
            if (sel) {
                sel.innerHTML = '';
                state.subtitles.tracks.forEach((tr) => {
                    const opt = document.createElement('option');
                    opt.value = tr.url;
                    opt.dataset.ext = tr.ext || 'vtt';
                    const tag = tr.kind === 'auto' ? t('subAutoTag') : t('subManualTag');
                    opt.textContent = `${tr.label} (${tag})`;
                    if (tr.id === data.default_track_id) opt.selected = true;
                    sel.appendChild(opt);
                });
                sel.classList.toggle('hidden', state.subtitles.tracks.length === 0);
            }

            if (state.subtitles.tracks.length === 0 && hintBanner && hintText) {
                const needBiliLogin = Boolean(data.login_required || (data.is_bilibili && !data.has_cookies));
                hintText.textContent = needBiliLogin ? t('subBilibiliCookiesHint') : t('subEmpty');
                if (openCookiesBtn) openCookiesBtn.classList.toggle('hidden', !needBiliLogin);
                if (aiRow) aiRow.classList.remove('hidden');
                applyAsrInfoToUi(data);
                hintBanner.classList.remove('hidden');
            } else {
                state.subtitles.asrInfo = data;
            }

            updateSubtitleDownloadLinks();
            renderSubtitleContent();
            if ($('subViewerCard')) $('subViewerCard').classList.remove('hidden');
            if ($('subEmptyCard')) $('subEmptyCard').classList.add('hidden');
        } catch (err) {
            showInlineAlert(errEl, err.message, 'error');
        } finally {
            setButtonBusy($('subExtractBtn'), $('subSpinner'), $('subExtractBtnText'), false, 'extractSubLoading', 'extractSubBtn');
        }
    }

    async function loadSelectedSubtitleTrack() {
        const sel = $('subTrackSelect');
        const opt = sel && sel.options[sel.selectedIndex];
        if (!opt || !opt.value) return;
        updateSubtitleDownloadLinks();
        const box = $('subPreviewBox');
        if (box) box.textContent = t('extractSubLoading');
        try {
            const data = await apiJson('/api/subtitles/content', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ url: opt.value, ext: opt.dataset.ext || 'vtt' }),
            });
            state.subtitles.content = {
                cues: data.cues || [],
                plain_text: data.plain_text || '',
                srt_text: data.srt_text || '',
                vtt_text: data.vtt_text || '',
            };
            renderSubtitleContent();
        } catch (err) {
            showInlineAlert($('subErrorBanner'), err.message, 'error');
        }
    }

    // --- CONVERT TO MP3 ---
    function bindDropzone(dropzoneId, inputId, fileKey, nameElId) {
        const dz = $(dropzoneId);
        const inp = $(inputId);
        const nameEl = $(nameElId);
        const setFile = (file) => {
            state.files[fileKey] = file || null;
            if (nameEl) nameEl.textContent = file ? file.name : t('noFileChosen');
        };
        if (inp) {
            inp.addEventListener('change', () => setFile(inp.files && inp.files[0]));
        }
        if (dz) {
            ['dragenter', 'dragover'].forEach((evt) => dz.addEventListener(evt, (e) => { e.preventDefault(); dz.classList.add('is-dragover'); }));
            ['dragleave', 'drop'].forEach((evt) => dz.addEventListener(evt, (e) => { e.preventDefault(); dz.classList.remove('is-dragover'); }));
            dz.addEventListener('drop', (e) => {
                const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
                if (file) setFile(file);
            });
        }
    }

    function triggerBlobDownload(blob, filename) {
        const objUrl = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = objUrl;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(objUrl), 5000);
    }

    async function convertLocalToMp3() {
        const statusEl = $('mp3LocalStatus');
        showInlineAlert(statusEl, '');
        const file = state.files.mp3 || ($('mp3FileInput') && $('mp3FileInput').files[0]);
        if (!file) {
            showInlineAlert(statusEl, t('errSelectFile'), 'error');
            return;
        }

        const fd = new FormData();
        fd.append('file', file);
        setButtonBusy($('mp3ConvertBtn'), $('mp3ConvertSpinner'), $('mp3ConvertBtnText'), true, 'mp3Converting', 'mp3ConvertBtn');

        try {
            let resp = await fetch('/api/convert/mp3', { method: 'POST', body: fd });
            if (resp.status === 404) {
                resp = await fetch('/api/convert-mp3', { method: 'POST', body: fd });
            }
            if (!resp.ok) {
                const errData = await resp.json().catch(() => ({}));
                throw new Error(errData.detail || errData.error || `HTTP ${resp.status}`);
            }
            const ctype = (resp.headers.get('content-type') || '').toLowerCase();
            if (ctype.includes('application/json')) {
                const data = await resp.json();
                showInlineAlert(statusEl, t('mp3ConvertDone') + (data.output_path ? ` (${data.output_path})` : ''), 'success');
            } else {
                const blob = await resp.blob();
                const stem = (file.name || 'audio').replace(/\.[^/.]+$/, '') || 'audio';
                triggerBlobDownload(blob, `${stem}.mp3`);
                showInlineAlert(statusEl, t('mp3ConvertDone'), 'success');
            }
        } catch (err) {
            showInlineAlert(statusEl, err.message, 'error');
        } finally {
            setButtonBusy($('mp3ConvertBtn'), $('mp3ConvertSpinner'), $('mp3ConvertBtnText'), false, 'mp3Converting', 'mp3ConvertBtn');
        }
    }

    async function extractMp3FromUrl() {
        const statusEl = $('mp3UrlStatus');
        showInlineAlert(statusEl, '');
        const url = $('mp3UrlInput') ? $('mp3UrlInput').value.trim() : '';
        if (!url) {
            showInlineAlert(statusEl, t('errInvalidUrl'), 'error');
            return;
        }

        setButtonBusy($('mp3UrlExtractBtn'), $('mp3UrlSpinner'), $('mp3UrlBtnText'), true, 'mp3UrlDownloading', 'mp3UrlBtn');
        try {
            const resp = await fetch('/api/convert/mp3-url', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ url }),
            });
            if (resp.status === 404 || resp.status === 405) {
                window.location.href = `/api/download-audio?url=${encodeURIComponent(url)}`;
                showInlineAlert(statusEl, t('mp3UrlDone'), 'success');
                return;
            }
            if (!resp.ok) {
                const errData = await resp.json().catch(() => ({}));
                throw new Error(errData.detail || errData.error || `HTTP ${resp.status}`);
            }
            const ctype = (resp.headers.get('content-type') || '').toLowerCase();
            if (ctype.includes('application/json')) {
                const data = await resp.json();
                if (data.success === false) throw new Error(data.error || data.detail || t('errUnknown'));
                showInlineAlert(statusEl, t('mp3UrlDone') + (data.output_path ? ` (${data.output_path})` : ''), 'success');
            } else {
                const blob = await resp.blob();
                triggerBlobDownload(blob, 'audio.mp3');
                showInlineAlert(statusEl, t('mp3UrlDone'), 'success');
            }
        } catch (err) {
            showInlineAlert(statusEl, err.message, 'error');
        } finally {
            setButtonBusy($('mp3UrlExtractBtn'), $('mp3UrlSpinner'), $('mp3UrlBtnText'), false, 'mp3UrlDownloading', 'mp3UrlBtn');
        }
    }

    // --- MERGE PANEL ---
    let lastMergedPath = '';

    async function submitMerge() {
        const banner = $('mergeStatusBanner');
        const textEl = $('mergeStatusText');
        const openBtn = $('mergeOpenFolderBtn');
        if (banner) banner.classList.add('hidden');
        if (openBtn) openBtn.classList.add('hidden');

        const videoFile = state.files.mergeVideo || ($('mergeVideoInput') && $('mergeVideoInput').files[0]);
        const audioFile = state.files.mergeAudio || ($('mergeAudioInput') && $('mergeAudioInput').files[0]);
        if (!videoFile || !audioFile) {
            if (textEl) textEl.textContent = t('mergeMissingFiles');
            if (banner) {
                banner.className = 'inline-alert inline-alert-error';
                banner.classList.remove('hidden');
            }
            return;
        }

        const fd = new FormData();
        fd.append('video_file', videoFile);
        fd.append('audio_file', audioFile);
        const outName = $('mergeOutputName') ? $('mergeOutputName').value.trim() : '';
        if (outName) fd.append('output_name', outName);

        setButtonBusy($('mergeSubmitBtn'), $('mergeSpinner'), $('mergeBtnText'), true, 'mergingBtn', 'mergeBtn');
        try {
            const resp = await fetch('/api/desktop/merge', { method: 'POST', body: fd });
            if (!resp.ok) {
                const errData = await resp.json().catch(() => ({}));
                throw new Error(errData.detail || errData.error || `HTTP ${resp.status}`);
            }
            const ctype = (resp.headers.get('content-type') || '').toLowerCase();
            if (ctype.includes('application/json')) {
                const data = await resp.json();
                if (data.success === false) throw new Error(data.error || data.detail || t('errUnknown'));
                lastMergedPath = data.output_path || data.path || state.settings.save_dir;
                if (textEl) textEl.textContent = t('mergeSuccess', { path: lastMergedPath });
                if (openBtn) openBtn.classList.remove('hidden');
            } else {
                const blob = await resp.blob();
                const name = outName || 'merged_output.mp4';
                triggerBlobDownload(blob, name.endsWith('.mp4') ? name : `${name}.mp4`);
                lastMergedPath = '';
                if (textEl) textEl.textContent = t('mergeSuccess', { path: name });
            }
            if (banner) {
                banner.className = 'inline-alert inline-alert-success';
                banner.classList.remove('hidden');
            }
        } catch (err) {
            if (textEl) textEl.textContent = err.message;
            if (banner) {
                banner.className = 'inline-alert inline-alert-error';
                banner.classList.remove('hidden');
            }
        } finally {
            setButtonBusy($('mergeSubmitBtn'), $('mergeSpinner'), $('mergeBtnText'), false, 'mergingBtn', 'mergeBtn');
        }
    }

    // --- COOKIES MANAGER ---
    function renderCookiesUI() {
        const configured = Boolean(state.cookies.configured);
        const domains = Array.isArray(state.cookies.domains) ? state.cookies.domains : [];

        ['sidebarCookieDot', 'modalCookieDot'].forEach((id) => {
            const dot = $(id);
            if (dot) dot.classList.toggle('is-active', configured);
        });

        const sidebarLabel = $('sidebarCookiesLabel');
        if (sidebarLabel) {
            sidebarLabel.textContent = configured
                ? t('cookiesActiveShort', { count: domains.length })
                : t('cookiesGuestShort');
        }

        const statusText = $('cookiesStatusText');
        if (statusText) {
            if (configured && domains.length) {
                const biliLoggedIn = state.cookies && typeof state.cookies.bilibili_logged_in === 'boolean'
                    ? state.cookies.bilibili_logged_in
                    : null;
                const labeled = domains.map((d) => {
                    if ((d === 'bilibili.com' || d.endsWith('.bilibili.com')) && biliLoggedIn !== null) {
                        return `${d} (${biliLoggedIn ? 'SESSDATA' : 'guest'})`;
                    }
                    return d;
                });
                statusText.textContent = t('cookiesStatusActive', { domains: labeled.join(', ') });
            } else if (configured) {
                statusText.textContent = t('cookiesUploadOk');
            } else {
                statusText.textContent = t('cookiesStatusNone');
            }
        }

        const delBtn = $('cookiesDeleteBtn');
        if (delBtn) delBtn.disabled = !configured;
    }

    async function refreshCookiesStatus() {
        try {
            const data = await apiJson('/api/cookies/status');
            state.cookies = {
                configured: Boolean(data.configured),
                domains: data.domains || [],
                bilibili_logged_in: data.bilibili_logged_in,
            };
            renderCookiesUI();
        } catch (_) {}
    }

    async function uploadCookies() {
        const alertEl = $('cookiesAlert');
        showInlineAlert(alertEl, '');
        const file = state.files.cookies || ($('cookiesFileInput') && $('cookiesFileInput').files[0]);
        if (!file) {
            showInlineAlert(alertEl, t('cookiesInvalid'), 'error');
            return;
        }
        const fd = new FormData();
        fd.append('file', file);
        try {
            const data = await apiJson('/api/cookies/upload', { method: 'POST', body: fd });
            state.cookies = {
                configured: true,
                domains: data.domains || [],
                bilibili_logged_in: data.bilibili_logged_in,
            };
            renderCookiesUI();
            showInlineAlert(alertEl, t('cookiesUploadOk'), 'success');
        } catch (err) {
            showInlineAlert(alertEl, err.message, 'error');
        }
    }

    async function deleteCookies() {
        const alertEl = $('cookiesAlert');
        showInlineAlert(alertEl, '');
        try {
            await apiJson('/api/cookies', { method: 'DELETE' });
            state.cookies = { configured: false, domains: [] };
            state.files.cookies = null;
            if ($('cookiesFileInput')) $('cookiesFileInput').value = '';
            if ($('cookiesFileName')) $('cookiesFileName').textContent = t('noFileChosen');
            renderCookiesUI();
            showInlineAlert(alertEl, t('cookiesDeleted'), 'success');
        } catch (err) {
            showInlineAlert(alertEl, err.message, 'error');
        }
    }

    // --- EVENT WIRING ---
    function bindEvents() {
        // Sidebar nav
        document.querySelectorAll('.sidebar-nav .nav-item').forEach((btn) => {
            btn.addEventListener('click', () => {
                if (btn.dataset.view) switchView(btn.dataset.view);
            });
        });

        if ($('sidebarToggleBtn')) $('sidebarToggleBtn').addEventListener('click', toggleSidebar);
        if ($('settingsBtn')) $('settingsBtn').addEventListener('click', () => openModal('settingsModal'));
        if ($('sidebarCookiesPill')) $('sidebarCookiesPill').addEventListener('click', () => openModal('settingsModal'));
        if ($('communityBtn')) $('communityBtn').addEventListener('click', () => openModal('communityModal'));

        // Modal closes
        document.querySelectorAll('[data-close-modal]').forEach((btn) => {
            btn.addEventListener('click', () => closeModal(btn.getAttribute('data-close-modal')));
        });
        document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
            backdrop.addEventListener('click', (e) => {
                if (e.target === backdrop) backdrop.classList.add('hidden');
            });
        });

        // Header quick theme / lang / auto-download
        if ($('quickThemeBtn')) {
            $('quickThemeBtn').addEventListener('click', () => {
                const next = state.settings.theme === 'dark' ? 'light' : 'dark';
                applyTheme(next);
                saveDesktopSettings({ theme: next });
            });
        }
        if ($('quickLangBtn')) {
            $('quickLangBtn').addEventListener('click', () => {
                const next = state.settings.lang === 'zh' ? 'en' : 'zh';
                applyLanguage(next);
                saveDesktopSettings({ lang: next });
            });
        }
        if ($('autoDownloadSelect')) {
            $('autoDownloadSelect').addEventListener('change', (e) => {
                applyAutoDownload(e.target.value);
                saveDesktopSettings({ auto_download: e.target.value });
            });
        }

        // Settings modal controls
        if ($('themeLightBtn')) $('themeLightBtn').addEventListener('click', () => { applyTheme('light'); saveDesktopSettings({ theme: 'light' }); });
        if ($('themeDarkBtn')) $('themeDarkBtn').addEventListener('click', () => { applyTheme('dark'); saveDesktopSettings({ theme: 'dark' }); });
        if ($('langZhBtn')) $('langZhBtn').addEventListener('click', () => { applyLanguage('zh'); saveDesktopSettings({ lang: 'zh' }); });
        if ($('langEnBtn')) $('langEnBtn').addEventListener('click', () => { applyLanguage('en'); saveDesktopSettings({ lang: 'en' }); });
        if ($('settingsAutoDlSelect')) {
            $('settingsAutoDlSelect').addEventListener('change', (e) => {
                applyAutoDownload(e.target.value);
                saveDesktopSettings({ auto_download: e.target.value });
            });
        }
        if ($('settingsChooseFolderBtn')) $('settingsChooseFolderBtn').addEventListener('click', chooseFolder);
        if ($('footerChangeFolderBtn')) $('footerChangeFolderBtn').addEventListener('click', chooseFolder);
        if ($('footerOpenFolderBtn')) $('footerOpenFolderBtn').addEventListener('click', () => openFolder());

        // Download panel
        if ($('dlPasteBtn')) {
            $('dlPasteBtn').addEventListener('click', async () => {
                try {
                    const text = await navigator.clipboard.readText();
                    const ta = $('dlUrlInput');
                    if (ta && text) {
                        ta.value = ta.value.trim() ? `${ta.value.trim()}\n${text}` : text;
                        ta.focus();
                    }
                } catch (_) {}
            });
        }
        if ($('dlClearBtn')) {
            $('dlClearBtn').addEventListener('click', () => {
                if ($('dlUrlInput')) $('dlUrlInput').value = '';
                showInlineAlert($('dlErrorBanner'), '');
            });
        }
        if ($('dlParseBtn')) $('dlParseBtn').addEventListener('click', handleParseUrls);
        if ($('dlUrlInput')) {
            $('dlUrlInput').addEventListener('keydown', (e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                    e.preventDefault();
                    handleParseUrls();
                }
            });
        }
        if ($('dlSelectAll')) {
            $('dlSelectAll').addEventListener('change', (e) => {
                const checked = e.target.checked;
                state.queue.forEach((q) => { q.selected = checked; });
                renderQueue();
            });
        }
        if ($('dlBatchFormatSelect')) {
            $('dlBatchFormatSelect').addEventListener('change', (e) => {
                const fmt = e.target.value;
                if (fmt === 'keep') return;
                state.queue.forEach((q) => {
                    if (q.selected && !['downloading', 'merging', 'queued'].includes(q.status)) {
                        q.selectedFormat = applyBatchFormatChoice(q, fmt);
                    }
                });
                renderQueue();
            });
        }
        if ($('dlClearCompletedBtn')) {
            $('dlClearCompletedBtn').addEventListener('click', () => {
                state.queue = state.queue.filter((q) => q.status !== 'completed' && q.status !== 'cancelled');
                renderQueue();
            });
        }
        if ($('dlDownloadAllBtn')) $('dlDownloadAllBtn').addEventListener('click', () => startBatchDownload());

        // Queue table delegated events
        if ($('dlQueueBody')) {
            $('dlQueueBody').addEventListener('change', (e) => {
                const cb = e.target.closest('.row-checkbox');
                if (cb) {
                    const item = state.queue.find((q) => q.id === cb.dataset.id);
                    if (item) {
                        item.selected = cb.checked;
                        renderQueue();
                    }
                    return;
                }
                const sel = e.target.closest('.type-select');
                if (sel && sel.dataset.formatId) {
                    const item = state.queue.find((q) => q.id === sel.dataset.formatId);
                    if (item) item.selectedFormat = sel.value;
                }
            });

            $('dlQueueBody').addEventListener('click', (e) => {
                const btn = e.target.closest('[data-row-act]');
                if (!btn) return;
                const act = btn.dataset.rowAct;
                const item = state.queue.find((q) => q.id === btn.dataset.id);
                if (!item) return;

                if (act === 'download') startSingleDownload(item);
                else if (act === 'stop') cancelOrRemoveItem(item, false);
                else if (act === 'remove') cancelOrRemoveItem(item, true);
                else if (act === 'open-folder') openFolder(item.outputPath || state.settings.save_dir);
                else if (act === 'more') {
                    e.stopPropagation();
                    if (state.activeMenuRowId === item.id) closeRowMoreMenu();
                    else openRowMoreMenu(item.id, btn);
                }
            });
        }

        // Row more menu
        if ($('rowMoreMenu')) {
            $('rowMoreMenu').addEventListener('click', async (e) => {
                const btn = e.target.closest('[data-row-menu]');
                if (!btn) return;
                const act = btn.dataset.rowMenu;
                const item = state.queue.find((q) => q.id === state.activeMenuRowId);
                closeRowMoreMenu();
                if (!item) return;

                if (act === 'copy') {
                    try {
                        await navigator.clipboard.writeText(item.url);
                        showToast(t('toastCopiedUrl'));
                    } catch (_) {}
                } else if (act === 'reparse') {
                    if ($('dlUrlInput')) $('dlUrlInput').value = item.url;
                    handleParseUrls();
                } else if (act === 'transcribe') {
                    if ($('subUrlInput')) $('subUrlInput').value = item.url;
                    switchView('transcribe');
                    extractSubtitles();
                } else if (act === 'convert') {
                    if ($('mp3UrlInput')) $('mp3UrlInput').value = item.url;
                    switchView('convert');
                } else if (act === 'remove') {
                    cancelOrRemoveItem(item, true);
                }
            });
        }

        // Channel panel
        if ($('chExtractBtn')) $('chExtractBtn').addEventListener('click', extractChannel);
        if ($('chUrlInput')) {
            $('chUrlInput').addEventListener('keydown', (e) => {
                if (e.key === 'Enter') extractChannel();
            });
        }
        if ($('chSelectAll')) {
            $('chSelectAll').addEventListener('change', (e) => {
                state.channelItems.forEach((c) => { c.selected = e.target.checked; });
                renderChannelTable();
            });
        }
        if ($('chAddQueueBtn')) $('chAddQueueBtn').addEventListener('click', () => sendChannelItemsToQueue(false));
        if ($('chDownloadSelectedBtn')) $('chDownloadSelectedBtn').addEventListener('click', () => sendChannelItemsToQueue(true));
        if ($('chTableBody')) {
            $('chTableBody').addEventListener('change', (e) => {
                const cb = e.target.closest('.ch-checkbox');
                if (cb) {
                    const item = state.channelItems.find((c) => c.id === cb.dataset.id);
                    if (item) { item.selected = cb.checked; renderChannelTable(); }
                    return;
                }
                const sel = e.target.closest('.ch-format-select');
                if (sel) {
                    const item = state.channelItems.find((c) => c.id === sel.dataset.id);
                    if (item) item.selectedFormat = sel.value;
                }
            });
            $('chTableBody').addEventListener('click', (e) => {
                const btn = e.target.closest('[data-ch-dl]');
                if (!btn) return;
                const item = state.channelItems.find((c) => c.id === btn.dataset.chDl);
                if (!item) return;
                const cloned = { ...item, id: `ch_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`, selected: true };
                state.queue.unshift(cloned);
                renderQueue();
                switchView('download');
                startSingleDownload(cloned);
            });
        }

        // Transcribe panel
        if ($('subExtractBtn')) $('subExtractBtn').addEventListener('click', extractSubtitles);
        if ($('subUrlInput')) {
            $('subUrlInput').addEventListener('keydown', (e) => {
                if (e.key === 'Enter') extractSubtitles();
            });
        }
        if ($('subTrackSelect')) $('subTrackSelect').addEventListener('change', loadSelectedSubtitleTrack);
        [$('subModeTranscriptBtn'), $('subModeTimestampedBtn'), $('subModeCuesBtn')].forEach((btn) => {
            if (!btn) return;
            btn.addEventListener('click', () => {
                state.subtitles.mode = btn.dataset.mode || 'transcript';
                renderSubtitleContent();
            });
        });
        if ($('subOpenCookiesBtn')) $('subOpenCookiesBtn').addEventListener('click', () => openModal('settingsModal'));
        if ($('subLocalWhisperToggle')) {
            $('subLocalWhisperToggle').addEventListener('click', () => {
                setLocalGuideOpen(!state.subtitles.localGuideOpen);
            });
        }
        if ($('subOsMacBtn')) {
            $('subOsMacBtn').addEventListener('click', () => {
                state.subtitles.localGuideOsPinned = true;
                setLocalGuideOs('macos');
            });
        }
        if ($('subOsWinBtn')) {
            $('subOsWinBtn').addEventListener('click', () => {
                state.subtitles.localGuideOsPinned = true;
                setLocalGuideOs('windows');
            });
        }
        if ($('subCopyMacCmdBtn')) {
            $('subCopyMacCmdBtn').addEventListener('click', async () => {
                const cmd = $('subMacCmdText') ? $('subMacCmdText').textContent.trim() : 'brew install whisper-cpp';
                try {
                    await navigator.clipboard.writeText(cmd);
                    showToast(`${t('subLocalCmdCopied')}${cmd}`);
                } catch (err) {
                    showToast(err.message || 'Copy failed');
                }
            });
        }
        if ($('subOpenWhisperDirBtn')) {
            $('subOpenWhisperDirBtn').addEventListener('click', async () => {
                try {
                    await apiJson('/api/desktop/open-whisper-folder', { method: 'POST' });
                } catch (err) {
                    showToast(err.message);
                }
            });
        }
        if ($('subAsrEngineSelect')) {
            $('subAsrEngineSelect').addEventListener('change', () => {
                try {
                    localStorage.setItem('snapclone_asr_engine', $('subAsrEngineSelect').value);
                } catch (_) {}
                syncAsrCloudHighlight();
            });
        }
        if ($('subWhisperModelCards')) {
            $('subWhisperModelCards').addEventListener('click', async (e) => {
                const dlBtn = e.target.closest('[data-model-dl]');
                if (dlBtn) {
                    const modelId = dlBtn.dataset.modelDl;
                    const mirror = $('subWhisperMirrorSelect') ? $('subWhisperMirrorSelect').value : 'auto';
                    try {
                        const resp = await apiJson('/api/subtitles/whisper-models/download', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ model_id: modelId, mirror }),
                        });
                        if (resp.job) {
                            state.subtitles.whisperDlJobs[modelId] = resp.job;
                        }
                        if (resp.asr) {
                            applyAsrInfoToUi(resp.asr);
                        } else {
                            renderWhisperModelCards(state.subtitles.asrInfo, state.subtitles.whisperDlJobs);
                        }
                        if (resp.status === 'already_installed') {
                            showToast(t('subModelDlDoneToast', { model: modelId }));
                        } else {
                            refreshWhisperDownloadStatus();
                        }
                    } catch (err) {
                        showToast(err.message);
                    }
                    return;
                }
                const cancelBtn = e.target.closest('[data-model-cancel]');
                if (cancelBtn) {
                    const modelId = cancelBtn.dataset.modelCancel;
                    try {
                        await apiJson('/api/subtitles/whisper-models/cancel', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ model_id: modelId }),
                        });
                        await refreshWhisperDownloadStatus();
                    } catch (err) {
                        showToast(err.message);
                    }
                }
            });
        }
        if ($('subRecheckAsrBtn')) {
            $('subRecheckAsrBtn').addEventListener('click', async () => {
                try {
                    const fresh = await apiJson('/api/subtitles/asr-status');
                    applyAsrInfoToUi(fresh);
                    if (fresh.asr_available) {
                        const readyMsg = t('subLocalRecheckReady').replace('{label}', fresh.asr_label || fresh.asr_engine || 'Whisper');
                        if ($('subHintText')) $('subHintText').textContent = readyMsg;
                        showToast(readyMsg);
                    } else {
                        showToast(t('subLocalRecheckStillMissing'));
                    }
                } catch (err) {
                    showToast(err.message);
                }
            });
        }
        if ($('subAiFallbackRow')) $('subAiFallbackRow').addEventListener('submit', (e) => e.preventDefault());
        const groqKeyField = $('subGroqKeyInput');
        if (groqKeyField) {
            try {
                const saved = localStorage.getItem('snapclone_groq_key');
                if (saved) groqKeyField.value = saved;
            } catch (_) {}
            groqKeyField.addEventListener('input', () => {
                groqKeyField.classList.remove('is-needs-key');
                try {
                    const v = groqKeyField.value.trim();
                    if (v) localStorage.setItem('snapclone_groq_key', v);
                    else localStorage.removeItem('snapclone_groq_key');
                } catch (_) {}
            });
        }
        if ($('subAiTranscribeBtn')) {
            $('subAiTranscribeBtn').addEventListener('click', async () => {
                const url = $('subUrlInput') ? $('subUrlInput').value.trim() : '';
                if (!url) {
                    showInlineAlert($('subErrorBanner'), t('errInvalidUrl'), 'error');
                    return;
                }
                const groqKey = groqKeyField ? groqKeyField.value.trim() : '';
                const selVal = $('subAsrEngineSelect') ? $('subAsrEngineSelect').value : '';
                const isCloudSelected = !selVal || selVal === 'groq';
                const hasGroqEnv = Boolean(state.subtitles.asrInfo && state.subtitles.asrInfo.asr_engine === 'groq');
                if (isCloudSelected && !groqKey && !hasGroqEnv) {
                    if ($('subHintText')) $('subHintText').textContent = t('subAiNeedKeyPrompt');
                    if (groqKeyField) {
                        groqKeyField.classList.remove('hidden');
                        groqKeyField.classList.add('is-needs-key');
                        groqKeyField.focus();
                    }
                    if ($('subGroqGuide')) $('subGroqGuide').classList.remove('hidden');
                    return;
                }
                const payload = { url, lang: 'auto', groq_api_key: null, asr_mode: isCloudSelected ? 'groq' : 'local' };
                if (isCloudSelected) {
                    payload.groq_api_key = groqKey || null;
                } else if (selVal.startsWith('local:')) {
                    payload.whisper_model_id = selVal.slice('local:'.length);
                }
                setButtonBusy($('subAiTranscribeBtn'), $('subAiSpinner'), $('subAiTranscribeLabel'), true, 'subAiTranscribing', 'subAiTranscribeBtn');
                try {
                    const data = await apiJson('/api/subtitles/transcribe', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify(payload),
                    });
                    state.subtitles.title = data.title || state.subtitles.title || 'subtitles';
                    state.subtitles.tracks = data.track ? [data.track] : [];
                    state.subtitles.content = data.content || { cues: [], plain_text: '', srt_text: '', vtt_text: '' };
                    const sel = $('subTrackSelect');
                    if (sel) {
                        sel.innerHTML = '';
                        state.subtitles.tracks.forEach((tr) => {
                            const opt = document.createElement('option');
                            opt.value = tr.url;
                            opt.dataset.ext = tr.ext || 'vtt';
                            opt.textContent = `${tr.label} (${t('subAutoTag')})`;
                            opt.selected = true;
                            sel.appendChild(opt);
                        });
                        sel.classList.toggle('hidden', state.subtitles.tracks.length === 0);
                    }
                    updateSubtitleDownloadLinks();
                    renderSubtitleContent();
                    if ($('subHintBanner') && $('subHintText')) {
                        $('subHintBanner').classList.remove('inline-alert-warn');
                        $('subHintBanner').classList.add('inline-alert-success');
                        $('subHintText').textContent = t('subAiDoneHint').replace('{engine}', data.engine_label || data.engine || 'AI');
                        if ($('subAiFallbackRow')) $('subAiFallbackRow').classList.add('hidden');
                        if ($('subGroqGuide')) $('subGroqGuide').classList.add('hidden');
                        setLocalGuideOpen(false);
                        if ($('subOpenCookiesBtn')) $('subOpenCookiesBtn').classList.add('hidden');
                    }
                } catch (err) {
                    showInlineAlert($('subErrorBanner'), err.message, 'error');
                } finally {
                    setButtonBusy($('subAiTranscribeBtn'), $('subAiSpinner'), $('subAiTranscribeLabel'), false, 'subAiTranscribing', 'subAiTranscribeBtn');
                }
            });
        }
        if ($('subCopyBtn')) {
            $('subCopyBtn').addEventListener('click', async () => {
                const cleanCues = getCleanSubtitleCues();
                const paragraphs = groupSubtitleParagraphs(cleanCues);
                let textToCopy = '';
                if (state.subtitles.mode === 'cues' && cleanCues.length) {
                    textToCopy = cleanCues.map((c) => `[${formatCueTimestamp(c.startSec)}] ${c.text}`).join('\n');
                } else if (state.subtitles.mode === 'timestamped' && paragraphs.length) {
                    textToCopy = paragraphs.map((p) => `[${formatCueTimestamp(p.startSec)}] ${p.text}`).join('\n\n');
                } else if (paragraphs.length) {
                    textToCopy = paragraphs.map((p) => p.text).join('\n\n');
                } else {
                    textToCopy = state.subtitles.content.plain_text || state.subtitles.content.srt_text || '';
                }
                if (!textToCopy) return;
                try {
                    await navigator.clipboard.writeText(textToCopy);
                    const lbl = $('subCopyLabel');
                    if (lbl) lbl.textContent = t('subCopiedBtn');
                    setTimeout(() => { if (lbl) lbl.textContent = t('subCopyBtn'); }, 1500);
                } catch (_) {}
            });
        }
        if ($('subDlMenuToggle') && $('subDlMenu')) {
            $('subDlMenuToggle').addEventListener('click', (e) => {
                e.stopPropagation();
                const isHidden = $('subDlMenu').classList.toggle('hidden');
                $('subDlMenuToggle').setAttribute('aria-expanded', String(!isHidden));
            });
            [$('subDlSrtOpt'), $('subDlVttOpt'), $('subDlTxtOpt')].forEach((optEl) => {
                if (!optEl) return;
                optEl.addEventListener('click', () => {
                    state.subtitles.downloadFmt = optEl.dataset.fmt || 'srt';
                    updateSubtitleDownloadLinks();
                    $('subDlMenu').classList.add('hidden');
                });
            });
        }

        // Convert & Merge & Cookies dropzones
        bindDropzone('mp3Dropzone', 'mp3FileInput', 'mp3', 'mp3FileName');
        bindDropzone('mergeVideoDropzone', 'mergeVideoInput', 'mergeVideo', 'mergeVideoName');
        bindDropzone('mergeAudioDropzone', 'mergeAudioInput', 'mergeAudio', 'mergeAudioName');
        bindDropzone('cookiesDropzone', 'cookiesFileInput', 'cookies', 'cookiesFileName');

        if ($('mp3ConvertBtn')) $('mp3ConvertBtn').addEventListener('click', convertLocalToMp3);
        if ($('mp3UrlExtractBtn')) $('mp3UrlExtractBtn').addEventListener('click', extractMp3FromUrl);
        if ($('mergeSubmitBtn')) $('mergeSubmitBtn').addEventListener('click', submitMerge);
        if ($('mergeOpenFolderBtn')) $('mergeOpenFolderBtn').addEventListener('click', () => openFolder(lastMergedPath || state.settings.save_dir));
        if ($('cookiesUploadBtn')) $('cookiesUploadBtn').addEventListener('click', uploadCookies);
        if ($('cookiesDeleteBtn')) $('cookiesDeleteBtn').addEventListener('click', deleteCookies);

        // Global outside-click & Escape handling
        document.addEventListener('click', (e) => {
            if ($('rowMoreMenu') && !$('rowMoreMenu').contains(e.target)) {
                closeRowMoreMenu();
            }
            if ($('subDlSplit') && !$('subDlSplit').contains(e.target) && $('subDlMenu')) {
                $('subDlMenu').classList.add('hidden');
            }
        });

        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                closeRowMoreMenu();
                closeModal('settingsModal');
                closeModal('communityModal');
            }
        });
    }

    async function loadExistingTasks() {
        try {
            const data = await apiJson('/api/desktop/tasks');
            const tasks = Array.isArray(data.tasks) ? data.tasks : [];
            if (!tasks.length) return;
            tasks.forEach((task) => {
                const tid = String(task.task_id || task.id || '');
                if (!tid || state.queue.some((q) => q.taskId === tid)) return;
                const item = normalizeParsedItem({
                    id: tid,
                    task_id: tid,
                    url: task.url,
                    title: task.title || task.filename || task.url,
                    source_type: task.source_type || 'video',
                    thumbnail: task.thumbnail || '',
                    formats: [{ id: task.format_id || 'best', label: task.format_id || 'Best' }],
                    default_format: task.format_id || 'best',
                }, 0);
                applyTaskSnapshot(item, task);
                state.queue.push(item);
            });
            renderQueue();
            if (state.queue.some((q) => ['queued', 'downloading', 'merging'].includes(q.status))) {
                ensurePolling();
            }
        } catch (_) {}
    }

    // --- INIT ---
    document.addEventListener('DOMContentLoaded', async () => {
        bindEvents();
        renderQueue();
        await Promise.all([loadDesktopSettings(), refreshCookiesStatus(), loadExistingTasks()]);
    });
})();
