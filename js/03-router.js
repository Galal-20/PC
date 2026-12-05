"use strict";

// -----------------------------------------------------------------
// 3. SECRET ROUTING ENGINE (SEPARATE ADMIN PORTAL vs PUBLIC SITE)
// -----------------------------------------------------------------
let logoTapCount = 0;
let logoTapTimer = null;

window.handleLogoSecretTap = function() {
    logoTapCount++;
    clearTimeout(logoTapTimer);
    if (logoTapCount >= 5) {
        logoTapCount = 0;
        navigateToAdmin();
    } else {
        logoTapTimer = setTimeout(() => { logoTapCount = 0; }, 1600);
    }
};

// Keyboard Shortcut: Ctrl + Shift + A opens Admin Portal
window.addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.shiftKey && (e.key === 'A' || e.key === 'a')) {
        e.preventDefault();
        if (state.currentRoute === 'admin') navigateToPublic();
        else navigateToAdmin();
    }
});

window.navigateToAdmin = function() {
    state.currentRoute = 'admin';
    try {
        if (window.location.hash !== '#admin') {
            window.location.hash = 'admin';
        }
    } catch (_) {}
    updateRouteViews();
};

window.navigateToPublic = function() {
    state.currentRoute = 'public';
    try {
        if (window.location.hash === '#admin' || window.location.hash === '#/admin') {
            window.location.hash = '';
        }
    } catch (_) {}
    updateRouteViews();
};

function checkInitialRoute() {
    const hash = window.location.hash.toLowerCase();
    const params = new URLSearchParams(window.location.search);
    if (hash === '#admin' || hash === '#/admin' || params.get('admin') === 'true') {
        state.currentRoute = 'admin';
    } else if (params.get('report')) {
        state.currentRoute = 'report';     // رابط البلاغ القادم من الإيميل (صفحة عرض عامة)
    } else {
        state.currentRoute = 'public';
    }
    updateRouteViews();
}

window.addEventListener('hashchange', checkInitialRoute);

function updateRouteViews() {
    if (window.refreshChatFab) refreshChatFab();
    const publicView = document.getElementById('public-portal-view');
    const adminView = document.getElementById('admin-portal-view');
    const loginScreen = document.getElementById('admin-login-screen');
    const dashboardScreen = document.getElementById('admin-dashboard-screen');
    const reportView = document.getElementById('public-report-view');

    if (state.currentRoute === 'report') {
        publicView.classList.add('hidden');
        adminView.classList.add('hidden');
        reportView.classList.remove('hidden');
        startPublicReportLoad();
        renderPublicReportView();
        applyCompanyLogoToDOM();
        return;
    }
    reportView.classList.add('hidden');

    if (state.currentRoute === 'admin') {
        publicView.classList.add('hidden');
        adminView.classList.remove('hidden');
        if (state.isAdmin) {
            loginScreen.classList.add('hidden');
            dashboardScreen.classList.remove('hidden');
            renderAdminWorkspace();
        } else {
            loginScreen.classList.remove('hidden');
            dashboardScreen.classList.add('hidden');
        }
    } else {
        adminView.classList.add('hidden');
        publicView.classList.remove('hidden');
        renderPublicArchiveTree();
        renderPublicFolderContents();
        renderPublicNews();
        renderReportLocations();
    }
    applyCompanyLogoToDOM();
}

window.switchAdminTab = function(tabName) {
    state.activeAdminTab = tabName;
    document.querySelectorAll('.admin-panel').forEach(p => p.classList.add('hidden'));
    document.getElementById(`admin-panel-${tabName}`).classList.remove('hidden');

    document.querySelectorAll('.admin-tab-btn').forEach(btn => {
        btn.classList.remove('bg-corc-blue', 'text-white', 'shadow');
        btn.classList.add('text-blue-100', 'hover:bg-white/10');
    });
    const activeBtn = document.getElementById(`tab-btn-${tabName}`);
    activeBtn.classList.remove('text-blue-100', 'hover:bg-white/10');
    activeBtn.classList.add('bg-corc-blue', 'text-white', 'shadow');

    if (tabName === 'managers') renderEmailSettingsForm();
    renderAdminWorkspace();
};

function renderAdminWorkspace() {
    if (!state.isAdmin) return;
    renderAdminArchiveTree();
    renderAdminFolderContents();
    renderAdminNewsList();
    ensureReportsListener();
    renderAdminManagers();
    renderAdminReports();
    renderAdminStats();
    if (window.renderChatbotSettingsForm) renderChatbotSettingsForm();
}
