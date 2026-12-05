// Thao tác sai thường gặp: chương trình phải báo lỗi dễ hiểu, không treo.
import { launch } from './cdp.mjs';
const b = await launch(1600, 900, 1);
await b.goto('file:///home/claude/robot-lab-v2/dist/robot-lab-v2.html?skipwelcome=1&fresh=1', 1800);
const L = `(()=>{const m=__lab.ctl.world.messages;return m.slice(-3).map(x=>x.level+': '+x.text)})()`;
const P = (k, d) => b.ev(`__lab.pendant.press('${k}', ${d})`);
const hold = async (k, ms) => { await P(k, true); await b.sleep(ms); await P(k, false); };
const q0 = () => b.ev('JSON.stringify(__lab.ctl.world.q.map(v=>+v.toFixed(2)))');
const alive = async () => { const t1 = await b.ev('performance.now()'); await b.sleep(300); const f = await b.ev('new Promise(r=>requestAnimationFrame(()=>r(1)))'); return f === 1; };
const out = [];
const rec = async (name, extra = '') => out.push([name, await b.ev(L), extra, 'phản hồi UI: ' + (await alive())]);

// 1. chạy tay khi chưa bật servo
await P('ENABLE', true); await hold('J1+', 600); await P('ENABLE', false);
await rec('Chạy tay khi servo tắt', 'q=' + await q0());
// 2. chạy tay khi bật servo nhưng không ENABLE
await P('SERVO_ON_READY', true); await P('SERVO_ON_READY', false); await hold('J1+', 600);
await rec('Servo READY nhưng không giữ ENABLE', 'q=' + await q0());
// 3. chạy tay bình thường rồi dừng khẩn giữa chừng
await P('ENABLE', true); await P('J1+', true); await b.sleep(500); await P('ESTOP', true); await P('ESTOP', false);
await b.sleep(300); const qa = await q0(); await b.sleep(500); const qb = await q0();
await rec('Dừng khẩn khi đang chạy', 'dừng hẳn=' + (qa === qb) + ' servo=' + await b.ev('__lab.ctl.world.servo+" estop="+__lab.ctl.world.estop'));
await P('J1+', false); await P('ENABLE', false);
// 4. chạy tiếp ngay sau dừng khẩn (chưa reset)
await P('SERVO_ON_READY', true); await P('SERVO_ON_READY', false); await P('ENABLE', true); await hold('J1+', 500); await P('ENABLE', false);
await rec('Chạy tiếp ngay sau dừng khẩn (chưa RESET)', 'q=' + await q0() + ' (không đổi so với trước = đúng)');
// 5. RESET rồi chạy lại
await b.ev(`document.querySelector('[data-key="RESET"],#b_reset_es')?.click()`);
await b.ev(`__lab.ctl.world.resetEstop()`);
await P('SERVO_ON_READY', true); await P('SERVO_ON_READY', false); await P('ENABLE', true); await hold('J1+', 600); await P('ENABLE', false);
await rec('RESET rồi chạy lại', 'q=' + await q0());
// 6. START khi chương trình rỗng (PLAY)
await P('MODE_PLAY', true); await P('SERVO_ON_READY', true); await P('SERVO_ON_READY', false); await P('START', true); await P('START', false); await b.sleep(800);
await rec('START khi chương trình rỗng', 'run=' + await b.ev('__lab.ctl.run.state'));
await P('MODE_TEACH', true);
// 7. START ở TEACH
await P('START', true); await P('START', false);
await rec('START khi đang ở TEACH');
// 8-11. Lập trình PC
const pc = async (name, code, wait = 0) => {
  const r = await b.ev(`(async()=>{const t=performance.now();const p=window.__lab.app.actions.runPC(${JSON.stringify(code)});
    ${wait ? `setTimeout(()=>__lab.app.actions.stopPC(),${wait});` : ''}
    const r=await Promise.race([p,new Promise(r=>setTimeout(()=>r('TREO'),6000))]);return JSON.stringify(r)+' '+(performance.now()-t).toFixed(0)+'ms'})()`);
  out.push([name, r, '', 'phản hồi UI: ' + (await alive())]);
};
await pc('PC: lỗi cú pháp', 'let x = ;');
await pc('PC: biến không tồn tại', 'print(1);\nfoo.bar();');
await pc('PC: moveJ góc 999° (servo tắt)', 'await robot.moveJ([0,0,0,0,0,999]);');
await pc('PC: servo bật + ik ngoài tầm trả null', 'robot.servo(true);\nawait robot.moveJ(robot.ik([900,0,100]));');
await pc('PC: moveL ngoài tầm (servo bật)', 'robot.servo(true);\nawait robot.moveL([2000,0,100,180,0,0],50);');
await pc('PC: vòng lặp vô hạn có await, bấm Dừng', 'while(true){ await sleep(100); }', 1200);
await pc('PC: vòng lặp vô hạn KHÔNG await (while(true){}), bấm Dừng', 'while(true){}', 1200);
await pc('PC: đệ quy vô hạn', 'function f(){f()} f();');
for (const o of out) console.log('- ' + o[0] + '\n    ' + (Array.isArray(o[1]) ? o[1].join(' | ') : o[1]) + (o[2] ? '\n    ' + o[2] : '') + '\n    ' + o[3]);
console.log('lỗi console:', JSON.stringify(b.errors));
await b.close();
