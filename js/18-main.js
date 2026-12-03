"use strict";

// -----------------------------------------------------------------
// 16. SCROLL REVEAL & APPLICATION BOOTSTRAP
// -----------------------------------------------------------------
const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
        if (entry.isIntersecting) entry.target.classList.add('active');
    });
}, { threshold: 0.1 });
document.querySelectorAll('.reveal').forEach(el => observer.observe(el));

// Boot Application
window.addEventListener('DOMContentLoaded', () => {
    loadLocalCache();
    applyCompanyLogoToDOM();
    initReportForm();
    initFirebase();
    checkInitialRoute();
});
