"use strict";

// -----------------------------------------------------------------
// 5. FIREBASE CLOUD SYNC ENGINE (CONFIGURABLE BY ADMIN)
// -----------------------------------------------------------------
let db = null;
let auth = null;
let currentUser = null;
let cloudUnsubs = [];
const appId = typeof __app_id !== 'undefined' ? __app_id : 'corc-hse-portal';
const CLOUD_BASE = () => ['artifacts', appId, 'public', 'data'];
const FILE_CHUNK_SIZE = 700000; // أقل بكثير من حد Firestore (1MiB للمستند الواحد)

const DEFAULT_CORC_FIREBASE_CONFIG = {
    apiKey: "AIzaSyAyC7NqobPpYWhU6aJJBuUN_o7-yt87cXE",
    authDomain: "corc-hse-tree-archive.firebaseapp.com",
    projectId: "corc-hse-tree-archive",
    storageBucket: "corc-hse-tree-archive.firebasestorage.app",
    messagingSenderId: "282344849789",
    appId: "1:282344849789:web:c67609a535f90031c58c14",
    measurementId: "G-38PTP25GZJ"
};

// ---------- كاش محلي خفيف (بدون محتوى الملفات الثقيل) ----------
function safeLocalSet(key, value) {
    try { localStorage.setItem(key, value); }
    catch (e) { console.warn('Local cache write skipped for', key, e && e.name); }
}

function saveLocalCache() {
    safeLocalSet('corc_hse_folders', JSON.stringify(state.folders));
    safeLocalSet('corc_hse_files', JSON.stringify(state.files.map(f => {
        const c = { ...f };
        delete c.dataUrl; delete c.objectUrl; delete c.fileBlob; delete c._pending;
        return c;
    })));
    safeLocalSet('corc_hse_news', JSON.stringify(state.news));
    safeLocalSet('corc_hse_managers', JSON.stringify(state.managers));
}

function loadLocalCache() {
    try {
        const fo = localStorage.getItem('corc_hse_folders');
        const fi = localStorage.getItem('corc_hse_files');
        const ne = localStorage.getItem('corc_hse_news');
        if (fo) state.folders = JSON.parse(fo);
        if (fi) state.files = JSON.parse(fi);
        if (ne) state.news = JSON.parse(ne);
        const mg = localStorage.getItem('corc_hse_managers');
        if (mg) state.managers = JSON.parse(mg);
        const cb = localStorage.getItem('corc_chatbot_cfg');
        if (cb) state.chatCfg = JSON.parse(cb);
        const ec = localStorage.getItem('corc_emailjs_cfg');
        if (ec) state.emailCfg = { ...state.emailCfg, ...JSON.parse(ec) };
        if (!state.folders.find(f => f.id === state.selectedFolderId)) state.selectedFolderId = state.folders[0]?.id || null;
    } catch (e) { console.warn('Local cache read skipped:', e); }
}

// ---------- حالة الاتصال ورسائل الأخطاء ----------
function setCloudStatus(text, ok) {
    const headerStatus = document.getElementById('firebase-header-status');
    const detailed = document.getElementById('fb-detailed-status');
    if (headerStatus) headerStatus.textContent = text;
    if (detailed) {
        detailed.textContent = text;
        detailed.className = 'text-xs font-bold mt-0.5 ' + (ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400');
    }
}

function explainFirebaseError(err) {
    const c = String((err && (err.code || err.message)) || err || '');
    if (c.includes('operation-not-allowed') || c.includes('admin-restricted-operation'))
        return 'تسجيل الدخول المجهول (Anonymous) غير مفعّل: Firebase Console ← Authentication ← Sign-in method ← فعّل Anonymous';
    if (c.includes('permission-denied'))
        return 'قواعد الأمان رفضت العملية: انسخ Firestore Rules من تبويب Firebase وانشرها (Publish) في Firestore ← Rules';
    if (c.includes('not-found') || c.includes('NOT_FOUND'))
        return 'قاعدة Firestore غير موجودة: Firebase Console ← Firestore Database ← Create database';
    if (c.includes('unavailable') || c.includes('network'))
        return 'تعذر الوصول لخوادم Firebase (مشكلة إنترنت أو حظر)';
    if (c.includes('invalid-argument') || c.includes('exceeds') || c.includes('too large'))
        return 'حجم البيانات أكبر من الحد المسموح في Firestore';
    if (c.includes('resource-exhausted'))
        return 'تم تجاوز حصة Firebase المجانية';
    return 'خطأ Firebase: ' + c;
}

function cloudReady() {
    if (!db || !currentUser) {
        showToast('⚠ غير متصل بـ Firebase — التعديل ظاهر على جهازك فقط ولن يراه باقي المستخدمين', 'error');
        return false;
    }
    return true;
}

async function cloudSet(col, id, data, options) {
    try {
        if (options) await setDoc(doc(db, ...CLOUD_BASE(), col, id), data, options);
        else await setDoc(doc(db, ...CLOUD_BASE(), col, id), data);
        return true;
    } catch (err) {
        console.error('Firestore write error:', err);
        setCloudStatus('● فشل الحفظ السحابي', false);
        showToast('❌ فشل الحفظ في Firebase — ' + explainFirebaseError(err), 'error');
        return false;
    }
}

async function cloudDelete(col, id) {
    try {
        await deleteDoc(doc(db, ...CLOUD_BASE(), col, id));
        return true;
    } catch (err) {
        console.error('Firestore delete error:', err);
        showToast('❌ فشل الحذف من Firebase — ' + explainFirebaseError(err), 'error');
        return false;
    }
}

// ---------- الاتصال والمستمعات اللحظية ----------
async function initFirebase(customConfig = null) {
    try {
        const savedLocal = localStorage.getItem('corc_firebase_config');
        const rawConfig = customConfig
            || (savedLocal ? JSON.parse(savedLocal) : null)
            || DEFAULT_CORC_FIREBASE_CONFIG
            || (typeof __firebase_config !== 'undefined' ? JSON.parse(__firebase_config) : null);

        if (!rawConfig || !rawConfig.apiKey || !rawConfig.projectId) return;

        ['apiKey', 'authDomain', 'projectId', 'storageBucket', 'messagingSenderId', 'appId'].forEach(k => {
            const el = document.getElementById(`fb-${k}`);
            if (el && rawConfig[k]) el.value = rawConfig[k];
        });

        cloudUnsubs.forEach(u => { try { u(); } catch (_) {} });
        cloudUnsubs = [];
        currentUser = null;

        const app = initializeApp(rawConfig, 'corc-hse-' + Date.now());
        auth = getAuth(app);
        db = initializeFirestore(app, { experimentalAutoDetectLongPolling: true });

        try {
            if (typeof __initial_auth_token !== 'undefined' && __initial_auth_token) {
                await signInWithCustomToken(auth, __initial_auth_token);
            } else {
                await signInAnonymously(auth);
            }
            currentUser = auth.currentUser;
        } catch (authErr) {
            console.error('Firebase auth error:', authErr);
            showToast('❌ ' + explainFirebaseError(authErr), 'error');
        }

        if (currentUser) setCloudStatus(`● متصل سحابياً بمشروع: ${rawConfig.projectId}`, true);
        else setCloudStatus('● القراءة فقط — الكتابة غير مسموحة (فعّل Anonymous Auth)', false);

        const seen = {};
        let errShown = false;
        const onErr = (err) => {
            console.error('Firestore listener error:', err);
            if (errShown) return;
            errShown = true;
            setCloudStatus('● خطأ في قراءة البيانات من Firebase', false);
            showToast('❌ ' + explainFirebaseError(err), 'error');
        };

        // أول لقطة فارغة = السحابة جديدة → ارفع البيانات الأولية. بعد كده أي لقطة فاضية تُطبَّق (حذف آخر عنصر يصل)
        const listen = (col, seedFn, applyFn) => {
            const unsub = onSnapshot(collection(db, ...CLOUD_BASE(), col), (snap) => {
                const first = !seen[col];
                seen[col] = true;
                if (snap.empty && first) {
                    if (currentUser) seedFn();
                    return;
                }
                applyFn(snap);
                saveLocalCache();
                updateRouteViews();
            }, onErr);
            cloudUnsubs.push(unsub);
        };

        listen('hse_folders',
            () => state.folders.forEach(f => syncFolderToCloud(f)),
            snap => {
                state.folders = snap.docs.map(d => d.data());
                if (!state.folders.find(f => f.id === state.selectedFolderId)) state.selectedFolderId = state.folders[0]?.id || null;
            });

        listen('hse_files',
            () => state.files.forEach(f => syncFileToCloud(f)),
            snap => {
                const old = new Map(state.files.map(f => [f.id, f]));
                const cloudIds = new Set();
                const merged = snap.docs.map(d => {
                    const x = d.data();
                    cloudIds.add(x.id);
                    const o = old.get(x.id);
                    if (o) {
                        if (!x.dataUrl && o.dataUrl) x.dataUrl = o.dataUrl;
                        if (o.objectUrl) x.objectUrl = o.objectUrl;
                        if (o.fileBlob) x.fileBlob = o.fileBlob;
                    }
                    return x;
                });
                // ملفات لسه بتترفع ومش وصلت للسحابة: ما نخسّرهاش
                state.files.forEach(f => { if (f._pending && !cloudIds.has(f.id)) merged.unshift(f); });
                state.files = merged;
            });

        listen('hse_news',
            () => state.news.forEach(n => syncNewsToCloud(n)),
            snap => {
                state.news = snap.docs.map(d => d.data())
                    .sort((x, y) => String(y.date).localeCompare(String(x.date)) || String(y.id).localeCompare(String(x.id)));
            });

        listen('hse_managers',
            () => state.managers.forEach(m => syncManagerToCloud(m)),
            snap => {
                state.managers = snap.docs.map(d => d.data())
                    .sort((x, y) => String(x.createdAt || '').localeCompare(String(y.createdAt || '')));
            });

        cloudUnsubs.push(onSnapshot(doc(db, ...CLOUD_BASE(), 'hse_settings', 'emailjs'), (snap) => {
            if (snap.exists()) {
                state.emailCfg = { ...state.emailCfg, ...snap.data() };
                try { localStorage.setItem('corc_emailjs_cfg', JSON.stringify(state.emailCfg)); } catch (_) {}
                if (state.isAdmin) renderEmailSettingsForm();
            }
        }, onErr));

        cloudUnsubs.push(onSnapshot(doc(db, ...CLOUD_BASE(), 'hse_settings', 'chatbot'), (snap) => {
            if (snap.exists()) {
                state.chatCfg = snap.data();
                try { localStorage.setItem('corc_chatbot_cfg', JSON.stringify(state.chatCfg)); } catch (_) {}
                if (window.refreshChatFab) refreshChatFab();
                if (state.isAdmin && window.renderChatbotSettingsForm) renderChatbotSettingsForm();
            }
        }, onErr));

        cloudUnsubs.push(onSnapshot(doc(db, ...CLOUD_BASE(), 'hse_settings', 'branding'), (snap) => {
            if (snap.exists() && snap.data().logo) {
                state.companyLogo = snap.data().logo;
                try { localStorage.setItem('corc_company_logo', state.companyLogo); } catch (_) {}
                applyCompanyLogoToDOM();
            }
        }, onErr));
    } catch (e) {
        console.error('Firebase init error:', e);
        setCloudStatus('● فشل تهيئة Firebase', false);
        showToast('❌ ' + explainFirebaseError(e), 'error');
    }
}

// ---------- الكتابة والحذف ----------
async function syncFolderToCloud(folder) {
    saveLocalCache();
    if (!cloudReady()) return false;
    return cloudSet('hse_folders', folder.id, folder);
}

async function deleteFolderFromCloud(folderId) {
    saveLocalCache();
    if (!cloudReady()) return false;
    return cloudDelete('hse_folders', folderId);
}

async function syncNewsToCloud(newsItem) {
    saveLocalCache();
    if (!cloudReady()) return false;
    if (JSON.stringify(newsItem).length > 1000000) {
        showToast('❌ حجم الخبر (الصور) أكبر من حد Firestore', 'error');
        return false;
    }
    return cloudSet('hse_news', newsItem.id, newsItem);
}

async function deleteNewsFromCloud(newsId) {
    saveLocalCache();
    if (!cloudReady()) return false;
    return cloudDelete('hse_news', newsId);
}

async function syncManagerToCloud(mgr) {
    saveLocalCache();
    if (!cloudReady()) return false;
    return cloudSet('hse_managers', mgr.id, mgr);
}

async function deleteManagerFromCloud(id) {
    saveLocalCache();
    if (!cloudReady()) return false;
    return cloudDelete('hse_managers', id);
}

async function syncEmailSettingsToCloud() {
    if (!cloudReady()) return false;
    return cloudSet('hse_settings', 'emailjs', { ...state.emailCfg, updatedAt: new Date().toISOString() });
}

async function syncBrandingToCloud() {
    if (!cloudReady()) return false;
    if (String(state.companyLogo).length > 950000) {
        showToast('❌ صورة الشعار كبيرة جداً', 'error');
        return false;
    }
    return cloudSet('hse_settings', 'branding', { logo: state.companyLogo, updatedAt: new Date().toISOString() });
}

// رفع ملف: المحتوى الصغير داخل المستند، والكبير يتقسم لأجزاء في hse_filechunks
async function syncFileToCloud(file, onProgress) {
    saveLocalCache();
    const report = (frac) => { if (onProgress) { try { onProgress(Math.max(0, Math.min(1, frac))); } catch (_) {} } };
    if (!cloudReady()) return false;
    const meta = { id: file.id, folderId: file.folderId, name: file.name, type: file.type || '', size: file.size || '', date: file.date || '', chunks: 0 };
    if (typeof file.content === 'string') meta.content = file.content;
    const data = file.dataUrl;
    report(0);
    if (typeof data === 'string' && data.length > 0) {
        if (data.length <= FILE_CHUNK_SIZE) {
            meta.dataUrl = data;
        } else {
            const n = Math.ceil(data.length / FILE_CHUNK_SIZE);
            meta.chunks = n;
            // رفع الأجزاء بالتوازي (4 في المرة) مع تحديث نسبة التقدم؛ الملف ما يظهر للباقي إلا بعد اكتمال كل الأجزاء
            let next = 0, done = 0, failed = false;
            const worker = async () => {
                while (!failed) {
                    const i = next++;
                    if (i >= n) return;
                    const ok = await cloudSet('hse_filechunks', `${file.id}__${i}`, {
                        fileId: file.id, index: i, data: data.slice(i * FILE_CHUNK_SIZE, (i + 1) * FILE_CHUNK_SIZE)
                    });
                    if (!ok) { failed = true; return; }
                    done++;
                    report(done / n * 0.97);
                }
            };
            await Promise.all(Array.from({ length: Math.min(4, n) }, worker));
            if (failed) return false;
        }
    }
    const ok = await cloudSet('hse_files', file.id, meta);
    if (ok) {
        file._pending = false;
        report(1);
        setCloudStatus(`● متصل سحابياً بمشروع: ${db.app.options.projectId} — آخر حفظ ناجح ✓`, true);
    }
    return ok;
}

async function renameFileInCloud(file) {
    saveLocalCache();
    if (!cloudReady()) return false;
    return cloudSet('hse_files', file.id, { name: file.name }, { merge: true });
}

async function deleteFileFromCloud(fileId) {
    saveLocalCache();
    if (!cloudReady()) return false;
    try {
        const snap = await getDoc(doc(db, ...CLOUD_BASE(), 'hse_files', fileId));
        const n = snap.exists() ? (snap.data().chunks || 0) : 0;
        for (let i = 0; i < n; i++) await deleteDoc(doc(db, ...CLOUD_BASE(), 'hse_filechunks', `${fileId}__${i}`));
    } catch (err) { console.warn('chunk cleanup:', err); }
    return cloudDelete('hse_files', fileId);
}

// جلب محتوى الملف عند الفتح (لو مش موجود في الذاكرة)
async function ensureFileData(file) {
    if (file.dataUrl || file.objectUrl || file.content || !db) return;
    const snap = await getDoc(doc(db, ...CLOUD_BASE(), 'hse_files', file.id));
    if (!snap.exists()) throw new Error('file not found in cloud');
    const m = snap.data();
    if (m.dataUrl) { file.dataUrl = m.dataUrl; return; }
    let out = '';
    for (let i = 0; i < (m.chunks || 0); i++) {
        const d = await getDoc(doc(db, ...CLOUD_BASE(), 'hse_filechunks', `${file.id}__${i}`));
        if (!d.exists()) throw new Error('missing chunk ' + i);
        out += d.data().data;
    }
    file.dataUrl = out;
}

function dataUrlToBlob(du) {
    const [head, b64] = du.split(',');
    const mime = (head.match(/data:([^;,]+)/) || [])[1] || 'application/octet-stream';
    const bin = atob(b64);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: mime });
}

async function prepareFileForViewer(file) {
    if (file.objectUrl || file.content) return;
    await ensureFileData(file);
    if (file.dataUrl) {
        const blob = dataUrlToBlob(file.dataUrl);
        file.fileBlob = blob;
        file.objectUrl = URL.createObjectURL(blob);
    }
}

// ضغط الصور قبل الرفع حتى لا تتخطى حد 1MB للمستند
function compressImageFile(file, maxDim, quality, forcePng) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = reject;
        reader.onload = () => {
            if (!file.type.startsWith('image/') || file.type === 'image/gif' || file.type === 'image/svg+xml') return resolve(reader.result);
            const img = new Image();
            img.onerror = () => resolve(reader.result);
            img.onload = () => {
                const ratio = Math.min(1, maxDim / Math.max(img.width, img.height));
                const canvas = document.createElement('canvas');
                canvas.width = Math.max(1, Math.round(img.width * ratio));
                canvas.height = Math.max(1, Math.round(img.height * ratio));
                canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
                resolve(forcePng && file.type === 'image/png' ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', quality));
            };
            img.src = reader.result;
        };
        reader.readAsDataURL(file);
    });
}

window.syncAllLocalToFirebase = async function() {
    if (!db || !currentUser) {
        showToast('الكتابة على Firebase غير متاحة حالياً — راجع حالة الاتصال أو فعّل Anonymous Auth', 'error');
        return;
    }
    let allOk = true;
    for (const f of state.folders) allOk = (await syncFolderToCloud(f)) && allOk;
    for (const f of state.files) allOk = (await syncFileToCloud(f)) && allOk;
    for (const n of state.news) allOk = (await syncNewsToCloud(n)) && allOk;
    for (const m of state.managers) allOk = (await syncManagerToCloud(m)) && allOk;
    allOk = (await syncBrandingToCloud()) && allOk;
    if (allOk) showToast('تمت مزامنة كافة المجلدات والملفات والأخبار والشعار مع Firebase بنجاح!', 'success');
};

window.parseQuickFirebaseJson = function() {
    const raw = (document.getElementById('fb-json-quick').value || '').trim();
    if (!raw) return;
    const keys = ['apiKey', 'authDomain', 'projectId', 'storageBucket', 'messagingSenderId', 'appId'];
    const found = {};
    keys.forEach(k => {
        const m = raw.match(new RegExp(`["']?${k}["']?\\s*:\\s*["']([^"']+)["']`));
        if (m && m[1]) found[k] = m[1].trim();
    });
    if (found.apiKey && found.projectId) {
        keys.forEach(k => { const el = document.getElementById(`fb-${k}`); if (el && found[k]) el.value = found[k]; });
        showToast('تم استخراج بيانات Firebase وتعبئة الحقول', 'success');
    } else {
        showToast('لم يتم العثور على apiKey أو projectId داخل النص الملصق', 'error');
    }
};

window.saveDetailedFirebaseConfig = function(e) {
    e.preventDefault();
    const config = {
        apiKey: document.getElementById('fb-apiKey').value.trim(),
        authDomain: document.getElementById('fb-authDomain').value.trim(),
        projectId: document.getElementById('fb-projectId').value.trim(),
        storageBucket: document.getElementById('fb-storageBucket').value.trim(),
        messagingSenderId: document.getElementById('fb-messagingSenderId').value.trim(),
        appId: document.getElementById('fb-appId').value.trim()
    };
    localStorage.setItem('corc_firebase_config', JSON.stringify(config));
    initFirebase(config);
    showToast('تم حفظ وتفعيل إعدادات Firebase بنجاح!', 'success');
};

window.copySecurityRules = function() {
    const code = document.getElementById('firestore-rules-code').textContent;
    const ta = document.createElement('textarea');
    ta.value = code;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
    showToast('تم نسخ قواعد الأمان (Firestore Rules) إلى الحافظة', 'success');
};
