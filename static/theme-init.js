(function () {
    try {
        var cur = document.currentScript;
        var path = window.location.pathname || '';
        var isDesktop = (cur && cur.getAttribute('data-surface') === 'desktop')
            || path === '/desktop'
            || path.indexOf('/desktop/') === 0;
        var storageKey = isDesktop ? 'snapclone_desktop_theme' : 'snapclone_theme';
        var saved = localStorage.getItem(storageKey);
        var prefersDark = Boolean(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
        var resolved = (saved === 'dark' || saved === 'light')
            ? saved
            : (prefersDark ? 'dark' : 'light');
        if (resolved === 'dark') {
            document.documentElement.classList.add('dark-mode');
        }
        var meta = document.querySelector('meta[name="theme-color"]');
        if (meta) {
            meta.setAttribute('content', resolved === 'dark' ? '#09090b' : '#fcfcfb');
        }
        if (isDesktop && new URLSearchParams(window.location.search).get('native_titlebar') === 'macos') {
            document.documentElement.classList.add('macos-native-titlebar');
        }
    } catch (_) {}
})();
