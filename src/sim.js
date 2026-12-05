// ============================================================================
// sim.js - Mô phỏng thế giới: robot (servo, chạy tay, quỹ đạo), tay kẹp,
// băng tải, cảm biến, vật thể (rơi, xếp chồng), thùng, camera 3D.
// Không dùng DOM, nên chạy được trong Node để kiểm thử.
//
// Vòng lặp: world.step(dt) gọi theo bước cố định ~1/120 s.
// ============================================================================

import {
  DEG, posOf, rotOf, R3mul, R3T, R3vec, rToAxisAngle, axisAngleToR, lerp, len, sub, add, mulS, clamp,
} from './math.js';
import {
  frames, fkPose, ikNearest, limitViolation, tableCollision, singularity, movePose, HOME, LIMITS, jointDist,
} from './robot.js';
import {
  JOG, MAX_JOINT_SPEED, MAGNET, LAYOUT, OBJ_SIZE, COLORS, IO, JOINT_NAMES, SPEED_NAMES,
} from './config.js';
import { Axes } from './axes.js';
import { checkCollision } from './collide.js';

const H = OBJ_SIZE / 2;

/** Thứ tự vật xuất hiện (khay và băng tải) - cố định để thí nghiệm lặp lại được. */
export const OBJECT_SEQUENCE = [
  ['red', 'cube'], ['green', 'cylinder'], ['blue', 'prism'], ['red', 'cylinder'],
  ['green', 'prism'], ['blue', 'cube'], ['red', 'prism'], ['green', 'cube'], ['blue', 'cylinder'],
];
/** 4 ô đặt vật trên khay. */
export const TRAY_SLOTS = [[230, -32], [290, -32], [230, 32], [290, 32]];


export class World {
  constructor() {
    this.listeners = [];
    this.flags = new Set();
    this.messages = [];
    this.counters = {};
    this.reset();
  }

  /** Đưa mọi thứ về trạng thái ban đầu. */
  reset() {
    this.t = 0;
    this.awayFromHome = false; this.tHome = -1; this.tReset = -1;
    this.q = HOME.slice();
    this.mode = 'teach';       // 'teach' | 'play' | 'remote'
    this.servo = 'off';        // 'off' | 'ready' | 'on'
    this.enable = false;       // thanh ENABLE đang được giữ
    this.estop = false;
    this.hold = false;         // HOLD: tạm dừng chuyển động
    this.coord = 'joint';      // 'joint' | 'base' (Cartesian) | 'tool' | 'user'
    this.speedLevel = 2;       // 0 INCH, 1 LOW, 2 MED, 3 HIGH
    this.boost = false;        // phím HIGH SPEED
    this.keys = new Set();     // phím chạy tay đang giữ: 'S+', 'X-', ...
    this.out = new Array(IO.nOut + 1).fill(false);
    this.sw = new Array(IO.nIn + 1).fill(false); // công tắc IN#3..8
    this.grip = 0;             // 1 = nam châm đang bật
    this.held = null;
    this.motion = null;
    this.conveyorOn = false;
    this.mcConveyor = false;   // DO_00 của Machine Controller (biến tần băng tải)
    this.mcIn = null;          // khi Machine Controller RUN: mảng IN#1..4 do DO_01..04 điều khiển
    this.axes = new Axes(this);
    this.objects = [];
    this.nextId = 1;
    this.spawnCount = 0;
    this.spawnTimer = 0;
    this.trayCount = 0;
    this.jogAcc = {};
    this.alarm = null;
    this.alarmCode = 0;
    this.alarmLog = [];       // nhật ký alarm: { t, code, name, detail, q, tcp }
    this.enableLock = false;  // đang bóp mạnh ENABLE (Hình 9): phải nhả hẳn mới bật lại
    this.lampTimer = 0;
    this.lastTcp = posOf(frames(this.q)[6]);
  }

  // ---- thông báo & cờ sự kiện ----------------------------------------------
  on(fn) { this.listeners.push(fn); }
  /** Đẩy một thông báo tới nhật ký và người nghe (giao diện). */
  msg(text, level = 'info') {
    this.messages.push({ t: this.t, text, level });
    if (this.messages.length > 200) this.messages.shift();
    for (const fn of this.listeners) fn({ type: 'msg', text, level, t: this.t });
  }
  /** Ghi cờ sự kiện (dùng để tự chấm bước thí nghiệm). */
  flag(name) {
    if (!this.flags.has(name)) {
      this.flags.add(name);
      for (const fn of this.listeners) fn({ type: 'flag', name, t: this.t });
    }
  }
  has(name) { return this.flags.has(name); }

  // ---- servo / chế độ / dừng khẩn -------------------------------------------
  /** Phím SERVO ON READY. TEACH: vào trạng thái sẵn sàng (nháy). PLAY: bật ngay. */
  servoOnReady() {
    if (this.estop) { this.msg('Đang dừng khẩn: nhả nút dừng khẩn (RESET) trước.', 'warn'); return; }
    if (this.alarm && this.alarmCode) { this.msg(`Đang có ALARM ${this.alarmCode}: bấm RESET để xóa alarm trước.`, 'warn'); return; }
    if (this.mode !== 'teach') {
      this.servo = 'on';
      this.flag('servo.on'); this.flag('servo.on.play');
      this.msg('SERVO ON (PLAY).');
    } else if (this.servo === 'off') {
      this.servo = 'ready';
      this.msg('SERVO ON READY: giữ nhẹ thanh ENABLE để bật servo.');
    }
  }
  /** Thanh ENABLE: giữ để bật servo (TEACH); nhả thì servo ngắt, quay lại READY. */
  setEnable(on) {
    if (!on) this.enableLock = false;
    if (on && this.enableLock) return;
    this.enable = on;
    if (this.mode !== 'teach' || this.estop) return;
    if (on && this.servo === 'ready') {
      this.servo = 'on';
      this.flag('servo.on'); this.flag('servo.on.teach');
      this.msg('SERVO ON.');
    } else if (!on && this.servo === 'on') {
      this.servo = 'ready';
      this.motion = null;
      this.msg('Nhả ENABLE: servo ngắt. Giữ lại ENABLE để bật tiếp.', 'warn');
    }
  }
  /** Bóp mạnh ENABLE (vị trí 3, Hình 9): ngắt servo ngay; phải nhả hẳn rồi giữ nhẹ lại. */
  squeezeEnable() {
    if (this.enable) this.setEnable(false);
    this.enableLock = true;
    this.enable = false;
    this.motion = null;
    if (this.mode === 'teach' && this.servo === 'on') this.servo = 'ready';
    this.flag('enable.squeeze');
    this.msg('Bóp mạnh ENABLE: servo ngắt (vị trí 3). Nhả hẳn rồi giữ nhẹ lại.', 'warn');
  }

  /**
   * Báo alarm kiểu YRC1000micro: dừng ngay, tắt servo, đèn tháp đỏ, ghi nhật ký.
   * Mã và tên alarm là GIẢ ĐỊNH của bản mô phỏng (4315 COLLISION DETECT ...).
   */
  raiseAlarm(code, name, detail) {
    this.motion = null;
    this.keys.clear();
    this.servo = 'off';
    this.hold = false;
    this.alarm = name; this.alarmCode = code;
    const tcp = this.tcp().map((v) => Math.round(v));
    const q = this.q.map((v) => Math.round((v / DEG) * 10) / 10);
    this.alarmLog.push({ t: Math.round(this.t * 100) / 100, code, name, detail, q, tcp });
    if (this.alarmLog.length > 50) this.alarmLog.shift();
    this.flag('alarm'); this.flag('alarm.' + code);
    this.msg(`ALARM ${code} ${name}: ${detail}. TCP (${tcp.join(', ')}). Xử lý: RESET → SERVO ON → chạy tay lùi ra.`, 'error');
  }
  /** Xóa alarm (nút RESET trên màn hình alarm hoặc trên bảng điều khiển). Servo vẫn tắt. */
  resetAlarm() {
    if (this.estop) { this.msg('Đang dừng khẩn: xoay nhả nút dừng khẩn trước.', 'warn'); return; }
    if (!this.alarm) return;
    this.alarm = null; this.alarmCode = 0;
    this.flag('alarm.reset');
    this.msg('Đã RESET alarm. Bấm SERVO ON READY, giữ ENABLE rồi chạy tay lùi ra khỏi vật.');
  }

  /** Kiểm tra va chạm sau mỗi bước; chạm thì trả robot / trục về vị trí trước bước, đẩy vật và báo alarm. */
  _collisionStep(qPrev, physPrev) {
    const moved = this.q.some((v, i) => v !== qPrev[i]) || ['A1', 'B1', 'C1'].some((a) => this.axes.phys[a] !== physPrev[a]);
    if (!moved) return;
    const hit = checkCollision(this, this.q, this.held);
    if (!hit) return;
    const robotMoved = this.q.some((v, i) => v !== qPrev[i]);
    const tcpNow = this.tcp();
    this.q = qPrev.slice();
    const tcpPrev = this.tcp();
    if (!robotMoved || /trục C|xe trượt|tay trượt/.test(hit.what)) {
      Object.assign(this.axes.phys, physPrev);
      for (const a of ['A1', 'B1', 'C1']) { this.axes.move[a] = null; this.axes.zrn[a] = null; this.axes.jogDir[a] = 0; }
      if (!robotMoved) this.axes.alarm.B1 = this.axes.alarm.B1 || 0xC1;
    }
    // vật bị chạm: đẩy lệch theo hướng chuyển động, nhanh thì đẩy xa hơn; bị đẩy khỏi mép thì rơi
    if (hit.obj && hit.obj.state !== 'held') {
      const o = hit.obj;
      let dx = tcpNow[0] - tcpPrev[0], dy = tcpNow[1] - tcpPrev[1];
      const sp = Math.hypot(dx, dy) / this._dt;
      if (Math.hypot(dx, dy) < 1e-6) { dx = o.p[0] - hit.point[0]; dy = o.p[1] - hit.point[1]; }
      const nrm = Math.hypot(dx, dy) || 1;
      const dist = Math.min(80, Math.max(3, (sp || 20) * 0.08));
      o.p[0] += (dx / nrm) * dist; o.p[1] += (dy / nrm) * dist;
      if (o.state !== 'belt') o.state = 'free';
      o.vz = 0;
      this.flag('object.pushed');
    }
    const mode = this.motion ? 'chạy chương trình' : this.keys.size ? 'chạy tay' : 'trục MP3300';
    this.raiseAlarm(4315, 'COLLISION DETECT', `${hit.part} chạm ${hit.what} (sâu ${hit.depth.toFixed(1)} mm, ${mode})`);
    this.flag('collision'); this.flag('collision.' + hit.what);
  }

  setMode(m) {
    if (m === this.mode) return;
    this.mode = m;
    this.servo = 'off';
    this.motion = null;
    this.keys.clear();
    this.msg('Chế độ ' + (m === 'play' ? 'PLAY' : m === 'remote' ? 'REMOTE' : 'TEACH') + '. Servo tắt, bật lại bằng SERVO ON READY.');
    this.flag('mode.' + m);
  }
  pressEstop() {
    if (this.estop) return;
    this.estop = true;
    this.servo = 'off';
    this.motion = null;
    this.keys.clear();
    this.hold = false;
    this.alarm = 'ESTOP';
    this.flag('estop');
    this.msg('DỪNG KHẨN. Xoay nhả nút dừng khẩn (RESET) rồi bật lại SERVO.', 'error');
  }
  resetEstop() {
    if (!this.estop) return;
    this.estop = false;
    this.alarm = null;
    this.tReset = this.t;
    this.flag('estop.reset');
    this.msg('Đã RESET dừng khẩn. Bấm SERVO ON READY.');
  }
  setCoord(c) { this.coord = c; this.flag('coord.' + c); }
  speedUp() { this.speedLevel = Math.min(SPEED_NAMES.length - 1, this.speedLevel + 1); }
  speedDown() { this.speedLevel = Math.max(0, this.speedLevel - 1); }
  get speedName() { return SPEED_NAMES[this.speedLevel]; }

  // ---- I/O -----------------------------------------------------------------
  setOut(n, on) {
    if (n < 1 || n > IO.nOut) return;
    if (this.out[n] === on) return;
    this.out[n] = on;
    if (n === IO.OT.magnet) this.onMagnet(on);
    if (n === IO.OT.conveyor) { this.conveyorOn = on; this.flag(on ? 'ot2.on' : 'ot2.off'); }
    this.flag('ot' + n + (on ? '.on' : '.off'));
  }
  setSwitch(n, on) {
    if (n < 3 || n > IO.nIn) return;
    this.sw[n] = on;
    this.flag('sw' + n);
  }
  /** Đọc ngõ vào IN#n: 1 = cảm biến cuối băng, 2 = đang giữ vật, 3..8 = công tắc. */
  getIn(n) {
    if (this.forceIn && n in this.forceIn) return !!this.forceIn[n];   // chỉ dùng cho bộ kiểm tra (người vận hành ảo)
    if (this.mcIn && n >= 1 && n <= 4) return !!this.mcIn[n];
    if (n === IO.IN.sensor) return this.sensorActive();
    if (n === IO.IN.holding) return !!this.held;
    return !!this.sw[n];
  }
  sensorActive() {
    if (this.faults && this.faults.has('sensor')) return false;   // lỗi: cảm biến không báo
    const s = LAYOUT.sensor, c = LAYOUT.conveyor;
    for (const o of this.objects) {
      if (o.state === 'belt' && Math.abs(o.p[0] - s.x) <= s.halfWindow && Math.abs(o.p[1] - c.cy) <= c.width / 2) return true;
    }
    return false;
  }

  // ---- tư thế ---------------------------------------------------------------
  tcp() { return posOf(frames(this.q)[6]); }
  pose() { return fkPose(this.q); }

  // ---- chạy tay -----------------------------------------------------------
  /** Giữ/nhả phím chạy tay, ví dụ 'S+', 'X-', 'Rz+'. */
  jogKey(key, down) {
    if (down) this.keys.add(key); else this.keys.delete(key);
  }

  _jogStep(dt) {
    if (!this.keys.size) return;
    if (this.estop) return;
    if (this.mode !== 'teach' || this.servo !== 'on' || !this.enable) {
      if (!this._warnJog || this.t - this._warnJog > 2) {
        this._warnJog = this.t;
        this.msg(this.servo !== 'on' ? 'Chưa bật servo: SERVO ON READY rồi giữ ENABLE (Space).' : 'Giữ ENABLE (Space) mới chạy tay được.', 'warn');
      }
      return;
    }
    if (this.motion) return;
    const lvl = this.speedLevel;
    const boost = this.boost ? JOG.boostFactor : 1;
    if (this.coord === 'joint') {
      const q = this.q.slice();
      for (const k of this.keys) {
        const m = /^([SLURBT])([+-])$/.exec(k);
        if (!m) continue;
        const i = JOINT_NAMES.indexOf(m[1]);
        const d = (m[2] === '+' ? 1 : -1) * JOG.jointDegPerSec[lvl] * boost * DEG * dt;
        const nv = q[i] + d;
        if (nv < LIMITS[i][0] || nv > LIMITS[i][1]) {
          this._limitMsg(`ERROR: khớp ${m[1]} chạm giới hạn mềm (PULSE LIMIT, mã giả định). Chỉ chạy tay được theo chiều ngược lại.`, 'error'); this.flag('softlimit.robot');
          continue;
        }
        q[i] = nv;
      }
      this._applyJog(q);
    } else {
      // ĐẾ hoặc DỤNG CỤ: gom vận tốc tịnh tiến dv và quay dw
      const dv = [0, 0, 0], dw = [0, 0, 0];
      const lin = JOG.cartMmPerSec[lvl] * boost * dt;
      const rot = JOG.rotDegPerSec[lvl] * boost * DEG * dt;
      for (const k of this.keys) {
        const m = /^(X|Y|Z|Rx|Ry|Rz)([+-])$/.exec(k);
        if (!m) continue;
        const s = m[2] === '+' ? 1 : -1;
        const ax = 'XYZ'.indexOf(m[1][m[1].length - 1].toUpperCase());
        if (m[1].length === 1) dv[ax] += s * lin; else dw[ax] += s * rot;
      }
      if (!len(dv) && !len(dw)) return;
      const cur = this.pose();
      const target = movePose(cur, dv, dw, this.coord === 'tool' ? 'tool' : 'base', axisAngleToR);   // USER: song song hệ đế (giả định)
      const q = ikNearest(target, this.q);
      if (!q) { this._limitMsg('Ngoài tầm với hoặc vượt giới hạn khớp.'); return; }
      if (jointDist(q, this.q) > 12 * DEG) { this._limitMsg('Gần điểm kỳ dị: dừng chạy tay.'); return; }
      this._applyJog(q, { dv, dw });
    }
  }

  _limitMsg(text, level = 'warn') {
    if (!this._limT || this.t - this._limT > 1.5) { this._limT = this.t; this.msg(text, level); }
  }

  /** Áp cấu hình mới của chạy tay nếu an toàn (không chạm bàn). */
  _applyJog(q, cart) {
    const coll = tableCollision(q);
    if (coll && !tableCollision(this.q)) {
      this._limitMsg('Chặn: ' + ({ tcp: 'nam châm', wrist: 'cổ tay', elbow: 'khuỷu' }[coll]) + ' sắp chạm bàn.');
      this.flag('safety.table');
      return;
    }
    // cộng dồn quãng đường để đánh cờ thí nghiệm
    for (let i = 0; i < 6; i++) {
      const d = Math.abs(q[i] - this.q[i]) / DEG;
      if (d > 0 && this.coord === 'joint') {
        this.jogAcc['j' + i] = (this.jogAcc['j' + i] || 0) + d;
        if (this.jogAcc['j' + i] >= 8) this.flag('jog.' + JOINT_NAMES[i]);
        this.jogAcc['j' + i + this.speedName] = (this.jogAcc['j' + i + this.speedName] || 0) + d;
        if (this.jogAcc['j' + i + this.speedName] >= 8) this.flag('jog.' + JOINT_NAMES[i] + '.' + this.speedName);
      }
    }
    if (cart) {
      const pre = this.coord === 'tool' ? 'tool' : this.coord === 'user' ? 'user' : 'base';
      const fl = { tool: 'jogTool.', user: 'jogUser.', base: 'jogBase.' }[pre];
      ['X', 'Y', 'Z'].forEach((a, i) => {
        const d = Math.abs(cart.dv[i]);
        if (d > 0) {
          this.jogAcc[pre + a] = (this.jogAcc[pre + a] || 0) + d;
          if (this.jogAcc[pre + a] >= 25) this.flag(fl + a);
        }
      });
      ['X', 'Y', 'Z'].forEach((a, i) => {
        const d = Math.abs(cart.dw[i]) / DEG;
        if (d > 0) {
          this.jogAcc[pre + 'R' + a] = (this.jogAcc[pre + 'R' + a] || 0) + d;
          if (this.jogAcc[pre + 'R' + a] >= 8) this.flag(fl + 'R' + a);
        }
      });
    }
    this.q = q;
  }

  // ---- quỹ đạo (MOVJ, MOVL) -------------------------------------------------
  /**
   * Bắt đầu MOVJ tới cấu hình qT (rad). speedDegPerSec: tốc độ khớp lớn nhất.
   * Trả về { ok, error } - nếu lỗi thì không chạy.
   */
  startMoveJ(qT, speedDegPerSec) {
    const v = limitViolation(qT);
    if (v >= 0) return { ok: false, error: `Điểm đích vượt giới hạn khớp ${JOINT_NAMES[v]}.` };
    const c = tableCollision(qT);
    if (c) return { ok: false, error: 'Điểm đích chạm bàn.' };
    // kiểm tra dọc đường (nội suy khớp)
    for (let k = 1; k < 24; k++) {
      const s = k / 24;
      const qq = this.q.map((a, i) => a + (qT[i] - a) * s);
      if (tableCollision(qq)) return { ok: false, error: 'Đường đi MOVJ chạm bàn: thêm điểm trung gian phía trên.' };
    }
    const dmax = Math.max(...qT.map((a, i) => Math.abs(a - this.q[i]))) / DEG;
    const T = Math.max(0.05, dmax / Math.max(1, speedDegPerSec));
    this.motion = { kind: 'J', q0: this.q.slice(), q1: qT.slice(), T, t: 0 };
    return { ok: true, duration: T };
  }

  /** Bắt đầu MOVL tới tư thế pose, tốc độ vMm (mm/s). Kiểm tra trước toàn đường đi. */
  startMoveL(pose, vMm) {
    const cur = this.pose();
    const dist = len(sub(pose.p, cur.p));
    const w = rToAxisAngle(R3mul(R3T(cur.R), pose.R));
    const ang = len(w) / DEG;
    const T = Math.max(0.05, Math.max(dist / Math.max(1, vMm), ang / Math.max(1, vMm)));
    const check = this._checkLinear(cur, pose, w);
    if (check) return { ok: false, error: check };
    this.motion = { kind: 'L', cur, target: pose, w, T, t: 0 };
    return { ok: true, duration: T };
  }

  _poseAt(cur, target, w, s) {
    return {
      p: lerp(cur.p, target.p, s),
      R: R3mul(cur.R, axisAngleToR(mulS(w, s))),
    };
  }

  _checkLinear(cur, target, w) {
    let q = this.q.slice();
    const n = 80;
    for (let k = 1; k <= n; k++) {
      const pose = this._poseAt(cur, target, w, k / n);
      const nq = ikNearest(pose, q);
      if (!nq) return 'MOVL: ngoài tầm với hoặc vượt giới hạn khớp trên đường đi.';
      if (jointDist(nq, q) > 25 * DEG) return 'MOVL qua điểm kỳ dị (khớp nhảy đột ngột).';
      if (singularity(nq) === 'wrist' || singularity(nq) === 'shoulder') return 'MOVL qua điểm kỳ dị.';
      if (tableCollision(nq)) return 'MOVL chạm bàn.';
      q = nq;
    }
    return null;
  }

  stopMotion() { this.motion = null; }

  _motionStep(dt) {
    const m = this.motion;
    if (!m) return;
    if (this.servo !== 'on' || this.estop) { this.motion = null; return; }
    if (this.hold) return;
    m.t += dt;
    const tau = clamp(m.t / m.T, 0, 1);
    const s = tau * tau * tau * (10 - 15 * tau + 6 * tau * tau); // nội suy bậc 5
    if (m.kind === 'J') {
      this.q = m.q0.map((a, i) => a + (m.q1[i] - a) * s);
    } else {
      const pose = this._poseAt(m.cur, m.target, m.w, s);
      const q = ikNearest(pose, this.q);
      if (!q) { this.motion = null; this.alarm = 'IK'; this.msg('MOVL: mất nghiệm IK giữa đường.', 'error'); return; }
      this.q = q;
    }
    if (tau >= 1) {
      if (m.kind === 'J') this.q = m.q1.slice();
      this.motion = null;
    }
  }

  // ---- tay kẹp và vật ---------------------------------------------------------
  /** OUT#1 bật / tắt nam châm. Bật: hút vật có mặt trên chạm mặt nam châm. Tắt: thả vật rơi tự do. */
  onMagnet(on) {
    this.grip = on ? 1 : 0;
    if (on) this._magnetTry();
    else if (this.held) {
      const o = this.held;
      o.state = 'free'; o.vz = 0;
      this.held = null;
      this.flag('released');
      this.msg(`Nam châm tắt: thả vật ${o.color} ${o.shape}.`);
    }
  }
  /** Tìm vật cao nhất có mặt trên nằm sát mặt nam châm (dụng cụ chúc xuống). */
  _magnetTry() {
    if (this.held || !this.out[IO.OT.magnet]) return;
    const F = frames(this.q)[6], tcp = posOf(F);
    const z6 = [F[8], F[9], F[10]];
    if (z6[2] > -0.9) return;                       // mặt hút phải hướng xuống
    let best = null;
    for (const o of this.objects) {
      if (o.state === 'held' || o.state === 'mag' || o.state === 'free') continue;
      const dxy = Math.hypot(o.p[0] - tcp[0], o.p[1] - tcp[1]);
      const gap = tcp[2] - (o.p[2] + H);
      if (dxy <= MAGNET.reachXY && gap >= -1.5 && gap <= MAGNET.reachZ && (!best || o.p[2] > best.p[2])) best = o;
    }
    if (!best) return;
    this.held = best; best.state = 'held';
    this.flag('grabbed'); this.flag('mag.robot');
    this.msg(`Nam châm hút vật ${best.color} ${best.shape}.`);
  }
  _gripperStep() { this._magnetTry(); }

  /** Độ cao mặt đỡ tại (x,y) (bỏ qua vật ignore). Trả về { z, kind }. */
  surfaceAt(x, y, ignore) {
    const L = LAYOUT;
    let z = L.table.floorZ, kind = 'floor';
    if (x >= L.table.x0 && x <= L.table.x1 && y >= L.table.y0 && y <= L.table.y1) { z = 0; kind = 'table'; }
    const c = L.conveyor;
    if (x >= c.x0 && x <= c.x1 + 20 && Math.abs(y - c.cy) <= c.width / 2) { z = c.beltTop; kind = 'belt'; }
    const t = L.tray;
    if (Math.abs(x - t.cx) <= t.w / 2 && Math.abs(y - t.cy) <= t.d / 2) { z = t.h; kind = 'tray'; }
    const st = L.slideTray;
    if (Math.abs(x - st.cx) <= st.w / 2 && Math.abs(y - st.cy) <= st.d / 2) { z = st.h; kind = 'slidetray'; }
    const TTc = L.turntable;
    if (Math.hypot(x - TTc.cx, y - TTc.cy) <= TTc.r) { z = TTc.h; kind = 'turntable'; }
    const pl = L.palette;
    if (Math.abs(x - pl.cx) <= pl.w / 2 && Math.abs(y - pl.cy) <= pl.d / 2) { z = pl.h; kind = 'palette'; }
    for (const b of L.bins) {
      const inner = L.binSize / 2 - L.binWall;
      const dx = Math.abs(x - b.cx), dy = Math.abs(y - b.cy);
      if (dx <= inner + 6 && dy <= inner + 6) { z = 2; kind = 'bin:' + b.id; }
      else if (dx <= L.binSize / 2 && dy <= L.binSize / 2) { z = L.binHeight; kind = 'rim'; }
    }
    // xếp chồng lên vật khác
    for (const o of this.objects) {
      if (o === ignore || o.state === 'held' || o.state === 'mag') continue;
      if (Math.abs(o.p[0] - x) < OBJ_SIZE * 0.8 && Math.abs(o.p[1] - y) < OBJ_SIZE * 0.8) {
        const top = o.p[2] + H;
        if (top > z && o.p[2] < (ignore ? ignore.p[2] : 1e9) + 1) { z = top; kind = o.state === 'belt' ? 'belt' : kind; }
      }
    }
    return { z, kind };
  }

  _objectsStep(dt) {
    const tcpPose = frames(this.q)[6];
    const tcp = posOf(tcpPose);
    for (const o of this.objects) {
      if (o.state === 'mag') continue;
      if (o.state === 'held') {
        // vật dính dưới mặt nam châm: tâm vật cách mặt hút nửa chiều cao theo trục z6
        o.p = [tcp[0] + tcpPose[8] * H, tcp[1] + tcpPose[9] * H, tcp[2] + tcpPose[10] * H];
        // xoay vật theo dụng cụ quanh trục đứng
        o.yaw = Math.atan2(tcpPose[1], tcpPose[0]);
        continue;
      }
      if (o.state === 'free') {
        o.vz = (o.vz || 0) - 9810 * dt;
        let nz = o.p[2] + o.vz * dt;
        const s = this.surfaceAt(o.p[0], o.p[1], o);
        if (nz - H <= s.z) {
          nz = s.z + H; o.vz = 0;
          o.state = s.kind === 'belt' ? 'belt' : (s.kind === 'tray' ? 'tray' : 'rest');
          o.where = s.kind;
          this.flag('landed.' + s.kind);
        }
        o.p[2] = nz;
      } else if (o.state === 'rest' || o.state === 'tray') {
        // nếu bị lấy mất vật bên dưới thì rơi tiếp
        const s = this.surfaceAt(o.p[0], o.p[1], o);
        if (o.p[2] - H > s.z + 0.5) { o.state = 'free'; o.vz = 0; }
      }
    }
  }

  // ---- băng tải ---------------------------------------------------------------
  _conveyorStep(dt) {
    const c = LAYOUT.conveyor;
    const on = this.conveyorOn || this.mcConveyor;
    if (on) {
      this.spawnTimer += dt;
      const beltObjs = this.objects.filter((o) => o.state === 'belt');
      const nearSpawn = beltObjs.some((o) => o.p[0] < c.spawnX + 60);
      if (this.spawnTimer > (beltObjs.length ? 3.5 : 0.4) && !nearSpawn && beltObjs.length < 6) {
        this.spawnTimer = 0;
        this.spawnOnBelt();
      }
    }
    if (!on) return;
    // sắp theo x giảm dần để xử lý vật phía trước trước
    const belt = this.objects.filter((o) => o.state === 'belt').sort((a, b) => b.p[0] - a.p[0]);
    let limit = c.endX;
    for (const o of belt) {
      const maxX = limit;
      o.p[0] = Math.min(maxX, o.p[0] + c.speed * dt);
      limit = o.p[0] - (OBJ_SIZE + 8);
    }
  }

  spawnOnBelt() {
    const c = LAYOUT.conveyor;
    const [color, shape] = OBJECT_SEQUENCE[(4 + this.spawnCount) % OBJECT_SEQUENCE.length];
    this.spawnCount++;
    const o = this._newObject(color, shape, [c.spawnX, c.cy, c.beltTop + H], 'belt');
    return o;
  }

  _newObject(color, shape, p, state) {
    const o = { id: this.nextId++, color, shape, p, yaw: 0, state, vz: 0 };
    if (this.ctl && this.ctl.faults) this.ctl.faults.adjustNew(o);
    this.objects.push(o);
    return o;
  }

  /** Đặt thêm một vật lên khay (ô trống kế tiếp). Trả về vật hoặc null nếu khay đầy. */
  addTrayObject() {
    for (let k = 0; k < TRAY_SLOTS.length; k++) {
      const [x, y] = TRAY_SLOTS[k];
      const taken = this.objects.some((o) => o.state !== 'held' && Math.hypot(o.p[0] - x, o.p[1] - y) < OBJ_SIZE && o.p[2] < 40);
      if (!taken) {
        const [color, shape] = OBJECT_SEQUENCE[this.trayCount % OBJECT_SEQUENCE.length];
        this.trayCount++;
        const o = this._newObject(color, shape, [x, y, LAYOUT.tray.h + H], 'tray');
        this.flag('tray.added');
        return o;
      }
    }
    this.msg('Khay đã đầy (4 ô).', 'warn');
    return null;
  }

  /** Đặt một vật vào ô palette (A1, A2, A3, B, C). Trả về vật hoặc null nếu ô đã có vật. */
  addPaletteObject(cell) {
    const xy = LAYOUT.palette.cells[cell];
    if (!xy) return null;
    if (this.cellStack(cell) > 0) { this.msg('Ô ' + cell + ' đã có vật.', 'warn'); return null; }
    const [color, shape] = OBJECT_SEQUENCE[this.trayCount % OBJECT_SEQUENCE.length];
    this.trayCount++;
    const o = this._newObject(color, shape, [xy[0], xy[1], LAYOUT.palette.h + H], 'rest');
    o.where = 'palette';
    this.flag('palette.added');
    return o;
  }
  /** Đặt vật vào ô A kế tiếp còn trống (A1 -> A2 -> A3). */
  addNextPaletteObject() {
    for (const c of ['A1', 'A2', 'A3']) if (this.cellStack(c) === 0) return this.addPaletteObject(c);
    this.msg('Cả A1, A2, A3 đã có vật.', 'warn');
    return null;
  }
  /** Ô palette chứa điểm (x,y) hoặc null. */
  cellAt(x, y) {
    const P = LAYOUT.palette;
    for (const [k, [cx, cy]] of Object.entries(P.cells)) if (Math.abs(x - cx) <= P.cellHalf && Math.abs(y - cy) <= P.cellHalf) return k;
    return null;
  }
  /** Số vật xếp chồng trong một ô (0 nếu trống). */
  cellStack(cell) {
    return this.objects.filter((o) => o.state !== 'held' && o.state !== 'mag' && o.state !== 'free' && this.cellAt(o.p[0], o.p[1]) === cell).length;
  }
  cellCounts() {
    const r = {};
    for (const k of Object.keys(LAYOUT.palette.cells)) r[k] = this.cellStack(k);
    return r;
  }

  /** Lấy mọi vật ra khỏi mâm xoay (người dùng lấy vật). Trả số vật đã lấy. */
  removeFromTurntable() {
    const T = LAYOUT.turntable;
    const keep = this.objects.filter((o) => !(o.state !== 'held' && o.state !== 'mag' && Math.hypot(o.p[0] - T.cx, o.p[1] - T.cy) <= T.r));
    const n = this.objects.length - keep.length;
    this.objects = keep;
    if (n) this.flag('turntable.emptied');
    return n;
  }
  /** Số vật đang nằm trên mâm xoay. */
  turntableCount() {
    const T = LAYOUT.turntable;
    return this.objects.filter((o) => o.state !== 'held' && o.state !== 'mag' && Math.hypot(o.p[0] - T.cx, o.p[1] - T.cy) <= T.r).length;
  }

  /** Xóa mọi vật và đặt lại bộ đếm (nút "Làm mới"). */
  clearObjects() {
    this.objects = [];
    this.held = null;
    this.trayCount = 0;
    this.spawnCount = 0;
    this.spawnTimer = 0;
    this.msg('Đã xóa mọi vật.');
  }

  // ---- camera 3D -----------------------------------------------------------
  /**
   * Chụp ảnh: trả về danh sách vật nhìn thấy, toạ độ TRONG HỆ CAMERA (mm).
   * Hệ camera: z hướng xuống (độ sâu), x, y theo ma trận R trong config (đối tượng cần đổi sang hệ đế
   * bằng p_đế = R * p_cam + t).
   */
  cameraSnap(silent = false) {
    const cam = LAYOUT.camera;
    const f = (cam.imgH / 2) / Math.tan((cam.fovDeg * DEG) / 2);
    const R = cam.R, t = cam.pos;
    const out = [];
    for (const o of this.objects) {
      if (o.state === 'held') continue;
      const top = [o.p[0], o.p[1], o.p[2] + H];
      const d = sub(top, t);
      // p_cam = R^T * d  (R đối xứng và trực giao)
      const pc = R3vec(R3T(R), d);
      if (pc[2] <= 0) continue;
      const u = cam.imgW / 2 + (f * pc[0]) / pc[2];
      const v = cam.imgH / 2 + (f * pc[1]) / pc[2];
      if (u < 0 || u > cam.imgW || v < 0 || v > cam.imgH) continue;
      out.push({
        id: o.id, color: o.color, shape: o.shape,
        x: round1(pc[0]), y: round1(pc[1]), z: round1(pc[2]),
        u: Math.round(u), v: Math.round(v),
        size: Math.round((f * OBJ_SIZE) / pc[2]),
      });
    }
    out.sort((a, b) => a.id - b.id);
    if (!silent) this.flag('camera.snap');
    return out;
  }

  // ---- chấm điểm ----------------------------------------------------------------
  /** Thống kê vật trong thùng: { inCommon, correct, wrong, onTray, other, byBin }. */
  score() {
    const res = { cells: this.cellCounts(), inCommon: 0, correct: 0, wrong: 0, onTray: 0, onBelt: 0, other: 0, total: this.objects.length, byBin: {} };
    for (const o of this.objects) {
      const s = o.state === 'held' || o.state === 'mag' ? { kind: 'held' } : this.surfaceAt(o.p[0], o.p[1], o);
      const kind = s.kind;
      if (kind.startsWith('bin:')) {
        const b = kind.slice(4);
        res.byBin[b] = (res.byBin[b] || 0) + 1;
        if (b === 'common') res.inCommon++;
        else if (b === o.color) res.correct++;
        else res.wrong++;
      } else if (o.state === 'tray') res.onTray++;
      else if (o.state === 'belt') res.onBelt++;
      else res.other++;
    }
    return res;
  }

  // ---- vòng lặp chính -------------------------------------------------------------
  step(dt) {
    this.t += dt;
    this._dt = dt;
    const qPrev = this.q.slice(), physPrev = { ...this.axes.phys };
    this._jogStep(dt);
    this._motionStep(dt);
    this.axes.step(dt);
    this._gripperStep(dt);
    this._collisionStep(qPrev, physPrev);
    this._cableWarn();
    this._conveyorStep(dt);
    this._objectsStep(dt);
    // cờ theo trạng thái
    const sc = this.sensorActive();
    if (sc) this.flag('in1.seen');
    if (this.estop) this.flag('estop');
    if (limitViolation(this.q, 1e-3) >= 0) this.flag('limit.hit');
    // về HOME: chỉ tính khi robot đã rời HOME (lệch quá 2 độ) rồi quay lại (sai số dưới 0.5 độ)
    const dev = Math.max(...this.q.map((v, i) => Math.abs(v - HOME[i]))) / DEG;
    if (dev > 2) this.awayFromHome = true;
    if (dev < 0.5 && this.awayFromHome) { this.awayFromHome = false; this.tHome = this.t; this.flag('home.reached'); }
  }

  /** Lưu ý Bài 1: xoay B hoặc T quá nhiều có thể đứt dây nối tới dụng cụ. */
  _cableWarn() {
    const b = this.q[4] / DEG, t = this.q[5] / DEG;
    const bad = b > 190 || b < -20 || Math.abs(t) > 270;
    if (bad && !this._cableBad) { this.flag('cable.warn'); this.msg('CẢNH BÁO: khớp B / T xoay quá nhiều, nguy cơ đứt dây nối tới dụng cụ.', 'warn'); }
    this._cableBad = bad;
  }

  /** Chạy mô phỏng tiến lên 'sec' giây với bước cố định. */
  advance(sec, dt = 1 / 120) {
    let t = 0;
    while (t < sec - 1e-9) { const d = Math.min(dt, sec - t); this.step(d); t += d; }
  }
}

function round1(v) { return Math.round(v * 10) / 10; }
