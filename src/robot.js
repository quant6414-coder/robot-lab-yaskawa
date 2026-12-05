// ============================================================================
// robot.js - Động học thuận (FK) và nghịch (IK) cho robot 6 khớp quay,
// cổ tay cầu (3 trục cắt nhau), kiểu MotoMINI / Yaskawa cỡ nhỏ.
//
// Cơ sở lý thuyết (giáo trình NHG): chương 3 (biến đổi), chương 4 (quy ước DH
// cổ điển), chương 5 (IK giải tích: tách vị trí cổ tay / hướng cổ tay cầu).
//
// Bảng DH (số tự chọn, gần đúng):
//   khâu i | a_i | alpha_i | d_i | theta_i
//     1    |  0  |  +90°   | d1  | q1            (S)
//     2    | a2  |   0     |  0  | 90° - q2      (L)   q2 = 0 -> cánh tay dưới thẳng đứng
//     3    | a3  |  +90°   |  0  | q3            (U)   q3 = 0 -> cẳng tay nằm ngang
//     4    |  0  |  -90°   | d4  | q4            (R)
//     5    |  0  |  +90°   |  0  | B_SIGN * q5   (B)
//     6    |  0  |   0     | d6  | q6            (T)
//
// Mọi góc trong file này là RADIAN, trừ các hàm có hậu tố Deg.
// Tư thế (pose) = { p: [x,y,z] (mm), R: ma trận xoay 3x3 theo hàng } của TCP so với đế.
// ============================================================================

import {
  DEG, dh, mul, identity, posOf, rotOf, R3mul, R3T, R3vec, wrapPi, nearAngle, rpyToR, rToRpy,
  add, sub, mulS, len, norm, cross, dot, axisZ, transformPoint,
} from './math.js';
import { DHP, LIMITS_DEG, HOME_DEG, SAFE } from './config.js';

/** Dấu của khớp B để B = -90° cho dụng cụ chúc xuống (kiểm chứng trong tests/). */
export const B_SIGN = 1;
/** Khớp B theo tài liệu hãng: B = 0 ở HOME. Trong bảng DH, theta5 = B - 90°. */
export const B_OFFSET = Math.PI / 2;

/** Bảng DH: mỗi dòng [a, alpha, d]; theta tính riêng theo hàm thetaOf. */
export const DH_TABLE = [
  [0, 90 * DEG, DHP.d1],
  [DHP.a2, 0, 0],
  [DHP.a3, 90 * DEG, 0],
  [0, -90 * DEG, DHP.d4],
  [0, 90 * DEG, 0],
  [0, 0, DHP.d6],
];

/** Đổi 6 góc khớp q (S,L,U,R,B,T) sang 6 góc theta của DH. */
export function thetaOf(q) {
  return [q[0], Math.PI / 2 - q[1], q[2], q[3], B_SIGN * q[4] - B_OFFSET, q[5]];
}

export const LIMITS = LIMITS_DEG.map(([a, b]) => [a * DEG, b * DEG]);
export const HOME = HOME_DEG.map((d) => d * DEG);

/**
 * Động học thuận: trả về mảng 7 ma trận 4x4 (hệ 0 .. hệ 6) so với đế.
 * Hệ 6 chính là TCP. Hình vẽ robot gắn từng khâu vào đúng các hệ này,
 * nên hình 3D chính là kiểm chứng trực quan cho FK.
 */
export function frames(q) {
  const th = thetaOf(q);
  const F = [identity()];
  for (let i = 0; i < 6; i++) {
    const [a, al, d] = DH_TABLE[i];
    F.push(mul(F[i], dh(a, al, d, th[i])));
  }
  return F;
}

/** Tư thế TCP: { p, R }. */
export function fkPose(q) {
  const T = frames(q)[6];
  return { p: posOf(T), R: rotOf(T) };
}

/** [x, y, z, rx, ry, rz] (mm, độ) - dạng hiển thị trên tay cầm. */
export function poseToArrayDeg(pose) {
  const r = rToRpy(pose.R);
  return [pose.p[0], pose.p[1], pose.p[2], r[0] / DEG, r[1] / DEG, r[2] / DEG];
}
export function arrayDegToPose(a) {
  return { p: [a[0], a[1], a[2]], R: rpyToR(a[3] * DEG, a[4] * DEG, a[5] * DEG) };
}

// ---------------------------------------------------------------------------
// Động học nghịch giải tích (tối đa 8 nghiệm)
// ---------------------------------------------------------------------------
const L_FORE = Math.hypot(DHP.a3, DHP.d4);      // chiều dài hiệu dụng khuỷu -> cổ tay
const DELTA = Math.atan2(DHP.d4, DHP.a3);       // góc lệch do a3

/** Ma trận xoay của hệ 3 (từ FK của 3 khớp đầu). */
function rot03(q1, q2, q3) {
  const th = [q1, Math.PI / 2 - q2, q3];
  let T = identity();
  for (let i = 0; i < 3; i++) {
    const [a, al, d] = DH_TABLE[i];
    T = mul(T, dh(a, al, d, th[i]));
  }
  return rotOf(T);
}

/**
 * Tìm TẤT CẢ nghiệm IK (kể cả nghiệm vượt giới hạn) cho tư thế TCP.
 * Mỗi nghiệm: { q:[6 rad], inLimits:boolean, wristSingular:boolean }.
 * qRef (tuỳ chọn) dùng để chọn biểu diễn góc gần nhất và xử lý suy biến.
 */
export function ikAll(pose, qRef = HOME) {
  const { p, R } = pose;
  const ae = [R[2], R[5], R[8]];
  const pw = sub(p, mulS(ae, DHP.d6)); // tâm cổ tay
  const out = [];

  const rxy = Math.hypot(pw[0], pw[1]);
  const q1s = rxy < 1e-6 ? [qRef[0]] : [Math.atan2(pw[1], pw[0]), Math.atan2(pw[1], pw[0]) + Math.PI];

  for (const q1raw of q1s) {
    const q1 = wrapPi(q1raw);
    const r = pw[0] * Math.cos(q1) + pw[1] * Math.sin(q1); // có dấu: nghiệm "quay lưng" cho r < 0
    const zz = pw[2] - DHP.d1;
    const D2 = r * r + zz * zz;
    const c = (D2 - DHP.a2 * DHP.a2 - L_FORE * L_FORE) / (2 * DHP.a2 * L_FORE);
    if (c > 1 + 1e-9 || c < -1 - 1e-9) continue; // ngoài tầm với
    const cc = Math.max(-1, Math.min(1, c));
    for (const sgn of [1, -1]) {
      const phi = sgn * Math.acos(cc);
      const psi = Math.atan2(zz, r) - Math.atan2(L_FORE * Math.sin(phi), DHP.a2 + L_FORE * Math.cos(phi));
      const q2 = wrapPi(Math.PI / 2 - psi);
      const q3 = wrapPi(phi + DELTA);
      // hướng cổ tay: R36 = R03^T * R
      const R03 = rot03(q1, q2, q3);
      const R36 = R3mul(R3T(R03), R);
      // R36 có dạng giáo trình: cột 3 = a = [c4 s5, s4 s5, c5]
      const ax = R36[2], ay = R36[5], az = R36[8];
      const s5 = Math.hypot(ax, ay);
      const wristSing = s5 < 1e-6;
      const variants = wristSing
        ? [[qRef[3], 0, 0]]
        : [[Math.atan2(ay, ax), Math.atan2(s5, az), 0], [Math.atan2(-ay, -ax), Math.atan2(-s5, az), 0]];
      for (const v of variants) {
        let th4 = v[0];
        const th5 = wristSing ? (az > 0 ? 0 : Math.PI) : v[1];
        let th6;
        if (wristSing) {
          // chỉ xác định được th4 + th6 (hoặc hiệu); giữ th4 = qRef, tính th6 còn lại
          th6 = Math.atan2(R36[3], R36[0]) - (az > 0 ? th4 : -th4);
          if (az < 0) th6 = Math.atan2(-R36[1], R36[4]);
        } else if (th5 > 0) {
          th6 = Math.atan2(R36[7], -R36[6]);
        } else {
          th6 = Math.atan2(-R36[7], R36[6]);
        }
        const q5 = B_SIGN * (th5 + B_OFFSET);
        const q = [q1, q2, q3, th4, q5, th6];
        // chọn biểu diễn gần qRef và nằm trong giới hạn nếu được
        let inLim = true;
        for (let i = 0; i < 6; i++) {
          let a = nearAngle(q[i], qRef[i]);
          const [lo, hi] = LIMITS[i];
          if (a < lo - 1e-9 || a > hi + 1e-9) {
            // thử các biểu diễn khác (±2π)
            const alts = [a - 2 * Math.PI, a + 2 * Math.PI].filter((x) => x >= lo - 1e-9 && x <= hi + 1e-9);
            if (alts.length) {
              alts.sort((x, y) => Math.abs(x - qRef[i]) - Math.abs(y - qRef[i]));
              a = alts[0];
            } else inLim = false;
          }
          q[i] = a;
        }
        out.push({ q, inLimits: inLim, wristSingular: wristSing });
      }
    }
  }
  return out;
}

/** Khoảng cách khớp có trọng số (khớp đầu quan trọng hơn) giữa hai cấu hình. */
export function jointDist(a, b) {
  const w = [3, 3, 2, 1, 1, 0.5];
  let s = 0;
  for (let i = 0; i < 6; i++) s += w[i] * (a[i] - b[i]) * (a[i] - b[i]);
  return Math.sqrt(s);
}

/** Nghiệm IK nằm trong giới hạn và GẦN cấu hình qRef nhất; null nếu không có. */
export function ikNearest(pose, qRef) {
  const sols = ikAll(pose, qRef).filter((s) => s.inLimits);
  if (!sols.length) return null;
  sols.sort((x, y) => jointDist(x.q, qRef) - jointDist(y.q, qRef));
  return sols[0].q;
}

// ---------------------------------------------------------------------------
// Giới hạn khớp, an toàn, điểm kỳ dị
// ---------------------------------------------------------------------------
/** Trả về chỉ số khớp đầu tiên vượt giới hạn (hoặc -1). */
export function limitViolation(q, eps = 1e-6) {
  for (let i = 0; i < 6; i++) if (q[i] < LIMITS[i][0] - eps || q[i] > LIMITS[i][1] + eps) return i;
  return -1;
}
export function clampToLimits(q) {
  return q.map((v, i) => Math.min(LIMITS[i][1], Math.max(LIMITS[i][0], v)));
}

/**
 * Kiểm tra va chạm bàn: khuỷu, tâm cổ tay, đầu kẹp phải cao hơn ngưỡng.
 * Trả về chuỗi tên điểm chạm ('tcp' | 'wrist' | 'elbow') hoặc null nếu an toàn.
 */
export function tableCollision(q) {
  const F = frames(q);
  const elbow = posOf(F[2]);
  const wrist = posOf(F[4]);
  const tcp = posOf(F[6]);
  if (tcp[2] < SAFE.tcpMinZ) return 'tcp';
  if (wrist[2] < SAFE.wristMinZ) return 'wrist';
  if (elbow[2] < SAFE.elbowMinZ) return 'elbow';
  return null;
}

/** Phát hiện điểm kỳ dị gần cấu hình q: 'wrist' | 'shoulder' | 'elbow' | null. */
export function singularity(q) {
  if (Math.abs(Math.sin(B_SIGN * q[4] - B_OFFSET)) < Math.sin(SAFE.singularQ5)) return 'wrist';
  const F = frames(q);
  const pw = posOf(F[4]);
  if (Math.hypot(pw[0], pw[1]) < 12) return 'shoulder';
  // khuỷu duỗi thẳng: góc phi = q3 - DELTA gần 0 hoặc pi
  const phi = wrapPi(q[2] - DELTA);
  if (Math.abs(Math.sin(phi)) < 0.02) return 'elbow';
  return null;
}

// ---------------------------------------------------------------------------
// Dịch chuyển tư thế (dùng cho chạy tay theo hệ ĐẾ / DỤNG CỤ)
// ---------------------------------------------------------------------------
/**
 * Tịnh tiến/xoay một tư thế.
 *  frame = 'base': dv, dw biểu diễn trong hệ đế (xoay quanh TCP, trục của đế)
 *  frame = 'tool': dv, dw biểu diễn trong hệ dụng cụ.
 */
export function movePose(pose, dv, dw, frame, axisAngleToR) {
  let { p, R } = pose;
  if (frame === 'tool') {
    p = add(p, R3vec(R, dv));
    if (len(dw) > 0) R = R3mul(R, axisAngleToR(dw));
  } else {
    p = add(p, dv);
    if (len(dw) > 0) R = R3mul(axisAngleToR(dw), R);
  }
  return { p, R };
}

export { transformPoint, axisZ, norm, cross, dot };
