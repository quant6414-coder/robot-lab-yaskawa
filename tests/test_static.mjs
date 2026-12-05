// Kiểm tra tĩnh cho các lỗi chỉ lộ ra trên trình duyệt (Node không vẽ giao diện).
import { readFileSync, readdirSync } from 'node:fs';
let bad = 0;
for (const f of readdirSync(new URL('../src/', import.meta.url))) {
  if (!f.endsWith('.js')) continue;
  const s = readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');
  // 1) không che hàm dịch tr (lỗi TDZ "Cannot access 'tr' before initialization")
  if (/import\s*\{[^}]*\btr\b[^}]*\}\s*from '\.\/i18n\.js'/.test(s) && /\b(const|let|var)\s+tr\s*=/.test(s)) { console.log('FAIL', f, 'che biến tr của i18n'); bad++; }
  // 2) bảng UI không giữ đối tượng Axes cũ (world.reset() tạo Axes mới)
  if (/^ui/.test(f)) for (const fn of s.split(/\n  (?=[A-Za-z_$][\w$]*\([^)]*\) \{\n)/)) {
    if (/\bax\s*=\s*(this\.ctl\.world|w)\.axes\s*[;,]/.test(fn) && /onclick[^\n]*\bax\./.test(fn)) { console.log('FAIL', f, fn.slice(0, 30), 'nút bấm dùng world.axes đã chụp lại'); bad++; }
  }
}
console.log(bad ? `Tĩnh: ${bad} lỗi` : 'Tĩnh: đạt'); if (bad) process.exit(1);
