"use strict";

// -----------------------------------------------------------------
// 20. MINIMAL OFFICE FILE WRITERS (no external libraries, work offline / file://)
//     DocxLite  -> .docx   (headings, paragraphs, bullets, tables, RTL)
//     PptxLite  -> .pptx   (title slide + bullet slides, RTL)
//     PdfLite   -> .pdf    (pages drawn on <canvas> so Arabic shaping is correct)
//     blocksToText -> .txt / .md
//   Content model ("blocks"):
//     {type:'heading', level:1|2|3, text} | {type:'paragraph', text}
//     {type:'bullets', items:[..]}        | {type:'table', rows:[[..],[..]]}  (first row = header)
// -----------------------------------------------------------------
const OfficeUtil = (function () {
    const enc = new TextEncoder();
    const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
    const esc = s => String(s ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const file = (name, text) => ({ name, data: enc.encode(text) });
    const CT = 'http://schemas.openxmlformats.org/package/2006/content-types';
    const RELNS = 'http://schemas.openxmlformats.org/package/2006/relationships';
    const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

    function normBlocks(blocks) {
        const out = [];
        (Array.isArray(blocks) ? blocks : []).forEach(b => {
            if (!b || typeof b !== 'object') return;
            if (b.type === 'heading' && b.text) out.push({ type: 'heading', level: Math.min(3, Math.max(1, Number(b.level) || 1)), text: String(b.text) });
            else if (b.type === 'paragraph' && b.text) out.push({ type: 'paragraph', text: String(b.text) });
            else if (b.type === 'bullets' && Array.isArray(b.items) && b.items.length) out.push({ type: 'bullets', items: b.items.map(String) });
            else if (b.type === 'table' && Array.isArray(b.rows) && b.rows.length) {
                const rows = b.rows.map(r => (Array.isArray(r) ? r : [r]).map(c => String(c ?? '')));
                const n = Math.max(...rows.map(r => r.length));
                out.push({ type: 'table', rows: rows.map(r => { while (r.length < n) r.push(''); return r; }) });
            }
        });
        return out;
    }

    function blocksToText(title, blocks, md) {
        const L = [];
        if (title) L.push(md ? `# ${title}` : title, '');
        normBlocks(blocks).forEach(b => {
            if (b.type === 'heading') L.push(md ? `${'#'.repeat(b.level + 1)} ${b.text}` : b.text, '');
            else if (b.type === 'paragraph') L.push(b.text, '');
            else if (b.type === 'bullets') { b.items.forEach(i => L.push(`${md ? '-' : '•'} ${i}`)); L.push(''); }
            else if (b.type === 'table') {
                if (md) {
                    const row = r => '| ' + r.map(c => c.replace(/\|/g, '\\|').replace(/\n/g, ' ')).join(' | ') + ' |';
                    L.push(row(b.rows[0]), '| ' + b.rows[0].map(() => '---').join(' | ') + ' |');
                    b.rows.slice(1).forEach(r => L.push(row(r)));
                } else b.rows.forEach(r => L.push(r.join('\t')));
                L.push('');
            }
        });
        return L.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
    }
    return { enc, HEAD, esc, file, CT, RELNS, REL, normBlocks, blocksToText };
})();

// =================================================================
// DOCX
// =================================================================
const DocxLite = (function () {
    const { HEAD, esc, file, CT, RELNS, REL, normBlocks } = OfficeUtil;
    const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="' + REL + '"';

    function run(text, rtl, extra) {
        const lines = String(text).split(/\r?\n/);
        const body = lines.map((l, i) => (i ? '<w:br/>' : '') + `<w:t xml:space="preserve">${esc(l)}</w:t>`).join('');
        return `<w:r><w:rPr>${extra || ''}${rtl ? '<w:rtl/>' : ''}</w:rPr>${body}</w:r>`;
    }
    function para(text, rtl, opts) {
        opts = opts || {};
        const ppr = (opts.style ? `<w:pStyle w:val="${opts.style}"/>` : '') + (opts.num ? '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>' : '') +
            (rtl ? '<w:bidi/>' : '') + (opts.jc ? `<w:jc w:val="${opts.jc}"/>` : '');
        return `<w:p><w:pPr>${ppr}</w:pPr>${run(text, rtl, opts.rpr)}</w:p>`;
    }
    function table(rows, rtl) {
        const cols = rows[0].length, w = Math.floor(9638 / cols);
        const bd = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(k => `<w:${k} w:val="single" w:sz="4" w:space="0" w:color="94A3B8"/>`).join('');
        let x = `<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/>${rtl ? '<w:bidiVisual/>' : ''}<w:tblBorders>${bd}</w:tblBorders><w:tblCellMar><w:top w:w="60" w:type="dxa"/><w:left w:w="100" w:type="dxa"/><w:bottom w:w="60" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr>`;
        x += '<w:tblGrid>' + Array.from({ length: cols }, () => `<w:gridCol w:w="${w}"/>`).join('') + '</w:tblGrid>';
        rows.forEach((r, ri) => {
            x += '<w:tr>' + (ri === 0 ? '<w:trPr><w:tblHeader/></w:trPr>' : '');
            r.forEach(c => {
                const head = ri === 0;
                x += `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>${head ? '<w:shd w:val="clear" w:color="auto" w:fill="0A44A8"/>' : ''}</w:tcPr>` +
                    para(c, rtl, { rpr: head ? '<w:b/><w:bCs/><w:color w:val="FFFFFF"/>' : '' }) + '</w:tc>';
            });
            x += '</w:tr>';
        });
        return x + '</w:tbl><w:p/>';
    }

    const STYLES = HEAD + `<w:styles ${W}>
<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Arial" w:cs="Arial"/><w:sz w:val="24"/><w:szCs w:val="24"/><w:lang w:val="en-US" w:eastAsia="en-US" w:bidi="ar-EG"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="140" w:line="300" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>
<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:after="240"/></w:pPr><w:rPr><w:b/><w:bCs/><w:color w:val="0A2540"/><w:sz w:val="48"/><w:szCs w:val="48"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="320" w:after="120"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:bCs/><w:color w:val="0A44A8"/><w:sz w:val="36"/><w:szCs w:val="36"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="240" w:after="100"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:bCs/><w:color w:val="0A2540"/><w:sz w:val="30"/><w:szCs w:val="30"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="200" w:after="80"/><w:outlineLvl w:val="2"/></w:pPr><w:rPr><w:b/><w:bCs/><w:color w:val="334155"/><w:sz w:val="26"/><w:szCs w:val="26"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:after="60"/></w:pPr></w:style>
</w:styles>`;

    const NUMBERING = HEAD + `<w:numbering ${W}><w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/></w:rPr></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>`;

    function build(spec) {
        const rtl = spec.rtl !== false;
        let body = '';
        if (spec.title) body += para(spec.title, rtl, { style: 'Title' });
        normBlocks(spec.blocks).forEach(b => {
            if (b.type === 'heading') body += para(b.text, rtl, { style: 'Heading' + b.level });
            else if (b.type === 'paragraph') body += para(b.text, rtl);
            else if (b.type === 'bullets') b.items.forEach(i => { body += para(i, rtl, { style: 'ListParagraph', num: true }); });
            else if (b.type === 'table') body += table(b.rows, rtl);
        });
        if (!body) body = '<w:p/>';
        const doc = HEAD + `<w:document ${W}><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/>${rtl ? '<w:bidi/>' : ''}</w:sectPr></w:body></w:document>`;
        const files = [
            file('[Content_Types].xml', HEAD + `<Types xmlns="${CT}"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>` +
                `<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>` +
                `<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>` +
                `<Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/></Types>`),
            file('_rels/.rels', HEAD + `<Relationships xmlns="${RELNS}"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="word/document.xml"/></Relationships>`),
            file('word/document.xml', doc),
            file('word/styles.xml', STYLES),
            file('word/numbering.xml', NUMBERING),
            file('word/_rels/document.xml.rels', HEAD + `<Relationships xmlns="${RELNS}"><Relationship Id="rId1" Type="${REL}/styles" Target="styles.xml"/><Relationship Id="rId2" Type="${REL}/numbering" Target="numbering.xml"/></Relationships>`)
        ];
        return XlsxLite.zip(files);
    }
    return { build };
})();

// =================================================================
// PPTX
// =================================================================
const PptxLite = (function () {
    const { HEAD, esc, file, CT, RELNS, REL } = OfficeUtil;
    const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="' + REL + '" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
    const SW = 12192000, SH = 6858000;

    const THEME = HEAD + `<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="CORC"><a:themeElements>
<a:clrScheme name="CORC"><a:dk1><a:srgbClr val="0F172A"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="0A2540"/></a:dk2><a:lt2><a:srgbClr val="EEF2F7"/></a:lt2><a:accent1><a:srgbClr val="0A44A8"/></a:accent1><a:accent2><a:srgbClr val="F59E0B"/></a:accent2><a:accent3><a:srgbClr val="10B981"/></a:accent3><a:accent4><a:srgbClr val="EF4444"/></a:accent4><a:accent5><a:srgbClr val="6366F1"/></a:accent5><a:accent6><a:srgbClr val="64748B"/></a:accent6><a:hlink><a:srgbClr val="0A44A8"/></a:hlink><a:folHlink><a:srgbClr val="6366F1"/></a:folHlink></a:clrScheme>
<a:fontScheme name="CORC"><a:majorFont><a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface="Arial"/></a:majorFont><a:minorFont><a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface="Arial"/></a:minorFont></a:fontScheme>
<a:fmtScheme name="CORC"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst>
<a:lnStyleLst><a:ln w="6350"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="12700"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="19050"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst>
<a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst>
<a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst></a:fmtScheme>
</a:themeElements></a:theme>`;

    const GRP = '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>';
    const MASTER = HEAD + `<p:sldMaster ${NS}><p:cSld><p:bg><p:bgPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:effectLst/></p:bgPr></p:bg><p:spTree>${GRP}</p:spTree></p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst></p:sldMaster>`;
    const LAYOUT = HEAD + `<p:sldLayout ${NS} type="blank" preserve="1"><p:cSld name="Blank"><p:spTree>${GRP}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`;

    let nextId;
    const rect = (name, x, y, w, h, color) => `<p:sp><p:nvSpPr><p:cNvPr id="${nextId++}" name="${name}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${w}" cy="${h}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="${color}"/></a:solidFill><a:ln><a:noFill/></a:ln></p:spPr><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:endParaRPr lang="en-US"/></a:p></p:txBody></p:sp>`;

    function textBox(name, x, y, w, h, paras, anchor) {
        return `<p:sp><p:nvSpPr><p:cNvPr id="${nextId++}" name="${name}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${w}" cy="${h}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr>` +
            `<p:txBody><a:bodyPr wrap="square" lIns="91440" tIns="45720" rIns="91440" bIns="45720" anchor="${anchor || 't'}"><a:normAutofit/></a:bodyPr><a:lstStyle/>${paras}</p:txBody></p:sp>`;
    }
    function p(text, o) {
        const rtl = o.rtl, sz = o.size * 100, bul = o.bullet;
        const ppr = `<a:pPr algn="${o.algn || (rtl ? 'r' : 'l')}" rtl="${rtl ? 1 : 0}"` + (bul ? ' marL="400050" indent="-400050"' : '') + `>` +
            `<a:spcBef><a:spcPts val="${o.before || 0}"/></a:spcBef>` + (bul ? '<a:buFont typeface="Arial"/><a:buChar char="•"/>' : '<a:buNone/>') + `</a:pPr>`;
        const rpr = `<a:rPr lang="${rtl ? 'ar-EG' : 'en-US'}" sz="${sz}"${o.bold ? ' b="1"' : ''} dirty="0"><a:solidFill><a:srgbClr val="${o.color}"/></a:solidFill><a:latin typeface="Arial"/><a:cs typeface="Arial"/></a:rPr>`;
        return `<a:p>${ppr}<a:r>${rpr}<a:t>${esc(text)}</a:t></a:r></a:p>`;
    }
    const slideXml = (bg, shapes) => HEAD + `<p:sld ${NS}><p:cSld><p:bg><p:bgPr><a:solidFill><a:srgbClr val="${bg}"/></a:solidFill><a:effectLst/></p:bgPr></p:bg><p:spTree>${GRP}${shapes}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`;

    function titleSlide(title, subtitle, rtl) {
        nextId = 2;
        let s = rect('Accent', 0, 0, 380000, SH, 'F59E0B');
        s += textBox('Title', 900000, 2000000, SW - 1800000, 1700000, p(title, { size: 44, bold: true, color: 'FFFFFF', rtl, algn: 'ctr' }), 'b');
        if (subtitle) s += textBox('Subtitle', 900000, 3800000, SW - 1800000, 1000000, p(subtitle, { size: 22, color: 'CBD5E1', rtl, algn: 'ctr' }), 't');
        return slideXml('0A2540', s);
    }
    function contentSlide(title, bullets, rtl) {
        nextId = 2;
        let s = rect('Band', 0, 0, SW, 1100000, '0A44A8') + rect('Accent', 0, 1100000, SW, 60000, 'F59E0B');
        s += textBox('Title', 500000, 100000, SW - 1000000, 900000, p(title, { size: 30, bold: true, color: 'FFFFFF', rtl }), 'ctr');
        const n = bullets.length, total = bullets.reduce((a, b) => a + b.length, 0);
        const size = (n > 9 || total > 900) ? 16 : (n > 7 || total > 600) ? 20 : (n > 5 || total > 380) ? 22 : 26;
        const paras = bullets.map(b => p(b, { size, color: '0F172A', rtl, bullet: true, before: 900 })).join('');
        s += textBox('Body', 600000, 1500000, SW - 1200000, SH - 2000000, paras || p(' ', { size, color: '0F172A', rtl }), 't');
        return slideXml('FFFFFF', s);
    }

    function build(spec) {
        const rtl = spec.rtl !== false;
        const slides = [];
        if (spec.title) slides.push(titleSlide(spec.title, spec.subtitle || '', rtl));
        (spec.slides || []).forEach(sl => {
            if (!sl) return;
            const bl = (Array.isArray(sl.bullets) ? sl.bullets : (sl.text ? [sl.text] : [])).map(String);
            slides.push(contentSlide(String(sl.title || ' '), bl, rtl));
        });
        if (!slides.length) slides.push(contentSlide(' ', [], rtl));
        const n = slides.length;
        const files = [
            file('[Content_Types].xml', HEAD + `<Types xmlns="${CT}"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>` +
                `<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>` +
                `<Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>` +
                `<Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>` +
                `<Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>` +
                slides.map((_, i) => `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`).join('') + `</Types>`),
            file('_rels/.rels', HEAD + `<Relationships xmlns="${RELNS}"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="ppt/presentation.xml"/></Relationships>`),
            file('ppt/presentation.xml', HEAD + `<p:presentation ${NS}${rtl ? ' rtl="1"' : ''}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>` +
                slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 3}"/>`).join('') + `</p:sldIdLst><p:sldSz cx="${SW}" cy="${SH}"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`),
            file('ppt/_rels/presentation.xml.rels', HEAD + `<Relationships xmlns="${RELNS}"><Relationship Id="rId1" Type="${REL}/slideMaster" Target="slideMasters/slideMaster1.xml"/><Relationship Id="rId2" Type="${REL}/theme" Target="theme/theme1.xml"/>` +
                slides.map((_, i) => `<Relationship Id="rId${i + 3}" Type="${REL}/slide" Target="slides/slide${i + 1}.xml"/>`).join('') + `</Relationships>`),
            file('ppt/slideMasters/slideMaster1.xml', MASTER),
            file('ppt/slideMasters/_rels/slideMaster1.xml.rels', HEAD + `<Relationships xmlns="${RELNS}"><Relationship Id="rId1" Type="${REL}/slideLayout" Target="../slideLayouts/slideLayout1.xml"/><Relationship Id="rId2" Type="${REL}/theme" Target="../theme/theme1.xml"/></Relationships>`),
            file('ppt/slideLayouts/slideLayout1.xml', LAYOUT),
            file('ppt/slideLayouts/_rels/slideLayout1.xml.rels', HEAD + `<Relationships xmlns="${RELNS}"><Relationship Id="rId1" Type="${REL}/slideMaster" Target="../slideMasters/slideMaster1.xml"/></Relationships>`),
            file('ppt/theme/theme1.xml', THEME)
        ];
        slides.forEach((x, i) => {
            files.push(file(`ppt/slides/slide${i + 1}.xml`, x));
            files.push(file(`ppt/slides/_rels/slide${i + 1}.xml.rels`, HEAD + `<Relationships xmlns="${RELNS}"><Relationship Id="rId1" Type="${REL}/slideLayout" Target="../slideLayouts/slideLayout1.xml"/></Relationships>`));
        });
        return XlsxLite.zip(files);
    }
    return { build };
})();

// =================================================================
// PDF (pages are drawn with canvas text so Arabic letters are joined/ordered by the browser,
//      then embedded as JPEG images — text is not selectable, but renders correctly everywhere)
// =================================================================
const PdfLite = (function () {
    const { normBlocks, enc } = OfficeUtil;
    const PW = 1240, PH = 1754, MX = 110, MY = 120;          // A4 @ 150dpi
    const FONT = '"Segoe UI", Tahoma, Arial, "Noto Naskh Arabic", "Noto Sans Arabic", sans-serif';

    function wrap(ctx, text, maxW) {
        const out = [];
        String(text).split(/\r?\n/).forEach(par => {
            const words = par.split(/\s+/).filter(Boolean);
            if (!words.length) { out.push(''); return; }
            let line = '';
            words.forEach(w => {
                const t = line ? line + ' ' + w : w;
                if (ctx.measureText(t).width <= maxW || !line) line = t; else { out.push(line); line = w; }
            });
            out.push(line);
        });
        return out;
    }

    function pages(spec) {
        const rtl = spec.rtl !== false;
        const list = [];
        let cv, ctx, y;
        const newPage = () => {
            cv = document.createElement('canvas'); cv.width = PW; cv.height = PH;
            ctx = cv.getContext('2d');
            ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, PW, PH);
            ctx.textBaseline = 'alphabetic'; ctx.direction = rtl ? 'rtl' : 'ltr'; ctx.textAlign = rtl ? 'right' : 'left';
            y = MY; list.push(cv);
        };
        const X0 = rtl ? PW - MX : MX, CW = PW - 2 * MX;
        const setFont = (px, bold) => { ctx.font = `${bold ? 'bold ' : ''}${px}px ${FONT}`; };
        const need = h => { if (y + h > PH - MY) newPage(); };

        function textBlock(text, px, bold, color, gap, indent) {
            setFont(px, bold);
            const lh = Math.round(px * 1.55), ind = indent || 0;
            wrap(ctx, text, CW - ind).forEach(l => {
                need(lh); setFont(px, bold); ctx.fillStyle = color;
                ctx.fillText(l, rtl ? X0 - ind : X0 + ind, y + px); y += lh;
            });
            y += gap || 0;
        }
        newPage();
        if (spec.title) {
            textBlock(spec.title, 54, true, '#0A2540', 8);
            ctx.fillStyle = '#F59E0B'; ctx.fillRect(MX, y, CW, 5); y += 30;
        }
        normBlocks(spec.blocks).forEach(b => {
            if (b.type === 'heading') { need(90); y += 14; textBlock(b.text, b.level === 1 ? 40 : b.level === 2 ? 34 : 30, true, b.level === 1 ? '#0A44A8' : '#0A2540', 8); }
            else if (b.type === 'paragraph') textBlock(b.text, 28, false, '#0F172A', 12);
            else if (b.type === 'bullets') {
                b.items.forEach(it => {
                    need(50); setFont(28, false);
                    const lh = Math.round(28 * 1.55);
                    wrap(ctx, it, CW - 50).forEach((l, i) => {
                        need(lh); setFont(28, false); ctx.fillStyle = '#0F172A';
                        if (i === 0) { ctx.fillText('•', rtl ? X0 - 6 : X0 + 6, y + 28); }
                        ctx.fillText(l, rtl ? X0 - 50 : X0 + 50, y + 28); y += lh;
                    });
                });
                y += 12;
            } else if (b.type === 'table') {
                const cols = b.rows[0].length, cw = CW / cols, px = 24, lh = Math.round(px * 1.5), pad = 12;
                b.rows.forEach((r, ri) => {
                    setFont(px, ri === 0);
                    const cells = r.map(c => wrap(ctx, c, cw - 2 * pad));
                    const rh = Math.max(...cells.map(c => c.length)) * lh + 2 * pad;
                    need(rh);
                    cells.forEach((lines, ci) => {
                        const cx = rtl ? PW - MX - (ci + 1) * cw : MX + ci * cw;
                        ctx.fillStyle = ri === 0 ? '#0A44A8' : (ri % 2 ? '#fff' : '#F1F5F9'); ctx.fillRect(cx, y, cw, rh);
                        ctx.strokeStyle = '#94A3B8'; ctx.lineWidth = 1.5; ctx.strokeRect(cx, y, cw, rh);
                        setFont(px, ri === 0); ctx.fillStyle = ri === 0 ? '#fff' : '#0F172A';
                        lines.forEach((l, li) => ctx.fillText(l, rtl ? cx + cw - pad : cx + pad, y + pad + px + li * lh));
                    });
                    y += rh;
                });
                y += 24;
            }
        });
        return list;
    }

    function dataUrlBytes(du) {
        const bin = atob(du.split(',')[1]), a = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
        return a;
    }

    async function build(spec) {
        const cvs = pages(spec);
        const imgs = cvs.map(c => dataUrlBytes(c.toDataURL('image/jpeg', 0.88)));
        const chunks = [], offsets = [];
        let pos = 0;
        const push = d => { const u = typeof d === 'string' ? enc.encode(d) : d; chunks.push(u); pos += u.length; };
        const obj = (n, body) => { offsets[n] = pos; push(`${n} 0 obj\n`); push(body); push('\nendobj\n'); };
        const n = imgs.length;
        // 1 catalog, 2 pages, then per page: page, content, image
        push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
        obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
        obj(2, `<< /Type /Pages /Count ${n} /Kids [${imgs.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}] >>`);
        imgs.forEach((img, i) => {
            const pg = 3 + i * 3, ct = pg + 1, im = pg + 2;
            obj(pg, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /XObject << /Im0 ${im} 0 R >> >> /Contents ${ct} 0 R >>`);
            const stream = `q 595.28 0 0 841.89 0 0 cm /Im0 Do Q`;
            obj(ct, `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
            offsets[im] = pos;
            push(`${im} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${PW} /Height ${PH} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${img.length} >>\nstream\n`);
            push(img); push('\nendstream\nendobj\n');
        });
        const total = 3 + n * 3, xref = pos;
        let x = `xref\n0 ${total}\n0000000000 65535 f \n`;
        for (let i = 1; i < total; i++) x += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
        push(x + `trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
        const out = new Uint8Array(pos);
        let o = 0; chunks.forEach(c => { out.set(c, o); o += c.length; });
        return out;
    }
    return { build };
})();
