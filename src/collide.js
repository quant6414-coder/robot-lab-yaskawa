// ============================================================================
// collide.js - Phát hiện va chạm khi robot ĐANG chạy (mọi chế độ), mô hình đơn giản:
//   robot = các đoạn trụ bo tròn (capsule) theo khung DH + nam châm; vật đang hút = hộp;
//   môi trường = các hộp thẳng trục (AABB): bàn, palette, khay, băng tải, thùng, mâm xoay,
//   thanh trượt, tủ, cột tháp đèn, cột camera, vật trên bàn.
// Không dùng DOM, chạy trong Node.
// ============================================================================
import { frames } from './robot.js';
import { posOf } from './math.js';
import { LAYOUT, OBJ_SIZE, MAGNET } from './config.js';

export const TOL = 2;          // mm: chồng lấn nhỏ hơn mức này coi là "chạm nhẹ" (đặt vật, hút vật)
const H = OBJ_SIZE / 2;

const aabb = (name, x0, x1, y0, y1, z0, z1, obj) => ({ name, b: [x0, x1, y0, y1, z0, z1], obj });
const boxC = (name, cx, cy, cz, w, d, h, obj) => aabb(name, cx - w / 2, cx + w / 2, cy - d / 2, cy + d / 2, cz - h / 2, cz + h / 2, obj);

/** Danh sách vật cản tĩnh (tính một lần). */
let STATIC = null;
function staticObstacles() {
  if (STATIC) return STATIC;
  const L = LAYOUT, o = [];
  const p = L.palette; o.push(boxC('palette', p.cx, p.cy, p.h / 2, p.w, p.d, p.h));
  const t = L.tray; o.push(boxC('khay', t.cx, t.cy, t.h / 2, t.w, t.d, t.h));
  const c = L.conveyor; o.push(aabb('băng tải', c.x0, c.x1, c.cy - c.width / 2, c.cy + c.width / 2, 0, c.beltTop));
  const s = L.binSize, hh = L.binHeight, wl = L.binWall;
  for (const b of L.bins) {
    const n = 'thùng ' + b.id;
    o.push(boxC(n, b.cx - s / 2 + wl / 2, b.cy, hh / 2, wl, s, hh), boxC(n, b.cx + s / 2 - wl / 2, b.cy, hh / 2, wl, s, hh),
      boxC(n, b.cx, b.cy - s / 2 + wl / 2, hh / 2, s, wl, hh), boxC(n, b.cx, b.cy + s / 2 - wl / 2, hh / 2, s, wl, hh));
  }
  const k = L.cabinet; o.push(boxC('tủ YRC1000micro', k.x, k.y, k.h / 2, k.w, k.d, k.h));
  const m = L.mc; o.push(boxC('tủ MP3300', m.x, m.y, m.h / 2, m.w, m.d, m.h));
  const tw = L.tower; o.push(boxC('tháp đèn', tw.x, tw.y, 105, 30, 30, 210));
  o.push(boxC('cột camera', 390, 0, 235, 16, 16, 470));
  const cp = L.camera.pos; o.push(boxC('camera', cp[0], cp[1], cp[2], 96, 40, 36), boxC('giá camera', (390 + cp[0]) / 2, 0, cp[2] + 14, 390 - cp[0], 12, 12));
  const st = L.slideTray; o.push(boxC('khay thanh trượt', st.cx, st.cy, st.h / 2, st.w, st.d, st.h));
  const T = L.turntable; o.push(boxC('mâm xoay', T.cx, T.cy, T.h / 2, 2 * T.r + 12, 2 * T.r + 12, T.h));
  const S = L.slide;
  for (const px of S.beamX) o.push(boxC('cột thanh trượt', px, S.beamY, S.beamZ / 2, 18, 18, S.beamZ));
  o.push(boxC('dầm thanh trượt', (S.beamX[0] + S.beamX[1]) / 2, S.beamY - 7, S.beamZ, S.beamX[1] - S.beamX[0] + 18, 32, 18));
  STATIC = o;
  return o;
}

/** Vật cản động: xe trượt B, cần C + nam châm MAG2, các vật trên bàn (trừ vật robot đang hút). */
function dynamicObstacles(w) {
  const o = [], S = LAYOUT.slide, ax = w.axes;
  const xB = S.x0 + ax.phys.B1, tipZ = S.tipZ0 + ax.phys.C1;
  o.push(boxC('xe trượt B', xB, S.beamY - 4, S.beamZ, 42, 34, 30));
  o.push(boxC('tay trượt', xB, (S.beamY + S.y) / 2, S.beamZ + 6, 22, S.beamY - S.y + 22, 20));
  o.push(aabb('trục C', xB - 14, xB + 14, S.y - 14, S.y + 14, tipZ, S.beamZ + 20));
  if (w.faultBlock) { const b = w.faultBlock; o.push(aabb('vật lạ', b.x - 30, b.x + 30, b.y - 30, b.y + 30, b.z0, b.z1)); }
  for (const ob of w.objects) {
    if (ob.state === 'held') continue;
    o.push(boxC('vật ' + ob.color + ' ' + ob.shape, ob.p[0], ob.p[1], ob.p[2], OBJ_SIZE, OBJ_SIZE, OBJ_SIZE, ob));
  }
  return o;
}

/** Khoảng cách điểm tới hộp (0 nếu nằm trong). */
function distPtBox(p, b) {
  const dx = Math.max(b[0] - p[0], 0, p[0] - b[1]);
  const dy = Math.max(b[2] - p[1], 0, p[1] - b[3]);
  const dz = Math.max(b[4] - p[2], 0, p[2] - b[5]);
  return Math.hypot(dx, dy, dz);
}
/** Độ chồng lấn của hai hộp (âm hoặc 0 nếu không chạm). */
function overlap(a, b) {
  const ox = Math.min(a[1], b[1]) - Math.max(a[0], b[0]);
  const oy = Math.min(a[3], b[3]) - Math.max(a[2], b[2]);
  const oz = Math.min(a[5], b[5]) - Math.max(a[4], b[4]);
  return Math.min(ox, oy, oz);
}

/** Các đoạn capsule của robot từ khớp vai trở ra: { name, a, b, r }. */
export function robotCapsules(q) {
  const F = frames(q), P = F.map(posOf);
  const F6 = F[6], z6 = [F6[8], F6[9], F6[10]], tcp = P[6];
  const along = (d) => [tcp[0] + z6[0] * d, tcp[1] + z6[1] * d, tcp[2] + z6[2] * d];
  return [
    { name: 'cánh tay L', a: P[1], b: P[2], r: 30 },
    { name: 'cánh tay U', a: P[2], b: P[3], r: 28 },
    { name: 'cẳng tay', a: P[3], b: P[4], r: 26 },
    { name: 'cổ tay', a: P[4], b: P[5], r: 24 },
    { name: 'mặt bích', a: P[5], b: along(-48), r: 20 },
    // nam châm: đầu cầu dừng đúng mặt hút (TCP)
    { name: 'nam châm', a: along(-40), b: along(-MAGNET.radius), r: MAGNET.radius, tool: true },
  ];
}

/**
 * Kiểm tra va chạm của robot (cấu hình q, vật đang hút held) với môi trường.
 * Trả về null hoặc { what, part, depth, obj, point }.
 */
export function checkCollision(w, q, held) {
  const obs = staticObstacles().concat(dynamicObstacles(w));
  const caps = robotCapsules(q);
  let worst = null;
  const consider = (hit) => { if (!worst || hit.depth > worst.depth) worst = hit; };
  for (const c of caps) {
    const len = Math.hypot(c.b[0] - c.a[0], c.b[1] - c.a[1], c.b[2] - c.a[2]);
    const n = Math.max(2, Math.ceil(len / 6));
    for (let i = 0; i <= n; i++) {
      const t = i / n, p = [c.a[0] + (c.b[0] - c.a[0]) * t, c.a[1] + (c.b[1] - c.a[1]) * t, c.a[2] + (c.b[2] - c.a[2]) * t];
      // bàn: mặt z = 0
      const tb = LAYOUT.table;
      if (p[0] > tb.x0 && p[0] < tb.x1 && p[1] > tb.y0 && p[1] < tb.y1 && c.r - p[2] > TOL) consider({ what: 'bàn', part: c.name, depth: c.r - p[2], point: p });
      for (const o of obs) {
        const d = c.r - distPtBox(p, o.b);
        if (d > TOL) consider({ what: o.name, part: c.name, depth: d, obj: o.obj, point: p });
      }
    }
  }
  if (held) {
    const F6 = frames(q)[6], tcp = posOf(F6), z6 = [F6[8], F6[9], F6[10]];
    const cH = [tcp[0] + z6[0] * H, tcp[1] + z6[1] * H, tcp[2] + z6[2] * H];
    const hb = [cH[0] - H, cH[0] + H, cH[1] - H, cH[1] + H, cH[2] - H, cH[2] + H];
    if (-hb[4] > TOL) consider({ what: 'bàn', part: 'vật đang hút', depth: -hb[4], point: cH });
    for (const o of obs) {
      if (o.obj === held) continue;
      const d = overlap(hb, o.b);
      if (d > TOL) consider({ what: o.name, part: 'vật đang hút', depth: d, obj: o.obj, point: cH });
    }
  }
  return worst;
}
