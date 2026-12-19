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
    const cookiesErrorEl = document.getElementById('cookiesError');
    let selectedCookiesFile = null;
    let cookiesHelpOpen = false;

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
    let selectedMp3File = null;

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
        const mp3NameEl = document.getElementById('mp3FileName');
        if (mp3NameEl && typeof selectedMp3File !== 'undefined' && !selectedMp3File) {
            mp3NameEl.textContent = window.t('noFileChosen');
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
                if (subHintBanner) {
                    subHintBanner.classList.add('hidden');
                    subHintBanner.textContent = '';
                }
                resultDiv.classList.remove('hidden');

                const actionToRun = pendingToolAction;
                pendingToolAction = '';
                if (actionToRun === 'subtitles' && typeof fetchAndRenderSubtitles === 'function') {
                    await fetchAndRenderSubtitles();
                } else if (actionToRun === 'youtube-mp3' && dlAudioBtn) {
                    window.location.href = dlAudioBtn.href;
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

    // --- 4. BATCH THUMBNAILS WITH SSE PROGRESS ---
    const batchFileInput = document.getElementById('batchFileInput');
    const fileNameThumb = document.getElementById('fileNameThumb');
    const batchDownloadBtn = document.getElementById('batchDownloadBtn');

    batchFileInput.addEventListener('change', () => {
        fileNameThumb.textContent = batchFileInput.files[0] ? batchFileInput.files[0].name : window.t('noFileChosen');
    });

    const thumbProgressPanel = document.getElementById('batchThumbProgressPanel');
    const thumbProgressFill = document.getElementById('thumbProgressFill');
    const thumbProgressPercentText = document.getElementById('thumbProgressPercentText');
    const thumbProgressStatusText = document.getElementById('thumbProgressStatusText');
    const thumbProgressDetailMsg = document.getElementById('thumbProgressDetailMsg');

    batchDownloadBtn.addEventListener('click', async () => {
        const file = batchFileInput.files[0];
        if (!file) return showError(window.t('errSelectTxt'), 'batchError');
        
        document.getElementById('batchError').classList.add('hidden');
        batchDownloadBtn.disabled = true;
        thumbProgressPanel.classList.remove('hidden');
        const thumbContainer = thumbProgressPanel.querySelector('.progress-container');
        if (thumbContainer) thumbContainer.classList.remove('is-completed');

        const fd = new FormData();
        fd.append('file', file);

        try {
            const resp = await fetch('/api/batch-thumbnails', { method: 'POST', body: fd });
            const data = await resp.json();

            if (data.success) {
                const batchId = data.batch_id;
                const eventSource = new EventSource(`/api/progress/${batchId}`);

                eventSource.onmessage = (event) => {
                    const progress = JSON.parse(event.data);
                    
                    if (progress.status === 'downloading' || progress.status === 'completed') {
                        const percent = progress.percent || 0;
                        thumbProgressFill.style.width = `${percent}%`;
                        thumbProgressPercentText.textContent = `${Math.round(percent)}%`;
                        
                        // Dynamic Translation for Status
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
                    }

                    if (progress.status === 'completed') {
                        eventSource.close();
                        batchDownloadBtn.disabled = false;
                        const thumbContainer = thumbProgressPanel.querySelector('.progress-container');
                        if (thumbContainer) thumbContainer.classList.add('is-completed');
                        thumbProgressDetailMsg.textContent = window.t('msgAllThumbsFinished');
                        if (progress.zip_url) {
                            triggerDownload(progress.zip_url, 'thumbnails_batch.zip');
                        }
                    }

                    if (progress.status === 'error') {
                        eventSource.close();
                        showError(progress.msg, 'batchError');
                        batchDownloadBtn.disabled = false;
                    }
                };

                eventSource.onerror = () => {
                    eventSource.close();
                    batchDownloadBtn.disabled = false;
                };
            } else {
                showError(data.error, 'batchError');
                batchDownloadBtn.disabled = false;
            }
        } catch (e) {
            showError(e.message, 'batchError');
            batchDownloadBtn.disabled = false;
        }
    });

    // --- 5. BATCH VIDEOS WITH SSE PROGRESS ---
    const batchVideoFileInput = document.getElementById('batchVideoFileInput');
    const fileNameVideo = document.getElementById('fileNameVideo');
    const batchVideoDownloadBtn = document.getElementById('batchVideoDownloadBtn');

    batchVideoFileInput.addEventListener('change', () => {
        fileNameVideo.textContent = batchVideoFileInput.files[0] ? batchVideoFileInput.files[0].name : window.t('noFileChosen');
    });

    const progressPanel = document.getElementById('batchVideoProgressPanel');
    const progressFill = document.getElementById('progressFill');
    const progressPercentText = document.getElementById('progressPercentText');
    const progressStatusText = document.getElementById('progressStatusText');
    const progressSpeedText = document.getElementById('progressSpeedText');
    const progressETAText = document.getElementById('progressETAText');
    const progressDetailMsg = document.getElementById('progressDetailMsg');

    batchVideoDownloadBtn.addEventListener('click', async () => {
        const file = batchVideoFileInput.files[0];
        if (!file) return showError(window.t('errSelectTxt'), 'batchVideoError');

        document.getElementById('batchVideoError').classList.add('hidden');
        batchVideoDownloadBtn.disabled = true;
        progressPanel.classList.remove('hidden');
        const videoContainer = progressPanel.querySelector('.progress-container');
        if (videoContainer) videoContainer.classList.remove('is-completed');

        const fd = new FormData();
        fd.append('file', file);

        try {
            const resp = await fetch('/api/batch-videos', { method: 'POST', body: fd });
            const data = await resp.json();

            if (data.success) {
                const batchId = data.batch_id;
                // Start listening to SSE
                const eventSource = new EventSource(`/api/progress/${batchId}`);

                eventSource.onmessage = (event) => {
                    const progress = JSON.parse(event.data);
                    
                    if (progress.status === 'preparing' || progress.status === 'downloading' || progress.status === 'zipping' || progress.status === 'completed') {
                        const percent = progress.percent || 0;
                        progressFill.style.width = `${percent}%`;
                        progressPercentText.textContent = `${Math.round(percent)}%`;
                        
                        // Dynamic Translation for Status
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
                    }

                    if (progress.status === 'completed') {
                        eventSource.close();
                        batchVideoDownloadBtn.disabled = false;
                        const videoContainer = progressPanel.querySelector('.progress-container');
                        if (videoContainer) videoContainer.classList.add('is-completed');
                        progressDetailMsg.textContent = window.t('msgAllVideosFinished');
                        if (progress.zip_url) {
                            triggerDownload(progress.zip_url, 'videos_batch.zip');
                        }
                    }

                    if (progress.status === 'error') {
                        eventSource.close();
                        showError(progress.msg, 'batchVideoError');
                        batchVideoDownloadBtn.disabled = false;
                    }
                };

                eventSource.onerror = () => {
                    eventSource.close();
                    batchVideoDownloadBtn.disabled = false;
                };
            } else {
                showError(data.error, 'batchVideoError');
                batchVideoDownloadBtn.disabled = false;
            }
        } catch (e) {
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

    function renderCookiesStatus(status, noticeKey = cookiesNoticeKey) {
        const isConfigured = Boolean(status && status.configured);
        const rawList = (status && Array.isArray(status.domains)) ? status.domains : [];
        const domainList = Array.from(new Set(rawList.map(normalizeCookieDomain).filter(Boolean)));
        let summaryText;
        let detailLine;
        if (isConfigured) {
            const domains = domainList.length ? domainList.join(', ') : 'cookies.txt';
            summaryText = window.t('cookiesStatusActive').replace('{domains}', domains);
            detailLine = domainList.length
                ? (window.t('cookiesDomainsPrefix') + domains)
                : window.t('cookiesLocalNote');
        } else {
            summaryText = window.t('cookiesStatusNone');
            detailLine = window.t('cookiesLocalNote');
        }
        if (noticeKey) detailLine = window.t(noticeKey) + ' — ' + detailLine;

        if (cookiesStatusEl) cookiesStatusEl.textContent = detailLine;
        if (cookiesSummaryStatus) cookiesSummaryStatus.textContent = summaryText;
        if (cookiesStateBadge) cookiesStateBadge.classList.toggle('is-active', isConfigured);
        if (cookiesStateBadgeText) {
            if (!isConfigured) {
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

    async function fetchAndRenderSubtitles() {
        const targetUrl = currentExtractedUrl || (urlInput ? urlInput.value.trim() : '');
        if (!targetUrl) return showError(window.t('errInvalidUrl'));
        if (!extractSubBtn || !subtitlePanel) return;

        const prevText = extractSubBtn.textContent;
        extractSubBtn.disabled = true;
        extractSubBtn.textContent = window.t('extractSubLoading');
        if (subHintBanner) {
            subHintBanner.classList.add('hidden');
            subHintBanner.textContent = '';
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
            subtitleTracks = Array.isArray(data.tracks) ? data.tracks : [];
            subtitleContent = data.content || { cues: [], plain_text: '', srt_text: '', vtt_text: '' };

            if (subTrackSelect) {
                subTrackSelect.innerHTML = '';
                subtitleTracks.forEach((tr) => {
                    const opt = document.createElement('option');
                    opt.value = tr.url;
                    opt.dataset.ext = tr.ext || 'vtt';
                    opt.dataset.id = tr.id;
                    const kindTag = tr.kind === 'auto' ? window.t('subAutoTag') : window.t('subManualTag');
                    opt.textContent = `${tr.label} (${kindTag})`;
                    if (tr.id === data.default_track_id) opt.selected = true;
                    subTrackSelect.appendChild(opt);
                });
                subTrackSelect.classList.toggle('hidden', subtitleTracks.length === 0);
            }
            if (subPanelTitleFallback) {
                subPanelTitleFallback.classList.toggle('hidden', subtitleTracks.length > 0);
            }

            if (subtitleTracks.length === 0 && subHintBanner) {
                subHintBanner.textContent = (data.login_required || (data.is_bilibili && !data.has_cookies))
                    ? window.t('subBilibiliCookiesHint')
                    : window.t('subEmpty');
                subHintBanner.classList.remove('hidden');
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

    if (mp3FileInput) {
        mp3FileInput.addEventListener('change', () => {
            setSelectedMp3File(mp3FileInput.files[0]);
        });
    }

    if (mp3Dropzone) {
        ['dragenter', 'dragover'].forEach((evt) => {
            mp3Dropzone.addEventListener(evt, (e) => {
                e.preventDefault();
                mp3Dropzone.classList.add('is-dragover');
            });
        });
        ['dragleave', 'drop'].forEach((evt) => {
            mp3Dropzone.addEventListener(evt, (e) => {
                e.preventDefault();
                mp3Dropzone.classList.remove('is-dragover');
            });
        });
        mp3Dropzone.addEventListener('drop', (e) => {
            const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
            if (file) setSelectedMp3File(file);
        });
    }

    if (mp3ConvertBtn) {
        mp3ConvertBtn.addEventListener('click', async () => {
            const file = selectedMp3File || (mp3FileInput && mp3FileInput.files[0]);
            if (mp3ErrorEl) mp3ErrorEl.classList.add('hidden');
            if (mp3StatusMsg) mp3StatusMsg.classList.add('hidden');
            if (!file) {
                showError(window.t('mp3SelectFileErr'), 'mp3Error');
                return;
            }
            const fd = new FormData();
            fd.append('file', file);
            mp3ConvertBtn.disabled = true;
            mp3ConvertBtn.textContent = window.t('mp3Converting');
            try {
                const resp = await fetch('/api/convert-mp3', { method: 'POST', body: fd });
                if (!resp.ok) {
                    const errJson = await resp.json().catch(() => ({}));
                    throw new Error(errJson.detail || window.t('errUnknown'));
                }
                const blob = await resp.blob();
                const objUrl = URL.createObjectURL(blob);
                const stem = (file.name || 'audio').replace(/\.[^/.]+$/, '') || 'audio';
                const a = document.createElement('a');
                a.href = objUrl;
                a.download = `${stem}.mp3`;
                document.body.appendChild(a);
                a.click();
                a.remove();
                setTimeout(() => URL.revokeObjectURL(objUrl), 5000);
                if (mp3StatusMsg) {
                    mp3StatusMsg.textContent = window.t('mp3ConvertDone');
                    mp3StatusMsg.classList.remove('hidden');
                }
            } catch (e) {
                showError(e.message, 'mp3Error');
            } finally {
                mp3ConvertBtn.disabled = false;
                mp3ConvertBtn.textContent = window.t('mp3ConvertBtn');
            }
        });
    }

    if (mp3UrlExtractBtn && mp3UrlInput) {
        mp3UrlExtractBtn.addEventListener('click', () => {
            const targetUrl = mp3UrlInput.value.trim();
            if (mp3ErrorEl) mp3ErrorEl.classList.add('hidden');
            if (!targetUrl) {
                showError(window.t('mp3UrlEmptyErr'), 'mp3Error');
                return;
            }
            window.location.href = `/api/download-audio?url=${encodeURIComponent(targetUrl)}`;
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
                if (action === 'youtube-mp3') {
                    if (existingUrl) {
                        window.location.href = `/api/download-audio?url=${encodeURIComponent(existingUrl)}`;
                    } else if (urlInput) {
                        pendingToolAction = 'youtube-mp3';
                        urlInput.placeholder = window.t('urlPlaceholderYtMp3');
                        urlInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
                        urlInput.focus();
                    }
                } else if (action === 'youtube-transcript' || action === 'bilibili-subtitles') {
                    const phKey = action === 'bilibili-subtitles' ? 'urlPlaceholderBiliSub' : 'urlPlaceholderYtSub';
                    if (existingUrl) {
                        if (currentExtractedUrl === existingUrl && !resultDiv.classList.contains('hidden')) {
                            fetchAndRenderSubtitles();
                        } else {
                            pendingToolAction = 'subtitles';
                            if (extractBtn) extractBtn.click();
                        }
                    } else if (urlInput) {
                        pendingToolAction = 'subtitles';
                        urlInput.placeholder = window.t(phKey);
                        urlInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
                        urlInput.focus();
                    }
                }
            });
        });
    }
});