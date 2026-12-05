// ============================================================================
// fuzz.mjs - Tự kiểm tra (phần C): chạy hàng trăm lượt có seed cho từng bài, không giao diện.
// Mỗi lượt: lệch vật, thứ tự công tắc, tốc độ mô phỏng, ~10% thao tác sai hoặc lỗi gài.
// Dừng khi chạy xong 500 lượt, hoặc sau ≥ 300 lượt mà 200 lượt liên tiếp không có loại lỗi mới.
// Chỉ in tóm tắt. Cách dùng: node tools/fuzz.mjs <b1|b2|b3|b4|all> [--base 1] [--min 300] [--max 500] [--stop 200]
// Oracle KHÔNG được nới: mọi sai lệch phải sửa trong chương trình (src/), rồi thêm vào tests/regress_fuzz.mjs.
// ============================================================================
import { Controller, sampleLab1, sampleLab2Jobs, lab1Points, formatLine } from '../src/lab.js';
import { sampleLadder, goodProject, goodEthSetup, goodAxisSetup, SAMPLE_MOTION, fillStruct } from '../src/mc.js';
import { checkAll } from '../src/checker.js';
import { LAYOUT } from '../src/config.js';

const args = process.argv.slice(2);
const arg = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? +args[i + 1] : d; };
const labArg = args[0] && !args[0].startsWith('--') ? args[0] : 'all';
const BASE = arg('base', 1), MIN = arg('min', 300), MAX = arg('max', 500), STOP = arg('stop', 200);

function rng(seed) { let a = (seed * 2654435761) >>> 0 || 1; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const pick = (r, a) => a[Math.floor(r() * a.length)];
const between = (r, a, b) => a + (b - a) * r();
const DTS = [1 / 60, 1 / 90, 1 / 120];

/** Ghi một sai lệch: type = loại lỗi (dùng để thống kê "loại mới"). */
class Rec {
  constructor() { this.f = []; }
  expect(type, ok, expected, actual) { if (!ok) this.f.push({ type, expected, actual: String(actual) }); }
}
const run = (c, sec, dt, until) => { let t = 0; while (t < sec) { c.advance(0.25, dt); t += 0.25; if (until && until()) return true; } return false; };
const nearT = (a, b, tol) => Math.abs(a - b) <= tol;
const play = (c) => { c.w.setMode('play'); c.w.servoOnReady(); };
const offsetAll = (r, w, mag) => { for (const o of w.objects) if (o.state === 'rest' || o.state === 'tray') { o.p[0] += between(r, -mag, mag); o.p[1] += between(r, -mag, mag); } };

/** Bộ đối chiếu: nếu checker báo lỗi chặn thì mô phỏng phải thật sự hỏng, và ngược lại. */
function differential(rec, req, checker, simFailed, label) {
  const flagged = checker.issues.some((i) => i.sev === 'error' && ['COLLISION', 'LIMIT', 'SINGULAR', 'WAIT_FOREVER', 'NO_WAIT_LOOP', 'RUNTIME', 'PULSE_LEN', 'NO_POINT', 'NO_LABEL', 'NO_JOB', 'MAGNET_LEFT_ON'].includes(i.type));
  rec.expect('CHECKER_MISS', !(simFailed && !flagged), `checker phải báo lỗi (${label})`, 'checker không báo, mô phỏng lỗi');
  rec.expect('CHECKER_FALSE', !(flagged && !simFailed), `checker không được báo nhầm (${label})`, 'checker báo ' + checker.issues.filter((i) => i.sev === 'error').map((i) => i.type).join(','));
}

// =========================================================== BÀI 1
const B1 = {
  '2.1'(r, rec, ctx) {
    const mut = ctx.mut && pick(r, ['low', 'high', 'fobstacle', 'fservo', 'foffset']), dt = pick(r, DTS), c = new Controller(), w = c.w, s = sampleLab1('a21');
    if (mut && mut[0] === 'f') { c.faults.setEnabled(true); c.faults.set(mut.slice(1), true); }
    if (mut === 'low') s.points.P002[1] += between(r, 3, 6);
    if (mut === 'high') s.points.P002[1] -= between(r, 10, 20);
    c.loadJobSet(s); w.addNextPaletteObject(); offsetAll(r, w, 7); play(c);
    const chk = (r() < 0.3 || (mut && mut[0] !== 'f')) ? checkAll(c) : null;
    c.selectJob('MAIN'); c.start(); const done = run(c, 90, dt, () => c.run.state !== 'running');
    const ok = c.run.state === 'done' && !w.alarmCode && w.cellStack('B') === 1 && w.cellStack('A1') === 0;
    if (!mut) rec.expect('RESULT_B1_21', ok, 'xong, 1 vật ở B, A1 trống, không alarm', `${c.run.state} alarm=${w.alarmCode} B=${w.cellStack('B')} A1=${w.cellStack('A1')}`);
    else if (mut === 'fobstacle') rec.expect('FAULT_obstacle', w.alarmCode === 4315, 'lỗi vật lạ: ALARM 4315', `alarm=${w.alarmCode} ${c.run.state}`);
    else if (mut === 'fservo') rec.expect('FAULT_servo', w.alarmCode === 5600, 'lỗi servo: ALARM 5600', `alarm=${w.alarmCode} ${c.run.state}`);
    else if (mut === 'foffset') rec.expect('FAULT_offset', w.cellStack('B') === 0 && w.cellStack('A1') === 1 && !w.alarmCode, 'vật lệch ≥ 14 mm: không hút được, vật còn ở A1', `B=${w.cellStack('B')} A1=${w.cellStack('A1')} alarm=${w.alarmCode}`);
    else rec.expect('MUT_NOT_DETECTED_' + mut, !ok, 'điểm dạy sai phải làm hỏng kết quả', 'kết quả vẫn đúng');
    if (chk && !(mut && mut[0] === 'f')) differential(rec, '2.1', chk, !ok, 'b1 2.1 ' + (mut || 'đúng'));
  },
  '2.2'(r, rec, ctx, two) {
    const mut = ctx.mut && 'pulse', dt = pick(r, DTS), c = new Controller(), w = c.w, s = sampleLab1(two ? 'a22b' : 'a22a');
    if (mut) for (const j of s.jobs) for (const l of j.lines) if (l.op === 'PULSE') l.t = 0.6;
    c.loadJobSet(s); for (let i = 0; i < 3; i++) { w.addNextPaletteObject(); } offsetAll(r, w, 6); play(c);
    const i7 = two ? r() < 0.5 : false; if (two) w.setSwitch(8, i7);
    const chk = (r() < 0.3 || mut) ? checkAll(c) : null;
    const order = [5, 6, 7].sort(() => r() - 0.5), at = order.map(() => between(r, 0, 9));
    c.selectJob('MAIN'); c.start(); let t = 0, st = 0;
    while (t < 150 && c.run.state === 'running') { c.advance(0.25, dt); t += 0.25; order.forEach((n, k) => { if (!w.sw[n] && t >= at[k]) w.setSwitch(n, true); }); }
    const cell = i7 ? 'C' : 'B', lamp = i7 ? 'OT6' : 'OT5', P = c.recorder.pulses(lamp).filter((p) => !p.open);
    if (!mut) {
      rec.expect('RESULT_B1_22', c.run.state === 'done' && !w.alarmCode && w.cellStack(cell) === 3 && w.cellStack('A1') + w.cellStack('A2') + w.cellStack('A3') === 0, `xong, 3 vật xếp ở ${cell}`, `${c.run.state} alarm=${w.alarmCode} ${cell}=${w.cellStack(cell)} A=${w.cellStack('A1') + w.cellStack('A2') + w.cellStack('A3')}`);
      rec.expect('PULSE_Q_1S', P.length === 3 && P.every((p) => nearT(p.width, 1, 0.05)), `3 xung ${lamp} dài 1 s`, P.map((p) => p.width.toFixed(3)).join(','));
    } else rec.expect('MUT_NOT_DETECTED_pulse', P.some((p) => !nearT(p.width, 1, 0.05)), 'xung sai phải đo ra khác 1 s', 'đo ra 1 s');
    if (chk) rec.expect('CHECKER_MISS', !mut || chk.issues.some((i) => i.type === 'PULSE_LEN'), 'checker phải báo PULSE_LEN', 'không báo');
    if (chk && !mut) rec.expect('CHECKER_FALSE', chk.errors === 0, 'checker không báo lỗi với job đúng', chk.issues.map((i) => i.type).join(','));
  },
};
const lab1 = (r, rec, ctx) => { const k = pick(r, ['2.1', '2.2a', '2.2b']); ctx.req = k; return k === '2.1' ? B1['2.1'](r, rec, ctx) : B1['2.2'](r, rec, ctx, k === '2.2b'); };

// =========================================================== BÀI 2
function lab2Setup(c, { ladder = 'b2_21', mode = 'remote' } = {}) {
  const mc = c.mc, w = c.world; goodProject(mc); c.loadJobSet(sampleLab2Jobs());
  mc.clearLadder(); sampleLadder(ladder).forEach((x) => mc.addRung(x)); mc.setRun(true);
  goodEthSetup(mc); fillStruct(mc, 'servoOn'); w.setMode(mode);
}
const lab2 = (r, rec, ctx) => {
  const kind = pick(r, ['2.1a', '2.1b', '1.2']); ctx.req = kind; const dt = pick(r, DTS);
  const c = new Controller(), mc = c.mc, w = c.world;
  if (kind === '2.1a') {
    const mut = ctx.mut && pick(r, ['notremote', 'badstruct']);
    lab2Setup(c, { mode: mut === 'notremote' ? 'play' : 'remote' }); if (mut === 'badstruct') mc.eth.struct.cmd = 0x99;
    if (mut === 'notremote') w.servoOnReady();
    const n = 1 + Math.floor(r() * 4); let want = 0;
    for (let i = 0; i < n; i++) { mc.pressBtn(3, true); c.advance(between(r, 0.1, 0.4), dt); mc.pressBtn(3, false); c.advance(between(r, 0.3, 0.9), dt); if (mut !== 'notremote') want = i % 2 === 0 ? 1 : 0; }
    const isOn = w.servo === 'on';
    if (!mut) rec.expect('RESULT_B2_21A', isOn === !!want, `sau ${n} lần bấm Robot On servo ${want ? 'BẬT' : 'TẮT'}`, `servo=${w.servo}`);
    else if (mut === 'badstruct') rec.expect('MUT_NOT_DETECTED_badstruct', !isOn, 'struct sai lệnh phải không bật được servo', 'servo bật');
    else rec.expect('MUT_NOT_DETECTED_notremote', w.mode !== 'remote', 'lệnh Ethernet ở PLAY: servo không đổi qua MC', 'servo=' + w.servo);
  } else if (kind === '2.1b') {
    const mut = ctx.mut && 'notremote';
    lab2Setup(c, { mode: mut ? 'play' : 'remote' }); w.addTrayObject();
    if (!mut) { mc.pressBtn(3, true); c.advance(0.3, dt); mc.pressBtn(3, false); c.advance(0.4, dt); }
    mc.setBoxSw(7, true); c.advance(between(r, 0.3, 1.2), dt);
    if (!mut) rec.expect('RESULT_B2_21B', c.run.state === 'running' && w.has('eth.job.start'), 'DI-31 → Start JOB: chương trình chạy', `state=${c.run.state}`);
    else rec.expect('MUT_NOT_DETECTED_notremote', c.run.state !== 'running', 'ngoài REMOTE thì Start JOB không chạy', 'đang chạy');
  } else {
    const mut = ctx.mut && pick(r, ['low', 'wrongpulse']);
    const set = sampleLab2Jobs(); const J = set.jobs[0];
    if (mut === 'low') set.points.P002[1] += between(r, 3, 6);
    if (mut === 'wrongpulse') J.lines.find((l) => l.op === 'PULSE').t = between(r, 0.2, 0.5);
    c.loadJobSet(set); { const o = w.spawnOnBelt(), C = LAYOUT.conveyor; o.p[0] = C.endX + between(r, -6, 6); o.p[1] = C.cy + between(r, -6, 6); } play(c); w.mcIn = [false, false, false, false, false];
    const chk = checkAll(c);
    c.selectJob('BAI2'); c.start(); let t = 0, started = between(r, 0.2, 4); w.mcIn[2] = false;
    while (t < 60 && c.run.state === 'running') { c.advance(0.25, dt); t += 0.25; if (t >= started) w.mcIn[1] = true; if (c.recorder.pulses('OT3').some((p) => !p.open)) break; }
    const onTurn = w.turntableCount(), P = c.recorder.pulses('OT3').filter((p) => !p.open);
    const ok = !w.alarmCode && c.run.state !== 'error' && onTurn === 1 && P.length >= 1 && nearT(P[0].width, 0.1, 0.02);
    if (!mut) rec.expect('RESULT_B2_12', ok, '1 vật lên mâm xoay, xung OT#3 = 100 ms, không alarm', `alarm=${w.alarmCode} ${c.run.state} mâm=${onTurn} xung=${P.map((p) => p.width.toFixed(3))}`);
    else rec.expect('MUT_NOT_DETECTED_' + mut, !ok, 'job sai phải làm hỏng kết quả', 'kết quả vẫn đúng');
    differential(rec, '1.2', chk, !ok && (mut === 'low' ? !!w.alarmCode : mut === 'wrongpulse'), 'b2 1.2 ' + (mut || 'đúng'));
  }
};

// =========================================================== BÀI 3
function lab3Setup(c, { zeroInput = true } = {}) {
  const mc = c.mc, ax = c.world.axes; goodProject(mc); mc.setRun(true);
  goodAxisSetup(mc);
  mc.clearLadder(); const lad = sampleLadder('b3_13'); (zeroInput ? lad : lad.slice(3)).forEach((x) => mc.addRung(x));
  mc.pressBtn(2, true); c.advance(0.3, 1 / 60); mc.pressBtn(2, false); c.advance(0.3, 1 / 60);   // nút SERVO ON (DI_02): Ladder bật servo A1, B1, C1
}
const lab3 = (r, rec, ctx) => {
  const kind = pick(r, ['1.1', '1.2', '2.x']); ctx.req = kind; const dt = pick(r, DTS), c = new Controller(), mc = c.mc, ax = c.world.axes, w = c.world;
  if (kind === '1.1') {
    const mut = ctx.mut && 'nozero'; lab3Setup(c, { zeroInput: !mut }); ax.phys.A1 = between(r, 5, 355);
    mc.setCode('MP0001', SAMPLE_MOTION.MP0001); mc.manualStart('MP0001'); run(c, 25, dt, () => ax.zeroDone.A1);
    const ok = ax.zeroDone.A1 && Math.abs(ax.pos('A1')) < 0.5 && !ax.alarm.A1;
    if (!mut) rec.expect('RESULT_B3_11', ok, 'về zero: A1 = 0°, không alarm', `zero=${ax.zeroDone.A1} pos=${ax.pos('A1').toFixed(2)} alarm=${ax.alarm.A1}`);
    else rec.expect('MUT_NOT_DETECTED_nozero', !ax.zeroDone.A1, 'thiếu khai báo zero input trong Ladder thì không về zero', 'vẫn zero');
  } else if (kind === '1.2') {
    lab3Setup(c); ax.phys.A1 = between(r, 5, 355); mc.setCode('MP0001', SAMPLE_MOTION.MP0001); mc.manualStart('MP0001'); run(c, 25, dt, () => ax.zeroDone.A1);
    mc.setCode('MP0002', SAMPLE_MOTION.MP0002); mc.manualStart('MP0002'); c.advance(0.3, dt);
    const k = 1 + Math.floor(r() * 4), mut = ctx.mut && 'short';
    for (let i = 0; i < k; i++) { w.setOut(3, true); c.advance(mut ? 0.002 : between(r, 0.08, 0.3), dt); w.setOut(3, false); c.advance(between(r, 1.2, 2.2), dt); }
    run(c, 8, dt); const want = 90 * k, got = ax.pos('A1');
    if (!mut) rec.expect('RESULT_B3_12', nearT(got, want, 0.6) || nearT(got, want % 360, 0.6), `${k} xung DI-12 → A1 = ${want}°`, `A1=${got.toFixed(2)}°`);
    else rec.expect('MUT_NOT_DETECTED_short', !nearT(got, want, 0.6), 'xung ngắn hơn một chu kỳ quét có thể bị bỏ sót', `A1=${got.toFixed(2)}° (đủ ${want}°)`);
  } else {
    const mut = ctx.mut && 'softlimit'; lab3Setup(c); if (mut) { mc.mpe('newProject', { name: 'X', series: 'MP3000', ctrl: 'MP3300' }); goodProject(mc); }
    mc.setCode('MPM001', SAMPLE_MOTION.MPM001); mc.manualStart('MPM001'); run(c, 90, dt, () => ax.zeroDone.A1 && ax.zeroDone.B1 && ax.zeroDone.C1);
    const okZ = ax.zeroDone.A1 && ax.zeroDone.B1 && ax.zeroDone.C1 && !Object.values(ax.alarm).some(Boolean);
    if (!mut) rec.expect('RESULT_B3_2X', okZ, 'MPM001: về zero C1 → B1 → A1, không alarm', `zero=${JSON.stringify(ax.zeroDone)} alarm=${JSON.stringify(ax.alarm)}`);
    else { ax.setSoft('B1', -100, 1); mc.setCode('MPM002', 'ABS;\nMOV[C1]0;\nMOV[B1]-1500;\n'); mc.manualStart('MPM002'); c.advance(1, dt); rec.expect('MUT_NOT_DETECTED_softlimit', ax.cfg.soft.B1[0] === -280, 'giới hạn mềm mới chưa có hiệu lực khi chưa Flash + khởi động lại', 'có hiệu lực ngay'); }
  }
};

// =========================================================== BÀI 4
const lab4 = (r, rec, ctx) => {
  const kind = pick(r, ['1', '2']); ctx.req = kind; const dt = pick(r, DTS), c = new Controller(), w = c.world, y = c.yrc;
  const mut = ctx.mut && pick(r, ['port', 'ip', 'notremote', 'unreachable']);
  const ip = mut === 'ip' ? '10.0.0.5' : '192.168.1.13', port = mut === 'port' ? 10041 : 10040;
  w.setMode(mut === 'notremote' ? 'play' : 'remote');
  const con = y.connect(ip, port, 10041);
  if (mut === 'port' || mut === 'ip') { rec.expect('MUT_NOT_DETECTED_' + mut, !con.ok, 'IP / cổng sai phải bị từ chối', 'đã kết nối'); return; }
  rec.expect('RESULT_B4_CONNECT', con.ok, 'Connect đúng IP / cổng thành công', con.error);
  const sv = y.servo(true); c.advance(0.4, dt);
  if (mut === 'notremote') { rec.expect('MUT_NOT_DETECTED_notremote', !sv.ok && w.servo !== 'on', 'ngoài REMOTE lệnh phải bị từ chối', `ok=${sv.ok} servo=${w.servo}`); return; }
  rec.expect('RESULT_B4_SERVO', sv.ok && w.servo === 'on', 'Servo ON qua UDP', sv.error || w.servo);
  if (kind === '1') { const st = y.readStatus(); rec.expect('RESULT_B4_STATUS', st.ok && y.lastStatus && y.lastStatus.servo && y.lastStatus.mode === 'REMOTE', 'đọc trạng thái: REMOTE, servo ON', JSON.stringify(y.lastStatus)); return; }
  const tgt = [between(r, 120, 260), between(r, -120, 120), between(r, 120, 260), 180, 0, 0];
  const home = y.goHome(30); run(c, 20, dt, () => !w.motion);
  const mv = y.move(mut === 'unreachable' ? 2 : 2, 60, mut === 'unreachable' ? [900, 900, 900, 180, 0, 0] : tgt); run(c, 20, dt, () => !w.motion);
  const rp = y.readPos();
  if (mut === 'unreachable') rec.expect('MUT_NOT_DETECTED_unreachable', !mv.ok || w.alarm || Math.abs(w.tcp()[0] - 900) > 50, 'điểm ngoài tầm với phải bị từ chối / không tới được', 'robot tới điểm');
  else {
    rec.expect('RESULT_B4_MOVE', mv.ok || !!mv.error, 'lệnh di chuyển có trả lời', JSON.stringify(mv.error));
    if (mv.ok && !w.alarm && rp.ok) { const e = Math.hypot(...[0, 1, 2].map((i) => y.lastPos[i] - w.tcp()[i])); rec.expect('RESULT_B4_POS', e < 0.5, 'đọc lại toạ độ khớp TCP thật (< 0.5 mm)', `sai ${e.toFixed(2)} mm`); }
  }
};

const LABS = { b1: lab1, b2: lab2, b3: lab3, b4: lab4 };
/** Chạy đúng một lượt (dùng cho test hồi quy): trả về danh sách sai lệch. */
export function runOne(lab, seed) {
  const r = rng(seed), rec = new Rec(), ctx = { mut: r() < 0.1, req: '?' };
  try { LABS[lab](r, rec, ctx); } catch (e) { rec.f.push({ type: 'CRASH', expected: 'không văng lỗi', actual: String(e.stack || e).split('\n').slice(0, 2).join(' | ') }); }
  return { req: ctx.req, failures: rec.f };
}
if (/fuzz\.mjs$/.test(process.argv[1] || '')) main();   // import (test hồi quy) thì không chạy vòng fuzz
function main() {
const labs = labArg === 'all' ? Object.keys(LABS) : [labArg];
let exit = 0;
for (const lab of labs) {
  const known = new Set(), report = []; let runs = 0, passed = 0, streak = 0, crashes = 0, mutRuns = 0; const t0 = Date.now();
  for (let i = 0; i < MAX; i++) {
    const seed = BASE + i, r = rng(seed), rec = new Rec(), ctx = { mut: r() < 0.1, req: '?' };
    try { LABS[lab](r, rec, ctx); } catch (e) { rec.f.push({ type: 'CRASH', expected: 'không văng lỗi', actual: String(e.stack || e).split('\n').slice(0, 2).join(' | ') }); crashes++; }
    runs++; if (ctx.mut) mutRuns++; let fresh = false;
    if (!rec.f.length) passed++;
    for (const f of rec.f) { const key = `${ctx.req}|${f.type}`; if (!known.has(key)) { known.add(key); fresh = true; report.push({ ...f, req: ctx.req, seed }); } }
    streak = fresh ? 0 : streak + 1;
    if (runs >= MIN && streak >= STOP) break;
  }
  console.log(`[${lab}] ${runs} lượt (${mutRuns} lượt có thao tác sai / lỗi gài), ${passed} đạt, ${runs - passed} có sai lệch; ${known.size} loại lỗi; dừng sau ${streak} lượt liên tiếp không có loại mới; ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  for (const f of report) console.log(`  ${lab} – ${f.req} – ${f.type} – mong đợi: ${f.expected} – thực tế: ${f.actual} – seed ${f.seed}`);
  if (known.size) exit = 1;
}
process.exit(exit);
}
