// ============================================================================
// pendant.js - Logic tay cầm lập trình YRC1000micro (không dùng DOM).
// Giao diện (ui.js) chỉ vẽ view() và chuyển chuột / bàn phím thành press(phím, nhấn|nhả).
// Trình duyệt và kiểm thử Node "bấm" tay cầm bằng cùng một đường.
//
// Thao tác theo tờ Bài 1:
//   Main menu: JOB (Job, Select Job, Create New Job) · VARIABLE (Position Variable)
//              IN/OUT (General Purpose Input / Output) · ROBOT (Current Position, Work Home Pos)
//   Dạy điểm : VARIABLE → Position Variable, PAGE / SHIFT+PAGE chọn P, SELECT kiểu dữ liệu → ROBOT,
//              chạy tay tới điểm, MODIFY + ENTER; FWD (servo bật) đi tới điểm đã lưu.
//   Viết lệnh: INFORM LIST → nhóm → lệnh vào dòng đệm; ←/→ chọn thông số, SELECT, gõ số, ENTER;
//              INSERT + ENTER chèn sau con trỏ, MODIFY + ENTER thay, DELETE + ENTER xóa.
//   Chạy thử : INTERLOCK + TEST START (giữ cả hai). Ngõ ra: INTERLOCK + SELECT.
//   Về home  : ROBOT → Work Home Pos, giữ FWD.
// ============================================================================

import { formatLine } from './lab.js';
import { JOINT_NAMES, IO, SPEED_NAMES } from './config.js';
import { DEG } from './math.js';
import { poseToArrayDeg } from './robot.js';

/** Cây menu chính (mục → màn hình). */
export const MENU = [
  { id: 'JOB', items: [['Job', 'job'], ['Select Job', 'jobsel'], ['Create New Job', 'jobnew']] },
  { id: 'VARIABLE', items: [['Position Variable', 'pvar']] },
  { id: 'IN/OUT', items: [['General Purpose Input', 'gin'], ['General Purpose Output', 'gout']] },
  { id: 'ROBOT', items: [['Current Position', 'robot'], ['Work Home Pos', 'home']] },
];
export const SCREENS = ['job', 'jobsel', 'jobnew', 'pvar', 'gin', 'gout', 'robot', 'home'];
/** Nhóm lệnh của INFORM LIST. */
export const INFORM_GROUPS = [
  ['MOTION', ['MOVJ', 'MOVL']],
  ['IN/OUT', ['DOUT', 'PULSE', 'WAIT']],
  ['CONTROL', ['JUMP', 'LABEL', 'CALL', 'RET', 'TIMER', 'NOP', 'END']],
  ['ARITH', ['SET', 'ADD']],
];
export const INFORM_ITEMS = INFORM_GROUPS.flatMap((g) => g[1]);
export const PV_TYPES = ['PULSE', 'BASE', 'ROBOT', 'TOOL', 'USER'];
export const VK_ROWS = ['1234567890', 'QWERTYUIOP', 'ASDFGHJKL-', 'ZXCVBNM_'];

/** Thông số chỉnh được của từng lệnh (phụ thuộc kiểu điều kiện IF). */
function fieldsOf(b) {
  const cond = b.cond === 'IN' ? ['cond', 'n', 'on'] : b.cond === 'B' ? ['cond', 'cb', 'cv'] : ['cond'];
  switch (b.op) {
    case 'MOVJ': return ['p', 'vj', 'pl'];
    case 'MOVL': return ['p', 'v', 'pl'];
    case 'DOUT': return ['n', 'on'];
    case 'WAIT': return ['n', 'on', 't'];
    case 'TIMER': return ['t'];
    case 'PULSE': return ['n', 't'];
    case 'CALL': return ['job', ...cond];
    case 'RET': return cond;
    case 'JUMP': return ['label', ...cond];
    case 'LABEL': return ['label'];
    case 'SET': case 'ADD': return ['b', 'val'];
    default: return [];
  }
}
const NUMERIC = new Set(['p', 'vj', 'v', 'pl', 'n', 't', 'cb', 'cv', 'b', 'val', 'label']);
const pName = (n) => 'P' + String(n).padStart(3, '0');

export class Pendant {
  constructor(ctl) {
    this.ctl = ctl;
    this.screen = 'job';
    this.menu = { open: false, level: 0, index: 0, sub: 0 };
    this.inform = { open: false, level: 0, g: 0, i: 0 };
    this.buffer = { op: 'MOVJ', p: 1, vj: 10, v: 20, pl: null };
    this.field = 0;
    this.edit = null;          // { typed } khi đang nhập số cho một thông số
    this.pending = null;       // 'insert' | 'delete' | 'modify' chờ ENTER
    this.ioCursor = 1;
    this.pv = 0;               // số biến vị trí đang xem
    this.pvPop = null;         // { index } khi đang chọn kiểu dữ liệu
    this.jsel = 0;             // con trỏ danh sách job
    this.jn = { row: 0, name: '', vk: false };
    this.interlock = false;
    this.shift = false;
    this.area = 2;             // [AREA]: 0 Main Menu, 1 Menu Bar, 2 General Purpose, 3 Human Interface
    this.dirStack = [];        // [DIRECT OPEN]: nơi quay lại khi SHIFT + DIRECT OPEN
    this.bright = 3;           // độ sáng màn hình 1..5 (MAIN MENU + UP/DOWN)
    this.mmHeld = false;
    this.note = 'Sẵn sàng.';
    this.noteLevel = 'info';
    ctl.world.on((e) => { if (e.type === 'msg') { this.note = e.text; this.noteLevel = e.level; } });
  }

  get w() { return this.ctl.world; }
  say(text, level = 'info') { this.note = text; this.noteLevel = level; }

  // ---- dòng đệm -------------------------------------------------------------
  _bufLine() {
    const b = this.buffer;
    const cond = b.cond === 'IN' ? { n: +b.n, on: !!b.on } : b.cond === 'B' ? { b: +b.cb, v: +b.cv } : null;
    switch (b.op) {
      case 'MOVJ': return { op: 'MOVJ', p: pName(b.p), vj: +b.vj, ...(b.pl != null ? { pl: +b.pl } : {}) };
      case 'MOVL': return { op: 'MOVL', p: pName(b.p), v: +b.v, ...(b.pl != null ? { pl: +b.pl } : {}) };
      case 'DOUT': return { op: 'DOUT', n: +b.n, on: !!b.on };
      case 'WAIT': return { op: 'WAIT', n: +b.n, on: !!b.on, t: +(b.t || 0) };
      case 'TIMER': return { op: 'TIMER', t: +b.t };
      case 'PULSE': return { op: 'PULSE', n: +b.n, t: +b.t };
      case 'CALL': return { op: 'CALL', job: b.job || this.ctl.program.name, cond };
      case 'RET': return { op: 'RET', cond };
      case 'LABEL': return { op: 'LABEL', name: '*L' + b.label };
      case 'JUMP': return { op: 'JUMP', label: '*L' + b.label, cond };
      case 'SET': case 'ADD': return { op: b.op, b: +b.b, v: +b.val };
      default: return { op: b.op };
    }
  }
  bufferText() { return formatLine(this._bufLine()); }
  _setBuffer(op) {
    const k = this.buffer;
    const keep = { vj: k.vj ?? 10, v: k.v ?? 20, p: k.p ?? 1, pl: null };
    const d = {
      MOVJ: {}, MOVL: {},
      DOUT: { n: 1, on: true }, WAIT: { n: 5, on: true, t: 0 }, TIMER: { t: 1 }, PULSE: { n: 5, t: 1 },
      CALL: { job: (this.ctl.jobNames().find((j) => j !== this.ctl.program.name) || this.ctl.program.name), cond: null, n: 5, on: true, cb: 0, cv: 0 },
      RET: { cond: null, n: 5, on: true, cb: 0, cv: 0 },
      LABEL: { label: 1 }, JUMP: { label: 1, cond: null, n: 5, on: true, cb: 0, cv: 0 },
      SET: { b: 0, val: 0 }, ADD: { b: 0, val: 1 }, NOP: {}, END: {},
    }[op] || {};
    this.buffer = { op, ...keep, ...d };
    this.field = 0; this.edit = null;
  }
  fields() { return fieldsOf(this.buffer); }
  fieldName() { return this.fields()[this.field]; }

  // ---- phím -------------------------------------------------------------------
  /** Bấm (down = true) hoặc nhả (down = false) một phím hoặc một vùng chạm trên màn hình. */
  press(key, down = true) {
    const w = this.w, c = this.ctl;
    const jm = /^(J[1-6])([+-])$/.exec(key) || /^(E[78])([+-])$/.exec(key);
    if (jm) {
      if (jm[1][0] === 'E') { if (down) this.say('Trục ngoài: không có ở trạm này.', 'warn'); return; }
      this._jog(+jm[1][1] - 1, jm[2], down);
      return;
    }
    switch (key) {
      case 'ENABLE': w.setEnable(down); return;
      case 'ENABLE_HARD': if (down) w.squeezeEnable(); return;   // bóp mạnh: ngắt servo (Hình 9)
      case 'HIGH_SPEED': w.boost = down; return;
      case 'INTERLOCK': this.interlock = down; return;
      case 'MAIN_MENU':
        this.mmHeld = down;
        if (down) { this._mmBright = false; this.menu.open = !this.menu.open; this.menu.level = 0; this.inform.open = false; }
        else if (this._mmBright) this.menu.open = !this.menu.open;   // vừa chỉnh độ sáng: trả menu về như cũ
        return;
      case 'SHIFT': this.shift = down; return;
      case 'TEST_START':
        if (down && !this.interlock) { this.say('Giữ INTERLOCK rồi nhấn TEST START để chạy thử.', 'warn'); return; }
        if (down && this.screen !== 'job') { this.say('Chạy thử từ màn hình JOB.', 'warn'); return; }
        c.testRun(down); return;
      case 'FWD':
        if (this.screen === 'home') c.goHome(down);
        else if (this.screen === 'pvar') c.goPvar(down, pName(this.pv));
        else c.fwd(down);
        return;
      case 'BWD': c.bwd(down); return;
      default: break;
    }
    if (!down) return;
    if (key.startsWith('MENU_')) { this._touchMenu(key.slice(5)); return; }
    if (key.startsWith('SUB_')) { this.openScreen(key.slice(4)); return; }
    if (key.startsWith('IO_')) { this.ioCursor = Math.min(IO.nOut, Math.max(1, +key.slice(3))); return; }
    if (key.startsWith('VK_')) { this._vk(key.slice(3)); return; }
    if (key.startsWith('JSEL_')) { this.jsel = +key.slice(5); this._select(); return; }
    switch (key) {
      case 'START': c.start(); return;
      case 'HOLD': c.holdButton(); return;
      case 'ESTOP': if (w.estop) w.resetEstop(); else w.pressEstop(); return;
      case 'RESET_ALARM': w.resetAlarm(); return;
      case 'MODE_TEACH': w.setMode('teach'); return;
      case 'MODE_PLAY': w.setMode('play'); return;
      case 'MODE_REMOTE': w.setMode('remote'); return;
      case 'SERVO_ON_READY': w.servoOnReady(); return;
      case 'COORD': this._cycleCoord(); return;
      case 'HIGH': w.speedUp(); this.say('Tốc độ chạy tay: ' + w.speedName); return;
      case 'LOW': w.speedDown(); this.say('Tốc độ chạy tay: ' + w.speedName); return;
      case 'AREA': {
        this.area = (this.area + 1) % 4;
        const names = ['Main Menu', 'Menu Bar', 'General Purpose', 'Human Interface'];
        if (this.area === 0) { this.menu.open = true; this.menu.level = 0; } else if (this.menu.open && this.area === 1) this.menu.open = false;
        this.say('AREA: con trỏ ở vùng ' + names[this.area] + '.');
        return;
      }
      case 'DIRECT_OPEN': this._directOpen(); return;
      case 'MOTION_TYPE': this._motionType(); return;
      case 'INFORM_LIST': this._openInform(); return;
      case 'PAGE': this._page(this.shift ? -1 : 1); return;
      case 'ROBOT': this.openScreen('robot'); return;
      case 'CANCEL': this._cancel(); return;
      case 'SELECT': this._select(); return;
      case 'ENTER': this._enter(); return;
      case 'INSERT': this._arm('insert', 'Bấm ENTER để CHÈN dòng đệm vào sau con trỏ.'); return;
      case 'DELETE': this._arm('delete', 'Bấm ENTER để XÓA dòng con trỏ.'); return;
      case 'MODIFY':
        if (this.screen === 'pvar') { this.pending = 'pvmodify'; this.say(`Bấm ENTER để lưu vị trí hiện tại vào ${pName(this.pv)}.`); return; }
        this._arm('modify', 'Bấm ENTER để THAY dòng con trỏ bằng dòng đệm.'); return;
      case 'UP': case 'DOWN': case 'LEFT': case 'RIGHT': this._cursor(key); return;
      default: break;
    }
    if (/^[0-9.]$/.test(key)) this._digit(key);
  }

  _jog(axisIdx, sign, down) {
    const w = this.w;
    const name = w.coord === 'joint' ? JOINT_NAMES[axisIdx] : ['X', 'Y', 'Z', 'Rx', 'Ry', 'Rz'][axisIdx];
    w.jogKey(name + sign, down);
  }
  _cycleCoord() {
    const order = ['joint', 'base', 'tool', 'user'];
    const w = this.w;
    w.setCoord(order[(order.indexOf(w.coord) + 1) % order.length]);
    this.say('Hệ tọa độ: ' + { joint: 'JOINT', base: 'CARTESIAN', tool: 'TOOL', user: 'USER' }[w.coord]);
  }
  _motionType() {
    if (this.screen !== 'job') return;
    this._setBuffer(this.buffer.op === 'MOVJ' ? 'MOVL' : 'MOVJ');
    this.w.flag('motiontype');
    this.say('Dòng đệm: ' + this.bufferText());
  }
  _openInform() {
    if (this.screen !== 'job') { this.say('INFORM LIST dùng ở màn hình JOB.', 'warn'); return; }
    this.inform = { open: !this.inform.open, level: 0, g: 0, i: 0 };
    this.menu.open = false;
  }
  _arm(kind, text) {
    if (this.screen !== 'job') { this.say('Chuyển sang màn hình JOB trước.', 'warn'); return; }
    this.pending = kind; this.edit = null;
    this.say(text);
  }
  _cancel() {
    if (this.edit) { this.edit = null; this.say('Hủy nhập số.'); return; }
    if (this.pending) { this.pending = null; this.say('Đã hủy.'); return; }
    if (this.pvPop) { this.pvPop = null; return; }
    if (this.jn.vk) { this.jn.vk = false; return; }
    if (this.inform.open) { if (this.inform.level) this.inform.level = 0; else this.inform.open = false; return; }
    if (this.menu.open) { if (this.menu.level) this.menu.level = 0; else this.menu.open = false; return; }
    this.say('Đã hủy.');
  }
  _page(dir) {
    if (this.screen !== 'pvar') { this.say('PAGE: dùng ở màn hình Position Variable.', 'warn'); return; }
    this.pv = (this.pv + dir + 128) % 128;
    this.pending = null; this.pvPop = null;
  }

  _touchMenu(id) {
    const i = MENU.findIndex((m) => m.id === id);
    if (i < 0) return;
    this.menu = { open: true, level: 1, index: i, sub: 0 };
    this.inform.open = false;
  }

  /** [DIRECT OPEN]: mở nội dung liên quan dòng lệnh (CALL → job được gọi, MOVJ/MOVL → biến vị trí);
   *  [SHIFT] + [DIRECT OPEN]: quay lại dòng lệnh ban đầu. */
  _directOpen() {
    const c = this.ctl;
    if (this.shift) {
      const back = this.dirStack.pop();
      if (!back) { this.say('Không có nội dung để quay lại.', 'warn'); return; }
      c.selectJob(back.job); c.cursor = back.cursor; this.openScreen('job');
      this.say('Quay lại ' + back.job + ', dòng ' + String(back.cursor).padStart(4, '0') + '.');
      return;
    }
    if (this.screen !== 'job') { this.say('DIRECT OPEN dùng trên dòng lệnh ở màn hình JOB.', 'warn'); return; }
    const l = c.program.lines[c.cursor];
    const back = { job: c.program.name, cursor: c.cursor };
    if (l && l.op === 'CALL') {
      if (!c.jobs[l.job]) { this.say('Job ' + l.job + ' chưa có.', 'warn'); return; }
      this.dirStack.push(back); c.selectJob(l.job); c.cursor = 0; this.openScreen('job');
      this.say('DIRECT OPEN: mở job ' + l.job + ' (SHIFT + DIRECT OPEN để quay lại).');
    } else if (l && (l.op === 'MOVJ' || l.op === 'MOVL')) {
      this.dirStack.push(back); this.pv = +l.p.slice(1); this.openScreen('pvar');
      this.say('DIRECT OPEN: biến vị trí ' + l.p + ' (SHIFT + DIRECT OPEN để quay lại).');
    } else this.say('Dòng này không có nội dung liên quan.', 'warn');
  }

  _cursor(key) {
    const up = key === 'UP', dn = key === 'DOWN';
    if (this.mmHeld && (up || dn)) { this._mmBright = true; this.bright = Math.min(5, Math.max(1, this.bright + (up ? 1 : -1))); this.say('Độ sáng màn hình: ' + this.bright + '/5'); return; }
    if (this.shift && this.screen === 'job' && (up || dn) && !this.menu.open && !this.inform.open) {
      const c = this.ctl, n = c.program.lines.length;
      c.cursor = Math.max(0, Math.min(n - 1, c.cursor + (up ? -7 : 7)));
      return;
    }
    if (this.menu.open) {
      if (this.menu.level === 0) { const n = MENU.length; if (up) this.menu.index = (this.menu.index + n - 1) % n; if (dn) this.menu.index = (this.menu.index + 1) % n; }
      else { const n = MENU[this.menu.index].items.length; if (up) this.menu.sub = (this.menu.sub + n - 1) % n; if (dn) this.menu.sub = (this.menu.sub + 1) % n; }
      return;
    }
    if (this.inform.open) {
      const n = this.inform.level === 0 ? INFORM_GROUPS.length : INFORM_GROUPS[this.inform.g][1].length;
      const k = this.inform.level === 0 ? 'g' : 'i';
      if (up) this.inform[k] = (this.inform[k] + n - 1) % n;
      if (dn) this.inform[k] = (this.inform[k] + 1) % n;
      return;
    }
    if (this.pvPop) { const n = PV_TYPES.length; if (up) this.pvPop.index = (this.pvPop.index + n - 1) % n; if (dn) this.pvPop.index = (this.pvPop.index + 1) % n; return; }
    switch (this.screen) {
      case 'job': {
        const c = this.ctl, n = c.program.lines.length;
        if (up) c.cursor = Math.max(0, c.cursor - 1);
        if (dn) c.cursor = Math.min(n - 1, c.cursor + 1);
        if (key === 'LEFT' || key === 'RIGHT') {
          const nf = this.fields().length;
          if (nf) { this.field = (this.field + (key === 'RIGHT' ? 1 : nf - 1)) % nf; this.edit = null; this.say('Thông số: ' + this.fieldName() + ' (SELECT để sửa)'); }
        }
        break;
      }
      case 'gout': case 'gin':
        if (up) this.ioCursor = Math.max(1, this.ioCursor - 1);
        if (dn) this.ioCursor = Math.min(IO.nOut, this.ioCursor + 1);
        break;
      case 'jobsel': { const n = this.ctl.jobNames().length; if (up) this.jsel = (this.jsel + n - 1) % n; if (dn) this.jsel = (this.jsel + 1) % n; break; }
      case 'jobnew': if (up || dn) this.jn.row = 1 - this.jn.row; break;
      default: break;
    }
  }

  _select() {
    const w = this.w, c = this.ctl;
    if (this.menu.open) {
      if (this.menu.level === 0) { this.menu.level = 1; this.menu.sub = 0; return; }
      this.openScreen(MENU[this.menu.index].items[this.menu.sub][1]);
      return;
    }
    if (this.inform.open) {
      if (this.inform.level === 0) { this.inform.level = 1; this.inform.i = 0; return; }
      this._setBuffer(INFORM_GROUPS[this.inform.g][1][this.inform.i]);
      this.inform.open = false;
      this.say('Dòng đệm: ' + this.bufferText() + '  (←/→ chọn thông số, SELECT, gõ số, ENTER)');
      return;
    }
    switch (this.screen) {
      case 'gout': {
        if (!this.interlock) { this.say('Giữ INTERLOCK rồi nhấn SELECT để bật / tắt ngõ ra.', 'warn'); return; }
        if (w.mode !== 'teach') { this.say('Chỉ bật/tắt ngõ ra bằng tay ở chế độ TEACH.', 'warn'); return; }
        const n = this.ioCursor;
        w.setOut(n, !w.out[n]);
        w.flag('inout.toggle'); w.flag('gpo.toggle.' + n);
        this.say(`OUT#${n} = ${w.out[n] ? 'ON' : 'OFF'}`);
        return;
      }
      case 'pvar':
        if (!this.pvPop) this.pvPop = { index: Math.max(0, PV_TYPES.indexOf(c.pvType[pName(this.pv)] || 'ROBOT')) };
        else {
          const t = PV_TYPES[this.pvPop.index];
          this.pvPop = null;
          if (t !== 'ROBOT') { this.say('Bài thí nghiệm dùng kiểu ROBOT (các kiểu khác: mô phỏng đơn giản hóa không hỗ trợ).', 'warn'); return; }
          c.pvType[pName(this.pv)] = 'ROBOT';
          w.flag('pvar.type');
          this.say(`${pName(this.pv)}: kiểu dữ liệu ROBOT. Chạy tay tới điểm rồi MODIFY + ENTER.`);
        }
        return;
      case 'jobsel': {
        const names = c.jobNames();
        const n = names[Math.min(this.jsel, names.length - 1)];
        if (c.selectJob(n)) { this.openScreen('job'); this.say('Đã mở job ' + n + '.'); }
        return;
      }
      case 'jobnew':
        if (this.jn.row === 0) { this.jn.vk = true; this.say('Nhập tên job bằng bàn phím trên màn hình, xong nhấn ENTER.'); return; }
        if (!this.jn.name) { this.say('Chưa có tên job.', 'warn'); return; }
        if (c.jobs[this.jn.name]) { this.say('Job ' + this.jn.name + ' đã có.', 'warn'); return; }
        c.newJob(this.jn.name);
        this.say('EXECUTE: đã tạo job ' + this.jn.name + '.');
        this.jn = { row: 0, name: '', vk: false };
        this.openScreen('job');
        return;
      case 'job': {
        const f = this.fieldName();
        if (!f) return;
        if (f === 'on') this.buffer.on = !this.buffer.on;
        else if (f === 'cond') this.buffer.cond = { null: 'IN', IN: 'B', B: null }[String(this.buffer.cond)];
        else if (f === 'job') { const js = c.jobNames(); this.buffer.job = js[(js.indexOf(this.buffer.job) + 1) % js.length]; }
        else if (NUMERIC.has(f)) { this.edit = { typed: '' }; this.say(`Nhập ${f} bằng phím số rồi nhấn ENTER.`); return; }
        this.say('Dòng đệm: ' + this.bufferText());
        return;
      }
      default: break;
    }
  }

  _vk(ch) {
    if (this.screen !== 'jobnew' || !this.jn.vk) return;
    if (ch === 'BS') this.jn.name = this.jn.name.slice(0, -1);
    else if (this.jn.name.length < 16) this.jn.name += ch;
  }

  openScreen(name) {
    if (name === 'inout') name = 'gout';
    if (!SCREENS.includes(name)) return;
    this.screen = name;
    this.menu.open = false; this.inform.open = false;
    this.pending = null; this.edit = null; this.pvPop = null;
    if (name === 'jobsel') this.jsel = Math.max(0, this.ctl.jobNames().indexOf(this.ctl.program.name));
    if (name === 'jobnew') this.jn = { row: 0, name: '', vk: false };
    this.w.flag('screen.' + name);
    this.say({
      job: 'JOB: ' + this.ctl.program.name, jobsel: 'Select Job: chọn job rồi SELECT.', jobnew: 'Create New Job: SELECT vào JOB NAME.',
      pvar: 'Position Variable: PAGE / SHIFT+PAGE đổi điểm.', gin: 'General Purpose Input.', gout: 'General Purpose Output: INTERLOCK + SELECT để bật/tắt.',
      robot: 'Current Position.', home: 'Work Home Pos: giữ FWD (servo bật, giữ ENABLE) để về HOME.',
    }[name]);
  }

  _digit(d) {
    if (this.screen === 'jobnew' && this.jn.vk) { if (d !== '.') this._vk(d); return; }
    if (this.screen !== 'job' || !this.edit) { if (this.screen === 'job') this.say('Chọn thông số (←/→) rồi SELECT trước khi gõ số.', 'warn'); return; }
    if (d === '.' && !['t', 'vj', 'v'].includes(this.fieldName())) return;
    this.edit.typed += d;
    this.say(`${this.fieldName()} = ${this.edit.typed}  (ENTER)`);
  }
  _applyEdit() {
    const f = this.fieldName(), v = parseFloat(this.edit.typed);
    this.edit = null;
    if (!Number.isFinite(v)) { this.say('Chưa nhập số.', 'warn'); return; }
    const b = this.buffer;
    const lim = { n: [1, IO.nOut], p: [0, 127], pl: [0, 4], cb: [0, 99], b: [0, 99], cv: [0, 255], val: [0, 255], label: [0, 99], vj: [0.01, 100], v: [0.1, 1500], t: [0, 999] }[f];
    let x = lim ? Math.min(lim[1], Math.max(lim[0], v)) : v;
    if (['n', 'p', 'pl', 'cb', 'b', 'cv', 'val', 'label'].includes(f)) x = Math.round(x);
    b[f] = x;
    this.say('Dòng đệm: ' + this.bufferText());
  }

  _enter() {
    const c = this.ctl, w = this.w;
    if (this.screen === 'jobnew' && this.jn.vk) { this.jn.vk = false; this.jn.row = 1; this.say('Tên job: ' + this.jn.name + '. Chọn EXECUTE rồi SELECT.'); return; }
    if (this.edit) { this._applyEdit(); return; }
    if (!this.pending) { if (this.screen === 'job') this.say('Dòng đệm: ' + this.bufferText()); return; }
    const kind = this.pending;
    this.pending = null;
    if (kind === 'pvmodify') {
      const name = pName(this.pv);
      if (c.pvType[name] !== 'ROBOT') { this.say(`Chọn kiểu dữ liệu ROBOT cho ${name} (SELECT) trước.`, 'warn'); return; }
      c.setPvar(name, w.q.map((v) => v / DEG));
      this.say(`Đã lưu vị trí hiện tại vào ${name}.`);
      return;
    }
    const line = this._bufLine();
    if (kind === 'insert') {
      if ((line.op === 'MOVJ' || line.op === 'MOVL') && !c.pointOf(line.p)) this.say(`Lưu ý: ${line.p} chưa có dữ liệu (dạy ở Position Variable).`, 'warn');
      c.insertLine(line);
      w.flag('insert'); w.flag('insert.' + line.op);
      if (this.noteLevel !== 'warn') this.say(`Đã chèn: ${formatLine(line)}`);
    } else if (kind === 'modify') {
      if (!c.program.lines[c.cursor]) return;
      c.modifyLine(line); w.flag('modify');
      this.say(`Đã thay: ${formatLine(line)}`);
    } else if (kind === 'delete') {
      const old = c.program.lines[c.cursor];
      if (old && (old.op === 'NOP' || old.op === 'END')) { this.say('Không xóa NOP / END.', 'warn'); return; }
      c.deleteLine(); w.flag('delete');
      this.say('Đã xóa dòng.');
    }
  }

  // ---- dữ liệu cho giao diện ------------------------------------------------------------
  view() {
    const w = this.w, c = this.ctl, run = c.run;
    const status = {
      mode: w.mode, coord: w.coord, speed: w.speedName, servo: w.servo, estop: w.estop, alarm: w.alarm, alarmCode: w.alarmCode,
      run: run.state, test: !!run.test, hold: w.hold, boost: w.boost, enable: w.enable, interlock: this.interlock, shift: this.shift,
      security: 'EDIT', tool: 0, area: this.area, bright: this.bright,
      pageLamp: this.screen === 'pvar' || (this.screen === 'jobsel' && c.jobNames().length > 7), directLamp: this.dirStack.length > 0,
    };
    const v = {
      screen: this.screen, status, note: this.note, noteLevel: this.noteLevel,
      menu: { open: this.menu.open, level: this.menu.level, index: this.menu.index, sub: this.menu.sub, tree: MENU },
      inform: { open: this.inform.open, level: this.inform.level, g: this.inform.g, i: this.inform.i, groups: INFORM_GROUPS },
      pending: this.pending, edit: this.edit,
    };
    const fieldsTxt = this.fields().map((f, i) => ({ f, cur: i === this.field }));
    switch (this.screen) {
      case 'job':
        v.job = {
          name: c.program.name,
          lines: c.program.lines.map((l, i) => ({ addr: String(i).padStart(4, '0'), text: formatLine(l), current: i === c.cursor, running: (run.state === 'running' || run.state === 'paused') && run.pc === i && c.program === c.program })),
          cursor: c.cursor, buffer: this.bufferText(), field: this.fieldName() || '', fields: fieldsTxt,
        };
        break;
      case 'jobsel': v.jobsel = { names: c.jobNames(), cursor: this.jsel, cur: c.program.name }; break;
      case 'jobnew': v.jobnew = { ...this.jn, rows: VK_ROWS }; break;
      case 'pvar': {
        const n = pName(this.pv), q = c.pvar[n];
        v.pvar = { name: n, type: c.pvType[n] || '*****', q, pop: this.pvPop ? { index: this.pvPop.index, items: PV_TYPES } : null };
        break;
      }
      case 'robot': v.robot = { joints: w.q.map((q) => q / DEG), pose: poseToArrayDeg(w.pose()), names: JOINT_NAMES, coord: w.coord }; break;
      case 'gin': case 'gout':
        v.io = { in: Array.from({ length: IO.nIn }, (_, i) => w.getIn(i + 1)), out: Array.from({ length: IO.nOut }, (_, i) => !!w.out[i + 1]), cursor: this.ioCursor };
        break;
      case 'home': v.home = { joints: w.q.map((q) => q / DEG), atHome: w.q.every((q) => Math.abs(q) < 0.05 * DEG) }; break;
      default: break;
    }
    return v;
  }
}
export { SPEED_NAMES };
