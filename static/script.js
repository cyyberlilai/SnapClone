document.addEventListener('DOMContentLoaded', () => {
    // --- 1. THEME & LANGUAGE LOGIC ---
    const themeToggleBtn = document.getElementById('themeToggleBtn');
    const themeIcon = document.getElementById('themeIcon');
    const langToggleBtn = document.getElementById('langToggleBtn');
    
    let currentTheme = localStorage.getItem('snapclone_theme') || 'light';
    let currentLang = localStorage.getItem('snapclone_lang') || 'zh';
    let cookiesState = { configured: false, domains: [] };
    let cookiesNoticeKey = '';
    let cookiesExpanded = false;

    const cookiesCard = document.getElementById('cookiesCard');
    const cookiesToggleBtn = document.getElementById('cookiesToggleBtn');
    const cookiesBody = document.getElementById('cookiesBody');
    const cookiesToggleLabel = document.getElementById('cookiesToggleLabel');
    const cookiesSummaryStatus = document.getElementById('cookiesSummaryStatus');
    const navCookiesPill = document.getElementById('navCookiesPill');
    const navCookiesPillText = document.getElementById('navCookiesPillText');
    const cookiesFileInput = document.getElementById('cookiesFileInput');
    const cookiesFileName = document.getElementById('cookiesFileName');
    const cookiesUploadBtn = document.getElementById('cookiesUploadBtn');
    const cookiesDeleteBtn = document.getElementById('cookiesDeleteBtn');
    const cookiesStatusEl = document.getElementById('cookiesStatus');
    const cookiesStateBadge = document.getElementById('cookiesStateBadge');
    const cookiesStateBadgeText = document.getElementById('cookiesStateBadgeText');
    const cookiesHelpToggle = document.getElementById('cookiesHelpToggle');
    const cookiesHelpBox = document.getElementById('cookiesHelpBox');
    const cookiesDropzone = document.getElementById('cookiesDropzone');
    const cookiesWorkspaceRow = document.getElementById('cookiesWorkspaceRow');
    const cookiesReadonlyBanner = document.getElementById('cookiesReadonlyBanner');
    const cookiesErrorEl = document.getElementById('cookiesError');
    const accessModal = document.getElementById('accessModal');
    const accessModalForm = document.getElementById('accessModalForm');
    const accessCodeInput = document.getElementById('accessCodeInput');
    const accessModalError = document.getElementById('accessModalError');
    const accessCancelBtn = document.getElementById('accessCancelBtn');
    const accessSubmitBtn = document.getElementById('accessSubmitBtn');
    let selectedCookiesFile = null;
    let cookiesHelpOpen = false;
    let authState = { protected: false, authenticated: true, mode: 'actions', cookies_readonly: false };
    let activeAccessModalPromise = null;

    const subTrackSelect = document.getElementById('subTrackSelect');
    const subtitlePanel = document.getElementById('subtitlePanel');
    const subPanelTitleFallback = document.getElementById('subPanelTitleFallback');
    const subModeTabs = document.getElementById('subModeTabs');
    const subModeTranscriptBtn = document.getElementById('subModeTranscriptBtn');
    const subModeTimestampedBtn = document.getElementById('subModeTimestampedBtn');
    const subModeCuesBtn = document.getElementById('subModeCuesBtn');
    const subCopyBtn = document.getElementById('subCopyBtn');
    const subCopyBtnLabel = document.getElementById('subCopyBtnLabel');
    const subDlSplit = document.getElementById('subDlSplit');
    const subDlMainBtn = document.getElementById('subDlMainBtn');
    const subDlMainLabel = document.getElementById('subDlMainLabel');
    const subDlMenuToggle = document.getElementById('subDlMenuToggle');
    const subDlMenu = document.getElementById('subDlMenu');
    const subDlSrtOpt = document.getElementById('subDlSrtOpt');
    const subDlVttOpt = document.getElementById('subDlVttOpt');
    const subDlTxtOpt = document.getElementById('subDlTxtOpt');
    const subHintBanner = document.getElementById('subHintBanner');
    const subHintText = document.getElementById('subHintText');
    const subAiFallbackRow = document.getElementById('subAiFallbackRow');
    const subAiTranscribeBtn = document.getElementById('subAiTranscribeBtn');
    const subAiTranscribeLabel = document.getElementById('subAiTranscribeLabel');
    const subAiEngineBadge = document.getElementById('subAiEngineBadge');
    const subGroqKeyInput = document.getElementById('subGroqKeyInput');
    const subGroqGuide = document.getElementById('subGroqGuide');
    let lastAsrInfo = null;
    if (subGroqKeyInput) {
        try {
            const savedKey = localStorage.getItem('snapclone_groq_key');
            if (savedKey) subGroqKeyInput.value = savedKey;
        } catch (_) {}
        subGroqKeyInput.addEventListener('input', () => {
            subGroqKeyInput.classList.remove('is-needs-key');
            try {
                const v = subGroqKeyInput.value.trim();
                if (v) localStorage.setItem('snapclone_groq_key', v);
                else localStorage.removeItem('snapclone_groq_key');
            } catch (_) {}
        });
    }
    const subPreviewBox = document.getElementById('subPreviewBox');
    const subStatsBar = document.getElementById('subStatsBar');
    const mp3Card = document.getElementById('mp3Card');
    const mp3ToggleBtn = document.getElementById('mp3ToggleBtn');
    const mp3Body = document.getElementById('mp3Body');
    const mp3ToggleLabel = document.getElementById('mp3ToggleLabel');
    const mp3Dropzone = document.getElementById('mp3Dropzone');
    const mp3FileInput = document.getElementById('mp3FileInput');
    const mp3FileName = document.getElementById('mp3FileName');
    const mp3ConvertBtn = document.getElementById('mp3ConvertBtn');
    const mp3StatusMsg = document.getElementById('mp3StatusMsg');
    const mp3ErrorEl = document.getElementById('mp3Error');

    let currentExtractedUrl = '';
    let lastExtractedInputUrl = '';
    let currentMediaTitle = 'video';
    let currentPartsState = null;
    let partBatchFeedbackTimer = null;
    let subtitleTracks = [];
    let subtitleContent = { cues: [], plain_text: '', srt_text: '', vtt_text: '' };
    let subtitleMode = 'transcript';
    let subtitleDownloadFmt = 'srt';
    let currentSearchMode = 'video';
    let pendingToolAction = '';
    let isPartSwitchExtract = false;
    let mp3Expanded = false;
    let selectedMp3File = null;
    let currentBatchType = 'thumb';
    let importedBatchFileName = '';
    let thumbJobRunning = false;
    let videoJobRunning = false;
    let thumbPanelHasData = false;
    let videoPanelHasData = false;
    let thumbBatchPanel = null;
    let videoBatchPanel = null;
    let syncBatchCardUi = null;
    let syncSingleDlProgressLanguage = null;
    let activeSingleDlCleanup = null;
    let deskMacArch = 'arm64';
    const deskCtaRow = document.getElementById('deskCtaRow');
    const deskWinDlBtn = document.getElementById('deskWinDlBtn');
    const deskMacDlBtn = document.getElementById('deskMacDlBtn');
    const deskSpecNote = document.getElementById('deskSpecNote');
    const deskMacArmBtn = document.getElementById('deskMacArmBtn');
    const deskMacIntelBtn = document.getElementById('deskMacIntelBtn');

    function applyTheme(theme) {
        if (theme === 'dark') {
            document.documentElement.classList.add('dark-mode');
            if (themeIcon) themeIcon.textContent = '🌙';
        } else {
            document.documentElement.classList.remove('dark-mode');
            if (themeIcon) themeIcon.textContent = '☀️';
        }
    }

    applyTheme(currentTheme);
    const langBoxPrimary = document.getElementById('langBoxPrimary');
    const langBoxSecondary = document.getElementById('langBoxSecondary');

    let searchModeReady = false;

    function applyLanguage(lang) {
        window.setLanguage(lang);
        if (searchModeReady && typeof setSearchMode === 'function') {
            setSearchMode(currentSearchMode);
        }
        renderCookiesStatus(cookiesState);
        if (typeof setCookiesExpanded === 'function') {
            setCookiesExpanded(cookiesExpanded);
        }
        if (typeof setMp3Expanded === 'function') {
            setMp3Expanded(mp3Expanded);
        }
        if (typeof refreshSubtitleLanguageLabels === 'function') {
            refreshSubtitleLanguageLabels();
        }
        if (typeof syncDesktopMacArch === 'function') {
            syncDesktopMacArch();
        }
        const mp3NameEl = document.getElementById('mp3FileName');
        if (mp3NameEl) {
            mp3NameEl.textContent = selectedMp3File ? selectedMp3File.name : window.t('noFileChosen');
        }
        if (cookiesFileName) {
            cookiesFileName.textContent = selectedCookiesFile ? selectedCookiesFile.name : window.t('noFileChosen');
        }
        if (typeof syncBatchCardUi === 'function') {
            syncBatchCardUi();
        }
        if (typeof syncSingleDlProgressLanguage === 'function') {
            syncSingleDlProgressLanguage();
        }
        if (typeof syncAllBatchPanels === 'function') {
            syncAllBatchPanels();
        }
        if (typeof currentPartsState !== 'undefined' && currentPartsState && typeof renderPartsBar === 'function') {
            renderPartsBar(currentPartsState);
        }
        if (lang === 'zh') {
            langBoxPrimary.textContent = '中';
            langBoxSecondary.textContent = 'En';
        } else {
            langBoxPrimary.textContent = 'En';
            langBoxSecondary.textContent = '中';
        }
    }

    applyLanguage(currentLang);

    const _rawFetch = window.fetch.bind(window);

    function promptAccessCodeModal() {
        if (activeAccessModalPromise) return activeAccessModalPromise;
        if (!accessModal || !accessModalForm || !accessCodeInput) {
            return Promise.resolve(false);
        }

        activeAccessModalPromise = new Promise((resolve) => {
            const finish = (ok) => {
                accessModal.classList.add('hidden');
                accessModalForm.removeEventListener('submit', onSubmit);
                if (accessCancelBtn) accessCancelBtn.removeEventListener('click', onCancel);
                accessModal.removeEventListener('click', onBackdrop);
                document.removeEventListener('keydown', onEsc);
                activeAccessModalPromise = null;
                resolve(ok);
            };

            const onCancel = () => finish(false);
            const onBackdrop = (e) => {
                if (e.target === accessModal) finish(false);
            };
            const onEsc = (e) => {
                if (e.key === 'Escape') finish(false);
            };

            const onSubmit = async (e) => {
                e.preventDefault();
                const code = (accessCodeInput.value || '').trim();
                if (!code) {
                    if (accessModalError) {
                        accessModalError.textContent = window.t('accessEmptyErr');
                        accessModalError.classList.remove('hidden');
                    }
                    return;
                }
                if (accessModalError) accessModalError.classList.add('hidden');
                if (accessSubmitBtn) {
                    accessSubmitBtn.disabled = true;
                    accessSubmitBtn.textContent = window.t('accessVerifyingBtn');
                }
                try {
                    const verifyResp = await _rawFetch('/api/auth/verify', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ code }),
                    });
                    const verifyData = await verifyResp.json().catch(() => ({}));
                    if (!verifyResp.ok || !verifyData.success) {
                        throw new Error(verifyData.detail || window.t('errUnknown'));
                    }
                    authState.authenticated = true;
                    accessCodeInput.value = '';
                    finish(true);
                } catch (err) {
                    if (accessModalError) {
                        accessModalError.textContent = err.message;
                        accessModalError.classList.remove('hidden');
                    }
                } finally {
                    if (accessSubmitBtn) {
                        accessSubmitBtn.disabled = false;
                        accessSubmitBtn.textContent = window.t('accessSubmitBtn');
                    }
                }
            };

            if (accessModalError) {
                accessModalError.classList.add('hidden');
                accessModalError.textContent = '';
            }
            if (accessSubmitBtn) {
                accessSubmitBtn.disabled = false;
                accessSubmitBtn.textContent = window.t('accessSubmitBtn');
            }
            accessModal.classList.remove('hidden');
            accessModalForm.addEventListener('submit', onSubmit);
            if (accessCancelBtn) accessCancelBtn.addEventListener('click', onCancel);
            accessModal.addEventListener('click', onBackdrop);
            document.addEventListener('keydown', onEsc);
            setTimeout(() => accessCodeInput.focus(), 30);
        });

        return activeAccessModalPromise;
    }

    window.fetch = async (input, init) => {
        const resp = await _rawFetch(input, init);
        const reqUrl = typeof input === 'string' ? input : (input && input.url) || '';
        if (resp.status === 401 && reqUrl.includes('/api/') && !reqUrl.includes('/api/auth/')) {
            const unlocked = await promptAccessCodeModal();
            if (unlocked) {
                return _rawFetch(input, init);
            }
        }
        return resp;
    };

    async function refreshAuthState() {
        try {
            const resp = await _rawFetch('/api/auth/state');
            if (resp.ok) {
                authState = await resp.json();
                renderCookiesStatus(cookiesState);
            }
        } catch (_) {}
    }
    refreshAuthState();

    document.querySelectorAll('[data-tooltip]').forEach((el) => {
        el.addEventListener('click', (e) => {
            el.classList.add('tooltip-suppressed');
            if (e.detail > 0) el.blur();
        });
        el.addEventListener('pointerleave', () => {
            el.classList.remove('tooltip-suppressed');
        });
        el.addEventListener('mouseleave', () => {
            el.classList.remove('tooltip-suppressed');
        });
    });

    langToggleBtn.addEventListener('click', () => {
        currentLang = (currentLang === 'zh') ? 'en' : 'zh';
        localStorage.setItem('snapclone_lang', currentLang);
        applyLanguage(currentLang);
    });

    themeToggleBtn.addEventListener('click', () => {
        currentTheme = (currentTheme === 'light') ? 'dark' : 'light';
        localStorage.setItem('snapclone_theme', currentTheme);
        applyTheme(currentTheme);
    });

    const navbar = document.querySelector('.navbar');
    if (navbar) {
        const syncNavbarScrollState = () => {
            navbar.classList.toggle('is-scrolled', window.scrollY > 48);
        };
        syncNavbarScrollState();
        window.addEventListener('scroll', syncNavbarScrollState, { passive: true });
    }

    // --- 2. COMMON UTILS ---
    function showError(msg, elId = 'error') {
        const el = document.getElementById(elId);
        const iconSvg = `
            <svg viewBox="0 0 24 24" style="width: 1.2rem; height: 1.2rem; flex-shrink: 0;" xmlns="http://www.w3.org/2000/svg">
                <circle cx="12" cy="12" r="10" fill="currentColor"/>
                <text x="12" y="18" fill="white" font-family="Georgia, serif" font-weight="900" font-style="italic" font-size="16" text-anchor="middle">i</text>
            </svg>
        `;
        el.innerHTML = `${iconSvg} <span>${msg}</span>`;
        el.classList.remove('hidden');
    }

    async function triggerDownload(url, filename) {
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
    }

    // --- 3. SINGLE LINK EXTRACTION ---
    const searchModeTabs = document.getElementById('searchModeTabs');
    const urlInput = document.getElementById('urlInput');
    const extractBtn = document.getElementById('extractBtn');
    const extractBtnLabel = document.getElementById('extractBtnLabel');
    const loading = document.getElementById('loading');

    const mobileSearchQuery = window.matchMedia ? window.matchMedia('(max-width: 640px)') : null;
    const SEARCH_MODE_CONFIG = {
        video: { placeholderKey: 'inputPlaceholder', mobilePlaceholderKey: 'inputPlaceholderMobile', btnKey: 'extractBtn' },
        mp3: { placeholderKey: 'urlPlaceholderMp3', mobilePlaceholderKey: 'urlPlaceholderMp3Mobile', btnKey: 'extractBtnMp3' },
        subtitles: { placeholderKey: 'urlPlaceholderSubtitles', mobilePlaceholderKey: 'urlPlaceholderSubtitlesMobile', btnKey: 'extractBtnSubtitles' },
    };
    searchModeReady = true;

    function setSearchMode(mode) {
        const nextMode = SEARCH_MODE_CONFIG[mode] ? mode : 'video';
        currentSearchMode = nextMode;
        const cfg = SEARCH_MODE_CONFIG[nextMode];
        const useMobilePlaceholder = Boolean(mobileSearchQuery && mobileSearchQuery.matches);
        const placeholderKey = (useMobilePlaceholder && cfg.mobilePlaceholderKey) ? cfg.mobilePlaceholderKey : cfg.placeholderKey;
        if (searchModeTabs) {
            searchModeTabs.querySelectorAll('.search-mode-btn').forEach((btn) => {
                const active = btn.dataset.searchMode === nextMode;
                btn.classList.toggle('is-active', active);
                btn.setAttribute('aria-selected', String(active));
            });
        }
        if (urlInput) {
            urlInput.setAttribute('data-i18n-placeholder', placeholderKey);
            urlInput.placeholder = window.t(placeholderKey);
        }
        if (extractBtnLabel) {
            extractBtnLabel.setAttribute('data-i18n', cfg.btnKey);
            extractBtnLabel.textContent = window.t(cfg.btnKey);
        }
    }

    if (mobileSearchQuery) {
        const onViewportChange = () => setSearchMode(currentSearchMode);
        if (typeof mobileSearchQuery.addEventListener === 'function') {
            mobileSearchQuery.addEventListener('change', onViewportChange);
        } else if (typeof mobileSearchQuery.addListener === 'function') {
            mobileSearchQuery.addListener(onViewportChange);
        }
    }

    if (searchModeTabs) {
        searchModeTabs.querySelectorAll('.search-mode-btn').forEach((btn) => {
            btn.addEventListener('click', () => {
                setSearchMode(btn.dataset.searchMode || 'video');
                if (urlInput && !urlInput.value.trim()) {
                    urlInput.focus();
                }
            });
        });
    }
    setSearchMode(currentSearchMode);
    const resultDiv = document.getElementById('result');
    const thumbPreviewWrap = document.getElementById('thumbPreviewWrap');
    const thumbnail = document.getElementById('thumbnail');
    const mediaTitle = document.getElementById('mediaTitle');
    const mediaMetaBar = document.getElementById('mediaMetaBar');
    let thumbLoadSeq = 0;
    const dlVideoBtn = document.getElementById('dlVideoBtn');
    const dlThumbnailBtn = document.getElementById('dlThumbnailBtn');
    const dlAudioBtn = document.getElementById('dlAudioBtn');
    const extractSubBtn = document.getElementById('extractSubBtn');
    const resultDlProgress = document.getElementById('resultDlProgress');
    const resultDlPhaseText = document.getElementById('resultDlPhaseText');
    const resultDlPercentText = document.getElementById('resultDlPercentText');
    const resultDlFill = document.getElementById('resultDlFill');
    const mediaPartBar = document.getElementById('mediaPartBar');
    const mediaPartBadge = document.getElementById('mediaPartBadge');
    const mediaPartSelect = document.getElementById('mediaPartSelect');
    const mediaPartAddBatchBtn = document.getElementById('mediaPartAddBatchBtn');
    const mediaPartDownloadAllBtn = document.getElementById('mediaPartDownloadAllBtn');

    function formatMediaDuration(val) {
        if (typeof val === 'string' && val.includes(':')) {
            return val.trim();
        }
        const total = Math.max(0, Math.floor(Number(val) || 0));
        if (!total) return '';
        const h = Math.floor(total / 3600);
        const m = Math.floor((total % 3600) / 60);
        const s = total % 60;
        const mm = String(m).padStart(2, '0');
        const ss = String(s).padStart(2, '0');
        return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
    }

    function formatMediaFilesize(val) {
        if (typeof val === 'string' && val.trim() && Number.isNaN(Number(val))) {
            const cleaned = val.trim();
            return cleaned.startsWith('~') ? cleaned : `~${cleaned}`;
        }
        const bytes = Number(val) || 0;
        if (bytes <= 0) return '';
        const KB = 1024;
        const MB = KB * 1024;
        const GB = MB * 1024;
        if (bytes >= GB) {
            const g = (bytes / GB).toFixed(bytes >= 10 * GB ? 1 : 2).replace(/\.?0+$/, '');
            return `~${g} GB`;
        }
        if (bytes >= MB) {
            const m = bytes >= 10 * MB
                ? String(Math.round(bytes / MB))
                : (bytes / MB).toFixed(1).replace(/\.0$/, '');
            return `~${m} MB`;
        }
        if (bytes >= KB) {
            return `~${Math.round(bytes / KB)} KB`;
        }
        return `~${Math.round(bytes)} B`;
    }

    function renderMediaMeta(data) {
        if (!mediaMetaBar) return;
        const items = [];
        const fmt = String((data && data.format) || '').trim().toUpperCase();
        const dur = formatMediaDuration(data && data.duration);
        const size = formatMediaFilesize(data && data.filesize);
        if (fmt) items.push({ text: fmt, isFormat: true });
        if (dur) items.push({ text: dur, isFormat: false });
        if (size) items.push({ text: size, isFormat: false });

        mediaMetaBar.innerHTML = '';
        if (!items.length) {
            mediaMetaBar.classList.add('hidden');
            return;
        }
        items.forEach((item, idx) => {
            if (idx > 0) {
                const sep = document.createElement('span');
                sep.className = 'media-meta-sep';
                sep.setAttribute('aria-hidden', 'true');
                sep.textContent = '·';
                mediaMetaBar.appendChild(sep);
            }
            const span = document.createElement('span');
            span.className = item.isFormat ? 'media-meta-item is-format' : 'media-meta-item';
            span.textContent = item.text;
            mediaMetaBar.appendChild(span);
        });
        mediaMetaBar.classList.remove('hidden');
    }

    function resetThumbnailPreview() {
        thumbLoadSeq += 1;
        if (thumbPreviewWrap) {
            thumbPreviewWrap.classList.add('hidden');
            thumbPreviewWrap.classList.remove('is-loading', 'is-loaded');
        }
        if (thumbnail) {
            thumbnail.onload = null;
            thumbnail.onerror = null;
            thumbnail.removeAttribute('src');
            thumbnail.style.display = '';
        }
    }

    function setThumbnailPreview(rawThumbUrl) {
        if (!rawThumbUrl || !thumbnail) {
            resetThumbnailPreview();
            if (dlThumbnailBtn) dlThumbnailBtn.classList.add('hidden');
            return;
        }
        const seq = ++thumbLoadSeq;
        const proxiedThumb = `/api/proxy-image?url=${encodeURIComponent(rawThumbUrl)}`;
        const downloadThumb = `/api/proxy-image?url=${encodeURIComponent(rawThumbUrl)}&download=true`;

        if (thumbPreviewWrap) {
            thumbPreviewWrap.classList.remove('hidden', 'is-loaded');
            thumbPreviewWrap.classList.add('is-loading');
        }
        thumbnail.style.display = 'block';

        const onReady = () => {
            if (seq !== thumbLoadSeq) return;
            if (thumbPreviewWrap) {
                thumbPreviewWrap.classList.remove('is-loading');
                thumbPreviewWrap.classList.add('is-loaded');
            }
        };
        const onFail = () => {
            if (seq !== thumbLoadSeq) return;
            if (thumbPreviewWrap) {
                thumbPreviewWrap.classList.remove('is-loading', 'is-loaded');
                thumbPreviewWrap.classList.add('hidden');
            }
            thumbnail.style.display = 'none';
        };

        thumbnail.onload = onReady;
        thumbnail.onerror = onFail;
        if (thumbnail.getAttribute('src') !== proxiedThumb) {
            thumbnail.removeAttribute('src');
        }
        thumbnail.src = proxiedThumb;
        if (thumbnail.complete && thumbnail.naturalWidth > 0) {
            onReady();
        }

        if (dlThumbnailBtn) {
            dlThumbnailBtn.href = downloadThumb;
            dlThumbnailBtn.classList.remove('hidden');
        }
    }

    function formatPartDuration(secs) {
        const total = Math.max(0, Math.floor(Number(secs) || 0));
        if (!total) return '';
        const h = Math.floor(total / 3600);
        const m = Math.floor((total % 3600) / 60);
        const s = total % 60;
        const mm = String(m).padStart(2, '0');
        const ss = String(s).padStart(2, '0');
        return h > 0 ? ` (${h}:${mm}:${ss})` : ` (${mm}:${ss})`;
    }

    function renderPartsBar(parts) {
        if (!mediaPartBar || !mediaPartSelect || !mediaPartBadge) return;
        const items = parts && Array.isArray(parts.items) ? parts.items : [];
        if (items.length <= 1) {
            currentPartsState = null;
            mediaPartBar.classList.add('hidden');
            mediaPartSelect.innerHTML = '';
            return;
        }
        currentPartsState = parts;
        const curr = Number(parts.current_index || 1);
        const total = Number(parts.total || items.length);
        mediaPartBadge.textContent = (window.t('mediaPartBadgeTpl') || '多 P 合集 · 当前 P{curr} / 共 {total} P')
            .replace('{curr}', String(curr))
            .replace('{total}', String(total));
        mediaPartSelect.innerHTML = '';
        items.forEach((it) => {
            const opt = document.createElement('option');
            opt.value = it.url;
            const partTitle = (it.title || `P${it.index}`).trim();
            opt.textContent = `P${it.index} · ${partTitle}${formatPartDuration(it.duration)}`;
            if (Number(it.index) === curr) opt.selected = true;
            mediaPartSelect.appendChild(opt);
        });
        if (mediaPartDownloadAllBtn) {
            const dlTpl = window.t('mediaPartDownloadAllBtn') || '全部下载 ({count} P)';
            mediaPartDownloadAllBtn.textContent = dlTpl.replace('{count}', String(total));
        }
        if (mediaPartAddBatchBtn) {
            mediaPartAddBatchBtn.classList.remove('is-added');
            mediaPartAddBatchBtn.textContent = window.t('mediaPartAddBatchBtn') || '加入批量';
        }
        mediaPartBar.classList.remove('hidden');
    }

    function populateBatchFromParts() {
        const items = currentPartsState && Array.isArray(currentPartsState.items)
            ? currentPartsState.items
            : [];
        const urls = items.map((it) => String(it && it.url ? it.url : '').trim()).filter(Boolean);
        if (!urls.length) return 0;
        const safeBase = String(currentMediaTitle || 'anthology')
            .replace(/[\\/:*?"<>|\r\n]+/g, '_')
            .trim()
            .slice(0, 48) || 'anthology';
        if (typeof setBatchUrlsContent === 'function') {
            setBatchUrlsContent(urls.join('\n'), `${safeBase}_${urls.length}P.txt`);
        }
        return urls.length;
    }

    if (mediaPartAddBatchBtn) {
        mediaPartAddBatchBtn.addEventListener('click', () => {
            const count = populateBatchFromParts();
            if (!count) return;
            mediaPartAddBatchBtn.classList.add('is-added');
            mediaPartAddBatchBtn.textContent = (window.t('mediaPartAddedBatchBtn') || '已加入批量 ({count})')
                .replace('{count}', String(count));
            clearTimeout(partBatchFeedbackTimer);
            partBatchFeedbackTimer = setTimeout(() => {
                mediaPartAddBatchBtn.classList.remove('is-added');
                mediaPartAddBatchBtn.textContent = window.t('mediaPartAddBatchBtn') || '加入批量';
            }, 2000);
            const batchTarget = document.getElementById('batchCard');
            if (batchTarget) {
                batchTarget.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }
        });
    }

    if (mediaPartDownloadAllBtn) {
        mediaPartDownloadAllBtn.addEventListener('click', () => {
            const count = populateBatchFromParts();
            if (!count) return;
            if (typeof setBatchType === 'function') setBatchType('video');
            const batchTarget = document.getElementById('batchCard');
            const startBtn = document.getElementById('batchActionBtn');
            if (batchTarget) {
                batchTarget.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }
            if (startBtn) startBtn.click();
        });
    }

    if (mediaPartSelect) {
        mediaPartSelect.addEventListener('change', () => {
            const nextUrl = mediaPartSelect.value;
            if (!nextUrl || !urlInput || !extractBtn) return;
            const keepSubOpen = subtitlePanel && !subtitlePanel.classList.contains('hidden');
            if (keepSubOpen) pendingToolAction = 'subtitles';
            isPartSwitchExtract = true;
            urlInput.value = nextUrl;
            if (typeof syncUrlClearBtn === 'function') syncUrlClearBtn();
            extractBtn.click();
        });
    }

    const urlClearBtn = document.getElementById('urlClearBtn');

    function syncUrlClearBtn() {
        if (!urlClearBtn || !urlInput) return;
        urlClearBtn.classList.toggle('hidden', urlInput.value.length === 0);
    }

    if (urlInput) {
        urlInput.addEventListener('input', syncUrlClearBtn);
        urlInput.addEventListener('change', syncUrlClearBtn);
        syncUrlClearBtn();
    }

    if (urlClearBtn) {
        urlClearBtn.addEventListener('click', () => {
            if (!urlInput) return;
            urlInput.value = '';
            syncUrlClearBtn();
            const errEl = document.getElementById('error');
            if (errEl) errEl.classList.add('hidden');
            urlInput.focus();
        });
    }

    urlInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            extractBtn.click();
        }
    });

    extractBtn.addEventListener('click', async () => {
        const url = urlInput.value.trim();
        if (!url) return showError(window.t('errInvalidUrl'));

        document.getElementById('error').classList.add('hidden');
        resultDiv.classList.add('hidden');
        loading.classList.remove('hidden');
        extractBtn.disabled = true;

        try {
            const resp = await fetch('/api/extract', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ url })
            });
            const data = await resp.json();

            if (data.success) {
                currentExtractedUrl = data.original_url || url;
                lastExtractedInputUrl = url;
                currentMediaTitle = data.title || 'video';
                mediaTitle.textContent = data.title;
                renderMediaMeta(data);
                renderPartsBar(data.parts);
                setThumbnailPreview(data.thumbnail);
                
                dlVideoBtn.href = `/api/download?url=${encodeURIComponent(currentExtractedUrl)}`;
                if (dlAudioBtn) {
                    dlAudioBtn.href = `/api/download-audio?url=${encodeURIComponent(currentExtractedUrl)}`;
                }
                if (subtitlePanel) subtitlePanel.classList.add('hidden');
                if (typeof activeSingleDlCleanup === 'function') {
                    activeSingleDlCleanup(true);
                } else if (resultDlProgress) {
                    resultDlProgress.classList.add('hidden');
                    resultDlProgress.classList.remove('is-done', 'is-indeterminate');
                }
                subtitleTrackRequestSeq += 1;
                clearSubtitleHint();
                resultDiv.classList.remove('hidden');

                const partSwitchOnly = isPartSwitchExtract;
                isPartSwitchExtract = false;
                const actionToRun = pendingToolAction
                    || (currentSearchMode === 'subtitles' ? 'subtitles' : '')
                    || (!partSwitchOnly && currentSearchMode === 'mp3' ? 'mp3' : '');
                pendingToolAction = '';
                if (actionToRun === 'subtitles' && typeof fetchAndRenderSubtitles === 'function') {
                    await fetchAndRenderSubtitles();
                } else {
                    resultDiv.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                    if ((actionToRun === 'mp3' || actionToRun === 'youtube-mp3') && dlAudioBtn) {
                        dlAudioBtn.click();
                    }
                }
            } else {
                showError(window.t('errParseFail') + (data.error || window.t('errUnknown')));
            }
        } catch (e) {
            showError(window.t('errNetworkReq') + e.message);
        } finally {
            isPartSwitchExtract = false;
            loading.classList.add('hidden');
            extractBtn.disabled = false;
        }
    });

    function bindFileDropzone(dropzoneEl, inputEl, onSelect) {
        if (inputEl) {
            inputEl.addEventListener('change', () => {
                onSelect(inputEl.files[0]);
            });
        }
        if (dropzoneEl) {
            ['dragenter', 'dragover'].forEach((evt) => {
                dropzoneEl.addEventListener(evt, (e) => {
                    e.preventDefault();
                    dropzoneEl.classList.add('is-dragover');
                });
            });
            ['dragleave', 'drop'].forEach((evt) => {
                dropzoneEl.addEventListener(evt, (e) => {
                    e.preventDefault();
                    dropzoneEl.classList.remove('is-dragover');
                });
            });
            dropzoneEl.addEventListener('drop', (e) => {
                const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
                if (file) onSelect(file);
            });
        }
    }

    function summarizeBatchFailureReason(rawError) {
        const raw = String(rawError || '').trim();
        if (!raw) return window.t('errUnknown');
        const lower = raw.toLowerCase();
        if (lower.includes('failed to resolve') || lower.includes('nameresolutionerror') || lower.includes('nodename nor servname')) {
            return window.t('batchFailErrDns');
        }
        if (lower.includes('timed out') || lower.includes('timeouterror')) {
            return window.t('batchFailErrTimeout');
        }
        if (lower.includes('http error 403') || lower.includes('status 403')) {
            return window.t('batchFailErr403');
        }
        if (lower.includes('http error 404') || lower.includes('status 404')) {
            return window.t('batchFailErr404');
        }
        if (lower.includes('only available when logged in') || lower.includes('private video') || lower.includes('sign in')) {
            return window.t('batchFailErrAuth');
        }
        if (lower.includes('unsupported url')) {
            return window.t('batchFailErrUnsupported');
        }
        return raw
            .replace(/^ERROR:\s*/i, '')
            .replace(/^\[[^\]]+\]\s*[^:]{1,48}:\s*/i, '')
            .replace(/\s*\(caused by[\s\S]*$/i, '')
            .replace(/\s+/g, ' ')
            .trim() || raw;
    }

    function renderBatchFailures(boxEl, failures) {
        if (!boxEl) return;
        const list = Array.isArray(failures) ? failures : [];
        if (!list.length) {
            boxEl.classList.add('hidden');
            boxEl.innerHTML = '';
            return;
        }
        const title = window.t('batchFailSummaryTitle').replace('{fail}', String(list.length));
        const rawToggleLabel = window.t('batchFailRawToggle');
        const itemsHtml = list.map((item) => {
            const rawUrl = String(item.url || '');
            const rawErr = String(item.error || window.t('errUnknown'));
            const summary = summarizeBatchFailureReason(rawErr);
            const showRaw = rawErr && rawErr !== summary;
            const rawHtml = showRaw
                ? `<details class="batch-failure-raw"><summary>${escapeHtml(rawToggleLabel)}</summary><code>${escapeHtml(rawErr)}</code></details>`
                : '';
            return (
                `<li class="batch-failure-item">` +
                `<div class="batch-failure-url" title="${escapeHtml(rawUrl)}">#${escapeHtml(String(item.index || '?'))} · ${escapeHtml(rawUrl)}</div>` +
                `<div class="batch-failure-reason-row">` +
                `<div class="batch-failure-reason" title="${escapeHtml(rawErr)}">${escapeHtml(summary)}</div>` +
                `${rawHtml}` +
                `</div>` +
                `</li>`
            );
        }).join('');
        boxEl.innerHTML = `<div class="batch-failures-title">${escapeHtml(title)}</div><ul class="batch-failures-list">${itemsHtml}</ul>`;
        boxEl.classList.remove('hidden');
    }

    function setBatchStatusText(statusEl, statusKey) {
        if (!statusEl || !statusKey) return;
        statusEl.setAttribute('data-i18n', statusKey);
        statusEl.textContent = window.t(statusKey);
    }

    function formatBatchTemplate(key, vars) {
        let text = window.t(key);
        if (vars) {
            Object.keys(vars).forEach((k) => {
                text = text.replace(`{${k}}`, String(vars[k]));
            });
        }
        return text;
    }

    function syncBatchPanelUi(panel) {
        if (!panel || !panel.state) return;
        const st = panel.state;
        if (st.statusKey) {
            setBatchStatusText(panel.statusEl, st.statusKey);
        }
        if (panel.detailEl) {
            if (st.detailKey) {
                panel.detailEl.textContent = formatBatchTemplate(st.detailKey, st.detailVars);
            } else {
                panel.detailEl.textContent = st.detailRaw || '';
            }
        }
        if (panel.speedEl) {
            panel.speedEl.textContent = window.t('labelSpeed') + (st.speed || '0 KB/s');
        }
        if (panel.etaEl) {
            panel.etaEl.textContent = window.t('labelETA') + (st.eta || '--:--');
        }
        if (panel.countEl) {
            panel.countEl.textContent = formatBatchTemplate('thumbStatsCount', {
                curr: st.processed ?? 0,
                total: st.total ?? 0,
            });
        }
        if (panel.okEl) {
            panel.okEl.textContent = formatBatchTemplate('thumbStatsOk', {
                ok: st.succeeded ?? 0,
            });
        }
        if (panel.cancelBtn && !panel.cancelBtn.classList.contains('hidden')) {
            panel.cancelBtn.textContent = window.t(st.cancelling ? 'batchCancelling' : 'batchCancelBtn');
        }
        renderBatchFailures(panel.failuresBoxEl, st.failures);
    }

    function syncAllBatchPanels() {
        syncBatchPanelUi(thumbBatchPanel);
        syncBatchPanelUi(videoBatchPanel);
    }

    function resetBatchProgressUi(panel) {
        if (!panel) return;
        panel.state = {
            statusKey: 'statusPreparing',
            detailKey: '',
            detailVars: null,
            detailRaw: '',
            failures: [],
            speed: '0 KB/s',
            eta: '--:--',
            processed: 0,
            total: 0,
            succeeded: 0,
            cancelling: false,
        };
        if (panel.containerEl) {
            panel.containerEl.classList.remove('is-completed', 'is-partial', 'is-failed', 'is-cancelled');
        }
        if (panel.failuresBoxEl) {
            panel.failuresBoxEl.classList.add('hidden');
            panel.failuresBoxEl.innerHTML = '';
        }
        if (panel.cancelBtn) {
            panel.cancelBtn.disabled = false;
            panel.cancelBtn.classList.remove('hidden');
        }
        syncBatchPanelUi(panel);
    }

    function attachBatchCancelHandler(panel, batchId) {
        if (!panel || !panel.cancelBtn) return;
        panel.cancelBtn.onclick = async () => {
            panel.cancelBtn.disabled = true;
            if (panel.state) panel.state.cancelling = true;
            panel.cancelBtn.textContent = window.t('batchCancelling');
            try {
                await fetch(`/api/batch-cancel/${encodeURIComponent(batchId)}`, { method: 'POST' });
            } catch (_) {
                /* SSE stream will settle state */
            }
        };
    }

    function applyBatchCompletionState({ panel, progress, zipName, allSuccessKey }) {
        if (!panel) return;
        if (panel.cancelBtn) panel.cancelBtn.classList.add('hidden');
        const failures = Array.isArray(progress.failures) ? progress.failures : [];
        const failed = Number(progress.failed || failures.length || 0);
        const succeeded = Number(progress.succeeded ?? Math.max(0, Number(progress.total || 0) - failed));
        const st = panel.state || (panel.state = {});

        if (panel.containerEl) {
            panel.containerEl.classList.remove('is-completed', 'is-partial', 'is-failed', 'is-cancelled');
            if (failed > 0 && succeeded > 0) {
                panel.containerEl.classList.add('is-partial');
            } else if (failed > 0 && succeeded === 0) {
                panel.containerEl.classList.add('is-failed');
            } else {
                panel.containerEl.classList.add('is-completed');
            }
        }

        if (failed > 0 && succeeded === 0) {
            st.statusKey = 'statusAllFailed';
            st.detailKey = 'msgBatchAllFailed';
            st.detailVars = { fail: failed };
        } else if (failed > 0) {
            st.statusKey = 'statusPartial';
            st.detailKey = 'msgBatchPartial';
            st.detailVars = { ok: succeeded, fail: failed };
        } else {
            st.statusKey = 'statusCompleted';
            st.detailKey = allSuccessKey;
            st.detailVars = null;
        }
        st.detailRaw = '';
        st.failures = failures;
        st.total = Number(progress.total || (succeeded + failed) || st.total || 0);
        st.succeeded = succeeded;
        st.processed = Math.min(st.total, succeeded + failed) || st.total;
        st.cancelling = false;
        syncBatchPanelUi(panel);

        if (progress.zip_url) {
            triggerDownload(progress.zip_url, zipName);
        }
    }

    // --- 4. UNIFIED BATCH DOWNLOAD (COVERS ZIP / ORIGINAL VIDEOS ZIP) ---
    const batchTypeTabs = document.getElementById('batchTypeTabs');
    const batchCardDesc = document.getElementById('batchCardDesc');
    const batchUrlCountBadge = document.getElementById('batchUrlCountBadge');
    const batchInputShell = document.getElementById('batchInputShell');
    const batchUrlsInput = document.getElementById('batchUrlsInput');
    const batchTxtFileInput = document.getElementById('batchTxtFileInput');
    const batchSourceHint = document.getElementById('batchSourceHint');
    const batchClearBtn = document.getElementById('batchClearBtn');
    const batchActionBtn = document.getElementById('batchActionBtn');
    const batchActionBtnLabel = document.getElementById('batchActionBtnLabel');
    const batchActionIconThumb = document.getElementById('batchActionIconThumb');
    const batchActionIconVideo = document.getElementById('batchActionIconVideo');
    const batchErrorEl = document.getElementById('batchError');

    const thumbProgressPanel = document.getElementById('batchThumbProgressPanel');
    const thumbProgressFill = document.getElementById('thumbProgressFill');
    const thumbProgressPercentText = document.getElementById('thumbProgressPercentText');
    const thumbProgressStatusText = document.getElementById('thumbProgressStatusText');
    const thumbProgressDetailMsg = document.getElementById('thumbProgressDetailMsg');
    const thumbProgressCountText = document.getElementById('thumbProgressCountText');
    const thumbProgressOkText = document.getElementById('thumbProgressOkText');
    const thumbCancelBtn = document.getElementById('thumbCancelBtn');
    const thumbBatchFailures = document.getElementById('thumbBatchFailures');
    thumbBatchPanel = {
        containerEl: thumbProgressPanel ? thumbProgressPanel.querySelector('.progress-container') : null,
        statusEl: thumbProgressStatusText,
        detailEl: thumbProgressDetailMsg,
        failuresBoxEl: thumbBatchFailures,
        cancelBtn: thumbCancelBtn,
        speedEl: null,
        etaEl: null,
        countEl: thumbProgressCountText,
        okEl: thumbProgressOkText,
        state: null,
    };

    const progressPanel = document.getElementById('batchVideoProgressPanel');
    const progressFill = document.getElementById('progressFill');
    const progressPercentText = document.getElementById('progressPercentText');
    const progressStatusText = document.getElementById('progressStatusText');
    const progressSpeedText = document.getElementById('progressSpeedText');
    const progressETAText = document.getElementById('progressETAText');
    const progressDetailMsg = document.getElementById('progressDetailMsg');
    const videoCancelBtn = document.getElementById('videoCancelBtn');
    const videoBatchFailures = document.getElementById('videoBatchFailures');
    videoBatchPanel = {
        containerEl: progressPanel ? progressPanel.querySelector('.progress-container') : null,
        statusEl: progressStatusText,
        detailEl: progressDetailMsg,
        failuresBoxEl: videoBatchFailures,
        cancelBtn: videoCancelBtn,
        speedEl: progressSpeedText,
        etaEl: progressETAText,
        state: null,
    };

    function parseBatchUrlsFromText(rawText) {
        const lines = String(rawText || '').split(/\r?\n/);
        const urls = [];
        lines.forEach((rawLine) => {
            const line = rawLine.trim();
            if (!line || line.startsWith('#') || line.startsWith('//')) return;
            const token = line.split(/\s+/)[0];
            if (/^https?:\/\/\S+/i.test(token)) {
                urls.push(token);
            } else if (/^(www\.|[a-z0-9-]+(\.[a-z0-9-]+)+)\/\S+/i.test(token)) {
                urls.push(`https://${token}`);
            }
        });
        return urls;
    }

    syncBatchCardUi = function () {
        const isVideo = currentBatchType === 'video';
        if (batchTypeTabs) {
            batchTypeTabs.querySelectorAll('.batch-type-btn').forEach((btn) => {
                const active = btn.dataset.batchType === currentBatchType;
                btn.classList.toggle('is-active', active);
                btn.setAttribute('aria-selected', String(active));
            });
        }
        if (batchCardDesc) {
            const descKey = isVideo ? 'batchDescVideo' : 'batchDescThumb';
            batchCardDesc.setAttribute('data-i18n', descKey);
            batchCardDesc.textContent = window.t(descKey);
        }
        if (batchActionBtnLabel) {
            const btnKey = isVideo ? 'batchSubmitVideoBtn' : 'batchSubmitThumbBtn';
            batchActionBtnLabel.setAttribute('data-i18n', btnKey);
            batchActionBtnLabel.textContent = window.t(btnKey);
        }
        if (batchActionIconThumb) batchActionIconThumb.classList.toggle('hidden', isVideo);
        if (batchActionIconVideo) batchActionIconVideo.classList.toggle('hidden', !isVideo);
        if (batchActionBtn) {
            batchActionBtn.disabled = isVideo ? videoJobRunning : thumbJobRunning;
        }
        if (thumbProgressPanel) {
            thumbProgressPanel.classList.toggle('hidden', isVideo || !thumbPanelHasData);
        }
        if (progressPanel) {
            progressPanel.classList.toggle('hidden', !isVideo || !videoPanelHasData);
        }

        const rawVal = batchUrlsInput ? batchUrlsInput.value : '';
        const parsedUrls = parseBatchUrlsFromText(rawVal);
        if (batchUrlCountBadge) {
            if (parsedUrls.length > 0) {
                batchUrlCountBadge.textContent = window.t('batchUrlCountTpl').replace('{count}', String(parsedUrls.length));
                batchUrlCountBadge.classList.remove('hidden');
            } else {
                batchUrlCountBadge.classList.add('hidden');
            }
        }
        if (batchClearBtn) {
            batchClearBtn.classList.toggle('hidden', rawVal.trim().length === 0);
        }
        if (batchSourceHint) {
            if (importedBatchFileName) {
                batchSourceHint.removeAttribute('data-i18n');
                batchSourceHint.classList.add('is-imported');
                batchSourceHint.textContent = window.t('batchImportedSourceTpl').replace('{name}', importedBatchFileName);
            } else {
                batchSourceHint.setAttribute('data-i18n', 'batchDropInlineHint');
                batchSourceHint.classList.remove('is-imported');
                batchSourceHint.textContent = window.t('batchDropInlineHint');
            }
        }
    }

    function setBatchType(type) {
        currentBatchType = type === 'video' ? 'video' : 'thumb';
        if (batchErrorEl) batchErrorEl.classList.add('hidden');
        syncBatchCardUi();
    }

    function setBatchUrlsContent(text, sourceFileName = '') {
        if (batchUrlsInput) {
            batchUrlsInput.value = String(text || '').replace(/^\uFEFF/, '');
        }
        importedBatchFileName = sourceFileName || '';
        if (batchErrorEl) batchErrorEl.classList.add('hidden');
        syncBatchCardUi();
    }

    async function importBatchTxtFile(file) {
        if (!file) return;
        const lowerName = String(file.name || '').toLowerCase();
        const isTxt = lowerName.endsWith('.txt') || file.type === 'text/plain';
        if (!isTxt) {
            showError(window.t('errInvalidTxtFile'), 'batchError');
            return;
        }
        try {
            const content = await file.text();
            setBatchUrlsContent(content, file.name);
        } catch (e) {
            showError(e.message || window.t('errInvalidTxtFile'), 'batchError');
        }
    }

    if (batchTypeTabs) {
        batchTypeTabs.querySelectorAll('.batch-type-btn').forEach((btn) => {
            btn.addEventListener('click', () => {
                setBatchType(btn.dataset.batchType || 'thumb');
            });
        });
    }

    if (batchUrlsInput) {
        batchUrlsInput.addEventListener('input', () => {
            if (!batchUrlsInput.value.trim()) {
                importedBatchFileName = '';
            }
            if (batchErrorEl) batchErrorEl.classList.add('hidden');
            syncBatchCardUi();
        });
    }

    if (batchClearBtn) {
        batchClearBtn.addEventListener('click', () => {
            setBatchUrlsContent('', '');
            if (batchUrlsInput) batchUrlsInput.focus();
        });
    }

    if (batchTxtFileInput) {
        batchTxtFileInput.addEventListener('change', () => {
            const file = batchTxtFileInput.files && batchTxtFileInput.files[0];
            if (file) importBatchTxtFile(file);
            batchTxtFileInput.value = '';
        });
    }

    if (batchInputShell) {
        let batchDragDepth = 0;
        const hasDraggedFiles = (e) => (
            e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files')
        );
        batchInputShell.addEventListener('dragenter', (e) => {
            if (!hasDraggedFiles(e)) return;
            e.preventDefault();
            batchDragDepth += 1;
            batchInputShell.classList.add('is-dragover');
        });
        batchInputShell.addEventListener('dragover', (e) => {
            if (!hasDraggedFiles(e)) return;
            e.preventDefault();
            batchInputShell.classList.add('is-dragover');
        });
        batchInputShell.addEventListener('dragleave', (e) => {
            if (!hasDraggedFiles(e)) return;
            e.preventDefault();
            batchDragDepth = Math.max(0, batchDragDepth - 1);
            if (batchDragDepth === 0) {
                batchInputShell.classList.remove('is-dragover');
            }
        });
        batchInputShell.addEventListener('drop', (e) => {
            if (!hasDraggedFiles(e)) return;
            e.preventDefault();
            batchDragDepth = 0;
            batchInputShell.classList.remove('is-dragover');
            const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
            if (file) importBatchTxtFile(file);
        });
    }

    async function startThumbBatchJob(file) {
        thumbJobRunning = true;
        thumbPanelHasData = true;
        syncBatchCardUi();
        resetBatchProgressUi(thumbBatchPanel);
        if (thumbProgressFill) thumbProgressFill.style.width = '0%';
        if (thumbProgressPercentText) thumbProgressPercentText.textContent = '0%';

        const fd = new FormData();
        fd.append('file', file);

        try {
            const resp = await fetch('/api/batch-thumbnails', { method: 'POST', body: fd });
            const data = await resp.json();

            if (data.success) {
                const batchId = data.batch_id;
                attachBatchCancelHandler(thumbBatchPanel, batchId);
                const eventSource = new EventSource(`/api/progress/${batchId}`);

                eventSource.onmessage = (event) => {
                    const progress = JSON.parse(event.data);

                    if (progress.status === 'preparing' || progress.status === 'downloading' || progress.status === 'zipping') {
                        const percent = progress.percent || 0;
                        thumbProgressFill.style.width = `${percent}%`;
                        thumbProgressPercentText.textContent = `${Math.round(percent)}%`;

                        const st = thumbBatchPanel.state;
                        st.statusKey = 'status' + progress.status.charAt(0).toUpperCase() + progress.status.slice(1);
                        st.total = Number(progress.total || st.total || 0);
                        st.succeeded = Number(progress.succeeded || 0);
                        const doneCount = st.succeeded + Number(progress.failed || 0);
                        st.processed = progress.status === 'zipping'
                            ? st.total
                            : Math.min(st.total, Math.max(doneCount, Number(progress.current_item || 0)));
                        if (progress.status === 'downloading' && progress.current_item) {
                            st.detailKey = 'msgFetchingThumb';
                            st.detailVars = { curr: progress.current_item, total: progress.total };
                            st.detailRaw = '';
                        } else if (progress.status === 'zipping') {
                            st.detailKey = 'msgZipping';
                            st.detailVars = null;
                            st.detailRaw = '';
                        } else {
                            st.detailKey = '';
                            st.detailVars = null;
                            st.detailRaw = progress.msg || '';
                        }
                        st.failures = Array.isArray(progress.failures) ? progress.failures : [];
                        syncBatchPanelUi(thumbBatchPanel);
                    }

                    if (progress.status === 'completed') {
                        eventSource.close();
                        thumbJobRunning = false;
                        syncBatchCardUi();
                        const percent = progress.percent ?? 100;
                        thumbProgressFill.style.width = `${percent}%`;
                        thumbProgressPercentText.textContent = `${Math.round(percent)}%`;
                        applyBatchCompletionState({
                            panel: thumbBatchPanel,
                            progress,
                            zipName: 'thumbnails_batch.zip',
                            allSuccessKey: 'msgAllThumbsFinished',
                        });
                    }

                    if (progress.status === 'cancelled') {
                        eventSource.close();
                        thumbJobRunning = false;
                        if (thumbCancelBtn) thumbCancelBtn.classList.add('hidden');
                        if (thumbBatchPanel.containerEl) thumbBatchPanel.containerEl.classList.add('is-cancelled');
                        const st = thumbBatchPanel.state;
                        st.statusKey = 'statusCancelled';
                        st.detailKey = 'msgBatchCancelled';
                        st.detailVars = null;
                        st.detailRaw = '';
                        st.failures = Array.isArray(progress.failures) ? progress.failures : [];
                        st.total = Number(progress.total || st.total || 0);
                        st.succeeded = Number(progress.succeeded || 0);
                        st.processed = Math.min(st.total, st.succeeded + st.failures.length);
                        st.cancelling = false;
                        syncBatchPanelUi(thumbBatchPanel);
                        syncBatchCardUi();
                    }

                    if (progress.status === 'error') {
                        eventSource.close();
                        thumbJobRunning = false;
                        if (thumbCancelBtn) thumbCancelBtn.classList.add('hidden');
                        if (thumbBatchPanel.containerEl) thumbBatchPanel.containerEl.classList.add('is-failed');
                        const st = thumbBatchPanel.state;
                        st.statusKey = 'statusError';
                        st.cancelling = false;
                        syncBatchPanelUi(thumbBatchPanel);
                        showError(progress.msg, 'batchError');
                        syncBatchCardUi();
                    }
                };

                eventSource.onerror = () => {
                    eventSource.close();
                    thumbJobRunning = false;
                    if (thumbCancelBtn) thumbCancelBtn.classList.add('hidden');
                    syncBatchCardUi();
                };
            } else {
                thumbJobRunning = false;
                if (thumbCancelBtn) thumbCancelBtn.classList.add('hidden');
                showError(data.error, 'batchError');
                syncBatchCardUi();
            }
        } catch (e) {
            thumbJobRunning = false;
            if (thumbCancelBtn) thumbCancelBtn.classList.add('hidden');
            showError(e.message, 'batchError');
            syncBatchCardUi();
        }
    }

    async function startVideoBatchJob(file) {
        videoJobRunning = true;
        videoPanelHasData = true;
        syncBatchCardUi();
        resetBatchProgressUi(videoBatchPanel);
        if (progressFill) progressFill.style.width = '0%';
        if (progressPercentText) progressPercentText.textContent = '0%';

        const fd = new FormData();
        fd.append('file', file);

        try {
            const resp = await fetch('/api/batch-videos', { method: 'POST', body: fd });
            const data = await resp.json();

            if (data.success) {
                const batchId = data.batch_id;
                attachBatchCancelHandler(videoBatchPanel, batchId);
                const eventSource = new EventSource(`/api/progress/${batchId}`);

                eventSource.onmessage = (event) => {
                    const progress = JSON.parse(event.data);

                    if (progress.status === 'preparing' || progress.status === 'downloading' || progress.status === 'zipping') {
                        const percent = progress.percent || 0;
                        progressFill.style.width = `${percent}%`;
                        progressPercentText.textContent = `${Math.round(percent)}%`;

                        const st = videoBatchPanel.state;
                        st.statusKey = 'status' + progress.status.charAt(0).toUpperCase() + progress.status.slice(1);
                        st.speed = progress.speed || '0 KB/s';
                        st.eta = progress.eta || '--:--';
                        if (progress.status === 'downloading' && progress.current_item) {
                            st.detailKey = 'msgDownloadingVideo';
                            st.detailVars = { curr: progress.current_item, total: progress.total };
                            st.detailRaw = '';
                        } else if (progress.status === 'preparing' && progress.current_item) {
                            st.detailKey = 'msgProcessingVideo';
                            st.detailVars = { curr: progress.current_item, total: progress.total };
                            st.detailRaw = '';
                        } else if (progress.status === 'zipping') {
                            st.detailKey = 'msgZipping';
                            st.detailVars = null;
                            st.detailRaw = '';
                        } else {
                            st.detailKey = '';
                            st.detailVars = null;
                            st.detailRaw = progress.msg || '';
                        }
                        st.failures = Array.isArray(progress.failures) ? progress.failures : [];
                        syncBatchPanelUi(videoBatchPanel);
                    }

                    if (progress.status === 'completed') {
                        eventSource.close();
                        videoJobRunning = false;
                        syncBatchCardUi();
                        const percent = progress.percent ?? 100;
                        progressFill.style.width = `${percent}%`;
                        progressPercentText.textContent = `${Math.round(percent)}%`;
                        videoBatchPanel.state.speed = progress.speed || videoBatchPanel.state.speed;
                        videoBatchPanel.state.eta = progress.eta || videoBatchPanel.state.eta;
                        applyBatchCompletionState({
                            panel: videoBatchPanel,
                            progress,
                            zipName: 'videos_batch.zip',
                            allSuccessKey: 'msgAllVideosFinished',
                        });
                    }

                    if (progress.status === 'cancelled') {
                        eventSource.close();
                        videoJobRunning = false;
                        if (videoCancelBtn) videoCancelBtn.classList.add('hidden');
                        if (videoBatchPanel.containerEl) videoBatchPanel.containerEl.classList.add('is-cancelled');
                        const st = videoBatchPanel.state;
                        st.statusKey = 'statusCancelled';
                        st.detailKey = 'msgBatchCancelled';
                        st.detailVars = null;
                        st.detailRaw = '';
                        st.speed = progress.speed || st.speed;
                        st.eta = progress.eta || st.eta;
                        st.failures = Array.isArray(progress.failures) ? progress.failures : [];
                        st.cancelling = false;
                        syncBatchPanelUi(videoBatchPanel);
                        syncBatchCardUi();
                    }

                    if (progress.status === 'error') {
                        eventSource.close();
                        videoJobRunning = false;
                        if (videoCancelBtn) videoCancelBtn.classList.add('hidden');
                        if (videoBatchPanel.containerEl) videoBatchPanel.containerEl.classList.add('is-failed');
                        const st = videoBatchPanel.state;
                        st.statusKey = 'statusError';
                        st.cancelling = false;
                        syncBatchPanelUi(videoBatchPanel);
                        showError(progress.msg, 'batchError');
                        syncBatchCardUi();
                    }
                };

                eventSource.onerror = () => {
                    eventSource.close();
                    videoJobRunning = false;
                    if (videoCancelBtn) videoCancelBtn.classList.add('hidden');
                    syncBatchCardUi();
                };
            } else {
                videoJobRunning = false;
                if (videoCancelBtn) videoCancelBtn.classList.add('hidden');
                showError(data.error, 'batchError');
                syncBatchCardUi();
            }
        } catch (e) {
            videoJobRunning = false;
            if (videoCancelBtn) videoCancelBtn.classList.add('hidden');
            showError(e.message, 'batchError');
            syncBatchCardUi();
        }
    }

    if (batchActionBtn) {
        batchActionBtn.addEventListener('click', () => {
            const urls = parseBatchUrlsFromText(batchUrlsInput ? batchUrlsInput.value : '');
            if (!urls.length) {
                showError(window.t('errEmptyBatchUrls'), 'batchError');
                if (batchUrlsInput) batchUrlsInput.focus();
                return;
            }
            if (batchErrorEl) batchErrorEl.classList.add('hidden');
            const fileName = importedBatchFileName || 'batch_urls.txt';
            const file = new File([urls.join('\n') + '\n'], fileName, { type: 'text/plain' });
            if (currentBatchType === 'video') {
                startVideoBatchJob(file);
            } else {
                startThumbBatchJob(file);
            }
        });
    }
    syncBatchCardUi();

    // --- COOKIES UPLOAD & COLLAPSIBLE PANEL ---

    function setCookiesExpanded(expanded) {
        cookiesExpanded = Boolean(expanded);
        if (cookiesCard) cookiesCard.classList.toggle('is-open', cookiesExpanded);
        if (cookiesBody) cookiesBody.classList.toggle('hidden', !cookiesExpanded);
        if (cookiesToggleBtn) cookiesToggleBtn.setAttribute('aria-expanded', String(cookiesExpanded));
        if (navCookiesPill) navCookiesPill.setAttribute('aria-expanded', String(cookiesExpanded));
        if (cookiesToggleLabel) {
            cookiesToggleLabel.textContent = window.t(cookiesExpanded ? 'cookiesCollapse' : 'cookiesExpand');
        }
    }

    if (cookiesToggleBtn) {
        cookiesToggleBtn.addEventListener('click', () => {
            setCookiesExpanded(!cookiesExpanded);
        });
    }

    if (navCookiesPill) {
        navCookiesPill.addEventListener('click', () => {
            if (!cookiesExpanded) setCookiesExpanded(true);
            if (cookiesCard) {
                cookiesCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }
        });
    }

    if (cookiesHelpToggle && cookiesHelpBox) {
        cookiesHelpToggle.addEventListener('click', () => {
            cookiesHelpOpen = !cookiesHelpOpen;
            cookiesHelpBox.classList.toggle('hidden', !cookiesHelpOpen);
            cookiesHelpToggle.setAttribute('aria-expanded', String(cookiesHelpOpen));
        });
    }

    function normalizeCookieDomain(raw) {
        return String(raw || '')
            .trim()
            .replace(/^\.+/, '')
            .toLowerCase()
            .replace(/^(www|m|mobile|old|new)\./, '');
    }

    function formatCookieDomainLabel(domain, status) {
        if ((domain === 'bilibili.com' || domain.endsWith('.bilibili.com')) && status && typeof status.bilibili_logged_in === 'boolean') {
            return domain + window.t(status.bilibili_logged_in ? 'cookiesBiliSessOk' : 'cookiesBiliSessMissing');
        }
        return domain;
    }

    function renderCookiesStatus(status, noticeKey = cookiesNoticeKey) {
        const isConfigured = Boolean(status && status.configured);
        const isReadonly = Boolean((status && status.readonly) || (authState && authState.cookies_readonly));
        if (cookiesWorkspaceRow) cookiesWorkspaceRow.classList.toggle('hidden', isReadonly);
        if (cookiesReadonlyBanner) cookiesReadonlyBanner.classList.toggle('hidden', !isReadonly);

        const rawList = (status && Array.isArray(status.domains)) ? status.domains : [];
        const domainList = Array.from(new Set(rawList.map(normalizeCookieDomain).filter(Boolean)));
        const labeledDomains = domainList.map((d) => formatCookieDomainLabel(d, status));
        const fullDomains = labeledDomains.join(', ');
        const summaryDomains = labeledDomains.length > 4
            ? `${labeledDomains.slice(0, 4).join(', ')} +${labeledDomains.length - 4}`
            : fullDomains;

        let summaryText;
        let detailLine;
        if (isReadonly) {
            summaryText = window.t(isConfigured ? 'cookiesReadonlyActive' : 'cookiesReadonlyNone');
            detailLine = window.t('cookiesReadonlyNotice');
        } else if (isConfigured) {
            if (domainList.length) {
                summaryText = window.t('cookiesStatusActive').replace('{domains}', summaryDomains);
                detailLine = window.t('cookiesDomainsPrefix') + fullDomains;
            } else {
                summaryText = window.t('cookiesStatusActiveNoDomains');
                detailLine = window.t('cookiesLocalNote');
            }
        } else {
            summaryText = window.t('cookiesStatusNone');
            detailLine = window.t('cookiesLocalNote');
        }
        if (noticeKey && !isReadonly) detailLine = window.t(noticeKey) + ' — ' + detailLine;

        if (cookiesStatusEl) cookiesStatusEl.textContent = detailLine;
        if (cookiesSummaryStatus) cookiesSummaryStatus.textContent = summaryText;
        if (cookiesStateBadge) cookiesStateBadge.classList.toggle('is-active', isConfigured);
        if (cookiesStateBadgeText) {
            if (isReadonly) {
                cookiesStateBadgeText.textContent = window.t('cookiesBadgeReadonly');
            } else if (!isConfigured) {
                cookiesStateBadgeText.textContent = window.t('cookiesBadgeUnconfigured');
            } else if (domainList.length) {
                cookiesStateBadgeText.textContent = window.t('cookiesBadgeActiveCount').replace('{count}', domainList.length);
            } else {
                cookiesStateBadgeText.textContent = window.t('cookiesBadgeActive');
            }
        }
        if (navCookiesPill) navCookiesPill.classList.toggle('is-active', isConfigured);
        if (navCookiesPillText) {
            if (!isConfigured) {
                navCookiesPillText.textContent = window.t('cookiesNavGuest');
            } else if (domainList.length) {
                navCookiesPillText.textContent = window.t('cookiesNavActiveCount').replace('{count}', domainList.length);
            } else {
                navCookiesPillText.textContent = window.t('cookiesNavActive');
            }
        }
    }

    async function refreshCookiesStatus() {
        try {
            const resp = await fetch('/api/cookies/status');
            cookiesState = await resp.json();
            cookiesNoticeKey = '';
            renderCookiesStatus(cookiesState);
        } catch (e) {
            if (cookiesStatusEl) cookiesStatusEl.textContent = e.message;
        }
    }
    refreshCookiesStatus();

    function setSelectedCookiesFile(file) {
        selectedCookiesFile = file || null;
        if (cookiesFileName) {
            cookiesFileName.textContent = selectedCookiesFile ? selectedCookiesFile.name : window.t('noFileChosen');
        }
    }

    if (cookiesFileInput) {
        cookiesFileInput.addEventListener('change', () => {
            setSelectedCookiesFile(cookiesFileInput.files[0]);
        });
    }

    if (cookiesDropzone) {
        ['dragenter', 'dragover'].forEach((evt) => {
            cookiesDropzone.addEventListener(evt, (e) => {
                e.preventDefault();
                cookiesDropzone.classList.add('is-dragover');
            });
        });
        ['dragleave', 'drop'].forEach((evt) => {
            cookiesDropzone.addEventListener(evt, (e) => {
                e.preventDefault();
                cookiesDropzone.classList.remove('is-dragover');
            });
        });
        cookiesDropzone.addEventListener('drop', (e) => {
            const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
            if (file) setSelectedCookiesFile(file);
        });
    }

    if (cookiesUploadBtn) {
        cookiesUploadBtn.addEventListener('click', async () => {
            const file = selectedCookiesFile || (cookiesFileInput && cookiesFileInput.files[0]);
            if (!file) {
                showError(window.t('cookiesInvalid'), 'cookiesError');
                return;
            }
            if (cookiesErrorEl) cookiesErrorEl.classList.add('hidden');
            const fd = new FormData();
            fd.append('file', file);
            cookiesUploadBtn.disabled = true;
            try {
                const resp = await fetch('/api/cookies/upload', { method: 'POST', body: fd });
                const data = await resp.json();
                if (!resp.ok || !data.success) throw new Error(data.detail || window.t('cookiesInvalid'));
                cookiesState = { configured: true, domains: data.domains || [] };
                cookiesNoticeKey = 'cookiesUploadOk';
                renderCookiesStatus(cookiesState);
            } catch (e) {
                showError(e.message, 'cookiesError');
            } finally {
                cookiesUploadBtn.disabled = false;
            }
        });
    }

    if (cookiesDeleteBtn) {
        cookiesDeleteBtn.addEventListener('click', async () => {
            if (cookiesErrorEl) cookiesErrorEl.classList.add('hidden');
            try {
                await fetch('/api/cookies', { method: 'DELETE' });
                if (cookiesFileInput) cookiesFileInput.value = '';
                setSelectedCookiesFile(null);
                cookiesState = { configured: false, domains: [] };
                cookiesNoticeKey = 'cookiesDeleted';
                renderCookiesStatus(cookiesState);
            } catch (e) {
                showError(e.message, 'cookiesError');
            }
        });
    }

    // --- EXTENSION INSTALL GUIDE TOGGLE ---
    const extInstallToggleBtn = document.getElementById('extInstallToggleBtn');
    const extInstallSteps = document.getElementById('extInstallSteps');
    if (extInstallToggleBtn && extInstallSteps) {
        extInstallToggleBtn.addEventListener('click', () => {
            const isOpen = extInstallSteps.classList.toggle('hidden');
            extInstallToggleBtn.setAttribute('aria-expanded', String(!isOpen));
        });
    }

    // --- DESKTOP APP MACOS ARCHITECTURE SWITCH & OS PRIORITY ---
    if (deskCtaRow && deskWinDlBtn && deskMacDlBtn && /Windows|Win64|WOW64/i.test(navigator.userAgent)) {
        deskWinDlBtn.classList.remove('btn-secondary');
        deskWinDlBtn.classList.add('btn-primary');
        deskMacDlBtn.classList.remove('btn-primary');
        deskMacDlBtn.classList.add('btn-secondary');
        deskCtaRow.insertBefore(deskWinDlBtn, deskMacDlBtn);
    }

    function syncDesktopMacArch() {
        const isIntel = deskMacArch === 'intel';
        if (deskMacDlBtn) {
            deskMacDlBtn.href = isIntel
                ? 'https://github.com/cyyberlilai/SnapClone/releases/latest/download/SnapClone-macOS-Intel.dmg'
                : 'https://github.com/cyyberlilai/SnapClone/releases/latest/download/SnapClone-macOS-AppleSilicon.dmg';
        }
        if (deskSpecNote) {
            const specKey = isIntel ? 'deskSpecIntel' : 'deskSpecArm';
            deskSpecNote.dataset.i18n = specKey;
            deskSpecNote.textContent = window.t(specKey);
        }
        if (deskMacArmBtn) deskMacArmBtn.classList.toggle('is-active', !isIntel);
        if (deskMacIntelBtn) deskMacIntelBtn.classList.toggle('is-active', isIntel);
    }

    [deskMacArmBtn, deskMacIntelBtn].forEach((btn) => {
        if (!btn) return;
        btn.addEventListener('click', () => {
            deskMacArch = btn.dataset.arch === 'intel' ? 'intel' : 'arm64';
            syncDesktopMacArch();
        });
    });
    syncDesktopMacArch();

    // --- 6. SUBTITLE / TRANSCRIPT VIEWER ---
    function escapeHtml(text) {
        return String(text || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function parseTimestampSeconds(val) {
        if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
        if (typeof val === 'string') {
            const cleaned = val.trim().replace(',', '.');
            if (cleaned.includes(':')) {
                const parts = cleaned.split(':');
                if (parts.length === 3) {
                    return (Number(parts[0]) || 0) * 3600 + (Number(parts[1]) || 0) * 60 + (parseFloat(parts[2]) || 0);
                }
                if (parts.length === 2) {
                    return (Number(parts[0]) || 0) * 60 + (parseFloat(parts[1]) || 0);
                }
            }
            return Number(cleaned) || 0;
        }
        return 0;
    }

    function formatCueTimestamp(val) {
        const sec = parseTimestampSeconds(val);
        const total = Math.max(0, Math.floor(sec));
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
        const isCjkChar = (ch) => /[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af\uff00-\uffef]/.test(ch);
        const isCjkEnd = isCjkChar(lastChar) || /[，。！？、；：）】》」』]/.test(lastChar);
        const isCjkStart = isCjkChar(firstChar) || /[，。！？、；：（【《「『]/.test(firstChar);
        return (isCjkEnd && isCjkStart) ? `${existingText}${cleanFrag}` : `${existingText} ${cleanFrag}`;
    }

    function getCleanSubtitleCues() {
        const rawCues = Array.isArray(subtitleContent.cues) ? subtitleContent.cues : [];
        const cleaned = [];
        let prevLine = '';
        for (const cue of rawCues) {
            const lines = String(cue.text || '')
                .split(/\r?\n/)
                .map((ln) => ln.replace(/\s+/g, ' ').trim())
                .filter(Boolean);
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
        if ('。！？…'.includes(ch)) {
            return true;
        }
        if (ch === '.' || ch === '!' || ch === '?') {
            if (next && !/[\s"'”’)\]）】》」』]/.test(next)) {
                return false;
            }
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
        if ('，；、：'.includes(ch)) {
            return true;
        }
        if (ch === ',' || ch === ';' || ch === ':') {
            if (next && !/[\s"'”’)\]）】》」』]/.test(next)) {
                return false;
            }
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
            const plain = (subtitleContent.plain_text || '').trim();
            if (!plain) return [];
            return plain
                .split(/\r?\n\s*\r?\n+/)
                .map((block) => block.trim())
                .filter(Boolean)
                .flatMap((block) => splitLongPlainBlock(block, 0));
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
                current = {
                    startSec: cue.startSec,
                    text: cue.text,
                    markers: [{ offset: 0, startSec: cue.startSec }],
                };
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
                    if (sentencePos > 0) {
                        if (splitCurrentAt(sentencePos)) continue;
                    }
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
                    if (splitPos > 0) {
                        if (splitCurrentAt(splitPos)) continue;
                    }
                    paragraphs.push({ startSec: current.startSec, text: current.text });
                    current = null;
                    break;
                }

                break;
            }
        }
        if (current && current.text) {
            paragraphs.push({ startSec: current.startSec, text: current.text });
        }
        return paragraphs;
    }

    function buildSubtitleDownloadUrl(fmt) {
        if (!subTrackSelect) return '#';
        const selectedOpt = subTrackSelect.options[subTrackSelect.selectedIndex];
        const trackUrl = selectedOpt ? selectedOpt.value : '';
        if (!trackUrl) return '#';
        const trackExt = selectedOpt.dataset.ext || 'vtt';
        return `/api/subtitles/download?url=${encodeURIComponent(trackUrl)}&ext=${encodeURIComponent(trackExt)}&title=${encodeURIComponent(currentMediaTitle)}&fmt=${encodeURIComponent(fmt)}`;
    }

    function closeSubtitleDlMenu() {
        if (subDlMenu) subDlMenu.classList.add('hidden');
        if (subDlMenuToggle) subDlMenuToggle.setAttribute('aria-expanded', 'false');
    }

    function isSubtitleDownloadDisabled() {
        return Boolean(subDlSplit && subDlSplit.classList.contains('is-disabled'));
    }

    function updateSubtitleDownloadLinks() {
        if (!subTrackSelect) return;
        const selectedOpt = subTrackSelect.options[subTrackSelect.selectedIndex];
        const trackUrl = selectedOpt ? selectedOpt.value : '';
        const disabled = isSubtitleDownloadDisabled() || !trackUrl;
        if (subDlSplit) subDlSplit.classList.toggle('hidden', !trackUrl);

        const optMap = [
            { el: subDlSrtOpt, fmt: 'srt' },
            { el: subDlVttOpt, fmt: 'vtt' },
            { el: subDlTxtOpt, fmt: 'txt' },
        ];
        optMap.forEach(({ el, fmt }) => {
            if (!el) return;
            el.href = disabled ? '#' : buildSubtitleDownloadUrl(fmt);
            el.classList.toggle('is-selected', fmt === subtitleDownloadFmt);
            el.setAttribute('aria-disabled', String(disabled));
            if (disabled) {
                el.setAttribute('tabindex', '-1');
                el.removeAttribute('download');
            } else {
                el.removeAttribute('tabindex');
                el.setAttribute('download', '');
            }
        });

        if (subDlMainBtn) {
            subDlMainBtn.href = disabled ? '#' : buildSubtitleDownloadUrl(subtitleDownloadFmt);
            subDlMainBtn.classList.toggle('is-disabled', disabled);
            subDlMainBtn.setAttribute('aria-disabled', String(disabled));
            if (disabled) {
                subDlMainBtn.setAttribute('tabindex', '-1');
                subDlMainBtn.removeAttribute('download');
            } else {
                subDlMainBtn.removeAttribute('tabindex');
                subDlMainBtn.setAttribute('download', '');
            }
        }
        if (subDlMenuToggle) {
            subDlMenuToggle.disabled = disabled;
        }
        if (subDlMainLabel) {
            const prefix = window.t('subDlPrefix') || '下载 ';
            subDlMainLabel.textContent = `${prefix}${subtitleDownloadFmt.toUpperCase()}`;
        }
    }

    function setSubtitleDownloadDisabled(disabled) {
        const isDisabled = Boolean(disabled);
        if (isDisabled) closeSubtitleDlMenu();
        if (subDlSplit) {
            subDlSplit.classList.toggle('is-disabled', isDisabled);
        }
        updateSubtitleDownloadLinks();
    }

    function updateSubtitleModeButtons() {
        [
            { btn: subModeTranscriptBtn, mode: 'transcript' },
            { btn: subModeTimestampedBtn, mode: 'timestamped' },
            { btn: subModeCuesBtn, mode: 'cues' },
        ].forEach(({ btn, mode }) => {
            if (btn) btn.classList.toggle('is-active', subtitleMode === mode);
        });
    }

    function updateSubtitleStats(paragraphs, cleanCues) {
        if (!subStatsBar) return;
        const fullText = paragraphs.length
            ? paragraphs.map((p) => p.text).join('')
            : (cleanCues.length ? cleanCues.map((c) => c.text).join('') : (subtitleContent.plain_text || ''));
        const charCount = fullText.replace(/\s+/g, '').length;
        if (!charCount) {
            subStatsBar.classList.add('hidden');
            subStatsBar.textContent = '';
            return;
        }
        const mins = Math.max(1, Math.round(charCount / 400));
        const tpl = window.t('subStatsTemplate') || '{count} 字 · 约 {mins} 分钟读完';
        subStatsBar.textContent = tpl.replace('{count}', String(charCount)).replace('{mins}', String(mins));
        subStatsBar.classList.remove('hidden');
    }

    function setSubtitleEmptyUi(isEmpty) {
        const empty = Boolean(isEmpty);
        if (subtitlePanel) subtitlePanel.classList.toggle('is-empty', empty);
        if (subPreviewBox) subPreviewBox.classList.toggle('hidden', empty);
        if (subCopyBtn) {
            subCopyBtn.disabled = empty;
            subCopyBtn.classList.remove('hidden');
        }
        setSubtitleDownloadDisabled(empty);
        if (subModeTabs) {
            subModeTabs.classList.remove('hidden');
        }
    }

    function renderSubtitleContent() {
        if (!subPreviewBox) return;
        updateSubtitleModeButtons();
        const cleanCues = getCleanSubtitleCues();
        const paragraphs = groupSubtitleParagraphs(cleanCues);
        const plainFallback = (subtitleContent.plain_text || '').trim();
        const hasContent = cleanCues.length > 0 || paragraphs.length > 0 || Boolean(plainFallback);

        if (!hasContent) {
            subPreviewBox.textContent = '';
            setSubtitleEmptyUi(true);
            updateSubtitleStats(paragraphs, cleanCues);
            return;
        }

        setSubtitleEmptyUi(false);

        if (subtitleMode === 'cues' && cleanCues.length > 0) {
            subPreviewBox.innerHTML = `<div class="subtitle-cues-list">${cleanCues.map((cue) => (
                `<div class="subtitle-cue-row">` +
                `<span class="subtitle-cue-time">[${formatCueTimestamp(cue.startSec)}]</span> ` +
                `<span class="subtitle-cue-text">${escapeHtml(cue.text)}</span>` +
                `</div>`
            )).join('')}</div>`;
        } else if (subtitleMode === 'timestamped' && paragraphs.length > 0) {
            subPreviewBox.innerHTML = `<div class="subtitle-paragraphs">${paragraphs.map((p) => (
                `<p class="subtitle-paragraph">` +
                `<span class="subtitle-inline-time">[${formatCueTimestamp(p.startSec)}]</span> ` +
                `${escapeHtml(p.text)}` +
                `</p>`
            )).join('')}</div>`;
        } else if (paragraphs.length > 0) {
            subPreviewBox.innerHTML = `<div class="subtitle-paragraphs">${paragraphs.map((p) => (
                `<p class="subtitle-paragraph">${escapeHtml(p.text)}</p>`
            )).join('')}</div>`;
        } else {
            subPreviewBox.innerHTML = `<div class="subtitle-paragraphs"><p class="subtitle-paragraph">${escapeHtml(plainFallback)}</p></div>`;
        }

        updateSubtitleStats(paragraphs, cleanCues);
    }

    function refreshSubtitleLanguageLabels() {
        if (subTrackSelect && subtitleTracks.length) {
            const selectedVal = subTrackSelect.value;
            subTrackSelect.innerHTML = '';
            subtitleTracks.forEach((tr) => {
                const opt = document.createElement('option');
                opt.value = tr.url;
                opt.dataset.ext = tr.ext || 'vtt';
                opt.dataset.id = tr.id;
                const kindTag = tr.kind === 'auto' ? window.t('subAutoTag') : window.t('subManualTag');
                opt.textContent = `${tr.label} (${kindTag})`;
                if (tr.url === selectedVal) opt.selected = true;
                subTrackSelect.appendChild(opt);
            });
        }
        updateSubtitleDownloadLinks();
        const cleanCues = getCleanSubtitleCues();
        updateSubtitleStats(groupSubtitleParagraphs(cleanCues), cleanCues);
    }

    function clearSubtitleHint() {
        if (!subHintBanner) return;
        subHintBanner.classList.add('hidden');
        subHintBanner.classList.remove('is-success');
        if (subHintText) {
            subHintText.textContent = '';
        } else {
            subHintBanner.textContent = '';
        }
        if (subAiFallbackRow) subAiFallbackRow.classList.add('hidden');
        if (subGroqGuide) subGroqGuide.classList.add('hidden');
    }

    function formatSubtitleFetchError(rawMessage, trackUrl = '', httpStatus = 0) {
        const msg = String(rawMessage || '').trim();
        const isRateLimit = httpStatus === 429 || /\b429\b|too many requests|rate[- ]?limit/i.test(msg);
        if (isRateLimit) {
            const urlHint = `${trackUrl || ''} ${msg}`.toLowerCase();
            const isYouTube = urlHint.includes('youtube.com')
                || urlHint.includes('youtu.be')
                || urlHint.includes('googlevideo.com');
            return window.t(isYouTube ? 'subRateLimitYtErr' : 'subRateLimitErr');
        }
        return msg || window.t('errUnknown');
    }

    let subtitleTrackRequestSeq = 0;

    function showSubtitleHint({ message, isSuccess = false, showAiFallback = false, asrInfo = null }) {
        if (!subHintBanner) return;
        subHintBanner.classList.toggle('is-success', Boolean(isSuccess));
        if (subHintText) {
            subHintText.textContent = message || '';
        } else {
            subHintBanner.textContent = message || '';
        }
        if (subAiFallbackRow) {
            subAiFallbackRow.classList.toggle('hidden', !showAiFallback);
        }
        const effectiveAsr = asrInfo || lastAsrInfo;
        if (showAiFallback && effectiveAsr) {
            lastAsrInfo = effectiveAsr;
            const hasEngine = Boolean(effectiveAsr.asr_available);
            if (subAiEngineBadge) {
                subAiEngineBadge.textContent = hasEngine
                    ? (window.t('subAiEngineLocal') || '本地引擎：{label}').replace('{label}', effectiveAsr.asr_label || effectiveAsr.asr_engine || 'Whisper')
                    : (window.t('subAiEngineNeedKey') || '自带 Key 云端识别');
                subAiEngineBadge.classList.remove('hidden');
            }
            if (subGroqKeyInput) {
                subGroqKeyInput.classList.toggle('hidden', hasEngine);
                subGroqKeyInput.classList.remove('is-needs-key');
            }
            if (subGroqGuide) {
                subGroqGuide.classList.toggle('hidden', hasEngine);
            }
        } else if (subGroqGuide) {
            subGroqGuide.classList.add('hidden');
        }
        subHintBanner.classList.remove('hidden');
    }

    function populateSubtitleTracks(tracks, defaultTrackId) {
        if (subTrackSelect) {
            subTrackSelect.innerHTML = '';
            tracks.forEach((tr) => {
                const opt = document.createElement('option');
                opt.value = tr.url;
                opt.dataset.ext = tr.ext || 'vtt';
                opt.dataset.id = tr.id;
                const kindTag = tr.kind === 'auto' ? window.t('subAutoTag') : window.t('subManualTag');
                opt.textContent = `${tr.label} (${kindTag})`;
                if (tr.id === defaultTrackId) opt.selected = true;
                subTrackSelect.appendChild(opt);
            });
            subTrackSelect.classList.toggle('hidden', tracks.length === 0);
        }
        if (subPanelTitleFallback) {
            subPanelTitleFallback.classList.toggle('hidden', tracks.length > 0);
        }
    }

    async function fetchAndRenderSubtitles() {
        const targetUrl = currentExtractedUrl || (urlInput ? urlInput.value.trim() : '');
        if (!targetUrl) return showError(window.t('errInvalidUrl'));
        if (!extractSubBtn || !subtitlePanel) return;

        const prevText = extractSubBtn.textContent;
        subtitleTrackRequestSeq += 1;
        extractSubBtn.disabled = true;
        extractSubBtn.textContent = window.t('extractSubLoading');
        clearSubtitleHint();

        try {
            const resp = await fetch('/api/subtitles', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ url: targetUrl })
            });
            const data = await resp.json().catch(() => ({}));
            if (!resp.ok || !data.success) {
                const rawErr = data.error || data.detail || (resp.ok ? '' : `HTTP ${resp.status}`);
                throw new Error(formatSubtitleFetchError(rawErr, targetUrl, data.status_code || resp.status));
            }

            if (data.title) currentMediaTitle = data.title;
            if (data.parts) renderPartsBar(data.parts);
            subtitleTracks = Array.isArray(data.tracks) ? data.tracks : [];
            subtitleContent = data.content || { cues: [], plain_text: '', srt_text: '', vtt_text: '' };

            populateSubtitleTracks(subtitleTracks, data.default_track_id);

            if (subtitleTracks.length === 0) {
                lastAsrInfo = data;
                const msg = (data.login_required || (data.is_bilibili && !data.has_cookies))
                    ? window.t('subBilibiliCookiesHint')
                    : window.t('subEmpty');
                showSubtitleHint({
                    message: msg,
                    isSuccess: false,
                    showAiFallback: true,
                    asrInfo: data,
                });
            }

            updateSubtitleDownloadLinks();
            renderSubtitleContent();
            subtitlePanel.classList.remove('hidden');
            subtitlePanel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        } catch (e) {
            showError(window.t('subFetchFail') + e.message);
        } finally {
            extractSubBtn.disabled = false;
            extractSubBtn.textContent = window.t('extractSubBtn') || prevText;
        }
    }

    if (subAiFallbackRow) {
        subAiFallbackRow.addEventListener('submit', (e) => e.preventDefault());
    }

    if (subAiTranscribeBtn) {
        subAiTranscribeBtn.addEventListener('click', async () => {
            const targetUrl = currentExtractedUrl || (urlInput ? urlInput.value.trim() : '');
            if (!targetUrl) return showError(window.t('errInvalidUrl'));
            if (subAiTranscribeBtn.disabled) return;

            const groqKey = subGroqKeyInput ? subGroqKeyInput.value.trim() : '';
            if (!(lastAsrInfo && lastAsrInfo.asr_available) && !groqKey) {
                if (subHintText) {
                    subHintText.textContent = window.t('subAiNeedKeyPrompt') || '请先在下方填入你自己的 Groq API Key（gsk_...）';
                }
                if (subGroqKeyInput) {
                    subGroqKeyInput.classList.remove('hidden');
                    subGroqKeyInput.classList.add('is-needs-key');
                    subGroqKeyInput.focus();
                }
                if (subGroqGuide) subGroqGuide.classList.remove('hidden');
                return;
            }
            const langArg = currentLang === 'zh' ? 'auto' : 'auto';
            subAiTranscribeBtn.disabled = true;
            subAiTranscribeBtn.classList.add('is-loading');
            subAiTranscribeBtn.innerHTML = `<span class="btn-inline-spinner" aria-hidden="true"></span><span>${escapeHtml(window.t('subAiTranscribing'))}</span>`;

            try {
                subtitleTrackRequestSeq += 1;
                const resp = await fetch('/api/subtitles/transcribe', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        url: targetUrl,
                        lang: langArg,
                        groq_api_key: groqKey || null,
                    }),
                });
                const data = await resp.json().catch(() => ({}));
                if (!resp.ok || !data.success) {
                    const rawErr = data.error || data.detail || (resp.ok ? '' : `HTTP ${resp.status}`);
                    throw new Error(formatSubtitleFetchError(rawErr, targetUrl, data.status_code || resp.status));
                }
                if (data.title) currentMediaTitle = data.title;
                subtitleTracks = data.track ? [data.track] : [];
                subtitleContent = data.content || { cues: [], plain_text: '', srt_text: '', vtt_text: '' };
                populateSubtitleTracks(subtitleTracks, data.track ? data.track.id : null);
                updateSubtitleDownloadLinks();
                renderSubtitleContent();

                const doneMsg = (window.t('subAiDoneHint') || '已通过 {engine} 完成 AI 语音识别')
                    .replace('{engine}', data.engine_label || data.engine || 'AI');
                showSubtitleHint({
                    message: doneMsg,
                    isSuccess: true,
                    showAiFallback: false,
                });
            } catch (e) {
                showSubtitleHint({
                    message: window.t('subFetchFail') + e.message,
                    isSuccess: false,
                    showAiFallback: true,
                });
            } finally {
                subAiTranscribeBtn.disabled = false;
                subAiTranscribeBtn.classList.remove('is-loading');
                subAiTranscribeBtn.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="22"/></svg><span id="subAiTranscribeLabel" data-i18n="subAiTranscribeBtn">${escapeHtml(window.t('subAiTranscribeBtn'))}</span>`;
            }
        });
    }

    if (extractSubBtn) {
        extractSubBtn.addEventListener('click', fetchAndRenderSubtitles);
    }

    if (subTrackSelect) {
        subTrackSelect.addEventListener('change', async () => {
            const opt = subTrackSelect.options[subTrackSelect.selectedIndex];
            if (!opt || !opt.value) return;
            const reqSeq = ++subtitleTrackRequestSeq;
            clearSubtitleHint();
            subtitleContent = { cues: [], plain_text: '', srt_text: '', vtt_text: '' };
            setSubtitleEmptyUi(false);
            if (subCopyBtn) subCopyBtn.disabled = true;
            setSubtitleDownloadDisabled(true);
            if (subStatsBar) {
                subStatsBar.classList.add('hidden');
                subStatsBar.textContent = '';
            }
            if (subPreviewBox) subPreviewBox.textContent = window.t('extractSubLoading');
            try {
                const resp = await fetch('/api/subtitles/content', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ url: opt.value, ext: opt.dataset.ext || 'vtt' })
                });
                const data = await resp.json().catch(() => ({}));
                if (reqSeq !== subtitleTrackRequestSeq) return;
                if (!resp.ok || !data.success) {
                    const rawErr = data.error || data.detail || (resp.ok ? '' : `HTTP ${resp.status}`);
                    throw new Error(formatSubtitleFetchError(rawErr, opt.value, data.status_code || resp.status));
                }
                clearSubtitleHint();
                subtitleContent = {
                    cues: data.cues || [],
                    plain_text: data.plain_text || '',
                    srt_text: data.srt_text || '',
                    vtt_text: data.vtt_text || ''
                };
                renderSubtitleContent();
            } catch (e) {
                if (reqSeq !== subtitleTrackRequestSeq) return;
                subtitleContent = { cues: [], plain_text: '', srt_text: '', vtt_text: '' };
                renderSubtitleContent();
                showSubtitleHint({
                    message: window.t('subFetchFail') + formatSubtitleFetchError(e && e.message, opt.value, 0),
                    isSuccess: false,
                    showAiFallback: false,
                });
            }
        });
    }

    [subModeTranscriptBtn, subModeTimestampedBtn, subModeCuesBtn].forEach((btn) => {
        if (!btn) return;
        btn.addEventListener('click', () => {
            subtitleMode = btn.dataset.mode || 'transcript';
            renderSubtitleContent();
        });
    });

    if (subDlMainBtn) {
        subDlMainBtn.addEventListener('click', (e) => {
            if (isSubtitleDownloadDisabled()) {
                e.preventDefault();
                e.stopPropagation();
            }
        });
    }

    if (subDlMenuToggle && subDlMenu) {
        subDlMenuToggle.addEventListener('click', (e) => {
            e.stopPropagation();
            if (subDlMenuToggle.disabled || isSubtitleDownloadDisabled()) {
                closeSubtitleDlMenu();
                return;
            }
            const willOpen = subDlMenu.classList.contains('hidden');
            subDlMenu.classList.toggle('hidden', !willOpen);
            subDlMenuToggle.setAttribute('aria-expanded', String(willOpen));
        });

        [subDlSrtOpt, subDlVttOpt, subDlTxtOpt].forEach((item) => {
            if (!item) return;
            item.addEventListener('click', (e) => {
                if (isSubtitleDownloadDisabled()) {
                    e.preventDefault();
                    closeSubtitleDlMenu();
                    return;
                }
                subtitleDownloadFmt = item.dataset.fmt || 'srt';
                updateSubtitleDownloadLinks();
                closeSubtitleDlMenu();
            });
        });

        document.addEventListener('click', (e) => {
            if (subDlSplit && !subDlSplit.contains(e.target)) {
                closeSubtitleDlMenu();
            }
        });
    }

    if (subCopyBtn) {
        subCopyBtn.addEventListener('click', async () => {
            const cleanCues = getCleanSubtitleCues();
            const paragraphs = groupSubtitleParagraphs(cleanCues);
            let textToCopy = '';
            if (subtitleMode === 'cues' && cleanCues.length > 0) {
                textToCopy = cleanCues.map((c) => `[${formatCueTimestamp(c.startSec)}] ${c.text}`).join('\n');
            } else if (subtitleMode === 'timestamped' && paragraphs.length > 0) {
                textToCopy = paragraphs.map((p) => `[${formatCueTimestamp(p.startSec)}] ${p.text}`).join('\n\n');
            } else if (paragraphs.length > 0) {
                textToCopy = paragraphs.map((p) => p.text).join('\n\n');
            } else {
                textToCopy = subtitleContent.plain_text || subtitleContent.srt_text || '';
            }
            if (!textToCopy) return;
            try {
                await navigator.clipboard.writeText(textToCopy);
                const labelEl = subCopyBtnLabel || subCopyBtn;
                labelEl.textContent = window.t('subCopiedBtn');
                setTimeout(() => {
                    labelEl.textContent = window.t('subCopyBtn');
                }, 1500);
            } catch (_) {
                /* fallback ignored in headless / restricted contexts */
            }
        });
    }

    // --- 7. VIDEO TO MP3 COLLAPSIBLE TOOL & NAVBAR TOOLS DROPDOWN ---
    function setMp3Expanded(expanded) {
        mp3Expanded = Boolean(expanded);
        if (mp3Card) mp3Card.classList.toggle('is-open', mp3Expanded);
        if (mp3Body) mp3Body.classList.toggle('hidden', !mp3Expanded);
        if (mp3ToggleBtn) mp3ToggleBtn.setAttribute('aria-expanded', String(mp3Expanded));
        if (mp3ToggleLabel) {
            mp3ToggleLabel.textContent = window.t(mp3Expanded ? 'mp3Collapse' : 'mp3Expand');
        }
    }
    setMp3Expanded(false);

    if (mp3ToggleBtn) {
        mp3ToggleBtn.addEventListener('click', () => {
            setMp3Expanded(!mp3Expanded);
        });
    }

    function setSelectedMp3File(file) {
        selectedMp3File = file || null;
        if (mp3FileName) {
            mp3FileName.textContent = selectedMp3File ? selectedMp3File.name : window.t('noFileChosen');
        }
    }
    bindFileDropzone(mp3Dropzone, mp3FileInput, setSelectedMp3File);

    function parseFilenameFromDisposition(headerValue, fallbackName) {
        if (!headerValue) return fallbackName;
        const utf8Match = headerValue.match(/filename\*=UTF-8''([^;\s]+)/i);
        if (utf8Match && utf8Match[1]) {
            try {
                return decodeURIComponent(utf8Match[1]);
            } catch (_) {
                /* fallback below */
            }
        }
        const basicMatch = headerValue.match(/filename="?([^";]+)"?/i);
        return (basicMatch && basicMatch[1]) ? basicMatch[1] : fallbackName;
    }

    function setStatusBanner(el, state, text) {
        if (!el) return;
        el.classList.remove('hidden', 'is-working');
        if (state === 'working') {
            el.classList.add('is-working');
            el.innerHTML = `<span class="btn-inline-spinner" aria-hidden="true"></span><span>${escapeHtml(text)}</span>`;
        } else if (state === 'done') {
            el.textContent = text;
        } else {
            el.classList.add('hidden');
            el.textContent = '';
        }
    }

    async function runLockedFetchDownload({
        button,
        statusEl,
        errorElId,
        url,
        method = 'GET',
        body = undefined,
        fallbackFilename = 'download.bin',
        loadingKey,
        busyNoticeKey,
        doneNoticeKey,
        defaultLabelKey,
    }) {
        if (!button || button.dataset.loading === '1') return;
        const errEl = errorElId ? document.getElementById(errorElId) : null;
        if (errEl) errEl.classList.add('hidden');

        button.dataset.loading = '1';
        button.classList.add('is-loading');
        button.setAttribute('aria-busy', 'true');
        button.setAttribute('aria-disabled', 'true');
        if ('disabled' in button) button.disabled = true;
        button.innerHTML = `<span class="btn-inline-spinner" aria-hidden="true"></span><span>${escapeHtml(window.t(loadingKey))}</span>`;
        setStatusBanner(statusEl, 'working', window.t(busyNoticeKey));

        try {
            const resp = await fetch(url, { method, body });
            if (!resp.ok) {
                const errJson = await resp.json().catch(() => ({}));
                throw new Error(errJson.detail || errJson.error || window.t('errUnknown'));
            }
            const blob = await resp.blob();
            const filename = parseFilenameFromDisposition(
                resp.headers.get('Content-Disposition'),
                fallbackFilename
            );
            const objUrl = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = objUrl;
            a.download = filename;
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(objUrl), 5000);
            setStatusBanner(statusEl, 'done', window.t(doneNoticeKey));
        } catch (e) {
            setStatusBanner(statusEl, 'clear', '');
            if (errorElId) showError(e.message, errorElId);
        } finally {
            delete button.dataset.loading;
            button.classList.remove('is-loading');
            button.removeAttribute('aria-busy');
            button.removeAttribute('aria-disabled');
            if ('disabled' in button) button.disabled = false;
            button.textContent = window.t(defaultLabelKey);
        }
    }

    const SINGLE_PHASE_I18N = {
        preparing: 'singlePhasePreparing',
        downloading: 'singlePhaseDownloading',
        merging: 'singlePhaseMerging',
        transcoding: 'singlePhaseTranscoding',
        completed: 'singlePhaseCompleted',
    };
    const singleDlUiState = {
        visible: false,
        phaseKey: 'singlePhasePreparing',
        percent: 0,
        indeterminate: false,
        done: false,
    };

    function renderSingleDlProgress({ visible, phaseKey, percent = 0, indeterminate = false, done = false }) {
        singleDlUiState.visible = Boolean(visible);
        if (phaseKey) singleDlUiState.phaseKey = phaseKey;
        singleDlUiState.percent = Math.max(0, Math.min(100, Number(percent) || 0));
        singleDlUiState.indeterminate = Boolean(indeterminate);
        singleDlUiState.done = Boolean(done);

        if (!resultDlProgress) return;
        if (!singleDlUiState.visible) {
            resultDlProgress.classList.add('hidden');
            resultDlProgress.classList.remove('is-done', 'is-indeterminate');
            if (resultDlFill) resultDlFill.style.width = '0%';
            return;
        }
        resultDlProgress.classList.remove('hidden');
        resultDlProgress.classList.toggle('is-indeterminate', singleDlUiState.indeterminate);
        resultDlProgress.classList.toggle('is-done', singleDlUiState.done);
        if (resultDlPhaseText) {
            resultDlPhaseText.textContent = window.t(singleDlUiState.phaseKey);
        }
        if (resultDlPercentText) {
            resultDlPercentText.textContent = `${Math.round(singleDlUiState.percent)}%`;
        }
        if (resultDlFill && !singleDlUiState.indeterminate) {
            resultDlFill.style.width = `${singleDlUiState.percent}%`;
        }
    }

    syncSingleDlProgressLanguage = function () {
        if (singleDlUiState.visible && resultDlPhaseText) {
            resultDlPhaseText.textContent = window.t(singleDlUiState.phaseKey);
        }
    };

    function setMediaButtonLocked(btn, locked, loadingKey, defaultLabelKey) {
        if (!btn) return;
        if (locked) {
            btn.dataset.loading = '1';
            btn.classList.add('is-loading');
            btn.setAttribute('aria-busy', 'true');
            btn.setAttribute('aria-disabled', 'true');
            if ('disabled' in btn) btn.disabled = true;
            if (loadingKey) {
                btn.innerHTML = `<span class="btn-inline-spinner" aria-hidden="true"></span><span>${escapeHtml(window.t(loadingKey))}</span>`;
            }
        } else {
            delete btn.dataset.loading;
            btn.classList.remove('is-loading');
            btn.removeAttribute('aria-busy');
            btn.removeAttribute('aria-disabled');
            if ('disabled' in btn) btn.disabled = false;
            if (defaultLabelKey) {
                btn.textContent = window.t(defaultLabelKey);
            }
        }
    }

    async function runSingleMediaProgressDownload({
        kind,
        primaryBtn,
        siblingBtn,
        loadingKey,
        defaultLabelKey,
        siblingLabelKey,
        fallbackFilename,
    }) {
        if (!primaryBtn || primaryBtn.dataset.loading === '1' || !currentExtractedUrl) return;
        const errEl = document.getElementById('error');
        if (errEl) errEl.classList.add('hidden');

        if (typeof activeSingleDlCleanup === 'function') {
            activeSingleDlCleanup(false);
        }

        setMediaButtonLocked(primaryBtn, true, loadingKey, defaultLabelKey);
        if (siblingBtn) setMediaButtonLocked(siblingBtn, true, null, siblingLabelKey);
        renderSingleDlProgress({
            visible: true,
            phaseKey: 'singlePhasePreparing',
            percent: 0,
            indeterminate: true,
            done: false,
        });

        let eventSource = null;
        let settled = false;
        const finishDownloadCycle = (hideBar) => {
            if (settled && !hideBar) return;
            settled = true;
            if (eventSource) {
                eventSource.close();
                eventSource = null;
            }
            setMediaButtonLocked(primaryBtn, false, null, defaultLabelKey);
            if (siblingBtn) setMediaButtonLocked(siblingBtn, false, null, siblingLabelKey);
            if (hideBar) {
                renderSingleDlProgress({ visible: false });
            }
            if (activeSingleDlCleanup === finishDownloadCycle) {
                activeSingleDlCleanup = null;
            }
        };
        activeSingleDlCleanup = finishDownloadCycle;

        try {
            const resp = await fetch('/api/single-download/start', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    url: currentExtractedUrl,
                    kind,
                    filename: fallbackFilename,
                }),
            });
            const data = await resp.json().catch(() => ({}));
            if (!resp.ok || !data.success || !data.job_id) {
                throw new Error(data.detail || data.error || window.t('errUnknown'));
            }

            eventSource = new EventSource(`/api/progress/${encodeURIComponent(data.job_id)}`);
            eventSource.onmessage = (evt) => {
                if (settled) return;
                const progress = JSON.parse(evt.data || '{}');
                const st = progress.status;

                if (st === 'preparing' || st === 'downloading' || st === 'processing') {
                    const pct = Number(progress.percent) || 0;
                    const phase = progress.phase || st;
                    const phaseKey = SINGLE_PHASE_I18N[phase] || 'singlePhaseDownloading';
                    renderSingleDlProgress({
                        visible: true,
                        phaseKey,
                        percent: pct,
                        indeterminate: st === 'preparing' && pct < 2,
                        done: false,
                    });
                    return;
                }

                if (st === 'completed') {
                    renderSingleDlProgress({
                        visible: true,
                        phaseKey: 'singlePhaseCompleted',
                        percent: 100,
                        indeterminate: false,
                        done: true,
                    });
                    finishDownloadCycle(false);
                    if (progress.file_url) {
                        triggerDownload(progress.file_url, progress.filename || fallbackFilename);
                    }
                    return;
                }

                if (st === 'error' || st === 'not_found') {
                    finishDownloadCycle(true);
                    showError(progress.msg || window.t('errUnknown'), 'error');
                }
            };

            eventSource.onerror = () => {
                if (settled) return;
                finishDownloadCycle(true);
                showError(window.t('errNetworkReq') + 'SSE interrupted', 'error');
            };
        } catch (e) {
            finishDownloadCycle(true);
            showError(e.message || window.t('errUnknown'), 'error');
        }
    }

    if (dlVideoBtn) {
        dlVideoBtn.addEventListener('click', (e) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey) return;
            e.preventDefault();
            const targetHref = dlVideoBtn.getAttribute('href');
            if (!targetHref || targetHref === '#') return;
            const stem = (currentMediaTitle || 'video').replace(/[\\/:*?"<>|]/g, '_') || 'video';
            runSingleMediaProgressDownload({
                kind: 'video',
                primaryBtn: dlVideoBtn,
                siblingBtn: dlAudioBtn,
                loadingKey: 'dlVideoWorking',
                defaultLabelKey: 'previewDownloadBtn',
                siblingLabelKey: 'dlAudioBtn',
                fallbackFilename: `${stem}.mp4`,
            });
        });
    }

    if (dlAudioBtn) {
        dlAudioBtn.addEventListener('click', (e) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey) return;
            e.preventDefault();
            const targetHref = dlAudioBtn.getAttribute('href');
            if (!targetHref || targetHref === '#') return;
            const stem = (currentMediaTitle || 'audio').replace(/[\\/:*?"<>|]/g, '_') || 'audio';
            runSingleMediaProgressDownload({
                kind: 'audio',
                primaryBtn: dlAudioBtn,
                siblingBtn: dlVideoBtn,
                loadingKey: 'dlAudioWorking',
                defaultLabelKey: 'dlAudioBtn',
                siblingLabelKey: 'previewDownloadBtn',
                fallbackFilename: `${stem}.mp3`,
            });
        });
    }

    if (mp3ConvertBtn) {
        mp3ConvertBtn.addEventListener('click', () => {
            const file = selectedMp3File || (mp3FileInput && mp3FileInput.files[0]);
            if (!file) {
                if (mp3StatusMsg) mp3StatusMsg.classList.add('hidden');
                showError(window.t('mp3SelectFileErr'), 'mp3Error');
                return;
            }
            const maxUploadMb = authState && Number(authState.max_upload_mb);
            if (Number.isFinite(maxUploadMb) && maxUploadMb > 0 && file.size > maxUploadMb * 1024 * 1024) {
                if (mp3StatusMsg) mp3StatusMsg.classList.add('hidden');
                const sizeMb = (file.size / (1024 * 1024)).toFixed(1);
                const msg = window.t('mp3FileTooLargeErr')
                    .replace('{max}', String(maxUploadMb))
                    .replace('{size}', sizeMb);
                showError(msg, 'mp3Error');
                return;
            }
            const fd = new FormData();
            fd.append('file', file);
            const stem = (file.name || 'audio').replace(/\.[^/.]+$/, '') || 'audio';
            runLockedFetchDownload({
                button: mp3ConvertBtn,
                statusEl: mp3StatusMsg,
                errorElId: 'mp3Error',
                url: '/api/convert-mp3',
                method: 'POST',
                body: fd,
                fallbackFilename: `${stem}.mp3`,
                loadingKey: 'mp3Converting',
                busyNoticeKey: 'dlBusyNotice',
                doneNoticeKey: 'mp3ConvertDone',
                defaultLabelKey: 'mp3ConvertBtn',
            });
        });
    }

    // Navbar Tools Dropdown
    const toolsMenuWrap = document.getElementById('toolsMenuWrap');
    const toolsMenuBtn = document.getElementById('toolsMenuBtn');
    const toolsDropdown = document.getElementById('toolsDropdown');
    let toolsMenuOpen = false;

    function setToolsMenuOpen(open) {
        toolsMenuOpen = Boolean(open);
        if (toolsMenuWrap) toolsMenuWrap.classList.toggle('is-open', toolsMenuOpen);
        if (toolsDropdown) toolsDropdown.classList.toggle('hidden', !toolsMenuOpen);
        if (toolsMenuBtn) toolsMenuBtn.setAttribute('aria-expanded', String(toolsMenuOpen));
    }

    function focusTopSearchForMode(mode, actionName) {
        setSearchMode(mode);
        const existingUrl = urlInput ? urlInput.value.trim() : '';
        const isAlreadyParsed = Boolean(
            existingUrl
            && (currentExtractedUrl === existingUrl || lastExtractedInputUrl === existingUrl)
            && !resultDiv.classList.contains('hidden')
        );
        if (existingUrl) {
            if (isAlreadyParsed) {
                if (actionName === 'subtitles') {
                    fetchAndRenderSubtitles();
                } else if (actionName === 'mp3') {
                    resultDiv.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                    if (dlAudioBtn) dlAudioBtn.click();
                }
            } else {
                pendingToolAction = actionName;
                if (extractBtn) extractBtn.click();
            }
        } else if (urlInput) {
            const scrollTarget = searchModeTabs || urlInput;
            scrollTarget.scrollIntoView({ behavior: 'smooth', block: 'center' });
            requestAnimationFrame(() => urlInput.focus({ preventScroll: true }));
        }
    }

    if (toolsMenuBtn && toolsDropdown) {
        toolsMenuBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            setToolsMenuOpen(!toolsMenuOpen);
        });

        document.addEventListener('click', (e) => {
            if (toolsMenuOpen && toolsMenuWrap && !toolsMenuWrap.contains(e.target)) {
                setToolsMenuOpen(false);
            }
        });

        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && toolsMenuOpen) setToolsMenuOpen(false);
        });

        toolsDropdown.querySelectorAll('.nav-tools-item').forEach((item) => {
            item.addEventListener('click', () => {
                const action = item.dataset.toolAction;
                setToolsMenuOpen(false);
                if (action === 'local-mp3') {
                    setMp3Expanded(true);
                    if (mp3Card) mp3Card.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    return;
                }
                if (action === 'batch-download') {
                    const batchCardEl = document.getElementById('batchCard');
                    if (batchCardEl) batchCardEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    const batchUrlsEl = document.getElementById('batchUrlsInput');
                    if (batchUrlsEl) requestAnimationFrame(() => batchUrlsEl.focus({ preventScroll: true }));
                    return;
                }
                if (action === 'url-mp3') {
                    focusTopSearchForMode('mp3', 'mp3');
                    return;
                }
                if (action === 'video-subtitles') {
                    focusTopSearchForMode('subtitles', 'subtitles');
                    return;
                }
                if (action === 'scroll-desktop') {
                    const deskEl = document.getElementById('desktopAppSection');
                    if (deskEl) deskEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    return;
                }
                if (action === 'scroll-extension') {
                    const extEl = document.getElementById('extensionSection');
                    if (extEl) extEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }
            });
        });
    }

    // Auto-fill and trigger action when launched from browser extension (?url=...&tool=subtitles|mp3|extract)
    try {
        const launchParams = new URLSearchParams(window.location.search);
        const launchUrl = (launchParams.get('url') || '').trim();
        const launchTool = (launchParams.get('tool') || '').trim();
        if (launchTool === 'subtitles') {
            setSearchMode('subtitles');
        } else if (launchTool === 'mp3') {
            setSearchMode('mp3');
        }
        if (launchUrl && /^https?:\/\//i.test(launchUrl) && urlInput && extractBtn) {
            urlInput.value = launchUrl;
            if (typeof syncUrlClearBtn === 'function') syncUrlClearBtn();
            if (launchTool === 'subtitles') {
                pendingToolAction = 'subtitles';
            } else if (launchTool === 'mp3') {
                pendingToolAction = 'mp3';
            }
            if (launchTool === 'subtitles' || launchTool === 'mp3' || launchTool === 'extract') {
                extractBtn.click();
            }
        }
    } catch (_) {
        // Ignore malformed URL params
    }
});