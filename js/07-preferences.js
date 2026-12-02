"use strict";

// -----------------------------------------------------------------
// 7. LANGUAGE & THEME SWITCHERS
// -----------------------------------------------------------------
window.toggleLanguage = function() {
    state.lang = state.lang === 'ar' ? 'en' : 'ar';
    const html = document.documentElement;
    html.lang = state.lang;
    html.dir = state.lang === 'ar' ? 'rtl' : 'ltr';
    document.querySelectorAll('.lang-toggle-label').forEach(el => {
        el.textContent = state.lang === 'ar' ? 'English' : 'عربي';
    });

    // Update all data-i18n elements
    document.querySelectorAll('[data-i18n]').forEach(el => {
        const key = el.getAttribute('data-i18n');
        if (i18n[state.lang][key]) el.textContent = i18n[state.lang][key];
    });
    document.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
        const key = el.getAttribute('data-i18n-placeholder');
        if (i18n[state.lang][key]) el.placeholder = i18n[state.lang][key];
    });

    updateRouteViews();
};

window.toggleTheme = function() {
    const html = document.documentElement;
    const icons = document.querySelectorAll('.theme-toggle-icon');
    if (html.classList.contains('dark')) {
        html.classList.remove('dark');
        state.theme = 'light';
        icons.forEach(ic => ic.className = 'theme-toggle-icon fa-solid fa-moon text-base');
    } else {
        html.classList.add('dark');
        state.theme = 'dark';
        icons.forEach(ic => ic.className = 'theme-toggle-icon fa-solid fa-sun text-base');
    }
};
