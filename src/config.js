// ============================================================================
// config.js - Mọi hằng số của trạm robot ở MỘT chỗ (đơn vị: mm, độ, giây).
//
// GHI CHÚ QUAN TRỌNG ĐỂ GIẢI THÍCH VỚI THẦY:
//  * Bảng DH dưới đây là SỐ TỰ CHỌN, GẦN ĐÚNG (không phải số của hãng Yaskawa).
//  * Giới hạn khớp và HOME theo Bảng 1 của tài liệu Bài 1 (U -50..90, R ±140,
//    B -30..210, HOME = 0 hết). Khớp B tính theo hãng: B = theta5 + 90°.
//  * Bố trí thiết bị (tray, băng tải, thùng) là bố trí giả định, chưa có ảnh H01.
// ============================================================================

import { DEG } from './math.js';

/** Bảng DH (a, alpha, d) từng khâu; theta tính từ góc khớp ở robot.js. */
export const DHP = {
  d1: 170, a2: 165, a3: 20, d4: 165, d6: 100,
};

/** Tên 6 khớp theo thứ tự từ đế tới dụng cụ (như tay cầm Yaskawa). */
export const JOINT_NAMES = ['S', 'L', 'U', 'R', 'B', 'T'];

/** Giới hạn khớp [min, max] (độ). */
export const LIMITS_DEG = [
  [-170, 170], // S
  [-85, 90],   // L
  [-50, 90],   // U   (Bảng 1, Bài 1)
  [-140, 140], // R
  [-30, 210],  // B   (B = 0 ở HOME)
  [-360, 360], // T
];

/** Tư thế HOME (độ): tất cả khớp = 0 như tài liệu (dụng cụ chúc xuống). */
export const HOME_DEG = [0, 0, 0, 0, 0, 0];

/** Tốc độ chạy tay theo 4 mức (Bài 1, bước 3): Rất chậm INCH, Chậm LOW, Trung bình MED, Nhanh HIGH. */
export const SPEED_NAMES = ['INCH', 'LOW', 'MED', 'HIGH'];
export const JOG = {
  jointDegPerSec: [3, 12, 35, 80],
  cartMmPerSec: [5, 20, 60, 150],
  rotDegPerSec: [3, 12, 35, 80],
  boostFactor: 2.5, // phím HIGH SPEED giữ cùng lúc
};

/** Tốc độ tối đa dùng cho lệnh MOVJ (VJ = 100 %). */
export const MAX_JOINT_SPEED = 120; // độ/giây

/** Dụng cụ: nam châm điện trên OUT#1 (Bài 1, Hình 10). Mặt hút nằm tại TCP (gốc hệ 6), z6 hướng ra ngoài. */
export const MAGNET = { radius: 17, length: 50, reachZ: 4, reachXY: 16 };
/** (Giữ lại cho tương thích: không còn dùng để vẽ.) */
export const GRIPPER = {
  openHalf: 23,   // nửa khoảng mở (mm)
  closeHalf: 15,  // nửa khoảng khi kẹp khối 30 mm
  fingerZ0: -40,  // đầu gần cổ tay
  fingerZ1: 14,   // đầu ngón
  tipBelowTcp: 14,
  grabRadiusXY: 14,
  grabRadiusZ: 15,
  closeTime: 0.25,
};

/** Bàn, tray, băng tải, thùng... (hệ tọa độ đế robot, z lên). */
export const LAYOUT = {
  table: { x0: -420, x1: 420, y0: -380, y1: 380, top: 0, thick: 40, floorZ: -700 },
  tray: { cx: 260, cy: 0, w: 150, d: 110, h: 8 },
  // Palette Bài 1 (Hình 12): song song mặt bàn, có 5 ô A1 A2 A3 (hàng gắp) và B C (hàng thả)
  palette: { cx: 200, cy: -140, w: 190, d: 110, h: 8, cellHalf: 21,
    cells: { A1: [140, -165], A2: [200, -165], A3: [260, -165], B: [165, -108], C: [245, -108] } },
  camera: { pos: [260, 0, 460], fovDeg: 50, imgW: 640, imgH: 480,
    // R: hệ camera -> hệ đế (cột 0 = trục x camera trong hệ đế...). Theo hàng.
    R: [0, -1, 0, -1, 0, 0, 0, 0, -1] },
  conveyor: { x0: -330, x1: 170, cy: -250, width: 70, beltTop: 30, spawnX: -300, endX: 150, speed: 45 },
  sensor: { x: 150, halfWindow: 3 },
  bins: [
    { id: 'common', cx: 0, cy: 250, color: [0.62, 0.62, 0.64] },
    { id: 'red', cx: -106, cy: 227, color: [0.85, 0.2, 0.18] },
    { id: 'green', cx: -192, cy: 161, color: [0.22, 0.65, 0.3] },
    { id: 'blue', cx: -241, cy: 65, color: [0.2, 0.4, 0.82] },
  ],
  binSize: 76, binHeight: 50, binWall: 4,
  tower: { x: -300, y: -120 },
  cabinet: { x: -370, y: 280, w: 100, d: 150, h: 130 },
  // Tủ Machine Controller MP3300 (Bài 2, 3)
  mc: { x: -375, y: 130, w: 100, d: 130, h: 110 },
  // Mâm xoay (trục A) và hệ thanh trượt ball screw: B ngang (dọc trục x), C đứng (Bài 3)
  // khay nhận vật của thanh trượt tại B = GL202 (−240 mm): giả định của bản mô phỏng
  slideTray: { cx: -5, cy: 150, w: 80, d: 80, h: 8 },
  turntable: { cx: 190, cy: 150, r: 60, h: 20, drop: [190, 105], sensorHalfDeg: 3 },
  slide: { x0: 235, y: 150, beamY: 300, beamZ: 150, beamX: [-45, 265], tipZ0: 112, magnetReach: 12,
    B: { min: -290, max: 3, soft: [-280, 1], zeroBand: 1 },
    C: { min: -70, max: 3, soft: [-60, 1], zeroBand: 1 } },
  wallY: 430,
};

/** Kích thước vật (mm). */
export const OBJ_SIZE = 30;

export const COLORS = {
  red: [0.86, 0.18, 0.16],
  green: [0.2, 0.66, 0.28],
  blue: [0.18, 0.4, 0.85],
};
export const SHAPES = ['cube', 'cylinder', 'prism'];

/** Bảng I/O: tên và ý nghĩa (số thứ tự bắt đầu từ 1 như robot, I/Q của hộp bắt đầu từ 0). */
export const IO = {
  OT: { magnet: 1, gripper: 1, conveyor: 2, lampGreen: 3, lampRed: 4 },
  IN: { sensor: 1, holding: 2 },
  nIn: 8, nOut: 8,
};

/** Giới hạn an toàn chạm bàn (mm): độ cao tối thiểu của từng điểm kiểm tra. */
export const SAFE = {
  tcpMinZ: 2,      // mặt nam châm (TCP) cách bàn ≥ 2 mm
  wristMinZ: 45,
  elbowMinZ: 40,
  singularQ5: 3 * DEG, // |sin(q5)| nhỏ hơn thì coi là kỳ dị cổ tay
};

export const VERSION = '2.0';
