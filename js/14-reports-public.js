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
    observation: { identity: 1, classification: 3, locdate: 4, desc: 5, consequences: 6, immediate: 7, photo: 8, futureActions: 9, futureDesc: 10 },
    nearmiss: { identity: 1, classification: 2, locdate: 3, desc: 4, photo: 5, immediate: 6 }
};

let reportPhotoFile = null;
state.reportOpen = false;   // الـ accordion مغلق افتراضياً
let reportSubmitting = false;

function optLabelAr(group, code) {
    const o = REPORT_OPTIONS[group].find(x => x[0] === code);
    return o ? o[2] : code;
}

function todayLocalISO() {
    const d = new Date(), p = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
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

    updateReportTabs();
    document.querySelectorAll('#report-form [data-only]').forEach(el => el.classList.toggle('hidden', el.dataset.only !== type));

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

async function prepareReportPhoto(file = reportPhotoFile) {
    if (!file) return '';
    for (const [dim, q] of [[1100, 0.72], [800, 0.55], [600, 0.45]]) {
        const data = await compressImageFile(file, dim, q, false);
        if (data.length < 600000) return data;
    }
    return null;   // كبيرة جداً
}

// ---------- الرقم الوظيفي → الاسم (كل رقم وظيفي يخص شخصاً واحداً) ----------
// السجل: hse_employees/<رقم وظيفي مُطبَّع> = { employeeId, name, job, createdAt }
// لو الرقم مش في السجل بندوّر في البلاغات القديمة (hse_reports) ونعمل منه سجل تلقائياً.
const EMP_ID_RE = /^[A-Za-z0-9\-\/]{1,20}$/;
const empCache = new Map();          // key -> {name, job} | null
let empLookupToken = 0, empInputTimer = null;

function empKey(id) { return encodeURIComponent(String(id || '').trim().toLowerCase()); }

function waitForCloud(ms) {
    return new Promise(resolve => {
        const t0 = Date.now();
        const tick = () => {
            if (db && currentUser) return resolve(true);
            if (Date.now() - t0 > ms) return resolve(false);
            setTimeout(tick, 200);
        };
        tick();
    });
}

async function lookupEmployee(rawId) {
    const id = String(rawId || '').trim();
    if (!EMP_ID_RE.test(id)) return null;
    const key = empKey(id);
    if (empCache.get(key)) return empCache.get(key);
    if (!(await waitForCloud(6000))) return null;
    try {
        const snap = await getDoc(doc(db, ...CLOUD_BASE(), 'hse_employees', key));
        if (snap.exists() && snap.data().name) {
            const e = { name: snap.data().name, job: snap.data().job || '' };
            empCache.set(key, e);
            return e;
        }
        // بلاغات قديمة قبل وجود السجل
        const qs = await getDocs(query(collection(db, ...CLOUD_BASE(), 'hse_reports'), where('employeeId', '==', id), limit(5)));
        const olds = qs.docs.map(d => d.data()).filter(x => x.name)
            .sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')));
        if (olds.length) {
            const e = { name: olds[0].name, job: olds[0].job || '' };
            empCache.set(key, e);
            try { await setDoc(doc(db, ...CLOUD_BASE(), 'hse_employees', key), { employeeId: id, name: e.name, job: e.job, createdAt: new Date().toISOString() }); } catch (_) {}
            return e;
        }
    } catch (err) { console.warn('Employee lookup failed:', err); }
    return null;
}

async function registerEmployee(r) {
    const key = empKey(r.employeeId);
    if (empCache.get(key) || !db || !currentUser) return;
    const e = { name: r.name, job: r.job };
    empCache.set(key, e);
    try { await setDoc(doc(db, ...CLOUD_BASE(), 'hse_employees', key), { employeeId: r.employeeId, name: r.name, job: r.job, createdAt: new Date().toISOString() }); }
    catch (err) { console.warn('Employee register failed:', err); }
}

function setEmpHint(text, ok) {
    const h = document.getElementById('rf-empid-hint');
    if (!h) return;
    h.textContent = text || '';
    h.className = 'text-xs font-bold mt-1.5 ' + (text ? '' : 'hidden ') + (ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-500');
}

function unlockReportName() {
    const n = document.getElementById('rf-name');
    if (!n) return;
    if (n.dataset.auto === '1') n.value = '';
    n.readOnly = false;
    delete n.dataset.auto;
    const j = document.getElementById('rf-job');
    if (j && j.dataset.auto === '1') { j.value = ''; delete j.dataset.auto; }
    setEmpHint('');
}

window.onReportEmpIdInput = function(input, immediate) {
    clearTimeout(empInputTimer);
    const token = ++empLookupToken;
    const id = input.value.trim();
    if (!EMP_ID_RE.test(id)) { unlockReportName(); return; }
    const run = async () => {
        const name = document.getElementById('rf-name');
        const cached = empCache.get(empKey(id));
        if (!cached) setEmpHint(i18n[state.lang].rfEmpChecking, false);
        const emp = await lookupEmployee(id);
        if (token !== empLookupToken) return;              // المستخدم غيّر الرقم أثناء البحث
        if (emp) {
            name.value = emp.name;
            name.readOnly = true;
            name.dataset.auto = '1';
            const job = document.getElementById('rf-job');
            if (job && emp.job) { job.value = emp.job; job.dataset.auto = '1'; }   // الوظيفة تفضل قابلة للتعديل (ممكن تتغير)
            setEmpHint(i18n[state.lang].rfEmpKnown, true);
        } else {
            unlockReportName();
        }
    };
    if (immediate) run(); else empInputTimer = setTimeout(run, 450);
};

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
        employeeId: val('rf-empid'),
        accessKey: genAccessKey(),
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
        emailStatus: 'pending',
        emailedTo: [],
        lang: state.lang
    };
}

// ---------- رابط البلاغ (صفحة عرض عامة بدون كلمة مرور — محميّة بمفتاح عشوائي داخل الرابط) ----------
const generatedReportKeys = {};   // مفاتيح أُنشئت محلياً لبلاغات قديمة (لحين وصولها من السحابة)
function genAccessKey() {
    const a = new Uint8Array(16);
    (window.crypto || window.msCrypto).getRandomValues(a);
    return Array.from(a, b => b.toString(16).padStart(2, '0')).join('');
}
function buildReportLink(r) {
    try {
        const key = r.accessKey || generatedReportKeys[r.id] || '';
        const u = new URL(window.location.href);
        u.hash = '';
        u.search = '?report=' + encodeURIComponent(r.id) + (key ? '&k=' + encodeURIComponent(key) : '');
        return u.toString();
    } catch (_) { return ''; }
}
window.buildReportLink = buildReportLink;

// ---------- نص الإيميل ----------
function buildReportEmail(r) {
    const ar = REPORT_TYPES[r.type].ar;
    const list = (group, arr) => (arr && arr.length) ? arr.map(c => optLabelAr(group, c)).join('، ') : '—';
    const lines = [
        `بلاغ جديد: ${ar}`,
        `رقم البلاغ: ${r.refNo}`,
        `الموقع: ${r.location}`,
        `تاريخ الحدث: ${r.date}`,
        `رابط البلاغ: ${buildReportLink(r)}`,
        '',
        `المُبلِّغ: ${r.name} — ${r.job} — الرقم الوظيفي: ${r.employeeId || '—'}${r.phone ? ' — ' + r.phone : ''}`,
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

// نسخة HTML منسّقة من الإيميل — تُرسَل في المتغيّر message_html (للقالب {{{message_html}}})
function buildReportEmailHtml(r) {
    const isObs = r.type === 'observation';
    const t = REPORT_TYPES[r.type] || REPORT_TYPES.observation;
    const list = (g, arr) => (arr && arr.length) ? arr.map(c => esc(optLabelAr(g, c))).join('، ') : '—';
    const val = v => esc(v || '—');
    const link = buildReportLink(r);
    const td = 'padding:8px 12px;border:1px solid #cbd5e1;';
    const row = (k, v) => `<tr><td style="${td}background:#eef2f7;font-weight:bold;width:30%;color:#0a2540">${k}</td><td style="${td}">${v}</td></tr>`;
    const block = (title, body) => `<div style="margin-top:16px"><div style="background:#0a44a8;color:#ffffff;padding:6px 12px;border-radius:6px 6px 0 0;font-weight:bold;font-size:13px">${title}</div>` +
        `<div style="border:1px solid #cbd5e1;border-top:none;padding:10px 12px;border-radius:0 0 6px 6px;white-space:pre-wrap;word-break:break-word">${body}</div></div>`;
    return `<div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;max-width:640px;margin:0 auto;color:#111827;line-height:1.7;text-align:right">` +
        `<div style="background:#0a44a8;color:#ffffff;padding:16px 20px;border-radius:10px 10px 0 0">` +
            `<div style="font-size:12px;opacity:.85">شركة القاهرة لتكرير البترول (CORC) — السلامة والصحة المهنية</div>` +
            `<div style="font-size:20px;font-weight:bold;margin-top:4px">بلاغ جديد: ${esc(t.ar)}</div>` +
            `<div style="font-size:13px;margin-top:2px">رقم البلاغ: <span dir="ltr">${esc(r.refNo)}</span></div></div>` +
        `<div style="border:1px solid #cbd5e1;border-top:none;padding:16px 20px;border-radius:0 0 10px 10px">` +
        `<table style="width:100%;border-collapse:collapse;font-size:14px">` +
            row('الموقع', `<b>${val(r.location)}</b>`) + row('تاريخ الحدث', val(r.date)) +
            row('المُبلِّغ', `${val(r.name)} — ${val(r.job)}`) +
            row('الرقم الوظيفي', `<span dir="ltr">${val(r.employeeId)}</span>`) +
            (isObs ? row('رقم الهاتف', `<span dir="ltr">${val(r.phone)}</span>`) : '') +
            row(isObs ? 'الملاحظة' : 'تصنيف الخطر', list('classification', r.classification)) +
        `</table>` +
        block(isObs ? 'وصف الملاحظة' : 'الوصف', val(r.description)) +
        (isObs ? block('العواقب المتوقعة', list('consequences', r.consequences)) : '') +
        block('الإجراء الفوري المتخذ', val(r.immediateAction)) +
        (isObs ? block('الإجراء المستقبلي المقترح', list('futureActions', r.futureActions) + (r.futureDescription ? '\n' + val(r.futureDescription) : '')) : '') +
        (r.photo ? `<div style="margin-top:12px;font-size:12px;color:#64748b">* مرفقة صورة توضيحية — تظهر عند فتح البلاغ كاملاً.</div>` : '') +
        `<div style="text-align:center;margin:24px 0 8px"><a href="${esc(link)}" style="background:#0a44a8;color:#ffffff;text-decoration:none;padding:12px 28px;border-radius:8px;font-weight:bold;display:inline-block">عرض البلاغ كاملاً</a></div>` +
        `<div dir="ltr" style="font-size:11px;color:#64748b;text-align:center;word-break:break-all">${esc(link)}</div>` +
        `</div></div>`;
}
window.buildReportEmailHtml = buildReportEmailHtml;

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

    const { subject, text } = buildReportEmail(r);
    const results = await Promise.all(mgrs.map(m => emailJsSend(cfg, {
        to_email: m.email, to_name: m.name, from_name: cfg.senderName || 'CORC HSE Portal',
        subject, message: text, message_html: buildReportEmailHtml(r), ref_no: r.refNo, report_type: REPORT_TYPES[r.type].ar, location: r.location,
        reporter_name: r.name, reporter_job: r.job, reporter_emp_id: r.employeeId || '', report_link: buildReportLink(r), reporter_phone: r.phone || '', report_date: r.date
    })));
    const ok = results.filter(x => x.ok).length;
    return { status: ok === mgrs.length ? 'sent' : (ok ? 'partial' : 'failed'), to, error: (results.find(x => !x.ok) || {}).error || '' };
}

// يحفظ البلاغ في السحابة ويرسل الإيميل — مشترك بين النموذج والشات بوت. يرجّع {mail} أو null لو فشل الحفظ
async function persistReport(r) {
    if (!cloudReady()) return null;   // رسالة الخطأ تظهر من cloudReady

    // الرقم الوظيفي له اسم واحد: لو مسجّل قبل كده نستخدم الاسم المسجّل (حتى لو الملء التلقائي لسه ما خلصش)
    const known = await lookupEmployee(r.employeeId);
    if (known) r.name = known.name;
    const saved = await cloudSet('hse_reports', r.id, r);
    if (!saved) return null;
    if (!known) registerEmployee(r);

    const mail = await sendReportEmail(r);
    r.emailStatus = mail.status;
    r.emailedTo = mail.to;
    r.emailError = mail.error || '';
    if (mail.status === 'sent' || mail.status === 'partial') r.emailedAt = new Date().toISOString();
    await cloudSet('hse_reports', r.id, { emailStatus: r.emailStatus, emailedTo: r.emailedTo, emailError: r.emailError, emailedAt: r.emailedAt || '' }, { merge: true });
    return { mail };
}
window.persistReport = persistReport;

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
    if (!EMP_ID_RE.test(r.employeeId)) {
        showToast(ar ? 'اكتب الرقم الوظيفي بشكل صحيح (أرقام أو حروف إنجليزية)' : 'Please enter a valid employee ID', 'error');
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

        const res = await persistReport(r);
        if (!res) return;
        const mail = res.mail;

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

window.resetReportForm = function(opts) {
    document.getElementById('report-form').reset();
    empLookupToken++;
    const nameEl = document.getElementById('rf-name');
    if (nameEl) { nameEl.readOnly = false; delete nameEl.dataset.auto; }
    const jobEl = document.getElementById('rf-job');
    if (jobEl) delete jobEl.dataset.auto;
    setEmpHint('');
    clearReportPhoto();
    const d = document.getElementById('rf-date');
    d.value = todayLocalISO();
    onReportLocationChange(document.getElementById('rf-location'));
    document.getElementById('report-success').classList.add('hidden');
    document.getElementById('report-form-wrap').classList.remove('hidden');
    if (!opts || opts.scroll !== false) document.getElementById('report-section').scrollIntoView({ behavior: 'smooth', block: 'start' });
};

// ---------- Accordion: click a type to open it, click it again to close ----------
function updateReportTabs() {
    const BASE = 'flex items-center justify-center gap-2 px-4 py-3 rounded-xl font-extrabold text-sm sm:text-base transition';
    ['observation', 'nearmiss'].forEach(t => {
        const active = state.reportOpen && state.reportType === t;
        const b = document.getElementById('report-tab-' + t);
        if (b) {
            b.className = BASE + (active ? ' bg-white text-corc-navy shadow-lg' : ' text-white/85 hover:bg-white/10');
            b.setAttribute('aria-expanded', active ? 'true' : 'false');
        }
        const c = document.getElementById('report-chev-' + t);
        if (c) c.classList.toggle('open', active);
    });
}

window.toggleReportType = function(type) {
    if (!REPORT_LAYOUT[type]) return;
    if (state.reportOpen && state.reportType === type) {
        state.reportOpen = false;                       // نفس النوع مفتوح -> إخفاء
    } else {
        const success = document.getElementById('report-success');
        if (success && !success.classList.contains('hidden')) resetReportForm({ scroll: false });
        state.reportOpen = true;
        setReportType(type);                            // فتح / تبديل النوع
    }
    document.getElementById('report-collapse').classList.toggle('open', state.reportOpen);
    updateReportTabs();
};
