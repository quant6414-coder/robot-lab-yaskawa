// B4: xuất báo cáo Word: tệp .docx hợp lệ (mở được bằng unzip/pandoc), đủ mục theo "5. BÁO CÁO".
import assert from 'node:assert/strict';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Controller, sampleLab2Jobs } from '../src/lab.js';
import { Progress } from '../src/progress.js';
import { buildReportModel, buildDocx } from '../src/report.js';
import { SHEETS } from '../src/manual.js';

let pass = 0, fail = 0;
const t = (n, f) => { try { f(); pass++; console.log('  ok   ' + n); } catch (e) { fail++; console.log('  FAIL ' + n + '\n       ' + e.message); } };
const PNG = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'));
const dir = mkdtempSync(join(tmpdir(), 'rep-'));
const has = (cmd, args) => { try { execFileSync(cmd, args, { stdio: 'ignore' }); return true; } catch (e) { return false; } };

for (const s of SHEETS) {
  t('Báo cáo ' + s.id + ': mở được và có đủ mục', () => {
    const c = new Controller(); if (s.id === 'b2') c.loadJobSet(sampleLab2Jobs());
    c.mc.rungs = [{ c: [{ t: 'NO', a: 'DI_03' }], coil: { t: 'OUT', a: 'DO_01', v: 0 } }]; c.mc.setCode('MP0002', 'WHILE SB1==1;\nIOW DI_12==1;\nWEND;');
    const pr = new Progress(); pr.done[s.steps[0].id] = Date.now();
    const m = buildReportModel({ ctl: c, progress: pr, sheetId: s.id, pcCode: '// mã PC\nconnect();', form: { name: 'Nguyễn Văn Quân', mssv: '2012345', cls: 'DT01', group: 'N3', answers: ['Trả lời 1'], comment: 'Nhận xét thử', conclusion: 'Kết luận thử' },
      images: [{ data: PNG, mime: 'image/png', w: 1, h: 1, caption: 'Ảnh thử' }] });
    const bytes = buildDocx(m); const f = join(dir, s.id + '.docx'); writeFileSync(f, bytes);
    const xml = execFileSync('unzip', ['-p', f, 'word/document.xml']).toString();
    for (const k of ['BÁO CÁO THÍ NGHIỆM', 'Nguyễn Văn Quân', '2012345', 'Trả lời 1', 'Nhận xét thử', 'Kết luận thử', 'Tài liệu tham khảo', 'Ảnh thử']) assert.ok(xml.includes(k), 'thiếu: ' + k);
    execFileSync('unzip', ['-tq', f]);
    assert.ok(xml.includes('Yêu cầu') || xml.includes('Requirement'));
    if (s.id === 'b2' || s.id === 'b3') assert.ok(xml.includes('Ladder') && xml.includes('DI_03') && xml.includes('MP0002'), 'thiếu ladder/motion');
    if (s.id === 'b4' || s.id === 'bx') assert.ok(xml.includes('connect();'), 'thiếu chương trình PC');
    if (has('pandoc', ['--version'])) { const md = execFileSync('pandoc', [f, '-t', 'plain']).toString(); assert.ok(md.includes('Kết luận thử')); }
  });
}
t('Báo cáo tiếng Anh', () => {
  const c = new Controller(); const m = buildReportModel({ ctl: c, progress: new Progress(), sheetId: 'b1', lang: 'en', form: {} });
  const f = join(dir, 'en.docx'); writeFileSync(f, buildDocx(m)); assert.ok(execFileSync('unzip', ['-p', f, 'word/document.xml']).toString().includes('ROBOTICS LABORATORY REPORT'));
});
console.log('Tệp mẫu: ' + dir);
console.log(`Kết quả: ${pass} đạt, ${fail} lỗi`); if (fail) process.exit(1);
