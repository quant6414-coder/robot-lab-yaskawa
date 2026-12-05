// ============================================================================
// checker.js - Nút "Kiểm tra" (điểm khác biệt B2): đọc JOB / Ladder / Motion, chạy thử nhanh
// không đồ họa trên một bản sao, báo lỗi theo dòng kèm gợi ý sửa.
// Mỗi lỗi có `type` cố định (dùng cho kiểm thử tự động và thống kê).
// ============================================================================
import { Controller, Program } from './lab.js';
import { limitViolation, singularity } from './robot.js';
import { DEG } from './math.js';
import { PROGRAMS } from './mc.js';
import { tr, add } from './i18n.js';

const S = (vi, en) => ({ vi, en });
add({
  'chk.btn': S('KIỂM TRA', 'CHECK'), 'chk.title': S('Kiểm tra chương trình', 'Program check'),
  'chk.ok': S('Không thấy lỗi. Chương trình qua kiểm tra nhanh (mô phỏng không đồ họa).', 'No problems found. The program passed the quick check (headless simulation).'),
  'chk.sum': S('{0} lỗi, {1} cảnh báo.', '{0} error(s), {1} warning(s).'), 'chk.close': S('Đóng', 'Close'),
  'chk.hint': S('Cách sửa', 'How to fix'), 'chk.note': S('Kiểm tra giả lập cảm biến / công tắc (người vận hành ảo) và không thay đổi chương trình hay trạm của bạn.', 'The check simulates sensors/switches (virtual operator) and changes neither your program nor your station.'),
});

/** Các loại lỗi và cách sửa gợi ý. */
export const TYPES = {
  NO_LABEL: ['error', 'Nhãn {x} không tồn tại trong job này.', 'Thêm dòng LABEL {x} hoặc sửa tên nhãn trong JUMP.'],
  DUP_LABEL: ['warn', 'Nhãn {x} bị khai báo nhiều lần.', 'Giữ một nhãn, đổi tên các nhãn còn lại.'],
  NO_JOB: ['error', 'CALL tới job {x} nhưng job này chưa có.', 'Tạo job {x} (JOB → New) hoặc sửa tên trong CALL.'],
  CALL_LOOP: ['error', 'CALL lồng vòng quanh: {x}.', 'Một job không được tự gọi lại mình trực tiếp hoặc gián tiếp.'],
  NO_POINT: ['error', 'Điểm {x} chưa có dữ liệu.', 'Dạy điểm {x} ở VARIABLE → Position Variable (TEACH + MODIFY + ENTER).'],
  POINT_LIMIT: ['error', 'Điểm {x} vượt giới hạn khớp.', 'Dạy lại điểm {x} trong tầm với của robot (xem giới hạn S, L, U, R, B, T).'],
  POINT_SINGULAR: ['warn', 'Điểm {x} gần điểm kỳ dị cổ tay (B ≈ 0°).', 'Nghiêng cổ tay (B khác 0° ít nhất vài độ) rồi dạy lại điểm {x}.'],
  PULSE_LEN: ['error', 'Xung {x} sai độ dài (đề yêu cầu {y}).', 'Sửa tham số T của PULSE cho đúng đề.'],
  MAGNET_NEVER_OFF: ['warn', 'Nam châm bật (OT#1) nhưng lệnh cuối của job không tắt nó.', 'Thêm DOUT OT#(1) OFF tại điểm thả vật.'],
  MAGNET_LEFT_ON: ['error', 'Chương trình kết thúc khi nam châm còn bật / còn giữ vật.', 'Tắt nam châm (DOUT OT#(1) OFF) tại điểm thả trước END.'],
  MAGNET_MISS: ['error', 'Bật nam châm nhưng không hút được vật nào.', 'Hạ TCP chạm mặt TRÊN của vật (nam châm chỉ hút ở mặt trên) rồi mới bật OT#1.'],
  COLLISION: ['error', 'Robot va chạm (ALARM 4315): {x}.', 'Nâng độ cao điểm trung gian, thêm điểm tiếp cận phía trên, hoặc dời đường đi tránh vật cản.'],
  LIMIT: ['error', 'Vượt giới hạn / không với tới: {x}.', 'Dạy lại điểm trong vùng làm việc; chia chuyển động thành nhiều đoạn MOVJ.'],
  SINGULAR: ['error', 'Đi qua điểm kỳ dị: {x}.', 'Dùng MOVJ thay MOVL cho đoạn này hoặc nghiêng cổ tay.'],
  WAIT_FOREVER: ['error', 'WAIT {x} chờ mãi (không có tín hiệu tới).', 'Kiểm tra chiều logic ON/OFF, nguồn tín hiệu (Ladder, băng tải, nam châm) hoặc thêm thời gian chờ T.'],
  NO_WAIT_LOOP: ['error', 'Vòng lặp không có điểm chờ.', 'Thêm TIMER hoặc WAIT vào vòng lặp.'],
  RUNTIME: ['error', 'Lỗi khi chạy: {x}.', 'Đọc thông báo, sửa dòng tương ứng.'],
  LADDER_ADDR: ['error', '{x}', 'Dùng địa chỉ hợp lệ (DI_xx chỉ làm tiếp điểm; DO_xx, MB, SB… làm cuộn dây).'],
  MOTION_SYNTAX: ['error', 'Motion: {x}', 'Sửa cú pháp dòng này (xem Bảng lệnh Motion).'],
  MOTION_BUSY_LOOP: ['warn', 'Motion: vòng WHILE không có IOW / TIM / MOV: quét liên tục.', 'Thêm IOW chờ tín hiệu hoặc TIM trong vòng lặp.'],
  MOTION_LIMIT: ['error', 'Motion: MOV tới {x} vượt giới hạn mềm {y}.', 'Giảm khoảng chạy hoặc cài lại giới hạn mềm đúng.'],
};
const fill = (s, x, y) => s.replace('{x}', x ?? '').replace('{y}', y ?? '');

function rng(seed) { let a = (seed >>> 0) || 1; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

function mk(issues, type, where, line, x, y) {
  const [sev, msg, hint] = TYPES[type];
  if (issues.some((i) => i.type === type && i.where === where && i.line === line && i.x === x)) return;
  issues.push({ type, sev, where, line, x, y, msg: fill(msg, x, y), hint: fill(hint, x, y) });
}

/** Nhận diện lỗi dừng chương trình từ văn bản lỗi của mô phỏng. */
export function classifyRun(text) {
  const s = String(text || '');
  if (/kỳ dị/i.test(s)) return 'SINGULAR';
  if (/hành trình|giới hạn|không với|ngoài tầm|vượt/i.test(s)) return 'LIMIT';
  if (/4315|COLLISION|chạm/i.test(s)) return 'COLLISION';
  if (/Vòng lặp không có điểm chờ/.test(s)) return 'NO_WAIT_LOOP';
  if (/giới hạn|tầm|không với|vượt/i.test(s)) return 'LIMIT';
  return 'RUNTIME';
}

// ---- kiểm tra tĩnh ---------------------------------------------------------
export function checkStatic(ctl) {
  const issues = [];
  const jobs = ctl.jobs;
  for (const [name, p] of Object.entries(jobs)) {
    const where = (i) => `JOB ${name} dòng ${String(i).padStart(4, '0')}`;
    const labels = {};
    p.lines.forEach((l, i) => { if (l.op === 'LABEL') { if (labels[l.name] != null) mk(issues, 'DUP_LABEL', where(i), i, l.name); labels[l.name] = i; } });
    let lastMag = null;
    p.lines.forEach((l, i) => {
      if (l.op === 'JUMP' && labels[l.label] == null) mk(issues, 'NO_LABEL', where(i), i, l.label);
      if (l.op === 'CALL' && !jobs[l.job]) mk(issues, 'NO_JOB', where(i), i, l.job);
      if (l.op === 'MOVJ' || l.op === 'MOVL') {
        const q = ctl.pointOf(l.p);
        if (!q) mk(issues, 'NO_POINT', where(i), i, l.p);
        else {
          const qr = q.map((v) => v * DEG);
          if (limitViolation(qr) >= 0) mk(issues, 'POINT_LIMIT', where(i), i, l.p);
          else if (singularity(qr) === 'wrist') mk(issues, 'POINT_SINGULAR', where(i), i, l.p);
        }
      }
      if (l.op === 'PULSE') {
        const want = l.n === 3 ? 0.1 : (l.n === 5 || l.n === 6) ? 1 : null;
        if (want != null && Math.abs(l.t - want) > want * 0.05 + 1e-9) mk(issues, 'PULSE_LEN', where(i), i, `OT#${l.n} T=${l.t}`, `${want} s`);
      }
      if (l.op === 'DOUT' && l.n === 1) lastMag = l.on ? i : null;
    });
    if (lastMag != null) mk(issues, 'MAGNET_NEVER_OFF', where(lastMag), lastMag);
  }
  // CALL vòng
  const seen = new Set();
  const dfs = (n, path) => {
    if (path.includes(n)) { mk(issues, 'CALL_LOOP', `JOB ${path[0]}`, null, [...path.slice(path.indexOf(n)), n].join(' → ')); return; }
    if (seen.has(n + '|' + path.join())) return; seen.add(n + '|' + path.join());
    for (const l of (jobs[n] ? jobs[n].lines : [])) if (l.op === 'CALL' && jobs[l.job]) dfs(l.job, [...path, n]);
  };
  for (const n of Object.keys(jobs)) dfs(n, []);
  // Ladder
  try { for (const e of ctl.mc.validateLadder()) mk(issues, 'LADDER_ADDR', `Ladder rung ${e.rung + 1}`, e.rung, e.text); } catch (e) { /* bỏ qua */ }
  // Motion
  for (const n of PROGRAMS) {
    const code = String(ctl.mc.code[n] || ''); if (!code.trim()) continue;
    const r = ctl.mc.compile(n);
    if (!r.ok) mk(issues, 'MOTION_SYNTAX', `Motion ${n} dòng ${r.line}`, r.line, r.error);
    const lines = code.split(/\r?\n/); let depth = 0, hasWait = false, whileLine = -1;
    lines.forEach((s, i) => {
      const u = s.trim().toUpperCase();
      if (/^WHILE\b/.test(u)) { if (depth === 0) { whileLine = i + 1; hasWait = false; } depth++; }
      else if (/^WEND\b/.test(u)) { depth--; if (depth === 0 && !hasWait) mk(issues, 'MOTION_BUSY_LOOP', `Motion ${n} dòng ${whileLine}`, whileLine); }
      else if (depth > 0 && /^(IOW|TIM|MOV|MVS|ZRN|DWL)/.test(u)) hasWait = true;
    });
  }
  return issues;
}

// ---- bản sao để chạy thử ------------------------------------------------------
export function cloneForCheck(ctl) {
  const c = new Controller();
  c.jobs = {};
  for (const [n, p] of Object.entries(ctl.jobs)) { const q = new Program(n); q.points = JSON.parse(JSON.stringify(p.points || {})); q.lines = JSON.parse(JSON.stringify(p.lines)); c.jobs[n] = q; }
  c.pvar = JSON.parse(JSON.stringify(ctl.pvar)); c.pvType = { ...ctl.pvType }; c.bvar = ctl.bvar.slice();
  c.main = c.jobs[ctl.main.name]; c.program = c.main; c.cursor = 0;
  c.world.objects = structuredClone(ctl.world.objects || []);
  c.world.nextId = ctl.world.nextId;
  c.world.q = ctl.world.q.slice();
  if (ctl.world.axes) { c.world.axes.phys = { ...ctl.world.axes.phys }; }
  return c;
}

/** Chạy thử không đồ họa. `seed` quyết định thao tác của người vận hành ảo. */
export function checkDynamic(ctl, { seed = 1, maxSec = 40, dt = 1 / 60 } = {}) {
  const issues = [];
  const c = cloneForCheck(ctl), w = c.world, rand = rng(seed);
  const usesMc = !!ctl.world.mcIn;
  w.setMode('play'); w.servoOnReady();
  if (usesMc) w.mcIn = [false, false, false, false, false];
  w.forceIn = {};
  if (!c.start()) return { issues, ran: false };
  let t = 0, nextDrv = 0, magEdge = null, prevMag = !!w.out[1], blockT = 0, lastKey = '';
  const where = () => `JOB ${c.program.name} dòng ${String(c.run.pc ?? 0).padStart(4, '0')}`;
  while (t < maxSec && (c.run.state === 'running' || c.run.state === 'paused')) {
    if (t >= nextDrv) {                       // người vận hành ảo
      nextDrv = t + 0.5;
      for (let n = 3; n <= 8; n++) if (rand() < 0.3) w.sw[n] = !w.sw[n];
      if (usesMc) { for (let n = 1; n <= 4; n++) if (rand() < 0.35) w.mcIn[n] = !w.mcIn[n]; }
      else w.forceIn[1] = (t % 3) < 1.5;     // cảm biến băng tải ảo
    }
    c.step(dt); t += dt;
    const mag = !!w.out[1];
    if (mag && !prevMag) magEdge = { t, where: where() , line: c.run.pc - 1 };
    prevMag = mag;
    if (magEdge && t - magEdge.t > 0.1) {
      const tp = w.tcp(), near = w.objects.some((o) => o.state !== 'held' && o.p && Math.hypot(o.p[0] - tp[0], o.p[1] - tp[1]) < 60);
      if (!w.held && near) mk(issues, 'MAGNET_MISS', magEdge.where.replace(/dòng \d+/, 'dòng ' + String(Math.max(0, magEdge.line)).padStart(4, '0')), magEdge.line);
      magEdge = null;
    }
    const r = c.run;
    if (r.wait && r.wait.kind === 'wait' && !r.wait.t) {
      const key = c.program.name + r.pc; if (key !== lastKey) { lastKey = key; blockT = t; }
      if (t - blockT > 25) { mk(issues, 'WAIT_FOREVER', where(), r.pc, `IN#(${r.wait.n}) ${r.wait.on ? 'ON' : 'OFF'}`); break; }
    } else { lastKey = ''; }
  }
  const r = c.run;
  if (r.state === 'error') mk(issues, classifyRun(r.error), where(), r.pc, r.error);
  else if (r.state === 'done' && (w.out[1] || w.held)) mk(issues, 'MAGNET_LEFT_ON', `JOB ${c.main.name} (END)`, null);
  return { issues, ran: true, state: r.state, simT: t };
}

export function checkAll(ctl, opts = {}) {
  const st = checkStatic(ctl);
  const hasBlocking = st.some((i) => i.sev === 'error' && ['NO_LABEL', 'NO_JOB', 'CALL_LOOP', 'NO_POINT'].includes(i.type));
  let dyn = { issues: [] };
  if (opts.dynamic !== false && !hasBlocking) { try { dyn = checkDynamic(ctl, opts); } catch (e) { dyn = { issues: [] }; } }
  const issues = [...st, ...dyn.issues];
  return { issues, errors: issues.filter((i) => i.sev === 'error').length, warns: issues.filter((i) => i.sev === 'warn').length, ran: !!dyn.ran };
}

// ---- giao diện ------------------------------------------------------------------
export function openCheckDialog(app) {
  const res = checkAll(app.ctl);
  let dlg = document.getElementById('chkdlg'); if (dlg) dlg.remove();
  const h = (tag, attrs = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) { if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (v != null && v !== false) e.setAttribute(k, v === true ? '' : v); } for (const x of kids.flat()) if (x != null) e.append(x); return e; };
  dlg = h('div', { id: 'chkdlg', class: 'chkdlg', 'data-key': 'CHK_DIALOG' });
  const body = h('div', { class: 'chkbody' });
  if (!res.issues.length) body.append(h('p', { class: 'chkok' }, '✓ ' + tr('chk.ok')));
  else {
    body.append(h('p', {}, tr('chk.sum', res.errors, res.warns)));
    for (const i of res.issues) {
      body.append(h('div', { class: 'chkitem ' + i.sev, 'data-type': i.type, onclick: () => { const m = /^JOB (\S+) dòng (\d+)/.exec(i.where); if (m && app.ctl.jobs[m[1]] && app.ctl.run.state !== 'running') { app.ctl.selectJob(m[1]); app.ctl.cursor = +m[2]; } } },
        h('b', {}, (i.sev === 'error' ? '✗ ' : '⚠ ') + i.where), h('div', {}, i.msg), h('div', { class: 'chkfix' }, tr('chk.hint') + ': ' + i.hint)));
    }
  }
  dlg.append(h('div', { class: 'chkhead' }, tr('chk.title'), h('button', { 'data-key': 'CHK_CLOSE', onclick: () => dlg.remove() }, tr('chk.close'))), body, h('div', { class: 'mchint' }, tr('chk.note')));
  document.body.append(dlg);
  return res;
}
