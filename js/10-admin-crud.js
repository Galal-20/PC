"use strict";

// -----------------------------------------------------------------
// 10. ADMIN FOLDER & FILE CRUD OPERATIONS
// -----------------------------------------------------------------
window.promptCreateFolder = function(parentId) {
    if (!state.isAdmin) return;
    document.getElementById('input-modal-title').textContent = state.lang === 'ar' ? 'إنشاء مجلد جديد' : 'Create New Folder';
    document.getElementById('modal-input-ar').value = '';
    document.getElementById('modal-input-en').value = '';
    document.getElementById('modal-input-en-wrapper').classList.remove('hidden');

    document.getElementById('input-modal-confirm').onclick = () => {
        const nameAr = document.getElementById('modal-input-ar').value.trim();
        const nameEn = document.getElementById('modal-input-en').value.trim();
        if (!nameAr) return;

        const newFolder = {
            id: 'f-' + Date.now(),
            parentId: parentId,
            nameAr: nameAr,
            nameEn: nameEn || nameAr
        };
        state.folders.push(newFolder);
        if (parentId) state.expandedFolders.add(parentId);
        state.selectedFolderId = newFolder.id;
        syncFolderToCloud(newFolder);
        closeModal('input-modal');
        renderAdminWorkspace();
        showToast(state.lang === 'ar' ? 'تم إنشاء المجلد بنجاح' : 'Folder created successfully');
    };
    openModal('input-modal');
};

window.promptRenameFolder = function(folderId) {
    if (!state.isAdmin) return;
    const folder = state.folders.find(f => f.id === folderId);
    if (!folder) return;

    document.getElementById('input-modal-title').textContent = state.lang === 'ar' ? 'تعديل اسم المجلد' : 'Rename Folder';
    document.getElementById('modal-input-ar').value = folder.nameAr;
    document.getElementById('modal-input-en').value = folder.nameEn || '';
    document.getElementById('modal-input-en-wrapper').classList.remove('hidden');

    document.getElementById('input-modal-confirm').onclick = () => {
        const nameAr = document.getElementById('modal-input-ar').value.trim();
        const nameEn = document.getElementById('modal-input-en').value.trim();
        if (!nameAr) return;

        folder.nameAr = nameAr;
        folder.nameEn = nameEn || nameAr;
        syncFolderToCloud(folder);
        closeModal('input-modal');
        renderAdminWorkspace();
        showToast(state.lang === 'ar' ? 'تم تعديل اسم المجلد' : 'Folder renamed');
    };
    openModal('input-modal');
};

window.deleteFolder = function(folderId) {
    if (!state.isAdmin) return;
    const toDelete = new Set([folderId]);
    let added = true;
    while (added) {
        added = false;
        state.folders.forEach(f => {
            if (toDelete.has(f.parentId) && !toDelete.has(f.id)) {
                toDelete.add(f.id);
                added = true;
            }
        });
    }
    state.folders = state.folders.filter(f => !toDelete.has(f.id));
    const removedFiles = state.files.filter(file => toDelete.has(file.folderId));
    state.files = state.files.filter(file => !toDelete.has(file.folderId));
    toDelete.forEach(id => deleteFolderFromCloud(id));
    removedFiles.forEach(f => deleteFileFromCloud(f.id));

    if (toDelete.has(state.selectedFolderId)) {
        state.selectedFolderId = state.folders[0]?.id || null;
    }
    renderAdminWorkspace();
    showToast(state.lang === 'ar' ? 'تم حذف المجلد ومحتوياته' : 'Folder deleted', 'info');
};

window.promptRenameFile = function(fileId) {
    if (!state.isAdmin) return;
    const file = state.files.find(f => f.id === fileId);
    if (!file) return;

    document.getElementById('input-modal-title').textContent = state.lang === 'ar' ? 'تعديل اسم الملف' : 'Rename File';
    document.getElementById('modal-input-ar').value = file.name;
    document.getElementById('modal-input-en-wrapper').classList.add('hidden');

    document.getElementById('input-modal-confirm').onclick = () => {
        const newName = document.getElementById('modal-input-ar').value.trim();
        if (!newName) return;
        file.name = newName;
        renameFileInCloud(file);
        closeModal('input-modal');
        renderAdminWorkspace();
        showToast(state.lang === 'ar' ? 'تم تعديل اسم الملف' : 'File renamed');
    };
    openModal('input-modal');
};

window.deleteFile = function(fileId) {
    if (!state.isAdmin) return;
    state.files = state.files.filter(f => f.id !== fileId);
    deleteFileFromCloud(fileId);
    renderAdminWorkspace();
    showToast(state.lang === 'ar' ? 'تم حذف الملف من الأرشيف' : 'File deleted', 'info');
};
