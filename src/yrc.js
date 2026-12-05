// ============================================================================
// yrc.js - "High-Speed Ethernet Server" của YRC1000micro (mô phỏng đơn giản hóa).
// Khung UDP: header 32 byte + phần dữ liệu (little endian). Bộ điều khiển là
// server (cổng 10040), máy tính / Machine Controller là client.
// Chỉ hỗ trợ một số lệnh: 0x83 servo, 0x86 chạy job, 0x72 đọc trạng thái,
// 0x75 đọc vị trí (xung / Descartes), 0x8A di chuyển Descartes, 0x78 ghi ngõ ra.
// Mã lỗi (Status, Added status) ở đây là GIẢ ĐỊNH của bản mô phỏng.
// Không dùng DOM, chạy được trong Node.
// ============================================================================
import { DEG } from './math.js';
import { poseToArrayDeg, arrayDegToPose, fkPose, HOME } from './robot.js';

export const YRC = {
  PORT: 10040,
  FILE_PORT: 10041,
  IDENT: 0x43524559,        // 'YERC' (Y E R C), little endian
  HEADER: 0x20,
  CMD: { SERVO: 0x83, START_JOB: 0x86, STATUS: 0x72, READ_POS: 0x75, MOVE_CART: 0x8A, WRITE_IO: 0x78, REGISTER: 0x79 },
  SERVICE: { GET_ALL: 0x01, SET_ALL: 0x02, GET_SINGLE: 0x0E, SET_SINGLE: 0x10 },
  ST_OK: 0x00, ST_ERR: 0x1F,
  ERR: { MODE: 0x2010, SERVO: 0x3010, BAD_CMD: 0x2030, BAD_DATA: 0x2040, MOVE: 0x4010, NO_JOB: 0x5010 },
};

/** Tỷ lệ xung/độ của từng khớp (Bài 4, mục 4.2.5). */
export const PULSE_PER_DEG = [34816 / 30, 102400 / 90, 51200 / 90, 10204 / 30, 10204 / 30, 10204 / 30];

export const toHex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join(' ').toUpperCase();

/** Gói tin nhỏ: ghi/đọc little endian. */
class Buf {
  constructor(n) { this.b = new Uint8Array(n); this.v = new DataView(this.b.buffer); }
}

/**
 * Tạo khung YÊU CẦU. f = { cmd, inst, attr, svc, id, procDiv, data: [long...] } (data là mảng số nguyên 32-bit)
 */
export function buildRequest(f) {
  const data = f.data || [];
  const B = new Buf(32 + data.length * 4);
  const v = B.v;
  v.setUint32(0, YRC.IDENT, true);
  v.setUint16(4, YRC.HEADER, true);
  v.setUint16(6, data.length * 4, true);
  B.b[8] = 3; B.b[9] = f.procDiv == null ? 1 : f.procDiv;
  B.b[10] = 0;                       // ACK = 0: yêu cầu
  B.b[11] = (f.id || 0) & 0xff;
  v.setUint32(12, 0, true);          // Block No = 0
  for (let i = 0; i < 8; i++) B.b[16 + i] = 0x39;   // "99999999"
  v.setUint16(24, f.cmd, true);
  v.setUint16(26, f.inst, true);
  B.b[28] = f.attr; B.b[29] = f.svc;
  v.setUint16(30, 0, true);
  data.forEach((d, i) => v.setInt32(32 + i * 4, d | 0, true));
  return B.b;
}

/** Giải khung YÊU CẦU; trả { ok, error, f }. */
export function parseRequest(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 32) return { ok: false, error: 'Khung ngắn hơn header 32 byte.' };
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (v.getUint32(0, true) !== YRC.IDENT) return { ok: false, error: 'Sai Identifier (phải là "YERC" = 0x43524559).' };
  if (v.getUint16(4, true) !== YRC.HEADER) return { ok: false, error: 'Sai Header part size (phải là 0x20).' };
  const dsz = v.getUint16(6, true);
  if (bytes.length !== 32 + dsz) return { ok: false, error: `Data part size = ${dsz} nhưng khung có ${bytes.length - 32} byte dữ liệu.` };
  if (dsz > 479) return { ok: false, error: 'Dữ liệu tối đa 479 byte.' };
  if (bytes[8] !== 3) return { ok: false, error: 'Reserve 1 phải bằng 3.' };
  const data = [];
  for (let i = 0; i + 4 <= dsz; i += 4) data.push(v.getInt32(32 + i, true));
  return {
    ok: true,
    f: { procDiv: bytes[9], ack: bytes[10], id: bytes[11], block: v.getUint32(12, true), cmd: v.getUint16(24, true), inst: v.getUint16(26, true), attr: bytes[28], svc: bytes[29], data, dsz },
  };
}

/** Tạo khung TRẢ LỜI. */
export function buildAnswer(req, status, added, data) {
  const d = data || [];
  const B = new Buf(32 + d.length * 4);
  const v = B.v;
  v.setUint32(0, YRC.IDENT, true);
  v.setUint16(4, YRC.HEADER, true);
  v.setUint16(6, d.length * 4, true);
  B.b[8] = 3; B.b[9] = req.procDiv == null ? 1 : req.procDiv;
  B.b[10] = 1;                       // ACK = 1: trả lời
  B.b[11] = req.id;
  v.setUint32(12, 0x80000000, true); // Block No của gói trả lời
  for (let i = 0; i < 8; i++) B.b[16 + i] = 0x39;
  B.b[24] = (req.svc + 0x80) & 0xff;
  B.b[25] = status;
  B.b[26] = added ? 2 : 0;           // kích thước added status (WORD)
  B.b[27] = 0;
  v.setUint16(28, added || 0, true);
  v.setUint16(30, 0, true);
  d.forEach((x, i) => v.setInt32(32 + i * 4, x | 0, true));
  return B.b;
}

/** Đọc khung trả lời thành đối tượng. */
export function parseAnswer(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const dsz = v.getUint16(6, true);
  const data = [];
  for (let i = 0; i + 4 <= dsz; i += 4) data.push(v.getInt32(32 + i, true));
  return { id: bytes[11], service: bytes[24], status: bytes[25], addedSize: bytes[26], added: v.getUint16(28, true), data };
}

/** Máy chủ giả lập của robot. Gắn với bộ điều khiển chương trình (ctl). */
export class RobotServer {
  constructor(ctl) { this.ctl = ctl; this.log = []; }

  /** Xử lý một gói UDP, trả gói trả lời (Uint8Array). */
  handle(bytes) {
    if (this.ctl.world.faults && this.ctl.world.faults.has('eth')) { this._note('RX: mất kết nối (lỗi giả lập), không trả lời'); return null; }
    const p = parseRequest(bytes);
    if (!p.ok) { this._note('RX lỗi: ' + p.error); return null; }   // server bỏ qua gói sai khung
    const r = p.f, w = this.ctl.world;
    const ans = (st, added, data) => buildAnswer(r, st, added, data);
    this._note(`RX cmd=0x${r.cmd.toString(16)} inst=${r.inst} attr=${r.attr} svc=0x${r.svc.toString(16)}`);
    w.flag('eth.rx');
    const needRemote = () => (w.mode !== 'remote' ? ans(YRC.ST_ERR, YRC.ERR.MODE) : null);
    switch (r.cmd) {
      case YRC.CMD.SERVO: {
        if (r.inst !== 2 || r.svc !== YRC.SERVICE.SET_SINGLE) return ans(YRC.ST_ERR, YRC.ERR.BAD_CMD);
        const m = needRemote(); if (m) return m;
        const on = r.data[0];
        if (on === 1) { if (w.estop) return ans(YRC.ST_ERR, YRC.ERR.SERVO); w.servoOnReady(); w.flag('eth.servo.on'); }
        else if (on === 2) { w.servo = 'off'; w.stopMotion(); w.flag('eth.servo.off'); }
        else return ans(YRC.ST_ERR, YRC.ERR.BAD_DATA);
        return ans(YRC.ST_OK, 0);
      }
      case YRC.CMD.START_JOB: {
        if (r.inst !== 1 || r.svc !== YRC.SERVICE.SET_SINGLE) return ans(YRC.ST_ERR, YRC.ERR.BAD_CMD);
        const m = needRemote(); if (m) return m;
        if (r.data[0] !== 1) return ans(YRC.ST_ERR, YRC.ERR.BAD_DATA);
        if (w.servo !== 'on') return ans(YRC.ST_ERR, YRC.ERR.SERVO);
        if (!this.ctl.start(true)) return ans(YRC.ST_ERR, YRC.ERR.NO_JOB);
        w.flag('eth.job.start');
        return ans(YRC.ST_OK, 0);
      }
      case YRC.CMD.STATUS: {
        if (r.inst !== 1) return ans(YRC.ST_ERR, YRC.ERR.BAD_CMD);
        const run = this.ctl.run.state === 'running';
        const d1 = (run ? 8 : 0) | (w.mode === 'teach' ? 32 : 0) | (w.mode === 'play' ? 64 : 0) | (w.mode === 'remote' ? 128 : 0);
        const d2 = (this.ctl.run.state === 'paused' || w.hold ? 2 : 0) | (w.alarm ? 16 : 0) | (this.ctl.run.state === 'error' ? 32 : 0) | (w.servo === 'on' ? 64 : 0);
        return ans(YRC.ST_OK, 0, [d1, d2]);
      }
      case YRC.CMD.READ_POS: {
        if (r.inst === 1) return ans(YRC.ST_OK, 0, [...w.q.map((q, i) => Math.round((q / DEG) * PULSE_PER_DEG[i])), 0, 0]);
        if (r.inst === 101) {
          const a = poseToArrayDeg(w.pose());
          return ans(YRC.ST_OK, 0, [0, 0, 0, 0, 0, ...a.slice(0, 3).map((x) => Math.round(x * 1000)), ...a.slice(3).map((x) => Math.round(x * 10000)), 0, 0]);
        }
        return ans(YRC.ST_ERR, YRC.ERR.BAD_CMD);
      }
      case YRC.CMD.REGISTER: {   // ví dụ 2.3 Bài 4: Instance = số thanh ghi, Service 0x02 ghi / 0x01 đọc
        const reg = this.ctl.reg || (this.ctl.reg = new Array(1000).fill(0));
        if (r.inst < 0 || r.inst > 999) return ans(YRC.ST_ERR, YRC.ERR.BAD_DATA);
        if (r.svc === YRC.SERVICE.SET_ALL || r.svc === YRC.SERVICE.SET_SINGLE) { reg[r.inst] = (r.data[0] | 0) & 0xffff; w.flag('eth.reg.write'); return ans(YRC.ST_OK, 0); }
        return ans(YRC.ST_OK, 0, [reg[r.inst] | 0]);
      }
      case YRC.CMD.WRITE_IO: {
        const m = needRemote(); if (m) return m;
        if (r.inst < 1 || r.inst > 8) return ans(YRC.ST_ERR, YRC.ERR.BAD_CMD);
        w.setOut(r.inst, r.data[0] === 1);
        return ans(YRC.ST_OK, 0);
      }
      case YRC.CMD.MOVE_CART: {
        // data: [robot, station, speedClass, speed(0.1 mm/s), coord, x,y,z (µm), rx,ry,rz (1e-4 deg)]
        if (![1, 2, 3].includes(r.inst) || r.data.length < 11) return ans(YRC.ST_ERR, YRC.ERR.BAD_DATA);
        const m = needRemote(); if (m) return m;
        if (w.servo !== 'on') return ans(YRC.ST_ERR, YRC.ERR.SERVO);
        if (w.motion) return ans(YRC.ST_ERR, YRC.ERR.MOVE);
        const sp = Math.max(1, r.data[3] / 10);
        const t = [r.data[5] / 1000, r.data[6] / 1000, r.data[7] / 1000, r.data[8] / 10000, r.data[9] / 10000, r.data[10] / 10000];
        const cur = poseToArrayDeg(w.pose());
        const tgt = r.inst === 3 ? cur.map((c, i) => c + t[i]) : t;
        const res = w.startMoveL(arrayDegToPose(tgt), sp);
        if (!res.ok) return ans(YRC.ST_ERR, YRC.ERR.MOVE);
        w.flag('eth.move');
        return ans(YRC.ST_OK, 0);
      }
      default:
        return ans(YRC.ST_ERR, YRC.ERR.BAD_CMD);
    }
  }
  _note(t) { this.log.push(t); if (this.log.length > 60) this.log.shift(); }
}

// ---------------------------------------------------------------------------
// Máy khách (client) trên máy tính: giao diện Qt trong tài liệu Bài 4 gọi các hàm này.
// Mỗi hàm tạo khung UDP bằng buildRequest, "gửi" tới RobotServer và đọc trả lời bằng parseAnswer.
// ---------------------------------------------------------------------------
export class YrcClient {
  constructor(ctl) {
    this.ctl = ctl; this.connected = false; this.id = 0;
    this.cfg = { ip: '192.168.1.13', port: 10040, filePort: 10041 };
    this.packets = [];            // { dir, bytes, note }
    this.lastPos = null; this.lastJoint = null; this.lastStatus = null;
  }
  get w() { return this.ctl.world; }
  reset() { this.connected = false; this.packets = []; this.lastPos = null; this.lastJoint = null; this.lastStatus = null; }
  connect(ip, port, filePort) {
    this.cfg = { ip: String(ip).trim(), port: +port, filePort: +filePort };
    if (!/^192\.168\.1\.1[1-6]$/.test(this.cfg.ip)) return { ok: false, error: 'Không có robot ở địa chỉ IP này (mong đợi 192.168.1.1x, x = 1..6).' };
    if (this.cfg.port !== YRC.PORT) return { ok: false, error: 'Sai cổng lệnh: High-Speed Ethernet Server nghe ở cổng 10040.' };
    if (this.cfg.filePort !== YRC.FILE_PORT) return { ok: false, error: 'Sai cổng tệp: dùng 10041.' };
    this.connected = true; this.w.flag('yrc.connect'); if (this.ctl.faults) this.ctl.faults.notifyFixed('eth');
    this.call = 'YRCConnect() → ConnectMotoman()';
    return { ok: true };
  }
  disconnect() { this.connected = false; this.call = 'YRCDisconnect() → CloseMotoman()'; }
  _send(f, note) {
    if (!this.connected) return { ok: false, error: 'Chưa kết nối (bấm Connect).' };
    const req = buildRequest({ id: ++this.id, attr: 1, svc: YRC.SERVICE.SET_SINGLE, ...f });
    this.packets.push({ dir: 'tx', bytes: req, note });
    if (this.packets.length > 40) this.packets.shift();
    const ans = this.ctl.mc.server.handle(req);
    if (!ans) return { ok: false, error: 'Robot không trả lời (khung sai).', req };
    this.packets.push({ dir: 'rx', bytes: ans, note });
    const a = parseAnswer(ans);
    return { ok: a.status === 0, status: a.status, added: a.added, data: a.data, req, ans, error: a.status === 0 ? '' : `Status 0x${a.status.toString(16)}, Added 0x${a.added.toString(16)}` + (a.added === YRC.ERR.MODE ? ' (robot chưa ở REMOTE)' : a.added === YRC.ERR.SERVO ? ' (servo chưa bật)' : a.added === YRC.ERR.MOVE ? ' (không đi tới được hoặc đang chạy)' : '') };
  }
  servo(on) {
    this.call = (on ? 'YRCOnServo() → setServoOn()' : 'YRCOffServo() → setServoOff()') + ' → SendCommand() → OnYRCDataCallback()';
    const r = this._send({ cmd: YRC.CMD.SERVO, inst: 2, data: [on ? 1 : 2] }, on ? 'Servo ON' : 'Servo OFF');
    if (r.ok) this.w.flag(on ? 'yrc.servo.on' : 'yrc.servo.off');
    return r;
  }
  tool(on) {
    const r = this._send({ cmd: YRC.CMD.WRITE_IO, inst: 1, data: [on ? 1 : 0] }, on ? 'Tool ON (OT#1)' : 'Tool OFF (OT#1)');
    if (r.ok) this.w.flag('yrc.tool');
    return r;
  }
  /** inst: 1 Link Abs, 2 Line Abs, 3 Line Inc. pos = [x,y,z mm, roll,pitch,yaw độ]; speed mm/s. */
  move(inst, speed, pos) {
    this.call = 'YRCMoveCartesian(' + ['', 'LINK_ABSOLUTE', 'STRAIGHT_ABSOLUTE', 'STRAIGHT_INCREMENT'][inst] + ') → SendCommand()';
    const d = [1, 0, 0, Math.round(speed * 10), 16, ...pos.slice(0, 3).map((x) => Math.round(x * 1000)), ...pos.slice(3).map((x) => Math.round(x * 10000)), 0, 0];
    const r = this._send({ cmd: YRC.CMD.MOVE_CART, inst, data: d }, ['', 'Link Abs', 'Line Abs', 'Line Inc'][inst]);
    if (r.ok) this.w.flag(inst === 3 ? 'yrc.move.inc' : 'yrc.move.abs');
    return r;
  }
  goHome(speed = 50) {
    const home = poseToArrayDeg(fkPose(HOME));
    const r = this.move(2, speed, home);
    if (r.ok) this.w.flag('yrc.home');
    return r;
  }
  readPos() {
    this.call = 'YRCReadPosition() → OnYRCDataCallback() → updateRobotPosition()';
    const r = this._send({ cmd: YRC.CMD.READ_POS, inst: 101, attr: 0, svc: YRC.SERVICE.GET_ALL, data: [] }, 'Read position');
    if (r.ok) { const d = r.data; this.lastPos = [d[5] / 1000, d[6] / 1000, d[7] / 1000, d[8] / 10000, d[9] / 10000, d[10] / 10000]; this.w.flag('yrc.read.pos'); }
    return r;
  }
  readJoint() {
    this.call = 'YRCReadPosition(PULSE) → OnYRCDataCallback()';
    const r = this._send({ cmd: YRC.CMD.READ_POS, inst: 1, attr: 0, svc: YRC.SERVICE.GET_ALL, data: [] }, 'Read joints');
    if (r.ok) { const p = r.data.slice(0, 6); this.lastJoint = { pulse: p, deg: p.map((x, i) => x / PULSE_PER_DEG[i]) }; this.w.flag('yrc.read.joint'); }
    return r;
  }
  writeReg(n, v) {
    this.call = 'YRCWriteRegister() → Command Generator → SendCommand()';
    const r = this._send({ cmd: YRC.CMD.REGISTER, inst: +n, attr: 0, svc: YRC.SERVICE.SET_ALL, data: [+v] }, 'Write register');
    if (r.ok) this.w.flag('yrc.reg.write');
    return r;
  }
  readReg(n) {
    this.call = 'YRCReadRegister() → SendCommand() → OnYRCDataCallback()';
    const r = this._send({ cmd: YRC.CMD.REGISTER, inst: +n, attr: 0, svc: YRC.SERVICE.GET_ALL, data: [] }, 'Read register');
    if (r.ok) { this.lastReg = r.data[0] & 0xffff; this.w.flag('yrc.reg.read'); }
    return r;
  }
  readStatus() {
    this.call = 'YRCReadStatus() → SendCommand() → OnYRCDataCallback()';
    const r = this._send({ cmd: YRC.CMD.STATUS, inst: 1, attr: 0, svc: YRC.SERVICE.GET_ALL, data: [] }, 'Read status');
    if (r.ok) { const [d1, d2] = r.data; this.lastStatus = { running: !!(d1 & 8), mode: d1 & 128 ? 'REMOTE' : d1 & 64 ? 'PLAY' : d1 & 32 ? 'TEACH' : '?', servo: !!(d2 & 64), hold: !!(d2 & 2), alarm: !!(d2 & 16) }; }
    return r;
  }
  /** Động học thuận từ góc khớp (độ, đọc ở 4.2.5) tới [x,y,z,roll,pitch,yaw]. */
  fk(degs) {
    const out = poseToArrayDeg(fkPose(degs.map((d) => d * DEG)));
    this.fkOut = out;
    if (this.lastPos && out.slice(0, 3).every((v, i) => Math.abs(v - this.lastPos[i]) < 1) && out.slice(3).every((v, i) => { const e = Math.abs(v - this.lastPos[i + 3]) % 360; return Math.min(e, 360 - e) < 0.5; })) this.w.flag('yrc.fk.ok');
    return out;
  }
}
