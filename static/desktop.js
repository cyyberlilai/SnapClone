/* SnapClone Desktop Application Logic */
(function () {
    'use strict';

    // --- STATE ---
    const state = {
        activeView: 'download',
        activeToolboxTab: 'convert',
        activeSettingsTab: 'general',
        sidebarCollapsed: false,
        settings: {
            save_dir: '~/Downloads',
            auto_download: 'on',
            default_format: 'keep',
            theme: 'light',
            lang: 'en',
            max_concurrent: 3,
            proxy_url: '',
            desktop_notify: 'on',
            ffmpeg_ready: true,
        },
        cookies: {
            configured: false,
            domains: [],
        },
        queue: [], // Download queue items
        channelItems: [],
        channelSearchQuery: '',
        channelExtractToken: 0,
        completedHistoryByUrl: new Map(),
        autoDlTouchedByUser: false,
        defaultFmtTouchedByUser: false,
        themeTouchedByUser: false,
        pollTimer: null,
        activeMenuRowId: null,
        clipboardWatch: false,
        clipboardTimer: null,
        lastClipboardText: '',
        pendingCollection: null,
        dismissedCollectionUrls: new Set(),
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
            convertQueue: [],
            convertBusy: false,
            mergeVideo: null,
            mergeAudio: null,
            cookies: null,
        },
        update: {
            enabled: true,
            current_version: '1.0.0',
            github_repo: 'cyyberlilai/SnapClone',
            status: 'idle',
            ready: false,
            available: false,
            can_auto_restart: false,
            install_mode: 'none',
            release_name: '',
            release_notes: '',
            release_url: '',
            progress: 0,
            active_tasks: 0,
            applying: false,
            pollTimer: null,
        },
        diagnostics: null,
        engineConnectionError: false,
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

    function showToast(message, kind) {
        const container = $('toastContainer');
        if (!container || !message) return;
        const el = document.createElement('div');
        el.className = 'toast';
        if (kind === 'success') el.classList.add('toast-success');
        else if (kind === 'error') el.classList.add('toast-error');
        else el.classList.add('toast-info');

        const dot = document.createElement('span');
        dot.className = 'toast-dot';
        dot.setAttribute('aria-hidden', 'true');

        const text = document.createElement('span');
        text.className = 'toast-text';
        text.textContent = message;

        el.appendChild(dot);
        el.appendChild(text);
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
        el.textContent = '';
        const span = document.createElement('span');
        span.textContent = message;
        el.appendChild(span);
        el.classList.remove('hidden');
    }

    async function apiJson(url, options) {
        const resp = await fetch(url, options);
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok || data.success === false) {
            const msg = data.error || data.detail || data.message || `HTTP ${resp.status}`;
            const err = new Error(msg);
            err.status = data.status_code || resp.status;
            throw err;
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
    function getStoredDesktopTheme() {
        try {
            const saved = localStorage.getItem('snapclone_desktop_theme');
            return (saved === 'dark' || saved === 'light') ? saved : '';
        } catch (_) {
            return '';
        }
    }

    function resolveFallbackDesktopTheme() {
        const stored = getStoredDesktopTheme();
        if (stored) return stored;
        const prefersDark = Boolean(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
        return prefersDark ? 'dark' : 'light';
    }

    function applyTheme(theme, options = {}) {
        const isDark = theme === 'dark';
        const persistLocal = options.persistLocal !== false;
        state.settings.theme = isDark ? 'dark' : 'light';
        document.documentElement.classList.toggle('dark-mode', isDark);
        if (persistLocal) {
            try {
                localStorage.setItem('snapclone_desktop_theme', state.settings.theme);
            } catch (_) {}
        }

        const themeColorMeta = document.querySelector('meta[name="theme-color"]');
        if (themeColorMeta) {
            themeColorMeta.setAttribute('content', isDark ? '#09090b' : '#fcfcfb');
        }

        const lightBtn = $('themeLightBtn');
        const darkBtn = $('themeDarkBtn');
        if (lightBtn) {
            lightBtn.classList.toggle('is-active', !isDark);
            lightBtn.setAttribute('aria-pressed', String(!isDark));
        }
        if (darkBtn) {
            darkBtn.classList.toggle('is-active', isDark);
            darkBtn.setAttribute('aria-pressed', String(isDark));
        }
    }

    function applyLanguage(lang) {
        const normalized = typeof window.normalizeDesktopLang === 'function'
            ? window.normalizeDesktopLang(lang)
            : (String(lang).toLowerCase().startsWith('zh') ? 'zh' : 'en');
        state.settings.lang = normalized;
        if (typeof window.applyDesktopI18n === 'function') {
            window.applyDesktopI18n(normalized);
        }

        const zhBtn = $('langZhBtn');
        const enBtn = $('langEnBtn');
        if (zhBtn) zhBtn.classList.toggle('is-active', normalized === 'zh');
        if (enBtn) enBtn.classList.toggle('is-active', normalized === 'en');

        updateParseButtonLabel();
        renderDownloadModeStatus();
        renderAboutEngineStatus();
        renderFooterEngineStatus();
        if (state.pendingCollection) showCollectionBanner(state.pendingCollection);
        renderQueue();
        renderChannelTable();
        renderCookiesUI();
        renderConvertQueue();
        refreshSubtitleLabels();
        renderUpdateUI();
        renderDiagnosticsUI();
        syncSidebarToggleUI();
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

    const VALID_DEFAULT_FORMATS = ['keep', 'best', 'height:1080', 'height:720', 'audio:mp3', 'cover:image'];
    const DEFAULT_FORMAT_LABEL_KEYS = {
        keep: 'defaultFormatAuto',
        best: 'batchFormatBest',
        'height:1080': 'batchFormat1080',
        'height:720': 'batchFormat720',
        'audio:mp3': 'batchFormatAudio',
        'cover:image': 'batchFormatImage',
    };

    function isAutoDownloadEnabled() {
        const sw = $('settingsAutoDlSwitch');
        if (sw) {
            state.settings.auto_download = sw.checked ? 'on' : 'off';
            return sw.checked;
        }
        return state.settings.auto_download !== 'off';
    }

    function getEffectiveDefaultFormat() {
        const modalSel = $('settingsDefaultFmtSelect');
        if (modalSel && VALID_DEFAULT_FORMATS.includes(modalSel.value)) {
            state.settings.default_format = modalSel.value;
        }
        return VALID_DEFAULT_FORMATS.includes(state.settings.default_format)
            ? state.settings.default_format
            : 'keep';
    }

    function renderDownloadModeStatus() {
        const textEl = $('dlModeStatusText');
        if (!textEl) return;
        const autoEnabled = state.settings.auto_download !== 'off';
        if (!autoEnabled) {
            textEl.textContent = t('dlModeManualLabel');
            return;
        }
        const fmt = VALID_DEFAULT_FORMATS.includes(state.settings.default_format)
            ? state.settings.default_format
            : 'keep';
        const fmtLabel = t(DEFAULT_FORMAT_LABEL_KEYS[fmt] || 'defaultFormatAuto');
        textEl.textContent = t('dlModeAutoLabel', { fmt: fmtLabel });
    }

    function renderAboutEngineStatus() {
        const el = $('aboutEngineStatus');
        if (!el) return;
        el.textContent = t(state.settings.ffmpeg_ready === false ? 'aboutEngineNoFfmpeg' : 'aboutEngineReady');
    }

    function canBatchUpdateItemFormat(item) {
        return Boolean(
            item
            && item.selected
            && !['downloading', 'merging', 'queued', 'completed'].includes(item.status)
        );
    }

    function applyAutoDownload(mode, fromUser) {
        const enabled = mode !== 'off' && mode !== false && mode !== 'false';
        if (fromUser) state.autoDlTouchedByUser = true;
        state.settings.auto_download = enabled ? 'on' : 'off';
        const modalSw = $('settingsAutoDlSwitch');
        if (modalSw) modalSw.checked = enabled;
        updateParseButtonLabel();
        renderDownloadModeStatus();
    }

    function applyDefaultFormat(fmt, fromUser, updateQueueRows) {
        const normalized = VALID_DEFAULT_FORMATS.includes(fmt) ? fmt : 'keep';
        if (fromUser) state.defaultFmtTouchedByUser = true;
        state.settings.default_format = normalized;
        const modalSel = $('settingsDefaultFmtSelect');
        if (modalSel) modalSel.value = normalized;
        renderDownloadModeStatus();
        if (updateQueueRows && normalized !== 'keep') {
            let touched = false;
            state.queue.forEach((q) => {
                if (canBatchUpdateItemFormat(q)) {
                    q.selectedFormat = applyBatchFormatChoice(q, normalized);
                    touched = true;
                }
            });
            if (touched) renderQueue();
        }
    }

    function applyDownloadsExtraSettings(s) {
        if (!s) return;
        const mc = Math.max(1, Math.min(6, Number(s.max_concurrent || 3)));
        state.settings.max_concurrent = mc;
        const mcSel = $('settingsMaxConcurrentSelect');
        if (mcSel) mcSel.value = String(mc);

        const px = typeof s.proxy_url === 'string' ? s.proxy_url : '';
        state.settings.proxy_url = px;
        const pxInput = $('settingsProxyInput');
        if (pxInput && document.activeElement !== pxInput) pxInput.value = px;

        const dn = s.desktop_notify !== 'off' && s.desktop_notify !== false;
        state.settings.desktop_notify = dn ? 'on' : 'off';
        const dnSw = $('settingsNotifySwitch');
        if (dnSw) dnSw.checked = dn;
    }

    function updateParseButtonLabel() {
        const isManual = state.settings.auto_download === 'off';
        const emptyDesc = $('emptyQueueDesc');
        if (emptyDesc) {
            const descKey = isManual ? 'emptyQueueDescManual' : 'emptyQueueDescAuto';
            emptyDesc.setAttribute('data-i18n', descKey);
            emptyDesc.textContent = t(descKey);
        }
        const label = $('dlParseBtnText');
        if (!label) return;
        const btn = $('dlParseBtn');
        if (btn && btn.disabled) return;
        const key = isManual ? 'parseBtn' : 'parseAndDlBtn';
        label.textContent = t(key);
    }

    async function loadDesktopSettings() {
        const storedLocalTheme = getStoredDesktopTheme();
        const initialTheme = resolveFallbackDesktopTheme();
        let initialLang = 'en';
        try {
            initialLang = localStorage.getItem('snapclone_desktop_lang') || (navigator.language && navigator.language.toLowerCase().startsWith('zh') ? 'zh' : 'en');
        } catch (_) {}

        applyTheme(initialTheme, { persistLocal: Boolean(storedLocalTheme) });

        try {
            const data = await apiJson('/api/desktop/settings');
            const s = data.settings || data;
            if (s.save_dir) applySaveDir(s.save_dir);
            if (s.auto_download && !state.autoDlTouchedByUser) applyAutoDownload(s.auto_download);
            if (!state.defaultFmtTouchedByUser) {
                const legacyMap = { cover: 'cover:image', audio: 'audio:mp3', video: 'best', all: 'keep', off: 'keep' };
                const resolvedFmt = VALID_DEFAULT_FORMATS.includes(s.default_format)
                    ? s.default_format
                    : (legacyMap[s.auto_download] || 'keep');
                applyDefaultFormat(resolvedFmt);
            }
            if (typeof s.ffmpeg_ready === 'boolean') {
                state.settings.ffmpeg_ready = s.ffmpeg_ready;
                state.engineConnectionError = false;
                renderAboutEngineStatus();
                renderFooterEngineStatus();
            }
            applyDownloadsExtraSettings(s);
            state.settings.theme_explicit = Boolean(s.theme_explicit);
            if (!state.themeTouchedByUser) {
                if (storedLocalTheme) {
                    applyTheme(storedLocalTheme, { persistLocal: true });
                    if (s.theme !== storedLocalTheme || !s.theme_explicit) {
                        saveDesktopSettings({ theme: storedLocalTheme });
                    }
                } else if (s.theme_explicit && (s.theme === 'dark' || s.theme === 'light')) {
                    applyTheme(s.theme, { persistLocal: true });
                } else {
                    applyTheme(initialTheme, { persistLocal: false });
                }
            }
            applyLanguage(s.lang || initialLang);
        } catch (_) {
            state.engineConnectionError = true;
            renderFooterEngineStatus();
            if (!state.themeTouchedByUser) {
                applyTheme(initialTheme, { persistLocal: Boolean(storedLocalTheme) });
            }
            applyLanguage(initialLang);
        }
    }

    async function saveDesktopSettings(patch) {
        const payload = (patch && typeof patch === 'object') ? patch : state.settings;
        Object.assign(state.settings, payload);
        try {
            const data = await apiJson('/api/desktop/settings', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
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
                showToast(data.save_dir, 'success');
            }
        } catch (err) {
            showToast(t('errChooseFolder') + err.message, 'error');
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
            showToast(t('errOpenFolder') + err.message, 'error');
        }
    }

    // --- NAVIGATION & SIDEBAR ---
    function bindTablistKeyboardNav(tablistEl, btnSelector, onActivate) {
        if (!tablistEl) return;
        const isVertical = tablistEl.getAttribute('aria-orientation') === 'vertical';
        const nextKey = isVertical ? 'ArrowDown' : 'ArrowRight';
        const prevKey = isVertical ? 'ArrowUp' : 'ArrowLeft';
        tablistEl.addEventListener('keydown', (e) => {
            const tabs = Array.from(tablistEl.querySelectorAll(btnSelector)).filter((btn) => (
                !btn.disabled && window.getComputedStyle(btn).display !== 'none'
            ));
            if (tabs.length === 0) return;
            const currentIdx = tabs.indexOf(document.activeElement);
            if (currentIdx === -1) return;

            let nextIdx = -1;
            if (e.key === nextKey) {
                nextIdx = (currentIdx + 1) % tabs.length;
            } else if (e.key === prevKey) {
                nextIdx = (currentIdx - 1 + tabs.length) % tabs.length;
            } else if (e.key === 'Home') {
                nextIdx = 0;
            } else if (e.key === 'End') {
                nextIdx = tabs.length - 1;
            } else {
                return;
            }

            e.preventDefault();
            const targetTab = tabs[nextIdx];
            onActivate(targetTab);
            targetTab.focus();
        });
    }

    function switchToolboxTab(tabName) {
        const target = tabName === 'merge' ? 'merge' : 'convert';
        state.activeToolboxTab = target;
        document.querySelectorAll('[data-toolbox-tab]').forEach((btn) => {
            const active = btn.dataset.toolboxTab === target;
            btn.classList.toggle('is-active', active);
            btn.setAttribute('aria-selected', String(active));
            btn.setAttribute('tabindex', active ? '0' : '-1');
        });
        document.querySelectorAll('.toolbox-pane').forEach((pane) => {
            pane.classList.toggle('is-active', pane.id === `toolboxPane-${target}`);
        });
    }

    function switchView(viewName) {
        if (viewName === 'convert' || viewName === 'merge') {
            switchToolboxTab(viewName);
            viewName = 'toolbox';
        } else if (viewName === 'extension') {
            openSettingsModal('extension');
            return;
        }
        state.activeView = viewName;
        document.querySelectorAll('.sidebar-nav .nav-item').forEach((btn) => {
            const active = btn.dataset.view === viewName;
            btn.classList.toggle('is-active', active);
            btn.setAttribute('aria-selected', String(active));
            btn.setAttribute('tabindex', active ? '0' : '-1');
        });
        document.querySelectorAll('.view-panel').forEach((panel) => {
            panel.classList.toggle('is-active', panel.id === `view-${viewName}`);
        });
        if (viewName === 'channel' && state.channelItems.length) {
            renderChannelTable();
        }
        if (typeof closeMobileDrawer === 'function') {
            closeMobileDrawer();
        }
    }

    function openModal(modalId) {
        const el = $(modalId);
        if (el) el.classList.remove('hidden');
    }

    function closeModal(modalId) {
        const el = $(modalId);
        if (el) el.classList.add('hidden');
    }

    const VALID_SETTINGS_TABS = ['general', 'downloads', 'cookies', 'extension'];

    function switchSettingsTab(tabId) {
        const normalized = tabId === 'about' ? 'general' : tabId;
        const target = VALID_SETTINGS_TABS.includes(normalized) ? normalized : 'general';
        state.activeSettingsTab = target;
        document.querySelectorAll('.settings-tab-btn').forEach((btn) => {
            const active = btn.dataset.settingsTab === target;
            btn.classList.toggle('is-active', active);
            btn.setAttribute('aria-selected', String(active));
            btn.setAttribute('tabindex', active ? '0' : '-1');
        });
        document.querySelectorAll('.settings-tab-panel').forEach((panel) => {
            panel.classList.toggle('is-active', panel.id === `settingsTab-${target}`);
        });
        const body = document.querySelector('#settingsModal .modal-body');
        if (body) body.scrollTop = 0;
    }

    function openSettingsModal(tabId) {
        switchSettingsTab(tabId || 'general');
        openModal('settingsModal');
    }

    function syncSidebarToggleUI() {
        const collapsed = Boolean(state.sidebarCollapsed);
        const appEl = $('desktopApp');
        if (appEl) appEl.classList.toggle('is-sidebar-collapsed', collapsed);
        const toggleBtn = $('sidebarToggleBtn');
        const collapseIcon = $('sidebarIconCollapse');
        const expandIcon = $('sidebarIconExpand');
        if (collapseIcon) collapseIcon.classList.toggle('hidden', collapsed);
        if (expandIcon) expandIcon.classList.toggle('hidden', !collapsed);
        if (toggleBtn) {
            const label = t(collapsed ? 'expandSidebar' : 'collapseSidebar');
            toggleBtn.title = label;
            toggleBtn.setAttribute('aria-label', label);
            toggleBtn.setAttribute('aria-expanded', String(!collapsed));
        }
    }

    function isMobileDrawerViewport() {
        return typeof window !== 'undefined'
            && typeof window.matchMedia === 'function'
            && window.matchMedia('(max-width: 768px)').matches;
    }

    function setMobileDrawerOpen(open) {
        const sidebar = $('sidebar');
        const backdrop = $('mobileDrawerBackdrop');
        const openBtn = $('mobileDrawerOpenBtn');
        const isOpen = Boolean(open) && isMobileDrawerViewport();
        if (sidebar) sidebar.classList.toggle('is-mobile-open', isOpen);
        if (backdrop) backdrop.classList.toggle('hidden', !isOpen);
        if (openBtn) openBtn.setAttribute('aria-expanded', String(isOpen));
        if (isMobileDrawerViewport()) {
            const toggleBtn = $('sidebarToggleBtn');
            if (toggleBtn) {
                const label = t(isOpen ? 'closeNavDrawer' : 'openNavDrawer');
                toggleBtn.title = label;
                toggleBtn.setAttribute('aria-label', label);
                toggleBtn.setAttribute('aria-expanded', String(isOpen));
            }
        }
    }

    function closeMobileDrawer() {
        setMobileDrawerOpen(false);
    }

    function toggleSidebar() {
        if (isMobileDrawerViewport()) {
            const sidebar = $('sidebar');
            const currentlyOpen = Boolean(sidebar && sidebar.classList.contains('is-mobile-open'));
            setMobileDrawerOpen(!currentlyOpen);
            return;
        }
        state.sidebarCollapsed = !state.sidebarCollapsed;
        const sidebar = $('sidebar');
        if (sidebar) sidebar.classList.toggle('is-collapsed', state.sidebarCollapsed);
        syncSidebarToggleUI();
    }

    // --- PARSE ITEMS & QUEUE MANAGEMENT ---
    function normalizeParsedItem(raw, idx) {
        const url = raw.url || raw.webpage_url || '';
        const sourceType = normalizeSourceType(raw.source_type || raw.type);
        const formats = Array.isArray(raw.formats) && raw.formats.length
            ? raw.formats.map((f) => ({
                id: String(f.id ?? f.format_id ?? f.value ?? 'best'),
                label: String(f.label ?? f.name ?? f.id ?? 'Best'),
                labelZh: f.label_zh ? String(f.label_zh) : (f.labelZh ? String(f.labelZh) : ''),
                labelEn: f.label_en ? String(f.label_en) : (f.labelEn ? String(f.labelEn) : ''),
                ext: f.ext ? String(f.ext).toUpperCase() : '',
                sizeBytes: Number(f.size_bytes || f.filesize || 0),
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
            filesize: Number(raw.filesize || raw.estimated_bytes || 0),
            finalBytes: Number(raw.total_bytes || raw.downloaded_bytes || 0),
            fileExt: String(raw.file_ext || raw.format_ext || '').toUpperCase(),
            sourceType,
            thumbnail: raw.thumbnail || '',
            formats,
            selectedFormat,
            downloadedFormat: raw.status === 'completed' ? selectedFormat : '',
            subtitleTracks: Array.isArray(raw.subtitle_tracks) ? raw.subtitle_tracks : [],
            status: 'pending', // pending | queued | downloading | merging | completed | cancelled | error
            reparsing: false,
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
        if (sourceType === 'audio') {
            return [
                { id: 'audio:mp3', label: 'Audio MP3', labelZh: '音频 MP3', labelEn: 'Audio MP3' },
                { id: 'cover:image', label: 'Cover Image', labelZh: '封面图片', labelEn: 'Cover Image' },
            ];
        }
        if (sourceType === 'image') return [{ id: 'image:original', label: 'Original Image', labelZh: '原图', labelEn: 'Original Image' }];
        if (sourceType === 'live') {
            return [
                { id: 'best', label: 'Live Stream (MP4)', labelZh: '直播流 (MP4)', labelEn: 'Live Stream (MP4)' },
                { id: 'audio:mp3', label: 'Live Audio (MP3)', labelZh: '直播音频 (MP3)', labelEn: 'Live Audio (MP3)' },
                { id: 'cover:image', label: 'Cover Image', labelZh: '封面图片', labelEn: 'Cover Image' },
            ];
        }
        if (sourceType === 'subtitle') return [{ id: 'subtitle:srt', label: 'SRT Subtitle', labelZh: 'SRT 字幕', labelEn: 'SRT Subtitle' }];
        if (sourceType === 'file') return [{ id: 'file:original', label: 'Original File', labelZh: '原文件', labelEn: 'Original File' }];
        return [
            { id: 'best', label: 'Best Quality (MP4)', labelZh: '最高画质 (MP4)', labelEn: 'Best Quality (MP4)' },
            { id: 'height:1080', label: '1080P MP4' },
            { id: 'height:720', label: '720P MP4' },
            { id: 'audio:mp3', label: 'Audio MP3', labelZh: '音频 MP3', labelEn: 'Audio MP3' },
            { id: 'cover:image', label: 'Cover Image', labelZh: '封面图片', labelEn: 'Cover Image' },
        ];
    }

    function localizeFormatLabel(fmt, item) {
        if (!fmt) return '';
        const isZh = state.settings.lang === 'zh';
        const id = String(fmt.id || '');
        const sourceType = (item && item.sourceType) || 'video';
        if (id.startsWith('height:') && String(fmt.label || '') === id) {
            const parts = id.split(':');
            const h = Number(parts[1] || 0);
            const ext = (parts[2] || 'mp4').toUpperCase();
            const resLabel = h >= 4320 ? '8K' : (h >= 2160 ? '4K' : (h >= 1440 ? '2K' : `${h}P`));
            return ext === 'WEBM' ? `${resLabel}-WEBM` : `${resLabel} ${ext}`;
        }

        if (isZh) {
            if (fmt.labelZh) return fmt.labelZh;
            if (id === 'best' || id === 'best_mp4') {
                return sourceType === 'live' ? '直播流 (MP4)' : '最高画质 (MP4)';
            }
            if (id === 'audio:mp3' || id === 'audio') {
                return sourceType === 'live' ? '直播音频 (MP3)' : '音频 MP3';
            }
            if (id === 'audio:m4a') return 'M4A 音频';
            if (id === 'audio:best') return '原音质音频';
            if (id === 'cover:image' || id === 'cover') return '封面图片';
            if (id === 'image:original' || id === 'image') return '原图';
            if (id === 'file:original' || id === 'file') return '原文件';
            if (id === 'live') return '直播流';
            if (id === 'subtitle' || id === 'subtitle:srt') return 'SRT 字幕';
            if (id === 'subtitle:vtt') return 'VTT 字幕';
            if (id === 'subtitle:txt') return 'TXT 文稿';
            if (id.startsWith('subtitle:track:')) {
                const trackLang = id.split(':')[2] || '';
                const tr = (item && item.subtitleTracks || []).find((t) => t.lang === trackLang);
                if (tr && (tr.label_zh || tr.label)) {
                    return `字幕 · ${tr.label_zh || tr.label}`;
                }
            }
            const raw = String(fmt.label || '');
            if (raw.startsWith('Subtitle · ')) {
                return raw.replace(/^Subtitle · /, '字幕 · ').replace(/\s*·\s*Auto-Translate$/, ' · 自动翻译');
            }
            return raw;
        }

        if (fmt.labelEn) return fmt.labelEn;
        if (id === 'best' || id === 'best_mp4') {
            return sourceType === 'live' ? 'Live Stream (MP4)' : 'Best Quality (MP4)';
        }
        if (id === 'audio:mp3' || id === 'audio') {
            return sourceType === 'live' ? 'Live Audio (MP3)' : 'Audio MP3';
        }
        if (id === 'audio:m4a') return 'Audio M4A';
        if (id === 'audio:best') return 'Original Audio';
        if (id === 'cover:image' || id === 'cover') return 'Cover Image';
        if (id === 'image:original' || id === 'image') return 'Original Image';
        if (id === 'file:original' || id === 'file') return 'Original File';
        if (id === 'live') return 'Live Stream';
        if (id === 'subtitle:srt' || id === 'subtitle') return 'SRT Subtitle';
        if (id === 'subtitle:vtt') return 'VTT Subtitle';
        if (id === 'subtitle:txt') return 'TXT Transcript';
        if (id.startsWith('subtitle:track:')) {
            const trackLang = id.split(':')[2] || '';
            const tr = (item && item.subtitleTracks || []).find((t) => t.lang === trackLang);
            if (tr && (tr.label_en || tr.label)) {
                return `Subtitle · ${tr.label_en || tr.label}`;
            }
        }
        return String(fmt.label || '');
    }

    function isPlausibleHttpHostname(hostname) {
        const host = String(hostname || '').trim().toLowerCase();
        if (!host || host.startsWith('.') || host.endsWith('.') || host.includes('..')) return false;
        if (host === 'localhost') return true;
        if (/^\[[0-9a-f:]+\]$/i.test(host)) return true;
        if (/^(\d{1,3}\.){3}\d{1,3}$/.test(host)) {
            return host.split('.').every((oct) => Number(oct) >= 0 && Number(oct) <= 255);
        }
        if (!host.includes('.')) return false;
        const labels = host.split('.');
        if (labels.some((lbl) => !lbl || !/^[a-z0-9-]+$/i.test(lbl) || lbl.startsWith('-') || lbl.endsWith('-'))) {
            return false;
        }
        const tld = labels[labels.length - 1];
        return /^[a-z]{2,}$/i.test(tld) || /^xn--[a-z0-9-]+$/i.test(tld);
    }

    function normalizeAndValidateMediaUrl(rawInput) {
        const trimmed = String(rawInput || '').trim();
        if (!trimmed) return { valid: false, url: '' };
        let candidate = trimmed;
        if (/\s/.test(candidate)) {
            const embedded = candidate.match(/https?:\/\/[^\s"'<>]+/i);
            if (!embedded) return { valid: false, url: '' };
            candidate = embedded[0];
        } else if (/^[a-z][a-z0-9+.-]*:\/\//i.test(candidate)) {
            if (!/^https?:\/\//i.test(candidate)) return { valid: false, url: '' };
        } else if (/^(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)+(?::\d+)?(?:[/?#].*)?$/i.test(candidate)) {
            candidate = `https://${candidate}`;
        } else {
            return { valid: false, url: '' };
        }
        try {
            const parsed = new URL(candidate);
            if ((parsed.protocol !== 'http:' && parsed.protocol !== 'https:') || !isPlausibleHttpHostname(parsed.hostname)) {
                return { valid: false, url: '' };
            }
            return { valid: true, url: parsed.toString() };
        } catch (_) {
            return { valid: false, url: '' };
        }
    }

    function parseUrlLines(rawText) {
        return String(rawText || '')
            .split(/\r?\n/)
            .map((line) => line.trim())
            .filter(Boolean);
    }

    function extractHttpUrlsFromText(rawText) {
        const lines = String(rawText || '')
            .split(/\r?\n/)
            .map((line) => line.trim())
            .filter((line) => line && !line.startsWith('#'));
        const urls = [];
        const seen = new Set();
        lines.forEach((line) => {
            if (/^https?:\/\/\S+$/i.test(line)) {
                if (!seen.has(line)) {
                    seen.add(line);
                    urls.push(line);
                }
                return;
            }
            const matches = line.match(/https?:\/\/[^\s"'<>]+/gi) || [];
            matches.forEach((u) => {
                if (!seen.has(u)) {
                    seen.add(u);
                    urls.push(u);
                }
            });
        });
        return urls;
    }

    function appendUrlsToComposer(newUrls) {
        const ta = $('dlUrlInput');
        if (!ta || !Array.isArray(newUrls) || !newUrls.length) return 0;
        const existing = parseUrlLines(ta.value);
        const existingSet = new Set(existing);
        const toAdd = newUrls.filter((u) => u && !existingSet.has(u));
        if (!toAdd.length) return 0;
        ta.value = existing.length ? `${existing.join('\n')}\n${toAdd.join('\n')}` : toAdd.join('\n');
        detectCollectionPromptFromInput();
        return toAdd.length;
    }

    function detectCollectionCandidate(rawUrl) {
        const str = String(rawUrl || '').trim();
        if (!str || state.dismissedCollectionUrls.has(str)) return null;
        try {
            const u = new URL(str);
            const host = u.hostname.toLowerCase();
            const path = u.pathname.toLowerCase();
            if (host.includes('bilibili.com')) {
                if (u.searchParams.has('p')) {
                    return { url: str, kind: 'multip', total: 0 };
                }
                if (host.includes('space.bilibili.com') || path.includes('/bangumi/')) {
                    return { url: str, kind: 'playlist', total: 0 };
                }
            }
            const listId = u.searchParams.get('list') || '';
            if (listId && !listId.toUpperCase().startsWith('RD')) {
                return { url: str, kind: 'playlist', total: 0 };
            }
            if (
                path.includes('/playlist')
                || path.includes('/channel/')
                || path.includes('/videos')
                || /\/@[^/]+/.test(path)
            ) {
                return { url: str, kind: 'playlist', total: 0 };
            }
        } catch (_) {}
        return null;
    }

    function showCollectionBanner(candidate) {
        const banner = $('dlCollectionBanner');
        const textEl = $('dlCollectionBannerText');
        if (!banner || !textEl || !candidate) return;
        state.pendingCollection = candidate;
        if (candidate.total && candidate.total > 1) {
            textEl.textContent = t('collectionBannerMultiPCount', { total: candidate.total });
        } else if (candidate.kind === 'multip') {
            textEl.textContent = t('collectionBannerMultiP');
        } else {
            textEl.textContent = t('collectionBannerPlaylist');
        }
        banner.classList.remove('hidden');
    }

    function hideCollectionBanner() {
        const banner = $('dlCollectionBanner');
        if (banner) banner.classList.add('hidden');
        state.pendingCollection = null;
    }

    function detectCollectionPromptFromInput() {
        const ta = $('dlUrlInput');
        if (!ta) return;
        const urls = parseUrlLines(ta.value);
        for (const u of urls) {
            const candidate = detectCollectionCandidate(u);
            if (candidate) {
                showCollectionBanner(candidate);
                return;
            }
        }
        if (state.pendingCollection && !urls.includes(state.pendingCollection.url)) {
            hideCollectionBanner();
        }
    }

    async function importTxtFileIntoComposer(file) {
        if (!file) return;
        const name = String(file.name || '').toLowerCase();
        const type = String(file.type || '').toLowerCase();
        if (!name.endsWith('.txt') && type && !type.startsWith('text/')) {
            showToast(t('errTxtOnly'), 'error');
            return;
        }
        try {
            const text = await file.text();
            const urls = extractHttpUrlsFromText(text);
            if (!urls.length) {
                showToast(t('errTxtEmpty'), 'error');
                return;
            }
            const added = appendUrlsToComposer(urls);
            showToast(t('toastImportedTxtUrls', { count: added || urls.length, name: file.name || 'urls.txt' }), 'success');
        } catch (err) {
            showToast(t('errUnknown') + ': ' + err.message, 'error');
        }
    }

    async function checkClipboardForNewUrls(seedOnly) {
        if (!navigator.clipboard || typeof navigator.clipboard.readText !== 'function') return;
        if (!seedOnly && !document.hasFocus()) return;
        try {
            const text = await navigator.clipboard.readText();
            const clean = String(text || '').trim();
            if (seedOnly) {
                state.lastClipboardText = clean;
                return;
            }
            if (!clean || clean === state.lastClipboardText) return;
            state.lastClipboardText = clean;
            const urls = extractHttpUrlsFromText(clean);
            if (!urls.length) return;
            const existingQueueKeys = new Set(
                state.queue.map((q) => normalizeMediaUrlKey(q.url) || normalizeMediaUrlKey(q.originalUrl)).filter(Boolean)
            );
            const freshUrls = urls.filter((u) => {
                const k = normalizeMediaUrlKey(u);
                return !k || !existingQueueKeys.has(k);
            });
            if (!freshUrls.length) return;
            const added = appendUrlsToComposer(freshUrls);
            if (added > 0) {
                showToast(t('toastClipboardCaptured', { count: added }), 'success');
            }
        } catch (err) {
            if (seedOnly) {
                state.clipboardWatch = false;
                const sw = $('dlClipboardWatchSwitch');
                if (sw) sw.checked = false;
                try { localStorage.setItem('snapclone_desktop_clipboard_watch', 'off'); } catch (_) {}
                showToast(t('errClipboardPermission'), 'error');
            }
        }
    }

    async function setClipboardWatch(enabled, fromUser) {
        const active = Boolean(enabled);
        state.clipboardWatch = active;
        const sw = $('dlClipboardWatchSwitch');
        if (sw) sw.checked = active;
        if (state.clipboardTimer) {
            clearInterval(state.clipboardTimer);
            state.clipboardTimer = null;
        }
        try { localStorage.setItem('snapclone_desktop_clipboard_watch', active ? 'on' : 'off'); } catch (_) {}
        if (!active) {
            if (fromUser) showToast(t('clipboardWatchDisabled'));
            return;
        }
        await checkClipboardForNewUrls(true);
        if (!state.clipboardWatch) return;
        state.clipboardTimer = setInterval(() => checkClipboardForNewUrls(false), 1500);
        if (fromUser) showToast(t('clipboardWatchEnabled'), 'success');
    }

    async function expandPendingCollectionToQueue() {
        const candidate = state.pendingCollection;
        if (!candidate || !candidate.url) return;
        const btn = $('dlExpandAllBtn');
        const spinner = $('dlExpandSpinner');
        const lbl = $('dlExpandAllLabel');
        setButtonBusy(btn, spinner, lbl, true, 'collectionExpandingBtn', 'collectionExpandAllBtn');
        try {
            const data = await apiJson('/api/desktop/parse', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ urls: [candidate.url], mode: 'channel', max_items: 50 }),
            });
            const rawItems = Array.isArray(data.items) ? data.items : [];
            if (!rawItems.length) throw new Error(t('errUnknown'));
            const activeFormat = getEffectiveDefaultFormat();
            const existingKeys = new Set(
                state.queue.map((q) => normalizeMediaUrlKey(q.url) || normalizeMediaUrlKey(q.originalUrl)).filter(Boolean)
            );
            const added = [];
            let skipped = 0;
            rawItems.forEach((raw, idx) => {
                const item = normalizeParsedItem(raw, idx);
                const key = normalizeMediaUrlKey(item.url) || normalizeMediaUrlKey(item.originalUrl);
                if (key && existingKeys.has(key)) {
                    skipped += 1;
                    return;
                }
                if (key) existingKeys.add(key);
                if (activeFormat !== 'keep') {
                    item.selectedFormat = applyBatchFormatChoice(item, activeFormat);
                }
                added.push(item);
            });
            if (added.length) {
                state.queue.unshift(...added);
                renderQueue();
            }
            hideCollectionBanner();
            const msg = skipped > 0
                ? t('toastExpandedCollectionDedup', { count: added.length, skipped })
                : t('toastExpandedCollection', { count: added.length });
            showToast(msg, 'success');
        } catch (err) {
            showInlineAlert($('dlErrorBanner'), t('errParseFail') + err.message, 'error');
        } finally {
            setButtonBusy(btn, spinner, lbl, false, 'collectionExpandingBtn', 'collectionExpandAllBtn');
        }
    }

    function openPendingCollectionInChannel() {
        const candidate = state.pendingCollection;
        if (!candidate || !candidate.url) return;
        const chInput = $('chUrlInput');
        if (chInput) chInput.value = candidate.url;
        hideCollectionBanner();
        switchView('channel');
        extractChannel();
    }

    async function handleParseUrls() {
        const input = $('dlUrlInput');
        const errEl = $('dlErrorBanner');
        showInlineAlert(errEl, '');

        const rawLines = parseUrlLines(input ? input.value : '').filter((l) => !l.startsWith('#'));
        const checkedUrls = rawLines.map((l) => normalizeAndValidateMediaUrl(l));
        if (!checkedUrls.length || checkedUrls.some((c) => !c.valid)) {
            showInlineAlert(errEl, t('errInvalidUrl'), 'error');
            if (input) input.focus();
            return;
        }
        const urls = checkedUrls.map((c) => c.url);

        const btn = $('dlParseBtn');
        const spinner = $('dlParseSpinner');
        const icon = $('dlParseIcon');
        const btnText = $('dlParseBtnText');
        const autoEnabled = isAutoDownloadEnabled();
        const activeFormat = getEffectiveDefaultFormat();

        if (icon) icon.classList.add('hidden');
        setButtonBusy(btn, spinner, btnText, true, 'parsingBtn', autoEnabled ? 'parseAndDlBtn' : 'parseBtn');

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

            const newItems = rawItems.map((it, idx) => {
                const item = normalizeParsedItem(it, idx);
                if (activeFormat !== 'keep') {
                    item.selectedFormat = applyBatchFormatChoice(item, activeFormat);
                }
                return item;
            });
            state.queue.unshift(...newItems);
            renderQueue();

            const multiRaw = rawItems.find((it) => (it && it.multi_parts && it.multi_parts.total > 1) || (it && it.collection_hint));
            if (multiRaw) {
                const hintUrl = (multiRaw.collection_hint && multiRaw.collection_hint.url) || multiRaw.original_url || multiRaw.url;
                if (hintUrl && !state.dismissedCollectionUrls.has(hintUrl)) {
                    showCollectionBanner({
                        url: hintUrl,
                        kind: multiRaw.multi_parts ? 'multip' : 'playlist',
                        total: Number((multiRaw.multi_parts && multiRaw.multi_parts.total) || 0),
                    });
                }
            }

            if (isAutoDownloadEnabled() && newItems.length) {
                await startBatchDownload(newItems, activeFormat);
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
        if (!item || !batchFormat || batchFormat === 'keep') return item ? item.selectedFormat : 'best';
        const fmts = Array.isArray(item.formats) ? item.formats : [];
        const lowBatch = String(batchFormat).toLowerCase();

        // Direct ID match
        const exact = fmts.find((f) => f.id.toLowerCase() === lowBatch);
        if (exact) return exact.id;

        // Audio MP3 alias or exact
        if (lowBatch === 'audio' || lowBatch === 'audio:mp3') {
            const audioMatch = fmts.find((f) => f.id === 'audio:mp3' || f.id === 'audio');
            if (audioMatch) return audioMatch.id;
        }

        // Cover image / original image alias
        if (lowBatch === 'cover' || lowBatch === 'cover:image' || lowBatch === 'image' || lowBatch === 'image:original') {
            if (item.sourceType === 'image') {
                const imgMatch = fmts.find((f) => f.id === 'image:original' || f.id === 'image');
                if (imgMatch) return imgMatch.id;
            }
            const coverMatch = fmts.find((f) => f.id === 'cover:image' || f.id === 'cover' || f.id === 'image:original' || f.id === 'image');
            if (coverMatch) return coverMatch.id;
            if (item.thumbnail || ['video', 'audio', 'live'].includes(item.sourceType)) {
                fmts.push({ id: 'cover:image', label: 'Cover Image', labelZh: '封面图片', labelEn: 'Cover Image', ext: 'JPG', sizeBytes: 0 });
                return 'cover:image';
            }
        }

        // Video resolution caps (e.g. height:1080 / 1080p / height:720 / 720p)
        const resMatch = lowBatch.match(/^(?:height:)?(\d{3,4})p?(?::.*)?$/);
        if (resMatch) {
            const targetH = Number(resMatch[1]);
            const heightFmts = fmts
                .map((f) => {
                    const m = String(f.id || '').match(/^height:(\d+)/i);
                    return m ? { id: f.id, h: Number(m[1]) } : null;
                })
                .filter(Boolean)
                .sort((a, b) => b.h - a.h);
            const capped = heightFmts.find((hObj) => hObj.h <= targetH) || heightFmts[0];
            if (capped) return capped.id;
            const bestFallback = fmts.find((f) => f.id === 'best' || f.id === 'best_mp4');
            if (bestFallback) return bestFallback.id;
        }

        return item.selectedFormat;
    }

    function buildDownloadPayload(item, formatOverride) {
        const formatId = formatOverride || item.selectedFormat || 'best';
        const trackMatchLang = formatId.startsWith('subtitle:track:') ? formatId.split(':')[2] : '';
        const subMatch = (item.subtitleTracks || []).find(
            (tr) => tr.id === formatId
                || `subtitle:${tr.id}` === formatId
                || (trackMatchLang && tr.lang === trackMatchLang)
                || tr.url === formatId
        );
        const payload = {
            url: item.originalUrl || item.url,
            title: item.title,
            format_id: formatId,
            source_type: item.sourceType,
            thumbnail: item.thumbnail || '',
            duration: Number(item.duration || 0),
            uploader: item.uploader || '',
            filesize: Number(resolveItemFormatSize(item) || item.filesize || 0),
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
        item.downloadedFormat = item.selectedFormat;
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

    async function startBatchDownload(targetItems, overrideBatchFormat) {
        const list = targetItems && targetItems.length ? targetItems : getDownloadableQueueItems();
        if (!list.length) return;

        const batchFmt = overrideBatchFormat || 'keep';
        const payloadItems = list.map((item) => {
            const chosenFmt = applyBatchFormatChoice(item, batchFmt);
            item.selectedFormat = chosenFmt;
            item.downloadedFormat = chosenFmt;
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
            if (!removeRow) {
                renderQueue();
                if (state.channelItems.length) renderChannelTable();
            }
            try {
                await fetch(`/api/desktop/task/${encodeURIComponent(item.taskId)}/cancel`, { method: 'POST' });
            } catch (_) {}
        }
        if (removeRow) {
            state.queue = state.queue.filter((q) => q.id !== item.id);
            renderQueue();
            if (state.channelItems.length) renderChannelTable();
            if (item.taskId) {
                try {
                    await fetch(`/api/desktop/task/${encodeURIComponent(item.taskId)}`, { method: 'DELETE' });
                } catch (_) {}
            }
            return;
        }
        renderQueue();
        if (state.channelItems.length) renderChannelTable();
    }

    function applyTaskSnapshot(item, task) {
        if (!task) return false;
        const prevSig = [
            item.status,
            item.percent,
            item.speed,
            item.eta,
            item.duration,
            item.uploader,
            item.filesize,
            item.fileExt,
            item.finalBytes,
            item.bytesText,
            item.outputPath,
            item.error,
        ].join('|');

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
        if (task.speed !== undefined) item.speed = String(task.speed || '');
        if (task.eta !== undefined) item.eta = String(task.eta || '');
        if (task.duration) item.duration = task.duration;
        if (task.uploader && !item.uploader) item.uploader = String(task.uploader);
        if (task.estimated_bytes && !item.filesize) item.filesize = Number(task.estimated_bytes);
        if (task.file_ext) item.fileExt = String(task.file_ext).toUpperCase();
        if (task.downloaded_bytes || task.total_bytes || task.bytes) {
            const dlNum = Number(task.downloaded_bytes || task.bytes || 0);
            const totNum = Number(task.total_bytes || 0);
            if (item.status === 'completed' && (totNum || dlNum)) {
                item.finalBytes = totNum || dlNum;
            }
            const dl = formatBytes(dlNum);
            const tot = formatBytes(totNum);
            item.bytesText = tot ? `${dl} / ${tot}` : dl;
        }
        if (task.output_path || task.file_path) item.outputPath = String(task.output_path || task.file_path);
        if (task.error !== undefined) item.error = String(task.error || '');
        if (item.status === 'completed') {
            if (task.format_id) item.downloadedFormat = String(task.format_id);
            recordCompletedHistory(item);
        }

        const nextSig = [
            item.status,
            item.percent,
            item.speed,
            item.eta,
            item.duration,
            item.uploader,
            item.filesize,
            item.fileExt,
            item.finalBytes,
            item.bytesText,
            item.outputPath,
            item.error,
        ].join('|');
        return nextSig !== prevSig;
    }

    function normalizeMediaUrlKey(rawUrl) {
        const str = String(rawUrl || '').trim();
        if (!str) return '';
        try {
            const u = new URL(str);
            const host = u.hostname.toLowerCase().replace(/^www\./, '');
            const stripParams = ['spm_id_from', 'vd_source', 'from_spmid', 'seid', 'buvid', 'si', 'feature', 't'];
            const params = new URLSearchParams(u.search);
            stripParams.forEach((k) => params.delete(k));
            Array.from(params.keys()).forEach((k) => {
                if (k.toLowerCase().startsWith('utm_')) params.delete(k);
            });
            const qs = params.toString();
            const path = u.pathname.replace(/\/+$/, '') || '/';
            return `${host}${path}${qs ? `?${qs}` : ''}`;
        } catch (_) {
            return str.toLowerCase();
        }
    }

    function recordCompletedHistory(item) {
        if (!item) return;
        const entry = {
            status: 'completed',
            finalBytes: Number(item.finalBytes || 0),
            outputPath: item.outputPath || '',
            percent: 100,
            speed: '',
            eta: '',
            bytesText: item.bytesText || '',
            error: '',
        };
        [item.url, item.originalUrl].forEach((u) => {
            const key = normalizeMediaUrlKey(u);
            if (key) state.completedHistoryByUrl.set(key, entry);
        });
    }

    function findMatchingQueueItem(channelItem) {
        if (!channelItem) return null;
        const key = normalizeMediaUrlKey(channelItem.url) || normalizeMediaUrlKey(channelItem.originalUrl);
        const matches = state.queue.filter((q) => {
            if (q.channelItemId && q.channelItemId === channelItem.id) return true;
            if (!key) return false;
            return normalizeMediaUrlKey(q.url) === key || normalizeMediaUrlKey(q.originalUrl) === key;
        });
        if (!matches.length) return null;
        const active = matches.find((q) => ['downloading', 'merging', 'queued'].includes(q.status));
        if (active) return active;
        const done = matches.find((q) => q.status === 'completed');
        return done || matches[0];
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
                if (match && applyTaskSnapshot(match, task)) {
                    changed = true;
                }
            });
            if (changed) {
                renderQueue();
                if (state.channelItems.length) renderChannelTable();
            }
            stopPollingIfIdle();
        } catch (_) {
            stopPollingIfIdle();
        }
    }

    function getDownloadableQueueItems() {
        const unfinishedSelected = state.queue.filter(
            (q) => q.selected && ['pending', 'error', 'cancelled'].includes(q.status)
        );
        if (unfinishedSelected.length) return unfinishedSelected;
        const unfinished = state.queue.filter(
            (q) => q.status === 'pending' || q.status === 'error' || q.status === 'cancelled'
        );
        if (unfinished.length) return unfinished;
        return state.queue.filter((q) => q.selected && !['downloading', 'merging', 'queued'].includes(q.status));
    }

    function updateSidebarDownloadBadge() {
        const badge = $('sidebarDownloadBadge');
        if (!badge) return;
        const activeCount = state.queue.filter((q) => ['queued', 'downloading', 'merging'].includes(q.status)).length;
        if (activeCount <= 0) {
            badge.classList.add('hidden');
            badge.textContent = '0';
        } else {
            badge.textContent = activeCount > 99 ? '99+' : String(activeCount);
            badge.classList.remove('hidden');
        }
    }

    function renderQueue() {
        updateSidebarDownloadBadge();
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

        const stopActiveBtn = $('dlStopActiveBtn');
        const hasActive = state.queue.some((q) => ['queued', 'downloading', 'merging'].includes(q.status));
        if (stopActiveBtn) stopActiveBtn.classList.toggle('hidden', !hasActive);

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

        const specs = state.queue.map((item, idx) => buildTableRowSpec(item, idx, 'queue'));
        reconcileTableRows(tbody, specs);
    }

    function buildThumbPlaceholderHtml() {
        return `<div class="item-thumb-placeholder" aria-hidden="true">
                   <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg>
               </div>`;
    }

    function buildChannelStatusHtml(channelItem) {
        const qMatch = findMatchingQueueItem(channelItem);
        if (qMatch) {
            if (['queued', 'downloading', 'merging'].includes(qMatch.status)) {
                const pct = Math.round(qMatch.percent || 0);
                const label = qMatch.status === 'downloading' && pct > 0
                    ? t('chStatusActive', { pct })
                    : t('chStatusActiveSimple');
                return `<span class="ch-status-pill is-active-task">${escapeHtml(label)}</span>`;
            }
            if (qMatch.status === 'completed') {
                return `<span class="ch-status-pill is-done">${escapeHtml(t('chStatusDone'))}</span>`;
            }
            return `<span class="ch-status-pill is-queued">${escapeHtml(t('chStatusQueued'))}</span>`;
        }
        const key = normalizeMediaUrlKey(channelItem.url) || normalizeMediaUrlKey(channelItem.originalUrl);
        if (key && state.completedHistoryByUrl.has(key)) {
            return `<span class="ch-status-pill is-done">${escapeHtml(t('chStatusDone'))}</span>`;
        }
        return `<span class="ch-status-pill is-new">${escapeHtml(t('chStatusNew'))}</span>`;
    }

    function buildTableRowSpec(rawItem, idx, tableMode) {
        const isChannel = tableMode === 'channel';
        const displayItem = rawItem;
        const thumbSrc = displayItem.thumbnail ? `/api/proxy-image?url=${encodeURIComponent(displayItem.thumbnail)}` : '';
        const badgeHtml = buildTitleBadgeHtml(displayItem.sourceType);
        const sublineHtml = isChannel
            ? buildRowSublineHtml({ ...displayItem, status: 'pending', omitStatusInSubline: true })
            : buildRowSublineHtml(displayItem);

        if (isChannel) {
            return {
                isChannel: true,
                id: String(rawItem.id),
                indexNum: String(rawItem.channelIndex != null ? rawItem.channelIndex : idx + 1),
                selected: Boolean(rawItem.selected),
                checkboxClass: 'ch-checkbox',
                thumbSrc,
                title: String(displayItem.title || ''),
                badgeHtml,
                sublineHtml,
                statusHtml: buildChannelStatusHtml(rawItem),
            };
        }

        const formatOpts = displayItem.formats.map((f) => {
            const sel = f.id === displayItem.selectedFormat ? ' selected' : '';
            const optLabel = localizeFormatLabel(f, displayItem);
            return `<option value="${escapeHtml(f.id)}"${sel}>${escapeHtml(optLabel)}</option>`;
        }).join('');
        const isActive = ['queued', 'downloading', 'merging'].includes(displayItem.status) || Boolean(displayItem.reparsing);
        const actionHtml = buildRowActionsHtml(rawItem, isActive);

        return {
            isChannel: false,
            id: String(rawItem.id),
            indexNum: String(idx + 1),
            selected: Boolean(rawItem.selected),
            checkboxClass: 'row-checkbox',
            thumbSrc,
            title: String(displayItem.title || ''),
            badgeHtml,
            sublineHtml,
            selectClass: 'type-select',
            selectAttrName: 'data-format-id',
            formatOpts,
            selectedFormat: String(displayItem.selectedFormat || ''),
            isActive,
            actionHtml,
        };
    }

    function createTableRowElement(spec) {
        const tr = document.createElement('tr');
        tr.dataset.rowId = spec.id;

        const thumbHtml = spec.thumbSrc
            ? `<img class="item-thumb" src="${escapeHtml(spec.thumbSrc)}" alt="" onerror="this.style.display='none'">`
            : buildThumbPlaceholderHtml();

        const tailCellsHtml = spec.isChannel
            ? `<td class="ch-status-cell">${spec.statusHtml}</td>`
            : `<td>
                <select class="${spec.selectClass}" ${spec.selectAttrName}="${escapeHtml(spec.id)}" aria-label="${escapeHtml(t('ariaRowFormatSelect'))}"${spec.isActive ? ' disabled' : ''}>
                    ${spec.formatOpts}
                </select>
            </td>
            <td class="col-action">
                <div class="action-cell-group">${spec.actionHtml}</div>
            </td>`;

        tr.innerHTML = `
            <td>
                <div class="row-index-cell">
                    <label class="checkbox-wrap">
                        <input type="checkbox" class="${spec.checkboxClass}" data-id="${escapeHtml(spec.id)}" aria-label="${escapeHtml(t('ariaRowSelectItem'))}"${spec.selected ? ' checked' : ''}>
                    </label>
                    <span class="row-num">${spec.indexNum}</span>
                </div>
            </td>
            <td>
                <div class="title-cell-wrap">
                    ${thumbHtml}
                    <div class="item-meta">
                        <div class="item-title-line">
                            <span class="item-title" title="${escapeHtml(spec.title)}">${escapeHtml(spec.title)}</span>
                            ${spec.badgeHtml}
                        </div>
                        <div class="item-subline">${spec.sublineHtml}</div>
                    </div>
                </div>
            </td>
            ${tailCellsHtml}
        `;

        tr._thumbSrc = spec.thumbSrc;
        tr._title = spec.title;
        tr._badgeHtml = spec.badgeHtml;
        tr._sublineHtml = spec.sublineHtml;
        tr._formatOpts = spec.formatOpts;
        tr._actionHtml = spec.actionHtml;
        tr._statusHtml = spec.statusHtml;
        return tr;
    }

    function patchTableRowElement(tr, spec) {
        const cb = tr.querySelector(`.${spec.checkboxClass}`);
        if (cb && cb.checked !== spec.selected) cb.checked = spec.selected;

        const numEl = tr.querySelector('.row-num');
        if (numEl && numEl.textContent !== spec.indexNum) numEl.textContent = spec.indexNum;

        if (tr._thumbSrc !== spec.thumbSrc) {
            const titleWrap = tr.querySelector('.title-cell-wrap');
            if (titleWrap) {
                const oldThumb = titleWrap.querySelector('.item-thumb, .item-thumb-placeholder');
                const holder = document.createElement('div');
                holder.innerHTML = spec.thumbSrc
                    ? `<img class="item-thumb" src="${escapeHtml(spec.thumbSrc)}" alt="" onerror="this.style.display='none'">`
                    : buildThumbPlaceholderHtml();
                const newThumb = holder.firstElementChild;
                if (oldThumb && newThumb) titleWrap.replaceChild(newThumb, oldThumb);
            }
            tr._thumbSrc = spec.thumbSrc;
        }

        if (tr._title !== spec.title) {
            const titleEl = tr.querySelector('.item-title');
            if (titleEl) {
                titleEl.textContent = spec.title;
                titleEl.title = spec.title;
            }
            tr._title = spec.title;
        }

        if (tr._badgeHtml !== spec.badgeHtml) {
            const titleLine = tr.querySelector('.item-title-line');
            if (titleLine) {
                const oldBadge = titleLine.querySelector('.source-badge');
                if (oldBadge) oldBadge.remove();
                if (spec.badgeHtml) titleLine.insertAdjacentHTML('beforeend', spec.badgeHtml);
            }
            tr._badgeHtml = spec.badgeHtml;
        }

        if (tr._sublineHtml !== spec.sublineHtml) {
            const subEl = tr.querySelector('.item-subline');
            if (subEl) subEl.innerHTML = spec.sublineHtml;
            tr._sublineHtml = spec.sublineHtml;
        }

        if (spec.isChannel) {
            if (tr._statusHtml !== spec.statusHtml) {
                const stCell = tr.querySelector('.ch-status-cell');
                if (stCell) stCell.innerHTML = spec.statusHtml;
                tr._statusHtml = spec.statusHtml;
            }
            return;
        }

        const selEl = tr.querySelector('.type-select');
        if (selEl) {
            if (selEl.disabled !== spec.isActive) selEl.disabled = spec.isActive;
            if (tr._formatOpts !== spec.formatOpts) {
                selEl.innerHTML = spec.formatOpts;
                tr._formatOpts = spec.formatOpts;
            }
            if (document.activeElement !== selEl && selEl.value !== spec.selectedFormat) {
                selEl.value = spec.selectedFormat;
            }
        }

        if (tr._actionHtml !== spec.actionHtml) {
            const actEl = tr.querySelector('.action-cell-group');
            if (actEl) actEl.innerHTML = spec.actionHtml;
            tr._actionHtml = spec.actionHtml;
        }
    }

    function reconcileTableRows(tbody, specs) {
        const existingById = new Map();
        Array.from(tbody.children).forEach((el) => {
            if (el.dataset && el.dataset.rowId) existingById.set(el.dataset.rowId, el);
        });
        const keepIds = new Set(specs.map((s) => s.id));
        existingById.forEach((el, id) => {
            if (!keepIds.has(id)) el.remove();
        });

        specs.forEach((spec, idx) => {
            let row = existingById.get(spec.id);
            if (!row) {
                row = createTableRowElement(spec);
            } else {
                patchTableRowElement(row, spec);
            }
            const currentAtIdx = tbody.children[idx];
            if (currentAtIdx !== row) {
                tbody.insertBefore(row, currentAtIdx || null);
            }
        });
    }

    function buildTitleBadgeHtml(sourceType) {
        return sourceType === 'live' ? '<span class="source-badge">LIVE</span>' : '';
    }

    function resolveItemFormatSize(item) {
        if (item.status === 'completed' && item.finalBytes > 0) return item.finalBytes;
        const sel = String(item.selectedFormat || '');
        if (sel.startsWith('cover:') || sel === 'cover' || sel.startsWith('subtitle:')) return 0;
        const fmtObj = (item.formats || []).find((f) => f.id === sel);
        if (fmtObj && fmtObj.sizeBytes > 0) return fmtObj.sizeBytes;
        return Number(item.filesize || 0);
    }

    function buildRowSublineHtml(item) {
        const dur = formatDuration(item.duration);
        const rawBytes = resolveItemFormatSize(item);
        const sizeLabel = rawBytes > 0
            ? (item.status === 'completed' ? formatBytes(rawBytes) : `~${formatBytes(rawBytes)}`)
            : '';
        const host = extractHost(item.url);
        const originParts = [host, item.uploader].filter(Boolean);
        const originLabel = originParts.join(' · ');

        const detailParts = [dur, sizeLabel, originLabel].filter(Boolean).map(escapeHtml);
        const detailHtml = detailParts.length
            ? `<span class="item-url-host">${detailParts.join(' · ')}</span>`
            : '';
        const sepHtml = detailHtml ? '<span class="subline-sep" aria-hidden="true">·</span>' : '';

        if (item.reparsing) {
            return `${detailHtml}${sepHtml}<span class="status-text">${escapeHtml(t('statusReparsing'))}</span>`;
        }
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
            return `${detailHtml}${sepHtml}<span class="status-text">${escapeHtml(t('statusQueued'))}</span>`;
        }
        if (item.status === 'completed') {
            return `${detailHtml}${sepHtml}<span class="status-text is-done">${escapeHtml(t('statusCompleted'))}</span>`;
        }
        if (item.status === 'error') {
            return `<span class="status-text is-error" title="${escapeHtml(item.error)}">${escapeHtml(t('statusError'))}: ${escapeHtml(item.error || t('errUnknown'))}</span>`;
        }
        if (item.status === 'cancelled') {
            return `${detailHtml}${sepHtml}<span class="status-text">${escapeHtml(t('statusCancelled'))}</span>`;
        }
        if (item.omitStatusInSubline) {
            return detailHtml;
        }
        return `${detailHtml}${sepHtml}<span class="status-text">${escapeHtml(t('statusPending'))}</span>`;
    }

    function buildRowActionsHtml(item, isActive) {
        const id = escapeHtml(item.id);
        let primaryBtns = '';

        if (item.reparsing) {
            primaryBtns = `
                <span class="act-btn" title="${escapeHtml(t('statusReparsing'))}"><span class="act-spinner"></span></span>
            `;
        } else if (isActive) {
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
        const item = state.queue.find((q) => q.id === rowId);
        if (!item) return;

        state.activeMenuRowId = rowId;
        const isActive = ['queued', 'downloading', 'merging'].includes(item.status) || Boolean(item.reparsing);
        const isCompleted = item.status === 'completed';
        const canDeleteFile = isCompleted && Boolean(item.taskId && item.outputPath);

        const reparseBtn = menu.querySelector('[data-row-menu="reparse"]');
        const redownloadBtn = menu.querySelector('[data-row-menu="redownload"]');
        const deleteFileBtn = menu.querySelector('[data-row-menu="delete-file"]');
        const divider = $('rowMoreDivider');

        if (reparseBtn) reparseBtn.classList.toggle('hidden', isActive);
        if (redownloadBtn) redownloadBtn.classList.toggle('hidden', !isCompleted);
        if (deleteFileBtn) deleteFileBtn.classList.toggle('hidden', !canDeleteFile);
        if (divider) divider.classList.toggle('hidden', !canDeleteFile);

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

    async function reparseQueueItemInPlace(item, opts) {
        if (!item || item.reparsing) return false;
        if (['queued', 'downloading', 'merging'].includes(item.status)) return false;

        const errEl = $('dlErrorBanner');
        showInlineAlert(errEl, '');
        const prevFmt = item.selectedFormat;
        item.reparsing = true;
        renderQueue();

        try {
            const targetUrl = item.originalUrl || item.url;
            const data = await apiJson('/api/desktop/parse', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ urls: [targetUrl], mode: 'download' }),
            });
            const rawItems = Array.isArray(data.items) ? data.items : (Array.isArray(data) ? data : []);
            const parseErrors = Array.isArray(data.errors) ? data.errors : [];
            if (!rawItems.length) {
                const firstErr = parseErrors[0] && parseErrors[0].error;
                throw new Error(firstErr || data.error || t('errUnknown'));
            }

            const refreshed = normalizeParsedItem(rawItems[0], 0);
            item.url = refreshed.url || item.url;
            item.originalUrl = refreshed.originalUrl || targetUrl;
            item.title = refreshed.title;
            item.uploader = refreshed.uploader;
            item.duration = refreshed.duration;
            item.filesize = refreshed.filesize;
            item.fileExt = refreshed.fileExt;
            item.sourceType = refreshed.sourceType;
            item.thumbnail = refreshed.thumbnail;
            item.formats = refreshed.formats;
            item.subtitleTracks = refreshed.subtitleTracks;

            item.taskId = null;
            item.status = 'pending';
            item.percent = 0;
            item.speed = '';
            item.eta = '';
            item.bytesText = '';
            item.outputPath = '';
            item.finalBytes = 0;
            item.error = '';
            item.downloadedFormat = '';

            const keepExisting = prevFmt && item.formats.some((f) => f.id === prevFmt);
            if (keepExisting) {
                item.selectedFormat = prevFmt;
            } else {
                const activeFormat = getEffectiveDefaultFormat();
                item.selectedFormat = activeFormat !== 'keep'
                    ? applyBatchFormatChoice(item, activeFormat)
                    : refreshed.selectedFormat;
            }

            item.reparsing = false;
            renderQueue();
            if (!opts || !opts.silentToast) {
                showToast(t('toastReparsed'), 'success');
            }
            return true;
        } catch (err) {
            item.reparsing = false;
            item.error = err.message;
            renderQueue();
            showInlineAlert(errEl, t('errParseFail') + err.message, 'error');
            return false;
        }
    }

    function focusRowFormatSelect(itemId) {
        const row = document.querySelector(`#dlQueueBody tr[data-row-id="${CSS.escape(String(itemId))}"]`);
        const sel = row ? row.querySelector('.type-select') : null;
        if (!sel) return;
        sel.focus();
        if (typeof sel.showPicker === 'function') {
            try { sel.showPicker(); } catch (_) {}
        }
    }

    async function redownloadOtherFormat(item) {
        if (!item || item.status !== 'completed') return;

        if (item.formats.length <= 1 && item.sourceType !== 'image') {
            const ok = await reparseQueueItemInPlace(item, { silentToast: true });
            if (ok) {
                focusRowFormatSelect(item.id);
                showToast(t('toastRedownloadPickFmt'));
            }
            return;
        }

        if (item.selectedFormat && item.downloadedFormat && item.selectedFormat !== item.downloadedFormat) {
            await startSingleDownload(item);
            return;
        }

        item.taskId = null;
        item.status = 'pending';
        item.percent = 0;
        item.speed = '';
        item.eta = '';
        item.bytesText = '';
        item.outputPath = '';
        item.finalBytes = 0;
        item.error = '';
        renderQueue();
        focusRowFormatSelect(item.id);
        showToast(t('toastRedownloadPickFmt'));
    }

    async function deleteCompletedItemFile(item) {
        if (!item || !item.taskId) return;
        try {
            const data = await apiJson(`/api/desktop/task/${encodeURIComponent(item.taskId)}/delete-file`, {
                method: 'POST',
            });
            state.queue = state.queue.filter((q) => q.id !== item.id);
            renderQueue();
            if (state.channelItems.length) renderChannelTable();
            showToast(t('toastDeletedLocalFile', { name: data.filename || item.title }), 'success');
        } catch (err) {
            showToast(t('errDeleteFile') + err.message, 'error');
        }
    }

    function isChannelItemInQueueOrDone(channelItem) {
        if (findMatchingQueueItem(channelItem)) return true;
        const key = normalizeMediaUrlKey(channelItem.url) || normalizeMediaUrlKey(channelItem.originalUrl);
        return Boolean(key && state.completedHistoryByUrl.has(key));
    }

    function getFilteredChannelItems() {
        const q = String(state.channelSearchQuery || '').trim().toLowerCase();
        if (!q) return state.channelItems;
        return state.channelItems.filter((item) => {
            const haystack = `${item.title || ''} ${item.uploader || ''} ${item.url || ''}`.toLowerCase();
            return haystack.includes(q);
        });
    }

    // --- CHANNEL PANEL ---
    async function extractChannel() {
        const input = $('chUrlInput');
        const errEl = $('chErrorBanner');
        showInlineAlert(errEl, '');

        const chCheck = normalizeAndValidateMediaUrl(input ? input.value : '');
        if (!chCheck.valid) {
            showInlineAlert(errEl, t('errInvalidUrl'), 'error');
            if (input) input.focus();
            return;
        }
        const url = chCheck.url;

        setButtonBusy($('chExtractBtn'), $('chSpinner'), $('chExtractBtnText'), true, 'channelExtractingBtn', 'channelExtractBtn');
        const token = ++state.channelExtractToken;
        try {
            const data = await apiJson('/api/desktop/parse', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ urls: [url], mode: 'channel' }),
            });
            if (token !== state.channelExtractToken) return;
            const rawItems = Array.isArray(data.items) ? data.items : (Array.isArray(data) ? data : []);
            state.channelSearchQuery = '';
            if ($('chSearchInput')) $('chSearchInput').value = '';
            if ($('chSearchClearBtn')) $('chSearchClearBtn').classList.add('hidden');
            state.channelItems = rawItems.map((it, idx) => {
                const item = normalizeParsedItem(it, idx);
                item.channelIndex = idx + 1;
                item.selected = !isChannelItemInQueueOrDone(item);
                return item;
            });
            renderChannelTable();
            enrichRemainingChannelItems(token);
        } catch (err) {
            showInlineAlert(errEl, t('errParseFail') + err.message, 'error');
        } finally {
            setButtonBusy($('chExtractBtn'), $('chSpinner'), $('chExtractBtnText'), false, 'channelExtractingBtn', 'channelExtractBtn');
        }
    }

    async function enrichRemainingChannelItems(token) {
        const pendingEnrich = state.channelItems.filter((it) => {
            const hasFmtSize = Array.isArray(it.formats) && it.formats.some((f) => f.sizeBytes > 0);
            return !it.filesize && !hasFmtSize && it.url;
        });
        if (!pendingEnrich.length) return;

        for (let i = 0; i < pendingEnrich.length; i += 6) {
            if (token !== state.channelExtractToken) return;
            const chunk = pendingEnrich.slice(i, i + 6);
            try {
                const data = await apiJson('/api/desktop/parse', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ urls: chunk.map((c) => c.url), mode: 'download' }),
                });
                if (token !== state.channelExtractToken) return;
                const rawList = Array.isArray(data.items) ? data.items : [];
                let updated = false;
                rawList.forEach((raw) => {
                    const normalized = normalizeParsedItem(raw, 0);
                    const nKey = normalizeMediaUrlKey(normalized.url) || normalizeMediaUrlKey(normalized.originalUrl);
                    const target = state.channelItems.find((c) => {
                        const cKey = normalizeMediaUrlKey(c.url) || normalizeMediaUrlKey(c.originalUrl);
                        return nKey && cKey === nKey;
                    });
                    if (!target) return;
                    if (normalized.title) target.title = normalized.title;
                    if (normalized.duration > 0) target.duration = normalized.duration;
                    if (normalized.uploader) target.uploader = normalized.uploader;
                    if (normalized.filesize > 0) target.filesize = normalized.filesize;
                    if (normalized.thumbnail) target.thumbnail = normalized.thumbnail;
                    if (normalized.formats && normalized.formats.length) {
                        const prevFmt = target.selectedFormat;
                        target.formats = normalized.formats;
                        if (prevFmt && normalized.formats.some((f) => f.id === prevFmt)) {
                            target.selectedFormat = prevFmt;
                        } else {
                            target.selectedFormat = normalized.selectedFormat;
                        }
                    }
                    if (normalized.subtitleTracks && normalized.subtitleTracks.length) {
                        target.subtitleTracks = normalized.subtitleTracks;
                    }
                    updated = true;
                });
                if (updated) renderChannelTable();
            } catch (_) {
                // Best-effort enrichment for tail items; ignore transient failures
            }
        }
    }

    function renderChannelTable() {
        const toolbar = $('chToolbar');
        const filterBar = $('chFilterBar');
        const table = $('chTable');
        const tbody = $('chTableBody');
        const empty = $('chEmptyState');
        const summary = $('chSummaryText');
        const selectAll = $('chSelectAll');
        const searchClear = $('chSearchClearBtn');
        if (!tbody) return;

        const total = state.channelItems.length;
        const filtered = getFilteredChannelItems();
        const selectedCount = filtered.filter((c) => c.selected).length;
        const inQueueCount = state.channelItems.filter((c) => isChannelItemInQueueOrDone(c)).length;

        if (toolbar) toolbar.classList.toggle('hidden', total === 0);
        if (filterBar) filterBar.classList.toggle('hidden', total === 0);
        if (table) table.classList.toggle('hidden', total === 0);
        if (empty) empty.classList.toggle('hidden', total > 0);
        if (searchClear) searchClear.classList.toggle('hidden', !String(state.channelSearchQuery || '').trim());

        if (summary) {
            const hasFilter = Boolean(String(state.channelSearchQuery || '').trim());
            let text = hasFilter
                ? t('channelSummaryFiltered', { visible: filtered.length, total, selected: selectedCount })
                : t('channelSummary', { total, selected: selectedCount });
            if (inQueueCount > 0) {
                text += t('channelSummaryInQueueSuffix', { inQueue: inQueueCount });
            }
            summary.textContent = text;
        }
        if (selectAll) {
            selectAll.checked = filtered.length > 0 && selectedCount === filtered.length;
            selectAll.indeterminate = selectedCount > 0 && selectedCount < filtered.length;
        }

        const addBtn = $('chAddQueueBtn');
        const dlBtn = $('chDownloadSelectedBtn');
        if (addBtn) addBtn.disabled = selectedCount === 0;
        if (dlBtn) dlBtn.disabled = selectedCount === 0;

        if (total === 0) {
            tbody.innerHTML = '';
            return;
        }
        const specs = filtered.map((item, idx) => buildTableRowSpec(item, idx, 'channel'));
        reconcileTableRows(tbody, specs);
    }

    function cloneChannelItemForQueue(channelItem, batchFormat) {
        const effectiveFmt = (batchFormat && batchFormat !== 'keep')
            ? batchFormat
            : getEffectiveDefaultFormat();
        const copy = {
            ...channelItem,
            formats: Array.isArray(channelItem.formats)
                ? channelItem.formats.map((f) => ({ ...f }))
                : defaultFormatsForType(channelItem.sourceType),
            channelItemId: channelItem.id,
            id: `ch_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            selected: true,
        };
        if (effectiveFmt && effectiveFmt !== 'keep') {
            copy.selectedFormat = applyBatchFormatChoice(copy, effectiveFmt);
        }
        return copy;
    }

    async function stopQueueItems(items) {
        if (!items || !items.length) return;
        await Promise.all(items.map((q) => cancelOrRemoveItem(q, false)));
        showToast(t('toastChannelStopped', { count: items.length }));
    }

    async function stopActiveQueueDownloads() {
        const activeItems = state.queue.filter((q) => ['queued', 'downloading', 'merging'].includes(q.status));
        await stopQueueItems(activeItems);
    }

    async function sendChannelItemsToQueue(downloadNow) {
        const picked = getFilteredChannelItems().filter((c) => c.selected);
        if (!picked.length) return;

        const chBatchFmt = ($('chBatchFormatSelect') && $('chBatchFormatSelect').value) || 'keep';
        const effectiveFmt = chBatchFmt !== 'keep' ? chBatchFmt : getEffectiveDefaultFormat();

        const newlyAdded = [];
        const toStart = [];
        let skippedDuplicates = 0;

        picked.forEach((c) => {
            const existing = findMatchingQueueItem(c);
            if (existing) {
                if (downloadNow && ['pending', 'error', 'cancelled'].includes(existing.status)) {
                    if (effectiveFmt && effectiveFmt !== 'keep') {
                        existing.selectedFormat = applyBatchFormatChoice(existing, effectiveFmt);
                    }
                    toStart.push(existing);
                } else {
                    skippedDuplicates += 1;
                }
                return;
            }
            const cloned = cloneChannelItemForQueue(c, chBatchFmt);
            newlyAdded.push(cloned);
            if (downloadNow) toStart.push(cloned);
        });

        if (newlyAdded.length) {
            state.queue.unshift(...newlyAdded);
        }

        if (!newlyAdded.length && !toStart.length) {
            showToast(t('toastChannelAllAlreadyInQueue'));
            renderChannelTable();
            return;
        }

        renderQueue();
        renderChannelTable();
        switchView('download');

        if (downloadNow) {
            const msg = skippedDuplicates > 0
                ? t('toastChannelDownloadDedup', { count: toStart.length, skipped: skippedDuplicates })
                : t('toastChannelDownloadStarted', { count: toStart.length });
            showToast(msg, 'success');
            await startBatchDownload(toStart, effectiveFmt);
        } else {
            const msg = skippedDuplicates > 0
                ? t('toastAddedToQueueDedup', { count: newlyAdded.length, skipped: skippedDuplicates })
                : t('toastAddedToQueue', { count: newlyAdded.length });
            showToast(msg, 'success');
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

    const SUBTITLE_ABBREV_RE = /(?:^|[\s([{"'“‘])(?:mr|mrs|ms|dr|prof|sr|jr|st|vs|etc|fig|no|vol|inc|ltd|corp|co|u\.s|u\.k|e\.g|i\.e)\.$/i;

    function isSubtitleSentenceBoundary(text, idx) {
        const ch = text[idx];
        const next = text[idx + 1] || '';
        if ('。！？…'.includes(ch)) return true;
        if (ch === '.' || ch === '!' || ch === '?') {
            if (next && !/[\s"'”’)\]）】》」』]/.test(next)) return false;
            if (ch === '.') {
                const prev = text[idx - 1] || '';
                if (/\d/.test(prev) && /\d/.test(next)) return false;
                const prefix = text.slice(Math.max(0, idx - 12), idx + 1);
                if (SUBTITLE_ABBREV_RE.test(prefix)) return false;
            }
            return true;
        }
        return false;
    }

    function isSubtitleClauseBoundary(text, idx) {
        const ch = text[idx];
        const next = text[idx + 1] || '';
        if ('，；、：'.includes(ch)) return true;
        if (ch === ',' || ch === ';' || ch === ':') {
            if (next && !/[\s"'”’)\]）】》」』]/.test(next)) return false;
            return true;
        }
        return false;
    }

    function advancePastClosingPunct(text, endIdx) {
        let pos = endIdx;
        while (pos < text.length && /["'”’)\]）】》」』.!?。！？…]/.test(text[pos])) {
            pos += 1;
        }
        return pos;
    }

    function endsWithSentenceBoundary(text) {
        const trimmed = String(text || '').trim();
        if (!trimmed) return false;
        let idx = trimmed.length - 1;
        while (idx > 0 && /["'”’)\]）】》」』]/.test(trimmed[idx])) {
            idx -= 1;
        }
        return isSubtitleSentenceBoundary(trimmed, idx);
    }

    function findBestParagraphSplit(text, minIdx, targetIdx, { allowClause = false, allowWhitespace = false } = {}) {
        const len = text.length;
        const lower = Math.max(1, minIdx);
        const pickBest = (predicate) => {
            let bestPos = -1;
            let bestDist = Infinity;
            for (let i = lower; i < len; i += 1) {
                if (!predicate(text, i)) continue;
                const pos = advancePastClosingPunct(text, i + 1);
                if (pos < lower) continue;
                const dist = Math.abs(pos - targetIdx);
                if (dist < bestDist) {
                    bestDist = dist;
                    bestPos = pos;
                }
            }
            return bestPos;
        };
        const sentencePos = pickBest(isSubtitleSentenceBoundary);
        if (sentencePos !== -1) return sentencePos;
        if (allowClause) {
            const clausePos = pickBest(isSubtitleClauseBoundary);
            if (clausePos !== -1) return clausePos;
        }
        if (allowWhitespace) {
            let bestSpace = -1;
            let bestDist = Infinity;
            for (let i = lower; i < len; i += 1) {
                if (/\s/.test(text[i])) {
                    const dist = Math.abs(i - targetIdx);
                    if (dist < bestDist) {
                        bestDist = dist;
                        bestSpace = i;
                    }
                }
            }
            if (bestSpace !== -1) return bestSpace;
        }
        return -1;
    }

    function groupSubtitleParagraphs(cleanCues) {
        const SOFT_LEN = 340;
        const TARGET_LEN = 420;
        const HARD_LEN = 540;
        const MIN_SPLIT_LEN = 180;

        const splitLongPlainBlock = (blockText, baseSec = 0) => {
            const out = [];
            let rest = String(blockText || '').trim();
            while (rest.length > HARD_LEN) {
                const splitPos = findBestParagraphSplit(rest, MIN_SPLIT_LEN, TARGET_LEN, {
                    allowClause: true,
                    allowWhitespace: true,
                });
                if (splitPos <= 0 || splitPos >= rest.length) break;
                const head = rest.slice(0, splitPos).trim();
                const tail = rest.slice(splitPos).trim();
                if (!head || !tail) break;
                out.push({ startSec: baseSec, text: head });
                rest = tail;
            }
            if (rest) out.push({ startSec: baseSec, text: rest });
            return out;
        };

        if (!cleanCues.length) {
            const plain = (state.subtitles.content.plain_text || '').trim();
            if (!plain) return [];
            return plain.split(/\r?\n\s*\r?\n+/).map((b) => b.trim()).filter(Boolean).flatMap((b) => splitLongPlainBlock(b, 0));
        }

        const paragraphs = [];
        let current = null;
        let prevEnd = 0;

        const resolveStartSecAt = (markers, offset) => {
            let chosen = markers.length ? markers[0].startSec : 0;
            for (const m of markers) {
                if (m.offset <= offset) chosen = m.startSec;
                else break;
            }
            return chosen;
        };

        const splitCurrentAt = (splitPos) => {
            const rawText = current.text;
            if (splitPos >= rawText.length) {
                paragraphs.push({ startSec: current.startSec, text: rawText });
                current = null;
                return true;
            }
            const head = rawText.slice(0, splitPos).trim();
            const tailRaw = rawText.slice(splitPos);
            const leadingTrim = tailRaw.length - tailRaw.trimStart().length;
            const tailStartOffset = splitPos + leadingTrim;
            const tail = tailRaw.trim();
            if (!head) return false;
            paragraphs.push({ startSec: current.startSec, text: head });
            if (!tail) {
                current = null;
                return true;
            }
            const tailSec = resolveStartSecAt(current.markers, tailStartOffset);
            const nextMarkers = [{ offset: 0, startSec: tailSec }];
            for (const m of current.markers) {
                if (m.offset > tailStartOffset) {
                    nextMarkers.push({ offset: m.offset - tailStartOffset, startSec: m.startSec });
                }
            }
            current = { startSec: tailSec, text: tail, markers: nextMarkers };
            return true;
        };

        for (const cue of cleanCues) {
            const gap = current ? (cue.startSec - prevEnd) : 0;
            if (current && gap >= 2.8 && (current.text.length >= 80 || endsWithSentenceBoundary(current.text) || gap >= 4.0)) {
                paragraphs.push({ startSec: current.startSec, text: current.text });
                current = null;
            }
            if (!current) {
                current = { startSec: cue.startSec, text: cue.text, markers: [{ offset: 0, startSec: cue.startSec }] };
            } else {
                const merged = appendSubtitleFragment(current.text, cue.text);
                const cueOffset = Math.max(0, merged.length - cue.text.length);
                current.text = merged;
                current.markers.push({ offset: cueOffset, startSec: cue.startSec });
            }
            prevEnd = cue.endSec;

            while (current) {
                const elapsed = cue.startSec - current.startSec;
                const len = current.text.length;
                const wantsBreak = len >= SOFT_LEN || (elapsed >= 75 && len >= MIN_SPLIT_LEN);
                if (!wantsBreak) break;

                if (endsWithSentenceBoundary(current.text)) {
                    paragraphs.push({ startSec: current.startSec, text: current.text });
                    current = null;
                    break;
                }
                if (len >= TARGET_LEN || (elapsed >= 90 && len >= MIN_SPLIT_LEN)) {
                    const sentencePos = findBestParagraphSplit(current.text, MIN_SPLIT_LEN, TARGET_LEN, {
                        allowClause: false,
                        allowWhitespace: false,
                    });
                    if (sentencePos > 0 && splitCurrentAt(sentencePos)) continue;
                }
                if (len >= HARD_LEN || (elapsed >= 120 && len >= 260)) {
                    let splitPos = findBestParagraphSplit(current.text, MIN_SPLIT_LEN, TARGET_LEN, {
                        allowClause: true,
                        allowWhitespace: false,
                    });
                    if (splitPos === -1) {
                        let bestMarker = -1;
                        let bestDist = Infinity;
                        for (const m of current.markers) {
                            if (m.offset >= MIN_SPLIT_LEN && m.offset < len) {
                                const d = Math.abs(m.offset - TARGET_LEN);
                                if (d < bestDist) {
                                    bestDist = d;
                                    bestMarker = m.offset;
                                }
                            }
                        }
                        splitPos = bestMarker !== -1
                            ? bestMarker
                            : findBestParagraphSplit(current.text, MIN_SPLIT_LEN, TARGET_LEN, {
                                allowClause: false,
                                allowWhitespace: true,
                            });
                    }
                    if (splitPos > 0 && splitCurrentAt(splitPos)) continue;
                    paragraphs.push({ startSec: current.startSec, text: current.text });
                    current = null;
                    break;
                }
                break;
            }
        }
        if (current && current.text) paragraphs.push({ startSec: current.startSec, text: current.text });
        return paragraphs;
    }

    function buildSubtitleDownloadUrl(fmt) {
        const sel = $('subTrackSelect');
        const opt = sel && sel.options[sel.selectedIndex];
        if (!opt || !opt.value) return '#';
        const ext = opt.dataset.ext || 'vtt';
        return `/api/subtitles/download?url=${encodeURIComponent(opt.value)}&ext=${encodeURIComponent(ext)}&title=${encodeURIComponent(state.subtitles.title)}&fmt=${encodeURIComponent(fmt)}`;
    }

    function getSubtitleExportContent(fmt) {
        const c = state.subtitles.content || {};
        if (fmt === 'txt') return c.plain_text || '';
        if (fmt === 'vtt') return c.vtt_text || '';
        return c.srt_text || '';
    }

    async function saveSubtitleToFolder(fmt) {
        const cleanFmt = (fmt || state.subtitles.downloadFmt || 'srt').toLowerCase();
        const sel = $('subTrackSelect');
        const opt = sel && sel.options[sel.selectedIndex];
        const trackUrl = opt && opt.value ? opt.value : '';
        const ext = (opt && opt.dataset.ext) || 'vtt';
        const content = getSubtitleExportContent(cleanFmt);
        if (!trackUrl && !content) return;

        showInlineAlert($('subErrorBanner'), '');
        const mainBtn = $('subDlMainBtn');
        if (mainBtn && mainBtn.dataset.saving === '1') return;
        if (mainBtn) mainBtn.dataset.saving = '1';
        try {
            const resp = await fetch('/api/desktop/subtitles/save', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    fmt: cleanFmt,
                    title: state.subtitles.title || 'subtitles',
                    url: trackUrl,
                    ext,
                    content,
                }),
            });
            if (resp.status === 404 || resp.status === 405) {
                const fallbackUrl = buildSubtitleDownloadUrl(cleanFmt);
                if (fallbackUrl && fallbackUrl !== '#') {
                    window.location.href = fallbackUrl;
                }
                return;
            }
            const data = await resp.json().catch(() => ({}));
            if (!resp.ok || data.success === false) {
                throw new Error(data.detail || data.error || `HTTP ${resp.status}`);
            }
            state.subtitles.downloadFmt = cleanFmt;
            updateSubtitleDownloadLinks();
            showToast(t('toastSubSaved', { fmt: cleanFmt.toUpperCase() }), 'success');
        } catch (err) {
            showInlineAlert($('subErrorBanner'), err.message, 'error');
        } finally {
            if (mainBtn) delete mainBtn.dataset.saving;
        }
    }

    function isSubtitleDownloadDisabled() {
        const split = $('subDlSplit');
        return Boolean(split && split.classList.contains('is-disabled'));
    }

    function closeDesktopSubDlMenu() {
        if ($('subDlMenu')) $('subDlMenu').classList.add('hidden');
        if ($('subDlMenuToggle')) $('subDlMenuToggle').setAttribute('aria-expanded', 'false');
    }

    function updateSubtitleDownloadLinks() {
        const sel = $('subTrackSelect');
        const opt = sel && sel.options[sel.selectedIndex];
        const hasTrack = Boolean(opt && opt.value);
        const split = $('subDlSplit');
        if (split) split.classList.toggle('hidden', !hasTrack);
        const disabled = isSubtitleDownloadDisabled() || !hasTrack;

        [
            { el: $('subDlSrtOpt'), fmt: 'srt' },
            { el: $('subDlVttOpt'), fmt: 'vtt' },
            { el: $('subDlTxtOpt'), fmt: 'txt' },
        ].forEach(({ el, fmt }) => {
            if (!el) return;
            el.classList.toggle('is-selected', fmt === state.subtitles.downloadFmt);
            el.setAttribute('aria-disabled', String(disabled));
            if (disabled) {
                el.removeAttribute('href');
                el.setAttribute('tabindex', '-1');
                el.removeAttribute('download');
            } else {
                el.setAttribute('href', buildSubtitleDownloadUrl(fmt));
                el.removeAttribute('tabindex');
                el.setAttribute('download', '');
            }
        });

        const mainBtn = $('subDlMainBtn');
        const mainLabel = $('subDlMainLabel');
        const toggleBtn = $('subDlMenuToggle');
        if (mainBtn) {
            mainBtn.classList.toggle('is-disabled', disabled);
            mainBtn.setAttribute('aria-disabled', String(disabled));
            if (disabled) {
                mainBtn.removeAttribute('href');
                mainBtn.setAttribute('tabindex', '-1');
                mainBtn.removeAttribute('download');
            } else {
                mainBtn.setAttribute('href', buildSubtitleDownloadUrl(state.subtitles.downloadFmt));
                mainBtn.removeAttribute('tabindex');
                mainBtn.setAttribute('download', '');
            }
        }
        if (toggleBtn) toggleBtn.disabled = disabled;
        if (mainLabel) mainLabel.textContent = `${t('subDlPrefix')}${state.subtitles.downloadFmt.toUpperCase()}`;
    }

    function setSubtitleDownloadDisabled(disabled) {
        const isDisabled = Boolean(disabled);
        if (isDisabled) closeDesktopSubDlMenu();
        const split = $('subDlSplit');
        if (split) split.classList.toggle('is-disabled', isDisabled);
        updateSubtitleDownloadLinks();
    }

    function formatSubtitleFetchError(rawMessage, trackUrl = '', httpStatus = 0) {
        const msg = String(rawMessage || '').trim();
        const isRateLimit = httpStatus === 429 || /\b429\b|too many requests|rate[- ]?limit/i.test(msg);
        if (isRateLimit) {
            const urlHint = `${trackUrl || ''} ${msg}`.toLowerCase();
            const isYouTube = urlHint.includes('youtube.com')
                || urlHint.includes('youtu.be')
                || urlHint.includes('googlevideo.com');
            return t(isYouTube ? 'subRateLimitYtErr' : 'subRateLimitErr');
        }
        return msg || t('errUnknown') || 'Unknown error';
    }

    function clearSubtitleHintBanner() {
        const hintBanner = $('subHintBanner');
        const hintText = $('subHintText');
        if (hintBanner) {
            hintBanner.classList.add('hidden');
            hintBanner.classList.remove('inline-alert-success');
            hintBanner.classList.add('inline-alert-warn');
        }
        if (hintText) hintText.textContent = '';
        if ($('subOpenCookiesBtn')) $('subOpenCookiesBtn').classList.add('hidden');
        if ($('subAiFallbackRow')) $('subAiFallbackRow').classList.add('hidden');
        if ($('subGroqGuide')) $('subGroqGuide').classList.add('hidden');
    }

    let subtitleTrackRequestSeq = 0;

    function renderSubtitleContent() {
        const box = $('subPreviewBox');
        const stats = $('subStatsBar');
        if (!box) return;

        let activeSubModeTabId = '';
        [
            { btn: $('subModeTranscriptBtn'), mode: 'transcript' },
            { btn: $('subModeTimestampedBtn'), mode: 'timestamped' },
            { btn: $('subModeCuesBtn'), mode: 'cues' },
        ].forEach(({ btn, mode }) => {
            if (!btn) return;
            const active = state.subtitles.mode === mode;
            btn.classList.toggle('is-active', active);
            btn.setAttribute('aria-selected', String(active));
            btn.setAttribute('tabindex', active ? '0' : '-1');
            if (active && btn.id) activeSubModeTabId = btn.id;
        });
        if (activeSubModeTabId) {
            box.setAttribute('aria-labelledby', activeSubModeTabId);
        }

        const cleanCues = getCleanSubtitleCues();
        const paragraphs = groupSubtitleParagraphs(cleanCues);
        const plainFallback = (state.subtitles.content.plain_text || '').trim();
        const hasContent = cleanCues.length > 0 || paragraphs.length > 0 || Boolean(plainFallback);

        box.classList.toggle('hidden', !hasContent);
        const copyBtn = $('subCopyBtn');
        if (copyBtn) copyBtn.disabled = !hasContent;
        setSubtitleDownloadDisabled(!hasContent);

        if (state.subtitles.mode === 'cues' && cleanCues.length > 0) {
            box.innerHTML = cleanCues.map((c) => `
                <div class="subtitle-cue-row">
                    <span class="subtitle-cue-time">[${formatCueTimestamp(c.startSec)}]</span> <span class="subtitle-cue-text">${escapeHtml(c.text)}</span>
                </div>
            `).join('');
        } else if (state.subtitles.mode === 'timestamped' && paragraphs.length > 0) {
            box.innerHTML = paragraphs.map((p) => `
                <p class="subtitle-paragraph"><span class="subtitle-inline-time">[${formatCueTimestamp(p.startSec)}]</span> ${escapeHtml(p.text)}</p>
            `).join('');
        } else if (paragraphs.length > 0) {
            box.innerHTML = paragraphs.map((p) => `<p class="subtitle-paragraph">${escapeHtml(p.text)}</p>`).join('');
        } else {
            box.textContent = '';
        }

        if (stats) {
            const fullText = paragraphs.length
                ? paragraphs.map((p) => p.text).join(' ')
                : (cleanCues.length ? cleanCues.map((c) => c.text).join(' ') : (state.subtitles.content.plain_text || ''));
            const cjkRegex = /[\u4e00-\u9fff\u3400-\u4dbf\u3040-\u30ff\uac00-\ud7af]/g;
            const cjkMatches = fullText.match(cjkRegex);
            const cjkCount = cjkMatches ? cjkMatches.length : 0;
            const nonCjk = fullText.replace(cjkRegex, ' ').replace(/\[[^\]\r\n]{1,32}\]/g, ' ');
            const wordMatches = nonCjk.match(/[\p{L}\p{N}]+(?:['’/_-][\p{L}\p{N}]+)*/gu);
            const wordCount = wordMatches ? wordMatches.length : 0;
            const fallbackCount = (cjkCount === 0 && wordCount === 0) ? fullText.replace(/\s+/g, '').length : 0;
            const isWordMode = wordCount > cjkCount;
            const count = (cjkCount === 0 && wordCount === 0)
                ? fallbackCount
                : (isWordMode ? wordCount : (cjkCount + wordCount));
            if (!count) {
                stats.classList.add('hidden');
            } else {
                const mins = (cjkCount === 0 && wordCount === 0)
                    ? Math.max(1, Math.round(fallbackCount / 400))
                    : Math.max(1, Math.round((cjkCount / 400) + (wordCount / 200)));
                const tplKey = isWordMode ? 'subStatsWordsTemplate' : 'subStatsTemplate';
                stats.textContent = t(tplKey, { count, mins });
                stats.classList.remove('hidden');
            }
        }
    }

    function renderGroupedSubtitleOptions(sel, tracks, { selectedUrl = '', defaultTrackId = '' } = {}) {
        if (!sel) return;
        sel.innerHTML = '';
        const list = Array.isArray(tracks) ? tracks : [];
        if (!list.length) return;
        const uiLang = state.lang === 'en' ? 'en' : 'zh';
        const isTranslated = (tr) => Boolean(tr && (tr.is_translated || /·\s*(自动翻译|Auto-Translate)\s*$/i.test(String(tr.label || ''))));
        const isOriginal = (tr) => {
            if (!tr || isTranslated(tr)) return false;
            const v = String(tr.video_lang || '').trim().toLowerCase();
            const f = String(tr.lang_family || '').trim().toLowerCase();
            return Boolean(v && f && f === v);
        };
        const prio = (tr) => {
            const f = String((tr && tr.lang_family) || '').trim().toLowerCase();
            const l = String((tr && tr.lang) || '').trim().toLowerCase();
            if (uiLang === 'en') return (f === 'en' || l === 'en' || l.startsWith('en-')) ? 0 : 99;
            if (f === 'zh' || l === 'zh' || l.startsWith('zh-')) {
                if (l.includes('hans') || l.includes('zh-cn') || l === 'zh') return 0;
                if (l.includes('hant') || l.includes('zh-tw') || l.includes('zh-hk')) return 1;
                return 2;
            }
            return 99;
        };
        const sortPin = (arr) => arr.map((tr, idx) => ({ tr, idx, p: prio(tr) }))
            .sort((a, b) => (a.p !== b.p ? a.p - b.p : a.idx - b.idx))
            .map((x) => x.tr);
        const orig = [], nat = [], trans = [];
        list.forEach((tr) => {
            if (isTranslated(tr)) trans.push(tr);
            else if (isOriginal(tr)) orig.push(tr);
            else nat.push(tr);
        });
        [
            { label: t('subGroupOriginal') || '原声', items: sortPin(orig), translated: false },
            { label: t('subGroupNative') || '人工与自动', items: sortPin(nat), translated: false },
            { label: t('subGroupTranslated') || '自动翻译', items: sortPin(trans), translated: true },
        ].forEach((grp) => {
            if (!grp.items.length) return;
            const og = document.createElement('optgroup');
            og.label = grp.label;
            grp.items.forEach((tr) => {
                const opt = document.createElement('option');
                opt.value = tr.url;
                opt.dataset.ext = tr.ext || 'vtt';
                const tag = tr.kind === 'auto' ? t('subAutoTag') : t('subManualTag');
                const base = uiLang === 'en'
                    ? String(tr.label_en || tr.label || tr.lang || '').replace(/\s*·\s*自动翻译$/i, ' · Auto-Translate')
                    : String(tr.label_zh || tr.label || tr.lang || '').replace(/\s*·\s*Auto-Translate$/i, ' · 自动翻译');
                const clean = grp.translated ? base.replace(/\s*·\s*(自动翻译|Auto-Translate)\s*$/i, '').trim() : base.trim();
                opt.textContent = `${clean} (${tag})`;
                if ((selectedUrl && tr.url === selectedUrl) || (!selectedUrl && defaultTrackId && tr.id === defaultTrackId)) {
                    opt.selected = true;
                }
                og.appendChild(opt);
            });
            sel.appendChild(og);
        });
    }

    function refreshSubtitleLabels() {
        const sel = $('subTrackSelect');
        if (sel && state.subtitles.tracks.length) {
            renderGroupedSubtitleOptions(sel, state.subtitles.tracks, { selectedUrl: sel.value });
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
        if ($('subOsMacBtn')) {
            $('subOsMacBtn').classList.toggle('is-active', !isWin);
            $('subOsMacBtn').setAttribute('aria-selected', String(!isWin));
            $('subOsMacBtn').setAttribute('tabindex', !isWin ? '0' : '-1');
        }
        if ($('subOsWinBtn')) {
            $('subOsWinBtn').classList.toggle('is-active', isWin);
            $('subOsWinBtn').setAttribute('aria-selected', String(isWin));
            $('subOsWinBtn').setAttribute('tabindex', isWin ? '0' : '-1');
        }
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
                showToast(t('subModelDlDoneToast', { model: newlyCompleted }), 'success');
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
        subtitleTrackRequestSeq += 1;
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

        const subCheck = normalizeAndValidateMediaUrl(input ? input.value : '');
        if (!subCheck.valid) {
            showInlineAlert(errEl, t('errInvalidUrl'), 'error');
            if (input) input.focus();
            return;
        }
        const url = subCheck.url;

        setButtonBusy($('subExtractBtn'), $('subSpinner'), $('subExtractBtnText'), true, 'extractSubLoading', 'extractSubBtn');
        try {
            const data = await apiJson('/api/subtitles', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ url }),
            });

            state.subtitles.title = data.title || 'subtitles';
            const rawTracks = Array.isArray(data.tracks) ? data.tracks : [];
            const seenSubKeys = new Set();
            const seenSubIds = new Set();
            const seenSubUrls = new Set();
            state.subtitles.tracks = rawTracks.filter((tr) => {
                if (!tr) return false;
                const kind = tr.kind === 'auto' ? 'auto' : 'manual';
                const tag = kind === 'auto' ? t('subAutoTag') : t('subManualTag');
                const displayKey = `${kind}:${String(tr.label || tr.lang || '').trim()} (${tag})`.toLowerCase();
                const idKey = tr.id ? String(tr.id).trim() : '';
                const urlKey = tr.url ? String(tr.url).trim() : '';
                if (idKey && seenSubIds.has(idKey)) return false;
                if (displayKey && seenSubKeys.has(displayKey)) return false;
                if (urlKey && seenSubUrls.has(urlKey)) return false;
                if (idKey) seenSubIds.add(idKey);
                if (displayKey) seenSubKeys.add(displayKey);
                if (urlKey) seenSubUrls.add(urlKey);
                return true;
            });
            state.subtitles.content = data.content || { cues: [], plain_text: '', srt_text: '', vtt_text: '' };

            const titleEl = $('subVideoTitle');
            if (titleEl) titleEl.textContent = state.subtitles.title;

            const sel = $('subTrackSelect');
            if (sel) {
                renderGroupedSubtitleOptions(sel, state.subtitles.tracks, { defaultTrackId: data.default_track_id });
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
        const reqSeq = ++subtitleTrackRequestSeq;
        showInlineAlert($('subErrorBanner'), '');
        clearSubtitleHintBanner();
        state.subtitles.content = { cues: [], plain_text: '', srt_text: '', vtt_text: '' };
        if ($('subCopyBtn')) $('subCopyBtn').disabled = true;
        setSubtitleDownloadDisabled(true);
        if ($('subStatsBar')) $('subStatsBar').classList.add('hidden');
        const box = $('subPreviewBox');
        if (box) {
            box.classList.remove('hidden');
            box.textContent = t('extractSubLoading');
        }
        try {
            const data = await apiJson('/api/subtitles/content', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ url: opt.value, ext: opt.dataset.ext || 'vtt' }),
            });
            if (reqSeq !== subtitleTrackRequestSeq) return;
            showInlineAlert($('subErrorBanner'), '');
            clearSubtitleHintBanner();
            state.subtitles.content = {
                cues: data.cues || [],
                plain_text: data.plain_text || '',
                srt_text: data.srt_text || '',
                vtt_text: data.vtt_text || '',
            };
            renderSubtitleContent();
        } catch (err) {
            if (reqSeq !== subtitleTrackRequestSeq) return;
            state.subtitles.content = { cues: [], plain_text: '', srt_text: '', vtt_text: '' };
            renderSubtitleContent();
            const friendly = formatSubtitleFetchError(err && err.message, opt.value, err && err.status);
            showInlineAlert($('subErrorBanner'), `${t('subFetchFail')}${friendly}`, 'error');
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

    function filenameFromContentDisposition(headerVal, fallback) {
        if (headerVal) {
            const utf8Match = headerVal.match(/filename\*\s*=\s*UTF-8''([^;\r\n]+)/i);
            if (utf8Match && utf8Match[1]) {
                try {
                    const decoded = decodeURIComponent(utf8Match[1].trim().replace(/^["']|["']$/g, ''));
                    if (decoded) return decoded;
                } catch (_) {}
            }
            const plainMatch = headerVal.match(/filename\s*=\s*"([^"]+)"|filename\s*=\s*([^;\r\n]+)/i);
            const rawName = (plainMatch && (plainMatch[1] || plainMatch[2]) || '').trim().replace(/^["']|["']$/g, '');
            if (rawName) return rawName;
        }
        return fallback;
    }

    function fileBasename(pathOrName) {
        const clean = String(pathOrName || '').trim();
        if (!clean) return '';
        const parts = clean.split(/[\\/]/).filter(Boolean);
        return parts.length ? parts[parts.length - 1] : clean;
    }

    function setActionStatusBanner(bannerId, textId, openBtnId, message, kind, showOpenBtn, tooltip) {
        const banner = $(bannerId);
        const textEl = $(textId);
        const openBtn = openBtnId ? $(openBtnId) : null;
        if (!message) {
            if (banner) banner.classList.add('hidden');
            if (textEl) {
                textEl.textContent = '';
                textEl.title = '';
            }
            if (openBtn) openBtn.classList.add('hidden');
            return;
        }
        if (textEl) {
            textEl.textContent = message;
            textEl.title = tooltip || '';
        }
        if (openBtn) openBtn.classList.toggle('hidden', !showOpenBtn);
        if (banner) {
            banner.className = 'inline-alert';
            if (kind === 'error') banner.classList.add('inline-alert-error');
            else if (kind === 'success') banner.classList.add('inline-alert-success');
            else if (kind === 'warn') banner.classList.add('inline-alert-warn');
            banner.classList.remove('hidden');
        }
    }

    let lastLocalMp3Path = '';
    let convertJobSeq = 0;

    function syncConvertBitrateControl() {
        const fmtSel = $('convertFormatSelect');
        const brSel = $('convertBitrateSelect');
        const brGroup = $('convertBitrateGroup');
        if (!fmtSel || !brSel) return;
        const isLossless = fmtSel.value === 'wav' || fmtSel.value === 'flac';
        brSel.disabled = isLossless || state.files.convertBusy;
        if (brGroup) brGroup.classList.toggle('is-disabled', isLossless);
    }

    function addFilesToConvertQueue(fileList) {
        const incoming = Array.from(fileList || []).filter(Boolean);
        if (!incoming.length) return;
        const existingKeys = new Set(
            state.files.convertQueue.map((item) => `${item.file.name}:${item.file.size}:${item.file.lastModified}`)
        );
        incoming.forEach((file) => {
            const key = `${file.name}:${file.size}:${file.lastModified}`;
            if (!existingKeys.has(key)) {
                existingKeys.add(key);
                convertJobSeq += 1;
                state.files.convertQueue.push({
                    id: `conv_${convertJobSeq}`,
                    file,
                    status: 'pending',
                    outputPath: '',
                    outputName: '',
                    error: '',
                });
            }
        });
        renderConvertQueue();
    }

    function clearConvertQueue() {
        if (state.files.convertBusy) return;
        state.files.convertQueue = [];
        lastLocalMp3Path = '';
        if ($('mp3FileInput')) $('mp3FileInput').value = '';
        setActionStatusBanner('mp3LocalStatus', 'mp3LocalStatusText', 'mp3LocalOpenFolderBtn', '');
        renderConvertQueue();
    }

    function renderConvertQueue() {
        const listEl = $('convertFileList');
        const countEl = $('mp3FileName');
        const clearBtn = $('convertClearBtn');
        const queue = state.files.convertQueue || [];
        if (countEl) {
            countEl.textContent = queue.length
                ? t('convertFilesCount', { count: queue.length })
                : t('noFileChosen');
        }
        if (clearBtn) {
            clearBtn.classList.toggle('hidden', queue.length === 0);
            clearBtn.disabled = state.files.convertBusy;
        }
        if (!listEl) return;
        if (!queue.length) {
            listEl.classList.add('hidden');
            listEl.innerHTML = '';
            return;
        }
        listEl.classList.remove('hidden');
        listEl.innerHTML = queue.map((item) => {
            const sizeStr = formatBytes(item.file.size || 0);
            let pillClass = 'convert-status-pill';
            let pillText = t('convertStatusPending');
            let subText = sizeStr;
            if (item.status === 'converting') {
                pillClass += ' is-converting';
                pillText = t('convertStatusConverting');
            } else if (item.status === 'done') {
                pillClass += ' is-done';
                pillText = t('convertStatusDone');
                if (item.outputName) subText = `${sizeStr} -> ${item.outputName}`;
            } else if (item.status === 'error') {
                pillClass += ' is-error';
                pillText = t('convertStatusError');
                if (item.error) subText = `${sizeStr} · ${item.error}`;
            }
            const revealBtn = item.status === 'done' && item.outputPath
                ? `<button type="button" class="btn-ghost-sm" data-convert-reveal="${escapeHtml(item.id)}">${escapeHtml(t('mergeOpenFolder'))}</button>`
                : '';
            const removeBtn = !state.files.convertBusy
                ? `<button type="button" class="convert-remove-btn" data-convert-remove="${escapeHtml(item.id)}" title="${escapeHtml(t('actCancel'))}" aria-label="${escapeHtml(t('actCancel'))}">&times;</button>`
                : '';
            return `
                <div class="convert-file-row">
                    <div class="convert-file-meta">
                        <span class="convert-file-name" title="${escapeHtml(item.file.name)}">${escapeHtml(item.file.name)}</span>
                        <span class="convert-file-sub" title="${escapeHtml(subText)}">${escapeHtml(subText)}</span>
                    </div>
                    <div class="convert-file-actions">
                        <span class="${pillClass}">${escapeHtml(pillText)}</span>
                        ${revealBtn}
                        ${removeBtn}
                    </div>
                </div>
            `;
        }).join('');
    }

    function bindConvertDropzone() {
        const dz = $('mp3Dropzone');
        const inp = $('mp3FileInput');
        if (inp) {
            inp.addEventListener('change', () => {
                if (inp.files && inp.files.length) addFilesToConvertQueue(inp.files);
                inp.value = '';
            });
        }
        if (dz) {
            ['dragenter', 'dragover'].forEach((evt) => dz.addEventListener(evt, (e) => { e.preventDefault(); dz.classList.add('is-dragover'); }));
            ['dragleave', 'drop'].forEach((evt) => dz.addEventListener(evt, (e) => { e.preventDefault(); dz.classList.remove('is-dragover'); }));
            dz.addEventListener('drop', (e) => {
                if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
                    addFilesToConvertQueue(e.dataTransfer.files);
                }
            });
        }
        if ($('convertFileList')) {
            $('convertFileList').addEventListener('click', (e) => {
                const revealBtn = e.target.closest('[data-convert-reveal]');
                if (revealBtn) {
                    const item = state.files.convertQueue.find((x) => x.id === revealBtn.dataset.convertReveal);
                    if (item && item.outputPath) openFolder(item.outputPath);
                    return;
                }
                const removeBtn = e.target.closest('[data-convert-remove]');
                if (removeBtn && !state.files.convertBusy) {
                    state.files.convertQueue = state.files.convertQueue.filter((x) => x.id !== removeBtn.dataset.convertRemove);
                    renderConvertQueue();
                }
            });
        }
    }

    async function convertLocalToMp3() {
        setActionStatusBanner('mp3LocalStatus', 'mp3LocalStatusText', 'mp3LocalOpenFolderBtn', '');
        const queue = state.files.convertQueue || [];
        if (!queue.length) {
            setActionStatusBanner('mp3LocalStatus', 'mp3LocalStatusText', 'mp3LocalOpenFolderBtn', t('errSelectFile'), 'error', false);
            return;
        }

        const fmt = ($('convertFormatSelect') && $('convertFormatSelect').value) || 'mp3';
        const bitrate = ($('convertBitrateSelect') && $('convertBitrateSelect').value) || '192k';
        const total = queue.length;
        let okCount = 0;
        let failCount = 0;
        let lastErr = '';
        let anySavedToDisk = false;

        state.files.convertBusy = true;
        if ($('convertFormatSelect')) $('convertFormatSelect').disabled = true;
        syncConvertBitrateControl();
        setButtonBusy($('mp3ConvertBtn'), $('mp3ConvertSpinner'), $('mp3ConvertBtnText'), true, 'mp3Converting', 'mp3ConvertBtn');

        try {
            for (let i = 0; i < queue.length; i += 1) {
                const item = queue[i];
                item.status = 'converting';
                item.error = '';
                renderConvertQueue();
                if ($('mp3ConvertBtnText')) {
                    $('mp3ConvertBtnText').textContent = t('mp3Converting', { current: i + 1, total });
                }

                const fd = new FormData();
                fd.append('file', item.file);
                fd.append('output_format', fmt);
                fd.append('bitrate', bitrate);

                try {
                    let resp = await fetch('/api/desktop/convert/mp3', { method: 'POST', body: fd });
                    if (resp.status === 404 || resp.status === 405) {
                        resp = await fetch('/api/convert/mp3', { method: 'POST', body: fd });
                    }
                    if (!resp.ok) {
                        const errData = await resp.json().catch(() => ({}));
                        throw new Error(errData.detail || errData.error || `HTTP ${resp.status}`);
                    }
                    const ctype = (resp.headers.get('content-type') || '').toLowerCase();
                    if (ctype.includes('application/json')) {
                        const data = await resp.json();
                        if (data.success === false) throw new Error(data.error || data.detail || t('errUnknown'));
                        item.outputPath = data.output_path || data.path || state.settings.save_dir;
                        item.outputName = data.filename || fileBasename(item.outputPath);
                        lastLocalMp3Path = item.outputPath;
                        anySavedToDisk = true;
                    } else {
                        const blob = await resp.blob();
                        const stem = (item.file.name || 'audio').replace(/\.[^/.]+$/, '') || 'audio';
                        const dlName = filenameFromContentDisposition(resp.headers.get('content-disposition'), `${stem}.${fmt}`);
                        triggerBlobDownload(blob, dlName);
                        item.outputName = dlName;
                    }
                    item.status = 'done';
                    okCount += 1;
                } catch (err) {
                    item.status = 'error';
                    item.error = err.message || t('errUnknown');
                    lastErr = item.error;
                    failCount += 1;
                }
                renderConvertQueue();
            }

            if (failCount === 0 && okCount > 0) {
                const fmtLabel = fmt.toUpperCase() + (fmt === 'wav' || fmt === 'flac' ? '' : ` ${bitrate}`);
                if (anySavedToDisk) {
                    setActionStatusBanner(
                        'mp3LocalStatus',
                        'mp3LocalStatusText',
                        'mp3LocalOpenFolderBtn',
                        t('mp3ConvertSaved', { ok: okCount, total, format: fmtLabel, path: fileBasename(lastLocalMp3Path) }),
                        'success',
                        true,
                        lastLocalMp3Path
                    );
                } else {
                    setActionStatusBanner(
                        'mp3LocalStatus',
                        'mp3LocalStatusText',
                        'mp3LocalOpenFolderBtn',
                        t('mp3ConvertDone', { ok: okCount, total }),
                        'success',
                        false
                    );
                }
            } else if (failCount > 0) {
                setActionStatusBanner(
                    'mp3LocalStatus',
                    'mp3LocalStatusText',
                    'mp3LocalOpenFolderBtn',
                    t('convertPartialError', { ok: okCount, total, fail: failCount, err: lastErr }),
                    okCount > 0 ? 'warn' : 'error',
                    anySavedToDisk,
                    lastLocalMp3Path
                );
            }
        } finally {
            state.files.convertBusy = false;
            if ($('convertFormatSelect')) $('convertFormatSelect').disabled = false;
            syncConvertBitrateControl();
            setButtonBusy($('mp3ConvertBtn'), $('mp3ConvertSpinner'), $('mp3ConvertBtnText'), false, 'mp3Converting', 'mp3ConvertBtn');
            renderConvertQueue();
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
                const displayName = data.filename || fileBasename(lastMergedPath);
                if (textEl) {
                    textEl.textContent = t('mergeSuccess', { path: displayName });
                    textEl.title = lastMergedPath;
                }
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

        ['sidebarCookieDot', 'modalCookieDot', 'tabCookieDot'].forEach((id) => {
            const dot = $(id);
            if (dot) dot.classList.toggle('is-active', configured);
        });

        const sidebarLabel = $('sidebarCookiesLabel');
        const sidebarPill = $('sidebarCookiesPill');
        const pillText = configured
            ? t('cookiesActiveShort', { count: domains.length })
            : t('cookiesGuestShort');
        if (sidebarLabel) {
            sidebarLabel.textContent = pillText;
        }
        if (sidebarPill) {
            sidebarPill.title = pillText;
            sidebarPill.setAttribute('aria-label', pillText);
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
        const sidebarNav = document.querySelector('.sidebar-nav[role="tablist"]');
        document.querySelectorAll('.sidebar-nav .nav-item').forEach((btn) => {
            btn.addEventListener('click', () => {
                if (btn.dataset.view) switchView(btn.dataset.view);
            });
        });
        bindTablistKeyboardNav(sidebarNav, '.nav-item', (btn) => {
            if (btn.dataset.view) switchView(btn.dataset.view);
        });

        document.querySelectorAll('[data-toolbox-tab]').forEach((btn) => {
            btn.addEventListener('click', () => {
                if (btn.dataset.toolboxTab) switchToolboxTab(btn.dataset.toolboxTab);
            });
        });
        bindTablistKeyboardNav($('toolboxModeTabs'), '[data-toolbox-tab]', (btn) => {
            if (btn.dataset.toolboxTab) switchToolboxTab(btn.dataset.toolboxTab);
        });

        if ($('sidebarToggleBtn')) $('sidebarToggleBtn').addEventListener('click', toggleSidebar);
        if ($('mobileDrawerOpenBtn')) {
            $('mobileDrawerOpenBtn').addEventListener('click', () => setMobileDrawerOpen(true));
        }
        if ($('mobileDrawerBackdrop')) {
            $('mobileDrawerBackdrop').addEventListener('click', closeMobileDrawer);
        }
        if ($('mobileSettingsShortcutBtn')) {
            $('mobileSettingsShortcutBtn').addEventListener('click', () => openSettingsModal('general'));
        }
        if ($('settingsBtn')) $('settingsBtn').addEventListener('click', () => { closeMobileDrawer(); openSettingsModal('general'); });
        if ($('sidebarCookiesPill')) $('sidebarCookiesPill').addEventListener('click', () => { closeMobileDrawer(); openSettingsModal('cookies'); });
        if ($('dlModeStatusBtn')) $('dlModeStatusBtn').addEventListener('click', () => openSettingsModal('downloads'));
        if ($('communityBtn')) $('communityBtn').addEventListener('click', () => { closeMobileDrawer(); openCommunityModal(); });
        if ($('footerEngineStatusBtn')) $('footerEngineStatusBtn').addEventListener('click', () => { closeMobileDrawer(); openCommunityModal(); });
        window.addEventListener('resize', () => {
            if (!isMobileDrawerViewport()) {
                closeMobileDrawer();
                syncSidebarToggleUI();
            }
        });
        if ($('communityOpenLogsBtn')) $('communityOpenLogsBtn').addEventListener('click', openLogsFolder);
        if ($('communityCopyDiagBtn')) $('communityCopyDiagBtn').addEventListener('click', copyDiagnosticsInfo);

        document.querySelectorAll('.settings-tab-btn').forEach((btn) => {
            btn.addEventListener('click', () => {
                if (btn.dataset.settingsTab) switchSettingsTab(btn.dataset.settingsTab);
            });
        });
        bindTablistKeyboardNav($('settingsTabsBar'), '.settings-tab-btn', (btn) => {
            if (btn.dataset.settingsTab) switchSettingsTab(btn.dataset.settingsTab);
        });

        // Modal closes
        document.querySelectorAll('[data-close-modal]').forEach((btn) => {
            btn.addEventListener('click', () => closeModal(btn.getAttribute('data-close-modal')));
        });
        document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
            backdrop.addEventListener('click', (e) => {
                if (e.target === backdrop) backdrop.classList.add('hidden');
            });
        });

        // Settings modal controls
        if ($('themeLightBtn')) $('themeLightBtn').addEventListener('click', () => {
            state.themeTouchedByUser = true;
            state.settings.theme_explicit = true;
            applyTheme('light', { persistLocal: true });
            saveDesktopSettings({ theme: 'light' });
        });
        if ($('themeDarkBtn')) $('themeDarkBtn').addEventListener('click', () => {
            state.themeTouchedByUser = true;
            state.settings.theme_explicit = true;
            applyTheme('dark', { persistLocal: true });
            saveDesktopSettings({ theme: 'dark' });
        });
        const colorSchemeQuery = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
        if (colorSchemeQuery && typeof colorSchemeQuery.addEventListener === 'function') {
            colorSchemeQuery.addEventListener('change', (e) => {
                if (!getStoredDesktopTheme() && !state.themeTouchedByUser && !state.settings.theme_explicit) {
                    applyTheme(e.matches ? 'dark' : 'light', { persistLocal: false });
                }
            });
        }
        if ($('langZhBtn')) $('langZhBtn').addEventListener('click', () => { applyLanguage('zh'); saveDesktopSettings({ lang: 'zh' }); });
        if ($('langEnBtn')) $('langEnBtn').addEventListener('click', () => { applyLanguage('en'); saveDesktopSettings({ lang: 'en' }); });
        if ($('settingsAutoDlSwitch')) {
            $('settingsAutoDlSwitch').addEventListener('change', (e) => {
                const nextVal = e.target.checked ? 'on' : 'off';
                applyAutoDownload(nextVal, true);
                saveDesktopSettings({ auto_download: nextVal });
            });
        }
        if ($('settingsDefaultFmtSelect')) {
            $('settingsDefaultFmtSelect').addEventListener('change', (e) => {
                const fmt = e.target.value;
                applyDefaultFormat(fmt, true, true);
                saveDesktopSettings({ default_format: fmt });
            });
        }
        if ($('settingsMaxConcurrentSelect')) {
            $('settingsMaxConcurrentSelect').addEventListener('change', (e) => {
                const mc = Math.max(1, Math.min(6, Number(e.target.value || 3)));
                state.settings.max_concurrent = mc;
                saveDesktopSettings({ max_concurrent: mc });
            });
        }
        const saveProxyFromInput = async () => {
            const input = $('settingsProxyInput');
            if (!input) return;
            const raw = input.value.trim();
            try {
                const data = await apiJson('/api/desktop/settings', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ proxy_url: raw }),
                });
                const s = data.settings || data;
                applyDownloadsExtraSettings(s);
                showToast(s.proxy_url ? t('toastProxySaved') : t('toastProxyCleared'), 'success');
            } catch (err) {
                showToast(err.message || t('errProxyInvalid'), 'error');
            }
        };
        if ($('settingsProxyApplyBtn')) $('settingsProxyApplyBtn').addEventListener('click', saveProxyFromInput);
        if ($('settingsProxyInput')) {
            $('settingsProxyInput').addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    saveProxyFromInput();
                }
            });
        }
        if ($('settingsNotifySwitch')) {
            $('settingsNotifySwitch').addEventListener('change', (e) => {
                const nextVal = e.target.checked ? 'on' : 'off';
                state.settings.desktop_notify = nextVal;
                saveDesktopSettings({ desktop_notify: nextVal });
            });
        }
        if ($('settingsChooseFolderBtn')) $('settingsChooseFolderBtn').addEventListener('click', chooseFolder);
        if ($('settingsOpenFolderBtn')) $('settingsOpenFolderBtn').addEventListener('click', () => openFolder());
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
                        detectCollectionPromptFromInput();
                    }
                } catch (_) {}
            });
        }
        if ($('dlImportTxtBtn') && $('dlTxtFileInput')) {
            $('dlImportTxtBtn').addEventListener('click', () => $('dlTxtFileInput').click());
            $('dlTxtFileInput').addEventListener('change', async (e) => {
                const file = e.target.files && e.target.files[0];
                if (file) await importTxtFileIntoComposer(file);
                e.target.value = '';
            });
        }
        if ($('dlComposerCard')) {
            const card = $('dlComposerCard');
            card.addEventListener('dragenter', (e) => {
                if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files')) {
                    e.preventDefault();
                    card.classList.add('is-dragover');
                }
            });
            card.addEventListener('dragover', (e) => {
                if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files')) {
                    e.preventDefault();
                    card.classList.add('is-dragover');
                }
            });
            card.addEventListener('dragleave', (e) => {
                if (!card.contains(e.relatedTarget)) card.classList.remove('is-dragover');
            });
            card.addEventListener('drop', async (e) => {
                const files = e.dataTransfer && e.dataTransfer.files;
                if (files && files.length) {
                    e.preventDefault();
                    card.classList.remove('is-dragover');
                    await importTxtFileIntoComposer(files[0]);
                } else {
                    card.classList.remove('is-dragover');
                }
            });
        }
        if ($('dlClipboardWatchSwitch')) {
            $('dlClipboardWatchSwitch').addEventListener('change', (e) => {
                setClipboardWatch(e.target.checked, true);
            });
            try {
                if (localStorage.getItem('snapclone_desktop_clipboard_watch') === 'on') {
                    setClipboardWatch(true, false);
                }
            } catch (_) {}
        }
        window.addEventListener('focus', () => {
            if (state.clipboardWatch) checkClipboardForNewUrls(false);
        });
        if ($('dlUrlInput')) {
            let inputDetectTimer = null;
            $('dlUrlInput').addEventListener('input', () => {
                if (inputDetectTimer) clearTimeout(inputDetectTimer);
                inputDetectTimer = setTimeout(detectCollectionPromptFromInput, 120);
            });
        }
        if ($('dlExpandAllBtn')) $('dlExpandAllBtn').addEventListener('click', expandPendingCollectionToQueue);
        if ($('dlOpenInChannelBtn')) $('dlOpenInChannelBtn').addEventListener('click', openPendingCollectionInChannel);
        if ($('dlDismissCollectionBtn')) {
            $('dlDismissCollectionBtn').addEventListener('click', () => {
                if (state.pendingCollection && state.pendingCollection.url) {
                    state.dismissedCollectionUrls.add(state.pendingCollection.url);
                }
                hideCollectionBanner();
            });
        }
        if ($('dlClearBtn')) {
            $('dlClearBtn').addEventListener('click', () => {
                if ($('dlUrlInput')) $('dlUrlInput').value = '';
                showInlineAlert($('dlErrorBanner'), '');
                hideCollectionBanner();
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
        if ($('dlStopActiveBtn')) $('dlStopActiveBtn').addEventListener('click', stopActiveQueueDownloads);
        if ($('dlClearCompletedBtn')) {
            $('dlClearCompletedBtn').addEventListener('click', async () => {
                state.queue = state.queue.filter((q) => q.status !== 'completed' && q.status !== 'cancelled');
                renderQueue();
                if (state.channelItems.length) renderChannelTable();
                try {
                    await fetch('/api/desktop/tasks/clear-completed', { method: 'POST' });
                } catch (_) {}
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
                    if (item) {
                        item.selectedFormat = sel.value;
                        renderQueue();
                    }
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
                        showToast(t('toastCopiedUrl'), 'success');
                    } catch (_) {}
                } else if (act === 'reparse') {
                    await reparseQueueItemInPlace(item);
                } else if (act === 'redownload') {
                    await redownloadOtherFormat(item);
                } else if (act === 'transcribe') {
                    if ($('subUrlInput')) $('subUrlInput').value = item.url;
                    switchView('transcribe');
                    extractSubtitles();
                } else if (act === 'delete-file') {
                    await deleteCompletedItemFile(item);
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
                const checked = e.target.checked;
                getFilteredChannelItems().forEach((c) => { c.selected = checked; });
                renderChannelTable();
            });
        }
        if ($('chSearchInput')) {
            $('chSearchInput').addEventListener('input', (e) => {
                state.channelSearchQuery = e.target.value || '';
                renderChannelTable();
            });
        }
        if ($('chSearchClearBtn')) {
            $('chSearchClearBtn').addEventListener('click', () => {
                state.channelSearchQuery = '';
                if ($('chSearchInput')) {
                    $('chSearchInput').value = '';
                    $('chSearchInput').focus();
                }
                renderChannelTable();
            });
        }
        if ($('chSelectTop20Btn')) {
            $('chSelectTop20Btn').addEventListener('click', () => {
                const visible = getFilteredChannelItems();
                const topSet = new Set(visible.slice(0, 20).map((c) => c.id));
                state.channelItems.forEach((c) => { c.selected = topSet.has(c.id); });
                renderChannelTable();
            });
        }
        if ($('chSelectUnqueuedBtn')) {
            $('chSelectUnqueuedBtn').addEventListener('click', () => {
                const visibleIds = new Set(getFilteredChannelItems().map((c) => c.id));
                state.channelItems.forEach((c) => {
                    c.selected = visibleIds.has(c.id) && !isChannelItemInQueueOrDone(c);
                });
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
                }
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
        bindTablistKeyboardNav($('subModeTabsDesktop'), '.seg-tab', (btn) => {
            state.subtitles.mode = btn.dataset.mode || 'transcript';
            renderSubtitleContent();
        });
        if ($('subOpenCookiesBtn')) $('subOpenCookiesBtn').addEventListener('click', () => openSettingsModal('cookies'));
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
        bindTablistKeyboardNav($('subOsTabs'), '.sub-os-tab', (btn) => {
            state.subtitles.localGuideOsPinned = true;
            setLocalGuideOs(btn.dataset.os || 'macos');
        });
        if ($('subCopyMacCmdBtn')) {
            $('subCopyMacCmdBtn').addEventListener('click', async () => {
                const cmd = $('subMacCmdText') ? $('subMacCmdText').textContent.trim() : 'brew install whisper-cpp';
                try {
                    await navigator.clipboard.writeText(cmd);
                    showToast(`${t('subLocalCmdCopied')}${cmd}`, 'success');
                } catch (err) {
                    showToast(err.message || 'Copy failed', 'error');
                }
            });
        }
        if ($('subOpenWhisperDirBtn')) {
            $('subOpenWhisperDirBtn').addEventListener('click', async () => {
                try {
                    await apiJson('/api/desktop/open-whisper-folder', { method: 'POST' });
                } catch (err) {
                    showToast(err.message, 'error');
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
                            showToast(t('subModelDlDoneToast', { model: modelId }), 'success');
                        } else {
                            refreshWhisperDownloadStatus();
                        }
                    } catch (err) {
                        showToast(err.message, 'error');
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
                        showToast(err.message, 'error');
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
                        showToast(readyMsg, 'success');
                    } else {
                        showToast(t('subLocalRecheckStillMissing'));
                    }
                } catch (err) {
                    showToast(err.message, 'error');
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
                const subCheck = normalizeAndValidateMediaUrl($('subUrlInput') ? $('subUrlInput').value : '');
                if (!subCheck.valid) {
                    showInlineAlert($('subErrorBanner'), t('errInvalidUrl'), 'error');
                    if ($('subUrlInput')) $('subUrlInput').focus();
                    return;
                }
                const url = subCheck.url;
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
                        renderGroupedSubtitleOptions(sel, state.subtitles.tracks, { defaultTrackId: state.subtitles.tracks[0]?.id });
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
        if ($('subDlMainBtn')) {
            $('subDlMainBtn').addEventListener('click', (e) => {
                e.preventDefault();
                if (isSubtitleDownloadDisabled()) return;
                saveSubtitleToFolder(state.subtitles.downloadFmt || 'srt');
            });
        }
        if ($('subDlMenuToggle') && $('subDlMenu')) {
            $('subDlMenuToggle').addEventListener('click', (e) => {
                e.stopPropagation();
                if ($('subDlMenuToggle').disabled || isSubtitleDownloadDisabled()) {
                    closeDesktopSubDlMenu();
                    return;
                }
                const isHidden = $('subDlMenu').classList.toggle('hidden');
                $('subDlMenuToggle').setAttribute('aria-expanded', String(!isHidden));
            });
            [$('subDlSrtOpt'), $('subDlVttOpt'), $('subDlTxtOpt')].forEach((optEl) => {
                if (!optEl) return;
                optEl.addEventListener('click', (e) => {
                    e.preventDefault();
                    if (isSubtitleDownloadDisabled()) {
                        closeDesktopSubDlMenu();
                        return;
                    }
                    const chosenFmt = optEl.dataset.fmt || 'srt';
                    state.subtitles.downloadFmt = chosenFmt;
                    updateSubtitleDownloadLinks();
                    $('subDlMenu').classList.add('hidden');
                    $('subDlMenuToggle').setAttribute('aria-expanded', 'false');
                    saveSubtitleToFolder(chosenFmt);
                });
            });
        }

        // Convert & Merge & Cookies dropzones
        bindConvertDropzone();
        bindDropzone('mergeVideoDropzone', 'mergeVideoInput', 'mergeVideo', 'mergeVideoName');
        bindDropzone('mergeAudioDropzone', 'mergeAudioInput', 'mergeAudio', 'mergeAudioName');
        bindDropzone('cookiesDropzone', 'cookiesFileInput', 'cookies', 'cookiesFileName');

        if ($('convertFormatSelect')) $('convertFormatSelect').addEventListener('change', syncConvertBitrateControl);
        if ($('convertClearBtn')) $('convertClearBtn').addEventListener('click', clearConvertQueue);
        syncConvertBitrateControl();

        if ($('mp3ConvertBtn')) $('mp3ConvertBtn').addEventListener('click', convertLocalToMp3);
        if ($('mp3LocalOpenFolderBtn')) $('mp3LocalOpenFolderBtn').addEventListener('click', () => openFolder(lastLocalMp3Path || state.settings.save_dir));
        if ($('mergeSubmitBtn')) $('mergeSubmitBtn').addEventListener('click', submitMerge);
        if ($('mergeOpenFolderBtn')) $('mergeOpenFolderBtn').addEventListener('click', () => openFolder(lastMergedPath || state.settings.save_dir));
        if ($('cookiesUploadBtn')) $('cookiesUploadBtn').addEventListener('click', uploadCookies);
        if ($('cookiesDeleteBtn')) $('cookiesDeleteBtn').addEventListener('click', deleteCookies);
        if ($('updateActionBtn')) $('updateActionBtn').addEventListener('click', handleUpdateActionClick);
        if ($('updateModalConfirmBtn')) $('updateModalConfirmBtn').addEventListener('click', applyDesktopUpdate);
        if ($('settingsCheckUpdateBtn')) $('settingsCheckUpdateBtn').addEventListener('click', checkUpdatesManually);
        if ($('settingsOpenUpdateModalBtn')) $('settingsOpenUpdateModalBtn').addEventListener('click', handleUpdateActionClick);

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
                closeMobileDrawer();
                closeRowMoreMenu();
                closeModal('settingsModal');
                closeModal('communityModal');
                closeModal('updateModal');
                return;
            }
            if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey) {
                const viewByKey = { '1': 'download', '2': 'channel', '3': 'transcribe', '4': 'toolbox' };
                if (viewByKey[e.key]) {
                    e.preventDefault();
                    closeRowMoreMenu();
                    closeModal('settingsModal');
                    closeModal('communityModal');
                    closeModal('updateModal');
                    switchView(viewByKey[e.key]);
                    return;
                }
                if (e.key === ',') {
                    e.preventDefault();
                    closeRowMoreMenu();
                    closeModal('communityModal');
                    closeModal('updateModal');
                    openSettingsModal(state.activeSettingsTab || 'general');
                }
            }
        });

        window.addEventListener('beforeunload', (e) => {
            if (window.pywebview || state.update.applying) return;
            const hasActive = state.queue.some((q) => ['queued', 'downloading', 'merging', 'processing'].includes(q.status));
            if (hasActive) {
                e.preventDefault();
                e.returnValue = '';
            }
        });
    }

    // --- DESKTOP AUTO-UPDATER ---
    function getLocalActiveTaskCount() {
        const localCount = state.queue.filter((q) => ['queued', 'downloading', 'merging', 'processing'].includes(q.status)).length;
        const backendCount = Number(state.update.active_tasks || 0);
        return Math.max(localCount, backendCount);
    }

    function applyUpdateStatusPayload(data) {
        if (!data || typeof data !== 'object') return;
        state.update.enabled = data.enabled !== false;
        if (data.current_version) state.update.current_version = String(data.current_version);
        if (data.github_repo) state.update.github_repo = String(data.github_repo);
        state.update.status = String(data.status || 'idle');
        state.update.ready = Boolean(data.ready);
        state.update.available = Boolean(data.available);
        state.update.can_auto_restart = Boolean(data.can_auto_restart);
        state.update.install_mode = String(data.install_mode || 'none');
        state.update.release_name = String(data.release_name || '');
        state.update.release_notes = String(data.release_notes || '');
        state.update.release_url = String(data.release_url || '');
        state.update.progress = Number(data.progress || 0);
        state.update.active_tasks = Number(data.active_tasks || 0);

        const updateRow = $('settingsUpdateRow');
        if (updateRow) updateRow.classList.toggle('hidden', !state.update.enabled);

        renderUpdateUI();
        scheduleUpdatePolling();
    }

    function renderUpdateUI() {
        const btn = $('updateActionBtn');
        const lbl = $('updateActionLabel');
        const tabDot = $('tabUpdateDot');
        const aboutVer = $('aboutVersionBadge');
        const aboutRepo = $('aboutRepoLink');
        const statusEl = $('settingsUpdateStatusText');
        const modalActionBtn = $('settingsOpenUpdateModalBtn');

        const version = state.update.current_version || '1.0.0';
        const repo = state.update.github_repo || 'cyyberlilai/SnapClone';
        if (aboutVer) aboutVer.textContent = `v${version}`;
        if (aboutRepo) {
            aboutRepo.textContent = `${repo} ↗`;
            aboutRepo.href = `https://github.com/${repo}`;
        }

        const hasActionable = state.update.enabled && (state.update.ready || state.update.available);
        if (tabDot) tabDot.classList.toggle('hidden', !hasActionable);

        if (statusEl) {
            if (!state.update.enabled) {
                statusEl.textContent = t('settingsUpdateDisabled');
            } else if (state.update.ready) {
                statusEl.textContent = t('settingsUpdateStatusReady', { release: state.update.release_name || 'latest' });
            } else if (state.update.available) {
                statusEl.textContent = t('settingsUpdateStatusAvailable', { release: state.update.release_name || 'latest' });
            } else if (state.update.status === 'downloading') {
                statusEl.textContent = t('settingsUpdateStatusDownloading', { pct: Math.round(state.update.progress || 0) });
            } else {
                statusEl.textContent = t('settingsUpdateStatusIdle', { version });
            }
        }

        if (modalActionBtn) {
            modalActionBtn.classList.toggle('hidden', !hasActionable);
            modalActionBtn.disabled = Boolean(state.update.applying);
            if (state.update.applying) {
                modalActionBtn.textContent = t('restartingToUpdate');
            } else {
                modalActionBtn.textContent = t(state.update.ready ? 'restartToUpdate' : 'updateAvailableBtn');
            }
        }

        if (!btn || !lbl) return;

        if (!hasActionable) {
            btn.classList.add('hidden');
            btn.disabled = false;
            return;
        }

        btn.classList.remove('hidden');
        let actionText = '';
        if (state.update.applying) {
            btn.classList.remove('is-available');
            btn.disabled = true;
            actionText = t('restartingToUpdate');
        } else if (state.update.ready) {
            btn.disabled = false;
            btn.classList.remove('is-available');
            actionText = t('restartToUpdate');
        } else {
            btn.disabled = false;
            btn.classList.add('is-available');
            actionText = t('updateAvailableBtn');
        }
        lbl.textContent = actionText;
        btn.title = actionText;
        btn.setAttribute('aria-label', actionText);
    }

    function scheduleUpdatePolling() {
        if (state.update.pollTimer) {
            clearTimeout(state.update.pollTimer);
            state.update.pollTimer = null;
        }
        if (!state.update.enabled || state.update.ready) return;
        const intervalMs = ['checking', 'downloading'].includes(state.update.status) ? 5000 : 300000;
        state.update.pollTimer = setTimeout(refreshUpdateStatus, intervalMs);
    }

    async function refreshUpdateStatus() {
        try {
            const data = await apiJson('/api/desktop/update/status');
            applyUpdateStatusPayload(data);
        } catch (_) {
            scheduleUpdatePolling();
        }
    }

    function openUpdateModal(isReady) {
        const titleEl = $('updateModalTitle');
        const descEl = $('updateModalDesc');
        const warnEl = $('updateActiveWarn');
        const notesEl = $('updateNotesBody');
        const confirmBtn = $('updateModalConfirmBtn');

        if (titleEl) titleEl.textContent = t(isReady ? 'updateModalTitleReady' : 'updateModalTitleAvailable');
        if (descEl) descEl.textContent = t(isReady ? 'updateReadyDesc' : 'updateAvailableDesc');
        if (notesEl) notesEl.textContent = state.update.release_notes || t('updateNoNotes');

        const activeCount = getLocalActiveTaskCount();
        if (warnEl) {
            if (isReady && activeCount > 0) {
                warnEl.textContent = t('updateActiveTasksWarn', { count: activeCount });
                warnEl.classList.remove('hidden');
            } else {
                warnEl.classList.add('hidden');
                warnEl.textContent = '';
            }
        }
        if (confirmBtn) {
            confirmBtn.textContent = t(isReady ? 'restartToUpdate' : 'updateOpenReleaseBtn');
        }
        openModal('updateModal');
    }

    function handleUpdateActionClick() {
        if (state.update.applying) return;
        if (state.update.ready) {
            if (getLocalActiveTaskCount() > 0) {
                openUpdateModal(true);
            } else {
                applyDesktopUpdate();
            }
            return;
        }
        if (state.update.available) {
            openUpdateModal(false);
        }
    }

    async function applyDesktopUpdate() {
        if (state.update.applying) return;
        state.update.applying = true;
        renderUpdateUI();
        closeModal('updateModal');

        try {
            const data = await apiJson('/api/desktop/update/apply', { method: 'POST' });
            if (data.restarting) {
                return;
            }
            state.update.applying = false;
            renderUpdateUI();
            if (data.action === 'opened_installer') {
                showToast(t('updateOpenedInstallerToast'));
            } else if (data.action === 'opened_release') {
                showToast(t('updateOpenedReleaseToast'));
            }
        } catch (err) {
            state.update.applying = false;
            renderUpdateUI();
            showToast(t('errUnknown') + ': ' + err.message, 'error');
        }
    }

    async function checkUpdatesManually() {
        const btn = $('settingsCheckUpdateBtn');
        if (btn) {
            btn.disabled = true;
            btn.textContent = t('settingsCheckingUpdateBtn');
        }
        try {
            const data = await apiJson('/api/desktop/update/check?force=true', { method: 'POST' });
            applyUpdateStatusPayload(data);
            if (data.ready) {
                showToast(t('updateReadyToast'), 'success');
            } else if (data.status === 'downloading') {
                showToast(t('updateBgDownloadingToast'));
            } else if (data.available) {
                openUpdateModal(false);
            } else if (data.error) {
                showToast(t('updateCheckFailToast') + data.error, 'error');
            } else {
                showToast(t('updateUpToDateToast'), 'success');
            }
        } catch (err) {
            showToast(t('updateCheckFailToast') + err.message, 'error');
        } finally {
            if (btn) {
                btn.disabled = false;
                btn.textContent = t('settingsCheckUpdateBtn');
            }
        }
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
                    duration: task.duration || 0,
                    uploader: task.uploader || '',
                    filesize: task.estimated_bytes || 0,
                    total_bytes: task.total_bytes || task.downloaded_bytes || 0,
                    file_ext: task.file_ext || '',
                    formats: [{ id: task.format_id || 'best', label: task.format_id || 'Best' }],
                    default_format: task.format_id || 'best',
                }, 0);
                applyTaskSnapshot(item, task);
                state.queue.push(item);
            });
            renderQueue();
            if (state.channelItems.length) renderChannelTable();
            if (state.queue.some((q) => ['queued', 'downloading', 'merging'].includes(q.status))) {
                ensurePolling();
            }
        } catch (_) {}
    }

    // --- COMMUNITY / FEEDBACK & DIAGNOSTICS ---
    function renderDiagnosticsUI() {
        const d = state.diagnostics;
        const appVer = $('diagAppVersion');
        const ytdlpEl = $('diagYtdlpVersion');
        const ffmpegEl = $('diagFfmpegVersion');
        const platformEl = $('diagPlatform');
        const issueLink = $('communityIssueLink');
        const releasesLink = $('communityReleasesLink');

        const version = (d && d.app_version) || state.update.current_version || '1.0.0';
        if (appVer) appVer.textContent = `v${version}`;
        if (ytdlpEl) ytdlpEl.textContent = (d && d.yt_dlp_version) || '-';
        if (ffmpegEl) {
            if (d && d.ffmpeg_ready) {
                ffmpegEl.textContent = d.ffmpeg_version ? `v${d.ffmpeg_version}` : 'Ready';
            } else if (d) {
                ffmpegEl.textContent = t('diagFfmpegMissing');
            } else {
                ffmpegEl.textContent = '-';
            }
        }
        if (platformEl) {
            if (d && d.platform) {
                platformEl.textContent = d.python_version ? `${d.platform} · Py ${d.python_version}` : d.platform;
            } else {
                platformEl.textContent = '-';
            }
        }
        if (issueLink && d && d.new_issue_url) issueLink.href = d.new_issue_url;
        if (releasesLink && d && d.releases_url) releasesLink.href = d.releases_url;
    }

    function renderFooterEngineStatus() {
        const btn = $('footerEngineStatusBtn');
        if (!btn) return;
        const textEl = $('footerEngineText');
        const hasIssue = Boolean(state.engineConnectionError) || state.settings.ffmpeg_ready === false;
        const label = state.engineConnectionError
            ? t('footerEngineError')
            : (state.settings.ffmpeg_ready === false ? t('footerEngineAbnormal') : t('footerEngine'));

        btn.classList.toggle('is-ready', !hasIssue);
        btn.classList.toggle('is-error', hasIssue);
        btn.title = label;
        btn.setAttribute('aria-label', label);
        btn.setAttribute('data-tooltip', label);
        if (textEl) textEl.textContent = label;
    }

    async function loadDesktopDiagnostics() {
        try {
            const data = await apiJson('/api/desktop/diagnostics');
            state.diagnostics = data;
            state.engineConnectionError = false;
            if (typeof data.ffmpeg_ready === 'boolean') {
                state.settings.ffmpeg_ready = data.ffmpeg_ready;
                renderAboutEngineStatus();
            }
            renderDiagnosticsUI();
            renderFooterEngineStatus();
        } catch (_) {
            state.engineConnectionError = true;
            renderFooterEngineStatus();
        }
    }

    function openCommunityModal() {
        renderDiagnosticsUI();
        openModal('communityModal');
        if (!state.diagnostics) {
            loadDesktopDiagnostics();
        }
    }

    async function openLogsFolder() {
        try {
            await apiJson('/api/desktop/open-logs-folder', { method: 'POST' });
            showToast(t('toastOpenedLogsFolder'), 'success');
        } catch (err) {
            showToast(t('errOpenLogsFolder') + err.message, 'error');
        }
    }

    async function copyDiagnosticsInfo() {
        if (!state.diagnostics) {
            await loadDesktopDiagnostics();
        }
        const d = state.diagnostics || {};
        const lines = [
            `SnapClone Desktop: v${d.app_version || state.update.current_version || '1.0.0'}`,
            `yt-dlp: ${d.yt_dlp_version || 'unknown'}`,
            `FFmpeg: ${d.ffmpeg_ready ? (d.ffmpeg_version || 'ready') : 'not detected'}`,
            `Platform: ${d.platform || navigator.platform || 'unknown'} (Python ${d.python_version || '-'})`,
            `Logs Dir: ${d.logs_dir || '-'}`,
        ];
        try {
            await navigator.clipboard.writeText(lines.join('\n'));
            showToast(t('toastCopiedDiagnostics'), 'success');
        } catch (err) {
            showToast(t('errUnknown') + ': ' + err.message, 'error');
        }
    }

    // --- INIT ---
    document.addEventListener('DOMContentLoaded', async () => {
        bindEvents();
        renderFooterEngineStatus();
        renderQueue();
        await Promise.all([loadDesktopSettings(), refreshCookiesStatus(), loadExistingTasks(), refreshUpdateStatus(), loadDesktopDiagnostics()]);
    });
})();
