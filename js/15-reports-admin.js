"use strict";

// -----------------------------------------------------------------
// 15. ADMIN: REPORTS LIST, FULL DETAILS & PRINT-READY VIEW
// -----------------------------------------------------------------
let reportsListenDb = null;
let reportsUnsub = null;
state.openReportId = null;
const _qp = new URLSearchParams(window.location.search);
let pendingDeepLinkReport = _qp.get('admin') === 'true' ? _qp.get('report') : null;   // فتح بلاغ مباشرة من لوحة الأدمن

// البلاغات تُقرأ من السحابة فقط عند دخول الأدمن (الزائر العادي لا يحمّلها)
function ensureReportsListener() {
    if (!state.isAdmin || !db || !currentUser) return;
    if (reportsUnsub && reportsListenDb === db) return;
    stopReportsListener();
    reportsListenDb = db;
    reportsUnsub = onSnapshot(collection(db, ...CLOUD_BASE(), 'hse_reports'), (snap) => {
        state.reports = snap.docs.map(d => d.data())
            .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
        state.reports.forEach(r => { if (!r.accessKey && generatedReportKeys[r.id]) r.accessKey = generatedReportKeys[r.id]; });
        if (!state.isAdmin) return;
        renderAdminReports();
        renderAdminStats();
        if (pendingDeepLinkReport && state.reports.some(r => r.id === pendingDeepLinkReport)) {
            const id = pendingDeepLinkReport;
            pendingDeepLinkReport = null;
            switchAdminTab('reports');
            openReportDetail(id);
        }
        if (state.openReportId) {
            if (state.reports.some(r => r.id === state.openReportId)) renderReportDetail();
            else closeModal('report-detail-modal');
        }
    }, (err) => {
        console.error('Reports listener error:', err);
        showToast('❌ تعذر قراءة البلاغات: ' + explainFirebaseError(err), 'error');
    });
}

function stopReportsListener() {
    if (reportsUnsub) { try { reportsUnsub(); } catch (_) {} }
    reportsUnsub = null;
    reportsListenDb = null;
    state.reports = [];
    state.openReportId = null;
}

const EMAIL_STATUS = {
    sent:           { label: 'تم إرسال الإيميل',           cls: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400' },
    partial:        { label: 'إرسال جزئي',                 cls: 'bg-amber-500/15 text-amber-700 dark:text-amber-400' },
    failed:         { label: 'فشل إرسال الإيميل',          cls: 'bg-red-500/15 text-red-700 dark:text-red-400' },
    not_configured: { label: 'الإرسال التلقائي غير مفعّل', cls: 'bg-amber-500/15 text-amber-700 dark:text-amber-400' },
    no_manager:     { label: 'لا يوجد مدير للموقع',        cls: 'bg-slate-500/15 text-slate-600 dark:text-slate-300' },
    pending:        { label: 'قيد المعالجة',               cls: 'bg-slate-500/15 text-slate-600 dark:text-slate-300' }
};
function statusOf(r) { return EMAIL_STATUS[r.emailStatus] || EMAIL_STATUS.pending; }

function fmtDateTime(iso) {
    return iso ? String(iso).slice(0, 16).replace('T', ' ') : '—';
}

function safeImgSrc(src) {
    return /^data:image\/(png|jpe?g|webp|gif);base64,/i.test(src || '') ? src : '';
}

// ---------- القائمة ----------
window.renderAdminReports = function() {
    const list = document.getElementById('admin-reports-list');
    if (!list) return;

    const typeF = document.getElementById('rep-filter-type').value;
    const q = document.getElementById('rep-search').value.trim().toLowerCase();

    const total = state.reports.length;
    const obs = state.reports.filter(r => r.type === 'observation').length;
    document.getElementById('rep-stat-total').textContent = total;
    document.getElementById('rep-stat-obs').textContent = obs;
    document.getElementById('rep-stat-nm').textContent = total - obs;
    const badge = document.getElementById('reports-count-badge');
    if (badge) badge.textContent = total;

    const rows = state.reports.filter(r =>
        (typeF === 'all' || r.type === typeF) &&
        (!q || [r.refNo, r.name, r.location, r.job].some(x => String(x || '').toLowerCase().includes(q)))
    );

    if (!rows.length) {
        list.innerHTML = `<div class="text-center py-14 text-slate-400">
            <i class="fa-solid fa-inbox text-4xl mb-3 opacity-40"></i>
            <p class="font-bold text-sm">${total ? 'لا توجد نتائج مطابقة' : 'لم يصل أي بلاغ حتى الآن'}</p></div>`;
        return;
    }

    list.innerHTML = rows.map(r => {
        const isObs = r.type === 'observation';
        const st = statusOf(r);
        return `
        <button type="button" data-id="${esc(r.id)}" onclick="openReportDetail(this.dataset.id)"
            class="w-full text-start flex flex-wrap items-center gap-x-4 gap-y-2 p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-corc-blue hover:shadow-lg transition group">
            <div class="w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${isObs ? 'bg-sky-500/15 text-sky-600' : 'bg-rose-500/15 text-rose-600'}">
                <i class="fa-solid ${isObs ? 'fa-clipboard-check' : 'fa-triangle-exclamation'}"></i>
            </div>
            <div class="flex-1 min-w-[12rem]">
                <div class="flex flex-wrap items-center gap-2">
                    <span class="font-extrabold text-sm text-slate-900 dark:text-white" dir="ltr">${esc(r.refNo)}</span>
                    <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${isObs ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300' : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'}">${isObs ? 'بطاقة ملاحظة' : 'حادث وشيك'}</span>
                </div>
                <div class="text-xs text-slate-500 mt-1"><i class="fa-solid fa-location-dot text-corc-red mx-1"></i>${esc(r.location)}
                    <span class="mx-1.5">•</span><i class="fa-solid fa-user mx-1"></i>${esc(r.name)}</div>
            </div>
            <div class="text-xs text-slate-500 font-bold" dir="ltr">${esc(r.date)}</div>
            <span class="px-2.5 py-1 rounded-full text-[11px] font-bold ${st.cls}">${st.label}</span>
            <i class="fa-solid fa-chevron-left text-xs text-slate-300 group-hover:text-corc-blue"></i>
        </button>`;
    }).join('');
};

// ---------- التفاصيل (نفس المستند المعروض هو المستند المطبوع) ----------
function pdChecks(group, selected) {
    const sel = Array.isArray(selected) ? selected : [];
    return `<div class="pd-checks">` + REPORT_OPTIONS[group].map(([code, , ar]) => {
        const on = sel.includes(code);
        return `<span class="pd-check"><i class="pd-box ${on ? 'on' : ''}">${on ? '✓' : ''}</i>${ar}</span>`;
    }).join('') + `</div>`;
}

function buildReportDoc(r) {
    const isObs = r.type === 'observation';
    const t = REPORT_TYPES[r.type] || REPORT_TYPES.observation;
    const img = safeImgSrc(r.photo);
    const mgrs = managersForLocation(r.location);
    const mgrNames = mgrs.map(m => m.name).join('، ');
    const text = s => esc(s || '—');
    const logo = esc(state.companyLogo);

    return `
    <div class="pd-header">
        <img class="pd-logo" src="${logo}" alt="CORC" onerror="this.style.display='none'">
        <div class="pd-org"><b>شركة القاهرة لتكرير البترول (CORC)</b><span>الإدارة العامة للسلامة والصحة المهنية وحماية البيئة</span></div>
        <div class="pd-ref">رقم البلاغ<b dir="ltr">${esc(r.refNo)}</b></div>
    </div>
    <h1 class="pd-title">${t.ar}<small dir="ltr">${t.en}</small></h1>

    <table class="pd-table">
        <tr><th>الاسم</th><td>${text(r.name)}</td><th>الوظيفة</th><td>${text(r.job)}</td></tr>
        <tr><th>الرقم الوظيفي</th><td dir="ltr" style="text-align:right">${text(r.employeeId)}</td>
            ${isObs ? `<th>رقم الهاتف</th><td dir="ltr" style="text-align:right">${text(r.phone)}</td>`
                    : `<th>تاريخ الحدث</th><td>${text(r.date)}</td>`}</tr>
        <tr><th>الموقع</th><td>${text(r.location)}</td>
            ${isObs ? `<th>تاريخ الملاحظة</th><td>${text(r.date)}</td>` : `<th>مدير الموقع</th><td>${text(mgrNames)}</td>`}</tr>
        <tr><th>تاريخ التسجيل</th><td${isObs ? '' : ' colspan="3"'}>${esc(fmtDateTime(r.createdAt))}</td>
            ${isObs ? `<th>مدير الموقع</th><td>${text(mgrNames)}</td>` : ''}</tr>
        <tr><th>${isObs ? 'الملاحظة' : 'تصنيف الخطر'}</th><td colspan="3">${pdChecks('classification', r.classification)}</td></tr>
    </table>

    <div class="pd-sec">${isObs ? 'وصف الملاحظة' : 'الوصف'}</div>
    <div class="pd-box-text">${text(r.description)}</div>

    ${isObs ? `<div class="pd-sec">العواقب المتوقعة</div><div class="pd-box-text">${pdChecks('consequences', r.consequences)}</div>` : ''}

    <div class="pd-sec">الإجراء الفوري المتخذ</div>
    <div class="pd-box-text">${text(r.immediateAction)}</div>

    ${img ? `<div class="pd-sec">صورة توضيحية</div><div class="pd-photo"><img src="${img}" alt=""></div>` : ''}

    ${isObs ? `
    <div class="pd-sec">الإجراء المستقبلي الذي ينصح به</div>
    <div class="pd-box-text">${pdChecks('futureActions', r.futureActions)}</div>
    <div class="pd-sec">وصف الإجراء المستقبلي المقترح</div>
    <div class="pd-box-text">${text(r.futureDescription)}</div>` : ''}

    <div class="pd-sign"><div>توقيع المُبلِّغ</div><div>مدير عام الموقع</div><div>مدير السلامة والصحة المهنية</div></div>
    <div class="pd-foot">طُبع من بوابة السلامة والصحة المهنية — ${esc(fmtDateTime(new Date().toISOString()))}</div>`;
}

function getOpenReport() { return state.reports.find(r => r.id === state.openReportId); }

// البلاغات القديمة (قبل إضافة الرابط العام) ليس لها مفتاح: ننشئ واحداً ونحفظه عند أول استخدام للرابط
async function ensureReportKey(r) {
    if (r.accessKey) return;
    generatedReportKeys[r.id] = generatedReportKeys[r.id] || genAccessKey();
    r.accessKey = generatedReportKeys[r.id];
    if (cloudReady()) await cloudSet('hse_reports', r.id, { accessKey: r.accessKey }, { merge: true });
}

window.printReportDoc = function(docEl) {
    const root = document.getElementById('print-root');
    if (!docEl || !root) return;
    root.innerHTML = `<div class="print-doc" dir="rtl">${docEl.innerHTML}</div>`;
    window.print();
};

function renderReportDetail() {
    const r = getOpenReport();
    if (!r) return;
    ensureReportKey(r);
    document.getElementById('report-print-doc').innerHTML = buildReportDoc(r);

    const st = statusOf(r);
    const to = (r.emailedTo && r.emailedTo.length) ? r.emailedTo : managersForLocation(r.location).map(m => m.email);
    document.getElementById('report-detail-status').innerHTML = `
        <span class="px-3 py-1.5 rounded-full text-xs font-bold ${st.cls}">${st.label}</span>
        ${to.length ? `<span class="text-xs text-slate-500" dir="ltr">${esc(to.join(', '))}</span>` : ''}
        ${r.emailedAt ? `<span class="text-xs text-slate-400">${esc(fmtDateTime(r.emailedAt))}</span>` : ''}
        ${r.emailError && r.emailStatus !== 'sent' ? `<span class="text-[11px] text-red-500 break-all">${esc(String(r.emailError).slice(0, 160))}</span>` : ''}`;

    const mailto = buildReportMailto(r);
    const link = document.getElementById('report-mailto-btn');
    if (mailto) { link.href = mailto; link.classList.remove('hidden'); }
    else { link.removeAttribute('href'); link.classList.add('hidden'); }

    // الزر ظاهر دائماً؛ يتعطّل فقط لو لا يوجد مدير مسجّل للموقع (مع توضيح السبب)
    const resend = document.getElementById('report-resend-btn');
    resend.disabled = !to.length;
    resend.classList.toggle('opacity-50', !to.length);
    resend.title = to.length ? '' : 'سجّل مدير هذا الموقع أولاً من تبويب "المديرون والإيميلات"';
    if (!to.length) {
        document.getElementById('report-detail-status').insertAdjacentHTML('beforeend',
            `<span class="text-[11px] text-amber-600 dark:text-amber-400 font-bold">⚠ لا يوجد مدير مسجّل للموقع «${esc(r.location)}» — أضفه من تبويب "المديرون والإيميلات"</span>`);
    }

    // معاينة الإيميل + رابط البلاغ
    const mail = buildReportEmail(r);
    document.getElementById('report-link-input').value = buildReportLink(r);
    document.getElementById('report-email-subject').textContent = mail.subject;
    document.getElementById('report-email-body').innerHTML = buildReportEmailHtml(r);
}

function copyText(text) {
    const fallback = () => {
        const ta = document.createElement('textarea');
        ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
        document.body.appendChild(ta); ta.select();
        let ok = false; try { ok = document.execCommand('copy'); } catch (_) {}
        ta.remove(); return ok;
    };
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text).then(() => true, fallback);
    return Promise.resolve(fallback());
}
window.copyReportLink = async function() {
    const r = getOpenReport();
    if (r) await ensureReportKey(r);
    const ok = r ? await copyText(buildReportLink(r)) : false;
    showToast(ok ? 'تم نسخ رابط البلاغ' : 'تعذّر النسخ — حدّد الرابط وانسخه يدوياً', ok ? 'success' : 'error');
};
window.copyReportEmail = async function() {
    const r = getOpenReport();
    const m = r ? buildReportEmail(r) : null;
    const ok = m ? await copyText(m.subject + '\n\n' + m.text) : false;
    showToast(ok ? 'تم نسخ نص الإيميل' : 'تعذّر النسخ', ok ? 'success' : 'error');
};

window.openReportDetail = function(id) {
    if (!state.isAdmin) return;
    if (!state.reports.some(r => r.id === id)) return;
    state.openReportId = id;
    renderReportDetail();
    openModal('report-detail-modal');
};

window.closeReportDetail = function() {
    state.openReportId = null;
    closeModal('report-detail-modal');
};

window.printOpenReport = function() {
    printReportDoc(document.getElementById('report-print-doc'));
};
window.addEventListener('afterprint', () => {
    const root = document.getElementById('print-root');
    if (root) root.innerHTML = '';
});

window.resendReportEmail = async function() {
    const r = getOpenReport();
    if (!r || !state.isAdmin) return;
    const btn = document.getElementById('report-resend-btn');
    btn.disabled = true;
    await ensureReportKey(r);
    const mail = await sendReportEmail(r);
    btn.disabled = false;

    Object.assign(r, { emailStatus: mail.status, emailedTo: mail.to, emailError: mail.error || '', emailedAt: (mail.status === 'sent' || mail.status === 'partial') ? new Date().toISOString() : (r.emailedAt || '') });
    if (cloudReady()) await cloudSet('hse_reports', r.id, { emailStatus: r.emailStatus, emailedTo: r.emailedTo, emailError: r.emailError, emailedAt: r.emailedAt || '' }, { merge: true });
    renderReportDetail();
    renderAdminReports();

    if (mail.status === 'sent') showToast('تم إرسال الإيميل إلى مدير الموقع ✔', 'success');
    else if (mail.status === 'not_configured') showToast('فعّل إعدادات الإيميل من تبويب "المديرون والإيميلات" — أو استخدم زر "فتح في برنامج البريد"', 'error');
    else if (mail.status === 'no_manager') showToast('لا يوجد مدير مسجل لهذا الموقع', 'error');
    else showToast('❌ تعذر إرسال الإيميل — راجع الإعدادات', 'error');
};

window.deleteOpenReport = function() {
    const r = getOpenReport();
    if (!r || !state.isAdmin) return;
    if (!confirm(`حذف البلاغ ${r.refNo} نهائياً؟`)) return;
    state.reports = state.reports.filter(x => x.id !== r.id);
    if (cloudReady()) cloudDelete('hse_reports', r.id);
    closeReportDetail();
    renderAdminReports();
    showToast('تم حذف البلاغ', 'info');
};
