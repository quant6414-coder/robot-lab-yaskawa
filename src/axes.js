// ============================================================================
// axes.js - Ba trục servo của Bài 3 (mô phỏng): A mâm xoay (độ), B thanh trượt
// ngang (mm, B<0 đi về phía -x), C thanh trượt đứng (mm, C<0 đi xuống).
// Encoder tương đối: khi mới bật nguồn controller coi vị trí hiện tại là 0, nên
// "vị trí vật lý" (phys) khác "vị trí báo về" (pos = phys - off) tới khi dò zero.
// Tốc độ không đổi (không mô phỏng tăng/giảm tốc). Không dùng DOM.
// ============================================================================
import { LAYOUT, OBJ_SIZE } from './config.js';

const TT = LAYOUT.turntable, SL = LAYOUT.slide;
const H = OBJ_SIZE / 2;
export const AXIS_NAMES = ['A1', 'B1', 'C1'];
const RAPID = { A1: 90, B1: 60, C1: 40 };       // tốc độ MOV mặc định (độ/s, mm/s)

export class Axes {
  constructor(world) { this.w = world; this.reset(); }

  reset() {
    // vị trí vật lý ban đầu là ngẫu nhiên-ổn định (controller không biết)
    this.phys = { A1: 137, B1: -12, C1: -4 };   // vị trí lúc bật nguồn (encoder incremental: chưa biết, phải về zero)
    this.off = { A1: this.phys.A1, B1: this.phys.B1, C1: this.phys.C1 };   // pos = phys - off = 0 lúc bật nguồn
    this.servo = { A1: false, B1: false, C1: false };
    this.alarm = { A1: 0, B1: 0, C1: 0 };
    this.zeroDone = { A1: false, B1: false, C1: false };
    this.move = { A1: null, B1: null, C1: null };   // { target (pos), speed }
    this.zrn = { A1: null, B1: null, C1: null };
    this.cfg = {
      A1: { creep: 0, ref: 0, dist: null, input: '' },   // Axis Variable: người học phải cài
      B1: { creep: 0, ref: 0, dist: null, input: '' },
      C1: { creep: 0, ref: 0, dist: null, input: '' },
      soft: { A1: null, B1: null, C1: null },   // giới hạn mềm [âm, dương]; null = chưa cài
    };
    this.magnet = false; this.magObj = null; this.hold = false;
    this.jogDir = { B1: 0, C1: 0 };
    this.jogSpeed = 5;
  }

  pos(a) { return this.phys[a] - this.off[a]; }
  /** Góc A hiện tại chuẩn hóa (độ, 0..360) theo vật lý, dùng cho hình vẽ. */
  angleA() { return ((this.phys.A1 % 360) + 360) % 360; }
  tip() {
    return [SL.x0 + this.phys.B1, SL.y, SL.tipZ0 + this.phys.C1];
  }

  // ---- cảm biến (bit DI) ----------------------------------------------------
  sensors() {
    const s = {};
    const a = ((this.phys.A1 % 360) + 540) % 360 - 180;     // -180..180, 0 tại cảm biến
    s.DI_10 = Math.abs(a) <= TT.sensorHalfDeg;
    const C = this.phys.C1, B = this.phys.B1;
    s.DI_04 = C >= -SL.C.zeroBand;                           // C: phía dương (đầu zero)
    s.DI_05 = C <= SL.C.min + 4;                             // C: phía âm
    s.DI_06 = Math.abs(C + SL.C.zeroBand) <= 1.5;            // C: gần home
    s.DI_08 = B >= -SL.B.zeroBand;                           // B: phía dương (đầu zero)
    s.DI_07 = B <= SL.B.min + 5;                             // B: phía âm
    s.DI_09 = Math.abs(B + SL.B.zeroBand) <= 1.5;            // B: gần home
    return s;
  }
  sensorOn(di) { return !!this.sensors()[di]; }
  /** Tín hiệu zero input của trục: phải được khai báo trong Ladder (A1.ZeroPointReturn.InputSignal = DI_10, Bài 3 mục 4.1.1). */
  zeroInput(a) { return !!(this.zprIn && this.zprIn[a]); }

  // ---- lệnh -----------------------------------------------------------------
  setServo(a, on) {
    this.servo[a] = !!on;
    if (!on) { this.move[a] = null; this.zrn[a] = null; }
  }
  anyServo() { return this.servo.A1 || this.servo.B1 || this.servo.C1; }
  softLimits(a) {
    return this.cfg.soft[a] || null;
  }
  /** Chạy tới vị trí tuyệt đối (theo pos). Trả { ok, error }. */
  moveTo(a, target, speed) {
    if (!this.servo[a]) return { ok: false, error: `Servo ${a} chưa bật (Servo OFF).` };
    if (this.alarm[a]) return { ok: false, error: `Servo ${a} đang Alarm.` };
    if (a === 'B1' && this.phys.C1 < -6) {
      this.alarm.B1 = 0xC0; return { ok: false, error: 'Va chạm: trục đứng C1 đang ở dưới, không được chạy trục ngang B1.' };
    }
    let t = target;
    const sl = this.softLimits(a);
    if (sl) {
      if (t > sl[1]) { t = sl[1]; this.w.flag('softlimit.hit'); }
      if (t < sl[0]) { t = sl[0]; this.w.flag('softlimit.hit'); }
    }
    this.move[a] = { target: t, speed: Math.max(0.5, speed || RAPID[a]) };
    this.zrn[a] = null;
    return { ok: true };
  }
  isMoving(a) { return !!this.move[a] || !!this.zrn[a]; }
  /** Dò zero kiểu 19 (chỉ dùng tín hiệu zero input). */
  startZrn(a) {
    if (!this.servo[a]) return { ok: false, error: `Servo ${a} chưa bật (Servo OFF).` };
    const cfg = this.cfg[a];
    const sensor = a === 'A1' ? 'DI_10' : a === 'B1' ? 'DI_08' : 'DI_04';
    if (!(cfg.creep > 0) || !(cfg.ref > 0) || cfg.dist == null || !cfg.input) return { ok: false, error: `Axis Variable của ${a} chưa cài đủ (Creep Speed, Speed Reference, Travel Distance, Input Signal).` };
    if (String(cfg.input).toUpperCase().replace('-', '_') !== sensor) return { ok: false, error: `Input Signal của ${a} = ${cfg.input} nhưng cảm biến zero của ${a} là ${sensor}.` };
    if (a === 'B1' && this.phys.C1 < -6) return { ok: false, error: 'Dò zero C1 (trục đứng) trước, rồi mới dò zero B1.' };
    this.move[a] = null;
    this.zeroDone[a] = false;
    this.zrn[a] = { stage: this.zeroInput(a) ? 'back' : 'seek', sensor, travelled: 0, prev: this.zeroInput(a), seekDist: 0 };
    return { ok: true };
  }
  clearAlarm(a) { this.alarm[a] = 0; }
  /** Cài biến trục (Axis Variable) cho dò zero kiểu 19. */
  setCfg(a, c) { Object.assign(this.cfg[a], c); this.w.flag('axiscfg.' + a); }
  /** Cài giới hạn mềm (Fixed Parameter). */
  /** Fixed Parameter: ghi giới hạn mềm; chỉ có hiệu lực sau Save to Flash và tắt / bật nguồn MC (Yêu cầu 2.1). */
  setSoft(a, neg, pos) { this.softPending = this.softPending || {}; this.softPending[a] = [Math.min(neg, pos), Math.max(neg, pos)]; this.w.flag('soft.set.' + a); }
  applyPendingSoft() { for (const [a, v] of Object.entries(this.softPending || {})) { this.cfg.soft[a] = v; this.w.flag('soft.active.' + a); } this.softPending = {}; }

  // ---- bước mô phỏng ----------------------------------------------------------
  step(dt) {
    if (!this.hold) { for (const a of AXIS_NAMES) this._axisStep(a, dt); this._jogStep(dt); }
    this._magnetStep();
  }

  _advance(a, d) {
    const lim = a === 'A1' ? null : (a === 'B1' ? SL.B : SL.C);
    let np = this.phys[a] + d;
    if (lim) {
      if (np > lim.max) { np = lim.max; this.alarm[a] = 0xE0; this.move[a] = null; this.zrn[a] = null; this.w.flag('hardlimit.hit'); this.w.msg(`Chạm hành trình cứng của ${a} (chưa dò zero hoặc giới hạn mềm sai).`, 'error'); }
      if (np < lim.min) { np = lim.min; this.alarm[a] = 0xE0; this.move[a] = null; this.zrn[a] = null; this.w.flag('hardlimit.hit'); this.w.msg(`Chạm hành trình cứng của ${a} (chưa dò zero hoặc giới hạn mềm sai).`, 'error'); }
    }
    const dd = np - this.phys[a];
    this.phys[a] = np;
    if (a === 'A1' && dd) this._rotateObjects(dd);
  }

  _axisStep(a, dt) {
    if (!this.servo[a]) return;
    const z = this.zrn[a];
    if (z) {
      const cfg = this.cfg[a];
      const sign = a === 'A1' ? 1 : 1;                       // tìm về phía dương
      if (z.stage === 'back') {                              // đang ở trên cảm biến: lùi ra khỏi cảm biến
        this._advance(a, -sign * cfg.creep * dt);
        if (!this.zeroInput(a)) { z.stage = 'seek'; z.prev = false; }
      } else if (z.stage === 'seek') {
        this._advance(a, sign * cfg.creep * dt);
        z.seekDist += cfg.creep * dt;
        if (a === 'A1' && z.seekDist > 400) { this.zrn[a] = null; this.alarm[a] = 0xA9; this.w.flag('zrn.fail.' + a); this.w.msg('A1 quay quá 1 vòng mà không thấy tín hiệu zero input: kiểm tra khai báo A1.ZeroPointReturn.InputSignal = DI_10 trong Ladder.', 'error'); return; }
        const on = this.zeroInput(a);
        if (on && !z.prev) { z.stage = 'travel'; z.travelled = 0; if (cfg.dist <= 0) this._finishZrn(a); }
        z.prev = on;
      } else if (z.stage === 'travel') {
        const d = Math.min(cfg.ref * dt, cfg.dist - z.travelled);
        this._advance(a, sign * d); z.travelled += d;
        if (z.travelled >= cfg.dist - 1e-9) this._finishZrn(a);
      }
      return;
    }
    const m = this.move[a];
    if (!m) return;
    const err = m.target - this.pos(a);
    const d = Math.sign(err) * Math.min(Math.abs(err), m.speed * dt);
    this._advance(a, d);
    if (Math.abs(m.target - this.pos(a)) < 1e-6) { this.move[a] = null; }
  }

  _finishZrn(a) {
    this.zrn[a] = null;
    this.off[a] = this.phys[a];                              // vị trí này là zero
    this.zeroDone[a] = true;
    this.w.flag('zrn.' + a);
  }

  /** Jog thử (MPE720 Test Run): B1/C1, tốc độ ≤ 10 mm/s. dir = +1 | -1 | 0. */
  setJog(a, dir) { this.jogDir[a] = dir; if (dir) this.w.flag('jog.' + a); }
  _jogStep(dt) {
    for (const a of ['B1', 'C1']) {
      const dir = this.jogDir[a];
      if (!dir || !this.servo[a] || this.zrn[a] || this.move[a]) continue;
      if (a === 'B1' && this.phys.C1 < -6 && dir !== 0) { this.alarm.B1 = 0xC0; this.w.msg('Va chạm: nâng C1 lên trước khi jog B1.', 'error'); this.jogDir[a] = 0; continue; }
      this._advance(a, dir * Math.min(10, this.jogSpeed) * dt);
    }
  }

  // ---- vật trên mâm xoay và nam châm ----------------------------------------------
  /** Xoay các vật đang nằm trên mâm xoay (và vật chồng lên) quanh tâm. */
  _rotateObjects(ddeg) {
    const r = ddeg * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
    for (const o of this.w.objects) {
      if (o.state !== 'rest' && o.state !== 'tray') continue;
      const dx = o.p[0] - TT.cx, dy = o.p[1] - TT.cy;
      if (Math.hypot(dx, dy) > TT.r - 6 || o.p[2] - H < TT.h - 1) continue;
      o.p[0] = TT.cx + dx * c - dy * s;
      o.p[1] = TT.cy + dx * s + dy * c;
      o.yaw = (o.yaw || 0) + r;
    }
  }
  setMagnet(on) {
    this.magnet = !!on;
    if (!on && this.magObj) {
      this.magObj.state = 'free'; this.magObj.vz = 0; this.magObj = null;
      this.w.flag('mag.release');
    }
  }
  _magnetStep() {
    const t = this.tip();
    if (this.magnet && !this.magObj) {
      for (const o of this.w.objects) {
        if (o.state === 'held' || o.state === 'mag') continue;
        const top = o.p[2] + H;
        if (Math.hypot(o.p[0] - t[0], o.p[1] - t[1]) <= 16 && top <= t[2] + 2 && t[2] - top <= SL.magnetReach) {
          o.state = 'mag'; this.magObj = o; this.w.flag('mag.grab'); break;
        }
      }
    }
    if (this.magObj) { this.magObj.p = [t[0], t[1], t[2] - H]; }
  }
}
