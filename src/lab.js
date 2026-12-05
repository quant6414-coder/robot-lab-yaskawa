// ============================================================================
// lab.js - Chương trình robot (ngôn ngữ lệnh kiểu INFORM), bộ thông dịch,
// bộ điều khiển (Controller = World + chương trình + FWD/BWD/START/HOLD),
// và API cho lập trình trên máy tính (robot.*, lab.*, sleep, print).
//
// Ngôn ngữ lệnh (mỗi dòng một lệnh):
//   NOP | END
//   MOVJ P001 VJ=50.00       nội suy khớp, VJ = % tốc độ khớp
//   MOVL P002 V=60.00        nội suy đường thẳng, V = mm/s
//   DOUT OT#(n) ON|OFF       ghi ngõ ra
//   WAIT IN#(n)=ON|OFF       chờ ngõ vào (tuỳ chọn T=giây làm thời hạn)
//   TIMER T=giây
//   *LOOP                    nhãn
//   JUMP *LOOP [IF IN#(n)=ON|OFF]
// Điểm Pnnn lưu 6 góc khớp (độ) S,L,U,R,B,T trong phần //POS của file .txt.
// ============================================================================

import { DEG, R3mul, R3T, rpyToR } from './math.js';
import {
  fkPose, ikNearest, ikAll, HOME, poseToArrayDeg, arrayDegToPose, jointDist,
} from './robot.js';
import { World } from './sim.js';
import { MachineController } from './mc.js';
import { YrcClient } from './yrc.js';
import { IoRecorder } from './iochart.js';
import { FaultManager } from './faults.js';
import { LAYOUT, MAX_JOINT_SPEED, JOG, HOME_DEG, IO, OBJ_SIZE } from './config.js';

// ---------------------------------------------------------------------------
// Chương trình
// ---------------------------------------------------------------------------
export const OPS = ['NOP', 'MOVJ', 'MOVL', 'DOUT', 'PULSE', 'WAIT', 'TIMER', 'LABEL', 'JUMP', 'CALL', 'RET', 'END', 'SET', 'ADD'];
const b3 = (n) => 'B' + String(n).padStart(3, '0');
/** Điều kiện IF: { n, on } với IN#(n), hoặc { b, v } với biến byte B###. */
export const condText = (c) => (!c ? '' : c.b != null ? ` IF ${b3(c.b)}=${c.v}` : ` IF IN#(${c.n})=${c.on ? 'ON' : 'OFF'}`);
const condParse = (t) => {
  if (!t) return null;
  let m = /^IF\s+IN#\((\d+)\)\s*=\s*(ON|OFF)$/i.exec(t.trim());
  if (m) return { n: +m[1], on: m[2].toUpperCase() === 'ON' };
  m = /^IF\s+B(\d+)\s*=\s*(\d+)$/i.exec(t.trim());
  if (m) return { b: +m[1], v: +m[2] };
  throw new Error('Điều kiện IF không hợp lệ: ' + t);
};

const f2 = (v) => Number(v).toFixed(2);
const onoff = (b) => (b ? 'ON' : 'OFF');

/** Đổi một dòng lệnh (đối tượng) thành chuỗi hiển thị. */
export function formatLine(l) {
  switch (l.op) {
    case 'NOP': return 'NOP';
    case 'END': return 'END';
    case 'MOVJ': return `MOVJ ${l.p} VJ=${f2(l.vj)}` + (l.pl != null ? ` PL=${l.pl}` : '');
    case 'MOVL': return `MOVL ${l.p} V=${f2(l.v)}` + (l.pl != null ? ` PL=${l.pl}` : '');
    case 'DOUT': return `DOUT OT#(${l.n}) ${onoff(l.on)}`;
    case 'WAIT': return `WAIT IN#(${l.n})=${onoff(l.on)}` + (l.t ? ` T=${f2(l.t)}` : '');
    case 'PULSE': return `PULSE OT#(${l.n}) T=${f2(l.t)}`;
    case 'CALL': return `CALL JOB:${l.job}` + condText(l.cond);
    case 'RET': return 'RET' + condText(l.cond);
    case 'SET': return `SET ${b3(l.b)} ${l.v}`;
    case 'ADD': return `ADD ${b3(l.b)} ${l.v}`;
    case 'TIMER': return `TIMER T=${f2(l.t)}`;
    case 'LABEL': return l.name;
    case 'JUMP': return `JUMP ${l.label}` + condText(l.cond);
    default: return l.op;
  }
}

/** Phân tích một dòng chữ thành lệnh; ném lỗi (Error) nếu sai cú pháp. */
export function parseLine(text) {
  const s = text.replace(/^\s*\d{4}\s+/, '').trim();
  let m;
  if (!s) throw new Error('Dòng trống');
  if (/^NOP$/i.test(s)) return { op: 'NOP' };
  if (/^END$/i.test(s)) return { op: 'END' };
  if ((m = /^MOVJ\s+(P\d+)\s+VJ=([\d.]+)(?:\s+PL=(\d))?$/i.exec(s))) return { op: 'MOVJ', p: m[1].toUpperCase(), vj: +m[2], ...(m[3] != null ? { pl: +m[3] } : {}) };
  if ((m = /^MOVL\s+(P\d+)\s+V=([\d.]+)(?:\s+PL=(\d))?$/i.exec(s))) return { op: 'MOVL', p: m[1].toUpperCase(), v: +m[2], ...(m[3] != null ? { pl: +m[3] } : {}) };
  if ((m = /^PULSE\s+(?:OT#|#OT)\((\d+)\)\s+T=([\d.]+)$/i.exec(s))) return { op: 'PULSE', n: +m[1], t: +m[2] };
  if ((m = /^CALL\s+JOB:\s*([\w-]+)(\s+IF\s+.+)?$/i.exec(s))) return { op: 'CALL', job: m[1].toUpperCase(), cond: condParse(m[2]) };
  if ((m = /^RET(\s+IF\s+.+)?$/i.exec(s))) return { op: 'RET', cond: condParse(m[1]) };
  if ((m = /^(SET|ADD)\s+B(\d+)\s+(\d+)$/i.exec(s))) return { op: m[1].toUpperCase(), b: +m[2], v: +m[3] };
  if ((m = /^DOUT\s+(?:OT#|#OT)\((\d+)\)\s+(ON|OFF)$/i.exec(s))) return { op: 'DOUT', n: +m[1], on: m[2].toUpperCase() === 'ON' };
  if ((m = /^WAIT\s+IN#\((\d+)\)=(ON|OFF)(?:\s+T=([\d.]+))?$/i.exec(s))) {
    return { op: 'WAIT', n: +m[1], on: m[2].toUpperCase() === 'ON', t: m[3] ? +m[3] : 0 };
  }
  if ((m = /^TIMER\s+T=([\d.]+)$/i.exec(s))) return { op: 'TIMER', t: +m[1] };
  if ((m = /^(\*\w+)$/.exec(s))) return { op: 'LABEL', name: m[1] };
  if ((m = /^JUMP\s+(\*\w+)(\s+IF\s+.+)?$/i.exec(s))) return { op: 'JUMP', label: m[1], cond: condParse(m[2]) };
  throw new Error('Không hiểu lệnh: ' + s);
}

export class Program {
  constructor(name = 'JOB01') {
    this.name = name;
    this.points = {};   // 'P001' -> [S,L,U,R,B,T] độ
    this.lines = [{ op: 'NOP' }, { op: 'END' }];
  }
  nextPointName() {
    let n = 1;
    while (this.points['P' + String(n).padStart(3, '0')]) n++;
    return 'P' + String(n).padStart(3, '0');
  }
  /** Xuất ra văn bản .txt (//NAME, //POS, //INST). */
  serialize() {
    const out = ['//NAME ' + this.name, '//POS'];
    for (const k of Object.keys(this.points).sort()) out.push(`${k}=${this.points[k].map(f2).join(',')}`);
    out.push('//INST');
    this.lines.forEach((l, i) => out.push(String(i).padStart(4, '0') + ' ' + formatLine(l)));
    return out.join('\n') + '\n';
  }
  static parse(text) {
    const p = new Program('');
    p.lines = [];
    let sec = '';
    const errs = [];
    text.split(/\r?\n/).forEach((raw, ln) => {
      const s = raw.trim();
      if (!s) return;
      if (s.startsWith('//NAME')) { p.name = s.slice(6).trim() || 'JOB01'; return; }
      if (s.startsWith('//POS')) { sec = 'pos'; return; }
      if (s.startsWith('//INST')) { sec = 'inst'; return; }
      if (s.startsWith('//')) return;
      if (sec === 'pos') {
        const m = /^(P\d+)=(.+)$/i.exec(s);
        if (m) {
          const v = m[2].split(',').map(Number);
          if (v.length === 6 && v.every(Number.isFinite)) p.points[m[1].toUpperCase()] = v;
          else errs.push(`Dòng ${ln + 1}: điểm sai định dạng`);
        }
      } else if (sec === 'inst') {
        try { p.lines.push(parseLine(s)); } catch (e) { errs.push(`Dòng ${ln + 1}: ${e.message}`); }
      }
    });
    if (!p.lines.length) p.lines = [{ op: 'NOP' }, { op: 'END' }];
    if (errs.length) throw new Error(errs.join('\n'));
    return p;
  }
  clone() { return Program.parse(this.serialize()); }
}

// ---------------------------------------------------------------------------
// Chương trình mẫu (tạo bằng IK, không gõ tay các góc)
// ---------------------------------------------------------------------------
const R_DOWN = fkPose(HOME).R;

/** Điểm khớp (độ) để TCP tới (x,y,z) với dụng cụ chúc xuống. */
export function pointAt(x, y, z, qRef = HOME) {
  const q = ikNearest({ p: [x, y, z], R: R_DOWN }, qRef);
  if (!q) throw new Error(`Điểm (${x},${y},${z}) ngoài tầm với`);
  return q.map((v) => v / DEG);
}

const withPts = (name, pts, lines) => {
  const p = new Program(name);
  p.points = pts;
  p.lines = lines;
  return p;
};


// ---------------------------------------------------------------------------
// Bài 1 (Yêu cầu 2.1, 2.2): bộ job gắp-thả trên palette (A1 A2 A3 -> B, C)
// ---------------------------------------------------------------------------
const PAL = LAYOUT.palette;
const CONTACT_Z = PAL.h + OBJ_SIZE;   // mặt nam châm chạm mặt trên vật đặt trên palette
const ABOVE = 50;                     // điểm trung gian cách điểm tiếp xúc khoảng 50 mm (Hình 13)

/**
 * Bảng biến vị trí P000..P014 theo Hình 13 (Bài 1):
 *  P000 HOME; P001/P002 trên / tiếp xúc A1; P003/P004 A2; P005/P006 A3;
 *  P007 trên B, P008..P010 xếp chồng 1..3 vật ở B; P011 trên C, P012..P014 xếp chồng ở C.
 */
export function lab1Points() {
  const c = PAL.cells, P = {}, k = (n) => 'P' + String(n).padStart(3, '0');
  P[k(0)] = HOME_DEG.slice();
  ['A1', 'A2', 'A3'].forEach((cell, i) => {
    const [x, y] = c[cell];
    P[k(1 + 2 * i)] = pointAt(x, y, CONTACT_Z + ABOVE);
    P[k(2 + 2 * i)] = pointAt(x, y, CONTACT_Z);
  });
  [['B', 7], ['C', 11]].forEach(([cell, n0]) => {
    const [x, y] = c[cell];
    for (let j = 0; j < 3; j++) P[k(n0 + 1 + j)] = pointAt(x, y, CONTACT_Z + j * OBJ_SIZE);
    P[k(n0)] = pointAt(x, y, CONTACT_Z + 2 * OBJ_SIZE + ABOVE);
  });
  return P;
}

const J = (name, lines) => { const p = new Program(name); p.lines = [{ op: 'NOP' }, ...lines, { op: 'END' }]; return p; };
const mj = (p, vj, pl) => ({ op: 'MOVJ', p, vj, ...(pl != null ? { pl } : {}) });
const pn = (n) => 'P' + String(n).padStart(3, '0');

/** Job gắp vật ở A1/A2/A3 đúng mẫu PICK-A1 của tài liệu (P000 → trên → tiếp xúc PL=0 → OT#1 ON → trên). */
export function pickJob(cell) {
  const i = ['A1', 'A2', 'A3'].indexOf(cell), up = pn(1 + 2 * i), at = pn(2 + 2 * i);
  return J('PICK-' + cell, [mj('P000', 10), mj(up, 10), mj(at, 5, 0), { op: 'DOUT', n: 1, on: true }, mj(up, 10)]);
}
/** Job thả vật đúng mẫu PLACE-B của tài liệu; layer 1..3 chọn P008/P009/P010 (hoặc P012..P014 ở C). */
export function placeJob(cell, layer = 1, name) {
  const n0 = cell === 'B' ? 7 : 11;
  return J(name || 'PLACE-' + cell + (layer > 1 ? layer : ''), [mj('P000', 10), mj(pn(n0), 10), mj(pn(n0 + layer), 5, 0), { op: 'DOUT', n: 1, on: false }, mj(pn(n0), 5)]);
}

/**
 * Bộ job của Bài 1.
 *  'a21'  : Yêu cầu 2.1 - chép nguyên văn MAIN, PICK-A1, PLACE-B của tài liệu.
 *  'a22a' / 'a22b' : lời giải tham khảo Yêu cầu 2.2 (tài liệu không có mẫu): dùng biến B000/B004 đếm số vật đã xếp ở B/C
 *                    và B001..B003 nhớ vật đã gắp, vì công tắc được bật theo thứ tự ngẫu nhiên.
 * Trả về { jobs, main, points }.
 */
export function sampleLab1(kind = 'a21') {
  const points = lab1Points();
  if (kind === 'a21') {
    return { main: 'MAIN', points, jobs: [J('MAIN', [{ op: 'CALL', job: 'PICK-A1', cond: null }, { op: 'CALL', job: 'PLACE-B', cond: null }]), pickJob('A1'), placeJob('B')] };
  }
  const jobs = [pickJob('A1'), pickJob('A2'), pickJob('A3')];
  const cnt = { B: 0, C: 4 }, lamp = { B: 5, C: 6 };
  const cells = kind === 'a22b' ? ['B', 'C'] : ['B'];
  for (const c of cells) {
    for (let L = 1; L <= 3; L++) jobs.push(placeJob(c, L, `PLACE-${c}${L}`));
    // PLACE-B / PLACE-C: chọn tầng theo số vật đã xếp, rồi xung 1 s ra đèn (Q4 = OT#5, Q5 = OT#6)
    jobs.push(J('PLACE-' + c, [
      ...[1, 2, 3].map((L) => ({ op: 'CALL', job: `PLACE-${c}${L}`, cond: { b: cnt[c], v: L - 1 } })),
      { op: 'ADD', b: cnt[c], v: 1 },
      { op: 'PULSE', n: lamp[c], t: 1 },
    ]));
  }
  // DO-Ax: gắp Ax một lần duy nhất (B00x nhớ đã gắp), rồi thả vào B (hoặc C khi I7 = IN#8 ON)
  ['A1', 'A2', 'A3'].forEach((a, i) => {
    const place = kind === 'a22b'
      ? [{ op: 'CALL', job: 'PLACE-C', cond: { n: 8, on: true } }, { op: 'CALL', job: 'PLACE-B', cond: { n: 8, on: false } }]
      : [{ op: 'CALL', job: 'PLACE-B', cond: null }];
    jobs.push(J('DO-' + a, [{ op: 'RET', cond: { b: i + 1, v: 1 } }, { op: 'CALL', job: 'PICK-' + a, cond: null }, { op: 'SET', b: i + 1, v: 1 }, ...place]));
  });
  const main = J('MAIN', [
    { op: 'SET', b: 0, v: 0 }, { op: 'SET', b: 4, v: 0 }, { op: 'SET', b: 1, v: 0 }, { op: 'SET', b: 2, v: 0 }, { op: 'SET', b: 3, v: 0 },
    { op: 'LABEL', name: '*L' },
    { op: 'CALL', job: 'DO-A1', cond: { n: 5, on: true } },
    { op: 'CALL', job: 'DO-A2', cond: { n: 6, on: true } },
    { op: 'CALL', job: 'DO-A3', cond: { n: 7, on: true } },
    { op: 'TIMER', t: 0.1 },
    { op: 'JUMP', label: '*L', cond: { b: 1, v: 0 } }, { op: 'JUMP', label: '*L', cond: { b: 2, v: 0 } }, { op: 'JUMP', label: '*L', cond: { b: 3, v: 0 } },
    { op: 'MOVJ', p: 'P000', vj: 10 },
  ]);
  return { main: 'MAIN', points, jobs: [main, ...jobs] };
}

/** Điểm P000..P005 của Bài 2 (Yêu cầu 1.2): gắp ở cuối băng tải, thả lên mâm xoay. */
export function lab2Points() {
  const C = LAYOUT.conveyor, T = LAYOUT.turntable;
  const pick = [C.endX, C.cy, C.beltTop + OBJ_SIZE], drop = [T.drop[0], T.drop[1], T.h + OBJ_SIZE];
  return {
    P000: HOME_DEG.slice(),
    P001: pointAt(pick[0], pick[1], pick[2] + 50), P002: pointAt(...pick),
    P003: pointAt(120, 0, 230),
    P004: pointAt(drop[0], drop[1], drop[2] + 50), P005: pointAt(...drop),
  };
}
/** Job Bài 2 theo đúng 5 bước của Yêu cầu 1.2 (tài liệu không có mẫu lệnh: đây là lời giải tham khảo). */
export function sampleLab2Robot() {
  return J('BAI2', [
    { op: 'LABEL', name: '*L1' },
    mj('P000', 25),
    { op: 'WAIT', n: 1, on: true, t: 0 }, { op: 'WAIT', n: 2, on: false, t: 0 },
    mj('P001', 25), mj('P002', 10, 0), { op: 'DOUT', n: 1, on: true }, mj('P001', 25),
    mj('P003', 25),
    mj('P004', 25), mj('P005', 10, 0), { op: 'DOUT', n: 1, on: false },
    mj('P003', 25),
    { op: 'PULSE', n: 3, t: 0.1 },
    { op: 'JUMP', label: '*L1', cond: null },
  ]);
}
/** Bộ job mẫu Bài 2 (một job BAI2). */
export const sampleLab2Jobs = () => ({ main: 'BAI2', jobs: [sampleLab2Robot()], points: lab2Points() });

/** Chương trình mẫu Bài 2 (cũ): gắp vật ở ô 1 của khay thả vào thùng chung. */
export function sampleProgram2() {
  const pts = {
    P000: HOME_DEG.slice(),
    P001: pointAt(230, -32, 230),
    P002: pointAt(230, -32, LAYOUT.tray.h + OBJ_SIZE),
    P003: pointAt(0, 250, 230),
    P004: pointAt(0, 250, 135),   // thả từ trên miệng thùng (vật có thể chồng lên nhau)
  };
  return withPts('BAI2', pts, [
    { op: 'NOP' },
    { op: 'MOVJ', p: 'P001', vj: 50 },
    { op: 'MOVL', p: 'P002', v: 60 },
    { op: 'DOUT', n: 1, on: true },
    { op: 'TIMER', t: 0.5 },
    { op: 'MOVL', p: 'P001', v: 60 },
    { op: 'MOVJ', p: 'P003', vj: 50 },
    { op: 'MOVL', p: 'P004', v: 60 },
    { op: 'DOUT', n: 1, on: false },
    { op: 'TIMER', t: 0.5 },
    { op: 'MOVL', p: 'P003', v: 60 },
    { op: 'MOVJ', p: 'P000', vj: 50 },
    { op: 'END' },
  ]);
}

/** Chương trình mẫu Bài 3: băng tải + cảm biến, lặp tới khi IN#3 bật. */
export function sampleProgram3() {
  const pts = {
    P000: HOME_DEG.slice(),
    P001: pointAt(150, -250, 150),
    P002: pointAt(150, -250, LAYOUT.conveyor.beltTop + OBJ_SIZE),
    P003: pointAt(0, 250, 230),
    P004: pointAt(0, 250, 135),   // thả từ trên miệng thùng (vật có thể chồng lên nhau)
  };
  return withPts('BAI3', pts, [
    { op: 'NOP' },
    { op: 'MOVJ', p: 'P000', vj: 50 },
    { op: 'LABEL', name: '*LOOP' },
    { op: 'DOUT', n: 2, on: true },
    { op: 'WAIT', n: 1, on: true, t: 0 },
    { op: 'DOUT', n: 2, on: false },
    { op: 'MOVJ', p: 'P001', vj: 50 },
    { op: 'MOVL', p: 'P002', v: 60 },
    { op: 'DOUT', n: 1, on: true },
    { op: 'TIMER', t: 0.5 },
    { op: 'MOVL', p: 'P001', v: 60 },
    { op: 'MOVJ', p: 'P003', vj: 50 },
    { op: 'MOVL', p: 'P004', v: 60 },
    { op: 'DOUT', n: 1, on: false },
    { op: 'TIMER', t: 0.5 },
    { op: 'MOVL', p: 'P003', v: 60 },
    { op: 'JUMP', label: '*LOOP', cond: { n: 3, on: false } },
    { op: 'MOVJ', p: 'P000', vj: 50 },
    { op: 'END' },
  ]);
}

/** Mã JavaScript mẫu Bài 4 (hiển thị trong thẻ Lập trình PC). */
export const SAMPLE_PC_CODE = `// Bài 4: phân loại 4 vật theo màu bằng camera 3D
// Đổi hệ camera -> hệ đế robot: p_đế = R * p_cam + t
const R = lab.camera.R;   // ma trận xoay 3x3
const t = lab.camera.t;   // vị trí camera trong hệ đế (mm)
const toBase = (o) => [
  R[0][0] * o.x + R[0][1] * o.y + R[0][2] * o.z + t[0],
  R[1][0] * o.x + R[1][1] * o.y + R[1][2] * o.z + t[1],
  R[2][0] * o.x + R[2][1] * o.y + R[2][2] * o.z + t[2],
];
const bins = { red: [-106, 227], green: [-192, 161], blue: [-241, 65] };
const rpy = robot.pose().slice(3);          // giữ hướng dụng cụ chúc xuống
const at = (x, y, z) => robot.ik([x, y, z, ...rpy]);

robot.servo(true);
await robot.home();
const objs = lab.camera.snap();
print('Camera thấy', objs.length, 'vật');
for (const o of objs) {
  const [x, y, top] = toBase(o);           // z camera = độ sâu tới MẶT TRÊN của vật
  print('Hút', o.color, o.shape, 'tại', x.toFixed(0), y.toFixed(0));
  await robot.moveL([x, y, 220]);          // đi ở độ cao an toàn (trên thanh trượt)
  await robot.moveL([x, y, top]);          // mặt nam châm chạm mặt trên vật
  lab.out(1, true);                        // OT#1 = nam châm
  await sleep(0.3);
  await robot.moveL([x, y, 220]);          // lên cao để đi qua trên thanh trượt
  const [bx, by] = bins[o.color];
  await robot.moveL([bx, by, 220]);        // đi thẳng ở độ cao an toàn
  await robot.moveL([bx, by, 90]);
  lab.out(1, false);
  await sleep(0.5);
  await robot.moveL([bx, by, 220]);
}
await robot.home();
print('Kết quả:', JSON.stringify(lab.score()));
`;

// ---------------------------------------------------------------------------
// Bộ điều khiển
// ---------------------------------------------------------------------------
export class Controller {
  constructor() {
    this.world = new World();
    this.mc = new MachineController(this.world, this);
    this.world.mc = this.mc; this.world.ctl = this;
    this.yrc = new YrcClient(this);
    this.recorder = new IoRecorder(this);
    this.faults = new FaultManager(this);
    this.program = new Program('JOB01');
    this.jobs = { JOB01: this.program };   // các job đang có (tên -> Program)
    this.pvar = {};             // biến vị trí P000..P127 dùng chung cho mọi job (Bài 1, Hình 13)
    this.pvType = {};           // kiểu dữ liệu của biến vị trí ('ROBOT')
    this.bvar = new Array(100).fill(0);   // biến byte B000..B099 (SET, ADD, IF B###=n)
    this.main = this.program;               // job chính đang chạy
    this.pulses = [];                       // xung PULSE đang chờ tắt
    this.cursor = 0;
    this.run = { state: 'idle', pc: 0, wait: null, timer: 0, error: null };
    this.step_ = null;          // thao tác FWD/BWD đang diễn ra
    this.waiters = [];          // các lời hứa của script PC
    this.scriptRunning = false;
    this.scriptToken = 0;
    this.printHandler = null;
  }

  get w() { return this.world; }

  /** Tiến mô phỏng một bước dt. */
  step(dt) {
    this.world.step(dt);
    this.mc.step(dt);
    this._pulseStep(dt);
    this._interp(dt);
    this._stepOp();
    this._waiters();
    this.recorder.sample(dt);
    this.faults.update(dt);
  }
  advance(sec, dt = 1 / 120) {
    let t = 0;
    while (t < sec - 1e-9) { const d = Math.min(dt, sec - t); this.step(d); t += d; }
  }

  // ---- đặt lại ------------------------------------------------------------
  resetAll() {
    this.stopScript();
    this.world.reset();
    this.mc.reset();
    this.yrc.reset();
    this.recorder.clear();
    this.faults.clearAll();
    this.run = { state: 'idle', pc: 0, wait: null, timer: 0, error: null };
    this.step_ = null;
    this.pulses = [];
    this.testStack = [];
    this.bvar.fill(0);
    this.program = this.main;
  }

  /** Chép các điểm của job vào biến vị trí dùng chung (khi nạp mẫu hoặc mở tệp). */
  _mergePoints(p) {
    for (const [k, v] of Object.entries(p.points || {})) { this.pvar[k] = v.slice(); this.pvType[k] = 'ROBOT'; }
  }
  /** Ghi tư thế hiện tại vào biến vị trí (Position Variable → MODIFY → ENTER). */
  setPvar(name, q) { this.pvar[name] = q.slice(); this.pvType[name] = 'ROBOT'; this.world.flag('pvar.set'); this.world.flag('pvar.set.' + name); }
  pointOf(name) { return this.pvar[name] || (this.program.points || {})[name] || null; }

  setProgram(p) {
    this._mergePoints(p);
    this.program = p;
    this.main = p;
    this.jobs[p.name] = p;
    this.cursor = 0;
    this.run = { state: 'idle', pc: 0, wait: null, timer: 0, error: null };
  }

  /** Nạp một bộ job mẫu { jobs, main }; thay thế mọi job hiện có. */
  loadJobSet(set) {
    this.stopScript();
    this.jobs = {};
    for (const p of set.jobs) { this.jobs[p.name] = p; this._mergePoints(p); }
    if (set.points) for (const [k, v] of Object.entries(set.points)) { this.pvar[k] = v.slice(); this.pvType[k] = 'ROBOT'; }
    this.program = this.jobs[set.main];
    this.main = this.program;
    this.cursor = 0;
    this.run = { state: 'idle', pc: 0, wait: null, timer: 0, error: null };
    this.world.flag('jobset.loaded');
  }

  /** Tên job hợp lệ: chữ hoa, số, gạch ngang, gạch dưới. */
  static jobName(n) { return String(n || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, ''); }
  /** Tạo job mới và chọn nó để dạy. */
  newJob(name) {
    const n = Controller.jobName(name);
    if (!n) return null;
    if (!this.jobs[n]) { this.jobs[n] = new Program(n); this.world.flag('job.new'); }
    return this.selectJob(n);
  }
  /** Chọn job để xem/dạy (không đổi trong lúc chạy). */
  selectJob(name) {
    const n = Controller.jobName(name);
    if (!this.jobs[n]) return null;
    if (this.run.state === 'running' || this.run.state === 'paused') { this.world.msg('Đang chạy, chưa đổi job được.', 'warn'); return null; }
    this.program = this.jobs[n];
    this.main = this.program;
    this.testStack = [];
    this.cursor = 0;
    this.run = { state: 'idle', pc: 0, wait: null, timer: 0, error: null };
    this.world.flag('job.select');
    return this.program;
  }
  jobNames() { return Object.keys(this.jobs); }

  /** Điều kiện IF của CALL / JUMP / RET (không có điều kiện thì đúng). */
  condOk(c) {
    if (!c) return true;
    if (c.b != null) return (this.bvar[c.b] | 0) === c.v;
    return this.world.getIn(c.n) === c.on;
  }

  _pulseStep(dt) {
    if (!this.pulses.length) return;
    for (const p of this.pulses) p.left -= dt;
    const done = this.pulses.filter((p) => p.left <= 1e-9);
    this.pulses = this.pulses.filter((p) => p.left > 1e-9);
    for (const p of done) { this.world.setOut(p.n, false); this.world.flag('pulse.end'); }
  }

  // ---- chạy tự động (PLAY) --------------------------------------------------
  /** Nút START. Cần chế độ PLAY và servo bật. */
  start(remote = false) {
    const w = this.world;
    if (w.estop) { w.msg('Đang dừng khẩn.', 'warn'); return false; }
    if (w.mode === 'remote' && !remote) { w.msg('Đang ở REMOTE: lệnh chạy job phải gửi từ bên ngoài (Machine Controller hoặc máy tính).', 'warn'); return false; }
    if (w.mode !== 'play' && !(remote && w.mode === 'remote')) { w.msg('START chỉ dùng ở chế độ PLAY (gạt khóa sang PLAY).', 'warn'); return false; }
    if (w.servo !== 'on') { w.msg('Chưa bật servo: bấm SERVO ON READY.', 'warn'); return false; }
    if (this.run.state === 'paused' || w.hold) {
      w.hold = false;
      this.run.state = 'running';
      w.flag('start.resume');
      w.msg('Chạy tiếp.');
      return true;
    }
    if (!this.program.lines.some((l) => l.op !== 'NOP' && l.op !== 'END')) {
      w.msg('Chương trình chưa có lệnh nào (chỉ có NOP và END). Gạt sang TEACH, dạy điểm rồi quay lại PLAY.', 'warn');
      return false;
    }
    // START chạy job chính từ dòng con trỏ (sau lỗi / alarm người dùng chọn dòng bắt đầu; mặc định dòng đầu)
    const fromCursor = this.program === this.main ? Math.min(this.cursor, this.program.lines.length - 1) : 0;
    this.program = this.main;
    this.run = { state: 'running', pc: fromCursor, wait: null, timer: 0, error: null, stack: [] };
    w.flag('program.start');
    w.msg('Chạy chương trình ' + this.program.name + '.');
    return true;
  }
  /** Chạy thử (Bài 1, 4.2 Bước 3): giữ INTERLOCK + TEST START ở TEACH; buông là dừng. */
  testRun(down) {
    const w = this.world, r = this.run;
    if (!down) {
      if (r.test && (r.state === 'running')) { r.state = 'idle'; w.stopMotion(); w.msg('Buông TEST START: dừng chạy thử.'); }
      return false;
    }
    if (w.mode !== 'teach') { w.msg('Chạy thử (TEST START) dùng ở chế độ TEACH.', 'warn'); return false; }
    if (w.servo !== 'on' || !w.enable) { w.msg('Bật servo và giữ ENABLE trước khi chạy thử.', 'warn'); return false; }
    if (r.state === 'running') return false;
    this.main = this.program;
    const resume = r.test && r.state === 'idle' && r.pc > 0 && r.testProg === this.program && r.stack;
    if (!resume) this.run = { state: 'running', pc: this.cursor || 0, wait: null, timer: 0, error: null, stack: [], test: true, testProg: this.program };
    else { r.state = 'running'; if (r.wait === 'motion') r.wait = null; }
    w.flag('test.start');
    return true;
  }

  /** Nút HOLD: dừng tạm thời (chuyển động và chương trình). */
  holdButton() {
    const w = this.world;
    if (this.run.state === 'running') {
      w.hold = true;
      this.run.state = 'paused';
      w.flag('hold');
      w.msg('HOLD: tạm dừng. Bấm START để chạy tiếp.', 'warn');
    } else {
      w.flag('hold.idle');
    }
  }
  stopProgram() {
    this.run.state = 'idle';
    this.program = this.main;
    this.world.hold = false;
    this.world.stopMotion();
  }

  _fail(text) {
    const inMain = this.program === this.main;
    this.cursor = inMain ? this.run.pc : 0;
    this.program = this.main;
    this.run.state = 'error';
    this.run.error = text;
    this.world.stopMotion();
    this.world.alarm = 'PROGRAM';
    this.world.msg('LỖI chương trình: ' + text, 'error');
    this.world.flag('program.error');
  }

  _interp(dt) {
    const r = this.run, w = this.world;
    if (r.state !== 'running') return;
    if (r.test && !w.estop && (w.servo !== 'on' || w.mode !== 'teach')) { r.state = 'idle'; w.stopMotion(); w.msg('Ngừng chạy thử (nhả ENABLE hoặc đổi chế độ).', 'warn'); return; }
    if (w.estop || w.servo !== 'on') { this._fail(w.alarmCode ? `Dừng do ALARM ${w.alarmCode} ${w.alarm}. RESET, bật servo, chạy tay lùi ra rồi START lại.` : 'Servo tắt hoặc dừng khẩn khi đang chạy.'); return; }
    let guard = 0;
    while (r.state === 'running') {
      if (++guard > 400) { this._fail('Vòng lặp không có điểm chờ (thêm TIMER hoặc WAIT).'); return; }
      if (r.wait === 'motion') {
        if (w.motion) return;
        r.wait = null; r.pc++; continue;
      }
      if (r.wait === 'timer') {
        r.timer -= dt; dt = 0;
        if (r.timer > 0) return;
        r.wait = null; r.pc++; continue;
      }
      if (r.wait && r.wait.kind === 'wait') {
        r.wait.elapsed += dt; dt = 0;
        if (w.getIn(r.wait.n) === r.wait.on) { r.wait = null; r.pc++; continue; }
        if (r.wait.t && r.wait.elapsed >= r.wait.t) { r.wait = null; r.pc++; continue; }
        return;
      }
      const l = this.program.lines[r.pc];
      if (!l) { if (this._ret()) continue; this._finish(); return; }
      this.cursor = r.pc;
      switch (l.op) {
        case 'NOP': case 'LABEL': r.pc++; break;
        case 'END': if (this._ret()) break; this._finish(); return;
        case 'RET': {
          if (!this.condOk(l.cond)) { r.pc++; break; }
          if (!this._ret()) { this._finish(); return; }
          break;
        }
        case 'CALL': {
          if (!this.condOk(l.cond)) { r.pc++; break; }
          const target = this.jobs[l.job];
          if (!target) { this._fail('Không có job ' + l.job + ' (tạo job này trước).'); return; }
          if ((r.stack || (r.stack = [])).length >= 8) { this._fail('CALL lồng quá sâu (tối đa 8 tầng).'); return; }
          r.stack.push({ prog: this.program, pc: r.pc + 1 });
          this.program = target; r.pc = 0;
          w.flag('call.job'); w.flag('call.' + l.job);
          break;
        }
        case 'PULSE': {
          w.setOut(l.n, true);
          this.pulses = this.pulses.filter((p) => p.n !== l.n);
          this.pulses.push({ n: l.n, left: Math.max(0.02, l.t) });
          w.flag('pulse.start');
          r.pc++; break;
        }
        case 'MOVJ': case 'MOVL': {
          const res = this._startMove(l, null);
          if (!res.ok) { this._fail(res.error); return; }
          r.wait = 'motion';
          return;
        }
        case 'DOUT': w.setOut(l.n, l.on); r.pc++; break;
        case 'SET': this.bvar[l.b] = l.v & 255; r.pc++; break;
        case 'ADD': this.bvar[l.b] = (this.bvar[l.b] + l.v) & 255; r.pc++; break;
        case 'TIMER': r.wait = 'timer'; r.timer = l.t; break;
        case 'WAIT': r.wait = { kind: 'wait', n: l.n, on: l.on, t: l.t, elapsed: 0 }; break;
        case 'JUMP': {
          const ok = this.condOk(l.cond);
          if (ok) {
            const idx = this.program.lines.findIndex((x) => x.op === 'LABEL' && x.name === l.label);
            if (idx < 0) { this._fail('Không có nhãn ' + l.label); return; }
            r.pc = idx;
            w.flag('jump.taken');
          } else r.pc++;
          break;
        }
        default: r.pc++;
      }
    }
  }

  /** Quay về job gọi (RET/END trong job con). false nếu đang ở job chính. */
  _ret() {
    const r = this.run;
    if (!r.stack || !r.stack.length) return false;
    const f = r.stack.pop();
    this.program = f.prog; r.pc = f.pc;
    this.world.flag('ret.job');
    return true;
  }
  _finish() {
    const r = this.run, w = this.world;
    r.state = 'done';
    this.program = this.main;
    this.cursor = 0;
    if (r.test) { w.flag('test.done'); w.msg('Chạy thử xong (END).'); return; }
    w.flag('program.done');
    w.msg('Chương trình kết thúc (END).');
  }

  /** Bắt đầu chuyển động của một dòng MOVJ/MOVL. override: { speedDeg, speedMm } cho chạy từng dòng. */
  _startMove(l, override) {
    const q = this.pointOf(l.p);
    if (!q) return { ok: false, error: 'Biến vị trí ' + l.p + ' chưa có dữ liệu (dạy điểm ở VARIABLE → Position Variable).' };
    const qT = q.map((v) => v * DEG);
    const teach = this.world.mode === 'teach';   // TEACH: giới hạn tốc độ như máy thật (≤ 250 mm/s, MOVJ ≤ 25 %)
    if (l.op === 'MOVJ') {
      let speed = override ? override.speedDeg : MAX_JOINT_SPEED * (l.vj / 100);
      if (teach) speed = Math.min(speed, MAX_JOINT_SPEED * 0.25);
      return this.world.startMoveJ(qT, speed);
    }
    let speed = override ? override.speedMm : l.v;
    if (teach) speed = Math.min(speed, 250);
    return this.world.startMoveL(fkPose(qT), speed);
  }

  // ---- chạy từng dòng trong TEACH (FWD / BWD) ----------------------------------
  /** down=true khi bấm FWD/BWD, false khi nhả. */
  fwd(down) { this._fwdbwd(down, +1); }
  bwd(down) { this._fwdbwd(down, -1); }

  _fwdbwd(down, dir) {
    const w = this.world;
    if (!down) {
      if (this.step_) { w.stopMotion(); this.step_ = null; }
      return;
    }
    if (w.mode !== 'teach') { w.msg('FWD/BWD dùng ở chế độ TEACH.', 'warn'); return; }
    if (w.servo !== 'on' || !w.enable) { w.msg('Bật servo và giữ ENABLE (Space) trước.', 'warn'); return; }
    if (this.step_ || w.motion) return;
    const lines = this.program.lines;
    let i = this.cursor;
    if (dir < 0) {
      // BWD: lùi tới dòng MOV trước dòng hiện tại
      let j = i - 1;
      while (j >= 0 && lines[j].op !== 'MOVJ' && lines[j].op !== 'MOVL') j--;
      if (j < 0) { w.msg('Không còn điểm phía trước.', 'warn'); return; }
      i = j;
      this.cursor = i;
    }
    const l = lines[i];
    if (!l) return;
    const lvl = w.speedLevel;
    const ov = { speedDeg: JOG.jointDegPerSec[lvl] * (w.boost ? JOG.boostFactor : 1), speedMm: JOG.cartMmPerSec[lvl] * (w.boost ? JOG.boostFactor : 1) };
    if (l.op === 'MOVJ' || l.op === 'MOVL') {
      const res = this._startMove(l, ov);
      if (!res.ok) { w.msg('Không chạy được: ' + res.error, 'error'); return; }
      this.step_ = { dir, index: i };
    } else {
      // lệnh không chuyển động: thực hiện ngay rồi sang dòng kế (giả định đơn giản hóa)
      if (l.op === 'DOUT') w.setOut(l.n, l.on);
      if (l.op === 'SET') this.bvar[l.b] = l.v & 255;
      if (l.op === 'ADD') this.bvar[l.b] = (this.bvar[l.b] + l.v) & 255;
      if (l.op === 'PULSE') { w.setOut(l.n, true); this.pulses = this.pulses.filter((p) => p.n !== l.n); this.pulses.push({ n: l.n, left: Math.max(0.02, l.t) }); }
      const condOk = this.condOk(l.cond);
      if (l.op === 'CALL' && condOk) {
        const target = this.jobs[l.job];
        if (!target) { w.msg('Không có job ' + l.job + ' (tạo job này trước).', 'error'); return; }
        (this.testStack || (this.testStack = [])).push({ prog: this.program, cursor: this.cursor + 1 });
        this.program = target; this.cursor = 0;
        w.flag('call.job'); w.flag('fwd');
        return;
      }
      if ((l.op === 'END' || (l.op === 'RET' && condOk)) && this.testStack && this.testStack.length) {
        const f = this.testStack.pop();
        this.program = f.prog; this.cursor = Math.min(f.cursor, f.prog.lines.length - 1);
        w.flag('ret.job'); w.flag('fwd');
        return;
      }
      if (l.op === 'JUMP') {
        const ok = this.condOk(l.cond);
        const idx = this.program.lines.findIndex((x) => x.op === 'LABEL' && x.name === l.label);
        if (ok && idx >= 0) { this.cursor = idx; return; }
      }
      if (dir > 0 && this.cursor < lines.length - 1) this.cursor++;
    }
    w.flag(dir > 0 ? 'fwd' : 'bwd'); if (dir > 0 && l && (l.op === 'MOVJ' || l.op === 'MOVL')) w.flag('fwd.mov.' + w.speedName);
  }

  _stepOp() {
    if (this._homing && !this.world.motion && this.world.q.every((q) => Math.abs(q) < 0.05 * DEG)) { this._homing = false; this.world.flag('workhome.reached'); }
    if (!this.step_) return;
    if (!this.world.motion) {
      const s = this.step_;
      this.step_ = null;
      if (s.dir > 0 && this.cursor < this.program.lines.length - 1) this.cursor = s.index + 1;
      this.world.flag('step.done');
    }
  }

  /** Position Variable: giữ FWD để đi tới điểm đã lưu (servo bật, giữ ENABLE). */
  goPvar(down, name) {
    const w = this.world;
    if (!down) { if (this._pvGo) { w.stopMotion(); this._pvGo = false; } return; }
    if (w.mode !== 'teach') { w.msg('FWD dùng ở chế độ TEACH.', 'warn'); return; }
    if (w.servo !== 'on' || !w.enable) { w.msg('Bật servo và giữ ENABLE trước.', 'warn'); return; }
    const q = this.pvar[name];
    if (!q) { w.msg(name + ' chưa có dữ liệu.', 'warn'); return; }
    if (w.motion) return;
    const lvl = w.speedLevel;
    const res = w.startMoveJ(q.map((v) => v * DEG), JOG.jointDegPerSec[lvl] * (w.boost ? JOG.boostFactor : 1));
    if (res.ok) { this._pvGo = true; w.flag('pvar.fwd'); } else w.msg(res.error, 'error');
  }

  /** Chạy về HOME (màn hình HOME, giữ FWD). down=true khi bấm. */
  goHome(down) {
    const w = this.world;
    if (!down) { if (this._homing) { w.stopMotion(); this._homing = false; } return; }
    if (w.servo !== 'on' || !w.enable) { w.msg('Bật servo và giữ ENABLE trước.', 'warn'); return; }
    if (w.motion) return;
    const lvl = w.speedLevel;
    const res = w.startMoveJ(HOME.slice(), JOG.jointDegPerSec[lvl] * (w.boost ? JOG.boostFactor : 1));
    if (res.ok) this._homing = true; else w.msg(res.error, 'error');
  }

  // ---- ghi điểm / chèn lệnh (do tay cầm gọi) --------------------------------------
  /** Ghi vị trí hiện tại thành điểm mới, trả về tên điểm. */
  recordPoint() {
    const name = this.program.nextPointName();
    this.program.points[name] = this.world.q.map((v) => v / DEG);
    return name;
  }
  insertLine(line) {
    const idx = Math.min(this.cursor + 1, this.program.lines.length);
    this.program.lines.splice(idx, 0, line);
    this.cursor = idx;
    return idx;
  }
  modifyLine(line) {
    if (this.cursor < 0 || this.cursor >= this.program.lines.length) return false;
    this.program.lines[this.cursor] = line;
    return true;
  }
  deleteLine() {
    const ls = this.program.lines;
    if (ls.length <= 1) return false;
    ls.splice(this.cursor, 1);
    if (this.cursor >= ls.length) this.cursor = ls.length - 1;
    return true;
  }

  // ---- script máy tính ------------------------------------------------------------
  _waiters() {
    if (!this.waiters.length) return;
    const rest = [];
    for (const wt of this.waiters) {
      if (wt.cancelled) continue;
      if (wt.cond()) wt.resolve(); else rest.push(wt);
    }
    this.waiters = rest;
  }
  /** Lời hứa hoàn thành khi cond() đúng (kiểm tra mỗi bước mô phỏng). */
  _until(cond, token) {
    return new Promise((resolve, reject) => {
      const wt = { cond, resolve, reject, token };
      this.waiters.push(wt);
    });
  }

  stopScript() {
    this.scriptToken++;
    for (const wt of this.waiters) wt.reject && wt.reject(new Error('STOPPED'));
    this.waiters = [];
    if (this.scriptRunning) this.world.stopMotion();
    this.scriptRunning = false;
  }

  /** Tạo đối tượng API cho script. */
  makeApi(print) {
    const self = this, w = this.world;
    const token = this.scriptToken;
    const alive = () => { if (token !== self.scriptToken) throw new Error('STOPPED'); self._yieldAt = performance.now(); };
    const toPose = (arr, cur) => {
      if (!Array.isArray(arr) || arr.length < 3 || arr.some((v) => !Number.isFinite(v))) throw new Error('Tư thế phải là mảng số [x, y, z] hoặc [x, y, z, rx, ry, rz]');
      if (arr.length >= 6) return arrayDegToPose(arr);
      return { p: [arr[0], arr[1], arr[2]], R: cur.R };
    };
    const waitMotion = async () => {
      await self._until(() => !w.motion, token);
      alive();
    };
    const robot = {
      /** Bật/tắt servo (qua giao tiếp Ethernet mô phỏng - không cần giữ ENABLE). */
      servo(on) {
        alive();
        if (w.estop) throw new Error('Đang dừng khẩn');
        w.servo = on ? 'on' : 'off';
        w.flag('pc.servo');
        return on;
      },
      joints: () => w.q.map((v) => +(v / DEG).toFixed(3)),
      pose: () => poseToArrayDeg(w.pose()).map((v) => +v.toFixed(3)),
      /** IK: trả về nghiệm gần cấu hình hiện tại nhất (mảng 6 góc độ) hoặc null; all=true: mọi nghiệm trong giới hạn. */
      ik(target, all = false) {
        const pose = toPose(target, w.pose());
        if (all) return ikAll(pose, w.q).filter((s) => s.inLimits).map((s) => s.q.map((v) => +(v / DEG).toFixed(3)));
        const q = ikNearest(pose, w.q);
        return q ? q.map((v) => +(v / DEG).toFixed(3)) : null;
      },
      async moveJ(qDeg, vj = 50) {
        alive();
        if (!Array.isArray(qDeg) || qDeg.length !== 6 || qDeg.some((v) => !Number.isFinite(v))) throw new Error('moveJ cần 6 góc khớp (độ); robot.ik có thể trả về null nếu điểm ngoài tầm với');
        if (w.servo !== 'on') throw new Error('Servo đang tắt: gọi robot.servo(true)');
        const res = w.startMoveJ(qDeg.map((v) => v * DEG), MAX_JOINT_SPEED * (vj / 100));
        if (!res.ok) throw new Error(res.error);
        w.flag('pc.moveJ');
        await waitMotion();
      },
      async moveL(target, v = 100) {
        alive();
        if (w.servo !== 'on') throw new Error('Servo đang tắt: gọi robot.servo(true)');
        const res = w.startMoveL(toPose(target, w.pose()), v);
        if (!res.ok) throw new Error(res.error);
        w.flag('pc.moveL');
        await waitMotion();
      },
      async home() {
        await robot.moveJ(HOME_DEG, 50);
      },
    };
    const lab = {
      out(n, on) { alive(); w.setOut(n, !!on); w.flag('pc.out'); },
      in(n) { return w.getIn(n) ? 1 : 0; },
      camera: {
        R: [[0, -1, 0], [-1, 0, 0], [0, 0, -1]],
        t: LAYOUT.camera.pos.slice(),
        snap() { alive(); w.flag('pc.snap'); return w.cameraSnap(); },
      },
      score() { return w.score(); },
    };
    const sleep = async (s) => {
      alive();
      const end = w.t + s;
      await self._until(() => w.t >= end, token);
      alive();
    };
    // chống treo trang: vòng lặp chạy liên tục > 2 giây mà không await thì dừng và báo lỗi
    const guard = () => {
      if (token !== self.scriptToken) throw new Error('STOPPED');
      if (performance.now() - (self._yieldAt || 0) > 2000) {
        throw new Error('Vòng lặp chạy quá 2 giây mà không có await nên đã bị dừng để tránh treo trình duyệt. Hãy thêm "await sleep(0.1)" vào trong vòng lặp.');
      }
    };
    return { robot, lab, sleep, print, guard };
  }

  /**
   * Chạy mã JavaScript người dùng. Trả về { ok, error, line }.
   * Mã chạy trong hàm async nên dùng được await.
   */
  async runScript(code, print) {
    if (this.scriptRunning) throw new Error('Đang có chương trình PC chạy');
    this.scriptRunning = true;
    this.world.flag('pc.run');
    const api = this.makeApi(print);
    this._yieldAt = performance.now();
    let fn;
    try {
      const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
      fn = new AsyncFunction('robot', 'lab', 'sleep', 'print', '__g', guardLoops(code) + '\n//# sourceURL=user-code.js');
    } catch (e) {
      this.scriptRunning = false;
      return { ok: false, error: 'Lỗi cú pháp: ' + e.message, line: findSyntaxLine(code) };
    }
    try {
      await fn(api.robot, api.lab, api.sleep, api.print, api.guard);
      this.scriptRunning = false;
      this.world.flag('pc.done');
      return { ok: true };
    } catch (e) {
      this.scriptRunning = false;
      if (e && e.message === 'STOPPED') return { ok: false, error: 'Đã dừng.', line: 0, stopped: true };
      let msg = String(e && e.message || e);
      if (e instanceof RangeError && /call stack/i.test(msg)) msg = 'Hàm gọi chính nó quá sâu (đệ quy không có điểm dừng).';
      return { ok: false, error: msg, line: lineFromStack(e) };
    }
  }
}

/** Lấy số dòng trong mã người dùng từ stack trace (V8: user-code.js:LINE:COL). */
export function lineFromStack(e) {
  const m = /user-code\.js:(\d+):(\d+)/.exec(String(e && e.stack || ''));
  if (!m) return 0;
  // AsyncFunction thêm 2 dòng tiêu đề trước thân hàm
  return Math.max(1, +m[1] - 2);
}

/** Tìm dòng đầu tiên gây lỗi cú pháp bằng cách thử biên dịch dần các dòng đầu. */
export function findSyntaxLine(code) {
  const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
  const lines = code.split('\n');
  const incomplete = /Unexpected end of input|Unterminated|missing \) after|Unexpected token '}'|Invalid or unexpected token$/;
  for (let n = 1; n <= lines.length; n++) {
    try { new AsyncFunction('robot', 'lab', 'sleep', 'print', lines.slice(0, n).join('\n')); } catch (e) {
      // lỗi "chưa kết thúc" là bình thường khi mới đọc tới nửa chừng; chỉ tính lỗi thật
      if (!/Unexpected end of input|Unterminated template|missing \) after argument list/.test(e.message) || n === lines.length) {
        if (!/Unexpected end of input/.test(e.message)) return n;
      }
    }
  }
  return 0;
}

/** Chèn __g() vào đầu thân mọi vòng lặp while/for/do { ... } (cùng dòng, không làm lệch số dòng). */
export function guardLoops(code) {
  let out = '', i = 0;
  const n = code.length;
  const isId = (c) => /[A-Za-z0-9_$]/.test(c || '');
  while (i < n) {
    const c = code[i], c2 = code[i + 1];
    if (c === '/' && c2 === '/') { const j = code.indexOf('\n', i); const e = j < 0 ? n : j; out += code.slice(i, e); i = e; continue; }
    if (c === '/' && c2 === '*') { const j = code.indexOf('*/', i + 2); const e = j < 0 ? n : j + 2; out += code.slice(i, e); i = e; continue; }
    if (c === '"' || c === "'" || c === '`') {
      let j = i + 1;
      while (j < n && code[j] !== c) { if (code[j] === '\\') j++; j++; }
      out += code.slice(i, j + 1); i = j + 1; continue;
    }
    const m = /^(while|for|do)(?![A-Za-z0-9_$])/.exec(code.slice(i, i + 6));
    if (m && !isId(code[i - 1])) {
      let j = i + m[1].length;
      if (m[1] !== 'do') {
        while (/\s/.test(code[j] || '')) j++;
        if (code[j] === '(') {
          let d = 0;
          for (; j < n; j++) { if (code[j] === '(') d++; else if (code[j] === ')') { d--; if (d === 0) { j++; break; } } }
        }
      }
      let k = j;
      while (/\s/.test(code[k] || '')) k++;
      if (code[k] === '{') { out += code.slice(i, k + 1) + ' __g();'; i = k + 1; continue; }
      out += code.slice(i, j); i = j; continue;
    }
    out += c; i++;
  }
  return out;
}
