"use strict";

// -----------------------------------------------------------------
// 8. ADMIN AUTHENTICATION (admin@corc.com.eg / CORC@corc1890)
// -----------------------------------------------------------------
window.submitAdminLogin = function(e) {
    e.preventDefault();
    const email = document.getElementById('admin-email-input').value.trim().toLowerCase();
    const pass = document.getElementById('admin-pass-input').value;
    const errEl = document.getElementById('login-error-msg');

    if (email === 'admin@corc.com.eg' && pass === 'CORC@corc1890') {
        state.isAdmin = true;
        errEl.classList.add('hidden');
        updateRouteViews();
        showToast(state.lang === 'ar' ? 'مرحباً بك في لوحة تحكم المشرف' : 'Welcome to Admin Dashboard', 'success');
    } else {
        errEl.textContent = state.lang === 'ar' ? 'البريد الإلكتروني أو كلمة المرور غير صحيحة!' : 'Invalid admin email or password!';
        errEl.classList.remove('hidden');
    }
};

window.logoutAdmin = function() {
    state.isAdmin = false;
    stopReportsListener();
    navigateToPublic();
    showToast(state.lang === 'ar' ? 'تم تسجيل الخروج بنجاح' : 'Logged out successfully', 'info');
};
