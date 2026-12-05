// ============================================================================
// autopilot.js - "Người dùng ảo": làm hết 4 bài bằng cách BẤM PHÍM trên tay cầm
// (đi qua Pendant.press giống như người bấm chuột), dùng cho kiểm thử tự chấm đủ bước.
// io = { press(key, down), wait(sec), ctl, pendant, tray(), snap(), runPC(code), setSwitch(n,on), reset() }
// Trong Node: wait = ctl.advance. Trong trình duyệt: dùng chung hàm này, press
// là sự kiện chuột thật lên nút trên trang.
// ============================================================================
import { pointAt, SAMPLE_PC_CODE, lab1Points, sampleLab1, formatLine, lab2Points, sampleLab2Robot } from './lab.js';
import { sampleLadder, fillStruct, goodAxisSetup, SAMPLE_MOTION, ETH_FIELDS, ETH_TEMPLATES } from './mc.js';
import { DEG } from './math.js';
import { fkPose } from './robot.js';
import { JOINT_NAMES, JOG, LAYOUT, OBJ_SIZE } from './config.js';
const PAL = LAYOUT.palette;

import { INFORM_GROUPS } from './pendant.js';

export class Autopilot {
  constructor(io) { this.io = io; this.log = (s) => (io.log ? io.log(s) : null); }
  get w() { return this.io.ctl.world; }
  get pd() { return this.io.pendant; }

  async tap(key, sec = 0.05) { this.io.press(key, true); await this.io.wait(sec); this.io.press(key, false); await this.io.wait(0.02); }
  async hold(key, sec) { this.io.press(key, true); await this.io.wait(sec); this.io.press(key, false); }
  async type(str) { for (const c of str) await this.tap(c, 0.01); }

  /** Chú thích cho chế độ "Xem tự làm". */
  say(text) { this.log(text); if (this.io.caption) this.io.caption(text); }
  async until(fn, maxSec, step = 0.2) { for (let t = 0; t < maxSec && !fn(); t += step) await this.io.wait(step); }

  // ---- thao tác cơ bản trên tay cầm ------------------------------------------------
  async servoOn() {
    if (this.w.mode !== 'teach') await this.tap('MODE_TEACH');
    this.io.press('ENABLE', false);
    if (this.w.alarm && this.w.alarmCode) await this.tap('RESET_ALARM');
    await this.tap('SERVO_ON_READY');
    this.io.press('ENABLE', true);
    await this.io.wait(0.2);
  }
  async coord(name) { for (let i = 0; i < 5 && this.w.coord !== name; i++) await this.tap('COORD'); }
  async speed(name) {
    const order = ['INCH', 'LOW', 'MED', 'HIGH'];
    for (let i = 0; i < 6 && this.w.speedName !== name; i++) await this.tap(order.indexOf(this.w.speedName) < order.indexOf(name) ? 'HIGH' : 'LOW', 0.01);
  }
  async fast() { await this.speed('HIGH'); }
  /** Mở màn hình qua menu chạm: nhóm (JOB, VARIABLE, IN/OUT, ROBOT) → mục. */
  async menu(group, screen) { await this.tap('MENU_' + group); await this.tap('SUB_' + screen); }
  async openScreen(name) {
    const g = { job: 'JOB', jobsel: 'JOB', jobnew: 'JOB', pvar: 'VARIABLE', gin: 'IN/OUT', gout: 'IN/OUT', inout: 'IN/OUT', robot: 'ROBOT', home: 'ROBOT' }[name];
    await this.menu(g, name === 'inout' ? 'gout' : name);
  }

  /** Chạy tay theo KHỚP tới góc đích (độ), xa thì nhanh, gần thì chậm dần tới INCH. */
  async jogTo(targetDeg, tol = 0.03) {
    await this.coord('joint');
    const w = this.w;
    for (let guard = 0; guard < 3000; guard++) {
      const errs = targetDeg.map((t, i) => t - w.q[i] / DEG);
      const maxErr = Math.max(...errs.map(Math.abs));
      if (maxErr <= tol) return;
      if (w.alarmCode) throw new Error('jogTo: alarm ' + w.alarmCode);
      await this.speed(maxErr > 15 ? 'HIGH' : maxErr > 3 ? 'LOW' : 'INCH');
      const speed = JOG.jointDegPerSec[w.speedLevel];
      for (let i = 0; i < 6; i++) {
        if (Math.abs(errs[i]) > tol) {
          const sec = Math.min(0.3, Math.max(1 / 120, Math.abs(errs[i]) / speed));
          await this.hold('J' + (i + 1) + (errs[i] > 0 ? '+' : '-'), sec);
        }
      }
    }
    throw new Error('jogTo không hội tụ: ' + w.q.map((v) => (v / DEG).toFixed(1)));
  }
  async toHomeByJog() { await this.jogTo([0, 0, 0, 0, 0, 0]); }

  /** Chạy tay theo hệ CARTESIAN tới (x,y,z): từng trục, xa nhanh, gần Chậm / Rất chậm (Lưu ý Bài 1). */
  async cartTo(x, y, z, tol = 0.25) {
    await this.coord('base');
    const w = this.w;
    const keyOf = ['J1', 'J2', 'J3'];
    for (let guard = 0; guard < 600; guard++) {
      const p = w.tcp(), e = [x - p[0], y - p[1], z - p[2]];
      if (Math.max(...e.map(Math.abs)) <= tol) return;
      if (w.alarmCode) throw new Error('cartTo: alarm ' + w.alarmCode);
      // đi theo Z lên trước khi đi ngang, xuống sau cùng
      const order = e[2] > 0 ? [2, 0, 1] : [0, 1, 2];
      const i = order.find((k) => Math.abs(e[k]) > tol);
      const d = Math.abs(e[i]);
      await this.speed(d > 60 ? 'HIGH' : d > 8 ? 'LOW' : 'INCH');
      const v = JOG.cartMmPerSec[w.speedLevel];
      await this.hold(keyOf[i] + (e[i] > 0 ? '+' : '-'), Math.min(0.4, Math.max(1 / 120, d / v)));
    }
    throw new Error('cartTo không hội tụ');
  }

  /** Bật / tắt OUT#n: IN/OUT → General Purpose Output, con trỏ tới OUT#n, INTERLOCK + SELECT. */
  async outToggle(n) {
    if (this.pd.screen !== 'gout') await this.menu('IN/OUT', 'gout');
    for (let i = 0; i < 8 && this.pd.ioCursor !== n; i++) await this.tap(this.pd.ioCursor < n ? 'DOWN' : 'UP', 0.01);
    this.io.press('INTERLOCK', true); await this.io.wait(0.05);
    await this.tap('SELECT');
    this.io.press('INTERLOCK', false); await this.io.wait(0.1);
  }
  async magnet(on) { if (!!this.w.out[1] !== on) await this.outToggle(1); }

  /** Về HOME: ROBOT → Work Home Pos, giữ FWD tới khi mọi khớp = 0. */
  async workHome() {
    await this.menu('ROBOT', 'home');
    await this.speed('HIGH');
    this.io.press('FWD', true);
    await this.until(() => this.w.q.every((q) => Math.abs(q) < 0.05 * DEG) && !this.w.motion, 60, 0.1);
    this.io.press('FWD', false);
    await this.io.wait(0.1);
  }

  /** Dạy biến vị trí Pnnn: VARIABLE → Position Variable, PAGE tới điểm, SELECT kiểu ROBOT, đưa robot tới, MODIFY + ENTER. */
  async teachPoint(n, moveTo) {
    await moveTo();
    if (this.pd.screen !== 'pvar') await this.menu('VARIABLE', 'pvar');
    for (let i = 0; i < 130 && this.pd.pv !== n; i++) {
      if (this.pd.pv > n) { this.io.press('SHIFT', true); await this.tap('PAGE', 0.01); this.io.press('SHIFT', false); } else await this.tap('PAGE', 0.01);
    }
    if (this.io.ctl.pvType['P' + String(n).padStart(3, '0')] !== 'ROBOT') {
      await this.tap('SELECT');
      for (let i = 0; i < 6 && this.pd.pvPop && this.pd.pvPop.index !== 2; i++) await this.tap('DOWN', 0.01);
      await this.tap('SELECT');
    }
    await this.tap('MODIFY'); await this.tap('ENTER');
  }

  /** JOB → Create New Job: SELECT JOB NAME, bàn phím màn hình, ENTER, EXECUTE. */
  async createJob(name) {
    await this.menu('JOB', 'jobnew');
    await this.tap('SELECT');
    for (const ch of name) await this.tap('VK_' + ch, 0.01);
    await this.tap('ENTER');
    await this.tap('SELECT');
  }
  async selectJob(name) {
    await this.menu('JOB', 'jobsel');
    const names = this.io.ctl.jobNames();
    await this.tap('JSEL_' + names.indexOf(name));
  }
  /** Chọn lệnh trong INFORM LIST theo nhóm. */
  async inform(op) {
    await this.tap('INFORM_LIST');
    const g = INFORM_GROUPS.findIndex((x) => x[1].includes(op)), i = INFORM_GROUPS[g][1].indexOf(op);
    for (let k = 0; k < g; k++) await this.tap('DOWN', 0.01);
    await this.tap('SELECT');
    for (let k = 0; k < i; k++) await this.tap('DOWN', 0.01);
    await this.tap('SELECT');
  }
  /** Đặt một thông số của dòng đệm: ←/→ tới thông số, SELECT, (gõ số, ENTER). */
  async param(f, val) {
    if (f === 'job' && !this.io.ctl.jobs[val]) throw new Error('CALL: job ' + val + ' chưa có');
    const fs = () => this.pd.fields();
    for (let k = 0; k < 8 && this.pd.fieldName() !== f; k++) await this.tap('RIGHT', 0.01);
    if (this.pd.fieldName() !== f) throw new Error('Không có thông số ' + f);
    const b = this.pd.buffer;
    if (f === 'on') { if (!!b.on !== !!val) await this.tap('SELECT'); return; }
    if (f === 'cond') { for (let k = 0; k < 3 && String(this.pd.buffer.cond) !== String(val); k++) await this.tap('SELECT'); return; }
    if (f === 'job') { for (let k = 0; k < 30 && this.pd.buffer.job !== val; k++) await this.tap('SELECT', 0.01); return; }
    await this.tap('SELECT');
    await this.type(String(val));
    await this.tap('ENTER');
    void fs;
  }
  /** Chèn một dòng lệnh: spec theo dạng dòng của lab.js (op, p, vj, pl, n, on, t, job, cond, label, b, v). */
  async insertLine(l) {
    await this.inform(l.op === 'LABEL' ? 'LABEL' : l.op);
    const num = (p) => +String(p).replace(/\D/g, '');
    const setCond = async (c) => {
      if (!c) { await this.param('cond', null); return; }
      if (c.b != null) { await this.param('cond', 'B'); await this.param('cb', c.b); await this.param('cv', c.v); } else { await this.param('cond', 'IN'); await this.param('n', c.n); await this.param('on', c.on); }
    };
    switch (l.op) {
      case 'MOVJ': await this.param('p', num(l.p)); await this.param('vj', l.vj); if (l.pl != null) await this.param('pl', l.pl); break;
      case 'MOVL': await this.param('p', num(l.p)); await this.param('v', l.v); if (l.pl != null) await this.param('pl', l.pl); break;
      case 'DOUT': await this.param('n', l.n); await this.param('on', l.on); break;
      case 'PULSE': await this.param('n', l.n); await this.param('t', l.t); break;
      case 'WAIT': await this.param('n', l.n); await this.param('on', l.on); break;
      case 'TIMER': await this.param('t', l.t); break;
      case 'CALL': await this.param('job', l.job); await setCond(l.cond); break;
      case 'RET': await setCond(l.cond); break;
      case 'JUMP': await this.param('label', num(l.label)); await setCond(l.cond); break;
      case 'LABEL': await this.param('label', num(l.name)); break;
      case 'SET': case 'ADD': await this.param('b', l.b); await this.param('val', l.v); break;
      default: break;
    }
    await this.tap('INSERT'); await this.tap('ENTER');
  }
  /** Viết một job: tạo job (nếu chưa có), đưa con trỏ về NOP, chèn lần lượt các dòng. */
  async writeJob(prog) {
    if (!this.io.ctl.jobs[prog.name]) await this.createJob(prog.name); else await this.selectJob(prog.name);
    for (let i = 0; i < 80 && this.io.ctl.cursor > 0; i++) await this.tap('UP', 0.005);
    for (const l of prog.lines) if (l.op !== 'NOP' && l.op !== 'END') await this.insertLine(l);
  }

  // ------------------------------------------------------------------ Bài 1
  /** Gắp từ ô nguồn và thả ở ô đích (layer 1..3) bằng tay, hệ Cartesian. */
  async carryByHand(from, to, layer) {
    const P = LAYOUT.palette, [x, y] = P.cells[from], [x2, y2] = P.cells[to];
    const contact = P.h + OBJ_SIZE, safe = contact + 3 * OBJ_SIZE + 40;
    this.say(`Gắp ${from} thả vào ${to}: hạ nam châm chạm mặt trên vật (Chậm / Rất chậm)`);
    await this.cartTo(x, y, safe);
    await this.cartTo(x, y, contact);
    await this.magnet(true);
    await this.cartTo(x, y, safe);
    await this.cartTo(x2, y2, safe);
    await this.cartTo(x2, y2, contact + (layer - 1) * OBJ_SIZE);
    await this.magnet(false);
    await this.io.wait(0.2);
    await this.cartTo(x2, y2, safe);
  }

  async lab1() {
    this.log('Bài 1');
    const pts = lab1Points();
    this.say('4.1 Bước 1–4: gạt khóa sang TEACH, COORD, FAST/SLOW, SERVO ON READY rồi giữ nhẹ ENABLE');
    await this.servoOn();
    await this.tap('COORD'); await this.coord('joint');
    this.say('4.1 Bước 6: IN/OUT → General Purpose Output, OUT#01, INTERLOCK + SELECT');
    await this.outToggle(1); await this.io.wait(0.3); await this.outToggle(1);
    this.say('Yêu cầu 1.1a: hệ Joint, tốc độ Trung bình, chạy từng khớp S, L, U, R, B, T');
    await this.speed('MED');
    for (let i = 0; i < 6; i++) { await this.hold('J' + (i + 1) + '+', 0.4); await this.hold('J' + (i + 1) + '-', 0.4); }
    this.say('4.1 Bước 7: ROBOT → Work Home Pos, giữ FWD tới khi mọi khớp bằng 0');
    await this.hold('J2+', 0.4);
    await this.workHome();
    this.say('Yêu cầu 1.1b: hệ Cartesian, chạy X, Y, Z, Rx, Ry, Rz');
    await this.coord('base'); await this.speed('MED');
    for (let i = 0; i < 6; i++) { await this.hold('J' + (i + 1) + '-', 0.5); await this.hold('J' + (i + 1) + '+', 0.5); }
    this.say('Yêu cầu 1.1c: hệ Tool, chạy từng trục, so với Cartesian');
    await this.coord('tool');
    for (let i = 0; i < 6; i++) { await this.hold('J' + (i + 1) + '-', 0.5); await this.hold('J' + (i + 1) + '+', 0.5); }
    await this.workHome();

    this.say('Yêu cầu 1.2a: đặt vật ở A1, A2; gắp A1 thả vào B, A2 thả vào C');
    await this.io.ui('BTN_PAL2'); await this.io.wait(0.5);
    await this.carryByHand('A1', 'B', 1);
    await this.carryByHand('A2', 'C', 1);
    this.say('Yêu cầu 1.2b: đặt vật ở A1, A2, A3; xếp chồng ở B');
    await this.io.ui('BTN_PAL3'); await this.io.wait(0.5);
    await this.carryByHand('A1', 'B', 1);
    await this.carryByHand('A2', 'B', 2);
    await this.carryByHand('A3', 'B', 3);
    await this.workHome();

    this.say('Yêu cầu 2.1 – Teach: VARIABLE → Position Variable, dạy P000, P001, P002, P007, P008');
    const xyzOf = (k) => { const F = fkPose(pts[k].map((d) => d * DEG)); return F.p; };
    const toq = (k) => async () => {
      const [x, y, z] = xyzOf(k);
      await this.cartTo(this.w.tcp()[0], this.w.tcp()[1], Math.max(z, LAYOUT.palette.h + OBJ_SIZE * 4 + 40));
      await this.cartTo(x, y, Math.max(z, LAYOUT.palette.h + OBJ_SIZE * 4 + 40));
      await this.cartTo(x, y, z, 0.15);
    };
    await this.io.ui('BTN_PAL2'); await this.io.wait(0.3);
    await this.teachPoint(0, async () => { await this.workHome(); });
    for (const n of [1, 2, 7, 8]) await this.teachPoint(n, toq('P' + String(n).padStart(3, '0')));
    await this.workHome();
    this.say('Yêu cầu 2.1 – Program: tạo job PICK-A1, PLACE-B, MAIN và viết lệnh bằng INFORM LIST');
    const set = sampleLab1('a21');
    for (const name of ['PICK-A1', 'PLACE-B', 'MAIN']) await this.writeJob(set.jobs.find((j) => j.name === name));
    this.say('Yêu cầu 2.1 – Test: mở MAIN, giữ INTERLOCK + TEST START');
    await this.io.ui('BTN_PAL2'); await this.io.wait(0.5);
    await this.selectJob('MAIN');
    await this.servoOn();
    this.io.press('INTERLOCK', true); this.io.press('TEST_START', true);
    await this.until(() => this.io.ctl.run.state !== 'running', 300, 0.2);
    this.io.press('TEST_START', false); this.io.press('INTERLOCK', false);
    await this.workHome();
    this.say('Yêu cầu 2.1 – Play: JOB → Select Job → MAIN, PLAY, SERVO ON READY, START');
    await this.io.ui('BTN_PAL2'); await this.io.wait(0.5);
    await this.selectJob('MAIN');
    await this.playStart();
    await this.until(() => this.io.ctl.run.state !== 'running', 300, 0.2);

    for (const kind of ['a22a', 'a22b']) {
      this.say(kind === 'a22a' ? 'Yêu cầu 2.2a: dạy P003–P006, P009, P010; viết job; bật I4, I5, I6 ngẫu nhiên' : 'Yêu cầu 2.2b: thêm I7 chọn B hoặc C (P011–P014)');
      await this.servoOn();
      const need = kind === 'a22a' ? [3, 4, 5, 6, 9, 10] : [11, 12, 13, 14];
      for (const n of need) await this.teachPoint(n, toq('P' + String(n).padStart(3, '0')));
      await this.workHome();
      const s2 = sampleLab1(kind);
      const txt = (p) => p.lines.map(formatLine).join('|');
      const ordered = s2.jobs.filter((j) => j.name !== 'MAIN').concat(s2.jobs.filter((j) => j.name === 'MAIN'));
      for (const j of ordered) {
        const cur = this.io.ctl.jobs[j.name];
        if (cur && txt(cur) === txt(j)) continue;
        if (cur) await this.clearJob(j.name);
        await this.writeJob(j);
      }
      for (let i = 5; i <= 8; i++) if (this.w.sw[i]) await this.io.ui('SW' + i);
      await this.io.ui('BTN_PAL3'); await this.io.wait(0.5);
      await this.selectJob('MAIN');
      await this.playStart();
      const order = kind === 'a22a' ? [6, 5, 7] : [5, 7, 6];
      for (const [k, sw] of order.entries()) {
        if (kind === 'a22b') { const wantC = k === 1; if (!!this.w.sw[8] !== wantC) await this.io.ui('SW8'); }
        await this.io.ui('SW' + sw);
        const before = this.io.ctl.bvar[0] + this.io.ctl.bvar[4];
        await this.until(() => this.io.ctl.bvar[0] + this.io.ctl.bvar[4] > before || this.io.ctl.run.state !== 'running', 120, 0.2);
      }
      await this.until(() => this.io.ctl.run.state !== 'running', 120, 0.2);
      await this.io.wait(1.2);
      this.log(`${kind}: ${this.io.ctl.run.state} ${this.io.ctl.run.error || ''} B=${JSON.stringify(this.w.cellCounts())} bvar=${this.io.ctl.bvar.slice(0, 5)}`);
      for (let i = 5; i <= 8; i++) if (this.w.sw[i]) await this.io.ui('SW' + i);
    }
  }
  /** Xóa hết lệnh của một job (DELETE + ENTER từng dòng). */
  async clearJob(name) {
    await this.selectJob(name);
    for (let g = 0; g < 200 && this.io.ctl.program.lines.length > 2; g++) {
      this.io.ctl.cursor; await this.tap('DOWN', 0.005);
      await this.tap('DELETE', 0.005); await this.tap('ENTER', 0.005);
      for (let i = 0; i < 3; i++) await this.tap('UP', 0.005);
    }
  }
  async playStart() {
    this.io.press('ENABLE', false);
    await this.tap('MODE_PLAY');
    await this.tap('SERVO_ON_READY');
    await this.tap('START');
  }

  // ------------------------------------------------------------------ Bài 2 và Bài 3 (MP3300)
  get mc() { return this.io.ctl.mc; }
  sync() { if (this.io.mcSync) this.io.mcSync(); }
  /** Nhấn một nút trên Control Panel (0 START, 1 STOP, 2 Servo_ON, 3 Robot_ON). */
  async pbtn(i, sec = 0.2) { this.mc.pressBtn(i, true); await this.io.wait(sec); this.mc.pressBtn(i, false); await this.io.wait(0.1); }
  loadLadder(kind) { const mc = this.mc; mc.clearLadder(); sampleLadder(kind).forEach((r) => mc.addRung(r)); this.sync(); }
  /** Bật / tắt OT#3 của robot bằng màn hình IN/OUT của tay cầm. */
  async toggleOT3() { await this.tap('MODE_TEACH'); await this.openScreen('inout'); await this.tap('DOWN'); await this.tap('DOWN'); await this.tap('SELECT'); }
  async playRobot() {
    this.io.press('ENABLE', false);
    await this.tap('MODE_PLAY');
    await this.tap('SERVO_ON_READY');
    await this.tap('START');
  }

  /** Chạy tay Cartesian tới (x,y,z) an toàn: lên cao trước, đi ngang, rồi xuống. */
  async safeCart(x, y, z, high = 160) {
    const p = this.w.tcp();
    const hz = Math.max(high, z);
    if (Math.abs(p[2] - hz) > 0.5) await this.cartTo(p[0], p[1], hz);
    await this.cartTo(x, y, hz);
    await this.cartTo(x, y, z, 0.15);
  }
  /** Đưa TCP tới (x,y,z) khi dạy điểm: vùng mâm xoay đi Cartesian trên cao (tránh trục C thanh trượt), vùng khác chạy khớp tới gần rồi Cartesian. */
  async approach(x, y, z) {
    if (y > 60) { const p = this.w.tcp(); await this.cartTo(p[0], p[1], 220); await this.cartTo(x, y, 220); await this.cartTo(x, y, z, 0.15); return; }
    await this.jogTo(pointAt(x, y, Math.max(z + 40, 120)), 0.3); await this.cartTo(x, y, z, 0.15);
  }
  async uiHold(key, sec = 0.2) { await this.io.ui(key, true); await this.io.wait(sec); await this.io.ui(key, false); await this.io.wait(0.1); }
  async ui(key, val) { await this.io.ui(key, val); await this.io.wait(0.02); }

  // ------------------------------------------------------------------ Bài 2
  async lab2() {
    this.log('Bài 2');
    const w = this.w, mc = this.mc, ctl = this.io.ctl;
    this.say('3.1: nhập MW00000…MW00003 và giải nghĩa thanh ghi');
    for (const [i, v] of ['2C3D', '9AD4', '9DE6', 'C001'].entries()) await this.ui('MW' + i, v);
    await this.ui('MW_DECODE');
    this.say('3.2: MPE720 – New Project, Module Configuration (218IFD, LIO-04), Save to Project, Ctrl + S');
    await this.ui('MPE_NAME', 'BAI2'); await this.ui('MPE_SERIES', 'MP3000'); await this.ui('MPE_CTRL', 'MP3300');
    for (const k of ['MPE_NEW', 'MPE_IFD', 'MPE_LIO', 'MPE_LIOSAVE', 'MPE_TOPROJ', 'MPE_SAVE']) await this.ui(k);
    this.say('3.3: điền khung bật servo, tắt servo, bắt đầu JOB');
    const hex = (k, v) => (k === 'res2' ? '0x' + v : '0x' + Number(v).toString(16).toUpperCase());
    for (const col of ['servoOn', 'servoOff', 'startJob']) for (const f of ETH_FIELDS) await this.ui(`F33_${col}_${f.k}`, hex(f.k, ETH_TEMPLATES[col][f.k]));
    await this.ui('F33_CHECK');

    this.say('Yêu cầu 1.1: Ladder băng tải, cảm biến DI_11, bắt tay DI_12 / DI_24');
    await this.ui('MC_SAMPLE', 'b2_11');
    if (!mc.run) await this.ui('MC_RUN');
    await this.uiHold('MCBTN_START');
    await this.ui('BTN_BELT');
    await this.until(() => w.has('mc.do1.on'), 60);
    await this.ui('BTN_CLEAR');
    await this.until(() => w.has('mc.do1.off'), 10);
    await this.servoOn();
    await this.outToggle(3); await this.io.wait(0.3); await this.outToggle(3);
    await this.ui('BOXSW0'); await this.io.wait(0.3); await this.ui('BOXSW0');
    await this.uiHold('MCBTN_STOP');

    this.say('Yêu cầu 1.2: dạy P000…P005 (Home, trên điểm gắp, điểm gắp, trung gian, trên điểm thả, điểm thả)');
    const pts = lab2Points();
    const xyz = (k) => fkPose(pts[k].map((d) => d * DEG)).p;
    await this.workHome();
    await this.teachPoint(0, async () => {});
    for (const n of [1, 2, 3, 4, 5]) await this.teachPoint(n, async () => { const [x, y, z] = xyz('P00' + n); await this.approach(x, y, z); });
    await this.cartTo(...(() => { const p = this.w.tcp(); return [p[0], p[1], 160]; })());
    await this.workHome();
    this.say('Yêu cầu 1.2: viết chương trình robot theo 5 bước');
    await this.writeJob(sampleLab2Robot());
    this.say('Yêu cầu 1.2: kiểm tra từng dòng MOV bằng FWD ở tốc độ LOW');
    await this.selectJob('BAI2');
    await this.servoOn(); await this.speed('LOW');
    for (let i = 0; i < 2; i++) await this.tap('DOWN', 0.01);
    this.io.press('FWD', true); await this.until(() => !w.motion && w.has('fwd.mov.LOW'), 30, 0.1); await this.io.wait(0.2); this.io.press('FWD', false);
    await this.workHome();
    this.say('Yêu cầu 1.2: PLAY – MP3300 RUN, băng tải chạy, robot START');
    await this.uiHold('MCBTN_START');
    await this.selectJob('BAI2');
    await this.playStart();
    await this.ui('BTN_BELT');
    await this.until(() => w.has('landed.turntable') && w.has('mc.do2.on'), 240);
    this.say('Lấy vật khỏi mâm xoay rồi bật DI_24 (I0 I/O Box)');
    await this.ui('BTN_TAKE'); await this.ui('BOXSW0'); await this.io.wait(0.3); await this.ui('BOXSW0');
    await this.until(() => ctl.run.state === 'running' && ctl.run.wait && ctl.run.wait.n === 1, 120, 0.2);
    await this.tap('HOLD');
    await this.uiHold('MCBTN_STOP');

    this.say('4.2.1: Easy setting 218IFD (IP robot 192.168.1.11, 10040, UDP, BIN, None), Save, Flash, khởi động lại');
    await this.ui('ETH_robotIp', '192.168.1.11');
    await this.ui('MC_ETHSAVE');
    for (const k of ['MPE_TOPROJ', 'MPE_SAVE', 'MPE_FLASH', 'MPE_RESTART']) await this.ui(k);
    this.say('4.2.2: Import struct header, Variable Name, MA00100');
    await this.ui('MC_IMPORT'); await this.ui('MC_STVAR', 'HDR'); await this.ui('MC_STADDR', '100');
    for (const f of ETH_FIELDS) await this.ui('ST_' + f.k, hex(f.k, ETH_TEMPLATES.servoOn[f.k]));
    await this.ui('MC_TPL', 'servoOn'); await this.ui('MC_STCHECK');
    this.say('4.2.3: thông số MSG-SNDE');
    for (const [k, v] of [['dev', 16], ['pro', 2], ['cir', 1], ['ch', 1], ['adr', 100], ['size', 18]]) await this.ui('MSG_' + k, v);
    this.say('Yêu cầu 2.1a: khóa REMOTE, Robot On bật rồi tắt servo robot qua Ethernet');
    await this.ui('MC_SAMPLE', 'b2_21');
    this.io.press('ENABLE', false);
    await this.tap('MODE_REMOTE');
    await this.uiHold('MCBTN_ROBOT_ON'); await this.until(() => w.servo === 'on', 5);
    await this.uiHold('MCBTN_ROBOT_ON'); await this.until(() => w.servo !== 'on', 5);
    this.say('Yêu cầu 2.1b: bật servo rồi gạt DI-31 → robot chạy chương trình 4.1.2');
    await this.uiHold('MCBTN_ROBOT_ON'); await this.until(() => w.servo === 'on', 5);
    await this.ui('BOXSW7');
    await this.until(() => w.has('eth.job.start'), 5);
    await this.io.wait(1);
    await this.ui('BOXSW7');
  }

  /** Dạy P000..P005 và viết job BAI2 (Bài 2, Yêu cầu 1.2) nếu chưa có. */
  async robotLab2Program() {
    const ctl = this.io.ctl;
    if (ctl.jobs.BAI2 && [0, 1, 2, 3, 4, 5].every((n) => ctl.pvar['P00' + n])) return;
    const pts = lab2Points(), xyz = (k) => fkPose(pts[k].map((d) => d * DEG)).p;
    await this.servoOn(); await this.workHome();
    await this.teachPoint(0, async () => {});
    for (const n of [1, 2, 3, 4, 5]) await this.teachPoint(n, async () => { const [x, y, z] = xyz('P00' + n); await this.approach(x, y, z); });
    const p = this.w.tcp(); await this.cartTo(p[0], p[1], 160);
    await this.workHome();
    if (!ctl.jobs.BAI2) await this.writeJob(sampleLab2Robot());
  }
  async motion(name, code, run = true) {
    await this.ui('MO_' + name); await this.ui('MO_SRC', code); await this.ui('MO_CHECK');
    if (run) await this.ui('MO_TEST');
  }
  async axisVar(a, c) { for (const [k, v] of Object.entries(c)) await this.ui(`AX_${a}_${k}`, v); await this.ui('MC_AX_' + a); }

  // ------------------------------------------------------------------ Bài 3
  async lab3() {
    this.log('Bài 3');
    const w = this.w, mc = this.mc, ax = w.axes, ctl = this.io.ctl;
    this.say('3.1: MPE720 – project, 218IFD, LIO-04, SVC (03H, 04H, 05H), Fixed Parameter, Setting Parameter');
    await this.ui('MPE_NAME', 'BAI3'); await this.ui('MPE_SERIES', 'MP3000'); await this.ui('MPE_CTRL', 'MP3300');
    for (const k of ['MPE_NEW', 'MPE_IFD', 'MPE_LIO', 'MPE_LIOSAVE', 'MPE_SVC', 'MPE_SVCSAVE', 'MPE_FIXED', 'MPE_FIXEDSAVE']) await this.ui(k);
    await this.ui('SET_SPEEDUNIT', 'reference unit/s'); await this.ui('SET_ACCUNIT', 'reference unit/s^2'); await this.ui('MPE_SETTING');
    await this.ui('MPE_TOPROJ'); await this.ui('MPE_SAVE');
    await this.ui('MC_SAMPLE', 'b3_13');
    if (!mc.run) await this.ui('MC_RUN');
    this.say('Yêu cầu 1.1: Axis Variable A1 (50, 50, 360, DI-10), bật servo, MP0001: ZRN[A1]0;');
    await this.axisVar('A1', { creep: 50, ref: 50, dist: 360, input: 'DI-10' });
    await this.uiHold('MCBTN_SERVO_ON');
    await this.motion('MP0001', SAMPLE_MOTION.MP0001);
    await this.until(() => w.has('zrn.A1'), 30);
    this.say('Yêu cầu 1.2: MP0002 quay mâm 90° mỗi khi DI-12 bật (thử bằng OUT#3 của robot)');
    await this.motion('MP0002', SAMPLE_MOTION.MP0002);
    await this.servoOn();
    await this.outToggle(3); await this.until(() => !ax.isMoving('A1') && Math.abs(ax.pos('A1')) > 89, 10); await this.outToggle(3);
    await this.io.wait(0.5);
    await this.ui('MO_STOP');
    await this.ui('MC_SAMPLE', 'b3_13');   // nạp lại để xóa trạng thái
    this.say('Yêu cầu 1.3a: nhấn Servo On (DI-02) tắt rồi bật lại tất cả servo');
    await this.uiHold('MCBTN_SERVO_ON'); await this.io.wait(0.3); await this.uiHold('MCBTN_SERVO_ON'); await this.io.wait(0.3);
    this.say('Yêu cầu 1.3b, c: Start chạy băng tải và MP0002; vật chắn DI-11; Stop → DO-19 nhấp nháy; Robot On reset');
    await this.ui('MO_MP0002'); await this.ui('MO_STOP');
    await this.uiHold('MCBTN_ROBOT_ON');
    await this.uiHold('MCBTN_START');
    await this.ui('BTN_BELT'); await this.until(() => w.has('mc.do1.on'), 60);
    await this.ui('BTN_CLEAR'); await this.until(() => w.has('mc.do1.off'), 10);
    await this.uiHold('MCBTN_STOP'); await this.until(() => w.has('mc.do19.on'), 5);
    await this.uiHold('MCBTN_ROBOT_ON'); await this.io.wait(1.2);
    this.say('Yêu cầu 2.1: giới hạn mềm B1 1 / −280, C1 1 / −60; Save to Flash rồi tắt / bật nguồn MC');
    await this.ui('SL_B1_neg', -280); await this.ui('SL_B1_pos', 1); await this.ui('MC_SL_B1');
    await this.ui('SL_C1_neg', -60); await this.ui('SL_C1_pos', 1); await this.ui('MC_SL_C1');
    for (const k of ['MPE_TOPROJ', 'MPE_SAVE', 'MPE_FLASH', 'MPE_RESTART']) await this.ui(k);
    this.say('Yêu cầu 2.2: Axis Variable B1 (DI-08), C1 (DI-04); MPM001 về zero C1 trước, rồi B1');
    await this.axisVar('B1', { creep: 20, ref: 20, dist: 0, input: 'DI-08' });
    await this.axisVar('C1', { creep: 20, ref: 20, dist: 0, input: 'DI-04' });
    if (!ax.servo.B1) { await this.uiHold('MCBTN_SERVO_ON'); await this.io.wait(0.3); }
    await this.motion('MPM001', SAMPLE_MOTION.MPM001);
    await this.until(() => w.has('zrn.B1') && w.has('zrn.C1') && mc.prog.MPM001.state !== 'run', 120);
    this.say('Yêu cầu 2.3a: viết MPM002 theo 8 bước');
    await this.motion('MPM002', SAMPLE_MOTION.MPM002, false);
    this.say('Yêu cầu 2.3b, c: Ladder DI-24 (MPM001), DI-25 chạy / dừng, DI-26 tạm dừng, DI-31 reset');
    await this.ui('MC_SAMPLE', 'b3_23');
    await this.ui('BOXSW0'); await this.until(() => mc.prog.MPM001.state === 'done' && w.has('mc.do24.on'), 120); await this.ui('BOXSW0');
    await this.ui('BOXSW1'); await this.io.wait(3);
    await this.ui('BOXSW2'); await this.io.wait(1); await this.ui('BOXSW2'); await this.io.wait(2);
    await this.ui('BOXSW1'); await this.until(() => w.has('mc.do19.on'), 5);
    await this.ui('BOXSW7'); await this.io.wait(0.3); await this.ui('BOXSW7');
    this.say('Yêu cầu 2.4: về zero, tắt servo, tắt Ladder, Test Run → Agree → trục → Yes → Enable → Jog ≤ 10 mm/s');
    await this.ui('BOXSW0'); await this.until(() => mc.prog.MPM001.state === 'done' && ['A1', 'B1', 'C1'].every((a) => ax.zeroDone[a]), 120); await this.ui('BOXSW0');
    if (ax.servo.A1) await this.uiHold('MCBTN_SERVO_ON');
    await this.ui('MC_LADON', false);
    await this.ui('MPE_TESTRUN'); await this.ui('MPE_AGREE');
    const jogAxis = async (a, dir, sec) => {
      if (mc.testRun.axis !== a) { await this.ui('TR_AXIS', a); await this.ui('MPE_AXISOK'); await this.ui('MPE_AXISYES'); }
      if (!ax.servo[a]) await this.ui('MC_JOGEN');
      await this.ui('TR_SPEED', 10); await this.ui('MPE_JOGSET');
      await this.ui(dir > 0 ? 'MC_JOGF' : 'MC_JOGB', true); await this.io.wait(sec); await this.ui(dir > 0 ? 'MC_JOGF' : 'MC_JOGB', false);
      await this.io.wait(0.2);
    };
    const u = (a) => Math.round(ax.pos(a) * 10);
    await jogAxis('C1', -1, 5.8); const gl102 = u('C1');
    await jogAxis('C1', 1, 5.8); const gl100 = u('C1');
    await this.ui('MC_JOGEN');
    await jogAxis('B1', -1, 24); const gl202 = u('B1');
    await jogAxis('B1', 1, 24); const gl200 = u('B1');
    await this.ui('MC_JOGEN');
    for (const [k, v] of [['GL100', gl100], ['GL102', gl102], ['GL104', gl102], ['GL200', gl200], ['GL202', gl202]]) await this.ui('MC_' + k, v);
    await this.ui('MC_GLW');
    // 6) gán giá trị vào biến trong chương trình MPM002
    const code = SAMPLE_MOTION.MPM002.replace(/GL100=-?\d+;\nGL102=-?\d+;\nGL104=-?\d+;\nGL200=-?\d+;\nGL202=-?\d+;/, `GL100=${gl100};\nGL102=${gl102};\nGL104=${gl102};\nGL200=${gl200};\nGL202=${gl202};`);
    await this.motion('MPM002', code, false);
    await this.ui('MC_LADON', true);

    this.say('Yêu cầu 3: robot chạy chương trình Bài 2, mâm xoay và thanh trượt phối hợp qua DI-12');
    await this.robotLab2Program();
    await this.uiHold('MCBTN_SERVO_ON');
    await this.ui('BOXSW0'); await this.until(() => mc.prog.MPM001.state === 'done', 120); await this.ui('BOXSW0');
    await this.uiHold('MCBTN_START');
    await this.ui('BOXSW1');
    await this.selectJob('BAI2');
    await this.playStart();
    await this.ui('BTN_BELT');
    await this.until(() => w.has('mag.release') && w.has('mc.do2.off'), 400);
    await this.ui('BTN_BELT');
    await this.until(() => ctl.run.state === 'running' && ctl.run.wait && ctl.run.wait.n === 1 && w.turntableCount() === 0, 400);
    void ctl;
  }

  // ------------------------------------------------------------------ Bài 4
  async lab4() {
    this.log('Bài 4');
    const w = this.w, y = this.io.ctl.yrc;
    const still = () => this.until(() => !w.motion, 60, 0.1);
    this.say('Gạt khóa sang REMOTE; Connection: IP 192.168.1.13, Port 10040, File Port 10041 → Connect');
    this.io.press('ENABLE', false);
    await this.tap('MODE_REMOTE');
    await this.ui('YRC_IP', '192.168.1.13'); await this.ui('YRC_PORT', 10040); await this.ui('YRC_FPORT', 10041);
    await this.ui('YRC_CONNECT');
    this.say('2.3: đọc trạng thái (0x72), ghi rồi đọc thanh ghi (0x79)');
    await this.ui('YRC_STATUS');
    await this.ui('YRC_REGNO', 5); await this.ui('YRC_REGVAL', 1234); await this.ui('YRC_REGW'); await this.ui('YRC_REGR');
    this.say('4.2.1: ON Servo (Command 0x83)');
    await this.ui('YRC_SERVO');
    this.say('4.2.2: Go Home, rồi Set Position (Line Abs) tới X 200, Y −100, Z 150');
    await this.ui('YRC_HOME'); await still();
    for (const [k, v] of [['X', 200], ['Y', -100], ['Z', 150], ['ROLL', 180], ['PITCH', 0], ['YAW', 0]]) await this.ui('YRC_SET_' + k, v);
    await this.ui('YRC_SPEED', 50); await this.ui('YRC_RPY'); await this.ui('YRC_LINE'); await this.ui('YRC_SETPOS'); await still();
    this.say('4.2.3: Incremental: DISTANCE 10, bấm +X và −Z');
    await this.ui('YRC_DIST', 10); await this.ui('YRC_VEL', 50);
    await this.ui('YRC_IXP'); await still(); await this.ui('YRC_IZM'); await still();
    await this.io.wait(0.3);
    this.say('4.2.4 – 4.2.6: Get Position, Get Joint (xung → độ), Calculate Forward kinematic');
    await this.ui('YRC_GETPOS'); await this.ui('YRC_GETJ'); await this.ui('YRC_FK');
    this.sync(); await this.io.wait(0.3);
    void y;
  }

  // ------------------------------------------------------------------ Bài mở rộng (không chấm)
  async labX() {
    this.log('Bài mở rộng');
    this.io.reset();
    for (let i = 0; i < 4; i++) this.io.tray();
    await this.io.wait(0.2);
    this.io.snap();
    await this.io.runPC('print(JSON.stringify(robot.joints()))');
    await this.io.runPC(SAMPLE_PC_CODE);
  }

  async all() {
    await this.lab1();
    this.io.reset();
    await this.lab2();
    this.io.reset();
    await this.lab3();
    this.io.reset();
    await this.lab4();
    this.io.reset();
    await this.labX();
  }
}
