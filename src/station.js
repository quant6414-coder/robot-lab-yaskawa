// ============================================================================
// station.js - Dựng và vẽ cảnh 3D của trạm: robot, băng tải, cảm biến, khay,
// 4 thùng, camera treo, tủ điều khiển, đèn tháp, màn HMI, biển tên, áp phích.
//
// QUAN TRỌNG: từng khâu robot được gắn vào đúng hệ tọa độ DH do robot.js tính
// (frames(q)), nên hình robot chính là kiểm chứng trực quan của động học thuận.
// Mũi tên chiều quay +/- của mỗi khớp cũng được tính từ các hệ DH đó
// (trục quay dương = ±z của hệ trước khớp, dấu theo thetaOf), không vẽ tay.
// ============================================================================

import {
  mul, translate, scale, rotX, rotY, rotZ, posOf, axisX, axisY, axisZ, add, sub, mulS, norm, cross, dot, len, DEG, transformPoint,
} from './math.js';
import { frames, B_SIGN } from './robot.js';
import { DHP, LAYOUT, OBJ_SIZE, COLORS, JOINT_NAMES } from './config.js';

const BLUE = [0.09, 0.29, 0.6];
const BLUE_D = [0.07, 0.22, 0.46];
const GRAY = [0.56, 0.58, 0.6];
const DARK = [0.16, 0.17, 0.19];
const ALU = [0.72, 0.74, 0.76];
const ORANGE = [0.98, 0.52, 0.08];

// ---- helpers tạo ma trận cục bộ -------------------------------------------------
const box = (cx, cy, cz, sx, sy, sz) => mul(translate(cx, cy, cz), scale(sx, sy, sz));
const cylZ = (cx, cy, cz, r, h) => mul(translate(cx, cy, cz), scale(r, r, h));
const cylX = (cx, cy, cz, r, h) => mul(translate(cx, cy, cz), mul(rotY(90 * DEG), scale(r, r, h)));
const cylY = (cx, cy, cz, r, h) => mul(translate(cx, cy, cz), mul(rotX(-90 * DEG), scale(r, r, h)));

export class Station {
  /** tr: hàm dịch chuỗi (khóa) -> chữ theo ngôn ngữ hiện tại. */
  constructor(engine, ctl, tr) {
    this.e = engine;
    this.ctl = ctl;
    this.tr = tr;
    this.showLabels = true;
    this.beltPhase = 0;
    this.blink = 0;
  }

  /** Đổi ngôn ngữ/giao diện: xóa texture để vẽ lại chữ. */
  refreshTextures() { this.e.clearTextures(); }

  update(dt) {
    const w = this.ctl.world;
    if (w.conveyorOn) this.beltPhase = (this.beltPhase + LAYOUT.conveyor.speed * dt) % 40;
    this.blink += dt;
  }

  // ---- texture chữ -------------------------------------------------------------------
  _text(key, w, h, text, o = {}) {
    return this.e.texture(key + ':' + text, w, h, (c, W, H) => {
      c.clearRect(0, 0, W, H);
      if (o.bg) { c.fillStyle = o.bg; c.fillRect(0, 0, W, H); }
      if (o.border) { c.strokeStyle = o.border; c.lineWidth = o.bw || 4; c.strokeRect(o.bw / 2 || 2, o.bw / 2 || 2, W - (o.bw || 4), H - (o.bw || 4)); }
      c.fillStyle = o.fg || '#111';
      c.font = (o.font || 'bold 64px') + ' system-ui, Segoe UI, Arial, sans-serif';
      c.textAlign = 'center'; c.textBaseline = 'middle';
      const lines = String(text).split('\n');
      const lh = o.lh || (H / (lines.length + 0.5));
      lines.forEach((ln, i) => c.fillText(ln, W / 2, H / 2 + (i - (lines.length - 1) / 2) * lh));
    });
  }

  _poster(kind) {
    const tr = this.tr;
    return this.e.texture('poster:' + kind + ':' + tr('lang'), 512, 720, (c, W, H) => {
      c.fillStyle = kind === 'safety' ? '#f2c230' : '#f4f6f8';
      c.fillRect(0, 0, W, H);
      c.fillStyle = '#16191d';
      c.fillRect(0, 0, W, 90);
      c.fillStyle = '#fff';
      c.font = 'bold 40px system-ui, Arial, sans-serif';
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(kind === 'safety' ? tr('poster.safety.title') : tr('poster.dh.title'), W / 2, 46);
      c.fillStyle = '#16191d';
      c.textAlign = 'left';
      if (kind === 'safety') {
        // tam giác cảnh báo
        c.beginPath(); c.moveTo(W / 2, 120); c.lineTo(W / 2 + 90, 270); c.lineTo(W / 2 - 90, 270); c.closePath(); c.fill();
        c.fillStyle = '#f2c230'; c.font = 'bold 80px Arial'; c.textAlign = 'center'; c.fillText('!', W / 2, 225);
        c.fillStyle = '#16191d'; c.textAlign = 'left'; c.font = '27px system-ui, Arial, sans-serif';
        for (let i = 1; i <= 4; i++) wrapText(c, i + '. ' + tr('poster.safety.' + i), 36, 320 + (i - 1) * 90, W - 72, 32);
      } else {
        c.font = 'bold 26px monospace';
        const rows = [['i', 'a', 'alpha', 'd', 'theta'], ['1', '0', '90', DHP.d1, 'q1'], ['2', DHP.a2, '0', '0', '90-q2'], ['3', DHP.a3, '90', '0', 'q3'], ['4', '0', '-90', DHP.d4, 'q4'], ['5', '0', '90', '0', 'q5'], ['6', '0', '0', DHP.d6, 'q6']];
        rows.forEach((r, i) => {
          r.forEach((v, j) => { c.textAlign = 'center'; c.fillText(String(v), 52 + j * 100, 150 + i * 56); });
          c.fillStyle = '#9aa3ac'; c.fillRect(24, 172 + i * 56, W - 48, 2); c.fillStyle = '#16191d';
        });
        c.font = '23px system-ui, Arial, sans-serif'; c.textAlign = 'left';
        wrapText(c, tr('poster.dh.note'), 30, 580, W - 60, 30);
      }
    });
  }

  // ---- vẽ cảnh ----------------------------------------------------------------------------
  render() {
    const e = this.e, w = this.ctl.world;
    this._room();
    this._table();
    this._palette();
    this._bins();
    this._conveyor();
    this._cabinetAndTower();
    this._mcCabinet();
    this._turntableAndSlide();
    this._cameraRig();
    this._objects();
    this._robot(w);
  }

  _room() {
    const e = this.e, L = LAYOUT;
    const dark = e.theme === 'dark';
    // sàn
    e.draw('box', box(0, 0, L.table.floorZ - 5, 3400, 3000, 10), dark ? [0.13, 0.14, 0.16] : [0.55, 0.57, 0.6], { spec: 0.05 });
    // tường sau
    e.draw('box', box(0, L.wallY + 15, L.table.floorZ + 800, 3000, 30, 1600), dark ? [0.2, 0.22, 0.25] : [0.86, 0.87, 0.88], { spec: 0.02 });
    // biển tên
    e.drawTex(this._text('sign', 1400, 220, this.tr('sign.title'), { bg: '#16191d', fg: '#ffffff', font: 'bold 92px', border: '#f2c230', bw: 10 }),
      mul(translate(0, L.wallY - 1, 780), mul(rotX(90 * DEG), scale(900, 140, 1))), {});
    // áp phích
    e.drawTex(this._poster('safety'), mul(translate(-520, L.wallY - 1, 300), mul(rotX(90 * DEG), scale(220, 310, 1))), {});
    e.drawTex(this._poster('dh'), mul(translate(520, L.wallY - 1, 300), mul(rotX(90 * DEG), scale(220, 310, 1))), {});
    // màn HMI trên tường
    e.draw('box', box(250, L.wallY - 8, 360, 300, 16, 190), DARK);
    e.drawTex(this._text('hmi', 560, 340, this.tr('hmi.title') + '\n' + this.tr('hmi.sub'), { bg: '#0f2a45', fg: '#d6e8ff', font: 'bold 44px', lh: 70 }),
      mul(translate(250, L.wallY - 17, 360), mul(rotX(90 * DEG), scale(270, 164, 1))), { emis: 0.25 });
  }

  _table() {
    const e = this.e, T = LAYOUT.table;
    const dark = e.theme === 'dark';
    const topC = dark ? [0.32, 0.34, 0.37] : [0.78, 0.8, 0.82];
    e.draw('box', box((T.x0 + T.x1) / 2, (T.y0 + T.y1) / 2, -T.thick / 2, T.x1 - T.x0, T.y1 - T.y0, T.thick), topC, { spec: 0.08 });
    // chân bàn
    for (const [x, y] of [[T.x0 + 20, T.y0 + 20], [T.x1 - 20, T.y0 + 20], [T.x0 + 20, T.y1 - 20], [T.x1 - 20, T.y1 - 20]]) {
      e.draw('box', box(x, y, (T.floorZ - T.thick) / 2, 30, 30, -T.floorZ - T.thick), DARK);
    }
    // tray (khay)
    const t = LAYOUT.tray;
    e.draw('box', box(t.cx, t.cy, t.h / 2, t.w, t.d, t.h), dark ? [0.45, 0.47, 0.5] : [0.34, 0.36, 0.4]);
    e.draw('box', box(t.cx, t.cy, t.h + 0.3, t.w - 10, t.d - 10, 0.6), dark ? [0.62, 0.64, 0.66] : [0.52, 0.55, 0.58]);
  }

  /** Palette Bài 1: tấm phẳng có 5 ô A1 A2 A3 B C. */
  _palette() {
    const e = this.e, P = LAYOUT.palette, dark = e.theme === 'dark';
    e.draw('box', box(P.cx, P.cy, P.h / 2, P.w, P.d, P.h), dark ? [0.4, 0.42, 0.46] : [0.3, 0.33, 0.38]);
    const hs = P.cellHalf * 2;
    for (const [k, [x, y]] of Object.entries(P.cells)) {
      const col = k[0] === 'A' ? [0.95, 0.78, 0.2] : [0.3, 0.7, 0.85];
      e.draw('box', box(x, y, P.h + 0.3, hs, hs, 0.6), dark ? col.map((v) => v * 0.8) : col);
      e.draw('box', box(x, y, P.h + 0.6, hs - 5, hs - 5, 0.6), dark ? [0.34, 0.36, 0.4] : [0.86, 0.87, 0.88]);
      e.drawTex(this._text('cell', 128, 64, k, { fg: '#16191d', font: 'bold 48px' }),
        mul(translate(x, y - P.cellHalf - 7, P.h + 1), scale(20, 10, 1)), { lit: true });
    }
  }

  _bins() {
    const e = this.e, L = LAYOUT, s = L.binSize, h = L.binHeight, wl = L.binWall;
    for (const b of L.bins) {
      const c = b.color;
      const dim = [c[0] * 0.8, c[1] * 0.8, c[2] * 0.8];
      e.draw('box', box(b.cx, b.cy, 1, s, s, 2), dim);
      e.draw('box', box(b.cx - s / 2 + wl / 2, b.cy, h / 2, wl, s, h), c);
      e.draw('box', box(b.cx + s / 2 - wl / 2, b.cy, h / 2, wl, s, h), c);
      e.draw('box', box(b.cx, b.cy - s / 2 + wl / 2, h / 2, s, wl, h), c);
      e.draw('box', box(b.cx, b.cy + s / 2 - wl / 2, h / 2, s, wl, h), c);
      // bảng tên thùng
      const name = this.tr('bin.' + b.id);
      e.drawTex(this._text('bin', 256, 80, name, { bg: '#f4f5f6', fg: '#16191d', font: 'bold 44px' }),
        mul(translate(b.cx, b.cy, h + 14), mul(rotZ(Math.atan2(b.cy, b.cx) + Math.PI / 2 + Math.PI), mul(rotX(70 * DEG), scale(56, 17, 1)))), { lit: true });
    }
  }

  _conveyor() {
    const e = this.e, c = LAYOUT.conveyor, w = this.ctl.world;
    const len_ = c.x1 - c.x0, cx = (c.x0 + c.x1) / 2, top = c.beltTop;
    // chân và khung
    e.draw('box', box(cx, c.cy - c.width / 2 - 5, top / 2 - 2, len_, 10, top - 4), ALU);
    e.draw('box', box(cx, c.cy + c.width / 2 + 5, top / 2 - 2, len_, 10, top - 4), ALU);
    for (const x of [c.x0 + 20, c.x1 - 20]) e.draw('box', box(x, c.cy, 14, 30, c.width + 20, 28), DARK);
    // dây băng
    e.draw('box', box(cx, c.cy, top - 2, len_, c.width, 4), [0.1, 0.11, 0.12]);
    // vạch trên dây băng chạy theo pha
    for (let x = c.x0 + this.beltPhase; x < c.x1 - 4; x += 40) {
      e.draw('box', box(x, c.cy, top + 0.3, 4, c.width - 4, 0.6), [0.28, 0.3, 0.33]);
    }
    // trục lăn hai đầu
    for (const x of [c.x0, c.x1]) e.draw('cyl', mul(translate(x, c.cy, top - 8), mul(rotX(90 * DEG), scale(10, 10, c.width + 8))), GRAY);
    // tấm chắn cuối băng
    e.draw('box', box(c.endX + 24, c.cy, top + 12, 6, c.width, 24), [0.3, 0.32, 0.35]);
    // cảm biến quang: hai trụ + tia
    const s = LAYOUT.sensor;
    const active = w.sensorActive();
    for (const sy of [-1, 1]) {
      const y = c.cy + sy * (c.width / 2 + 16);
      e.draw('box', box(s.x, y, top + 20, 12, 12, 40), DARK);
      e.draw('box', box(s.x, y - sy * 5, top + 28, 8, 4, 8), active ? [0.2, 0.95, 0.4] : [0.8, 0.1, 0.1], { emis: active ? 0.8 : 0.3 });
    }
    e.drawSegment([s.x, c.cy - c.width / 2 - 10, top + 28], [s.x, c.cy + c.width / 2 + 10, top + 28], 1.4, active ? [0.2, 1, 0.45] : [1, 0.15, 0.1], { emis: 0.9, spec: 0 });
    // động cơ băng tải
    e.draw('cyl', mul(translate(c.x0 - 30, c.cy, 24), mul(rotY(90 * DEG), scale(20, 20, 50))), DARK);
  }

  _cabinetAndTower() {
    const e = this.e, L = LAYOUT, w = this.ctl.world;
    // tủ YRC1000micro
    const k = L.cabinet;
    e.draw('box', box(k.x, k.y, k.h / 2, k.w, k.d, k.h), [0.8, 0.82, 0.84]);
    e.draw('box', box(k.x + k.w / 2 + 0.6, k.y, k.h * 0.58, 1.2, k.d - 24, k.h * 0.5), DARK);
    e.draw('box', box(k.x + k.w / 2 + 1.2, k.y - 40, k.h * 0.86, 1.4, 22, 12), [0.1, 0.7, 0.3], { emis: w.servo === 'on' ? 0.8 : 0.05 });
    e.draw('box', box(k.x + k.w / 2 + 1.2, k.y - 10, k.h * 0.86, 1.4, 22, 12), [0.9, 0.25, 0.2], { emis: w.estop ? 0.8 : 0.05 });
    e.drawTex(this._text('cab', 256, 64, 'YRC1000micro', { fg: '#16191d', font: 'bold 34px', bg: '#e8eaec' }),
      mul(translate(k.x + k.w / 2 + 1.5, k.y + 12, k.h * 0.34), mul(rotZ(90 * DEG), mul(rotX(90 * DEG), scale(70, 18, 1)))), { lit: true });
    // đèn tháp
    const t = L.tower;
    e.draw('cyl', cylZ(t.x, t.y, 60, 5, 120), GRAY);
    e.draw('cyl', cylZ(t.x, t.y, 4, 16, 8), DARK);
    const run = this.ctl.run.state === 'running';
    const lamps = [
      { z: 135, c: [0.9, 0.1, 0.1], on: w.estop || w.out[4] || !!w.alarm },
      { z: 160, c: [0.95, 0.75, 0.05], on: run || (this.ctl.run.state === 'paused' && Math.floor(this.blink * 2) % 2 === 0) },
      { z: 185, c: [0.15, 0.8, 0.25], on: w.servo === 'on' || w.out[3] },
    ];
    for (const l of lamps) e.draw('cyl', cylZ(t.x, t.y, l.z, 14, 22), l.on ? l.c : l.c.map((v) => v * 0.28), { emis: l.on ? 0.85 : 0, spec: 0.3 });
    e.draw('cyl', cylZ(t.x, t.y, 202, 14, 6), DARK);
  }

  /** Tủ Machine Controller MP3300: đèn RUN / ERR theo trạng thái. */
  _mcCabinet() {
    const e = this.e, k = LAYOUT.mc, mc = this.ctl.mc, w = this.ctl.world;
    e.draw('box', box(k.x, k.y, k.h / 2, k.w, k.d, k.h), [0.74, 0.8, 0.88]);
    e.draw('box', box(k.x + k.w / 2 + 0.6, k.y, k.h * 0.6, 1.2, k.d - 24, k.h * 0.55), DARK);
    const alarm = Object.values(mc.prog).some((p) => p.state === 'alarm' || p.state === 'syspause') || Object.values(w.axes.alarm).some((v) => v);
    e.draw('box', box(k.x + k.w / 2 + 1.2, k.y - 38, k.h * 0.88, 1.4, 20, 10), [0.1, 0.75, 0.3], { emis: mc.run ? 0.9 : 0.05 });
    e.draw('box', box(k.x + k.w / 2 + 1.2, k.y - 10, k.h * 0.88, 1.4, 20, 10), [0.95, 0.2, 0.15], { emis: alarm ? 0.9 : 0.05 });
    e.drawTex(this._text('mc', 256, 64, 'MP3300', { fg: '#0b2a55', font: 'bold 40px', bg: '#e8eef6' }),
      mul(translate(k.x + k.w / 2 + 1.5, k.y + 14, k.h * 0.34), mul(rotZ(90 * DEG), mul(rotX(90 * DEG), scale(70, 18, 1)))), { lit: true });
  }

  /** Mâm xoay (trục A) và hệ thanh trượt: B ngang theo x, C đứng. */
  _turntableAndSlide() {
    const e = this.e, T = LAYOUT.turntable, S = LAYOUT.slide, ax = this.ctl.world.axes, mc = this.ctl.mc;
    const dark = e.theme === 'dark';
    // mâm xoay
    e.draw('cyl', cylZ(T.cx, T.cy, T.h / 2 - 3, T.r + 6, T.h - 6), DARK);
    e.draw('cyl', cylZ(T.cx, T.cy, T.h - 2, T.r, 4), dark ? [0.5, 0.52, 0.56] : [0.62, 0.66, 0.72], { spec: 0.2 });
    const ang = ax.angleA() * DEG;
    // cờ đánh dấu trên mâm (đi qua cảm biến tại góc 0)
    e.draw('box', box(T.cx + (T.r - 8) * Math.cos(ang), T.cy + (T.r - 8) * Math.sin(ang), T.h + 4, 10, 10, 8), [0.95, 0.75, 0.1]);
    // vạch chỉ vị trí thả của robot
    e.draw('cyl', cylZ(T.drop[0], T.drop[1], T.h - 0.4, 17, 0.8), [0.25, 0.5, 0.85]);
    // cảm biến tiệm cận HOME_A (cố định tại góc 0)
    const on = ax.sensorOn('DI_10');
    e.draw('box', box(T.cx + T.r + 14, T.cy, T.h - 2, 16, 12, 14), DARK);
    e.draw('box', box(T.cx + T.r + 6, T.cy, T.h + 4, 4, 8, 6), on ? [0.2, 0.95, 0.4] : [0.8, 0.1, 0.1], { emis: on ? 0.8 : 0.3 });
    // khung trượt: cột, dầm ngang, vít me
    const bz = S.beamZ, by = S.beamY;
    for (const px of [-165, 165]) e.draw('box', box(px, by, bz / 2, 18, 18, bz), ALU);
    e.draw('box', box(0, by, bz, 350, 18, 18), ALU);
    e.draw('cyl', mul(translate(0, by - 14, bz), mul(rotY(90 * DEG), scale(4, 4, 340))), GRAY);
    // xe trượt (trục B) và cánh tay hướng ra phía mâm xoay
    const xB = S.x0 + ax.phys.B1;
    e.draw('box', box(xB, by - 4, bz, 42, 34, 30), DARK);
    e.draw('box', box(xB, (by + S.y) / 2, bz + 6, 22, by - S.y + 22, 20), GRAY);
    // trục C đứng với đầu nam châm MAG2
    const tipZ = S.tipZ0 + ax.phys.C1;
    e.draw('cyl', cylZ(xB, S.y, (tipZ + bz + 20) / 2, 5, bz + 20 - tipZ), ALU);
    e.draw('cyl', cylZ(xB, S.y, tipZ + 3, 14, 6), ax.magnet ? [0.95, 0.25, 0.2] : [0.35, 0.37, 0.4], { emis: ax.magnet ? 0.5 : 0 });
    void mc;
  }

  _cameraRig() {
    const e = this.e, p = LAYOUT.camera.pos;
    e.draw('cyl', cylZ(390, 0, 235, 7, 470), GRAY);
    e.draw('box', box((390 + p[0]) / 2, 0, p[2] + 14, 390 - p[0], 12, 12), GRAY);
    e.draw('box', box(p[0], p[1], p[2], 96, 40, 36), [0.12, 0.13, 0.15]);
    e.draw('cyl', cylZ(p[0] + 20, p[1], p[2] - 20, 11, 10), [0.03, 0.03, 0.05], { spec: 0.6 });
    e.draw('cyl', cylZ(p[0] - 20, p[1], p[2] - 20, 7, 8), [0.02, 0.1, 0.35], { spec: 0.6 });
    e.draw('box', box(p[0], p[1], p[2] + 15, 70, 30, 2), [0.28, 0.3, 0.34]);
  }

  _objects() {
    const e = this.e, fb = this.ctl.world.faultBlock;
    if (fb) e.draw('box', box(fb.x, fb.y, (fb.z0 + fb.z1) / 2, 60, 60, fb.z1 - fb.z0), [0.85, 0.45, 0.1], { spec: 0.2 });   // vật lạ (chế độ lỗi)
    for (const o of this.ctl.world.objects) {
      const c = COLORS[o.color];
      const s = OBJ_SIZE;
      const M = mul(translate(o.p[0], o.p[1], o.p[2]), rotZ(o.yaw || 0));
      if (o.shape === 'cube') e.draw('box', mul(M, scale(s, s, s)), c, { spec: 0.3 });
      else if (o.shape === 'cylinder') e.draw('cyl', mul(M, scale(s / 2, s / 2, s)), c, { spec: 0.3 });
      else e.draw('prism', mul(M, scale(s / Math.sqrt(3), s / Math.sqrt(3), s)), c, { spec: 0.3 });
    }
  }

  // ---- robot -------------------------------------------------------------------------------
  _robot(w) {
    const e = this.e;
    const F = frames(w.q);
    const at = (i, m) => mul(F[i], m);

    // đế cố định (hệ 0)
    e.draw('box', box(0, 0, 6, 150, 150, 12), DARK);
    for (const [bx, by] of [[-58, -58], [58, -58], [-58, 58], [58, 58]]) e.draw('cyl', cylZ(bx, by, 14, 7, 5), GRAY);
    e.draw('cyl', cylZ(0, 0, 38, 50, 52), BLUE_D);
    e.draw('cyl', cylZ(0, 0, 66, 52, 7), GRAY);                       // ron S

    // S (hệ 1): thân xoay + hộp khớp L; hệ 1 có x tiến, y lên, z ngang
    e.draw('cyl', at(1, cylY(0, -62, 0, 42, 124)), BLUE);            // thân S
    e.draw('cyl', at(1, cylZ(0, 0, 22, 38, 48)), BLUE);              // hộp khớp L
    e.draw('cyl', at(1, cylZ(0, 0, -2, 41, 6)), GRAY);               // ron L (phía thân)
    e.draw('cyl', at(1, cylZ(0, 0, 48, 41, 6)), GRAY);               // ron L (phía ngoài)

    // L-arm (hệ 2): cánh tay dưới lệch về một bên, nối hệ 1 -> hệ 2
    e.draw('box', at(2, box(-DHP.a2 / 2, 0, 50, DHP.a2 + 56, 44, 34)), BLUE);
    // hộp khớp U (trục z2 qua gốc hệ 2)
    e.draw('cyl', at(2, cylZ(0, 0, 50, 36, 38)), BLUE);
    e.draw('cyl', at(2, cylZ(0, 0, 31, 38, 6)), GRAY);               // ron U
    e.draw('cyl', at(2, cylZ(0, 0, 70, 38, 6)), GRAY);

    // U-arm / cẳng tay (hệ 3): trục U trùng +y3 tại x3 = -a3; cẳng tay dọc z3
    e.draw('cyl', at(3, cylY(-DHP.a3, 0, 0, 34, 58)), BLUE_D);       // moay-ơ khớp U
    e.draw('box', at(3, box(-DHP.a3 / 2, 0, 20, DHP.a3 + 40, 50, 50)), BLUE);
    e.draw('cyl', at(3, cylZ(0, 0, (DHP.d4 - 50) / 2 + 18, 27, DHP.d4 - 50 - 18 + 36)), BLUE);
    e.draw('cyl', at(3, cylZ(0, 0, DHP.d4 - 46, 30, 6)), GRAY);      // ron R

    // R-B (hệ 4): phần xoay R + hộp khớp B (trục z4 ngang)
    e.draw('cyl', at(4, cylY(0, 24, 0, 27, 48)), BLUE);              // đoạn xoay R (dọc z3 = -y4)
    e.draw('cyl', at(4, cylZ(0, 0, 0, 30, 58)), BLUE_D);             // hộp khớp B
    e.draw('cyl', at(4, cylZ(0, 0, -30, 32, 5)), GRAY);              // ron B
    e.draw('cyl', at(4, cylZ(0, 0, 30, 32, 5)), GRAY);

    // T (hệ 5): cổ tay xoay B, trục z5 hướng ra mặt bích
    e.draw('cyl', at(5, cylZ(0, 0, 22, 24, 46)), BLUE);
    e.draw('cyl', at(5, cylZ(0, 0, 42, 27, 6)), GRAY);               // ron T

    // mặt bích + nam châm điện (OUT#1); mặt hút nằm đúng TCP (gốc hệ 6), z6 hướng ra ngoài
    e.draw('cyl', at(6, cylZ(0, 0, -53, 21, 6)), ALU);               // mặt bích T
    e.draw('cyl', at(6, cylZ(0, 0, -30, 12, 40)), GRAY);             // cần nối
    e.draw('cyl', at(6, cylZ(0, 0, -6, 18, 12)), DARK);              // thân nam châm
    const magOn = !!w.out[1];
    e.draw('cyl', at(6, cylZ(0, 0, -0.8, 16, 1.6)), magOn ? [0.95, 0.25, 0.2] : [0.55, 0.57, 0.6], { emis: magOn ? 0.55 : 0, spec: 0.5 });

    // nhãn khớp và mũi tên chiều quay +/-
    if (this.showLabels) this._jointLabels(F);
  }

  /**
   * Trục quay DƯƠNG của từng khớp, tính từ các hệ DH:
   *   q1: +z0 | q2: -z1 (vì theta2 = 90° - q2) | q3: +z2 | q4: +z3 | q5: B_SIGN*z4 | q6: +z5
   */
  jointAxes(F) {
    const z = (i) => axisZ(F[i]);
    return [z(0), mulS(z(1), -1), z(2), z(3), mulS(z(4), B_SIGN), z(5)];
  }
  jointCenters(F) {
    return [
      [0, 0, 66],
      posOf(F[1]),
      posOf(F[2]),
      transformPoint(F[3], [0, 0, DHP.d4 - 80]),
      posOf(F[4]),
      transformPoint(F[5], [0, 0, 20]),
    ];
  }

  _jointLabels(F) {
    const e = this.e;
    const axes = this.jointAxes(F), cen = this.jointCenters(F);
    // độ lệch (theo trục quay dương a) để cung nằm ngoài thân khớp
    const offs = [0, -60, 85, 0, 42, 0];
    for (let i = 0; i < 6; i++) {
      const a = norm(axes[i]);
      // chọn cặp trục u, v vuông góc với a
      const ref = Math.abs(a[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
      const u = norm(cross(a, ref)), v = cross(a, u);
      const c0 = add(cen[i], mulS(a, offs[i]));
      const rho = [58, 56, 54, 46, 46, 40][i];
      const t0 = -50 * DEG, t1 = 70 * DEG, n = 14;
      let prev = null;
      for (let k = 0; k <= n; k++) {
        const t = t0 + ((t1 - t0) * k) / n;
        const p = add(c0, add(mulS(u, rho * Math.cos(t)), mulS(v, rho * Math.sin(t))));
        if (prev) e.drawSegment(prev, p, 1.7, ORANGE, { spec: 0, emis: 0.35 });
        prev = p;
      }
      // đầu mũi tên tại t1, hướng theo tiếp tuyến (chiều quay DƯƠNG)
      const head = add(c0, add(mulS(u, rho * Math.cos(t1)), mulS(v, rho * Math.sin(t1))));
      const tan = norm(add(mulS(u, -Math.sin(t1)), mulS(v, Math.cos(t1))));
      this._cone(head, tan, 7, 15, ORANGE);
      const tail = add(c0, add(mulS(u, rho * Math.cos(t0)), mulS(v, rho * Math.sin(t0))));
      // nhãn + / − ở hai đầu cung
      e.drawBillboard(this._text('pm', 64, 64, '+', { bg: '#f98614', fg: '#fff', font: 'bold 52px' }), add(head, mulS(tan, 12)), 15, 15);
      e.drawBillboard(this._text('pm', 64, 64, '−', { bg: '#555b63', fg: '#fff', font: 'bold 52px' }), add(tail, mulS(tan, -11)), 15, 15);
      // nhãn tên khớp (nhô về phía người xem)
      const toEye = norm(sub(e.eye, c0));
      e.drawBillboard(this._text('jl', 96, 96, JOINT_NAMES[i], { bg: '#ffffff', fg: '#111', border: '#222', bw: 6, font: 'bold 64px' }), add(c0, mulS(toEye, 46)), 27, 27);
    }
  }

  _cone(p, dir, r, h, color) {
    const e = this.e;
    const z = dir;
    const ref = Math.abs(z[2]) < 0.95 ? [0, 0, 1] : [1, 0, 0];
    const x = norm(cross(ref, z)), y = cross(z, x);
    const mid = add(p, mulS(z, h / 2));
    const M = [x[0] * r, x[1] * r, x[2] * r, 0, y[0] * r, y[1] * r, y[2] * r, 0, z[0] * h, z[1] * h, z[2] * h, 0, mid[0], mid[1], mid[2], 1];
    e.draw('cone', M, color, { spec: 0, emis: 0.35 });
  }
}

function wrapText(c, text, x, y, maxW, lh) {
  const words = text.split(' ');
  let line = '';
  for (const wd of words) {
    const test = line ? line + ' ' + wd : wd;
    if (c.measureText(test).width > maxW && line) { c.fillText(line, x, y); line = wd; y += lh; } else line = test;
  }
  if (line) c.fillText(line, x, y);
}
