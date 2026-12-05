// B5: phiếu trạm thật có đủ bước (mỗi bước một ô tick) theo thứ tự tờ thí nghiệm.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { SHEETS, L } from '../src/manual.js';
import { buildStationSheetHtml } from '../src/stationsheet.js';
let pass = 0, fail = 0;
const t = (n, f) => { try { f(); pass++; console.log('  ok   ' + n); } catch (e) { fail++; console.log('  FAIL ' + n + '\n       ' + e.message); } };
for (const s of SHEETS) for (const lang of ['vi', 'en']) t(`Phiếu ${s.id}/${lang}: đủ ${s.steps.length} bước đúng thứ tự, có ô tick và khác biệt`, () => {
  const h = buildStationSheetHtml(s.id, lang, { name: 'Quân' });
  assert.equal((h.match(/class="st"/g) || []).length, s.steps.length);
  let pos = 0; for (const st of s.steps) { const k = L(st.title, lang).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); const i = h.indexOf(k, pos); assert.ok(i >= pos, 'thiếu / sai thứ tự: ' + k); pos = i; }
  assert.ok(h.includes('class="box"') && h.includes('window.print()') && h.includes('Quân'));
  assert.ok(/C\. /.test(h)); if (lang === 'vi') writeFileSync('/tmp/station_' + s.id + '.html', h);
});
console.log(`Kết quả: ${pass} đạt, ${fail} lỗi`); if (fail) process.exit(1);
