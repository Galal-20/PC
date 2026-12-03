"use strict";

// -----------------------------------------------------------------
// 11. FILE UPLOAD & IN-BROWSER DOCUMENT READER (PDF, DOCX, IMG, TXT)
// -----------------------------------------------------------------
window.handleFileUpload = function(event) {
    if (!state.isAdmin) return;
    const uploadedFiles = Array.from(event.target.files || []);
    if (!uploadedFiles.length) return;

    uploadedFiles.forEach(file => {
        if (file.size > 8 * 1024 * 1024) {
            showToast(`الملف ${file.name} أكبر من 8MB — الحد الأقصى المدعوم حالياً 8MB`, 'error');
            return;
        }
        const sizeKB = Math.max(1, Math.round(file.size / 1024));
        const formattedSize = sizeKB > 1024 ? `${(sizeKB / 1024).toFixed(1)} MB` : `${sizeKB} KB`;
        const objectUrl = URL.createObjectURL(file);

        const newFileObj = {
            id: 'doc-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
            folderId: state.selectedFolderId || state.folders[0]?.id,
            name: file.name,
            type: file.type,
            size: formattedSize,
            date: new Date().toISOString().split('T')[0],
            fileBlob: file,
            objectUrl: objectUrl,
            _pending: true
        };

        state.files.unshift(newFileObj);

        // قراءة المحتوى ثم رفعه لـ Firebase (كان ناقص تماماً: الملفات ما كانتش بتترفع للسحابة)
        const fr = new FileReader();
        fr.onload = () => { newFileObj.dataUrl = fr.result; syncFileToCloud(newFileObj); };
        fr.onerror = () => showToast('تعذر قراءة الملف ' + file.name, 'error');
        fr.readAsDataURL(file);
    });

    event.target.value = '';
    renderAdminWorkspace();
    showToast(state.lang === 'ar' ? `تم رفع ${uploadedFiles.length} ملف بنجاح` : `Uploaded ${uploadedFiles.length} file(s)`, 'success');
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
    // الزرار يفضل معطّل لحد ما الملف الحقيقي يوصل (كان بيحمّل ملف فاضي بنفس الاسم أثناء التحميل)
    const setDownloadReady = (href) => {
        dlBtn.href = href;
        dlBtn.download = file.name;
        dlBtn.classList.remove('opacity-50', 'pointer-events-none');
    };
    const setDownloadBusy = () => {
        dlBtn.removeAttribute('href');
        dlBtn.classList.add('opacity-50', 'pointer-events-none');
    };
    if (file.objectUrl) {
        setDownloadReady(file.objectUrl);
    } else if (file.content) {
        setDownloadReady(URL.createObjectURL(new Blob([file.content], { type: 'text/plain;charset=utf-8' })));
    } else {
        setDownloadBusy();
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
    if (file.objectUrl) setDownloadReady(file.objectUrl);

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

window.closeViewerModal = () => closeModal('viewer-modal');
