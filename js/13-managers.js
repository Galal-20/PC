"use strict";

// -----------------------------------------------------------------
// 13. MANAGERS REGISTRY (ADMIN ONLY) & EMAIL (EmailJS) SETTINGS
// -----------------------------------------------------------------
function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function normLoc(s) { return String(s || '').trim().replace(/\s+/g, ' ').toLowerCase(); }

function getManagerLocations() {
    const seen = new Map();
    state.managers.forEach(m => {
        const k = normLoc(m.location);
        if (k && !seen.has(k)) seen.set(k, String(m.location).trim());
    });
    return [...seen.values()].sort((a, b) => a.localeCompare(b, 'ar'));
}

// كل المديرين المسجلين لموقع معيّن (بدون تكرار الإيميل)
function managersForLocation(loc) {
    const k = normLoc(loc);
    if (!k) return [];
    const out = [], emails = new Set();
    state.managers.forEach(m => {
        const em = String(m.email || '').trim().toLowerCase();
        if (normLoc(m.location) === k && em && !emails.has(em)) { emails.add(em); out.push(m); }
    });
    return out;
}

function isEmailConfigured(cfg = state.emailCfg) {
    return !!(cfg && cfg.serviceId && cfg.templateId && cfg.publicKey);
}

async function emailJsSend(cfg, params) {
    try {
        const res = await fetch('https://api.emailjs.com/api/v1.0/email/send', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ service_id: cfg.serviceId, template_id: cfg.templateId, user_id: cfg.publicKey, template_params: params })
        });
        const text = await res.text();
        return { ok: res.ok, error: res.ok ? '' : text };
    } catch (err) {
        return { ok: false, error: String((err && err.message) || err) };
    }
}

// ---------- إضافة / تعديل مدير ----------
window.submitManager = function(e) {
    e.preventDefault();
    if (!state.isAdmin) return;
    const val = id => document.getElementById(id).value.trim();
    const id = val('mgr-id');
    const data = { name: val('mgr-name'), phone: val('mgr-phone'), email: val('mgr-email').toLowerCase(), location: val('mgr-location') };

    if (!data.name || !data.location) { showToast('الاسم والموقع مطلوبان', 'error'); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) { showToast('اكتب إيميل صحيح للمدير', 'error'); return; }

    let mgr;
    if (id) {
        mgr = state.managers.find(m => m.id === id);
        if (!mgr) return;
        Object.assign(mgr, data, { updatedAt: new Date().toISOString() });
    } else {
        mgr = { id: 'mgr-' + Date.now(), ...data, createdAt: new Date().toISOString() };
        state.managers.push(mgr);
    }
    syncManagerToCloud(mgr);
    resetManagerForm();
    renderAdminManagers();
    showToast(id ? 'تم تعديل بيانات المدير' : 'تمت إضافة المدير بنجاح', 'success');
};

window.resetManagerForm = function() {
    document.getElementById('manager-form').reset();
    document.getElementById('mgr-id').value = '';
    document.getElementById('mgr-form-title').textContent = 'إضافة مدير عام موقع';
    document.getElementById('mgr-submit-label').textContent = 'إضافة المدير';
    document.getElementById('mgr-cancel-btn').classList.add('hidden');
};

window.editManager = function(id) {
    const m = state.managers.find(x => x.id === id);
    if (!m) return;
    document.getElementById('mgr-id').value = m.id;
    document.getElementById('mgr-name').value = m.name || '';
    document.getElementById('mgr-phone').value = m.phone || '';
    document.getElementById('mgr-email').value = m.email || '';
    document.getElementById('mgr-location').value = m.location || '';
    document.getElementById('mgr-form-title').textContent = 'تعديل بيانات المدير';
    document.getElementById('mgr-submit-label').textContent = 'حفظ التعديل';
    document.getElementById('mgr-cancel-btn').classList.remove('hidden');
    document.getElementById('manager-form').scrollIntoView({ behavior: 'smooth', block: 'center' });
};

window.deleteManager = function(id) {
    if (!state.isAdmin) return;
    const m = state.managers.find(x => x.id === id);
    if (!m) return;
    if (!confirm(`حذف المدير "${m.name}"؟`)) return;
    state.managers = state.managers.filter(x => x.id !== id);
    deleteManagerFromCloud(id);
    renderAdminManagers();
    showToast('تم حذف المدير', 'info');
};

window.renderAdminManagers = function() {
    const list = document.getElementById('managers-list');
    if (!list) return;
    const count = document.getElementById('managers-count');
    if (count) count.textContent = state.managers.length;

    if (!state.managers.length) {
        list.innerHTML = `<div class="text-center py-12 text-slate-400">
            <i class="fa-solid fa-user-tie text-4xl mb-3 opacity-40"></i>
            <p class="font-bold text-sm">لا يوجد مديرون مسجلون بعد</p></div>`;
        return;
    }
    list.innerHTML = state.managers.map(m => `
        <div class="flex flex-wrap items-center gap-x-4 gap-y-2 p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
            <div class="w-11 h-11 rounded-xl bg-corc-blue/10 text-corc-blue dark:text-sky-400 flex items-center justify-center shrink-0"><i class="fa-solid fa-user-tie"></i></div>
            <div class="flex-1 min-w-[11rem]">
                <div class="font-extrabold text-sm text-slate-900 dark:text-white">${esc(m.name)}</div>
                <div class="text-xs text-slate-500 mt-0.5"><i class="fa-solid fa-location-dot text-corc-red mx-1"></i>${esc(m.location)}</div>
            </div>
            <div class="flex flex-col gap-0.5 text-xs font-bold text-slate-600 dark:text-slate-300" dir="ltr">
                <span><i class="fa-solid fa-phone mr-1.5 text-emerald-500"></i>${esc(m.phone || '—')}</span>
                <span><i class="fa-solid fa-envelope mr-1.5 text-corc-blue"></i>${esc(m.email)}</span>
            </div>
            <div class="flex items-center gap-1.5">
                <button data-id="${esc(m.id)}" onclick="editManager(this.dataset.id)" class="w-9 h-9 rounded-xl bg-blue-500/10 text-blue-600 hover:bg-blue-600 hover:text-white transition" title="تعديل"><i class="fa-solid fa-pen"></i></button>
                <button data-id="${esc(m.id)}" onclick="deleteManager(this.dataset.id)" class="w-9 h-9 rounded-xl bg-red-500/10 text-red-600 hover:bg-red-600 hover:text-white transition" title="حذف"><i class="fa-solid fa-trash"></i></button>
            </div>
        </div>`).join('');
};

// ---------- إعدادات الإيميل (EmailJS) ----------
window.renderEmailSettingsForm = function() {
    const form = document.getElementById('email-settings-form');
    if (!form || form.contains(document.activeElement)) return;   // لا نمسح ما يكتبه الأدمن
    const c = state.emailCfg || {};
    document.getElementById('ejs-service').value = c.serviceId || '';
    document.getElementById('ejs-template').value = c.templateId || '';
    document.getElementById('ejs-key').value = c.publicKey || '';
    document.getElementById('ejs-sender').value = c.senderName || '';
    const badge = document.getElementById('email-config-badge');
    if (badge) {
        const ok = isEmailConfigured(c);
        badge.textContent = ok ? '● الإرسال التلقائي مفعّل' : '● غير مفعّل — سيُسجَّل البلاغ بدون إرسال إيميل';
        badge.className = 'text-xs font-bold ' + (ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400');
    }
};

function readEmailForm() {
    const v = id => document.getElementById(id).value.trim();
    return { serviceId: v('ejs-service'), templateId: v('ejs-template'), publicKey: v('ejs-key'), senderName: v('ejs-sender') };
}

window.saveEmailSettings = function(e) {
    e.preventDefault();
    if (!state.isAdmin) return;
    state.emailCfg = readEmailForm();
    try { localStorage.setItem('corc_emailjs_cfg', JSON.stringify(state.emailCfg)); } catch (_) {}
    syncEmailSettingsToCloud();
    document.activeElement && document.activeElement.blur();
    renderEmailSettingsForm();
    showToast('تم حفظ إعدادات الإيميل', 'success');
};

window.testEmailSettings = async function() {
    const cfg = readEmailForm();
    const to = document.getElementById('ejs-test-to').value.trim();
    if (!isEmailConfigured(cfg)) { showToast('املأ Service ID و Template ID و Public Key أولاً', 'error'); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) { showToast('اكتب إيميل صحيح لاستلام الرسالة التجريبية', 'error'); return; }
    const btn = document.getElementById('ejs-test-btn');
    btn.disabled = true;
    const r = await emailJsSend(cfg, {
        to_email: to, to_name: 'اختبار', from_name: cfg.senderName || 'CORC HSE',
        subject: 'رسالة تجريبية — بوابة السلامة CORC',
        message: 'هذه رسالة تجريبية للتأكد من إعدادات الإرسال التلقائي لبلاغات السلامة.',
        message_html: '<div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;text-align:right;padding:12px"><b>رسالة تجريبية ✔</b><br>هذه رسالة تجريبية للتأكد من إعدادات الإرسال التلقائي لبلاغات السلامة.</div>'
    });
    btn.disabled = false;
    showToast(r.ok ? 'تم إرسال الرسالة التجريبية بنجاح ✔' : '❌ فشل الإرسال: ' + (r.error || 'تحقق من البيانات'), r.ok ? 'success' : 'error');
};
