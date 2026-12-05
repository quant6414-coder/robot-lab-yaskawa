// ============================================================================
// report.js - Xuất báo cáo Word (.docx) theo mục "5. BÁO CÁO" của từng bài (điểm khác biệt B4).
// Không dùng thư viện: tự ghi OOXML và đóng gói ZIP (không nén). Chạy được trong Node để kiểm thử.
// ============================================================================
import { SHEETS, L } from './manual.js';
import { toHex } from './yrc.js';
import { PROGRAMS } from './mc.js';
import { fmtWidth } from './iochart.js';

const enc = new TextEncoder();
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');

// ---- ZIP (store) ----------------------------------------------------------------
let CRC = null;
function crc32(b) {
  if (!CRC) { CRC = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; CRC[n] = c >>> 0; } }
  let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0;
}
export function zipStore(files) {
  const parts = [], cen = []; let off = 0;
  const u16 = (v) => [v & 255, (v >> 8) & 255], u32 = (v) => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];
  for (const f of files) {
    const name = enc.encode(f.name), data = f.data instanceof Uint8Array ? f.data : enc.encode(f.data), crc = crc32(data);
    const head = Uint8Array.from([0x50, 0x4B, 3, 4, ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(name.length), ...u16(0)]);
    parts.push(head, name, data);
    cen.push(Uint8Array.from([0x50, 0x4B, 1, 2, ...u16(20), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(name.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(off)]), name);
    off += head.length + name.length + data.length;
  }
  const cenLen = cen.reduce((s, x) => s + x.length, 0);
  const end = Uint8Array.from([0x50, 0x4B, 5, 6, 0, 0, 0, 0, ...u16(files.length), ...u16(files.length), ...u32(cenLen), ...u32(off), 0, 0]);
  const all = [...parts, ...cen, end], out = new Uint8Array(all.reduce((s, x) => s + x.length, 0)); let p = 0;
  for (const x of all) { out.set(x, p); p += x.length; }
  return out;
}

// ---- OOXML ------------------------------------------------------------------------
const run = (t, o = {}) => `<w:r><w:rPr>${o.b ? '<w:b/>' : ''}${o.i ? '<w:i/>' : ''}${o.code ? '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/><w:sz w:val="18"/>' : ''}${o.color ? `<w:color w:val="${o.color}"/>` : ''}</w:rPr><w:t xml:space="preserve">${esc(t)}</w:t></w:r>`;
const para = (t, o = {}) => `<w:p><w:pPr>${o.style ? `<w:pStyle w:val="${o.style}"/>` : ''}${o.center ? '<w:jc w:val="center"/>' : ''}${o.keep ? '<w:keepNext/>' : ''}</w:pPr>${run(t, o)}</w:p>`;
const codeBlock = (text) => String(text).split(/\r?\n/).map((l) => `<w:p><w:pPr><w:pStyle w:val="Code"/></w:pPr>${run(l, { code: true })}</w:p>`).join('');
const cell = (t, w, o = {}) => `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>${o.fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${o.fill}"/>` : ''}</w:tcPr>${String(t).split('\n').map((l) => `<w:p>${run(l, o)}</w:p>`).join('')}</w:tc>`;
const table = (widths, rows, header = true) => `<w:tbl><w:tblPr><w:tblW w:w="${widths.reduce((a, b) => a + b, 0)}" w:type="dxa"/><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((s) => `<w:${s} w:val="single" w:sz="4" w:space="0" w:color="808080"/>`).join('')}</w:tblBorders></w:tblPr><w:tblGrid>${widths.map((w) => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>${rows.map((r, i) => `<w:tr>${r.map((c, j) => cell(c, widths[j], header && i === 0 ? { b: true, fill: 'D9E2F3' } : {})).join('')}</w:tr>`).join('')}</w:tbl>${para('')}`;
const image = (rid, id, name, wpx, hpx) => {
  const maxW = 5760000, w = Math.min(maxW, wpx * 9525), h = Math.round(w * hpx / wpx);
  return `<w:p><w:pPr><w:jc w:val="center"/><w:keepNext/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${w}" cy="${h}"/><wp:docPr id="${id}" name="${esc(name)}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${id}" name="${esc(name)}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${w}" cy="${h}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
};

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman" w:eastAsia="Times New Roman"/><w:sz w:val="24"/><w:lang w:val="vi-VN"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="80" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style><w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:pPr><w:jc w:val="center"/><w:spacing w:before="0" w:after="160"/></w:pPr><w:rPr><w:b/><w:sz w:val="34"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="280" w:after="100"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="28"/><w:color w:val="1F3864"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="200" w:after="80"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:sz w:val="25"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Code"><w:name w:val="Code"/><w:basedOn w:val="Normal"/><w:pPr><w:shd w:val="clear" w:color="auto" w:fill="F2F2F2"/><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr><w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/><w:sz w:val="18"/></w:rPr></w:style></w:styles>`;

const REFS = {
  b1: ['MotoMINI Instructions, Yaskawa Electric Corp, 2018.', 'YRC1000micro Instructions, Yaskawa Electric Corp, 2017.', 'YRC1000micro Operator’s Manual, Yaskawa Electric Corp, 2018.', 'YRC1000micro Options Instructions for INFORM language, Yaskawa Electric Corp, 2017.'],
  b2: ['Machine Controller MP3000 Ladder Program Manual, Yaskawa Electric Corp., 2015.', 'YRC1000micro Instruction for Ethernet Function, Yaskawa Electric Corp., 2018.', 'AC Drive J1000 Quick Start Guide, Yaskawa Electric Corp., 2014.'],
  b3: ['Machine Controller MP3000 Ladder Program Manual, Yaskawa Electric Corp., 2015.', 'Machine Controller MP3000 Motion Program Manual, Yaskawa Electric Corp., 2015.'],
  b4: ['YRC1000micro Instruction for Ethernet Function, Yaskawa Electric Corp, 2018.', 'Qt Creator Manual, https://doc.qt.io/qtcreator/.'],
  bx: ['YRC1000micro Instruction for Ethernet Function, Yaskawa Electric Corp, 2018.'],
};

/** Gom dữ liệu báo cáo (không phụ thuộc giao diện). */
export function buildReportModel({ ctl, progress, sheetId, form = {}, images = [], pcCode = '', lang = 'vi', now = new Date() }) {
  const sheet = SHEETS.find((s) => s.id === sheetId);
  const steps = sheet.steps.map((st, i) => ({ no: i + 1, title: L(st.title, lang), done: progress.isDone(st.id), at: progress.done[st.id] ? new Date(progress.done[st.id]) : null }));
  const hasRobot = sheetId !== 'bx' && sheetId !== 'b4', hasMc = sheetId === 'b2' || sheetId === 'b3', hasPc = sheetId === 'b4' || sheetId === 'bx';
  const jobs = hasRobot || sheetId === 'b4' ? Object.values(ctl.jobs).filter((p) => p.lines.some((l) => l.op !== 'NOP' && l.op !== 'END')).map((p) => ({ name: p.name, text: p.serialize() })) : [];
  const ladder = hasMc ? ctl.mc.rungs.map((r, i) => `Rung ${i + 1}: ` + r.c.map((c) => `[${c.t} ${c.a}]`).join('—') + `—(${r.coil.t} ${r.coil.a}${r.coil.t === 'MOV' ? ' = ' + r.coil.v : ''})`) : [];
  const motion = hasMc ? PROGRAMS.map((n) => ({ name: n, code: String(ctl.mc.code[n] || '').trim() })).filter((m) => m.code) : [];
  const packets = hasPc ? (ctl.yrc.packets || []).slice(-12).map((p) => `${p.dir.toUpperCase()}  ${p.note || ''}  ${toHex(p.bytes)}`) : [];
  const pulses = []; const rec = ctl.recorder;
  if (rec) for (const id of ['OT1', 'OT3', 'OT5', 'OT6', 'DO02', 'DI12']) for (const p of rec.pulses(id).slice(-5)) pulses.push([rec.byId[id].label, p.t0.toFixed(3), fmtWidth(p.width)]);
  const questions = sheet.questions.map((q, i) => ({ q: L(q, lang), a: (form.answers && form.answers[i]) || '' }));
  return { sheetId, lang, title: L(sheet.title, lang), purpose: L(sheet.purpose, lang), info: { name: form.name || '', mssv: form.mssv || '', cls: form.cls || '', group: form.group || '' }, date: now,
    steps, jobs, ladder, motion, pcCode: hasPc ? pcCode : '', packets, pulses, images, questions, comment: form.comment || '', conclusion: form.conclusion || '', refs: REFS[sheetId] || [] };
}

/** Dựng tệp .docx từ mô hình báo cáo. */
export function buildDocx(m) {
  const vi = m.lang !== 'en', S = (a, b) => (vi ? a : b);
  const body = [];
  body.push(para(S('BÁO CÁO THÍ NGHIỆM KỸ THUẬT ROBOT', 'ROBOTICS LABORATORY REPORT'), { style: 'Title' }), para(m.title, { center: true, b: true }));
  body.push(table([2300, 6700], [[S('Họ và tên', 'Name'), m.info.name], [S('MSSV', 'Student ID'), m.info.mssv], [S('Lớp / Nhóm', 'Class / Group'), [m.info.cls, m.info.group].filter(Boolean).join(' / ')], [S('Ngày', 'Date'), m.date.toLocaleDateString(vi ? 'vi-VN' : 'en-GB')]], false));
  let n = 0; const H = (t) => body.push(para(`${++n}. ${t}`, { style: 'Heading1' }));
  H(S('Mục đích', 'Objective')); body.push(para(m.purpose));
  H(S('Các yêu cầu đã thực hiện', 'Requirements completed'));
  body.push(table([700, 5600, 1100, 1600], [['#', S('Yêu cầu', 'Requirement'), S('Kết quả', 'Result'), S('Lúc', 'Time')], ...m.steps.map((s) => [String(s.no), s.title, s.done ? S('Đạt', 'Pass') : S('Chưa', 'Not yet'), s.at ? s.at.toLocaleTimeString(vi ? 'vi-VN' : 'en-GB', { hour: '2-digit', minute: '2-digit' }) : ''])]));
  if (m.jobs.length) { H(S('Chương trình robot', 'Robot program')); for (const j of m.jobs) { body.push(para('JOB ' + j.name, { style: 'Heading2' }), codeBlock(j.text)); } }
  if (m.ladder.length || m.motion.length) {
    H(S('Chương trình Ladder và Motion của Machine Controller', 'Machine Controller Ladder and Motion programs'));
    if (m.ladder.length) body.push(para('Ladder', { style: 'Heading2' }), codeBlock(m.ladder.join('\n')));
    for (const mo of m.motion) body.push(para('Motion ' + mo.name, { style: 'Heading2' }), codeBlock(mo.code));
  }
  if (m.pcCode) { H(S('Chương trình trên máy tính', 'PC program')); body.push(codeBlock(m.pcCode)); if (m.packets.length) body.push(para(S('Các gói UDP gần nhất', 'Latest UDP packets'), { style: 'Heading2' }), codeBlock(m.packets.join('\n'))); }
  H(S('Hình ảnh kết quả và biểu đồ I/O', 'Result images and I/O chart'));
  const media = []; let imgId = 1;
  if (!m.images.length) body.push(para(S('(Chưa chụp ảnh nào: dùng nút "Chụp ảnh cảnh" / "Chụp biểu đồ I/O" ở phiếu bài.)', '(No image captured yet: use the "Capture scene" / "Capture I/O chart" buttons.)'), { i: true }));
  for (const im of m.images) { const idx = imgId++, ext = im.mime === 'image/jpeg' ? 'jpeg' : 'png'; media.push({ name: `word/media/image${idx}.${ext}`, data: im.data, rid: `rId${100 + idx}`, ext }); body.push(image(`rId${100 + idx}`, idx, im.caption || 'image', im.w, im.h), para(S('Hình ', 'Figure ') + idx + '. ' + (im.caption || ''), { center: true, i: true })); }
  if (m.pulses.length) { body.push(para(S('Độ rộng xung đo từ biểu đồ I/O', 'Pulse widths measured from the I/O chart'), { style: 'Heading2' }), table([3600, 2200, 3200], [[S('Tín hiệu', 'Signal'), S('Bắt đầu (s)', 'Start (s)'), S('Độ rộng', 'Width')], ...m.pulses])); }
  H(S('Trả lời câu hỏi', 'Answers to the questions'));
  m.questions.forEach((q, i) => { body.push(para(`${S('Câu', 'Q')} ${i + 1}. ${q.q}`, { b: true, keep: true }), para(q.a || S('(chưa trả lời)', '(not answered)'), q.a ? {} : { i: true, color: '888888' })); });
  H(S('Nhận xét', 'Comments')); body.push(para(m.comment || S('(chưa viết)', '(empty)'), m.comment ? {} : { i: true, color: '888888' }));
  H(S('Kết luận', 'Conclusion')); body.push(para(m.conclusion || S('(chưa viết)', '(empty)'), m.conclusion ? {} : { i: true, color: '888888' }));
  body.push(para(S('Tài liệu tham khảo', 'References'), { style: 'Heading1' }), ...m.refs.map((r, i) => para(`[${i + 1}] ${r}`)));
  const doc = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><w:body>${body.join('')}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1417" w:header="709" w:footer="709" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>${media.map((x) => `<Relationship Id="${x.rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${x.name.split('/').pop()}"/>`).join('')}</Relationships>`;
  const ct = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`;
  const root = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`;
  return zipStore([{ name: '[Content_Types].xml', data: ct }, { name: '_rels/.rels', data: root }, { name: 'word/document.xml', data: doc }, { name: 'word/_rels/document.xml.rels', data: rels }, { name: 'word/styles.xml', data: STYLES }, ...media.map((x) => ({ name: x.name, data: x.data }))]);
}
