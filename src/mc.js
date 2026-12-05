// ============================================================================
// mc.js - Machine Controller MP3300 (mô phỏng ĐƠN GIẢN HÓA, không dùng DOM)
//  * Ladder dạng bảng: mỗi rung = tối đa 4 tiếp điểm nối tiếp (NO, NC, P cạnh lên,
//    N cạnh xuống) -> một cuộn dây (OUT, SET, RST, TOG, MOV). Quét mỗi bước mô phỏng.
//  * Bit I/O: DI_00..31, DO_00..31, bit nội M0..M31, SB1 (luôn bật), CLK1S (nháy 1 s).
//  * Chương trình Motion: MP0001, MP0002, MPM001, MPM002 (lệnh ZRN, ABS, INC, MOV,
//    MVS, IOW, TIM1MS, WHILE/WEND, gán GLn / DO_nn).
//  * Ethernet: struct khung truyền + hàm MSG-SNDE gửi UDP tới máy chủ của robot.
// Không phải MPE720 thật: cú pháp rút gọn, đơn vị mm/độ, tốc độ không đổi.
// ============================================================================
import { AXIS_NAMES } from './axes.js';
import { LAYOUT } from './config.js';
import { RobotServer, parseAnswer } from './yrc.js';

export const PROGRAMS = ['MP0001', 'MP0002', 'MPM001', 'MPM002'];
export const CONTACT_TYPES = ['NO', 'NC', 'P', 'N'];
export const COIL_TYPES = ['OUT', 'SET', 'RST', 'TOG', 'MOV'];
export const BTN_NAMES = ['START', 'STOP', 'SERVO_ON', 'ROBOT_ON'];
export const SCAN = 0.008;     // chu kỳ quét ladder (s)

/** Trường của struct khung truyền, theo thứ tự trong bộ nhớ (Bảng mục 3.3 của Bài 2). */
export const ETH_FIELDS = [
  { k: 'ident', label: 'Identifier (L)', bytes: 4 },
  { k: 'hdr', label: 'Header part size (W)', bytes: 2 },
  { k: 'dsz', label: 'Data part size (W)', bytes: 2 },
  { k: 'res1', label: 'Reserve 1 + Processing division (W)', bytes: 2 },
  { k: 'block', label: 'Block No (L)', bytes: 4 },
  { k: 'res2', label: 'Reserve 2 (Q)', bytes: 8 },
  { k: 'cmd', label: 'Command No (W)', bytes: 2 },
  { k: 'inst', label: 'Instance (W)', bytes: 2 },
  { k: 'attrsvc', label: 'Attribute + Service (W)', bytes: 2 },
  { k: 'pad', label: 'Padding (W)', bytes: 2 },
  { k: 'data', label: 'Data division (W)', bytes: 4 },
];
/** Giá trị đúng của ba khung (thập lục phân) theo tài liệu. */
export const ETH_TEMPLATES = {
  servoOn: { ident: 0x43524559, hdr: 0x20, dsz: 0x04, res1: 0x0103, block: 0, res2: '3939393939393939', cmd: 0x83, inst: 0x02, attrsvc: 0x1001, pad: 0, data: 1 },
  servoOff: { ident: 0x43524559, hdr: 0x20, dsz: 0x04, res1: 0x0103, block: 0, res2: '3939393939393939', cmd: 0x83, inst: 0x02, attrsvc: 0x1001, pad: 0, data: 2 },
  startJob: { ident: 0x43524559, hdr: 0x20, dsz: 0x04, res1: 0x0103, block: 0, res2: '3939393939393939', cmd: 0x86, inst: 0x01, attrsvc: 0x1001, pad: 0, data: 1 },
};

/** Chuẩn hóa địa chỉ: 'di-11' -> 'DI_11'. */
export function normAddr(a) {
  let s = String(a || '').trim().toUpperCase().replace(/-/g, '_').replace(/\s+/g, '');
  const m = /^(DI|DO)_?(\d{1,2})$/.exec(s);
  if (m) return `${m[1]}_${String(+m[2]).padStart(2, '0')}`;
  const mm = /^M_?(\d{1,2})$/.exec(s);
  if (mm) return 'M' + (+mm[1]);
  return s;
}

const rd = (v) => (v ? 1 : 0);

export class MachineController {
  constructor(world, ctl) {
    this.w = world; this.ctl = ctl;
    this.server = new RobotServer(ctl);
    this.rungs = [];
    this.ladderOn = true;      // Ladder có hiệu lực
    this.run = false;          // CPU RUN / STOP
    this.code = { MP0001: '', MP0002: '', MPM001: '', MPM002: '' };
    this.gl = {};              // biến toàn cục GLnnn
    this.eth = { saved: false, struct: { ...Object.fromEntries(ETH_FIELDS.map((f) => [f.k, 0])), res2: '' }, structAddr: '', cfg: {
      ip: '192.168.1.1', mask: '255.255.255.0', robotIp: '', port: 10040, type: 'UDP', code: 'BIN', proto: 'None' },
      msg: { dev: '', pro: '', cir: '', ch: '', adr: '', size: '' } };
    // MPE720 (mô phỏng đơn giản hóa): project, Module Configuration, Save to Project / Flash
    this.proj = { created: false, name: '', series: '', ctrl: '', ifd: false, lio: false, lioSaved: false, svc: false, svcSaved: false, toProject: false, saved: false, flashed: false };
    this.mw = [0, 0, 0, 0];
    this.cpuAlarm = false; this.cpuError = false;
    // Fixed / Setting Parameter của Axis0101..0103 (Bài 3 mục 3.1)
    this.fixed = { imported: false, unit: '', digits: 0, encoder: '', saved: false };
    this.setting = { speedUnit: '', accUnit: '', saved: false };
    // Test Run của MPE720 (Yêu cầu 2.4)
    this.testRun = { open: false, agreed: false, axis: '', confirmed: false, speed: 0 };
    this.fill33 = { servoOn: {}, servoOff: {}, startJob: {} };   // Bảng 3.3 (điền giá trị hex)   // MW00000..MW00003 cho bài đọc thanh ghi 3.1c
    this.reset();
  }

  /** Thao tác MPE720 theo tờ Bài 2 mục 3.2 và Bài 3 mục 3.1. Trả chuỗi lỗi hoặc ''. */
  mpe(step, arg = {}) {
    const P = this.proj, w = this.w;
    const need = (c, t) => { if (!c) throw new Error(t); };
    try {
      switch (step) {
        case 'newProject':
          need(arg.name, 'Đặt tên file project.');
          need(arg.series === 'MP3000' && arg.ctrl === 'MP3300', 'Chọn Series MP3000 và Controller MP3300 đúng phần cứng.');
          Object.assign(P, { created: true, name: arg.name, series: arg.series, ctrl: arg.ctrl, ifd: false, lio: false, lioSaved: false, svc: false, svcSaved: false, toProject: false, saved: false });
          break;
        case 'ifdSave': need(P.created, 'Tạo project trước (File → New Project).'); P.ifd = true; P.toProject = false; break;
        case 'lio': need(P.created, 'Tạo project trước.'); P.lio = true; P.lioSaved = false; P.toProject = false; break;
        case 'lioSave': need(P.lio, 'Chọn module LIO-04 cho 01 - UNDEFINED trước.'); P.lioSaved = true; break;
        case 'svc': need(P.created, 'Tạo project trước.'); need(arg.ok, 'Chọn đúng servopack cho các trục (SGD7S).'); P.svc = true; P.svcSaved = false; P.toProject = false; break;
        case 'svcSave': need(P.svc, 'Cấu hình SVC trước.'); P.svcSaved = true; break;
        case 'fixedImport': need(P.svc, 'Cấu hình SVC (servopack 03H, 04H, 05H) trước.'); Object.assign(this.fixed, { imported: true, unit: 'deg/mm', digits: 1, encoder: 'Incremental', saved: false }); break;
        case 'fixedSave': need(this.fixed.imported, 'Nhập Fixed Parameter trước (Import → Import all together).'); this.fixed.saved = true; P.toProject = true; break;
        case 'settingSet':
          need(arg.speedUnit === 'reference unit/s' && arg.accUnit === 'reference unit/s^2', 'Speed unit: reference unit/s; Acceleration/Deceleration unit: reference unit/s^2.');
          Object.assign(this.setting, { speedUnit: arg.speedUnit, accUnit: arg.accUnit, saved: true }); P.toProject = true; break;
        case 'testRun': need(!this.ladderOn, 'Vô hiệu hóa Ladder (Enable/Disable) trước khi Test Run.'); this.testRun = { open: true, agreed: false, axis: '', confirmed: false, speed: 0 }; break;
        case 'agree': need(this.testRun.open, 'Mở Test Run trước.'); this.testRun.agreed = true; break;
        case 'axisOk': need(this.testRun.agreed, 'Chọn Agree ở cảnh báo trước.'); need(arg.axis === 'B1' || arg.axis === 'C1', 'Chọn trục B1 hoặc C1.'); this.testRun.axis = arg.axis; this.testRun.confirmed = false; break;
        case 'axisYes': need(this.testRun.axis, 'Chọn trục rồi OK.'); this.testRun.confirmed = true; break;
        case 'jogSet': need(this.testRun.confirmed, 'Xác nhận trục (Yes) trước.'); need(arg.speed > 0 && arg.speed <= 10, 'Tốc độ Jog không được lớn hơn 10 mm/s.'); this.testRun.speed = arg.speed; this.w.axes.jogSpeed = arg.speed; break;
        case 'toProject': need(P.created, 'Tạo project trước.'); P.toProject = true; break;
        case 'save': need(P.toProject, 'Chọn Save to Project ở Module Configuration trước.'); P.saved = true; break;
        case 'flash': need(P.saved, 'Lưu project (Ctrl + S) trước khi nạp.'); P.flashed = true; P.pendingRestart = true; break;
        case 'restart':
          if (P.flashed) { this.eth.saved = true; this.w.axes.applyPendingSoft && this.w.axes.applyPendingSoft(); }
          P.pendingRestart = false;
          this.setRun(false); this.setRun(true);
          break;
        default: return 'Thao tác không có.';
      }
    } catch (e) { w.msg(e.message, 'warn'); return e.message; }
    w.flag('mpe.' + step);
    return '';
  }
  /** Jog trong Test Run (Yêu cầu 2.4). dir = +1 Forward, -1 Backward, 0 nhả. */
  trJog(dir) {
    const t = this.testRun, ax = this.w.axes;
    if (!dir) { ax.setJog('B1', 0); ax.setJog('C1', 0); return; }
    if (!t.confirmed || !t.speed) { this.w.msg('Test Run: chọn trục, Yes, đặt tốc độ Jog (≤ 10 mm/s) và Set trước.', 'warn'); return; }
    if (!ax.servo[t.axis]) { this.w.msg('Test Run: bấm Enable để bật servo trục ' + t.axis + '.', 'warn'); return; }
    ax.jogSpeed = t.speed;
    ax.setJog(t.axis, dir);
  }
  /** I/O của LIO-04 chỉ chạy khi đã cấu hình module, Save to Project và lưu project (giả định của bản mô phỏng). */
  get ioReady() { const P = this.proj; return P.lio && P.lioSaved && P.toProject && P.saved; }

  /** Bài 2 mục 3.1c: giải nghĩa MW00000..MW00003 thành các kiểu dữ liệu. */
  decodeMW() {
    const [w0, w1, w2, w3] = this.mw.map((x) => x & 0xffff);
    const s16 = (x) => (x & 0x8000 ? x - 0x10000 : x);
    const dv = new DataView(new ArrayBuffer(8));
    dv.setUint16(0, w0, true); dv.setUint16(2, w1, true); dv.setUint16(4, w2, true); dv.setUint16(6, w3, true);
    return {
      MW000001: s16(w1), MB000002B: (w2 >> 11) & 1, ML000000: dv.getInt32(0, true),
      MF000002: +dv.getFloat32(4, true).toPrecision(6), MD000000: +dv.getFloat64(0, true).toPrecision(5),
    };
  }

  /** Đặt lại trạng thái chạy (giữ chương trình ladder / motion / cấu hình do người học nhập). */
  reset() {
    this.t = 0; this.acc = 0;
    this.di = new Array(32).fill(0);
    this.do_ = new Array(32).fill(0);
    this.m = new Array(32).fill(0);
    this.btn = [false, false, false, false];
    this.panelSw = new Array(8).fill(false);
    this.boxSw = new Array(8).fill(false);
    this.prevAddr = {};
    this.prevPower = {};
    this.prog = Object.fromEntries(PROGRAMS.map((n) => [n, this._newProg(n)]));
    this.ctrl = Object.fromEntries(PROGRAMS.map((n) => [n, { start: false, stop: false, pause: false, reset: false, pStart: false, pStop: false, pReset: false }]));
    this.msgSt = { exec: false, abort: false, prevExec: false, busy: false, complete: false, error: false, reason: '', timer: 0, pending: null };
    this.lastTx = null; this.lastRx = null;
    this.errors = [];
    this.run = false;
    this._applyOutputs();
  }

  _newProg(name) { return { name, stmts: null, pc: 0, state: 'idle', wait: null, abs: true, err: '', line: 0, loops: [], ticks: 0 }; }

  // ---- giao diện người dùng: nút, công tắc -------------------------------------
  setRun(on) { if (on && !this.run) { this.prevAddr = {}; this.prevPower = {}; } this.run = !!on; if (!on) this._clearOutputs(); this.w.flag(on ? 'mc.run' : 'mc.stop'); }
  pressBtn(i, down) { this.btn[i] = !!down; }
  setPanelSw(i, on) { this.panelSw[i] = !!on; }
  setBoxSw(i, on) { this.boxSw[i] = !!on; this.w.flag('box.sw' + i); }

  // ---- đọc / ghi địa chỉ ------------------------------------------------------
  /** Trả { r(), w(v) } cho một địa chỉ hợp lệ, hoặc null. */
  resolve(addr) {
    const a = normAddr(addr);
    let m;
    if ((m = /^DI_(\d\d)$/.exec(a)) && +m[1] < 32) return { kind: 'di', r: () => this.di[+m[1]], w: null };
    if ((m = /^DO_(\d\d)$/.exec(a)) && +m[1] < 32) return { kind: 'do', r: () => this.do_[+m[1]], w: (v) => { this.do_[+m[1]] = rd(v); } };
    if ((m = /^M(\d+)$/.exec(a)) && +m[1] < 32) return { kind: 'm', r: () => this.m[+m[1]], w: (v) => { this.m[+m[1]] = rd(v); } };
    if (a === 'SB1') return { kind: 'sys', r: () => 1, w: null };
    if (a === 'CLK1S') return { kind: 'sys', r: () => (Math.floor(this.t * 2) % 2 === 0 ? 1 : 0), w: null };
    if (a === 'CPU.ALARM' || a === 'SB402' || a === 'CPU.STATUS.ALARM') return { kind: 'sys', r: () => rd(this.cpuAlarm), w: null };
    if (a === 'CPU.ERROR' || a === 'SB403' || a === 'CPU.STATUS.ERROR') return { kind: 'sys', r: () => rd(this.cpuError), w: null };
    if (a === 'OB80000') return this.resolve('A1.SERVOON');
    if (a === 'IB80001') return this.resolve('A1.RUNNING');
    if ((m = /^(A1|B1|C1)\.(?:ZEROPOINTRETURN|ZPR)\.INPUTSIGNAL$/.exec(a))) {
      const ax = this.w.axes, n = m[1];
      return { kind: 'axis', r: () => rd(ax.zprIn && ax.zprIn[n]), w: (v) => { ax.zprIn = ax.zprIn || {}; ax.zprIn[n] = rd(v); } };
    }
    if ((m = /^(MP0001|MP0002|MPM001|MPM002)\.(?:STATUS|CONTROL)\.(\w+)$/.exec(a))) return this.resolve(m[1] + '.' + ({ SYSTEMPAUSE: 'SYSPAUSE' }[m[2]] || m[2]));
    if ((m = /^(A1|B1|C1)\.(SERVOON|RUNNING|ALARM|ALARMCLEAR|ZERODONE)$/.exec(a))) {
      const ax = this.w.axes, n = m[1];
      switch (m[2]) {
        case 'SERVOON': return { kind: 'axis', r: () => rd(ax.servo[n]), w: (v) => { if (rd(v) !== rd(ax.servo[n])) ax.setServo(n, !!v); } };
        case 'RUNNING': return { kind: 'axis', r: () => rd(ax.servo[n]), w: null };
        case 'ALARM': return { kind: 'axis', r: () => rd(ax.alarm[n]), w: null };
        case 'ZERODONE': return { kind: 'axis', r: () => rd(ax.zeroDone[n]), w: null };
        default: return { kind: 'axis', r: () => 0, w: (v) => { if (v) ax.clearAlarm(n); } };
      }
    }
    if ((m = /^(MP0001|MP0002|MPM001|MPM002)\.(START|STOP|PAUSE|ALARMRESET|RUNNING|ALARM|DONE|SYSPAUSE)$/.exec(a))) {
      const n = m[1], c = this.ctrl[n], p = this.prog[n];
      switch (m[2]) {
        case 'START': return { kind: 'prog', r: () => rd(c.start), w: (v) => { c.start = !!v; } };
        case 'STOP': return { kind: 'prog', r: () => rd(c.stop), w: (v) => { c.stop = !!v; } };
        case 'PAUSE': return { kind: 'prog', r: () => rd(c.pause), w: (v) => { c.pause = !!v; } };
        case 'ALARMRESET': return { kind: 'prog', r: () => rd(c.reset), w: (v) => { c.reset = !!v; } };
        case 'RUNNING': return { kind: 'prog', r: () => rd(p.state === 'run' || p.state === 'pause'), w: null };
        case 'ALARM': return { kind: 'prog', r: () => rd(p.state === 'alarm'), w: null };
        case 'DONE': return { kind: 'prog', r: () => rd(p.state === 'done'), w: null };
        default: return { kind: 'prog', r: () => rd(p.state === 'syspause'), w: null };
      }
    }
    if ((m = /^MSG\.(EXECUTE|COMPLETE|BUSY|ERROR)$/.exec(a))) {
      const s = this.msgSt;
      switch (m[1]) {
        case 'EXECUTE': return { kind: 'msg', r: () => rd(s.exec), w: (v) => { s.exec = !!v; } };
        case 'COMPLETE': return { kind: 'msg', r: () => rd(s.complete), w: null };
        case 'BUSY': return { kind: 'msg', r: () => rd(s.busy), w: null };
        default: return { kind: 'msg', r: () => rd(s.error), w: null };
      }
    }
    const base = this.eth.structAddr === '' ? null : Number(this.eth.structAddr);
    if (a === 'ETH.CMD' || (base != null && a === 'MW' + (base + 12))) return { kind: 'reg', r: () => this.eth.struct.cmd, w: (v) => { this.eth.struct.cmd = v | 0; } };
    if (a === 'ETH.INST' || (base != null && a === 'MW' + (base + 13))) return { kind: 'reg', r: () => this.eth.struct.inst, w: (v) => { this.eth.struct.inst = v | 0; } };
    if (a === 'MSG.ABORT') return { kind: 'msg', r: () => rd(this.msgSt.abort), w: (v) => { this.msgSt.abort = !!v; } };
    if (a === 'ETH.DATA' || (base != null && a === 'ML' + (base + 32))) {
      return { kind: 'reg', r: () => this.eth.struct.data, w: (v) => { this.eth.struct.data = v | 0; } };
    }
    return null;
  }

  addrValid(addr, forCoil) {
    const r = this.resolve(addr);
    if (!r) return false;
    return forCoil ? !!r.w : true;
  }

  // ---- Ladder --------------------------------------------------------------------
  /** rung = { c: [{ a, t }], coil: { a, t, v } } */
  addRung(r) { this.rungs.push(this._cleanRung(r)); this.w.flag('ladder.edit'); return this.rungs.length - 1; }
  setRung(i, r) { this.rungs[i] = this._cleanRung(r); this.w.flag('ladder.edit'); }
  deleteRung(i) { this.rungs.splice(i, 1); this.w.flag('ladder.edit'); }
  clearLadder() { this.rungs = []; }
  _cleanRung(r) {
    return {
      c: (r.c || []).slice(0, 4).map((x) => ({ a: normAddr(x.a), t: CONTACT_TYPES.includes(x.t) ? x.t : 'NO' })),
      coil: { a: normAddr(r.coil && r.coil.a), t: COIL_TYPES.includes(r.coil && r.coil.t) ? r.coil.t : 'OUT', v: r.coil && r.coil.v != null ? +r.coil.v : 1 },
    };
  }
  /** Kiểm tra từng rung, trả về danh sách lỗi dạng { rung, text }. */
  validateLadder() {
    const out = [];
    this.rungs.forEach((r, i) => {
      r.c.forEach((c) => { if (!this.addrValid(c.a, false)) out.push({ rung: i, text: `Rung ${i + 1}: địa chỉ tiếp điểm "${c.a}" không hợp lệ.` }); });
      if (!this.addrValid(r.coil.a, true)) out.push({ rung: i, text: `Rung ${i + 1}: cuộn dây "${r.coil.a}" không ghi được (DI là ngõ vào, không dùng làm cuộn dây).` });
    });
    this.errors = out;
    return out;
  }
  /** Trạng thái điện áp từng rung (cho giao diện). */
  rungPower() { return this._power || []; }

  _evalLadder() {
    this._power = [];
    for (const [n, c] of Object.entries(this.ctrl)) { c.start = c.stop = c.pause = c.reset = false; }
    this.rungs.forEach((r, i) => {
      let p = true;
      r.c.forEach((c, ci) => {
        const rv = this.resolve(c.a);
        const v = rv ? rd(rv.r()) : 0;
        const key = i + ':' + ci;
        const prev = this.prevAddr[key] || 0;
        this.prevAddr[key] = v;
        let on;
        switch (c.t) {
          case 'NC': on = !v; break;
          case 'P': on = v === 1 && prev === 0; break;
          case 'N': on = v === 0 && prev === 1; break;
          default: on = !!v;
        }
        if (!on) p = false;
      });
      this._power[i] = p;
      const co = this.resolve(r.coil.a);
      if (!co || !co.w) return;
      switch (r.coil.t) {
        case 'OUT': co.w(p ? 1 : 0); break;
        case 'SET': if (p) co.w(1); break;
        case 'RST': if (p) co.w(0); break;
        case 'TOG': { const pp = this.prevPower[i] || false; if (p && !pp) co.w(co.r() ? 0 : 1); break; }
        case 'MOV': if (p) co.w(r.coil.v); break;
        default:
      }
      this.prevPower[i] = p;
    });
  }

  // ---- bước mô phỏng ---------------------------------------------------------------
  step(dt) {
    this.t += dt;
    this.acc += dt;
    this._readInputs();
    if (this.run) {
      this._ethStep(dt);
      let n = 0;
      while (this.acc >= SCAN && n++ < 4) { this.acc -= SCAN; if (this.ladderOn) this._evalLadder(); this._progControl(); }
      if (this.acc > SCAN * 4) this.acc = 0;
      this._motionStep(dt);
    } else this.acc = 0;
    this._applyOutputs();
  }

  _readInputs() {
    if (!this.ioReady) { this.di.fill(0); return; }
    const w = this.w, ax = w.axes, s = ax.sensors();
    for (let i = 0; i < 4; i++) this.di[i] = rd(this.btn[i]);
    for (const k of ['DI_04', 'DI_05', 'DI_06', 'DI_07', 'DI_08', 'DI_09', 'DI_10']) this.di[+k.slice(3)] = rd(s[k]);
    this.di[11] = rd(w.sensorActive());
    this.di[12] = rd(w.out[3]);
    for (let i = 0; i < 8; i++) { this.di[16 + i] = rd(this.panelSw[i]); this.di[24 + i] = rd(this.boxSw[i]); }
  }
  _clearOutputs() { this.do_.fill(0); this.m.fill(0); this._applyOutputs(); }
  _applyOutputs() {
    const w = this.w;
    if (!this.ioReady) return;
    const pd = this._pdo || (this._pdo = new Array(32).fill(0));
    for (let i = 0; i < 32; i++) { const v = this.do_[i] ? 1 : 0; if (v !== pd[i]) { w.flag('mc.do' + i + (v ? '.on' : '.off')); pd[i] = v; } }
    if (this.run) {
      w.mcIn = [0, rd(this.do_[1]), rd(this.do_[2]), rd(this.do_[3]), rd(this.do_[4])];
      w.mcConveyor = !!this.do_[0];
      w.axes.setMagnet(!!this.do_[5]);
    } else {
      w.mcIn = null; w.mcConveyor = false; w.axes.setMagnet(false);
    }
    const ax = w.axes;
    ax.hold = Object.values(this.prog).some((p) => p.state === 'pause');
  }

  // ---- Motion ------------------------------------------------------------------------
  /** Chạy / dừng thử chương trình Motion từ giao diện (Test Run), không qua ladder. */
  manualStart(name) {
    const p = this.prog[name];
    if (p.state === 'run') return;
    const r = this.compile(name);
    if (!r.ok) return this._alarm(name, r.error, r.line);
    p.pc = 0; p.wait = null; p.state = 'run'; p.abs = true; p.loops = []; p.err = '';
    this.w.flag('motion.start'); this.w.flag('motion.start.' + name);
  }
  manualStop(name) {
    const p = this.prog[name];
    if (p.state !== 'run' && p.state !== 'pause') return;
    p.state = 'syspause'; p.wait = null;
    for (const a of AXIS_NAMES) { this.w.axes.move[a] = null; this.w.axes.zrn[a] = null; }
  }
  setCode(name, text) { this.code[name] = text; this.prog[name] = this._newProg(name); }
  progStatus(name) { return this.prog[name].state; }

  /** Biên dịch chương trình: trả { ok, error, line }. */
  compile(name) {
    const p = this.prog[name];
    const out = [];
    const stack = [];
    const lines = String(this.code[name] || '').split(/\r?\n/);
    for (let li = 0; li < lines.length; li++) {
      const raw = lines[li].replace(/\/\/.*$/, '');
      for (const piece of raw.split(';')) {
        const s = piece.trim();
        if (!s) continue;
        const st = this._parseStmt(s, li + 1);
        if (st.error) return { ok: false, error: st.error, line: li + 1 };
        if (st.t === 'while') stack.push(out.length);
        if (st.t === 'wend') {
          if (!stack.length) return { ok: false, error: 'WEND không có WHILE tương ứng.', line: li + 1 };
          const wi = stack.pop(); st.to = wi; out[wi].end = out.length;
        }
        out.push(st);
      }
    }
    if (stack.length) return { ok: false, error: 'WHILE thiếu WEND.', line: out[stack[0]].line };
    p.stmts = out;
    return { ok: true };
  }

  _parseVal(tok) {
    if (/^-?\d+(\.\d+)?$/.test(tok)) return { n: +tok };
    if (/^GL\d+$/i.test(tok)) return { gl: tok.toUpperCase() };
    return null;
  }
  _parseAxes(s) {
    const re = /\[(A1|B1|C1)\]\s*(-?\d+(?:\.\d+)?|GL\d+)/gi;
    const list = []; let m;
    while ((m = re.exec(s))) list.push({ a: m[1].toUpperCase(), v: this._parseVal(m[2].toUpperCase()) });
    return list;
  }
  _parseStmt(s, line) {
    let m;
    const U = s.toUpperCase();
    if ((m = /^(ZRN|MOV|MVS)\s*(\[.*)$/.exec(U))) {
      const ax = this._parseAxes(m[2]);
      if (!ax.length) return { error: `Dòng ${line}: ${m[1]} thiếu trục, ví dụ ${m[1]}[A1]0.` };
      if (m[1] === 'ZRN' && ax.some((x) => !x.v || x.v.n !== 0)) return { error: `Dòng ${line}: ZRN phải đi kèm số 0, ví dụ ZRN[A1]0.` };
      return { t: m[1].toLowerCase(), ax, line };
    }
    if (U === 'ABS') return { t: 'abs', line };
    if (U === 'INC') return { t: 'inc', line };
    if (U === 'END') return { t: 'end', line };
    if ((m = /^TIM1MS\s+T?(\d+)$/.exec(U))) return { t: 'tim', ms: +m[1], line };
    if ((m = /^IOW\s+(\w+)\s*==\s*([01])$/.exec(U))) {
      if (!this.addrValid(m[1], false)) return { error: `Dòng ${line}: địa chỉ "${m[1]}" không hợp lệ trong IOW.` };
      return { t: 'iow', a: m[1], v: +m[2], line };
    }
    if ((m = /^WHILE\s+(\w+)\s*==\s*([01])$/.exec(U))) {
      if (!this.addrValid(m[1], false)) return { error: `Dòng ${line}: địa chỉ "${m[1]}" không hợp lệ trong WHILE.` };
      return { t: 'while', a: m[1], v: +m[2], line };
    }
    if (U === 'WEND') return { t: 'wend', line };
    if ((m = /^(GL\d+)\s*=\s*(-?\d+(?:\.\d+)?)$/.exec(U))) return { t: 'set', gl: m[1], n: +m[2], line };
    if ((m = /^(DO[_-]?\d\d?)\s*=\s*([01])$/.exec(U))) {
      if (!this.addrValid(m[1], true)) return { error: `Dòng ${line}: "${m[1]}" không ghi được.` };
      return { t: 'do', a: m[1], v: +m[2], line };
    }
    return { error: `Dòng ${line}: không hiểu câu lệnh "${s}".` };
  }

  /** Giá trị vị trí trong lệnh Motion theo đơn vị tham chiếu (Fixed Parameter: 1 chữ số thập phân → 0,1 mm / 0,1 độ). */
  _val(v) { return (v.n != null ? v.n : (this.gl[v.gl] || 0)) / Math.pow(10, this.fixedDigits()); }
  fixedDigits() { const f = this.fixed; return f && f.imported ? f.digits : 1; }

  _alarm(name, text, line) {
    const p = this.prog[name];
    p.state = 'alarm'; p.err = text; p.line = line || p.line;
    this.w.axes && Object.keys(this.w.axes.move).forEach((a) => { this.w.axes.move[a] = null; this.w.axes.zrn[a] = null; });
    this.w.flag('motion.alarm');
    this.w.msg(`Motion ${name}: ${text}`, 'error');
  }

  /** Điều khiển chương trình từ ladder (Start/Stop/Pause/AlarmReset). Gọi mỗi lần quét. */
  _progControl() {
    for (const n of PROGRAMS) {
      const c = this.ctrl[n], p = this.prog[n];
      const rise = (k, pk) => { const r = c[k] && !c[pk]; c[pk] = c[k]; return r; };
      const rStart = rise('start', 'pStart'), rStop = rise('stop', 'pStop'), rReset = rise('reset', 'pReset');
      if (rReset) {
        if (p.state === 'alarm' || p.state === 'syspause') { p.state = 'idle'; p.pc = 0; p.wait = null; p.err = ''; this.w.flag('motion.reset'); this.w.flag('motion.reset.' + n); }
        for (const a of AXIS_NAMES) this.w.axes.clearAlarm(a);
      }
      if (rStop && (p.state === 'run' || p.state === 'pause')) {
        p.state = 'syspause'; p.wait = null;
        for (const a of AXIS_NAMES) { this.w.axes.move[a] = null; this.w.axes.zrn[a] = null; }
        this.w.flag('motion.stopped'); this.w.flag('motion.stop.' + n);
      }
      if (c.pause && p.state === 'run') { p.state = 'pause'; this.w.flag('motion.pause.' + n); }
      else if (!c.pause && p.state === 'pause') { p.state = 'run'; this.w.flag('motion.resume.' + n); }
      if (rStart && (p.state === 'idle' || p.state === 'done')) {
        const r = this.compile(n);
        if (!r.ok) { this._alarm(n, r.error, r.line); continue; }
        p.pc = 0; p.wait = null; p.state = 'run'; p.abs = true; p.loops = [];
        this.w.flag('motion.start'); this.w.flag('motion.start.' + n); this.w.flag('motion.lstart.' + n);
      }
    }
  }

  _motionStep(dt) {
    const ax = this.w.axes;
    for (const n of PROGRAMS) {
      const p = this.prog[n];
      if (p.state !== 'run') continue;
      // axes alarm
      for (const a of AXIS_NAMES) if (ax.alarm[a] && p.wait && p.wait.k === 'axes') { this._alarm(n, `Servo ${a} Alarm (mã 0x${ax.alarm[a].toString(16)}).`, p.line); break; }
      if (p.state !== 'run') continue;
      let guard = 0, yielded = false;
      while (p.state === 'run' && guard++ < 200 && !yielded) {
        if (p.wait) {
          const wt = p.wait;
          if (wt.k === 'axes') { if (wt.axes.some((a) => ax.isMoving(a))) break; p.wait = null; p.pc++; continue; }
          if (wt.k === 'tim') { wt.left -= dt; dt = 0; if (wt.left > 0) break; p.wait = null; p.pc++; continue; }
          if (wt.k === 'iow') { const r = this.resolve(wt.a); if (r && rd(r.r()) === wt.v) { p.wait = null; p.pc++; continue; } break; }
        }
        const st = p.stmts && p.stmts[p.pc];
        if (!st || st.t === 'end') { p.state = 'done'; this.w.flag('motion.done'); this.w.flag('motion.done.' + n); break; }
        p.line = st.line;
        switch (st.t) {
          case 'abs': p.abs = true; p.pc++; break;
          case 'inc': p.abs = false; p.pc++; break;
          case 'set': this.gl[st.gl] = st.n; p.pc++; break;
          case 'do': { const r = this.resolve(st.a); r.w(st.v); p.pc++; break; }
          case 'tim': p.wait = { k: 'tim', left: st.ms / 1000 }; break;
          case 'iow': p.wait = { k: 'iow', a: st.a, v: st.v }; break;
          case 'while': {
            const r = this.resolve(st.a);
            if (r && rd(r.r()) === st.v) p.pc++; else p.pc = st.end + 1;
            break;
          }
          case 'wend': p.pc = st.to; yielded = true; break;
          case 'zrn': {
            for (const x of st.ax) {
              const r = ax.startZrn(x.a);
              if (!r.ok) { this._alarm(n, r.error, st.line); break; }
            }
            if (p.state === 'run') p.wait = { k: 'axes', axes: st.ax.map((x) => x.a) };
            break;
          }
          case 'mov': case 'mvs': {
            const items = st.ax.map((x) => ({ a: x.a, t: p.abs ? this._val(x.v) : ax.pos(x.a) + this._val(x.v) }));
            let T = 0;
            const defSpd = { A1: 90, B1: 60, C1: 40 };
            if (st.t === 'mvs') items.forEach((i) => { T = Math.max(T, Math.abs(i.t - ax.pos(i.a)) / defSpd[i.a]); });
            for (const i of items) {
              const dist = Math.abs(i.t - ax.pos(i.a));
              const spd = st.t === 'mvs' && T > 0 ? Math.max(0.5, dist / T) : defSpd[i.a];
              const r = ax.moveTo(i.a, i.t, spd);
              if (!r.ok) { this._alarm(n, r.error, st.line); break; }
            }
            if (p.state === 'run') p.wait = { k: 'axes', axes: items.map((i) => i.a) };
            break;
          }
          default: p.pc++;
        }
      }
    }
  }

  // ---- Ethernet / MSG-SNDE ---------------------------------------------------------------
  /** Cấu hình 218IFD đúng yêu cầu chưa? Trả chuỗi lỗi hoặc ''. */
  checkEthConfig() {
    const c = this.eth.cfg;
    if (c.ip !== '192.168.1.1') return 'IP của Machine Controller phải là 192.168.1.1.';
    if (!/^192\.168\.1\.1[1-6]$/.test(c.robotIp)) return 'Node Port IP Address phải là 192.168.1.1x (x = 1..6, vị trí robot).';
    if (+c.port !== 10040) return 'Port No của robot phải là 10040.';
    if (c.type !== 'UDP') return 'Connect Type phải là UDP.';
    if (c.code !== 'BIN') return 'Code phải là BIN.';
    if (c.proto !== 'None') return 'Communication protocol Type phải là None (no protocol).';
    if (!this.eth.saved) return 'Chưa Save to Flash và khởi động lại Machine Controller để cấu hình có hiệu lực.';
    return '';
  }
  /** So struct người học nhập với khung mẫu; trả { bad, ok:{trường: đúng/sai} } và bật cờ khi khớp hết. */
  checkStruct(name) {
    const tpl = ETH_TEMPLATES[name], S = this.eth.struct, ok = {};
    let bad = 0;
    for (const f of ETH_FIELDS) {
      const want = tpl[f.k];
      const good = f.k === 'res2' ? String(S.res2 || '').toLowerCase().replace(/^0x/, '') === String(want).toLowerCase() : Number(S[f.k]) === want;
      ok[f.k] = good; if (!good) bad++;
    }
    if (!bad) this.w.flag('struct.ok.' + name);
    return { bad, ok };
  }
  /** Bảng 3.3: kiểm một cột (servoOn / servoOff / startJob); trả số ô sai. */
  checkFill33(col) {
    const tpl = ETH_TEMPLATES[col], F = this.fill33[col];
    let bad = 0;
    for (const f of ETH_FIELDS) {
      const v = String(F[f.k] == null ? '' : F[f.k]).trim().toLowerCase().replace(/^0x/, '');
      const good = f.k === 'res2' ? v === String(tpl.res2).toLowerCase() : v !== '' && parseInt(v, 16) === tpl[f.k];
      if (!good) bad++;
    }
    if (!bad) this.w.flag('fill33.' + col);
    return bad;
  }
  checkMsgParams() {
    const m = this.eth.msg;
    if (+m.dev !== 16) return 'Dev-Type phải bằng 16 (module 218IFD).';
    if (+m.pro !== 2) return 'Pro-Type phải bằng 02 (no protocol).';
    if (+m.cir !== 1) return 'Cir-No phải bằng 01.';
    if (+m.ch !== 1) return 'Ch-No phải bằng 01 (kênh 1).';
    if (this.eth.structAddr === '' || +m.adr !== +this.eth.structAddr) return 'SENDER_DATA_ADR phải trùng địa chỉ xxxxx của struct MAxxxxx.';
    return '';
  }
  /** Ghép struct thành mảng byte (little endian), cắt/đệm theo DATA_SIZE (word). */
  frameBytes() {
    const sz = Math.max(0, Math.min(240, (+this.eth.msg.size | 0) * 2));
    const bytes = [];
    const push = (v, n) => { for (let i = 0; i < n; i++) bytes.push(Number((BigInt(v >>> 0) >> BigInt(8 * i)) & 0xffn)); };
    const S = this.eth.struct;
    for (const f of ETH_FIELDS) {
      if (f.k === 'res2') {
        const hex = String(S.res2 || '').replace(/^0x/i, '').padStart(16, '0').slice(-16);
        for (let i = 7; i >= 0; i--) bytes.push(parseInt(hex.slice(i * 2, i * 2 + 2), 16) || 0);
      } else push(Number(S[f.k]) >>> 0, f.bytes);
      if (f.k === 'res1') { bytes.push(0, 0); }   // ACK = 0 (yêu cầu) và Request ID: tài liệu không liệt kê, khung thật có 2 byte này
    }
    while (bytes.length < sz) bytes.push(0);
    return Uint8Array.from(bytes.slice(0, sz));
  }

  _ethStep(dt) {
    const s = this.msgSt;
    s.complete = false; s.error = false;
    if (s.busy) {
      s.timer -= dt;
      if (s.timer <= 0) {
        s.busy = false;
        const ans = s.pending.ans;
        if (!ans) { s.error = true; s.reason = 'Không nhận được trả lời từ robot (timeout): kiểm tra khung truyền và DATA_SIZE.'; this.w.flag('msg.error'); }
        else {
          const a = parseAnswer(ans);
          this.lastRx = ans;
          if (a.status === 0) { s.complete = true; s.reason = ''; this.w.flag('msg.complete'); }
          else { s.error = true; s.reason = `Robot trả lỗi: Status 0x${a.status.toString(16)}, Added status 0x${a.added.toString(16)}` + (a.added === 0x2010 ? ' (robot chưa ở chế độ REMOTE).' : a.added === 0x3010 ? ' (servo / dừng khẩn).' : '.'); this.w.flag('msg.error'); }
        }
        s.pending = null;
      }
    }
    if (s.abort && s.busy) { s.busy = false; s.pending = null; s.reason = 'Abort: đã hủy gửi.'; this.w.flag('msg.abort'); }
    const rising = s.exec && !s.prevExec;
    s.prevExec = s.exec;
    if (rising && !s.busy) {
      const e1 = this.checkEthConfig() || this.checkMsgParams();
      if (e1) { s.error = true; s.reason = e1; this.w.flag('msg.error'); return; }
      const bytes = this.frameBytes();
      this.lastTx = bytes;
      const ans = this.server.handle(bytes);
      s.busy = true; s.timer = ans ? 0.05 : 0.4; s.pending = { ans };
      this.w.flag('msg.send');
    }
  }
}

export const MC_PANEL = LAYOUT.mc;

/** Ladder mẫu. kind: 'b2_11' (Yêu cầu 1.1 Bài 2), 'b2_21' (Yêu cầu 2.1 Bài 2), 'b3_13' (Yêu cầu 1.3 Bài 3). */
export function sampleLadder(kind) {
  const R = (c, a, t = 'OUT', v = 1) => ({ c: c.map((x) => (typeof x === 'string' ? { a: x, t: 'NO' } : { a: x[0], t: x[1] })), coil: { a, t, v } });
  if (kind === 'b2_11') {
    return [
      R([['DI_00', 'P']], 'M0', 'SET'),
      R([['DI_01', 'P']], 'M0', 'RST'),
      R(['M0', ['DI_11', 'NC']], 'DO_00'),
      R(['M0', 'DI_11'], 'DO_01'),
      R([['DI_12', 'P']], 'DO_02', 'SET'),
      R([['DI_12', 'P']], 'DO_24', 'SET'),
      R([['DI_24', 'P']], 'DO_02', 'RST'),
      R([['DI_24', 'P']], 'DO_24', 'RST'),
    ];
  }
  if (kind === 'b2_21') {
    return [
      // a) Robot On (DI_03): lần 1 bật servo (ML(x+32) = 1), lần 2 tắt (= 2). Lệnh 0x83, Instance 2.
      R([['DI_03', 'P']], 'M1', 'TOG'),
      R([['DI_03', 'P']], 'ETH.CMD', 'MOV', 0x83),
      R([['DI_03', 'P']], 'ETH.INST', 'MOV', 2),
      R([['DI_03', 'P'], 'M1'], 'ETH.DATA', 'MOV', 1),
      R([['DI_03', 'P'], ['M1', 'NC']], 'ETH.DATA', 'MOV', 2),
      R([['DI_03', 'P']], 'MSG.EXECUTE', 'SET'),
      // b) bật DI_31: Start JOB (0x86, Instance 1, dữ liệu 1) chạy chương trình robot của 4.1.2
      R([['DI_31', 'P']], 'ETH.CMD', 'MOV', 0x86),
      R([['DI_31', 'P']], 'ETH.INST', 'MOV', 1),
      R([['DI_31', 'P']], 'ETH.DATA', 'MOV', 1),
      R([['DI_31', 'P']], 'MSG.EXECUTE', 'SET'),
      R(['MSG.COMPLETE'], 'MSG.EXECUTE', 'RST'),
      R(['MSG.ERROR'], 'MSG.EXECUTE', 'RST'),
    ];
  }
  if (kind === 'b3_23') {
    // Yêu cầu 2.3b, c (giữ phần khai báo zero input, servo, băng tải của 1.3)
    return [
      ...sampleLadder('b3_13').slice(0, 14),
      R([['DI_24', 'P']], 'M5', 'SET'), R([['DI_24', 'N']], 'M5', 'RST'),
      R(['DI_24'], 'MPM001.START'),
      R(['DI_25'], 'MPM002.START'), R([['DI_25', 'NC']], 'MPM002.STOP'),
      R(['DI_26'], 'MPM002.PAUSE'),
      R(['SB1'], 'M4', 'RST'),
      R(['SB402'], 'M4', 'SET'), R(['SB403'], 'M4', 'SET'),
      R(['MPM001.STATUS.ALARM'], 'M4', 'SET'), R(['MPM002.STATUS.ALARM'], 'M4', 'SET'), R(['MPM002.STATUS.SYSTEMPAUSE'], 'M4', 'SET'),
      R(['A1.ALARM'], 'M4', 'SET'), R(['B1.ALARM'], 'M4', 'SET'), R(['C1.ALARM'], 'M4', 'SET'),
      R(['M4', 'CLK1S'], 'DO_19'),
      R([['DI_31', 'P']], 'MPM001.CONTROL.ALARMRESET'), R([['DI_31', 'P']], 'MPM002.CONTROL.ALARMRESET'),
      R([['DI_31', 'P']], 'A1.ALARMCLEAR'), R([['DI_31', 'P']], 'B1.ALARMCLEAR'), R([['DI_31', 'P']], 'C1.ALARMCLEAR'),
    ];
  }
  if (kind === 'b3_13') {
    return [
      // khai báo tín hiệu zero input (cách 19) cho A1, B1, C1
      R(['DI_10'], 'A1.ZEROPOINTRETURN.INPUTSIGNAL'), R(['DI_08'], 'B1.ZEROPOINTRETURN.INPUTSIGNAL'), R(['DI_04'], 'C1.ZEROPOINTRETURN.INPUTSIGNAL'),
      // a) Servo On (DI_02) đảo bật / tắt tất cả servo; đèn DO_16..18
      R([['DI_02', 'P']], 'M2', 'TOG'),
      R(['M2'], 'OB80000'), R(['M2'], 'B1.SERVOON'), R(['M2'], 'C1.SERVOON'),
      R(['IB80001'], 'DO_16'), R(['B1.RUNNING'], 'DO_17'), R(['C1.RUNNING'], 'DO_18'),
      // b) băng tải như Bài 2
      R([['DI_00', 'P']], 'M0', 'SET'),
      R([['DI_01', 'P']], 'M0', 'RST'),
      R(['M0', ['DI_11', 'NC']], 'DO_00'),
      R(['M0', 'DI_11'], 'DO_01'),
      // c) Start chạy Motion, Stop dừng; lỗi CPU / servo / Motion → DO_19 nhấp nháy; Robot On (DI_03) reset
      R([['DI_00', 'P']], 'M3', 'SET'), R([['DI_01', 'P']], 'M3', 'RST'),
      R(['M3'], 'MP0002.START'), R([['M3', 'NC']], 'MP0002.STOP'),
      R(['SB1'], 'M4', 'RST'),
      R(['SB402'], 'M4', 'SET'), R(['SB403'], 'M4', 'SET'),
      R(['MP0002.STATUS.ALARM'], 'M4', 'SET'), R(['MP0002.STATUS.SYSTEMPAUSE'], 'M4', 'SET'),
      R(['A1.ALARM'], 'M4', 'SET'), R(['B1.ALARM'], 'M4', 'SET'), R(['C1.ALARM'], 'M4', 'SET'),
      R(['M4', 'CLK1S'], 'DO_19'),
      R([['DI_03', 'P']], 'MP0002.CONTROL.ALARMRESET'), R([['DI_03', 'P']], 'A1.ALARMCLEAR'), R([['DI_03', 'P']], 'B1.ALARMCLEAR'), R([['DI_03', 'P']], 'C1.ALARMCLEAR'),
    ];
  }
  return [];
}

/** Cấu hình Ethernet đúng của Bài 2 (mục 4.2). */
export function fillStruct(mc, name) {
  const t = ETH_TEMPLATES[name];
  for (const f of ETH_FIELDS) mc.eth.struct[f.k] = f.k === 'res2' ? t.res2 : t[f.k];
}
/** Làm đủ thao tác MPE720 của Bài 2 mục 3.2 (dùng cho kiểm thử Node). */
export function goodProject(mc) {
  mc.mpe('newProject', { name: 'LAB', series: 'MP3000', ctrl: 'MP3300' });
  mc.mpe('ifdSave'); mc.mpe('lio'); mc.mpe('lioSave'); mc.mpe('svc', { ok: true }); mc.mpe('svcSave'); mc.mpe('toProject'); mc.mpe('save');
}
export function goodEthSetup(mc, addr = 100) {
  mc.eth.imported = true; mc.eth.varName = 'HDR';
  mc.eth.cfg.robotIp = '192.168.1.11';
  mc.eth.saved = true;
  mc.eth.structAddr = String(addr);
  Object.assign(mc.eth.msg, { dev: 16, pro: 2, cir: 1, ch: 1, adr: addr, size: 18 });
}

/** Cài Axis Variable đúng (Bài 3, mục 4.1.1 và 4.2.2) và giới hạn mềm (Yêu cầu 2.1). */
export function goodAxisSetup(mc) {
  const ax = mc.w.axes;
  ax.setCfg('A1', { creep: 50, ref: 50, dist: 360, input: 'DI-10' });
  ax.setCfg('B1', { creep: 20, ref: 20, dist: 0, input: 'DI-08' });
  ax.setCfg('C1', { creep: 20, ref: 20, dist: 0, input: 'DI-04' });
  ax.setSoft('B1', -280, 1);
  ax.setSoft('C1', -60, 1);
  Object.assign(mc.fixed, { imported: true, unit: 'deg/mm', digits: 1, encoder: 'Incremental', saved: true });
  ax.applyPendingSoft();
}

/** Chương trình Motion mẫu của Bài 3. */
export const SAMPLE_MOTION = {
  MP0001: '// Về zero mâm xoay (cách 19: chỉ dùng tín hiệu zero input)\nZRN[A1]0;\n',
  MP0002: '// Mỗi khi robot báo DI_12, mâm xoay quay thêm 90 độ\nWHILE SB1==1;\n  IOW DI_12==1;\n  INC;\n  MOV[A1]900;\n  ABS;\n  IOW DI_12==0;\nWEND;\n',
  MPM001: '// Về zero: trục đứng C1 trước, rồi trục ngang B1, rồi mâm xoay A1\nZRN[C1]0;\nDO_26=1;\nZRN[B1]0;\nDO_25=1;\nZRN[A1]0;\nDO_24=1;\n',
  MPM002: '// Tọa độ (đơn vị 0,1 mm): GL100 C lên, GL102 C xuống gắp, GL104 C xuống thả, GL200 B ở mâm xoay, GL202 B ở điểm thả\nGL100=0;\nGL102=-580;\nGL104=-580;\nGL200=0;\nGL202=-2400;\nMOV[C1]GL100;\nMOV[B1]GL200;\nWHILE SB1==1;\n  IOW DI_12==1;\n  DO_02=1;\n  INC;\n  MOV[A1]900;\n  ABS;\n  MOV[C1]GL102;\n  DO_05=1;\n  TIM1MS T300;\n  MOV[C1]GL100;\n  MOV[B1]GL202;\n  MOV[C1]GL104;\n  DO_05=0;\n  TIM1MS T300;\n  MOV[C1]GL100;\n  MOV[B1]GL200;\n  DO_02=0;\nWEND;\n',
};
