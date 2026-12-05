// node tools/e2e.mjs  -- chạy tự động 4 bài trong Chrome trên dist, in kết quả
import { launch } from './cdp.mjs';
const b = await launch(1600, 900, 1);
const t0 = Date.now();
await b.goto('file:///home/claude/robot-lab-v2/dist/robot-lab-v2.html?auto=all', 1500);
let r = null;
for (let i = 0; i < 240 && !r; i++) { await b.sleep(1000); r = await b.ev('window.__result||null'); }
console.log('kết quả:', JSON.stringify(r), 'thời gian', ((Date.now() - t0) / 1000).toFixed(0) + 's');
console.log('lỗi console:', JSON.stringify(b.errors));
await b.close();
