"use strict";

// -----------------------------------------------------------------
// 16. MINIMAL XLSX WRITER (no external library, works offline / file://)
//     Supports: multiple sheets, styles, formulas (+cached values), RTL sheets,
//     freeze panes, autofilter, merged cells, native Excel bar & doughnut charts.
// -----------------------------------------------------------------
const XlsxLite = (function () {
    const enc = new TextEncoder();

    // ---------- ZIP (stored, no compression) ----------
    const CRC_TABLE = (() => {
        const t = new Uint32Array(256);
        for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1); t[n] = c >>> 0; }
        return t;
    })();
    function crc32(buf) {
        let c = 0xFFFFFFFF;
        for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xFF] ^ (c >>> 8);
        return (c ^ 0xFFFFFFFF) >>> 0;
    }
    function zip(files) {
        const now = new Date();
        const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
        const dosDate = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
        const parts = [], central = [];
        let offset = 0;
        files.forEach(f => {
            const name = enc.encode(f.name), data = f.data, crc = crc32(data);
            const lh = new DataView(new ArrayBuffer(30));
            lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
            lh.setUint16(10, dosTime, true); lh.setUint16(12, dosDate, true); lh.setUint32(14, crc, true);
            lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true); lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
            parts.push(new Uint8Array(lh.buffer), name, data);
            const ch = new DataView(new ArrayBuffer(46));
            ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true);
            ch.setUint16(12, dosTime, true); ch.setUint16(14, dosDate, true); ch.setUint32(16, crc, true);
            ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true); ch.setUint16(28, name.length, true);
            ch.setUint16(30, 0, true); ch.setUint16(32, 0, true); ch.setUint16(34, 0, true); ch.setUint16(36, 0, true); ch.setUint32(38, 0, true); ch.setUint32(42, offset, true);
            central.push(new Uint8Array(ch.buffer), name);
            offset += 30 + name.length + data.length;
        });
        const cdSize = central.reduce((a, p) => a + p.length, 0);
        const end = new DataView(new ArrayBuffer(22));
        end.setUint32(0, 0x06054b50, true); end.setUint16(4, 0, true); end.setUint16(6, 0, true);
        end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
        end.setUint32(12, cdSize, true); end.setUint32(16, offset, true); end.setUint16(20, 0, true);
        const all = [...parts, ...central, new Uint8Array(end.buffer)];
        const out = new Uint8Array(all.reduce((a, p) => a + p.length, 0));
        let pos = 0;
        all.forEach(p => { out.set(p, pos); pos += p.length; });
        return out;
    }

    // ---------- helpers ----------
    const XML_HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
    function esc(s) {
        return String(s ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }
    function colName(i) { let s = ''; i++; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; }
    function quoteSheet(n) { return "'" + String(n).replace(/'/g, "''") + "'"; }

    // Style ids (indexes into cellXfs below)
    const S = { def: 0, title: 1, head: 2, text: 3, num: 4, pct: 5, totText: 6, totNum: 7, label: 8, kpi: 9, note: 10, totPct: 11, textC: 12 };

    const STYLES_XML = XML_HEAD + `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="1"><numFmt numFmtId="164" formatCode="0.0%"/></numFmts>
<fonts count="6">
<font><sz val="11"/><name val="Calibri"/><family val="2"/></font>
<font><b/><sz val="16"/><color rgb="FF0A2540"/><name val="Calibri"/><family val="2"/></font>
<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/><family val="2"/></font>
<font><b/><sz val="11"/><name val="Calibri"/><family val="2"/></font>
<font><i/><sz val="10"/><color rgb="FF64748B"/><name val="Calibri"/><family val="2"/></font>
<font><b/><sz val="12"/><color rgb="FF0A44A8"/><name val="Calibri"/><family val="2"/></font>
</fonts>
<fills count="4">
<fill><patternFill patternType="none"/></fill>
<fill><patternFill patternType="gray125"/></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FF0A44A8"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFEEF2F7"/><bgColor indexed="64"/></patternFill></fill>
</fills>
<borders count="2">
<border><left/><right/><top/><bottom/><diagonal/></border>
<border><left style="thin"><color rgb="FF94A3B8"/></left><right style="thin"><color rgb="FF94A3B8"/></right><top style="thin"><color rgb="FF94A3B8"/></top><bottom style="thin"><color rgb="FF94A3B8"/></bottom><diagonal/></border>
</borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="13">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"><alignment vertical="center"/></xf>
<xf numFmtId="0" fontId="2" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="1" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="top"/></xf>
<xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="top"/></xf>
<xf numFmtId="0" fontId="3" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="top"/></xf>
<xf numFmtId="1" fontId="3" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="top"/></xf>
<xf numFmtId="0" fontId="3" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="5" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="4" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="164" fontId="3" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="top"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="top" wrapText="1"/></xf>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

    // ---------- worksheet ----------
    // cell: primitive | {v, s, f}   (f = formula without "=", v = cached result)
    function cellXml(r, c, cell) {
        if (cell === null || cell === undefined || cell === '') return '';
        const ref = colName(c) + r;
        const o = (typeof cell === 'object') ? cell : { v: cell };
        const s = o.s !== undefined ? o.s : (typeof o.v === 'number' ? S.num : S.text);
        const isNum = typeof o.v === 'number' && isFinite(o.v);
        if (o.f) {
            const f = `<f>${esc(o.f)}</f>`;
            return isNum ? `<c r="${ref}" s="${s}">${f}<v>${o.v}</v></c>`
                         : `<c r="${ref}" s="${s}" t="str">${f}<v>${esc(o.v)}</v></c>`;
        }
        if (isNum) return `<c r="${ref}" s="${s}"><v>${o.v}</v></c>`;
        return `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${esc(o.v)}</t></is></c>`;
    }

    function sheetXml(sh, idx, hasDrawing) {
        const rows = sh.rows || [];
        const maxCols = Math.max(1, ...rows.map(r => r.length));
        const dim = `A1:${colName(maxCols - 1)}${Math.max(1, rows.length)}`;
        let x = XML_HEAD + `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">`;
        x += `<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="${dim}"/>`;
        x += `<sheetViews><sheetView ${sh.rtl !== false ? 'rightToLeft="1" ' : ''}${idx === 0 ? 'tabSelected="1" ' : ''}workbookViewId="0">`;
        if (sh.freezeRows) x += `<pane ySplit="${sh.freezeRows}" topLeftCell="A${sh.freezeRows + 1}" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft"/>`;
        x += `</sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/>`;
        if (sh.cols) x += '<cols>' + sh.cols.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('') + '</cols>';
        x += '<sheetData>';
        rows.forEach((row, ri) => {
            const r = ri + 1;
            const ht = (row.height) ? ` ht="${row.height}" customHeight="1"` : '';
            x += `<row r="${r}"${ht}>` + row.map((cell, ci) => cellXml(r, ci, cell)).join('') + '</row>';
        });
        x += '</sheetData>';
        if (sh.filter) x += `<autoFilter ref="${sh.filter}"/>`;
        if (sh.merges && sh.merges.length) x += `<mergeCells count="${sh.merges.length}">` + sh.merges.map(m => `<mergeCell ref="${m}"/>`).join('') + '</mergeCells>';
        x += `<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/>`;
        x += `<pageSetup orientation="landscape" fitToWidth="1" fitToHeight="0"/>`;
        if (hasDrawing) x += `<drawing r:id="rId1"/>`;
        return x + '</worksheet>';
    }

    // ---------- charts ----------
    const NS_CHART = 'xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
    const strRef = (f, vals) => `<c:strRef><c:f>${esc(f)}</c:f><c:strCache><c:ptCount val="${vals.length}"/>${vals.map((v, i) => `<c:pt idx="${i}"><c:v>${esc(v)}</c:v></c:pt>`).join('')}</c:strCache></c:strRef>`;
    const numRef = (f, vals) => `<c:numRef><c:f>${esc(f)}</c:f><c:numCache><c:formatCode>General</c:formatCode><c:ptCount val="${vals.length}"/>${vals.map((v, i) => `<c:pt idx="${i}"><c:v>${v}</c:v></c:pt>`).join('')}</c:numCache></c:numRef>`;
    const titleXml = t => t ? `<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="1200" b="1"/></a:pPr><a:r><a:rPr lang="ar-EG" sz="1200" b="1"/><a:t>${esc(t)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title><c:autoTitleDeleted val="0"/>` : `<c:autoTitleDeleted val="1"/>`;
    const fill = c => `<c:spPr><a:solidFill><a:srgbClr val="${c}"/></a:solidFill></c:spPr>`;
    const TAIL = '<c:plotVisOnly val="1"/></c:chart><c:printSettings><c:headerFooter/><c:pageMargins b="0.75" l="0.7" r="0.7" t="0.75" header="0.3" footer="0.3"/><c:pageSetup/></c:printSettings></c:chartSpace>';

    function chartXml(ch, id) {
        const cat = `<c:cat>${strRef(ch.catRef, ch.catVals)}</c:cat>`;
        if (ch.type === 'doughnut') {
            const s = ch.series[0];
            const dpts = ch.catVals.map((_, i) => `<c:dPt><c:idx val="${i}"/><c:bubble3D val="0"/>${fill(ch.colors[i % ch.colors.length])}</c:dPt>`).join('');
            return XML_HEAD + `<c:chartSpace ${NS_CHART}><c:lang val="ar-EG"/><c:chart>${titleXml(ch.title)}<c:plotArea><c:layout/><c:doughnutChart><c:varyColors val="1"/>` +
                `<c:ser><c:idx val="0"/><c:order val="0"/>${dpts}<c:dLbls><c:showLegendKey val="0"/><c:showVal val="0"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="1"/><c:showBubbleSize val="0"/><c:showLeaderLines val="1"/></c:dLbls>` +
                `${cat}<c:val>${numRef(s.valRef, s.vals)}</c:val></c:ser><c:firstSliceAng val="0"/><c:holeSize val="55"/></c:doughnutChart></c:plotArea>` +
                `<c:legend><c:legendPos val="r"/><c:overlay val="0"/></c:legend>` + TAIL;
        }
        // stacked / clustered bar
        const horizontal = ch.type === 'barH';
        const sers = ch.series.map((s, i) => `<c:ser><c:idx val="${i}"/><c:order val="${i}"/><c:tx>${strRef(s.nameRef, [s.name])}</c:tx>${fill(s.color)}<c:invertIfNegative val="0"/>${cat}<c:val>${numRef(s.valRef, s.vals)}</c:val></c:ser>`).join('');
        return XML_HEAD + `<c:chartSpace ${NS_CHART}><c:lang val="ar-EG"/><c:chart>${titleXml(ch.title)}<c:plotArea><c:layout/>` +
            `<c:barChart><c:barDir val="${horizontal ? 'bar' : 'col'}"/><c:grouping val="stacked"/><c:varyColors val="0"/>${sers}<c:gapWidth val="60"/><c:overlap val="100"/><c:axId val="50010001"/><c:axId val="50010002"/></c:barChart>` +
            `<c:catAx><c:axId val="50010001"/><c:scaling><c:orientation val="${horizontal ? 'maxMin' : 'minMax'}"/></c:scaling><c:delete val="0"/><c:axPos val="${horizontal ? 'r' : 'b'}"/><c:numFmt formatCode="General" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:crossAx val="50010002"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="0"/></c:catAx>` +
            `<c:valAx><c:axId val="50010002"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="${horizontal ? 't' : 'l'}"/><c:majorGridlines/><c:numFmt formatCode="0" sourceLinked="0"/><c:majorTickMark val="out"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:crossAx val="50010001"/><c:crosses val="autoZero"/><c:crossBetween val="between"/><c:majorUnit val="1"/></c:valAx>` +
            `</c:plotArea><c:legend><c:legendPos val="b"/><c:overlay val="0"/></c:legend>` + TAIL;
    }

    function drawingXml(charts) {
        return XML_HEAD + `<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">` +
            charts.map((ch, i) => `<xdr:twoCellAnchor><xdr:from><xdr:col>${ch.anchor[0]}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${ch.anchor[1]}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>` +
                `<xdr:to><xdr:col>${ch.anchor[2]}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${ch.anchor[3]}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to>` +
                `<xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${i + 2}" name="Chart ${i + 1}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm>` +
                `<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:id="rId${i + 1}"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor>`).join('') +
            '</xdr:wsDr>';
    }

    const REL_NS = 'http://schemas.openxmlformats.org/package/2006/relationships';
    const REL_T = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

    // ---------- workbook ----------
    function build(spec) {
        const files = [];
        const add = (name, text) => files.push({ name, data: enc.encode(text) });
        const sheets = spec.sheets;
        let chartCount = 0, drawingCount = 0;
        const ct = [], sheetRels = [], names = [];

        sheets.forEach((sh, i) => {
            const n = i + 1;
            const hasCharts = sh.charts && sh.charts.length;
            let dn = 0;
            if (hasCharts) {
                dn = ++drawingCount;
                const relEntries = sh.charts.map((ch, k) => {
                    const cn = ++chartCount;
                    add(`xl/charts/chart${cn}.xml`, chartXml(ch, cn));
                    ct.push(`<Override PartName="/xl/charts/chart${cn}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`);
                    return `<Relationship Id="rId${k + 1}" Type="${REL_T}/chart" Target="../charts/chart${cn}.xml"/>`;
                });
                add(`xl/drawings/drawing${dn}.xml`, drawingXml(sh.charts));
                add(`xl/drawings/_rels/drawing${dn}.xml.rels`, XML_HEAD + `<Relationships xmlns="${REL_NS}">${relEntries.join('')}</Relationships>`);
                add(`xl/worksheets/_rels/sheet${n}.xml.rels`, XML_HEAD + `<Relationships xmlns="${REL_NS}"><Relationship Id="rId1" Type="${REL_T}/drawing" Target="../drawings/drawing${dn}.xml"/></Relationships>`);
                ct.push(`<Override PartName="/xl/drawings/drawing${dn}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>`);
            }
            add(`xl/worksheets/sheet${n}.xml`, sheetXml(sh, i, !!hasCharts));
            ct.push(`<Override PartName="/xl/worksheets/sheet${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`);
        });

        const defined = sheets.map((sh, i) => sh.filter ? `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">${esc(quoteSheet(sh.name))}!${sh.filter.replace(/([A-Z]+)(\d+)/g, '$$$1$$$2')}</definedName>` : '').join('');
        add('xl/workbook.xml', XML_HEAD + `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${REL_T}"><workbookPr/><bookViews><workbookView xWindow="0" yWindow="0" windowWidth="24000" windowHeight="12000"/></bookViews><sheets>` +
            sheets.map((sh, i) => `<sheet name="${esc(sh.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') + `</sheets>` +
            (defined ? `<definedNames>${defined}</definedNames>` : '') + `<calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`);
        add('xl/_rels/workbook.xml.rels', XML_HEAD + `<Relationships xmlns="${REL_NS}">` +
            sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${REL_T}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('') +
            `<Relationship Id="rId${sheets.length + 1}" Type="${REL_T}/styles" Target="styles.xml"/></Relationships>`);
        add('xl/styles.xml', STYLES_XML);
        add('_rels/.rels', XML_HEAD + `<Relationships xmlns="${REL_NS}"><Relationship Id="rId1" Type="${REL_T}/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
        add('[Content_Types].xml', XML_HEAD + `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>` +
            `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>` +
            ct.join('') + `</Types>`);
        // [Content_Types].xml first for strict readers
        files.unshift(files.pop());
        return zip(files);
    }

    function download(bytes, filename) {
        const blob = new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = filename;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
    }

    return { build, download, S, colName, quoteSheet, zip };
})();
