// Chụp 6 khung liên tiếp lúc robot đang chạy tay + chuyển theme/ngôn ngữ; đo thay đổi ở vùng giao diện tĩnh
import { launch } from './cdp.mjs';
import fs from 'node:fs';
const b = await launch(1366, 768, 1);
await b.goto('file:///home/claude/robot-lab-v2/dist/robot-lab-v2.html?skipwelcome=1&fresh=1', 2500);
for (let i = 0; i < 6; i++) { await b.shot(`/tmp/qa/fl_${i}.png`); await b.sleep(120); }
// chuyển theme + ngôn ngữ nhanh 3 lần, xem có lỗi/ô trắng không
for (let i = 0; i < 3; i++) { await b.ev(`document.querySelector('#b_theme,[id*=theme]')?.click()`); await b.ev(`document.querySelector('#b_en,#b_vi')?.click()`); await b.sleep(150); }
await b.shot('/tmp/qa/fl_after.png');
console.log('errors', JSON.stringify(b.errors));
await b.close();
