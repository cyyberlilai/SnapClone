(function () {
    if (!document.documentElement.classList.contains('macos-native-titlebar')) return;
    var topLeft = document.querySelector('.global-topbar-left');
    var topRight = document.querySelector('.global-topbar-right');
    var toggleBtn = document.getElementById('sidebarToggleBtn');
    var updateBtn = document.getElementById('updateActionBtn');
    if (topLeft && toggleBtn) topLeft.insertBefore(toggleBtn, topLeft.firstChild);
    if (topRight && updateBtn) topRight.appendChild(updateBtn);
})();
