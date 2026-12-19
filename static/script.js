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
                
                dlVideoBtn.href = `/api/download?url=${encodeURIComponent(data.original_url)}`;
                resultDiv.classList.remove('hidden');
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
});