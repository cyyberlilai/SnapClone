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
    const mp3UrlInput = document.getElementById('mp3UrlInput');
    const mp3UrlExtractBtn = document.getElementById('mp3UrlExtractBtn');
    const mp3StatusMsg = document.getElementById('mp3StatusMsg');
    const mp3ErrorEl = document.getElementById('mp3Error');

    let currentExtractedUrl = '';
    let currentMediaTitle = 'video';
    let subtitleTracks = [];
    let subtitleContent = { cues: [], plain_text: '', srt_text: '', vtt_text: '' };
    let subtitleMode = 'transcript';
    let subtitleDownloadFmt = 'srt';
    let pendingToolAction = '';
    let mp3Expanded = false;
    let selectedThumbFile = null;
    let selectedVideoFile = null;
    let selectedMp3File = null;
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

    function applyLanguage(lang) {
        window.setLanguage(lang);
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
        if (mp3NameEl && typeof selectedMp3File !== 'undefined' && !selectedMp3File) {
            mp3NameEl.textContent = window.t('noFileChosen');
        }
        const thumbNameEl = document.getElementById('fileNameThumb');
        if (thumbNameEl && typeof selectedThumbFile !== 'undefined' && !selectedThumbFile) {
            thumbNameEl.textContent = window.t('noFileChosen');
        }
        const videoNameEl = document.getElementById('fileNameVideo');
        if (videoNameEl && typeof selectedVideoFile !== 'undefined' && !selectedVideoFile) {
            videoNameEl.textContent = window.t('noFileChosen');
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

    langToggleBtn.addEventListener('click', () => {
        currentLang = (currentLang === 'zh') ? 'en' : 'zh';
        localStorage.setItem('snapclone_lang', currentLang);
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
                <circle cx="12" cy="12" r="10" fill="#ef4444"/>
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
    const urlInput = document.getElementById('urlInput');
    const extractBtn = document.getElementById('extractBtn');
    const loading = document.getElementById('loading');
    const resultDiv = document.getElementById('result');
    const thumbnail = document.getElementById('thumbnail');
    const mediaTitle = document.getElementById('mediaTitle');
    const dlVideoBtn = document.getElementById('dlVideoBtn');
    const dlThumbnailBtn = document.getElementById('dlThumbnailBtn');
    const dlAudioBtn = document.getElementById('dlAudioBtn');
    const extractSubBtn = document.getElementById('extractSubBtn');
    const resultDlStatus = document.getElementById('resultDlStatus');
    const mediaPartBar = document.getElementById('mediaPartBar');
    const mediaPartBadge = document.getElementById('mediaPartBadge');
    const mediaPartSelect = document.getElementById('mediaPartSelect');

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
            mediaPartBar.classList.add('hidden');
            mediaPartSelect.innerHTML = '';
            return;
        }
        const curr = Number(parts.current_index || 1);
        const total = Number(parts.total || items.length);
        mediaPartBadge.textContent = (window.t('mediaPartBadgeTpl') || '多 P 合集 · 当前 P{curr} / 共 {total} P')
            .replace('{curr}', String(curr))
            .replace('{total}', String(total));
        mediaPartSelect.innerHTML = '';
        items.forEach((it) => {
            const opt = document.createElement('option');
            opt.value = it.url;
            opt.textContent = `P${it.index} · ${it.title}${formatPartDuration(it.duration)}`;
            if (Number(it.index) === curr) opt.selected = true;
            mediaPartSelect.appendChild(opt);
        });
        mediaPartBar.classList.remove('hidden');
    }

    if (mediaPartSelect) {
        mediaPartSelect.addEventListener('change', () => {
            const nextUrl = mediaPartSelect.value;
            if (!nextUrl || !urlInput || !extractBtn) return;
            const keepSubOpen = subtitlePanel && !subtitlePanel.classList.contains('hidden');
            if (keepSubOpen) pendingToolAction = 'subtitles';
            urlInput.value = nextUrl;
            extractBtn.click();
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
                currentMediaTitle = data.title || 'video';
                mediaTitle.textContent = data.title;
                renderPartsBar(data.parts);
                if (data.thumbnail) {
                    const proxiedThumb = `/api/proxy-image?url=${encodeURIComponent(data.thumbnail)}`;
                    const downloadThumb = `/api/proxy-image?url=${encodeURIComponent(data.thumbnail)}&download=true`;
                    thumbnail.src = proxiedThumb;
                    thumbnail.style.display = 'block';
                    dlThumbnailBtn.href = downloadThumb;
                    dlThumbnailBtn.classList.remove('hidden');
                } else {
                    thumbnail.style.display = 'none';
                    dlThumbnailBtn.classList.add('hidden');
                }
                
                thumbnail.onerror = () => thumbnail.style.display = 'none';
                
                dlVideoBtn.href = `/api/download?url=${encodeURIComponent(currentExtractedUrl)}`;
                if (dlAudioBtn) {
                    dlAudioBtn.href = `/api/download-audio?url=${encodeURIComponent(currentExtractedUrl)}`;
                }
                if (subtitlePanel) subtitlePanel.classList.add('hidden');
                if (resultDlStatus) {
                    resultDlStatus.classList.add('hidden');
                    resultDlStatus.classList.remove('is-working');
                    resultDlStatus.textContent = '';
                }
                if (subHintBanner) {
                    subHintBanner.classList.add('hidden');
                    subHintBanner.classList.remove('is-success');
                    if (subHintText) subHintText.textContent = '';
                    if (subAiFallbackRow) subAiFallbackRow.classList.add('hidden');
                }
                resultDiv.classList.remove('hidden');

                const actionToRun = pendingToolAction;
                pendingToolAction = '';
                if (actionToRun === 'subtitles' && typeof fetchAndRenderSubtitles === 'function') {
                    await fetchAndRenderSubtitles();
                } else if (actionToRun === 'youtube-mp3' && dlAudioBtn) {
                    dlAudioBtn.click();
                }
            } else {
                showError(window.t('errParseFail') + (data.error || window.t('errUnknown')));
            }
        } catch (e) {
            showError(window.t('errNetworkReq') + e.message);
        } finally {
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

    function renderBatchFailures(boxEl, failures) {
        if (!boxEl) return;
        const list = Array.isArray(failures) ? failures : [];
        if (!list.length) {
            boxEl.classList.add('hidden');
            boxEl.innerHTML = '';
            return;
        }
        const title = window.t('batchFailSummaryTitle').replace('{fail}', String(list.length));
        const itemsHtml = list.map((item) => (
            `<li class="batch-failure-item">` +
            `<div class="batch-failure-url">#${escapeHtml(String(item.index || '?'))} · ${escapeHtml(item.url || '')}</div>` +
            `<div class="batch-failure-reason">${escapeHtml(item.error || window.t('errUnknown'))}</div>` +
            `</li>`
        )).join('');
        boxEl.innerHTML = `<div class="batch-failures-title">${escapeHtml(title)}</div><ul class="batch-failures-list">${itemsHtml}</ul>`;
        boxEl.classList.remove('hidden');
    }

    function resetBatchProgressUi(containerEl, cancelBtn, failuresBoxEl) {
        if (containerEl) {
            containerEl.classList.remove('is-completed', 'is-partial', 'is-failed', 'is-cancelled');
        }
        if (failuresBoxEl) {
            failuresBoxEl.classList.add('hidden');
            failuresBoxEl.innerHTML = '';
        }
        if (cancelBtn) {
            cancelBtn.disabled = false;
            cancelBtn.textContent = window.t('batchCancelBtn');
            cancelBtn.classList.remove('hidden');
        }
    }

    function attachBatchCancelHandler(cancelBtn, batchId) {
        if (!cancelBtn) return;
        cancelBtn.onclick = async () => {
            cancelBtn.disabled = true;
            cancelBtn.textContent = window.t('batchCancelling');
            try {
                await fetch(`/api/batch-cancel/${encodeURIComponent(batchId)}`, { method: 'POST' });
            } catch (_) {
                /* SSE stream will settle state */
            }
        };
    }

    function applyBatchCompletionState({ progress, containerEl, detailEl, failuresBoxEl, cancelBtn, zipName, allSuccessKey }) {
        if (cancelBtn) cancelBtn.classList.add('hidden');
        const failures = Array.isArray(progress.failures) ? progress.failures : [];
        const failed = Number(progress.failed || failures.length || 0);
        const succeeded = Number(progress.succeeded ?? Math.max(0, Number(progress.total || 0) - failed));

        if (containerEl) {
            containerEl.classList.remove('is-completed', 'is-partial', 'is-failed', 'is-cancelled');
            if (failed > 0 && succeeded > 0) {
                containerEl.classList.add('is-partial');
            } else if (failed > 0 && succeeded === 0) {
                containerEl.classList.add('is-failed');
            } else {
                containerEl.classList.add('is-completed');
            }
        }

        if (detailEl) {
            if (failed > 0 && succeeded === 0) {
                detailEl.textContent = window.t('msgBatchAllFailed').replace('{fail}', String(failed));
            } else if (failed > 0) {
                detailEl.textContent = window.t('msgBatchPartial')
                    .replace('{ok}', String(succeeded))
                    .replace('{fail}', String(failed));
            } else {
                detailEl.textContent = window.t(allSuccessKey);
            }
        }
        renderBatchFailures(failuresBoxEl, failures);
        if (progress.zip_url) {
            triggerDownload(progress.zip_url, zipName);
        }
    }

    // --- 4. BATCH THUMBNAILS WITH SSE PROGRESS ---
    const batchThumbDropzone = document.getElementById('batchThumbDropzone');
    const batchFileInput = document.getElementById('batchFileInput');
    const fileNameThumb = document.getElementById('fileNameThumb');
    const batchDownloadBtn = document.getElementById('batchDownloadBtn');

    function setSelectedThumbFile(file) {
        selectedThumbFile = file || null;
        if (fileNameThumb) {
            fileNameThumb.textContent = selectedThumbFile ? selectedThumbFile.name : window.t('noFileChosen');
        }
    }
    bindFileDropzone(batchThumbDropzone, batchFileInput, setSelectedThumbFile);

    const thumbProgressPanel = document.getElementById('batchThumbProgressPanel');
    const thumbProgressFill = document.getElementById('thumbProgressFill');
    const thumbProgressPercentText = document.getElementById('thumbProgressPercentText');
    const thumbProgressStatusText = document.getElementById('thumbProgressStatusText');
    const thumbProgressDetailMsg = document.getElementById('thumbProgressDetailMsg');
    const thumbCancelBtn = document.getElementById('thumbCancelBtn');
    const thumbBatchFailures = document.getElementById('thumbBatchFailures');

    batchDownloadBtn.addEventListener('click', async () => {
        const file = selectedThumbFile || (batchFileInput && batchFileInput.files[0]);
        if (!file) return showError(window.t('errSelectTxt'), 'batchError');

        document.getElementById('batchError').classList.add('hidden');
        batchDownloadBtn.disabled = true;
        thumbProgressPanel.classList.remove('hidden');
        const thumbContainer = thumbProgressPanel.querySelector('.progress-container');
        resetBatchProgressUi(thumbContainer, thumbCancelBtn, thumbBatchFailures);
        if (thumbProgressFill) thumbProgressFill.style.width = '0%';
        if (thumbProgressPercentText) thumbProgressPercentText.textContent = '0%';

        const fd = new FormData();
        fd.append('file', file);

        try {
            const resp = await fetch('/api/batch-thumbnails', { method: 'POST', body: fd });
            const data = await resp.json();

            if (data.success) {
                const batchId = data.batch_id;
                attachBatchCancelHandler(thumbCancelBtn, batchId);
                const eventSource = new EventSource(`/api/progress/${batchId}`);

                eventSource.onmessage = (event) => {
                    const progress = JSON.parse(event.data);

                    if (progress.status === 'preparing' || progress.status === 'downloading' || progress.status === 'zipping' || progress.status === 'completed' || progress.status === 'cancelled') {
                        const percent = progress.percent || 0;
                        thumbProgressFill.style.width = `${percent}%`;
                        thumbProgressPercentText.textContent = `${Math.round(percent)}%`;

                        const statusKey = 'status' + progress.status.charAt(0).toUpperCase() + progress.status.slice(1);
                        thumbProgressStatusText.textContent = window.t(statusKey);

                        if (progress.status === 'downloading' && progress.current_item) {
                            thumbProgressDetailMsg.textContent = window.t('msgFetchingThumb')
                                .replace('{curr}', progress.current_item)
                                .replace('{total}', progress.total);
                        } else if (progress.status === 'zipping') {
                            thumbProgressDetailMsg.textContent = window.t('msgZipping');
                        } else {
                            thumbProgressDetailMsg.textContent = progress.msg;
                        }
                        if (Array.isArray(progress.failures) && progress.failures.length) {
                            renderBatchFailures(thumbBatchFailures, progress.failures);
                        }
                    }

                    if (progress.status === 'completed') {
                        eventSource.close();
                        batchDownloadBtn.disabled = false;
                        applyBatchCompletionState({
                            progress,
                            containerEl: thumbContainer,
                            detailEl: thumbProgressDetailMsg,
                            failuresBoxEl: thumbBatchFailures,
                            cancelBtn: thumbCancelBtn,
                            zipName: 'thumbnails_batch.zip',
                            allSuccessKey: 'msgAllThumbsFinished',
                        });
                    }

                    if (progress.status === 'cancelled') {
                        eventSource.close();
                        batchDownloadBtn.disabled = false;
                        if (thumbCancelBtn) thumbCancelBtn.classList.add('hidden');
                        if (thumbContainer) thumbContainer.classList.add('is-cancelled');
                        thumbProgressDetailMsg.textContent = window.t('msgBatchCancelled');
                        renderBatchFailures(thumbBatchFailures, progress.failures);
                    }

                    if (progress.status === 'error') {
                        eventSource.close();
                        if (thumbCancelBtn) thumbCancelBtn.classList.add('hidden');
                        if (thumbContainer) thumbContainer.classList.add('is-failed');
                        showError(progress.msg, 'batchError');
                        batchDownloadBtn.disabled = false;
                    }
                };

                eventSource.onerror = () => {
                    eventSource.close();
                    if (thumbCancelBtn) thumbCancelBtn.classList.add('hidden');
                    batchDownloadBtn.disabled = false;
                };
            } else {
                if (thumbCancelBtn) thumbCancelBtn.classList.add('hidden');
                showError(data.error, 'batchError');
                batchDownloadBtn.disabled = false;
            }
        } catch (e) {
            if (thumbCancelBtn) thumbCancelBtn.classList.add('hidden');
            showError(e.message, 'batchError');
            batchDownloadBtn.disabled = false;
        }
    });

    // --- 5. BATCH VIDEOS WITH SSE PROGRESS ---
    const batchVideoDropzone = document.getElementById('batchVideoDropzone');
    const batchVideoFileInput = document.getElementById('batchVideoFileInput');
    const fileNameVideo = document.getElementById('fileNameVideo');
    const batchVideoDownloadBtn = document.getElementById('batchVideoDownloadBtn');

    function setSelectedVideoFile(file) {
        selectedVideoFile = file || null;
        if (fileNameVideo) {
            fileNameVideo.textContent = selectedVideoFile ? selectedVideoFile.name : window.t('noFileChosen');
        }
    }
    bindFileDropzone(batchVideoDropzone, batchVideoFileInput, setSelectedVideoFile);

    const progressPanel = document.getElementById('batchVideoProgressPanel');
    const progressFill = document.getElementById('progressFill');
    const progressPercentText = document.getElementById('progressPercentText');
    const progressStatusText = document.getElementById('progressStatusText');
    const progressSpeedText = document.getElementById('progressSpeedText');
    const progressETAText = document.getElementById('progressETAText');
    const progressDetailMsg = document.getElementById('progressDetailMsg');
    const videoCancelBtn = document.getElementById('videoCancelBtn');
    const videoBatchFailures = document.getElementById('videoBatchFailures');

    batchVideoDownloadBtn.addEventListener('click', async () => {
        const file = selectedVideoFile || (batchVideoFileInput && batchVideoFileInput.files[0]);
        if (!file) return showError(window.t('errSelectTxt'), 'batchVideoError');

        document.getElementById('batchVideoError').classList.add('hidden');
        batchVideoDownloadBtn.disabled = true;
        progressPanel.classList.remove('hidden');
        const videoContainer = progressPanel.querySelector('.progress-container');
        resetBatchProgressUi(videoContainer, videoCancelBtn, videoBatchFailures);
        if (progressFill) progressFill.style.width = '0%';
        if (progressPercentText) progressPercentText.textContent = '0%';

        const fd = new FormData();
        fd.append('file', file);

        try {
            const resp = await fetch('/api/batch-videos', { method: 'POST', body: fd });
            const data = await resp.json();

            if (data.success) {
                const batchId = data.batch_id;
                attachBatchCancelHandler(videoCancelBtn, batchId);
                const eventSource = new EventSource(`/api/progress/${batchId}`);

                eventSource.onmessage = (event) => {
                    const progress = JSON.parse(event.data);

                    if (progress.status === 'preparing' || progress.status === 'downloading' || progress.status === 'zipping' || progress.status === 'completed' || progress.status === 'cancelled') {
                        const percent = progress.percent || 0;
                        progressFill.style.width = `${percent}%`;
                        progressPercentText.textContent = `${Math.round(percent)}%`;

                        const statusKey = 'status' + progress.status.charAt(0).toUpperCase() + progress.status.slice(1);
                        progressStatusText.textContent = window.t(statusKey);

                        progressSpeedText.textContent = window.t('labelSpeed') + progress.speed;
                        progressETAText.textContent = window.t('labelETA') + progress.eta;

                        if (progress.status === 'downloading' && progress.current_item) {
                            progressDetailMsg.textContent = window.t('msgDownloadingVideo')
                                .replace('{curr}', progress.current_item)
                                .replace('{total}', progress.total);
                        } else if (progress.status === 'preparing' && progress.current_item) {
                            progressDetailMsg.textContent = window.t('msgProcessingVideo')
                                .replace('{curr}', progress.current_item)
                                .replace('{total}', progress.total);
                        } else if (progress.status === 'zipping') {
                            progressDetailMsg.textContent = window.t('msgZipping');
                        } else {
                            progressDetailMsg.textContent = progress.msg;
                        }
                        if (Array.isArray(progress.failures) && progress.failures.length) {
                            renderBatchFailures(videoBatchFailures, progress.failures);
                        }
                    }

                    if (progress.status === 'completed') {
                        eventSource.close();
                        batchVideoDownloadBtn.disabled = false;
                        applyBatchCompletionState({
                            progress,
                            containerEl: videoContainer,
                            detailEl: progressDetailMsg,
                            failuresBoxEl: videoBatchFailures,
                            cancelBtn: videoCancelBtn,
                            zipName: 'videos_batch.zip',
                            allSuccessKey: 'msgAllVideosFinished',
                        });
                    }

                    if (progress.status === 'cancelled') {
                        eventSource.close();
                        batchVideoDownloadBtn.disabled = false;
                        if (videoCancelBtn) videoCancelBtn.classList.add('hidden');
                        if (videoContainer) videoContainer.classList.add('is-cancelled');
                        progressDetailMsg.textContent = window.t('msgBatchCancelled');
                        renderBatchFailures(videoBatchFailures, progress.failures);
                    }

                    if (progress.status === 'error') {
                        eventSource.close();
                        if (videoCancelBtn) videoCancelBtn.classList.add('hidden');
                        if (videoContainer) videoContainer.classList.add('is-failed');
                        showError(progress.msg, 'batchVideoError');
                        batchVideoDownloadBtn.disabled = false;
                    }
                };

                eventSource.onerror = () => {
                    eventSource.close();
                    if (videoCancelBtn) videoCancelBtn.classList.add('hidden');
                    batchVideoDownloadBtn.disabled = false;
                };
            } else {
                if (videoCancelBtn) videoCancelBtn.classList.add('hidden');
                showError(data.error, 'batchVideoError');
                batchVideoDownloadBtn.disabled = false;
            }
        } catch (e) {
            if (videoCancelBtn) videoCancelBtn.classList.add('hidden');
            showError(e.message, 'batchVideoError');
            batchVideoDownloadBtn.disabled = false;
        }
    });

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

    const heroDesktopNudge = document.getElementById('heroDesktopNudge');
    const desktopAppSection = document.getElementById('desktopAppSection');
    if (heroDesktopNudge && desktopAppSection) {
        heroDesktopNudge.addEventListener('click', () => {
            desktopAppSection.scrollIntoView({ behavior: 'smooth', block: 'center' });
        });
    }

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

    function groupSubtitleParagraphs(cleanCues) {
        if (!cleanCues.length) {
            const plain = (subtitleContent.plain_text || '').trim();
            if (!plain) return [];
            return plain
                .split(/\r?\n\s*\r?\n+/)
                .map((block) => block.trim())
                .filter(Boolean)
                .map((text) => ({ startSec: 0, text }));
        }

        const paragraphs = [];
        let current = null;
        let prevEnd = 0;

        for (const cue of cleanCues) {
            const gap = current ? (cue.startSec - prevEnd) : 0;
            const elapsed = current ? (cue.startSec - current.startSec) : 0;
            const shouldBreak = current && (
                gap >= 2.8 ||
                (elapsed >= 90 && current.text.length >= 180) ||
                current.text.length >= 420
            );
            if (shouldBreak) {
                paragraphs.push(current);
                current = null;
            }
            if (!current) {
                current = { startSec: cue.startSec, text: cue.text };
            } else {
                current.text = appendSubtitleFragment(current.text, cue.text);
            }
            prevEnd = cue.endSec;
        }
        if (current && current.text) {
            paragraphs.push(current);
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

    function updateSubtitleDownloadLinks() {
        if (!subTrackSelect) return;
        const selectedOpt = subTrackSelect.options[subTrackSelect.selectedIndex];
        const trackUrl = selectedOpt ? selectedOpt.value : '';
        if (subDlSplit) subDlSplit.classList.toggle('hidden', !trackUrl);

        const optMap = [
            { el: subDlSrtOpt, fmt: 'srt' },
            { el: subDlVttOpt, fmt: 'vtt' },
            { el: subDlTxtOpt, fmt: 'txt' },
        ];
        optMap.forEach(({ el, fmt }) => {
            if (!el) return;
            el.href = buildSubtitleDownloadUrl(fmt);
            el.classList.toggle('is-selected', fmt === subtitleDownloadFmt);
        });

        if (subDlMainBtn) {
            subDlMainBtn.href = buildSubtitleDownloadUrl(subtitleDownloadFmt);
        }
        if (subDlMainLabel) {
            const prefix = window.t('subDlPrefix') || '下载 ';
            subDlMainLabel.textContent = `${prefix}${subtitleDownloadFmt.toUpperCase()}`;
        }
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

    function renderSubtitleContent() {
        if (!subPreviewBox) return;
        updateSubtitleModeButtons();
        const cleanCues = getCleanSubtitleCues();
        const paragraphs = groupSubtitleParagraphs(cleanCues);

        if (subtitleMode === 'cues' && cleanCues.length > 0) {
            subPreviewBox.innerHTML = `<div class="subtitle-cues-list">${cleanCues.map((cue) => (
                `<div class="subtitle-cue-row">` +
                `<span class="subtitle-cue-time">[${formatCueTimestamp(cue.startSec)}]</span>` +
                `<span class="subtitle-cue-text">${escapeHtml(cue.text)}</span>` +
                `</div>`
            )).join('')}</div>`;
        } else if (subtitleMode === 'timestamped' && paragraphs.length > 0) {
            subPreviewBox.innerHTML = `<div class="subtitle-paragraphs">${paragraphs.map((p) => (
                `<p class="subtitle-paragraph">` +
                `<span class="subtitle-inline-time">[${formatCueTimestamp(p.startSec)}]</span>` +
                `${escapeHtml(p.text)}` +
                `</p>`
            )).join('')}</div>`;
        } else if (paragraphs.length > 0) {
            subPreviewBox.innerHTML = `<div class="subtitle-paragraphs">${paragraphs.map((p) => (
                `<p class="subtitle-paragraph">${escapeHtml(p.text)}</p>`
            )).join('')}</div>`;
        } else {
            subPreviewBox.textContent = '';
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
        if (showAiFallback && asrInfo) {
            const hasEngine = Boolean(asrInfo.asr_available);
            if (subAiEngineBadge) {
                subAiEngineBadge.textContent = hasEngine
                    ? (window.t('subAiEngineLocal') || '本地引擎：{label}').replace('{label}', asrInfo.asr_label || asrInfo.asr_engine || 'Whisper')
                    : (window.t('subAiEngineNeedKey') || '可填 Groq Key 云端识别');
                subAiEngineBadge.classList.remove('hidden');
            }
            if (subGroqKeyInput) {
                subGroqKeyInput.classList.toggle('hidden', hasEngine);
            }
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
        extractSubBtn.disabled = true;
        extractSubBtn.textContent = window.t('extractSubLoading');
        if (subHintBanner) {
            subHintBanner.classList.add('hidden');
            subHintBanner.classList.remove('is-success');
            if (subHintText) subHintText.textContent = '';
            if (subAiFallbackRow) subAiFallbackRow.classList.add('hidden');
        }

        try {
            const resp = await fetch('/api/subtitles', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ url: targetUrl })
            });
            const data = await resp.json();
            if (!resp.ok || !data.success) {
                throw new Error(data.error || data.detail || window.t('errUnknown'));
            }

            if (data.title) currentMediaTitle = data.title;
            if (data.parts) renderPartsBar(data.parts);
            subtitleTracks = Array.isArray(data.tracks) ? data.tracks : [];
            subtitleContent = data.content || { cues: [], plain_text: '', srt_text: '', vtt_text: '' };

            populateSubtitleTracks(subtitleTracks, data.default_track_id);

            if (subtitleTracks.length === 0) {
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

    if (subAiTranscribeBtn) {
        subAiTranscribeBtn.addEventListener('click', async () => {
            const targetUrl = currentExtractedUrl || (urlInput ? urlInput.value.trim() : '');
            if (!targetUrl) return showError(window.t('errInvalidUrl'));
            if (subAiTranscribeBtn.disabled) return;

            const groqKey = subGroqKeyInput ? subGroqKeyInput.value.trim() : '';
            const langArg = currentLang === 'zh' ? 'auto' : 'auto';
            subAiTranscribeBtn.disabled = true;
            subAiTranscribeBtn.classList.add('is-loading');
            subAiTranscribeBtn.innerHTML = `<span class="btn-inline-spinner" aria-hidden="true"></span><span>${escapeHtml(window.t('subAiTranscribing'))}</span>`;

            try {
                const resp = await fetch('/api/subtitles/transcribe', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        url: targetUrl,
                        lang: langArg,
                        groq_api_key: groqKey || null,
                    }),
                });
                const data = await resp.json();
                if (!resp.ok || !data.success) {
                    throw new Error(data.detail || data.error || window.t('errUnknown'));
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
            updateSubtitleDownloadLinks();
            if (subPreviewBox) subPreviewBox.textContent = window.t('extractSubLoading');
            try {
                const resp = await fetch('/api/subtitles/content', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ url: opt.value, ext: opt.dataset.ext || 'vtt' })
                });
                const data = await resp.json();
                if (!resp.ok || !data.success) throw new Error(data.detail || window.t('errUnknown'));
                subtitleContent = {
                    cues: data.cues || [],
                    plain_text: data.plain_text || '',
                    srt_text: data.srt_text || '',
                    vtt_text: data.vtt_text || ''
                };
                renderSubtitleContent();
            } catch (e) {
                if (subHintBanner) {
                    subHintBanner.textContent = window.t('subFetchFail') + e.message;
                    subHintBanner.classList.remove('hidden');
                }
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

    if (subDlMenuToggle && subDlMenu) {
        subDlMenuToggle.addEventListener('click', (e) => {
            e.stopPropagation();
            const willOpen = subDlMenu.classList.contains('hidden');
            subDlMenu.classList.toggle('hidden', !willOpen);
            subDlMenuToggle.setAttribute('aria-expanded', String(willOpen));
        });

        [subDlSrtOpt, subDlVttOpt, subDlTxtOpt].forEach((item) => {
            if (!item) return;
            item.addEventListener('click', () => {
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

    if (dlVideoBtn) {
        dlVideoBtn.addEventListener('click', (e) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey) return;
            e.preventDefault();
            const targetHref = dlVideoBtn.getAttribute('href');
            if (!targetHref || targetHref === '#') return;
            const stem = (currentMediaTitle || 'video').replace(/[\\/:*?"<>|]/g, '_') || 'video';
            runLockedFetchDownload({
                button: dlVideoBtn,
                statusEl: resultDlStatus,
                errorElId: 'error',
                url: targetHref,
                fallbackFilename: `${stem}.mp4`,
                loadingKey: 'dlVideoWorking',
                busyNoticeKey: 'dlBusyNotice',
                doneNoticeKey: 'dlReadyNotice',
                defaultLabelKey: 'previewDownloadBtn',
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
            runLockedFetchDownload({
                button: dlAudioBtn,
                statusEl: resultDlStatus,
                errorElId: 'error',
                url: targetHref,
                fallbackFilename: `${stem}.mp3`,
                loadingKey: 'dlAudioWorking',
                busyNoticeKey: 'dlBusyNotice',
                doneNoticeKey: 'dlReadyNotice',
                defaultLabelKey: 'dlAudioBtn',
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

    if (mp3UrlExtractBtn && mp3UrlInput) {
        mp3UrlExtractBtn.addEventListener('click', () => {
            const targetUrl = mp3UrlInput.value.trim();
            if (!targetUrl) {
                if (mp3StatusMsg) mp3StatusMsg.classList.add('hidden');
                showError(window.t('mp3UrlEmptyErr'), 'mp3Error');
                return;
            }
            runLockedFetchDownload({
                button: mp3UrlExtractBtn,
                statusEl: mp3StatusMsg,
                errorElId: 'mp3Error',
                url: `/api/download-audio?url=${encodeURIComponent(targetUrl)}`,
                fallbackFilename: 'audio.mp3',
                loadingKey: 'mp3UrlWorking',
                busyNoticeKey: 'dlBusyNotice',
                doneNoticeKey: 'mp3ConvertDone',
                defaultLabelKey: 'mp3UrlExtractBtn',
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
                if (action === 'video-mp3') {
                    setMp3Expanded(true);
                    if (mp3Card) mp3Card.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    if (mp3UrlInput) mp3UrlInput.focus();
                    return;
                }

                const existingUrl = urlInput ? urlInput.value.trim() : '';
                if (action === 'video-subtitles') {
                    if (existingUrl) {
                        if (currentExtractedUrl === existingUrl && !resultDiv.classList.contains('hidden')) {
                            fetchAndRenderSubtitles();
                        } else {
                            pendingToolAction = 'subtitles';
                            if (extractBtn) extractBtn.click();
                        }
                    } else if (urlInput) {
                        pendingToolAction = 'subtitles';
                        urlInput.placeholder = window.t('urlPlaceholderSubtitles');
                        urlInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
                        urlInput.focus();
                    }
                }
            });
        });
    }
});