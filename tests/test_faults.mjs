// B3: mỗi lỗi gài vào phải gây đúng triệu chứng, xử lý đúng thì hết, tắt chế độ lỗi thì về bình thường.
import assert from 'node:assert/strict';
import { Controller, sampleProgram2 } from '../src/lab.js';
import { FAULTS } from '../src/faults.js';
let pass = 0, fail = 0;
const t = (n, f) => { try { f(); pass++; console.log('  ok   ' + n); } catch (e) { fail++; console.log('  FAIL ' + n + '\n       ' + e.message); } };
const play = (c, prog) => { c.setProgram(prog || sampleProgram2()); c.w.setMode('play'); c.w.servoOnReady(); };
const belt = (c) => { const w = c.w; w.clearObjects(); const o = w.spawnOnBelt(); o.p[0] = 150; return o; };

t('Phải bật chế độ lỗi trước thì mới gài được lỗi', () => {
  const c = new Controller(); assert.equal(c.faults.set('sensor', true), false);
  c.faults.setEnabled(true); assert.equal(c.faults.set('sensor', true), true);
  c.faults.setEnabled(false); assert.equal(c.faults.active.size, 0);
});
t('Lỗi cảm biến: vật tới mà IN#1 không lên; tắt lỗi thì lên', () => {
  const c = new Controller(); belt(c);
  const sx = 150; c.w.objects[0].p[0] = sx; c.w.objects.forEach((o) => { o.p[0] = c.w.objects[0].p[0]; });
  const w = c.w; const s = w.sensorActive.bind(w);
  const { LAYOUT } = { LAYOUT: null };
  c.w.objects[0].p[0] = 0; // đặt đúng cửa sổ cảm biến bằng cách tìm vị trí làm sensor lên
  let found = false; for (let x = -300; x < 500; x += 5) { w.objects[0].p[0] = x; if (s()) { found = true; break; } }
  assert.ok(found && w.getIn(1) === true, 'không tạo được tình huống cảm biến bật');
  c.faults.setEnabled(true); c.faults.set('sensor', true); assert.equal(w.getIn(1), false);
  c.faults.setEnabled(false); assert.equal(w.getIn(1), true);
});
t('Lỗi va chạm vật lạ: ALARM 4315 khi chạy PLAY; RESET = đã xử lý, chạy lại bình thường', () => {
  const c = new Controller(); c.w.addTrayObject(); c.faults.setEnabled(true); c.faults.set('obstacle', true);
  play(c); c.start(); c.advance(30);
  assert.equal(c.w.alarmCode, 4315, 'alarm=' + c.w.alarmCode + ' ' + c.run.state);
  c.w.resetAlarm(); c.advance(0.2);
  assert.ok(c.faults.resolved.has('obstacle') && !c.w.faultBlock);
});
t('Lỗi alarm servo: mã 5600 sau vài giây chạy; RESET là xử lý xong', () => {
  const c = new Controller(); c.w.addTrayObject(); c.faults.setEnabled(true); c.faults.set('servo', true);
  play(c); c.start(); c.advance(15);
  assert.equal(c.w.alarmCode, 5600); c.w.resetAlarm(); c.advance(0.2);
  assert.ok(c.faults.resolved.has('servo'));
});
t('Lỗi mất Ethernet: lệnh không có trả lời; Connect lại thì xử lý xong', () => {
  const c = new Controller(); c.w.setMode('remote'); c.yrc.connect('192.168.1.13', 10040, 10041); c.faults.setEnabled(true); c.faults.set('eth', true);
  let r = c.yrc.readStatus ? c.yrc.readStatus() : c.yrc.servo(true);
  assert.equal(r.ok, false); assert.ok(c.faults.active.has('eth'));
  c.yrc.connect('192.168.1.13', 10040, 10041); assert.ok(c.faults.resolved.has('eth')); r = c.yrc.servo(true); assert.equal(r.ok, true, r.error);
});
t('Lỗi khóa không ở REMOTE: lệnh bị từ chối; gạt REMOTE là xử lý xong', () => {
  const c = new Controller(); c.w.setMode('remote'); c.yrc.connect('192.168.1.13', 10040, 10041); c.faults.setEnabled(true); c.faults.set('key', true);
  assert.equal(c.w.mode, 'play'); let r = c.yrc.servo(true); assert.equal(r.ok, false);
  c.w.setMode('remote'); c.advance(0.1); assert.ok(c.faults.resolved.has('key'));
});
t('Lỗi vật lệch: vật tới điểm đã dạy nhưng không hút được; tắt lỗi thì hút được', () => {
  const run = (faulty) => {
    const c = new Controller(); if (faulty) c.faults.setEnabled(true), c.faults.set('offset', true);
    c.w.addTrayObject(); play(c); c.start(); c.advance(60);
    return c.w.has('magnet.pick') || c.w.flags.has('magnet.hold') || c.w.score().byBin.common >= 1;
  };
  assert.equal(run(false), true, 'chạy bình thường phải hút được');
  assert.equal(run(true), false, 'có lỗi lệch thì không hút được');
});
t('Lỗi vật lệch: độ lệch luôn lớn hơn tầm hút của nam châm (hồi quy từ fuzz seed 1145)', () => {
  for (let seed = 1; seed <= 12; seed++) {
    const c = new Controller(); c.faults.seed = seed; c.faults.setEnabled(true); const o = c.w.addNextPaletteObject(); const p0 = o.p.slice();
    c.faults.set('offset', true); const d = Math.hypot(o.p[0] - p0[0], o.p[1] - p0[1]);
    assert.ok(d > 16 + 4, `seed ${seed}: lệch chỉ ${d.toFixed(1)} mm (tầm hút 16 mm)`);
  }
});
t('Gợi ý 3 mức cho từng lỗi', () => {
  const c = new Controller(); c.faults.setEnabled(true);
  for (const id of Object.keys(FAULTS)) { c.faults.set(id, true); const a = c.faults.nextHint(id), b = c.faults.nextHint(id), d = c.faults.nextHint(id), e = c.faults.nextHint(id);
    assert.deepEqual([a.level, b.level, d.level, e.level], [1, 2, 3, 3]); assert.ok(a.text.vi && d.text.en); }
});
console.log(`Kết quả: ${pass} đạt, ${fail} lỗi`); if (fail) process.exit(1);
