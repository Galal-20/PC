"use strict";

// -----------------------------------------------------------------
// 11. FILE UPLOAD & IN-BROWSER DOCUMENT READER (PDF, DOCX, IMG, TXT)
// -----------------------------------------------------------------
// ---------- لوحة تقدّم الرفع ----------
const uploadJobs = new Map();   // id -> { name, pct, status: 'reading'|'uploading'|'done'|'error', file }
function activeUploads() { return [...uploadJobs.values()].filter(j => j.status === 'reading' || j.status === 'uploading').length; }

function renderUploadPanel() {
    let panel = document.getElementById('upload-progress-panel');
    if (!uploadJobs.size) { if (panel) panel.remove(); return; }
    if (!panel) {
        panel = document.createElement('div');
        panel.id = 'upload-progress-panel';
        panel.dir = 'rtl';
        panel.className = 'fixed bottom-24 left-4 z-[9999] w-[min(92vw,22rem)] rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden';
        document.body.appendChild(panel);
    }
    const busy = activeUploads();
    const rows = [...uploadJobs.entries()].map(([id, j]) => {
        const done = j.status === 'done', err = j.status === 'error';
        const color = err ? 'bg-red-500' : done ? 'bg-emerald-500' : 'bg-corc-blue';
        const label = err ? 'فشل الرفع' : done ? 'تم الرفع ✓' : j.status === 'reading' ? 'جاري قراءة الملف…' : 'جاري الرفع… ' + j.pct + '%';
        return `<div class="px-4 py-2.5 border-t border-slate-100 dark:border-slate-800 first:border-t-0">
            <div class="flex items-center justify-between gap-2 mb-1.5">
                <span class="text-xs font-bold text-slate-800 dark:text-slate-100 truncate" dir="auto" title="${esc(j.name)}">${esc(j.name)}</span>
                <span class="text-[11px] font-bold shrink-0 ${err ? 'text-red-600' : done ? 'text-emerald-600' : 'text-slate-500'}">${label}</span>
            </div>
            <div class="h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${j.pct}">
                <div class="${color} h-full rounded-full transition-all duration-300" style="width:${err ? 100 : j.pct}%"></div>
            </div>
            ${err ? `<button type="button" onclick="retryUpload('${id}')" class="mt-1.5 text-[11px] font-bold text-corc-blue hover:underline">إعادة المحاولة</button>` : ''}
        </div>`;
    }).join('');
    panel.innerHTML = `<div class="flex items-center justify-between px-4 py-2.5 bg-slate-100 dark:bg-slate-800">
            <span class="text-xs font-black text-slate-800 dark:text-white"><i class="fa-solid fa-cloud-arrow-up ml-1.5"></i>${busy ? `رفع الملفات (${busy})` : 'اكتمل الرفع'}</span>
            <button type="button" onclick="dismissUploadPanel()" class="text-slate-500 hover:text-slate-800 dark:hover:text-white text-sm" aria-label="إغلاق" ${busy ? 'disabled style="opacity:.4;cursor:not-allowed"' : ''}><i class="fa-solid fa-xmark"></i></button>
        </div>${rows}`;
}

window.dismissUploadPanel = function() {
    if (activeUploads()) return;
    uploadJobs.clear();
    renderUploadPanel();
};

window.addEventListener('beforeunload', (e) => {
    if (activeUploads()) { e.preventDefault(); e.returnValue = ''; }
});

async function runUpload(fileObj) {
    const job = uploadJobs.get(fileObj.id);
    job.status = 'uploading';
    job.pct = 10;
    renderUploadPanel();
    const ok = await syncFileToCloud(fileObj, (frac) => {
        job.pct = 10 + Math.round(frac * 90);
        renderUploadPanel();
    });
    job.status = ok ? 'done' : 'error';
    job.pct = ok ? 100 : job.pct;
    renderUploadPanel();
    if (ok) renderAdminWorkspace();
    if (!activeUploads()) {
        const all = [...uploadJobs.values()];
        const okN = all.filter(j => j.status === 'done').length;
        if (okN) showToast(state.lang === 'ar' ? `تم رفع ${okN} ملف بنجاح` : `Uploaded ${okN} file(s)`, 'success');
        if (all.some(j => j.status === 'done') && !all.some(j => j.status === 'error')) setTimeout(() => { if (!activeUploads() && ![...uploadJobs.values()].some(j => j.status === 'error')) { uploadJobs.clear(); renderUploadPanel(); } }, 4000);
    }
    return ok;
}

window.retryUpload = function(id) {
    const job = uploadJobs.get(id);
    if (!job || job.status !== 'error') return;
    runUpload(job.file);
};

// يضيف ملفاً للأرشيف ويرفعه للسحابة مع شريط التقدّم. يرجّع Promise<{ok, id, reason}> بعد انتهاء الرفع
function ingestFile(file, folderId) {
    return new Promise(resolve => {
        if (file.size > 8 * 1024 * 1024) {
            showToast(`الملف ${file.name} أكبر من 8MB — الحد الأقصى المدعوم حالياً 8MB`, 'error');
            return resolve({ ok: false, reason: 'too_large' });
        }
        const sizeKB = Math.max(1, Math.round(file.size / 1024));
        const formattedSize = sizeKB > 1024 ? `${(sizeKB / 1024).toFixed(1)} MB` : `${sizeKB} KB`;
        const objectUrl = URL.createObjectURL(file);

        const newFileObj = {
            id: 'doc-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
            folderId: folderId || state.selectedFolderId || state.folders[0]?.id,
            name: file.name,
            type: file.type,
            size: formattedSize,
            date: new Date().toISOString().split('T')[0],
            fileBlob: file,
            objectUrl: objectUrl,
            _pending: true
        };

        state.files.unshift(newFileObj);
        uploadJobs.set(newFileObj.id, { name: file.name, pct: 0, status: 'reading', file: newFileObj });

        // قراءة المحتوى ثم رفعه لـ Firebase مع شريط تقدّم
        const fr = new FileReader();
        fr.onprogress = (e) => {
            const j = uploadJobs.get(newFileObj.id);
            if (j && e.lengthComputable) { j.pct = Math.round(e.loaded / e.total * 10); renderUploadPanel(); }
        };
        fr.onload = async () => {
            newFileObj.dataUrl = fr.result;
            const ok = await runUpload(newFileObj);
            resolve({ ok, id: newFileObj.id, reason: ok ? '' : 'upload_failed' });
        };
        fr.onerror = () => {
            const j = uploadJobs.get(newFileObj.id);
            if (j) j.status = 'error';
            renderUploadPanel();
            showToast('تعذر قراءة الملف ' + file.name, 'error');
            resolve({ ok: false, reason: 'read_failed' });
        };
        fr.readAsDataURL(file);
    });
}
window.ingestFile = ingestFile;

window.handleFileUpload = function(event) {
    if (!state.isAdmin) return;
    const uploadedFiles = Array.from(event.target.files || []);
    if (!uploadedFiles.length) return;
    uploadedFiles.forEach(file => ingestFile(file));
    event.target.value = '';
    renderUploadPanel();
    renderAdminWorkspace();
};

// Drag & Drop Support on Dropzone
const dropzone = document.getElementById('admin-dropzone');
if (dropzone) {
    ['dragenter', 'dragover'].forEach(evt => {
        dropzone.addEventListener(evt, (e) => {
            e.preventDefault();
            dropzone.classList.add('border-corc-amber', 'bg-amber-500/10');
        });
    });
    ['dragleave', 'drop'].forEach(evt => {
        dropzone.addEventListener(evt, (e) => {
            e.preventDefault();
            dropzone.classList.remove('border-corc-amber', 'bg-amber-500/10');
        });
    });
    dropzone.addEventListener('drop', (e) => {
        if (!state.isAdmin) return;
        const dtFiles = e.dataTransfer.files;
        if (dtFiles.length) handleFileUpload({ target: { files: dtFiles } });
    });
}

window.openFileViewer = async function(fileId) {
    const file = state.files.find(f => f.id === fileId);
    if (!file) return;

    const style = getFileStyle(file.name, file.type);
    document.getElementById('viewer-file-name').textContent = file.name;
    document.getElementById('viewer-file-meta').textContent = `${style.ext} • ${file.size} • ${file.date}`;
    document.getElementById('viewer-file-icon').className = `w-10 h-10 rounded-xl ${style.bg} ${style.text} flex items-center justify-center text-lg shrink-0`;
    document.getElementById('viewer-file-icon').innerHTML = `<i class="fa-solid ${style.icon}"></i>`;

    const dlBtn = document.getElementById('viewer-download-btn');
    if (file.objectUrl) {
        dlBtn.href = file.objectUrl;
        dlBtn.download = file.name;
    } else {
        const blob = new Blob([file.content || ''], { type: 'text/plain;charset=utf-8' });
        dlBtn.href = URL.createObjectURL(blob);
        dlBtn.download = file.name;
    }

    const area = document.getElementById('viewer-content-area');
    area.innerHTML = `<div class="text-center text-slate-400"><i class="fa-solid fa-spinner fa-spin text-3xl text-corc-blue mb-2"></i><p class="text-xs font-bold">جاري تحميل المستند للعرض...</p></div>`;
    openModal('viewer-modal');

    try {
        await prepareFileForViewer(file);
    } catch (err) {
        console.error(err);
        area.innerHTML = `<div class="text-center p-6"><p class="text-sm font-bold text-red-600">تعذر تحميل محتوى الملف من Firebase</p></div>`;
        return;
    }
    if (file.objectUrl) {
        dlBtn.href = file.objectUrl;
        dlBtn.download = file.name;
    }

    const ext = file.name.split('.').pop().toLowerCase();

    // 1. Native PDF Rendering
    if (ext === 'pdf' && file.objectUrl) {
        area.innerHTML = `<iframe src="${file.objectUrl}" class="w-full h-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white"></iframe>`;
        return;
    }

    // 2. Image Rendering
    if (['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ext) && file.objectUrl) {
        area.innerHTML = `<img src="${file.objectUrl}" alt="${file.name}" class="max-w-full max-h-full rounded-2xl shadow-lg object-contain">`;
        return;
    }

    // 3. Word (.docx) Rendering via Mammoth.js
    if (ext === 'docx' && file.fileBlob && window.mammoth) {
        try {
            const arrayBuffer = await file.fileBlob.arrayBuffer();
            const result = await window.mammoth.convertToHtml({ arrayBuffer });
            area.innerHTML = `
                <div class="w-full h-full overflow-y-auto bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 p-6 sm:p-10 rounded-2xl shadow-inner border border-slate-200 dark:border-slate-800 docx-preview-content">
                    ${result.value || '<p>تمت قراءة ملف Word بنجاح.</p>'}
                </div>
            `;
            return;
        } catch (err) {
            console.warn('Mammoth parse fallback:', err);
        }
    }

    // 3b. Excel (.xlsx / .xls) Rendering as a spreadsheet grid via SheetJS
    if ((ext === 'xlsx' || ext === 'xls') && file.fileBlob) {
        try {
            await renderExcelInViewer(file, area);
            return;
        } catch (err) {
            console.warn('Excel render failed:', err);
            area.innerHTML = `<div class="text-center p-6"><p class="text-sm font-bold text-red-600">تعذر عرض ملف Excel — يمكنك تحميله وفتحه في Excel</p></div>`;
            return;
        }
    }

    // 3c. PowerPoint (.pptx) Rendering — slides shown like PowerPoint (pptx-preview)
    if (['pptx', 'ppsx'].includes(ext) && file.fileBlob) {
        try {
            await renderPptxInViewer(file, area);
            return;
        } catch (err) {
            console.warn('PPTX render failed:', err);
            area.innerHTML = `<div class="text-center p-6"><p class="text-sm font-bold text-red-600">تعذر عرض العرض التقديمي — يمكنك تحميله وفتحه في PowerPoint</p></div>`;
            return;
        }
    }
    if (['ppt', 'pps'].includes(ext)) {
        area.innerHTML = `<div class="text-center p-6 max-w-sm"><i class="fa-solid fa-file-powerpoint text-4xl text-orange-500 mb-3"></i><p class="text-sm font-bold text-slate-700 dark:text-slate-200">صيغة PowerPoint القديمة (.ppt) لا يمكن عرضها داخل المتصفح</p><p class="text-xs text-slate-500 mt-1">حمّل الملف وافتحه في PowerPoint، أو احفظه بصيغة .pptx وارفعه من جديد للعرض هنا.</p></div>`;
        return;
    }

    // 4. Plain Text / CSV / Markdown or Sample Document Rendering
    if (file.content) {
        area.innerHTML = `
            <div class="w-full h-full overflow-y-auto bg-white dark:bg-slate-900 p-6 sm:p-8 rounded-2xl shadow-inner border border-slate-200 dark:border-slate-800">
                <pre class="whitespace-pre-wrap font-arabic text-sm sm:text-base leading-relaxed text-slate-800 dark:text-slate-200">${file.content}</pre>
            </div>
        `;
    } else if (file.fileBlob) {
        const reader = new FileReader();
        reader.onload = (e) => {
            area.innerHTML = `
                <div class="w-full h-full overflow-y-auto bg-white dark:bg-slate-900 p-6 sm:p-8 rounded-2xl shadow-inner border border-slate-200 dark:border-slate-800">
                    <pre class="whitespace-pre-wrap text-sm leading-relaxed text-slate-800 dark:text-slate-200">${e.target.result}</pre>
                </div>
            `;
        };
        reader.readAsText(file.fileBlob);
    }
};

// ---------- عرض ملفات Excel بشكل جدول (SheetJS يتحمّل عند أول فتح فقط) ----------
const SHEETJS_URL = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
let sheetJsPromise = null;
function loadSheetJS() {
    if (window.XLSX) return Promise.resolve(window.XLSX);
    if (!sheetJsPromise) sheetJsPromise = new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = SHEETJS_URL;
        s.onload = () => window.XLSX ? resolve(window.XLSX) : reject(new Error('XLSX missing'));
        s.onerror = () => { sheetJsPromise = null; reject(new Error('SheetJS failed to load')); };
        document.head.appendChild(s);
    });
    return sheetJsPromise;
}

function xlColName(i) { let s = ''; for (i++; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s; return s; }

const XL_MAX_ROWS = 2000, XL_MAX_COLS = 60;
function buildSheetTable(XLSX, ws) {
    const rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: '', blankrows: true });
    if (!rows.length) return '<div class="p-6 text-sm font-bold text-slate-500">الورقة فارغة</div>';
    const total = rows.length;
    const shown = rows.slice(0, XL_MAX_ROWS);
    const cols = Math.min(XL_MAX_COLS, Math.max(1, ...shown.map(r => r.length)));
    let h = '<table class="xl-grid"><thead><tr><th class="xl-corner"></th>';
    for (let c = 0; c < cols; c++) h += `<th class="xl-colh">${xlColName(c)}</th>`;
    h += '</tr></thead><tbody>';
    shown.forEach((r, i) => {
        h += `<tr><th class="xl-rowh">${i + 1}</th>`;
        for (let c = 0; c < cols; c++) h += `<td dir="auto">${esc(r[c] == null ? '' : String(r[c]))}</td>`;
        h += '</tr>';
    });
    h += '</tbody></table>';
    if (total > XL_MAX_ROWS) h += `<div class="p-3 text-xs font-bold text-amber-600">تم عرض أول ${XL_MAX_ROWS} صف من ${total} — حمّل الملف لرؤية الباقي</div>`;
    return h;
}

async function renderExcelInViewer(file, area) {
    const [XLSX, buf] = await Promise.all([loadSheetJS(), file.fileBlob.arrayBuffer()]);
    const wb = XLSX.read(buf, { type: 'array', cellDates: true });
    const names = wb.SheetNames;
    if (!names.length) throw new Error('no sheets');
    area.innerHTML = `
        <div class="w-full h-full flex flex-col bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden" dir="ltr">
            <div id="xl-scroll" class="flex-1 overflow-auto"></div>
            <div id="xl-tabs" class="flex gap-1 px-2 py-1.5 border-t border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 overflow-x-auto shrink-0"></div>
        </div>`;
    const scroll = area.querySelector('#xl-scroll'), tabs = area.querySelector('#xl-tabs');
    const show = (idx) => {
        scroll.innerHTML = buildSheetTable(XLSX, wb.Sheets[names[idx]]);
        scroll.scrollTo(0, 0);
        [...tabs.children].forEach((b, i) => b.classList.toggle('xl-tab-active', i === idx));
    };
    names.forEach((n, i) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'xl-tab';
        b.textContent = n;
        b.onclick = () => show(i);
        tabs.appendChild(b);
    });
    show(0);
}

// ---------- عرض PowerPoint (pptx-preview يتحمّل عند أول فتح فقط) ----------
const PPTX_URLS = [
    'https://cdn.jsdelivr.net/npm/pptx-preview@1.0.5/dist/pptx-preview.umd.js',
    'https://cdn.jsdelivr.net/npm/pptx-preview/dist/pptx-preview.umd.js',
    'https://unpkg.com/pptx-preview/dist/pptx-preview.umd.js'
];
let pptxLibPromise = null;
function loadPptxLib() {
    if (window.pptxPreview) return Promise.resolve(window.pptxPreview);
    if (!pptxLibPromise) pptxLibPromise = (async () => {
        for (const url of PPTX_URLS) {
            try {
                await new Promise((res, rej) => {
                    const s = document.createElement('script');
                    s.src = url; s.onload = res; s.onerror = () => { s.remove(); rej(new Error('load failed')); };
                    document.head.appendChild(s);
                });
                if (window.pptxPreview && window.pptxPreview.init) return window.pptxPreview;
            } catch (_) { /* جرّب المصدر التالي */ }
        }
        pptxLibPromise = null;
        throw new Error('pptx-preview unavailable');
    })();
    return pptxLibPromise;
}

async function renderPptxInViewer(file, area) {
    const [lib, buf] = await Promise.all([loadPptxLib(), file.fileBlob.arrayBuffer()]);
    area.innerHTML = `<div id="pptx-scroll" class="w-full h-full overflow-auto rounded-2xl bg-slate-200 dark:bg-slate-800 border border-slate-200 dark:border-slate-800 p-3 sm:p-5" dir="ltr"><div id="pptx-host" class="pptx-host"></div></div>`;
    const scroll = area.querySelector('#pptx-scroll'), host = area.querySelector('#pptx-host');
    const width = Math.max(320, Math.min(1100, scroll.clientWidth - 40));
    const viewer = lib.init(host, { width, height: Math.round(width * 9 / 16) });
    await viewer.preview(buf);
}

window.closeViewerModal = () => closeModal('viewer-modal');
