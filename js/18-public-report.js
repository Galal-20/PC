"use strict";

// -----------------------------------------------------------------
// 18. PUBLIC REPORT VIEWER (read-only page opened from the e-mail link, no password)
//     URL:  index.html?report=<id>&k=<accessKey>
//     The random access key inside the link is what authorises viewing that one report.
// -----------------------------------------------------------------
state.publicReport = null;
state.publicReportStatus = 'idle';      // idle | loading | ready | invalid | error
let publicReportPoll = null;

function getReportLinkParams() {
    const p = new URLSearchParams(window.location.search);
    return { id: p.get('report') || '', key: p.get('k') || '' };
}

window.startPublicReportLoad = function() {
    if (state.publicReportStatus === 'loading' || state.publicReportStatus === 'ready') return;
    const { id, key } = getReportLinkParams();
    if (!id || !key) { state.publicReportStatus = 'invalid'; return; }

    state.publicReportStatus = 'loading';
    const t0 = Date.now();
    clearInterval(publicReportPoll);
    publicReportPoll = setInterval(async () => {
        if (db && currentUser) {
            clearInterval(publicReportPoll);
            try {
                const snap = await getDoc(doc(db, ...CLOUD_BASE(), 'hse_reports', id));
                const data = snap.exists() ? snap.data() : null;
                if (data && data.accessKey && data.accessKey === key) {
                    state.publicReport = data;
                    state.publicReportStatus = 'ready';
                    document.title = `بلاغ ${data.refNo || ''} — CORC HSE`;
                } else {
                    state.publicReportStatus = 'invalid';
                }
            } catch (err) {
                console.error('Public report load error:', err);
                state.publicReportStatus = 'error';
            }
            renderPublicReportView();
        } else if (Date.now() - t0 > 25000) {
            clearInterval(publicReportPoll);
            state.publicReportStatus = 'error';
            renderPublicReportView();
        }
    }, 300);
};

window.retryPublicReport = function() {
    state.publicReportStatus = 'idle';
    renderPublicReportView();
    startPublicReportLoad();
    renderPublicReportView();
};

window.renderPublicReportView = function() {
    const view = document.getElementById('public-report-view');
    if (!view) return;
    const st = state.publicReportStatus;
    const show = (id, on) => document.getElementById(id).classList.toggle('hidden', !on);

    show('pr-loading', st === 'loading' || st === 'idle');
    show('pr-invalid', st === 'invalid');
    show('pr-error', st === 'error');
    show('pr-doc', st === 'ready');
    show('pr-print-btn', st === 'ready');

    if (st === 'ready' && state.publicReport) {
        document.getElementById('pr-doc').innerHTML = buildReportDoc(state.publicReport);
        document.getElementById('pr-ref').textContent = state.publicReport.refNo || '';
    }
};

window.printPublicReport = function() {
    printReportDoc(document.getElementById('pr-doc'));
};
