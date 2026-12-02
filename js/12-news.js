"use strict";

// -----------------------------------------------------------------
// 12. NEWS PORTAL & ADMIN NEWS MANAGER
// -----------------------------------------------------------------
window.renderPublicNews = function() {
    const grid = document.getElementById('news-grid');
    if (!grid) return;
    grid.innerHTML = '';

    state.news.forEach(item => {
        const title = state.lang === 'ar' ? item.titleAr : item.titleEn;
        const desc = state.lang === 'ar' ? item.descAr : item.descEn;
        const cat = state.lang === 'ar' ? item.categoryAr : item.categoryEn;

        const card = document.createElement('article');
        card.className = 'bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/80 dark:border-slate-800 overflow-hidden shadow-lg hover:shadow-2xl transition-all duration-300 flex flex-col group';
        card.innerHTML = `
            <div class="relative h-56 overflow-hidden bg-slate-200 dark:bg-slate-800 cursor-pointer" onclick="openNewsDetail('${item.id}')">
                <img src="${item.mainImg}" alt="${title}" onerror="this.src='https://placehold.co/600x400/0056b3/ffffff?text=CORC+HSE'" class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500">
                <div class="absolute top-3 right-3 px-3 py-1 rounded-full bg-corc-navy/85 backdrop-blur-md text-amber-400 text-xs font-bold">
                    ${cat}
                </div>
                ${item.extraImgs && item.extraImgs.length ? `
                    <div class="absolute bottom-3 left-3 px-2.5 py-1 rounded-lg bg-black/65 text-white text-[11px] font-bold flex items-center gap-1">
                        <i class="fa-regular fa-images text-amber-400"></i>
                        <span>+${item.extraImgs.length}</span>
                    </div>
                ` : ''}
            </div>
            <div class="p-6 flex-1 flex flex-col">
                <div class="text-xs font-bold text-slate-400 mb-2 flex items-center gap-1.5">
                    <i class="fa-regular fa-calendar text-corc-blue"></i>
                    <span>${item.date}</span>
                </div>
                <h3 onclick="openNewsDetail('${item.id}')" class="font-extrabold text-base sm:text-lg text-slate-900 dark:text-white mb-2.5 line-clamp-2 cursor-pointer group-hover:text-corc-blue dark:group-hover:text-sky-400 transition-colors">
                    ${title}
                </h3>
                <p class="text-xs sm:text-sm text-slate-600 dark:text-slate-400 line-clamp-3 leading-relaxed mb-5 flex-1">
                    ${desc}
                </p>
                <div class="pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                    <button onclick="openNewsDetail('${item.id}')" class="text-xs sm:text-sm font-extrabold text-corc-blue dark:text-sky-400 hover:underline flex items-center gap-1.5">
                        <span>${i18n[state.lang].readMore}</span>
                        <i class="fa-solid fa-arrow-${state.lang === 'ar' ? 'left' : 'right'} text-xs"></i>
                    </button>
                </div>
            </div>
        `;
        grid.appendChild(card);
    });
};

window.renderAdminNewsList = function() {
    const list = document.getElementById('admin-news-list');
    if (!list) return;
    list.innerHTML = '';

    state.news.forEach(item => {
        const title = state.lang === 'ar' ? item.titleAr : item.titleEn;
        const card = document.createElement('div');
        card.className = 'bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-md flex flex-col';
        card.innerHTML = `
            <div class="relative h-44 bg-slate-800">
                <img src="${item.mainImg}" alt="${title}" onerror="this.src='https://placehold.co/600x400/0056b3/ffffff?text=CORC'" class="w-full h-full object-cover">
                <span class="absolute top-3 right-3 px-2.5 py-1 rounded-full bg-black/70 text-white text-[11px] font-bold">${item.date}</span>
            </div>
            <div class="p-4 flex-1 flex flex-col justify-between gap-3">
                <h4 class="font-extrabold text-sm text-slate-900 dark:text-white line-clamp-2">${title}</h4>
                <div class="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800">
                    <button onclick="openNewsDetail('${item.id}')" class="text-xs font-bold text-corc-blue hover:underline">معاينة الخبر</button>
                    <button onclick="deleteNews('${item.id}')" class="px-3 py-1.5 rounded-xl bg-red-500/10 text-red-600 hover:bg-red-600 hover:text-white text-xs font-bold transition">
                        <i class="fa-solid fa-trash mx-1"></i> حذف
                    </button>
                </div>
            </div>
        `;
        list.appendChild(card);
    });
};

window.openNewsDetail = function(newsId) {
    const item = state.news.find(n => n.id === newsId);
    if (!item) return;

    const mainImgEl = document.getElementById('detail-main-img');
    mainImgEl.src = item.mainImg;
    document.getElementById('detail-date').textContent = item.date;
    document.getElementById('detail-title').textContent = state.lang === 'ar' ? item.titleAr : item.titleEn;
    document.getElementById('detail-body').textContent = state.lang === 'ar' ? item.descAr : item.descEn;

    const galleryWrap = document.getElementById('detail-gallery-wrapper');
    const galleryGrid = document.getElementById('detail-gallery-grid');
    const allPhotos = [item.mainImg, ...(item.extraImgs || [])];

    if (allPhotos.length > 1) {
        galleryWrap.classList.remove('hidden');
        galleryGrid.innerHTML = allPhotos.map(src => `
            <div onclick="document.getElementById('detail-main-img').src='${src}'" class="h-20 rounded-xl overflow-hidden cursor-pointer ring-2 ring-transparent hover:ring-amber-500 transition">
                <img src="${src}" onerror="this.src='https://placehold.co/200x150/0056b3/ffffff?text=CORC'" class="w-full h-full object-cover">
            </div>
        `).join('');
    } else {
        galleryWrap.classList.add('hidden');
    }

    openModal('news-detail-modal');
};

window.openNewNewsModal = function() {
    if (!state.isAdmin) return;
    openModal('news-editor-modal');
};

window.submitNewNews = async function(e) {
    e.preventDefault();
    if (!state.isAdmin) return;

    const mainInput = document.getElementById('news-main-img');
    const extraInput = document.getElementById('news-extra-imgs');

    // الصور تتضغط وتتخزن داخل الخبر نفسه (روابط blob كانت بتموت بعد الريفريش ومش بتتشاف عند الآخرين)
    const mainFile = mainInput.files[0];
    const extraFiles = Array.from(extraInput.files || []);
    let mainImgUrl = 'logo.jpeg';
    let extraImgUrls = [];
    let fits = false;
    const attempts = [[1280, 0.78, 1000, 0.7], [1000, 0.65, 800, 0.6], [800, 0.55, 640, 0.5]];
    for (const [mD, mQ, eD, eQ] of attempts) {
        mainImgUrl = mainFile ? await compressImageFile(mainFile, mD, mQ) : 'logo.jpeg';
        extraImgUrls = await Promise.all(extraFiles.map(f => compressImageFile(f, eD, eQ)));
        if (mainImgUrl.length + extraImgUrls.reduce((t, x) => t + x.length, 0) < 880000) { fits = true; break; }
    }
    if (!fits) {
        showToast('صور الخبر كبيرة جداً حتى بعد الضغط — قلّل عدد الصور الإضافية', 'error');
        return;
    }

    const newArticle = {
        id: 'news-' + Date.now(),
        date: new Date().toISOString().split('T')[0],
        categoryAr: 'أخبار السلامة',
        categoryEn: 'HSE News',
        titleAr: document.getElementById('news-title-ar').value.trim(),
        titleEn: document.getElementById('news-title-en').value.trim(),
        descAr: document.getElementById('news-desc-ar').value.trim(),
        descEn: document.getElementById('news-desc-en').value.trim(),
        mainImg: mainImgUrl,
        extraImgs: extraImgUrls
    };

    state.news.unshift(newArticle);
    syncNewsToCloud(newArticle);
    e.target.reset();
    closeModal('news-editor-modal');
    renderAdminWorkspace();
    showToast(state.lang === 'ar' ? 'تم نشر الخبر بنجاح!' : 'News article published!', 'success');
};

window.deleteNews = function(newsId) {
    if (!state.isAdmin) return;
    state.news = state.news.filter(n => n.id !== newsId);
    deleteNewsFromCloud(newsId);
    renderAdminWorkspace();
    showToast(state.lang === 'ar' ? 'تم حذف الخبر' : 'News article removed', 'info');
};
