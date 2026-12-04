"use strict";

// -----------------------------------------------------------------
// 6. UI NOTIFICATIONS (TOAST), FILE BADGES & MODAL HELPERS
// -----------------------------------------------------------------
function showToast(message, type = 'success') {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const toast = document.createElement('div');
    const colors = {
        success: 'bg-emerald-600 text-white',
        error: 'bg-red-600 text-white',
        info: 'bg-corc-navy text-white border border-blue-500/40'
    };
    const icons = {
        success: 'fa-circle-check',
        error: 'fa-circle-exclamation',
        info: 'fa-circle-info'
    };
    toast.className = `${colors[type] || colors.success} px-4 py-3 rounded-2xl shadow-xl flex items-center gap-2.5 text-xs sm:text-sm font-bold pointer-events-auto animate-slide-up`;
    toast.innerHTML = `<i class="fa-solid ${icons[type] || icons.success} text-base"></i><span>${message}</span>`;
    container.appendChild(toast);
    setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transform = 'translateY(10px)';
        toast.style.transition = 'all 0.3s ease';
        setTimeout(() => toast.remove(), 300);
    }, 3200);
}

function getFileStyle(filename, mimeType = '') {
    const ext = (filename.split('.').pop() || '').toLowerCase();
    if (ext === 'pdf' || mimeType.includes('pdf')) {
        return { ext: 'PDF', icon: 'fa-file-pdf', bg: 'bg-red-500/15', text: 'text-red-600 dark:text-red-400' };
    }
    if (['doc', 'docx'].includes(ext) || mimeType.includes('word')) {
        return { ext: 'WORD', icon: 'fa-file-word', bg: 'bg-blue-500/15', text: 'text-blue-600 dark:text-blue-400' };
    }
    if (['xls', 'xlsx', 'csv'].includes(ext)) {
        return { ext: 'EXCEL', icon: 'fa-file-excel', bg: 'bg-emerald-500/15', text: 'text-emerald-600 dark:text-emerald-400' };
    }
    if (['ppt', 'pptx', 'pps', 'ppsx'].includes(ext) || mimeType.includes('presentation')) {
        return { ext: 'POWERPOINT', icon: 'fa-file-powerpoint', bg: 'bg-orange-500/15', text: 'text-orange-600 dark:text-orange-400' };
    }
    if (['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ext) || mimeType.startsWith('image/')) {
        return { ext: 'IMG', icon: 'fa-file-image', bg: 'bg-purple-500/15', text: 'text-purple-600 dark:text-purple-400' };
    }
    return { ext: ext.toUpperCase() || 'DOC', icon: 'fa-file-lines', bg: 'bg-orange-200/60 dark:bg-orange-500/15', text: 'text-orange-600 dark:text-orange-400' };
}

window.openModal = (id) => document.getElementById(id)?.classList.remove('hidden');
window.closeModal = (id) => document.getElementById(id)?.classList.add('hidden');
