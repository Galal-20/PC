"use strict";

// -----------------------------------------------------------------
// 9. HIERARCHICAL TREE ARCHIVE ENGINE (PUBLIC & ADMIN RENDERERS)
// -----------------------------------------------------------------
function getFolderName(folder) {
    return state.lang === 'ar' ? folder.nameAr : (folder.nameEn || folder.nameAr);
}

function buildTreeDOM(containerId, allowAdminActions) {
    const container = document.getElementById(containerId);
    if (!container) return;
    const searchInput = document.getElementById('archive-search');
    const searchQuery = (!allowAdminActions && searchInput) ? searchInput.value.trim().toLowerCase() : '';
    container.innerHTML = '';

    document.getElementById('stat-folders-count').textContent = state.folders.length;
    document.getElementById('stat-files-count').textContent = state.files.length;

    function buildBranch(parentId) {
        const children = state.folders.filter(f => f.parentId === parentId);
        if (!children.length) return null;

        const ul = document.createElement('div');
        ul.className = parentId ? 'tree-children space-y-1 mt-1' : 'space-y-1.5';

        children.forEach(folder => {
            const folderName = getFolderName(folder);
            const subFolders = state.folders.filter(f => f.parentId === folder.id);
            const folderFiles = state.files.filter(file => file.folderId === folder.id);
            const isExpanded = state.expandedFolders.has(folder.id) || searchQuery.length > 0;
            const isSelected = state.selectedFolderId === folder.id;

            const matchesSearch = !searchQuery ||
                folderName.toLowerCase().includes(searchQuery) ||
                folderFiles.some(f => f.name.toLowerCase().includes(searchQuery));

            if (!matchesSearch && subFolders.length === 0) return;

            const nodeWrapper = document.createElement('div');
            nodeWrapper.className = 'animate-fade-in';

            const row = document.createElement('div');
            row.className = `group flex items-center justify-between gap-3 px-5 py-3.5 rounded-2xl cursor-pointer transition-all ${
                isSelected
                    ? 'bg-[#0a44a8] text-white shadow-lg shadow-blue-700/25'
                    : 'hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200'
            }`;

            row.onclick = (e) => {
                e.stopPropagation();
                state.selectedFolderId = folder.id;
                if (subFolders.length > 0) {
                    if (state.expandedFolders.has(folder.id)) state.expandedFolders.delete(folder.id);
                    else state.expandedFolders.add(folder.id);
                }
                if (allowAdminActions) {
                    renderAdminArchiveTree();
                    renderAdminFolderContents();
                } else {
                    renderPublicArchiveTree();
                    renderPublicFolderContents();
                }
            };

            const leftPart = document.createElement('div');
            leftPart.className = 'flex items-center gap-3 min-w-0 flex-1';

            const chevronIcon = subFolders.length > 0
                ? `<i class="fa-solid fa-chevron-${isExpanded ? 'down' : (state.lang === 'ar' ? 'left' : 'right')}"></i>`
                : '';

            const folderIcon = isExpanded && subFolders.length > 0 ? 'fa-folder-open' : 'fa-folder';
            const iconColor = isSelected ? 'text-amber-400' : 'text-amber-500';

            leftPart.innerHTML = `
                <i class="fa-solid ${folderIcon} ${iconColor} text-xl shrink-0"></i>
                <span class="text-sm sm:text-base font-extrabold truncate">${folderName}</span>
                <span class="shrink-0 min-w-[1.5rem] h-6 px-1.5 inline-flex items-center justify-center rounded-full text-[11px] font-bold ${isSelected ? 'bg-white/25 text-white' : 'bg-slate-200/80 dark:bg-slate-700 text-slate-600 dark:text-slate-300'}">${folderFiles.length}</span>
            `;

            row.appendChild(leftPart);

            if (allowAdminActions) {
                const actions = document.createElement('div');
                actions.className = 'flex items-center gap-1';
                actions.innerHTML = `
                    <button onclick="event.stopPropagation(); promptCreateFolder('${folder.id}')" title="إضافة مجلد فرعي" class="p-1.5 rounded-lg hover:bg-black/20 text-xs">
                        <i class="fa-solid fa-folder-plus"></i>
                    </button>
                    <button onclick="event.stopPropagation(); promptRenameFolder('${folder.id}')" title="تعديل الاسم" class="p-1.5 rounded-lg hover:bg-black/20 text-xs">
                        <i class="fa-solid fa-pen"></i>
                    </button>
                    <button onclick="event.stopPropagation(); deleteFolder('${folder.id}')" title="حذف المجلد" class="p-1.5 rounded-lg hover:bg-red-500 text-xs">
                        <i class="fa-solid fa-trash"></i>
                    </button>
                `;
                row.appendChild(actions);
            }

            if (subFolders.length > 0) {
                const chev = document.createElement('span');
                chev.className = 'shrink-0 w-5 text-center text-xs opacity-60';
                chev.innerHTML = chevronIcon;
                row.appendChild(chev);
            }

            nodeWrapper.appendChild(row);

            if (isExpanded && subFolders.length > 0) {
                const childBranch = buildBranch(folder.id);
                if (childBranch) nodeWrapper.appendChild(childBranch);
            }

            ul.appendChild(nodeWrapper);
        });

        return ul;
    }

    const treeRoot = buildBranch(null);
    if (treeRoot) container.appendChild(treeRoot);
}

function buildFolderContentsDOM(gridId, titleId, breadcrumbId, allowAdminActions) {
    const grid = document.getElementById(gridId);
    const titleEl = document.getElementById(titleId);
    const breadcrumbEl = document.getElementById(breadcrumbId);
    if (!grid || !titleEl || !breadcrumbEl) return;

    const searchInput = document.getElementById('archive-search');
    const searchQuery = (!allowAdminActions && searchInput) ? searchInput.value.trim().toLowerCase() : '';

    if (!state.folders.find(f => f.id === state.selectedFolderId) && state.folders.length > 0) {
        state.selectedFolderId = state.folders[0].id;
    }

    const currentFolder = state.folders.find(f => f.id === state.selectedFolderId);
    titleEl.textContent = currentFolder ? getFolderName(currentFolder) : i18n[state.lang].allFilesTitle;

    const trail = [];
    let ptr = currentFolder;
    while (ptr) {
        trail.unshift(getFolderName(ptr));
        ptr = state.folders.find(f => f.id === ptr.parentId);
    }
    breadcrumbEl.innerHTML = `<i class="fa-solid fa-sitemap"></i> <span>CORC HSE</span> ${trail.map(t => `<i class="fa-solid fa-angle-${state.lang === 'ar' ? 'left' : 'right'} text-[10px] opacity-60"></i> <span>${t}</span>`).join(' ')}`;

    let visibleFiles = searchQuery
        ? state.files.filter(f => f.name.toLowerCase().includes(searchQuery))
        : state.files.filter(f => f.folderId === state.selectedFolderId);

    const visibleSubfolders = searchQuery ? [] : state.folders.filter(f => f.parentId === state.selectedFolderId);

    grid.innerHTML = '';

    if (visibleSubfolders.length === 0 && visibleFiles.length === 0) {
        grid.innerHTML = `
            <div class="col-span-full flex flex-col items-center justify-center py-16 text-center text-slate-400">
                <div class="w-16 h-16 rounded-3xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-2xl mb-3">
                    <i class="fa-regular fa-folder-open"></i>
                </div>
                <p class="font-bold text-sm">${i18n[state.lang].emptyFolder}</p>
            </div>
        `;
        return;
    }

    visibleSubfolders.forEach(sub => {
        const card = document.createElement('div');
        card.className = 'p-4 rounded-2xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200/80 dark:border-amber-800/40 hover:shadow-md cursor-pointer transition-all flex items-center justify-between gap-3 group';
        card.onclick = () => {
            state.expandedFolders.add(sub.parentId);
            state.selectedFolderId = sub.id;
            if (allowAdminActions) {
                renderAdminArchiveTree();
                renderAdminFolderContents();
            } else {
                renderPublicArchiveTree();
                renderPublicFolderContents();
            }
        };
        card.innerHTML = `
            <div class="flex items-center gap-3 min-w-0">
                <div class="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-600 dark:text-amber-400 flex items-center justify-center text-lg shrink-0 group-hover:scale-110 transition-transform">
                    <i class="fa-solid fa-folder"></i>
                </div>
                <div class="min-w-0">
                    <h4 class="font-bold text-sm text-slate-900 dark:text-white truncate">${getFolderName(sub)}</h4>
                    <span class="text-[11px] text-amber-700 dark:text-amber-400 font-semibold">${state.lang === 'ar' ? 'مجلد فرعي' : 'Subfolder'}</span>
                </div>
            </div>
            <i class="fa-solid fa-arrow-${state.lang === 'ar' ? 'left' : 'right'} text-amber-500 text-xs"></i>
        `;
        grid.appendChild(card);
    });

    visibleFiles.forEach(file => {
        const badge = getFileStyle(file.name, file.type);
        const card = document.createElement('div');
        card.className = 'px-4 py-4 rounded-2xl bg-[#f5f8fb] dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700 hover:border-corc-blue dark:hover:border-sky-500 hover:shadow-lg transition-all flex items-center justify-between gap-3 group cursor-pointer';
        card.onclick = () => openFileViewer(file.id);

        card.innerHTML = `
            <div class="flex items-center gap-3 min-w-0 flex-1">
                <div class="w-14 h-14 rounded-xl ${badge.bg} ${badge.text} flex items-center justify-center text-2xl shrink-0 group-hover:scale-105 transition-transform">
                    <i class="fa-solid ${badge.icon}"></i>
                </div>
                <div class="min-w-0">
                    <h4 class="font-extrabold text-sm sm:text-base text-slate-900 dark:text-white truncate group-hover:text-corc-blue dark:group-hover:text-sky-400 transition-colors">${file.name}</h4>
                    <div class="flex items-center gap-2 text-xs text-slate-500 mt-1">
                        <span class="font-bold uppercase text-slate-600 dark:text-slate-300">${badge.ext}</span>
                        <span class="w-1 h-1 bg-slate-400 inline-block"></span>
                        <span>${file.size}</span>
                        <span class="w-1 h-1 bg-slate-400 inline-block"></span>
                        <span>${file.date}</span>
                    </div>
                </div>
            </div>
            <div class="flex items-center gap-1 shrink-0">
                <button onclick="event.stopPropagation(); openFileViewer('${file.id}')" title="قراءة وعرض الملف" class="w-11 h-11 flex items-center justify-center rounded-xl bg-white dark:bg-slate-700 text-corc-blue dark:text-sky-400 hover:bg-corc-blue hover:text-white transition text-sm shadow-sm">
                    <i class="fa-solid fa-eye"></i>
                </button>
                ${allowAdminActions ? `
                    <button onclick="event.stopPropagation(); promptRenameFile('${file.id}')" title="تعديل اسم الملف" class="p-2 rounded-xl bg-white dark:bg-slate-700 text-amber-600 hover:bg-amber-500 hover:text-white transition text-xs shadow-sm">
                        <i class="fa-solid fa-pen"></i>
                    </button>
                    <button onclick="event.stopPropagation(); deleteFile('${file.id}')" title="حذف الملف" class="p-2 rounded-xl bg-white dark:bg-slate-700 text-red-600 hover:bg-red-600 hover:text-white transition text-xs shadow-sm">
                        <i class="fa-solid fa-trash"></i>
                    </button>
                ` : ''}
            </div>
        `;
        grid.appendChild(card);
    });
}

window.renderPublicArchiveTree = () => buildTreeDOM('folder-tree-container', false);
window.renderPublicFolderContents = () => buildFolderContentsDOM('folder-contents-grid', 'active-folder-title', 'active-folder-breadcrumb', false);
window.renderAdminArchiveTree = () => buildTreeDOM('admin-folder-tree-container', true);
window.renderAdminFolderContents = () => buildFolderContentsDOM('admin-folder-contents-grid', 'admin-active-folder-title', 'admin-active-breadcrumb', true);
window.renderArchiveTree = () => {
    renderPublicArchiveTree();
    if (state.isAdmin) renderAdminArchiveTree();
};

window.expandCollapseAll = function(expand) {
    if (expand) {
        state.folders.forEach(f => state.expandedFolders.add(f.id));
    } else {
        state.expandedFolders.clear();
    }
    renderPublicArchiveTree();
    if (state.isAdmin) renderAdminArchiveTree();
};
