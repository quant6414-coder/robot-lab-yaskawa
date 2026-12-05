// Kiểm thử mô phỏng, chương trình, thông dịch, script PC. Chạy: node tests/test_sim.mjs
import assert from 'node:assert/strict';
import { DEG } from '../src/math.js';
import { Controller, Program, sampleProgram2, sampleProgram3, SAMPLE_PC_CODE, parseLine, formatLine } from '../src/lab.js';
import { HOME } from '../src/robot.js';

let pass = 0, fail = 0;
async function t(name, fn) {
  try { await fn(); pass++; console.log('  ok   ' + name); } catch (e) { fail++; console.log('  FAIL ' + name + '\n       ' + (e.stack || e.message).split('\n').slice(0, 4).join('\n       ')); }
}
function playReady(c) { c.w.setMode('play'); c.w.servoOnReady(); }
async function drive(c, promise, maxSec = 600) {
  let done = false, val;
  promise.then((v) => { done = true; val = v; }, (e) => { done = true; val = { ok: false, error: e.message }; });
  let t = 0;
  while (!done && t < maxSec) { c.advance(0.1); t += 0.1; await new Promise((r) => setImmediate(r)); }
  assert.ok(done, 'script không kết thúc trong ' + maxSec + ' s mô phỏng');
  return val;
}

await t('Phân tích / in lệnh khứ hồi', () => {
  for (const s of ['MOVJ P001 VJ=50.00', 'MOVL P002 V=60.00', 'DOUT OT#(1) ON', 'WAIT IN#(1)=ON', 'WAIT IN#(2)=OFF T=3.00', 'TIMER T=0.50', '*LOOP', 'JUMP *LOOP IF IN#(3)=OFF', 'JUMP *LOOP', 'NOP', 'END']) {
    assert.equal(formatLine(parseLine(s)), s);
  }
  assert.throws(() => parseLine('MOVX P1'));
  const p = sampleProgram3();
  const q = Program.parse(p.serialize());
  assert.equal(q.serialize(), p.serialize());
});

await t('Servo: TEACH cần SERVO ON READY + giữ ENABLE; nhả thì ngắt', () => {
  const c = new Controller(), w = c.w;
  w.servoOnReady(); assert.equal(w.servo, 'ready');
  w.setEnable(true); assert.equal(w.servo, 'on');
  w.setEnable(false); assert.equal(w.servo, 'ready');
});

await t('Chạy tay khớp S+ chỉ khi servo bật + ENABLE', () => {
  const c = new Controller(), w = c.w;
  w.jogKey('S+', true); c.advance(1);
  assert.ok(Math.abs(w.q[0]) < 1e-9, 'không được chạy khi servo tắt');
  w.servoOnReady(); w.setEnable(true); c.advance(1);
  assert.ok(w.q[0] > 20 * DEG, 'S phải quay ~35°/s, được ' + w.q[0] / DEG);
  w.jogKey('S+', false);
  assert.ok(w.has('jog.S'));
});

await t('Chạy tay dừng ở giới hạn khớp', () => {
  const c = new Controller(), w = c.w;
  w.servoOnReady(); w.setEnable(true); w.speedLevel = 2;
  w.jogKey('S+', true); c.advance(6);
  assert.ok(w.q[0] <= 170 * DEG + 1e-6 && w.q[0] > 169 * DEG);
});

await t('Chặn chạm bàn khi chạy tay ĐẾ -Z', () => {
  const c = new Controller(), w = c.w;
  w.servoOnReady(); w.setEnable(true); w.setCoord('base'); w.speedLevel = 2;
  w.jogKey('Z-', true); c.advance(5);
  // mặt nam châm (TCP) không xuống dưới 2 mm; bị chặn trước (safety.table) hoặc dừng do va chạm
  assert.ok(w.tcp()[2] >= 1.5, 'TCP z=' + w.tcp()[2]);
  assert.ok(w.has('safety.table') || w.has('collision'));
});

await t('Chạy tay ĐẾ +X dịch TCP đúng hướng đế', () => {
  const c = new Controller(), w = c.w;
  w.servoOnReady(); w.setEnable(true); w.setCoord('base');
  const p0 = w.tcp(); w.jogKey('X+', true); c.advance(1.5); w.jogKey('X+', false);
  const p1 = w.tcp();
  assert.ok(p1[0] - p0[0] > 50 && Math.abs(p1[1] - p0[1]) < 1 && Math.abs(p1[2] - p0[2]) < 1);
  assert.ok(w.has('jogBase.X'));
});

await t('Dừng khẩn: servo tắt, phải RESET rồi mới bật lại', () => {
  const c = new Controller(), w = c.w;
  w.servoOnReady(); w.setEnable(true);
  w.pressEstop(); assert.equal(w.servo, 'off');
  w.servoOnReady(); assert.equal(w.servo, 'off');
  w.resetEstop(); w.servoOnReady(); assert.equal(w.servo, 'ready');
});

await t('Chương trình mẫu Bài 2: gắp vật khay -> thùng chung (PLAY)', () => {
  const c = new Controller(), w = c.w;
  c.setProgram(sampleProgram2());
  w.addTrayObject();
  playReady(c);
  assert.ok(c.start());
  c.advance(60);
  assert.equal(c.run.state, 'done', 'trạng thái ' + c.run.state + ' ' + c.run.error);
  const s = w.score();
  assert.equal(s.byBin.common, 1, JSON.stringify(s));
});

await t('Chương trình mẫu Bài 3: băng tải + WAIT + JUMP, 3 vật vào thùng chung', () => {
  const c = new Controller(), w = c.w;
  c.setProgram(sampleProgram3());
  playReady(c); c.start();
  let t = 0;
  while (t < 200 && (w.score().byBin.common || 0) < 3) { c.advance(0.5); t += 0.5; assert.notEqual(c.run.state, 'error', c.run.error); }
  assert.ok((w.score().byBin.common || 0) >= 3, 'chỉ ' + (w.score().byBin.common || 0) + ' vật sau ' + t + ' s');
  w.setSwitch(3, true); // thoát vòng lặp
  c.advance(40);
  assert.equal(c.run.state, 'done', c.run.state + ' ' + c.run.error);
  assert.ok(w.has('jump.taken') && w.has('in1.seen'));
});

await t('HOLD dừng chương trình, START chạy tiếp', () => {
  const c = new Controller(), w = c.w;
  c.setProgram(sampleProgram2()); w.addTrayObject();
  playReady(c); c.start(); c.advance(3);
  c.holdButton();
  const q = w.q.slice(); c.advance(2);
  assert.deepEqual(w.q, q);
  c.start(); c.advance(60);
  assert.equal(c.run.state, 'done');
  assert.equal(w.score().byBin.common, 1);
});

await t('Chạy từng dòng TEACH: FWD tới điểm rồi con trỏ xuống dòng kế', () => {
  const c = new Controller(), w = c.w;
  c.setProgram(sampleProgram2());
  w.servoOnReady(); w.setEnable(true);
  c.cursor = 1;
  c.fwd(true); c.advance(10); c.fwd(false);
  assert.equal(c.cursor, 2);
  assert.ok(w.pose().p[2] > 90);
});

await t('Lệnh MOVJ đi qua bàn bị từ chối (không chạy)', () => {
  const c = new Controller(), w = c.w;
  playReady(c);
  const r = w.startMoveJ([0, 85 * DEG, 0, 0, -90 * DEG, 0], 60);
  assert.equal(r.ok, false);
});

await t('Vật rơi, xếp chồng và nằm trong thùng; thả sai chỗ rơi xuống bàn', () => {
  const c = new Controller(), w = c.w;
  const o = w._newObject('red', 'cube', [0, 250, 200], 'free');
  c.advance(2);
  assert.equal(o.state, 'rest');
  assert.ok(Math.abs(o.p[2] - 17) < 0.5, 'z=' + o.p[2]);
  const o2 = w._newObject('green', 'cube', [0, 250, 200], 'free');
  c.advance(2);
  assert.ok(Math.abs(o2.p[2] - 47) < 1, 'xếp chồng z=' + o2.p[2]);
  const o3 = w._newObject('blue', 'cube', [-300, -100, 100], 'free'); c.advance(2);
  assert.equal(o3.where, 'table');
});

await t('Camera: 4 vật trên khay, đổi hệ camera -> đế khớp vị trí thật', () => {
  const c = new Controller(), w = c.w;
  for (let i = 0; i < 4; i++) w.addTrayObject();
  const snap = w.cameraSnap();
  assert.equal(snap.length, 4);
  const R = [[0, -1, 0], [-1, 0, 0], [0, 0, -1]], tt = [260, 0, 460];
  for (const s of snap) {
    const o = w.objects.find((x) => x.id === s.id);
    const b = [0, 1, 2].map((i) => R[i][0] * s.x + R[i][1] * s.y + R[i][2] * s.z + tt[i]);
    assert.ok(Math.abs(b[0] - o.p[0]) < 0.2 && Math.abs(b[1] - o.p[1]) < 0.2 && Math.abs(b[2] - (o.p[2] + 15)) < 0.2, JSON.stringify([b, o.p]));
  }
});

await t('Script PC mẫu Bài 4: phân loại 4 vật theo màu, 4/4 đúng', async () => {
  const c = new Controller(), w = c.w;
  for (let i = 0; i < 4; i++) w.addTrayObject();
  const logs = [];
  const res = await drive(c, c.runScript(SAMPLE_PC_CODE, (...a) => logs.push(a.join(' '))));
  assert.equal(res.ok, true, JSON.stringify(res));
  const s = w.score();
  assert.equal(s.correct, 4, JSON.stringify(s) + '\n' + logs.join('\n'));
  assert.equal(s.wrong, 0);
});

await t('Script PC: báo lỗi đúng dòng (lỗi chạy, lỗi cú pháp, ngoài tầm với)', async () => {
  const c = new Controller();
  let r = await drive(c, c.runScript('print(1);\nprint(2);\nundefinedFn();\nprint(4);', () => {}));
  assert.equal(r.ok, false); assert.equal(r.line, 3, JSON.stringify(r));
  r = await drive(c, c.runScript('print(1);\nlet x = ;\nprint(3);', () => {}));
  assert.equal(r.ok, false); assert.equal(r.line, 2, JSON.stringify(r));
  r = await drive(c, c.runScript('robot.servo(true);\nawait robot.moveJ(robot.ik([900, 0, 100]));\n', () => {}));
  assert.equal(r.ok, false); assert.equal(r.line, 2, JSON.stringify(r));
});

await t('Script PC: nút Dừng ngắt cả vòng lặp vô hạn', async () => {
  const c = new Controller();
  const p = c.runScript('while (true) { await sleep(0.2); }', () => {});
  c.advance(1); await new Promise((r) => setImmediate(r));
  c.stopScript();
  const r = await drive(c, p, 5);
  assert.equal(r.stopped, true);
});

await t('Script PC: vòng lặp không await bị chặn sau ~2 giây, báo lỗi dễ hiểu, đúng dòng', async () => {
  const c = new Controller();
  const t0 = Date.now();
  const r = await drive(c, c.runScript('print(1);\nwhile (true) { }\n', () => {}));
  assert.equal(r.ok, false); assert.match(r.error, /await sleep/); assert.equal(r.line, 2, JSON.stringify(r));
  assert.ok(Date.now() - t0 < 6000);
  const r2 = await drive(c, c.runScript('function f(){ f(); }\nf();', () => {}));
  assert.equal(r2.ok, false); assert.match(r2.error, /đệ quy/);
});

console.log(`\nKết quả: ${pass} đạt, ${fail} lỗi`);
process.exit(fail ? 1 : 0);
