// Kiểm tra song ngữ: mọi khóa tr('...') trong mã đều có đủ bản VI và EN; phiếu thí nghiệm có đủ 20 bước, 5 mục.
import fs from 'node:fs';
import { missing, allKeys, tr, setLang } from '../src/i18n.js';
import '../src/ui.js';
import '../src/station.js';
import { SHEETS } from '../src/manual.js';
let bad = 0;
const fail = (m) => { console.log('LỖI:', m); bad++; };
const keys = new Set(allKeys());
for (const f of fs.readdirSync(new URL('../src/', import.meta.url))) {
  const text = fs.readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');
  for (const m of text.matchAll(/\btr\('([\w.]+)'/g)) if (!keys.has(m[1]) && !m[1].endsWith('.')) fail(`${f}: thiếu khóa ${m[1]}`);
  for (const m of text.matchAll(/\bt\('([\w.]+)'/g)) if (!keys.has(m[1]) && !m[1].endsWith('.')) fail(`${f}: thiếu khóa ${m[1]}`);
}
for (const k of missing()) fail('thiếu bản dịch: ' + k);
let n = 0;
for (const s of SHEETS) {
  for (const f of ['title', 'purpose']) if (!s[f].vi || !s[f].en) fail(s.id + '.' + f);
  for (const f of ['equip', 'theory', 'questions']) { if (!s[f].length) fail(s.id + ' thiếu ' + f); for (const x of s[f]) if (!x.vi || !x.en) fail(s.id + '.' + f); }
  for (const st of s.steps) { n++; for (const f of ['title', 'how', 'expect']) if (!st[f].vi || !st[f].en) fail(st.id + '.' + f); if (typeof st.check !== 'function') fail(st.id + ' thiếu check'); }
}
if (n < 20) fail('số bước = ' + n);
setLang('en'); if (tr('ui.guide') !== 'Guide') fail('đổi sang EN không có hiệu lực'); setLang('vi'); if (tr('ui.guide') !== 'Hướng dẫn') fail('đổi sang VI không có hiệu lực');
for (const id of ['st.teach', 'st.play', 'st.servo.on', 'st.servo.ready', 'st.servo.off', 'st.estop', 'st.idle', 'st.running', 'st.paused', 'st.done', 'st.error', 'st.joint', 'st.base', 'st.tool', 'bin.common', 'bin.red', 'bin.green', 'bin.blue']) if (!keys.has(id)) fail('thiếu ' + id);
console.log(bad ? `Kết quả: ${bad} lỗi` : `Kết quả: đạt (${keys.size} khóa, ${n} bước)`);
process.exit(bad ? 1 : 0);
