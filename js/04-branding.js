"use strict";

// -----------------------------------------------------------------
// 4. COMPANY LOGO & BRANDING MANAGEMENT (ADMIN)
// -----------------------------------------------------------------
function applyCompanyLogoToDOM() {
    document.querySelectorAll('[data-company-logo]').forEach(img => {
        img.src = state.companyLogo;
    });
    if (typeof refreshSharedReport === 'function') refreshSharedReport();
}

window.handleLogoFileUpload = function(event) {
    if (!state.isAdmin) return;
    const file = event.target.files?.[0];
    if (!file) return;
    compressImageFile(file, 512, 0.85, true).then(dataUrl => {
        state.companyLogo = dataUrl;
        try { localStorage.setItem('corc_company_logo', state.companyLogo); } catch (_) {}
        applyCompanyLogoToDOM();
        syncBrandingToCloud();
        showToast(state.lang === 'ar' ? 'تم تحديث شعار الشركة بنجاح!' : 'Company logo updated successfully!');
    }).catch(() => showToast('تعذر قراءة صورة الشعار', 'error'));
};

window.applyLogoFromUrl = function() {
    if (!state.isAdmin) return;
    const url = document.getElementById('logo-url-input').value.trim();
    if (!url) return;
    state.companyLogo = url;
    try { localStorage.setItem('corc_company_logo', url); } catch (_) {}
    applyCompanyLogoToDOM();
    syncBrandingToCloud();
    showToast(state.lang === 'ar' ? 'تم تطبيق رابط الشعار الجديد' : 'New logo URL applied');
};

window.resetCompanyLogo = function() {
    if (!state.isAdmin) return;
    state.companyLogo = 'logo.jpeg';
    localStorage.removeItem('corc_company_logo');
    applyCompanyLogoToDOM();
    syncBrandingToCloud();
    showToast(state.lang === 'ar' ? 'تمت استعادة الشعار الافتراضي' : 'Default logo restored', 'info');
};
