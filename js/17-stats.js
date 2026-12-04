"use strict";

// -----------------------------------------------------------------
// 17. ADMIN STATISTICS: charts (bar / donut / monthly trend), rankings, Excel export
//     "الإدارة" = الموقع/الإدارة التي صدر عنها أو تخصها البلاغ (حقل الموقع في النموذج)
// -----------------------------------------------------------------
const STAT_COLORS = ['#0a44a8', '#f59e0b', '#10b981', '#e11d48', '#8b5cf6', '#06b6d4', '#f97316', '#64748b'];
const C_OBS = '#0a44a8', C_NM = '#e11d48';
const TYPE_LABEL = { observation: 'بطاقة ملاحظة', nearmiss: 'حادث وشيك' };

function cleanSpaces(s) { return String(s || '').trim().replace(/\s+/g, ' '); }
function normKey(s) {
    return cleanSpaces(s).replace(/[\u064B-\u065F\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').toLowerCase();
}
function isoLocal(d) { const p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; }
function pickDisplay(counts) {
    let best = '', n = -1;
    counts.forEach((c, name) => { if (c > n) { n = c; best = name; } });
    return best;
}
function shortLabel(s, n) { s = String(s); return s.length > n ? s.slice(0, n - 1) + '…' : s; }

// ---------- filters ----------
function getStatsFilters() {
    const v = (id, d) => { const el = document.getElementById(id); return el ? el.value : d; };
    return { period: v('st-period', 'all'), from: v('st-from', ''), to: v('st-to', ''), type: v('st-type', 'all') };
}
function periodLabel(f) {
    return ({ all: 'كل الفترات', '30': 'آخر 30 يوم', '90': 'آخر 90 يوم', year: 'السنة الحالية' })[f.period]
        || `من ${f.from || '—'} إلى ${f.to || '—'}`;
}
function statsFilteredReports() {
    const f = getStatsFilters();
    let from = '', to = '';
    if (f.period === '30' || f.period === '90') { const c = new Date(); c.setDate(c.getDate() - Number(f.period)); from = isoLocal(c); }
    else if (f.period === 'year') from = `${new Date().getFullYear()}-01-01`;
    else if (f.period === 'custom') { from = f.from; to = f.to; }
    return state.reports.filter(r => {
        const dt = String(r.date || r.createdAt || '').slice(0, 10);
        if (from && dt < from) return false;
        if (to && dt > to) return false;
        return f.type === 'all' || r.type === f.type;
    });
}
window.onStatsPeriodChange = function() {
    const custom = document.getElementById('st-period').value === 'custom';
    document.getElementById('st-custom-range').classList.toggle('hidden', !custom);
    renderAdminStats();
};

// ---------- compute ----------
// الشخص يُعرَّف بالرقم الوظيفي (لو موجود) وإلا بالاسم؛ والاسم المعروض = اسم أقدم بلاغ لنفس الرقم (من كل البلاغات)
const empIdKey = r => cleanSpaces(r.employeeId).replace(/[\u0660-\u0669]/g, d => d.charCodeAt(0) - 0x660).toLowerCase();
const personKeyOf = r => { const ek = empIdKey(r); return ek ? 'id:' + ek : (normKey(r.name) || '—'); };
function canonicalNamesByEmpId() {
    const first = new Map();
    state.reports.forEach(r => {
        const k = empIdKey(r);
        if (!k || !cleanSpaces(r.name)) return;
        const cur = first.get(k);
        if (!cur || String(r.createdAt || '') < cur.at) first.set(k, { at: String(r.createdAt || ''), name: cleanSpaces(r.name) });
    });
    return first;
}
function computeStats(list) {
    const depts = new Map(), people = new Map(), months = new Map();
    const canon = canonicalNamesByEmpId();
    list.forEach(r => {
        const date = String(r.date || r.createdAt || '').slice(0, 10);
        const isObs = r.type === 'observation';

        const dk = normKey(r.location) || '—';
        const d = depts.get(dk) || { key: dk, names: new Map(), total: 0, obs: 0, nm: 0, last: '' };
        const dn = cleanSpaces(r.location) || '—';
        d.names.set(dn, (d.names.get(dn) || 0) + 1);
        d.total++; isObs ? d.obs++ : d.nm++;
        if (date > d.last) d.last = date;
        depts.set(dk, d);

        const ek = empIdKey(r);
        const pk = personKeyOf(r);
        const p = people.get(pk) || { key: pk, names: new Map(), total: 0, obs: 0, nm: 0, job: '', empId: '', jobDate: '' };
        const pn = (ek && canon.get(ek) && canon.get(ek).name) || cleanSpaces(r.name) || '—';
        p.names.set(pn, (p.names.get(pn) || 0) + 1);
        p.total++; isObs ? p.obs++ : p.nm++;
        if (date >= p.jobDate) { if (r.job) p.job = cleanSpaces(r.job); if (r.employeeId) p.empId = cleanSpaces(r.employeeId); p.jobDate = date; }
        people.set(pk, p);

        const mk = date.slice(0, 7);
        if (mk) {
            const m = months.get(mk) || { key: mk, obs: 0, nm: 0 };
            isObs ? m.obs++ : m.nm++;
            months.set(mk, m);
        }
    });
    const byTotal = (a, b) => (b.total - a.total) || a.name.localeCompare(b.name, 'ar');
    const deptArr = [...depts.values()].map(d => ({ ...d, name: pickDisplay(d.names) })).sort(byTotal);
    const peopleArr = [...people.values()].map(p => ({ ...p, name: pickDisplay(p.names) })).sort(byTotal);
    const obs = list.filter(r => r.type === 'observation').length;
    return { total: list.length, obs, nm: list.length - obs, depts: deptArr, people: peopleArr, months };
}

// ---------- SVG charts ----------
function niceScale(max) {
    const step = max <= 5 ? 1 : Math.ceil(max / 5);
    return { step, tickMax: Math.max(step, Math.ceil(max / step) * step) };
}

function svgStackedBars(rows) {
    const W = 640, rowH = 36, top = 10, bottom = 30, labelW = 190, x0 = W - labelW - 10, plotL = 44;
    const H = top + rows.length * rowH + bottom;
    const { step, tickMax } = niceScale(Math.max(1, ...rows.map(r => r.obs + r.nm)));
    const sc = (x0 - plotL) / tickMax;
    let g = '';
    for (let t = 0; t <= tickMax; t += step) {
        const x = x0 - t * sc;
        g += `<line x1="${x}" x2="${x}" y1="${top}" y2="${H - bottom}" stroke="currentColor" stroke-opacity=".12"/>` +
             `<text x="${x}" y="${H - 10}" text-anchor="middle" font-size="11" fill="currentColor" fill-opacity=".6">${t}</text>`;
    }
    rows.forEach((r, i) => {
        const y = top + i * rowH + 6, h = rowH - 12, cy = top + i * rowH + rowH / 2;
        const wo = r.obs * sc, wn = r.nm * sc, tip = `${r.label}: ${r.obs} ملاحظة / ${r.nm} حادث وشيك (إجمالي ${r.obs + r.nm})`;
        g += `<text x="${W - 4}" y="${cy + 4}" text-anchor="end" font-size="12.5" font-weight="700" fill="currentColor">${esc(shortLabel(r.label, 26))}<title>${esc(tip)}</title></text>`;
        if (r.obs) g += `<rect x="${x0 - wo}" y="${y}" width="${wo}" height="${h}" rx="4" fill="${C_OBS}"><title>${esc(tip)}</title></rect>`;
        if (r.nm) g += `<rect x="${x0 - wo - wn}" y="${y}" width="${wn}" height="${h}" rx="4" fill="${C_NM}"><title>${esc(tip)}</title></rect>`;
        g += `<text x="${x0 - wo - wn - 7}" y="${cy + 4}" text-anchor="end" font-size="12" font-weight="800" fill="currentColor">${r.obs + r.nm}</text>`;
    });
    return `<svg viewBox="0 0 ${W} ${H}" class="w-full h-auto" role="img" aria-label="عدد البلاغات لكل إدارة">${g}</svg>`;
}

function svgDonut(items, total) {
    const R = 62, C = 2 * Math.PI * R;
    let acc = 0, g = '';
    items.forEach(it => {
        const f = it.value / total, dash = f * C;
        g += `<circle cx="100" cy="100" r="${R}" fill="none" stroke="${it.color}" stroke-width="30" stroke-dasharray="${dash} ${C - dash}" stroke-dashoffset="${-acc * C}" transform="rotate(-90 100 100)"><title>${esc(it.label)}: ${it.value} (${(f * 100).toFixed(1)}%)</title></circle>`;
        acc += f;
    });
    return `<svg viewBox="0 0 200 200" class="w-full max-w-[240px] mx-auto h-auto" role="img" aria-label="توزيع البلاغات على الإدارات">
        <circle cx="100" cy="100" r="${R}" fill="none" stroke="currentColor" stroke-opacity=".08" stroke-width="30"/>${g}
        <text x="100" y="102" text-anchor="middle" font-size="30" font-weight="900" fill="currentColor">${total}</text>
        <text x="100" y="122" text-anchor="middle" font-size="11" font-weight="700" fill="currentColor" fill-opacity=".6">بلاغ</text></svg>`;
}

function monthRange(keys) {
    if (!keys.length) return [];
    const sorted = [...keys].sort();
    let [y, m] = sorted[0].split('-').map(Number);
    const [ey, em] = sorted[sorted.length - 1].split('-').map(Number);
    const out = [];
    while (y < ey || (y === ey && m <= em)) { out.push(`${y}-${String(m).padStart(2, '0')}`); if (++m > 12) { m = 1; y++; } }
    return out.slice(-12);
}

function svgColumns(rows) {
    const W = 640, H = 250, padL = 34, padB = 32, padT = 12, plotW = W - padL - 8, plotH = H - padB - padT;
    const { step, tickMax } = niceScale(Math.max(1, ...rows.map(r => r.obs + r.nm)));
    const band = plotW / rows.length, bw = Math.min(42, band * 0.62), sc = plotH / tickMax;
    let g = '';
    for (let t = 0; t <= tickMax; t += step) {
        const y = padT + plotH - t * sc;
        g += `<line x1="${padL}" x2="${W - 8}" y1="${y}" y2="${y}" stroke="currentColor" stroke-opacity=".12"/>` +
             `<text x="${padL - 6}" y="${y + 4}" text-anchor="end" font-size="11" fill="currentColor" fill-opacity=".6">${t}</text>`;
    }
    rows.forEach((r, i) => {
        const cx = padL + band * i + band / 2, x = cx - bw / 2, hn = r.nm * sc, ho = r.obs * sc;
        const tip = `${r.label}: ${r.obs} ملاحظة / ${r.nm} حادث وشيك`;
        if (r.obs) g += `<rect x="${x}" y="${padT + plotH - ho}" width="${bw}" height="${ho}" rx="3" fill="${C_OBS}"><title>${esc(tip)}</title></rect>`;
        if (r.nm) g += `<rect x="${x}" y="${padT + plotH - ho - hn}" width="${bw}" height="${hn}" rx="3" fill="${C_NM}"><title>${esc(tip)}</title></rect>`;
        const tot = r.obs + r.nm;
        if (tot) g += `<text x="${cx}" y="${padT + plotH - ho - hn - 5}" text-anchor="middle" font-size="11.5" font-weight="800" fill="currentColor">${tot}</text>`;
        g += `<text x="${cx}" y="${H - 11}" text-anchor="middle" font-size="11" fill="currentColor" fill-opacity=".7" direction="ltr">${esc(r.label)}</text>`;
    });
    return `<svg viewBox="0 0 ${W} ${H}" class="w-full h-auto" role="img" aria-label="عدد البلاغات شهرياً">${g}</svg>`;
}

// ---------- render ----------
const pct = (n, t) => t ? (n / t * 100).toFixed(1) + '%' : '0%';

function kpiCard(icon, tone, label, value, sub) {
    return `<div class="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-5 shadow-lg flex items-center gap-4">
        <div class="w-12 h-12 rounded-2xl flex items-center justify-center text-xl shrink-0 ${tone}"><i class="fa-solid ${icon}"></i></div>
        <div class="min-w-0"><div class="text-[11px] font-bold text-slate-500">${label}</div>
        <div class="font-black text-slate-900 dark:text-white ${String(value).length > 9 ? 'text-base' : 'text-2xl'} leading-tight break-words">${value}</div>
        ${sub ? `<div class="text-[11px] text-slate-400 mt-0.5">${sub}</div>` : ''}</div></div>`;
}

window.renderAdminStats = function() {
    const panel = document.getElementById('admin-panel-stats');
    if (!panel || panel.classList.contains('hidden')) return;

    const list = statsFilteredReports();
    const st = computeStats(list);
    const content = document.getElementById('st-content');
    document.getElementById('st-empty').classList.toggle('hidden', st.total > 0);
    content.classList.toggle('hidden', st.total === 0);
    if (!st.total) return;

    // KPIs
    const maxD = st.depts[0].total;
    const topNames = st.depts.filter(d => d.total === maxD).map(d => d.name);
    const topLabel = topNames.length > 1 ? `${esc(topNames[0])} +${topNames.length - 1}` : esc(topNames[0]);
    document.getElementById('st-kpis').innerHTML =
        kpiCard('fa-clipboard-list', 'bg-corc-blue/10 text-corc-blue dark:text-sky-400', 'إجمالي البلاغات', st.total, `${st.depts.length} إدارة / موقع`) +
        kpiCard('fa-trophy', 'bg-amber-500/15 text-amber-600', 'أكثر إدارة إبلاغاً', topLabel, `${maxD} بلاغ — ${pct(maxD, st.total)}${topNames.length > 1 ? ' (تعادل)' : ''}`) +
        kpiCard('fa-clipboard-check', 'bg-sky-500/15 text-sky-600', 'بطاقات الملاحظة', st.obs, pct(st.obs, st.total)) +
        kpiCard('fa-triangle-exclamation', 'bg-rose-500/15 text-rose-600', 'الحوادث الوشيكة', st.nm, pct(st.nm, st.total));

    // Bars per department (top 10, remainder grouped)
    let rows = st.depts.map(d => ({ label: d.name, obs: d.obs, nm: d.nm }));
    if (rows.length > 10) {
        const rest = rows.slice(9);
        rows = rows.slice(0, 9).concat([{ label: `أخرى (${rest.length} إدارات)`, obs: rest.reduce((a, r) => a + r.obs, 0), nm: rest.reduce((a, r) => a + r.nm, 0) }]);
    }
    document.getElementById('st-bars').innerHTML = svgStackedBars(rows);

    // Donut
    let items = st.depts.map((d, i) => ({ label: d.name, value: d.total, color: STAT_COLORS[i % 7] }));
    if (items.length > 8) {
        const rest = items.slice(7);
        items = items.slice(0, 7).concat([{ label: `أخرى (${rest.length})`, value: rest.reduce((a, r) => a + r.value, 0), color: STAT_COLORS[7] }]);
    } else items.forEach((it, i) => it.color = STAT_COLORS[i % 8]);
    document.getElementById('st-donut').innerHTML = svgDonut(items, st.total);
    document.getElementById('st-donut-legend').innerHTML = items.map(it => `
        <div class="flex items-center gap-2.5 text-xs">
            <span class="w-3 h-3 rounded-full shrink-0" style="background:${it.color}"></span>
            <span class="flex-1 font-bold truncate text-slate-700 dark:text-slate-200">${esc(it.label)}</span>
            <span class="font-black text-slate-900 dark:text-white">${it.value}</span>
            <span class="w-12 text-end text-slate-400 font-bold">${pct(it.value, st.total)}</span>
        </div>`).join('');

    // Monthly trend
    const mrows = monthRange([...st.months.keys()]).map(k => {
        const m = st.months.get(k) || { obs: 0, nm: 0 };
        return { label: k.slice(5) + '/' + k.slice(2, 4), obs: m.obs, nm: m.nm };
    });
    document.getElementById('st-trend').innerHTML = svgColumns(mrows);

    // Top reporters
    document.getElementById('st-reporters').innerHTML = st.people.slice(0, 10).map((p, i) => `
        <div class="flex items-center gap-3 p-2.5 rounded-xl ${i === 0 ? 'bg-amber-500/10' : ''}">
            <span class="w-7 h-7 rounded-lg ${i === 0 ? 'bg-amber-500 text-white' : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'} text-xs font-black flex items-center justify-center shrink-0">${i + 1}</span>
            <div class="flex-1 min-w-0"><div class="text-sm font-extrabold truncate text-slate-900 dark:text-white">${esc(p.name)}</div>
                <div class="text-[11px] text-slate-500 truncate">${esc(p.job || '—')}${p.empId ? ' • رقم وظيفي ' + esc(p.empId) : ''}</div></div>
            <span class="px-2.5 py-1 rounded-full bg-corc-blue/10 text-corc-blue dark:text-sky-300 text-xs font-black">${p.total}</span>
        </div>`).join('');

    // Ranking table
    document.getElementById('st-dept-table').innerHTML = st.depts.map((d, i) => `
        <tr class="border-t border-slate-100 dark:border-slate-800 ${d.total === maxD ? 'bg-amber-500/5' : ''}">
            <td class="px-4 py-3 font-black text-slate-400">${i + 1}</td>
            <td class="px-4 py-3 font-extrabold text-slate-900 dark:text-white">${esc(d.name)}${d.total === maxD ? ' <span class="ms-2 px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-700 dark:text-amber-300 text-[10px] font-bold"><i class="fa-solid fa-trophy"></i> الأكثر إبلاغاً</span>' : ''}</td>
            <td class="px-4 py-3 w-48"><div class="flex items-center gap-2"><div class="flex-1 h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden"><div class="h-full bg-corc-blue" style="width:${(d.total / maxD * 100).toFixed(0)}%"></div></div><span class="font-black text-xs">${d.total}</span></div></td>
            <td class="px-4 py-3 text-center text-sky-600 font-bold">${d.obs}</td>
            <td class="px-4 py-3 text-center text-rose-600 font-bold">${d.nm}</td>
            <td class="px-4 py-3 text-center text-slate-500 font-bold">${pct(d.total, st.total)}</td>
            <td class="px-4 py-3 text-center text-slate-400 text-xs" dir="ltr">${esc(d.last || '—')}</td>
        </tr>`).join('');
};

// ---------- Excel export ----------
function xlSafe(s) { return String(s).replace(/[*?~]/g, ' ').replace(/^[<>=]+/, '').trim() || '—'; }

window.exportStatsExcel = function() {
    const list = statsFilteredReports();
    if (!list.length) { showToast('لا توجد بلاغات في هذه الفترة لتصديرها', 'error'); return; }
    const st = computeStats(list);
    const f = getStatsFilters();
    const S = XlsxLite.S, q = XlsxLite.quoteSheet;
    const RAW = 'كل البلاغات', DEP = 'حسب الإدارة', PEO = 'الأكثر إبلاغاً', SUM = 'ملخص';
    const MAXR = 20000;
    const typeCol = `${q(RAW)}!$B$2:$B$${MAXR}`, depCol = `${q(RAW)}!$D$2:$D$${MAXR}`, nameCol = `${q(RAW)}!$E$2:$E$${MAXR}`;

    const deptName = new Map(st.depts.map(d => [d.key, xlSafe(d.name)]));
    const personName = new Map(st.people.map(p => [p.key, xlSafe(p.name)]));
    const T_OBS = TYPE_LABEL.observation, T_NM = TYPE_LABEL.nearmiss;

    // ---- sheet: all reports (source data) ----
    const list2 = (g, arr) => (arr || []).map(c => optLabelAr(g, c)).join('، ');
    const rawRows = [[ 'رقم البلاغ', 'النوع', 'تاريخ الحدث', 'الإدارة / الموقع', 'المُبلِّغ', 'الوظيفة', 'الرقم الوظيفي', 'الهاتف', 'التصنيف', 'العواقب المتوقعة', 'الوصف', 'الإجراء الفوري', 'الإجراء المستقبلي المقترح', 'وصف الإجراء المقترح', 'حالة الإيميل', 'تاريخ التسجيل' ].map(v => ({ v, s: S.head })) ];
    rawRows[0].height = 32;
    list.forEach(r => rawRows.push([
        { v: r.refNo || '', s: S.textC }, { v: TYPE_LABEL[r.type] || '', s: S.textC }, { v: String(r.date || '').slice(0, 10), s: S.textC },
        { v: deptName.get(normKey(r.location) || '—') || xlSafe(r.location), s: S.text },
        { v: personName.get(personKeyOf(r)) || xlSafe(r.name), s: S.text },
        { v: r.job || '', s: S.text }, { v: r.employeeId || '', s: S.textC }, { v: r.phone || '', s: S.textC },
        { v: list2('classification', r.classification), s: S.text }, { v: list2('consequences', r.consequences), s: S.text },
        { v: r.description || '', s: S.text }, { v: r.immediateAction || '', s: S.text },
        { v: list2('futureActions', r.futureActions), s: S.text }, { v: r.futureDescription || '', s: S.text },
        { v: (EMAIL_STATUS[r.emailStatus] || EMAIL_STATUS.pending).label, s: S.textC }, { v: fmtDateTime(r.createdAt), s: S.textC }
    ]));
    const nRaw = list.length;

    // ---- sheet: by department (formulas on raw data) ----
    const nd = st.depts.length, totalRow = nd + 2;
    const depRows = [[ 'الإدارة / الموقع', 'إجمالي البلاغات', 'بطاقات الملاحظة', 'الحوادث الوشيكة', 'النسبة من الإجمالي' ].map(v => ({ v, s: S.head }))];
    depRows[0].height = 30;
    st.depts.forEach((d, i) => {
        const r = i + 2, nm = deptName.get(d.key);
        depRows.push([
            { v: nm, s: S.text },
            { v: d.total, s: S.num, f: `COUNTIF(${depCol},$A${r})` },
            { v: d.obs, s: S.num, f: `COUNTIFS(${depCol},$A${r},${typeCol},"${T_OBS}")` },
            { v: d.nm, s: S.num, f: `COUNTIFS(${depCol},$A${r},${typeCol},"${T_NM}")` },
            { v: d.total / st.total, s: S.pct, f: `IF($B$${totalRow}=0,0,B${r}/$B$${totalRow})` }
        ]);
    });
    depRows.push([
        { v: 'الإجمالي', s: S.totText },
        { v: st.total, s: S.totNum, f: `SUM(B2:B${nd + 1})` }, { v: st.obs, s: S.totNum, f: `SUM(C2:C${nd + 1})` },
        { v: st.nm, s: S.totNum, f: `SUM(D2:D${nd + 1})` }, { v: 1, s: S.totPct, f: `SUM(E2:E${nd + 1})` }
    ]);
    const k = Math.min(nd, 15);
    const catRef = `${q(DEP)}!$A$2:$A$${k + 1}`, catVals = st.depts.slice(0, k).map(d => deptName.get(d.key));
    const charts = [
        { type: 'barH', title: 'عدد البلاغات لكل إدارة', anchor: [6, 1, 15, 21], catRef, catVals, series: [
            { name: 'بطاقات الملاحظة', nameRef: `${q(DEP)}!$C$1`, valRef: `${q(DEP)}!$C$2:$C$${k + 1}`, vals: st.depts.slice(0, k).map(d => d.obs), color: '0A44A8' },
            { name: 'الحوادث الوشيكة', nameRef: `${q(DEP)}!$D$1`, valRef: `${q(DEP)}!$D$2:$D$${k + 1}`, vals: st.depts.slice(0, k).map(d => d.nm), color: 'E11D48' }] },
        { type: 'doughnut', title: 'توزيع البلاغات على الإدارات', anchor: [6, 22, 15, 42], catRef, catVals, colors: STAT_COLORS.map(c => c.slice(1).toUpperCase()),
          series: [{ valRef: `${q(DEP)}!$B$2:$B$${k + 1}`, vals: st.depts.slice(0, k).map(d => d.total) }] }
    ];

    // ---- sheet: top reporters ----
    const peoRows = [[ 'الترتيب', 'الاسم', 'الوظيفة', 'الرقم الوظيفي', 'عدد البلاغات', 'بطاقات الملاحظة', 'الحوادث الوشيكة' ].map(v => ({ v, s: S.head }))];
    peoRows[0].height = 30;
    st.people.forEach((p, i) => {
        const r = i + 2, nm = personName.get(p.key);
        peoRows.push([
            { v: i + 1, s: S.num }, { v: nm, s: S.text }, { v: p.job || '', s: S.text }, { v: p.empId || '', s: S.textC },
            { v: p.total, s: S.num, f: `COUNTIF(${nameCol},$B${r})` },
            { v: p.obs, s: S.num, f: `COUNTIFS(${nameCol},$B${r},${typeCol},"${T_OBS}")` },
            { v: p.nm, s: S.num, f: `COUNTIFS(${nameCol},$B${r},${typeCol},"${T_NM}")` }
        ]);
    });
    const np = st.people.length;

    // ---- sheet: summary ----
    const dRng = c => `${q(DEP)}!$${c}$2:$${c}$${nd + 1}`, pRng = c => `${q(PEO)}!$${c}$2:$${c}$${np + 1}`;
    const maxD = st.depts[0].total, maxP = st.people[0].total;
    const kv = (label, value, f) => [{ v: label, s: S.label }, { v: value, s: S.kpi, ...(f ? { f } : {}) }];
    const sumRows = [
        [{ v: 'إحصائيات بلاغات السلامة والصحة المهنية — شركة القاهرة لتكرير البترول (CORC)', s: S.title }],
        [{ v: `الفترة: ${periodLabel(f)}   |   النوع: ${f.type === 'all' ? 'الكل' : TYPE_LABEL[f.type]}`, s: S.note }],
        [{ v: `تاريخ التصدير: ${fmtDateTime(new Date().toISOString())}`, s: S.note }],
        [],
        [{ v: 'البند', s: S.head }, { v: 'القيمة', s: S.head }],
        kv('إجمالي البلاغات', st.total, `COUNTA(${q(RAW)}!$A$2:$A$${MAXR})`),
        kv('بطاقات الملاحظة', st.obs, `COUNTIF(${typeCol},"${T_OBS}")`),
        kv('الحوادث الوشيكة', st.nm, `COUNTIF(${typeCol},"${T_NM}")`),
        kv('عدد الإدارات / المواقع', nd, `COUNTA(${dRng('A')})`),
        kv('أكثر إدارة إبلاغاً', deptName.get(st.depts[0].key), `INDEX(${dRng('A')},MATCH(MAX(${dRng('B')}),${dRng('B')},0))`),
        kv('عدد بلاغات هذه الإدارة', maxD, `MAX(${dRng('B')})`),
        kv('أكثر شخص إبلاغاً', personName.get(st.people[0].key), `INDEX(${pRng('B')},MATCH(MAX(${pRng('E')}),${pRng('E')},0))`),
        kv('عدد بلاغاته', maxP, `MAX(${pRng('E')})`),
        [],
        [{ v: 'ملاحظة: الأرقام معادلات مرتبطة بورقة «كل البلاغات» — عدّل البيانات هناك وستتحدّث الإحصائيات والرسوم تلقائياً.', s: S.note }]
    ];
    sumRows[0].height = 34;

    const bytes = XlsxLite.build({ sheets: [
        { name: SUM, rows: sumRows, cols: [30, 34], merges: ['A1:E1', 'A2:E2', 'A3:E3', 'A15:E15'] },
        { name: DEP, rows: depRows, cols: [34, 17, 17, 17, 19], freezeRows: 1, charts },
        { name: PEO, rows: peoRows, cols: [9, 30, 28, 16, 15, 17, 17], freezeRows: 1, filter: `A1:G${np + 1}` },
        { name: RAW, rows: rawRows, cols: [17, 15, 13, 26, 22, 22, 15, 15, 24, 30, 48, 36, 28, 36, 18, 18], freezeRows: 1, filter: `A1:P${nRaw + 1}` }
    ] });
    XlsxLite.download(bytes, `CORC-HSE-Statistics_${isoLocal(new Date())}.xlsx`);
    showToast('تم تصدير الإحصائيات إلى Excel ✔', 'success');
};
