"use strict";

// -----------------------------------------------------------------
// 17. PUBLIC REPORT VIEW (opened from the link inside the email)
//     index.html#report=<id>&key=<viewKey>
// -----------------------------------------------------------------
state.sharedReport = null;

function parseReportHash() {
    const h = window.location.hash.replace(/^#/, '');
    if (!h.startsWith('report=')) return null;
    const p = new URLSearchParams(h);
    const id = p.get('report'), key = p.get('key');
    return (id && key) ? { id, key } : null;
}

function setSharedReportMessage(html) {
    document.getElementById('report-view-doc').innerHTML =
        `<div style="text-align:center;padding:60px 10px;color:#64748b;font-weight:700">${html}</div>`;
}

window.refreshSharedReport = function() {
    if (!state.sharedReport) return;
    const el = document.getElementById('report-view-doc');
    if (el) el.innerHTML = buildReportDoc(state.sharedReport);
};

window.openSharedReport = async function() {
    const page = document.getElementById('report-view-page');
    if (!page) return;
    const ref = parseReportHash();
    if (!ref) {
        page.classList.add('hidden');
        document.body.classList.remove('overflow-hidden');
        state.sharedReport = null;
        return;
    }
    page.classList.remove('hidden');
    document.body.classList.add('overflow-hidden');
    state.sharedReport = null;
    setSharedReportMessage('<i class="fa-solid fa-spinner fa-spin text-2xl"></i><br>جاري تحميل البلاغ...');

    const start = Date.now();
    while (!db) {
        if (Date.now() - start > 20000) { setSharedReportMessage('تعذر الاتصال بالخادم — حدّث الصفحة وحاول مرة أخرى'); return; }
        await new Promise(r => setTimeout(r, 250));
    }
    try {
        const snap = await getDoc(doc(db, ...CLOUD_BASE(), 'hse_reports', ref.id));
        const data = snap.exists() ? snap.data() : null;
        if (!data || !data.viewKey || data.viewKey !== ref.key) {
            setSharedReportMessage('رابط البلاغ غير صالح أو تم حذف البلاغ');
            return;
        }
        state.sharedReport = data;
        refreshSharedReport();
    } catch (err) {
        console.error('Shared report error:', err);
        setSharedReportMessage('تعذر تحميل البلاغ: ' + esc(explainFirebaseError(err)));
    }
};

window.closeSharedReport = function() {
    state.sharedReport = null;
    window.location.hash = '';
    openSharedReport();
};

window.printSharedReport = function() {
    const doc = document.getElementById('report-view-doc');
    const root = document.getElementById('print-root');
    if (!doc || !root || !state.sharedReport) return;
    root.innerHTML = `<div class="print-doc" dir="rtl">${doc.innerHTML}</div>`;
    window.print();
};

window.addEventListener('hashchange', openSharedReport);
window.addEventListener('DOMContentLoaded', openSharedReport);
