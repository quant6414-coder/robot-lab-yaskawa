// B2: bộ kiểm tra phải bắt đủ các chương trình lỗi (mỗi loại một chương trình) và không báo nhầm chương trình đúng.
import { Controller, Program, sampleProgram2, sampleProgram3, sampleLab2Robot, sampleLab2Jobs } from '../src/lab.js';
import { checkAll } from '../src/checker.js';
let pass = 0, fail = 0;
const t = (n, f) => { try { f(); pass++; console.log('  ok   ' + n); } catch (e) { fail++; console.log('  FAIL ' + n + '\n       ' + e.message); } };
const eq = (a, b, m) => { if (a !== b) throw new Error((m || '') + ` ${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`); };
const types = (r) => r.issues.map((i) => i.type).sort().join(',');
const ctlWith = (p, extra) => { const c = new Controller(); c.setProgram(p); if (extra) extra(c); return c; };
const mod = (mk, f) => { const p = mk(); f(p); return p; };

// --- chương trình đúng: không được báo gì
t('Mẫu Bài 2 / Bài 3 (cũ) không bị báo lỗi', () => {
  for (const [n, mkp] of [['p2', sampleProgram2], ['p3', sampleProgram3]]) {
    const c = ctlWith(mkp(), (c) => c.world.addTrayObject());
    const r = checkAll(c); eq(types(r), '', n + ' ' + JSON.stringify(r.issues.map((i) => i.where + ' ' + i.msg)));
  }
});
t('Job Bài 2 mẫu (WAIT IN#1/IN#2, xung OT#3 0.1 s) đúng', () => {
  const c = new Controller(); c.loadJobSet(sampleLab2Jobs()); c.world.addTrayObject(); c.world.mcIn = [false, false, false, false, false];
  const r = checkAll(c); eq(types(r), '', JSON.stringify(r.issues.map((i) => i.where + ' ' + i.msg)));
});

// --- chương trình sai: mỗi loại một chương trình
const bad = {
  NO_LABEL: () => mod(sampleProgram3, (p) => { p.lines.find((l) => l.op === 'JUMP').label = '*NOPE'; }),
  NO_JOB: () => mod(sampleProgram2, (p) => p.lines.splice(1, 0, { op: 'CALL', job: 'XYZ', cond: null })),
  NO_POINT: () => mod(sampleProgram2, (p) => { delete p.points.P001; }),
  POINT_LIMIT: () => mod(sampleProgram2, (p) => { p.points.P001 = [200, 0, 0, 0, 0, 0]; }),
  PULSE_LEN: () => mod(sampleLab2Robot, (p) => { p.lines.find((l) => l.op === 'PULSE').t = 0.5; }),
  MAGNET_NEVER_OFF: () => mod(sampleProgram2, (p) => { const i = p.lines.findIndex((l) => l.op === 'DOUT' && !l.on); p.lines.splice(i, 1); }),
  COLLISION: () => mod(sampleProgram2, (p) => { p.points.P004 = p.points.P004.slice(); p.lines.splice(8, 0, { op: 'MOVL', p: 'P004', v: 60 }); p.points.P004 = pointLow(); }),
  WAIT_FOREVER: () => mod(sampleProgram3, (p) => p.lines.splice(1, 0, { op: 'WAIT', n: 2, on: true, t: 0 })),
};
import { pointAt } from '../src/lab.js';
function pointLow() { return pointAt(0, 250, -5); }
for (const [type, mkp] of Object.entries(bad)) {
  t('Bắt lỗi ' + type, () => {
    const c = ctlWith(mkp(), (c) => { c.world.addTrayObject(); });
    const r = checkAll(c); if (!r.issues.some((i) => i.type === type)) throw new Error('không thấy ' + type + ', chỉ có: ' + (types(r) || '(trống)'));
  });
}
t('Bắt MAGNET_LEFT_ON khi kết thúc còn bật nam châm', () => {
  const p = mod(sampleProgram2, (p) => { const i = p.lines.findIndex((l) => l.op === 'DOUT' && !l.on); p.lines.splice(i, 1); });
  const r = checkAll(ctlWith(p, (c) => c.world.addTrayObject()));
  if (!r.issues.some((i) => i.type === 'MAGNET_LEFT_ON')) throw new Error(types(r));
});
t('Bắt MAGNET_MISS khi bật nam châm giữa không trung', () => {
  const p = mod(sampleProgram2, (p) => { p.lines.splice(2, 0, { op: 'DOUT', n: 1, on: true }, { op: 'TIMER', t: 0.3 }, { op: 'DOUT', n: 1, on: false }); });
  const r = checkAll(ctlWith(p, (c) => c.world.addTrayObject()));
  const mm = r.issues.find((i) => i.type === 'MAGNET_MISS');
  if (!mm) throw new Error(types(r));
  if (mm.sev !== 'error') throw new Error('hút trượt phải là LỖI (kết quả sai), không phải cảnh báo');
});
t('Bắt lỗi Ladder và Motion', () => {
  const c = new Controller();
  c.mc.rungs = [{ c: [{ t: 'NO', a: 'XX_99' }], coil: { t: 'OUT', a: 'DO_01', v: 0 } }];
  c.mc.setCode('MP0002', 'WHILE SB1==1;\nINC;\nMOV[A1]900;\nWEND;');
  c.mc.setCode('MPM001', 'WHILE SB1==1;\nWEND;');
  c.mc.setCode('MPM002', 'FOO[A1]10;');
  const r = checkAll(c, { dynamic: false });
  for (const ty of ['LADDER_ADDR', 'MOTION_SYNTAX', 'MOTION_BUSY_LOOP']) if (!r.issues.some((i) => i.type === ty)) throw new Error('thiếu ' + ty + ': ' + types(r));
});

// --- các loại còn lại
const lines = (pts, ls) => { const p = new Program('BAI9'); p.points = pts; p.lines = ls; return p; };
const run9 = (p) => checkAll(ctlWith(p));
const L = { MOVJ: (pn) => ({ op: 'MOVJ', p: pn, vj: 50 }), MOVL: (pn) => ({ op: 'MOVL', p: pn, v: 60 }) };
t('Bắt DUP_LABEL / CALL_LOOP / NO_WAIT_LOOP', () => {
  let r = run9(lines({}, [{ op: 'NOP' }, { op: 'LABEL', name: '*A' }, { op: 'LABEL', name: '*A' }, { op: 'END' }]));
  if (!r.issues.some((i) => i.type === 'DUP_LABEL')) throw new Error('DUP_LABEL ' + types(r));
  const c = new Controller(); const a = new Program('JA'), b = new Program('JB');
  a.lines = [{ op: 'NOP' }, { op: 'CALL', job: 'JB', cond: null }, { op: 'END' }]; b.lines = [{ op: 'NOP' }, { op: 'CALL', job: 'JA', cond: null }, { op: 'END' }];
  c.jobs = { JA: a, JB: b }; c.main = a; c.program = a;
  r = checkAll(c); if (!r.issues.some((i) => i.type === 'CALL_LOOP')) throw new Error('CALL_LOOP ' + types(r));
  r = run9(lines({}, [{ op: 'NOP' }, { op: 'LABEL', name: '*A' }, { op: 'SET', b: 1, v: 1 }, { op: 'JUMP', label: '*A', cond: null }, { op: 'END' }]));
  if (!r.issues.some((i) => i.type === 'NO_WAIT_LOOP')) throw new Error('NO_WAIT_LOOP ' + types(r));
});
t('Bắt POINT_SINGULAR và SINGULAR (MOVL qua kỳ dị cổ tay)', () => {
  const pts = { P001: [0, 0, 0, 0, 89, 0], P002: [0, 0, 0, 0, 60, 0], P003: [0, 0, 0, 0, 120, 0] };
  let r = run9(lines(pts, [{ op: 'NOP' }, L.MOVJ('P001'), { op: 'END' }]));
  if (!r.issues.some((i) => i.type === 'POINT_SINGULAR')) throw new Error('POINT_SINGULAR ' + types(r));
  r = run9(lines(pts, [{ op: 'NOP' }, L.MOVJ('P002'), L.MOVL('P003'), { op: 'END' }]));
  if (!r.issues.some((i) => i.type === 'SINGULAR')) throw new Error('SINGULAR ' + types(r));
});
t('Bắt LIMIT (MOVL ra ngoài tầm với)', () => {
  const pts = { P001: pointAt(250, -150, 150), P002: pointAt(250, 150, 150), P003: pointAt(-200, 150, 150) };
  const r = run9(lines(pts, [{ op: 'NOP' }, L.MOVJ('P001'), L.MOVL('P003'), { op: 'END' }]));
  if (!r.issues.some((i) => i.type === 'LIMIT' || i.type === 'SINGULAR' || i.type === 'COLLISION')) throw new Error(types(r));
});
console.log(`Kết quả: ${pass} đạt, ${fail} lỗi`); if (fail) process.exit(1);
