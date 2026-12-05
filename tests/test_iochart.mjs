// Kiểm thử biểu đồ I/O: đo độ rộng xung OT#3 (0.1 s) và Q4 = OT#5 (1 s), IN#/DO, servo, JOB.
import assert from 'node:assert/strict';
import { Controller, Program, sampleProgram2 } from '../src/lab.js';
import { fmtWidth } from '../src/iochart.js';

let pass = 0, fail = 0;
const t = (n, f) => { try { f(); pass++; console.log('  ok   ' + n); } catch (e) { fail++; console.log('  FAIL ' + n + '\n       ' + e.message); } };
const near = (a, b, tol = 0.03) => assert.ok(Math.abs(a - b) <= tol, `${a} ≠ ${b}`);

t('Xung OT#3 100 ms và OT#5 (Q4) 1 s do JOB phát ra', () => {
  const c = new Controller(); c.w.setMode('play'); c.w.servoOnReady();
  const p = sampleProgram2();
  p.lines = [{ op: 'NOP' }, { op: 'PULSE', n: 3, t: 0.1 }, { op: 'PULSE', n: 5, t: 1 }, { op: 'END' }];
  c.setProgram(p); c.recorder.clear(); c.start(); c.advance(4);
  const a = c.recorder.pulses('OT3'), b = c.recorder.pulses('OT5');
  assert.equal(a.length, 1); assert.equal(b.length, 1);
  near(a[0].width, 0.1); near(b[0].width, 1);
  assert.equal(fmtWidth(a[0].width), '100 ms'); assert.match(fmtWidth(b[0].width), /1\.0\d\d s|1\.000 s/);
});
t('Ghi trạng thái servo và JOB đang chạy', () => {
  const c = new Controller(); c.w.setMode('play'); c.w.servoOnReady();
  const p = sampleProgram2(); p.lines = [{ op: 'NOP' }, { op: 'TIMER', t: 0.5 }, { op: 'END' }];
  c.setProgram(p); c.recorder.clear(); c.advance(0.2); c.start(); c.advance(1);
  assert.equal(c.recorder.pulses('SERVO').length, 1);
  const j = c.recorder.pulses('JOB'); assert.equal(j.length, 1); near(j[0].width, 0.5, 0.1);
});
t('Xung chưa kết thúc được đánh dấu open; clear xóa lịch sử', () => {
  const c = new Controller(); c.w.setOut(1, true); c.advance(0.5);
  const p = c.recorder.pulses('OT1'); assert.ok(p[0].open && p[0].width > 0.4);
  c.recorder.clear(); assert.equal(c.recorder.pulses('OT1').length, 0);
});
console.log(`Kết quả: ${pass} đạt, ${fail} lỗi`); if (fail) process.exit(1);
