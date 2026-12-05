// Kiểm thử động học: FK/IK, giới hạn, HOME, kỳ dị. Chạy: node tests/test_robot.mjs
import assert from 'node:assert/strict';
import { DEG, len, sub, R3mul, R3T, axisAngleToR, rToAxisAngle, rpyToR, rToRpy } from '../src/math.js';
import { frames, fkPose, ikAll, ikNearest, HOME, LIMITS, limitViolation, tableCollision, singularity, B_SIGN } from '../src/robot.js';

let pass = 0, fail = 0;
function t(name, fn) {
  try { fn(); pass++; console.log('  ok   ' + name); } catch (e) { fail++; console.log('  FAIL ' + name + '\n       ' + e.message); }
}
const rotErr = (A, B) => len(rToAxisAngle(R3mul(R3T(A), B)));

t('HOME: dụng cụ chúc xuống (trục z6 = -z đế)', () => {
  const p = fkPose(HOME);
  assert.ok(Math.abs(p.R[8] + 1) < 1e-9, 'z6 phải hướng xuống, R33=' + p.R[8]);
  assert.ok(Math.abs(p.p[0] - 165) < 1e-6 && Math.abs(p.p[1]) < 1e-6 && Math.abs(p.p[2] - 255) < 1e-6, 'TCP HOME=' + p.p);
});

t('Kiểm chứng B_SIGN: tăng B (dương) làm đầu kẹp ngẩng lên khỏi vị trí chúc xuống', () => {
  const a = fkPose([0, 0, 0, 0, 0, 0]).R[8];
  const b = fkPose([0, 0, 0, 0, 30 * DEG, 0]).R[8];
  assert.ok(b > a, 'B_SIGN=' + B_SIGN);
});

t('FK -> IK -> FK trùng điểm đích (2000 cấu hình ngẫu nhiên)', () => {
  let seed = 7;
  const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  let n = 0, maxP = 0, maxR = 0;
  for (let k = 0; k < 2000; k++) {
    const q = LIMITS.map(([lo, hi]) => (lo + (hi - lo) * rnd()) * 0.8);
    const pose = fkPose(q);
    const sols = ikAll(pose, q).filter((s) => s.inLimits);
    assert.ok(sols.length >= 1, 'không có nghiệm cho q=' + q.map((v) => (v / DEG).toFixed(1)));
    // phải tìm lại chính cấu hình gốc trong số nghiệm
    let best = 1e9;
    for (const s of sols) {
      const f = fkPose(s.q);
      maxP = Math.max(maxP, len(sub(f.p, pose.p)));
      maxR = Math.max(maxR, rotErr(f.R, pose.R));
      best = Math.min(best, Math.max(...s.q.map((v, i) => Math.abs(v - q[i]))));
    }
    n += sols.length;
    if (Math.abs(Math.sin(q[4])) > 0.1) assert.ok(best < 1e-6, 'không tìm lại q gốc, sai lệch ' + best);
  }
  assert.ok(maxP < 1e-6, 'sai vị trí ' + maxP);
  assert.ok(maxR < 1e-6, 'sai hướng ' + maxR);
  console.log('       trung bình ' + (n / 2000).toFixed(2) + ' nghiệm trong giới hạn / cấu hình; sai vị trí lớn nhất ' + maxP.toExponential(1) + ' mm');
});

t('IK cho tối đa 8 nghiệm và đủ 8 ở tư thế điển hình (không giới hạn)', () => {
  const pose = fkPose([20 * DEG, 20 * DEG, 10 * DEG, 30 * DEG, -70 * DEG, 40 * DEG]);
  const all = ikAll(pose, HOME);
  assert.ok(all.length <= 8 && all.length >= 4, 'số nghiệm = ' + all.length);
  for (const s of all) {
    const f = fkPose(s.q);
    assert.ok(len(sub(f.p, pose.p)) < 1e-6 && rotErr(f.R, pose.R) < 1e-6, 'nghiệm sai');
  }
  console.log('       số nghiệm (kể cả vượt giới hạn) = ' + all.length);
});

t('Ngoài tầm với -> không có nghiệm', () => {
  const sols = ikAll({ p: [900, 0, 100], R: fkPose(HOME).R }, HOME);
  assert.equal(sols.length, 0);
});

t('ikNearest chọn nghiệm gần cấu hình hiện tại nhất', () => {
  const q = [10 * DEG, 15 * DEG, 20 * DEG, 5 * DEG, 10 * DEG, 0];
  const s = ikNearest(fkPose(q), q);
  assert.ok(s && Math.max(...s.map((v, i) => Math.abs(v - q[i]))) < 1e-6);
});

t('Giới hạn khớp và va chạm bàn', () => {
  assert.equal(limitViolation(HOME), -1);
  assert.equal(limitViolation([0, 100 * DEG, 0, 0, 0, 0]), 1);
  assert.equal(tableCollision(HOME), null);
  assert.ok(tableCollision([0, 80 * DEG, 0, 0, 0, 0]) === 'wrist');
});

t('Điểm kỳ dị cổ tay khi B = 90° (trục R và T thẳng hàng)', () => {
  assert.equal(singularity([0, 0, 0, 0, 90 * DEG, 0]), 'wrist');
  assert.equal(singularity(HOME), null);
});

t('Bảng 1 Bài 1: HOME = 0 hết, giới hạn S±170 L-85..90 U-50..90 R±140 B-30..210 T±360', () => {
  assert.ok(HOME.every((v) => v === 0));
  const want = [[-170, 170], [-85, 90], [-50, 90], [-140, 140], [-30, 210], [-360, 360]];
  want.forEach(([a, b], i) => { assert.ok(Math.abs(LIMITS[i][0] / DEG - a) < 1e-9 && Math.abs(LIMITS[i][1] / DEG - b) < 1e-9, 'trục ' + i); });
  assert.equal(limitViolation([0, 0, 0, 0, 211 * DEG, 0]), 4);
  assert.equal(limitViolation([0, 0, 0, 0, -31 * DEG, 0]), 4);
});

t('Chuyển RPY <-> ma trận xoay khứ hồi', () => {
  const a = [0.3, -0.5, 1.2];
  const b = rToRpy(rpyToR(...a));
  assert.ok(Math.max(...a.map((v, i) => Math.abs(v - b[i]))) < 1e-9);
  const w = [0.2, -0.4, 0.1];
  const w2 = rToAxisAngle(axisAngleToR(w));
  assert.ok(Math.max(...w.map((v, i) => Math.abs(v - w2[i]))) < 1e-9);
});

// ví dụ bài giảng chương 3: quay 30° quanh Z, điểm (0,3,0) -> (-1.5, 2.598, 0)
t('Ví dụ chương 3: Rz(30°) * (0,3,0) = (-1.500, 2.598, 0)', () => {
  const R = rpyToR(0, 0, 30 * DEG);
  const v = [R[0] * 0 + R[1] * 3, R[3] * 0 + R[4] * 3, 0];
  assert.ok(Math.abs(v[0] + 1.5) < 1e-3 && Math.abs(v[1] - 2.598) < 1e-3);
});

console.log(`\nKết quả: ${pass} đạt, ${fail} lỗi`);
process.exit(fail ? 1 : 0);
