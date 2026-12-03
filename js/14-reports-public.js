"use strict";

// -----------------------------------------------------------------
// 14. PUBLIC REPORTING FORM (OBSERVATION CARD & NEAR MISS) + EMAIL DISPATCH
// -----------------------------------------------------------------
// [code, i18n key, Arabic label]
const REPORT_OPTIONS = {
    classification: [['unsafe_act', 'optUnsafeAct', 'غير آمن'], ['unsafe_condition', 'optUnsafeCond', 'ظروف عمل غير آمنة']],
    consequences: [['fire', 'optFire', 'حريق'], ['collision', 'optCollision', 'اصطدام'], ['electric', 'optElectric', 'صعق كهربائي'],
                   ['biological', 'optBio', 'عدوى بيولوجية'], ['chemical', 'optChemical', 'تأثير كيميائي'], ['fall', 'optFall', 'سقوط من مرتفعات']],
    futureActions: [['remove', 'optRemove', 'ازالة'], ['replace', 'optReplace', 'استبدال'], ['engineering', 'optEngineering', 'تحكم هندسي'],
                    ['administrative', 'optAdmin', 'تحكم اداري'], ['ppe', 'optPPE', 'مهمات وقاية']]
};
const REPORT_TYPES = {
    observation: { ar: 'بطاقة إبلاغ عن ملاحظة', en: 'Observation Card', short: 'OBS' },
    nearmiss: { ar: 'ابلاغ عن حادث وشيك', en: 'Near Miss Report', short: 'NM' }
};
// ترتيب الحقول لكل نوع (مطابق للتصميم). الحقل غير الموجود = مخفي
const REPORT_LAYOUT = {
    observation: { identity: 1, phone: 2, classification: 3, locdate: 4, desc: 5, consequences: 6, immediate: 7, photo: 8, futureActions: 9, futureDesc: 10 },
    nearmiss: { identity: 1, classification: 2, locdate: 3, desc: 4, photo: 5, immediate: 6 }
};

let reportPhotoFile = null;
let reportSubmitting = false;

function optLabelAr(group, code) {
    const o = REPORT_OPTIONS[group].find(x => x[0] === code);
    return o ? o[2] : code;
}

function todayLocalISO() {
    const d = new Date(), p = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// ---------- رابط فتح البلاغ (يُرسل في الإيميل) ----------
function randomKey() {
    const a = new Uint8Array(12);
    (window.crypto || window.msCrypto).getRandomValues(a);
    return [...a].map(b => b.toString(16).padStart(2, '0')).join('');
}

// عنوان الموقع المنشور (لا يعمل مع file:// لأن الرابط ما يتفتحش من جهاز تاني)
function reportBaseUrl() {
    return /^https?:$/.test(window.location.protocol) ? window.location.origin + window.location.pathname : '';
}

function reportViewUrl(r) {
    const base = r.viewBase || reportBaseUrl();
    if (!base || !r.viewKey) return '';
    return `${base}#report=${encodeURIComponent(r.id)}&key=${r.viewKey}`;
}

// البلاغات القديمة (قبل إضافة الرابط) بتاخد مفتاح جديد عند أول إرسال
async function ensureReportViewLink(r) {
    if (r.viewKey && r.viewBase) return;
    if (!r.viewKey) r.viewKey = randomKey();
    if (!r.viewBase) r.viewBase = reportBaseUrl();
    if (db && currentUser) {
        try { await setDoc(doc(db, ...CLOUD_BASE(), 'hse_reports', r.id), { viewKey: r.viewKey, viewBase: r.viewBase }, { merge: true }); }
        catch (err) { console.warn('view link save failed:', err); }
    }
}

function buildCheckGroup(containerId, group, name) {
    const box = document.getElementById(containerId);
    if (!box) return;
    box.innerHTML = REPORT_OPTIONS[group].map(([code, key, ar]) => `
        <label class="rf-check"><input type="checkbox" name="${name}" value="${code}"><span data-i18n="${key}">${state.lang === 'ar' ? ar : (i18n.en[key] || ar)}</span></label>`).join('');
}

function setI18nText(id, key) {
    const el = document.getElementById(id);
    if (!el) return;
    el.setAttribute('data-i18n', key);
    el.textContent = i18n[state.lang][key] || i18n.ar[key];
}

window.initReportForm = function() {
    if (!document.getElementById('report-form')) return;
    buildCheckGroup('rf-class-group', 'classification', 'classification');
    buildCheckGroup('rf-cons-group', 'consequences', 'consequences');
    buildCheckGroup('rf-fut-group', 'futureActions', 'futureActions');
    const d = document.getElementById('rf-date');
    d.value = todayLocalISO();
    d.max = todayLocalISO();
    setReportType('observation');
    renderReportLocations();
};

window.setReportType = function(type) {
    if (!REPORT_LAYOUT[type]) return;
    state.reportType = type;
    const isObs = type === 'observation';

    ['observation', 'nearmiss'].forEach(t => {
        const b = document.getElementById('report-tab-' + t);
        if (b) b.className = 'flex items-center justify-center gap-2 px-4 py-3 rounded-xl font-extrabold text-sm sm:text-base transition ' +
            (t === type ? 'bg-white text-corc-navy shadow-lg' : 'text-white/80 hover:bg-white/10');
    });

    setI18nText('report-form-title', isObs ? 'formObsTitle' : 'formNearTitle');
    setI18nText('rf-class-label', isObs ? 'rfClassObs' : 'rfClassNear');
    setI18nText('rf-desc-label', isObs ? 'rfDescObs' : 'rfDescNear');

    const layout = REPORT_LAYOUT[type];
    document.querySelectorAll('#report-form [data-block]').forEach(el => {
        const o = layout[el.dataset.block];
        if (o) { el.classList.remove('hidden'); el.style.order = o; }
        else el.classList.add('hidden');
    });
};

// ---------- الموقع (من المواقع المسجلة للمديرين + "موقع آخر") ----------
window.renderReportLocations = function() {
    const sel = document.getElementById('rf-location');
    if (!sel) return;
    const prev = sel.value;
    const t = i18n[state.lang];
    sel.innerHTML = `<option value="">${esc(t.rfLocationPick)}</option>` +
        getManagerLocations().map(l => `<option value="${esc(l)}">${esc(l)}</option>`).join('') +
        `<option value="__other__">${esc(t.rfLocationOther)}</option>`;
    if ([...sel.options].some(o => o.value === prev)) sel.value = prev;
    onReportLocationChange(sel);
};

window.onReportLocationChange = function(sel) {
    const other = document.getElementById('rf-location-other');
    if (!other) return;
    const show = sel.value === '__other__';
    other.classList.toggle('hidden', !show);
    other.required = show;
};

// ---------- الصورة ----------
window.onReportPhotoChange = function(input) {
    const file = input.files && input.files[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
        showToast(state.lang === 'ar' ? 'اختر ملف صورة فقط' : 'Please choose an image file', 'error');
        input.value = '';
        return;
    }
    reportPhotoFile = file;
    const url = URL.createObjectURL(file);
    document.getElementById('rf-photo-img').src = url;
    document.getElementById('rf-photo-preview').classList.remove('hidden');
};

window.clearReportPhoto = function() {
    reportPhotoFile = null;
    const input = document.getElementById('rf-photo');
    if (input) input.value = '';
    document.getElementById('rf-photo-preview').classList.add('hidden');
    document.getElementById('rf-photo-img').removeAttribute('src');
};

async function prepareReportPhoto() {
    if (!reportPhotoFile) return '';
    for (const [dim, q] of [[1100, 0.72], [800, 0.55], [600, 0.45]]) {
        const data = await compressImageFile(reportPhotoFile, dim, q, false);
        if (data.length < 600000) return data;
    }
    return null;   // كبيرة جداً
}

// ---------- جمع البيانات ----------
function collectReport() {
    const f = document.getElementById('report-form');
    const type = state.reportType, isObs = type === 'observation';
    const val = id => (document.getElementById(id).value || '').trim();
    const checks = name => [...f.querySelectorAll(`input[name="${name}"]:checked`)].map(i => i.value);

    let location = val('rf-location');
    if (location === '__other__') location = val('rf-location-other');

    const now = new Date();
    const p = n => String(n).padStart(2, '0');
    const ref = `${REPORT_TYPES[type].short}-${String(now.getFullYear()).slice(2)}${p(now.getMonth() + 1)}${p(now.getDate())}-${Math.floor(1000 + Math.random() * 9000)}`;

    return {
        id: 'rep-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
        refNo: ref,
        type,
        createdAt: now.toISOString(),
        name: val('rf-name'),
        job: val('rf-job'),
        phone: isObs ? val('rf-phone') : '',
        classification: checks('classification'),
        location,
        date: val('rf-date'),
        description: val('rf-desc'),
        consequences: isObs ? checks('consequences') : [],
        immediateAction: val('rf-immediate'),
        futureActions: isObs ? checks('futureActions') : [],
        futureDescription: isObs ? val('rf-fut-desc') : '',
        photo: '',
        viewKey: randomKey(),
        viewBase: reportBaseUrl(),
        emailStatus: 'pending',
        emailedTo: [],
        lang: state.lang
    };
}

// ---------- نص الإيميل ----------
function buildReportEmail(r) {
    const ar = REPORT_TYPES[r.type].ar;
    const list = (group, arr) => (arr && arr.length) ? arr.map(c => optLabelAr(group, c)).join('، ') : '—';
    const lines = [
        `بلاغ جديد: ${ar}`,
        `رقم البلاغ: ${r.refNo}`,
        ...(reportViewUrl(r) ? ['لفتح البلاغ كاملاً بالشكل الرسمي (مع الصورة وللطباعة):', reportViewUrl(r), ''] : []),
        `الموقع: ${r.location}`,
        `تاريخ الحدث: ${r.date}`,
        '',
        `المُبلِّغ: ${r.name} — ${r.job}${r.phone ? ' — ' + r.phone : ''}`,
        `${r.type === 'observation' ? 'الملاحظة' : 'تصنيف الخطر'}: ${list('classification', r.classification)}`,
        '',
        `${r.type === 'observation' ? 'وصف الملاحظة' : 'الوصف'}:`,
        r.description
    ];
    if (r.type === 'observation') lines.push('', `العواقب المتوقعة: ${list('consequences', r.consequences)}`);
    lines.push('', `الإجراء الفوري المتخذ: ${r.immediateAction || '—'}`);
    if (r.type === 'observation') {
        lines.push(`الإجراء المستقبلي المقترح: ${list('futureActions', r.futureActions)}`);
        if (r.futureDescription) lines.push(`وصف الإجراء المقترح: ${r.futureDescription}`);
    }
    if (r.photo) lines.push('', '(مرفق صورة توضيحية — تظهر في لوحة تحكم الأدمن)');
    lines.push('', 'بوابة السلامة والصحة المهنية — شركة القاهرة لتكرير البترول (CORC)');
    return { subject: `[${r.refNo}] ${ar} — ${r.location}`, text: lines.join('\n') };
}

// نسخة HTML من نموذج البلاغ (inline styles فقط — مناسبة لبرامج البريد). الصورة تظهر من الرابط لأن الإيميل لا يتحمل حجمها
function buildReportEmailHtml(r) {
    const isObs = r.type === 'observation';
    const t = REPORT_TYPES[r.type] || REPORT_TYPES.observation;
    const url = reportViewUrl(r);
    const mgrs = managersForLocation(r.location).map(m => m.name).join('، ');
    const v = s => (esc(s || '').replace(/\n/g, '<br>')) || '—';
    const boxes = (group, arr) => REPORT_OPTIONS[group].map(([code, , ar]) =>
        `<span style="display:inline-block;margin:2px 0 2px 18px;white-space:nowrap">${(arr || []).includes(code) ? '☑' : '☐'} ${ar}</span>`).join('');
    const th = 'background:#eef2f7;border:1px solid #94a3b8;padding:7px 10px;font-weight:bold;color:#0a2540;text-align:right;width:20%;font-size:13px';
    const td = 'border:1px solid #94a3b8;padding:7px 10px;text-align:right;color:#111827;font-size:13px';
    const row4 = (a, av, b, bv) => `<tr><th style="${th}">${a}</th><td style="${td}">${av}</td><th style="${th}">${b}</th><td style="${td}">${bv}</td></tr>`;
    const row2 = (a, av) => `<tr><th style="${th}">${a}</th><td colspan="3" style="${td}">${av}</td></tr>`;
    const sec = (title, body) => `<div style="background:#0a44a8;color:#ffffff;font-weight:bold;padding:6px 12px;margin-top:14px;border-radius:6px 6px 0 0;font-size:13px">${title}</div>` +
        `<div style="border:1px solid #94a3b8;border-top:none;padding:10px 12px;border-radius:0 0 6px 6px;font-size:13px;word-break:break-word">${body}</div>`;

    const rows = isObs
        ? row4('الاسم', v(r.name), 'الوظيفة', v(r.job)) +
          row4('رقم الهاتف', `<span dir="ltr">${v(r.phone)}</span>`, 'الموقع', v(r.location)) +
          row4('تاريخ الملاحظة', v(r.date), 'تاريخ التسجيل', v(fmtDateTime(r.createdAt))) +
          row2('الملاحظة', boxes('classification', r.classification)) +
          row2('مدير الموقع', v(mgrs))
        : row4('الاسم', v(r.name), 'الوظيفة', v(r.job)) +
          row4('الموقع', v(r.location), 'تاريخ الحدث', v(r.date)) +
          row4('تاريخ التسجيل', v(fmtDateTime(r.createdAt)), 'مدير الموقع', v(mgrs)) +
          row2('تصنيف الخطر', boxes('classification', r.classification));

    const button = url
        ? `<div style="text-align:center;margin:18px 0 4px"><a href="${esc(url)}" style="display:inline-block;background:#0a44a8;color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 26px;border-radius:10px;font-size:14px">فتح البلاغ كاملاً (للطباعة${r.photo ? ' ومع الصورة' : ''})</a></div>`
        : '';
    const photoNote = r.photo
        ? `<div style="margin-top:14px;padding:9px 12px;background:#fff7e0;border:1px solid #f1d58a;border-radius:6px;font-size:12.5px;color:#7a5b00">📎 البلاغ يحتوي على صورة توضيحية — تظهر عند فتح البلاغ من الزر.</div>`
        : '';

    return `<div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;max-width:640px;margin:0 auto;background:#ffffff;color:#111827;line-height:1.7;text-align:right">
<div style="background:#0a2540;color:#ffffff;padding:14px 18px;border-radius:10px 10px 0 0">
<div style="font-size:16px;font-weight:bold">شركة القاهرة لتكرير البترول (CORC)</div>
<div style="font-size:12px;opacity:.85">الإدارة العامة للسلامة والصحة المهنية وحماية البيئة</div></div>
<div style="padding:16px 14px;border:1px solid #e2e8f0;border-top:none;border-radius:0 0 10px 10px">
<div style="text-align:center;font-size:20px;font-weight:bold;color:#0a2540">${t.ar}</div>
<div style="text-align:center;font-size:12px;color:#64748b;font-weight:bold" dir="ltr">${t.en}</div>
<div style="text-align:center;margin:10px 0 14px"><span style="display:inline-block;border:1.5px solid #0a44a8;border-radius:8px;padding:4px 14px;color:#0a44a8;font-weight:bold" dir="ltr">${esc(r.refNo)}</span></div>
${button}
<table style="width:100%;border-collapse:collapse;margin-top:12px">${rows}</table>
${sec(isObs ? 'وصف الملاحظة' : 'الوصف', v(r.description))}
${isObs ? sec('العواقب المتوقعة', boxes('consequences', r.consequences)) : ''}
${sec('الإجراء الفوري المتخذ', v(r.immediateAction))}
${isObs ? sec('الإجراء المستقبلي الذي ينصح به', boxes('futureActions', r.futureActions)) + sec('وصف الإجراء المستقبلي المقترح', v(r.futureDescription)) : ''}
${photoNote}
${button}
<div style="margin-top:16px;text-align:center;font-size:11px;color:#64748b">بوابة السلامة والصحة المهنية — شركة القاهرة لتكرير البترول (CORC)</div>
</div></div>`;
}

window.buildReportMailto = function(r) {
    const to = managersForLocation(r.location).map(m => m.email);
    if (!to.length) return '';
    const { subject, text } = buildReportEmail(r);
    return `mailto:${to.join(',')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text.slice(0, 1800))}`;
};

// يرجع {status, to, error} — status: sent | partial | failed | not_configured | no_manager
async function sendReportEmail(r) {
    const mgrs = managersForLocation(r.location);
    if (!mgrs.length) return { status: 'no_manager', to: [], error: '' };
    const to = mgrs.map(m => m.email);
    const cfg = state.emailCfg || {};
    if (!isEmailConfigured(cfg)) return { status: 'not_configured', to, error: '' };

    await ensureReportViewLink(r);
    const { subject, text } = buildReportEmail(r);
    const html = buildReportEmailHtml(r);
    const results = await Promise.all(mgrs.map(m => emailJsSend(cfg, {
        to_email: m.email, to_name: m.name, from_name: cfg.senderName || 'CORC HSE Portal',
        subject, message: text, message_html: html, view_url: reportViewUrl(r), ref_no: r.refNo, report_type: REPORT_TYPES[r.type].ar, location: r.location,
        reporter_name: r.name, reporter_job: r.job, reporter_phone: r.phone || '', report_date: r.date
    })));
    const ok = results.filter(x => x.ok).length;
    return { status: ok === mgrs.length ? 'sent' : (ok ? 'partial' : 'failed'), to, error: (results.find(x => !x.ok) || {}).error || '' };
}

// ---------- الإرسال ----------
window.submitReport = async function(e) {
    e.preventDefault();
    if (reportSubmitting) return;
    const ar = state.lang === 'ar';
    const r = collectReport();

    if (!r.classification.length) {
        showToast(ar ? 'اختر تصنيف الملاحظة / الخطر' : 'Please select at least one classification', 'error');
        return;
    }
    if (!r.location) {
        showToast(ar ? 'اختر الموقع أو اكتبه' : 'Please choose or type the location', 'error');
        return;
    }
    if (r.phone && !/^[0-9+\-\s()]{6,20}$/.test(r.phone)) {
        showToast(ar ? 'رقم الهاتف غير صحيح' : 'Invalid phone number', 'error');
        return;
    }

    const btn = document.getElementById('rf-submit');
    const label = document.getElementById('rf-submit-label');
    const setBusy = (busy) => {
        reportSubmitting = busy;
        btn.disabled = busy;
        btn.classList.toggle('opacity-70', busy);
        label.textContent = busy ? i18n[state.lang].rfSubmitting : i18n[state.lang].rfSubmit;
    };
    setBusy(true);

    try {
        const photo = await prepareReportPhoto();
        if (photo === null) {
            showToast(ar ? 'حجم الصورة كبير جداً، اختر صورة أصغر' : 'Photo is too large, please pick a smaller one', 'error');
            return;
        }
        r.photo = photo;

        if (!cloudReady()) return;   // رسالة الخطأ تظهر من cloudReady
        const saved = await cloudSet('hse_reports', r.id, r);
        if (!saved) return;

        const mail = await sendReportEmail(r);
        r.emailStatus = mail.status;
        r.emailedTo = mail.to;
        r.emailError = mail.error || '';
        if (mail.status === 'sent' || mail.status === 'partial') r.emailedAt = new Date().toISOString();
        await cloudSet('hse_reports', r.id, { emailStatus: r.emailStatus, emailedTo: r.emailedTo, emailError: r.emailError, emailedAt: r.emailedAt || '' }, { merge: true });

        showReportSuccess(r, mail);
    } catch (err) {
        console.error('Report submit error:', err);
        showToast(ar ? '❌ حدث خطأ أثناء الإرسال، حاول مرة أخرى' : '❌ Something went wrong, please try again', 'error');
    } finally {
        setBusy(false);
    }
};

function showReportSuccess(r, mail) {
    const ar = state.lang === 'ar';
    document.getElementById('report-form-wrap').classList.add('hidden');
    document.getElementById('report-success').classList.remove('hidden');
    document.getElementById('report-success-ref').textContent = r.refNo;
    const msg = mail.status === 'sent'
        ? (ar ? 'تم إرسال البلاغ بالإيميل إلى مدير عام الموقع المعني.' : 'The report was emailed to the general manager of the location.')
        : mail.status === 'no_manager'
            ? (ar ? 'تم تسجيل البلاغ، وستتم إحالته لمدير الموقع بواسطة إدارة السلامة.' : 'Your report is registered and will be forwarded to the location manager by the HSE department.')
            : (ar ? 'تم تسجيل البلاغ وسيصل إلى مدير الموقع عن طريق إدارة السلامة.' : 'Your report is registered and will reach the location manager through the HSE department.');
    document.getElementById('report-success-mail').textContent = msg;
    document.getElementById('report-success').scrollIntoView({ behavior: 'smooth', block: 'center' });
}

window.resetReportForm = function() {
    document.getElementById('report-form').reset();
    clearReportPhoto();
    const d = document.getElementById('rf-date');
    d.value = todayLocalISO();
    onReportLocationChange(document.getElementById('rf-location'));
    document.getElementById('report-success').classList.add('hidden');
    document.getElementById('report-form-wrap').classList.remove('hidden');
    document.getElementById('report-section').scrollIntoView({ behavior: 'smooth', block: 'start' });
};
