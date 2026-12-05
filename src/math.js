// ============================================================================
// math.js - Toán học 3D tối thiểu (không dùng thư viện ngoài).
// Ma trận 4x4 lưu dạng mảng 16 số, THEO CỘT (column-major) để đưa thẳng vào WebGL.
// Phần tử (hàng r, cột c) nằm ở chỉ số c*4 + r.
// Vector là mảng [x, y, z]. Góc dùng radian, trừ khi hàm ghi rõ là độ.
// ============================================================================

export const DEG = Math.PI / 180;
export const RAD2DEG = 180 / Math.PI;

export const identity = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

/** Nhân hai ma trận 4x4: kết quả = a * b (áp dụng b trước, rồi a). */
export function mul(a, b) {
  const o = new Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      o[c * 4 + r] =
        a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    }
  }
  return o;
}

export function translate(x, y, z) {
  const m = identity();
  m[12] = x; m[13] = y; m[14] = z;
  return m;
}

export function scale(x, y, z) {
  const m = identity();
  m[0] = x; m[5] = y; m[10] = z;
  return m;
}

export function rotX(a) {
  const c = Math.cos(a), s = Math.sin(a);
  return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1];
}
export function rotY(a) {
  const c = Math.cos(a), s = Math.sin(a);
  return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1];
}
export function rotZ(a) {
  const c = Math.cos(a), s = Math.sin(a);
  return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
}

/** Ma trận DH cổ điển (giáo trình chương 4): A = Rz(theta) Tz(d) Tx(a) Rx(alpha). */
export function dh(a, alpha, d, theta) {
  const ct = Math.cos(theta), st = Math.sin(theta);
  const ca = Math.cos(alpha), sa = Math.sin(alpha);
  return [
    ct, st, 0, 0,
    -st * ca, ct * ca, sa, 0,
    st * sa, -ct * sa, ca, 0,
    a * ct, a * st, d, 1,
  ];
}

/** Điểm (vị trí) của ma trận đồng nhất. */
export const posOf = (m) => [m[12], m[13], m[14]];
/** Cột trục x, y, z của hệ tọa độ biểu diễn bởi ma trận. */
export const axisX = (m) => [m[0], m[1], m[2]];
export const axisY = (m) => [m[4], m[5], m[6]];
export const axisZ = (m) => [m[8], m[9], m[10]];

export function transformPoint(m, p) {
  return [
    m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
    m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
    m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
  ];
}
export function transformDir(m, v) {
  return [
    m[0] * v[0] + m[4] * v[1] + m[8] * v[2],
    m[1] * v[0] + m[5] * v[1] + m[9] * v[2],
    m[2] * v[0] + m[6] * v[1] + m[10] * v[2],
  ];
}

/** Nghịch đảo ma trận cứng (xoay + tịnh tiến): T^-1 = [R^T, -R^T p]. */
export function invRigid(m) {
  const o = identity();
  o[0] = m[0]; o[1] = m[4]; o[2] = m[8];
  o[4] = m[1]; o[5] = m[5]; o[6] = m[9];
  o[8] = m[2]; o[9] = m[6]; o[10] = m[10];
  o[12] = -(o[0] * m[12] + o[4] * m[13] + o[8] * m[14]);
  o[13] = -(o[1] * m[12] + o[5] * m[13] + o[9] * m[14]);
  o[14] = -(o[2] * m[12] + o[6] * m[13] + o[10] * m[14]);
  return o;
}

/** Ghép ma trận cứng từ ma trận xoay 3x3 (mảng 9, theo HÀNG) và vị trí. */
export function fromRP(R, p) {
  return [R[0], R[3], R[6], 0, R[1], R[4], R[7], 0, R[2], R[5], R[8], 0, p[0], p[1], p[2], 1];
}
/** Lấy ma trận xoay 3x3 theo HÀNG từ ma trận 4x4. */
export function rotOf(m) {
  return [m[0], m[4], m[8], m[1], m[5], m[9], m[2], m[6], m[10]];
}

// ---- vector ---------------------------------------------------------------
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mulS = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// ---- ma trận xoay 3x3 (theo hàng, mảng 9) ----------------------------------
export const R3mul = (A, B) => [
  A[0] * B[0] + A[1] * B[3] + A[2] * B[6], A[0] * B[1] + A[1] * B[4] + A[2] * B[7], A[0] * B[2] + A[1] * B[5] + A[2] * B[8],
  A[3] * B[0] + A[4] * B[3] + A[5] * B[6], A[3] * B[1] + A[4] * B[4] + A[5] * B[7], A[3] * B[2] + A[4] * B[5] + A[5] * B[8],
  A[6] * B[0] + A[7] * B[3] + A[8] * B[6], A[6] * B[1] + A[7] * B[4] + A[8] * B[7], A[6] * B[2] + A[7] * B[5] + A[8] * B[8],
];
export const R3T = (A) => [A[0], A[3], A[6], A[1], A[4], A[7], A[2], A[5], A[8]];
export const R3vec = (A, v) => [
  A[0] * v[0] + A[1] * v[1] + A[2] * v[2],
  A[3] * v[0] + A[4] * v[1] + A[5] * v[2],
  A[6] * v[0] + A[7] * v[1] + A[8] * v[2],
];
export const R3x = (a) => { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, c, -s, 0, s, c]; };
export const R3y = (a) => { const c = Math.cos(a), s = Math.sin(a); return [c, 0, s, 0, 1, 0, -s, 0, c]; };
export const R3z = (a) => { const c = Math.cos(a), s = Math.sin(a); return [c, -s, 0, s, c, 0, 0, 0, 1]; };

/** Góc XYZ cố định (roll-pitch-yaw, giáo trình 3.5): R = Rz(rz) Ry(ry) Rx(rx). Độ vào/ra theo radian. */
export function rpyToR(rx, ry, rz) {
  return R3mul(R3z(rz), R3mul(R3y(ry), R3x(rx)));
}
/** Ngược lại: từ R tìm (rx, ry, rz) theo công thức giáo trình (có xử lý ry = ±90°). */
export function rToRpy(R) {
  const r31 = R[6];
  const cy = Math.hypot(R[7], R[8]);
  if (cy > 1e-6) {
    const ry = Math.atan2(-r31, cy);
    return [Math.atan2(R[7], R[8]), ry, Math.atan2(R[3], R[0])];
  }
  // suy biến: ry = ±90°, đặt rx = 0
  const ry = r31 < 0 ? Math.PI / 2 : -Math.PI / 2;
  return [0, ry, Math.atan2(-R[1], R[4])];
}

/** Vector quay (trục*góc) từ ma trận xoay — dùng để nội suy hướng cho MOVL. */
export function rToAxisAngle(R) {
  const tr = R[0] + R[4] + R[8];
  const c = Math.max(-1, Math.min(1, (tr - 1) / 2));
  const ang = Math.acos(c);
  if (ang < 1e-9) return [0, 0, 0];
  if (Math.PI - ang < 1e-6) {
    // góc ~ 180°: lấy trục từ đường chéo
    const xx = Math.sqrt(Math.max(0, (R[0] + 1) / 2));
    const yy = Math.sqrt(Math.max(0, (R[4] + 1) / 2));
    const zz = Math.sqrt(Math.max(0, (R[8] + 1) / 2));
    const ax = [xx, R[1] + R[3] >= 0 ? yy : -yy, R[2] + R[6] >= 0 ? zz : -zz];
    return mulS(norm(ax), ang);
  }
  const k = ang / (2 * Math.sin(ang));
  return [(R[7] - R[5]) * k, (R[2] - R[6]) * k, (R[3] - R[1]) * k];
}
/** Công thức Rodrigues: ma trận xoay từ vector quay. */
export function axisAngleToR(w) {
  const a = len(w);
  if (a < 1e-12) return [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const [x, y, z] = mulS(w, 1 / a);
  const c = Math.cos(a), s = Math.sin(a), t = 1 - c;
  return [
    t * x * x + c, t * x * y - s * z, t * x * z + s * y,
    t * x * y + s * z, t * y * y + c, t * y * z - s * x,
    t * x * z - s * y, t * y * z + s * x, t * z * z + c,
  ];
}

/** Chuẩn hóa góc về (-pi, pi]. */
export function wrapPi(a) {
  a = (a + Math.PI) % (2 * Math.PI);
  if (a < 0) a += 2 * Math.PI;
  return a - Math.PI;
}
/** Đưa góc a về gần góc tham chiếu ref nhất (cộng/trừ k*2pi). */
export function nearAngle(a, ref) {
  return ref + wrapPi(a - ref);
}

export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// ---- camera / chiếu ---------------------------------------------------------
export function perspective(fovy, aspect, near, far) {
  const f = 1 / Math.tan(fovy / 2);
  const nf = 1 / (near - far);
  return [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0];
}

/** lookAt cho hệ z-hướng-lên: tạo ma trận view từ eye nhìn về target. */
export function lookAt(eye, target, up) {
  const f = norm(sub(target, eye));
  const s = norm(cross(f, up));
  const u = cross(s, f);
  return [
    s[0], u[0], -f[0], 0,
    s[1], u[1], -f[1], 0,
    s[2], u[2], -f[2], 0,
    -dot(s, eye), -dot(u, eye), dot(f, eye), 1,
  ];
}
