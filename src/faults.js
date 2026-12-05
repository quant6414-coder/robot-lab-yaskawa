// ============================================================================
// faults.js - Chế độ lỗi (điểm khác biệt B3): bật / tắt được; 6 loại lỗi hay gặp trên trạm thật.
// Mỗi lỗi có triệu chứng, gợi ý tìm nguyên nhân (3 mức) và quy trình xử lý đúng.
// ============================================================================
import { tr, add } from './i18n.js';

const S = (vi, en) => ({ vi, en });
add({
  'flt.title': S('Chế độ lỗi (luyện tìm nguyên nhân)', 'Fault mode (practice troubleshooting)'),
  'flt.master': S('Bật chế độ lỗi', 'Fault mode ON'),
  'flt.random': S('Gây một lỗi ngẫu nhiên (ẩn tên)', 'Inject a random fault (name hidden)'),
  'flt.clear': S('Gỡ tất cả lỗi', 'Remove all faults'),
  'flt.active': S('Lỗi đang gài', 'Active faults'), 'flt.none': S('Chưa gài lỗi nào.', 'No fault injected.'),
  'flt.hint': S('Gợi ý', 'Hint'), 'flt.resolved': S('đã xử lý đúng', 'resolved'), 'flt.hidden': S('(ẩn) ', '(hidden) '),
  'flt.note': S('Dành cho giáo viên / luyện tập: lỗi chỉ có trong mô phỏng, tắt công tắc là về trạng thái bình thường.', 'For teachers / practice: faults exist only in the simulator; switch off to return to normal.'),
});

export const FAULTS = {
  sensor: {
    name: S('Cảm biến băng tải không báo', 'Conveyor sensor not reporting'),
    symptom: S('Vật đã tới đầu băng tải nhưng IN#1 không lên; chương trình đứng ở WAIT IN#1 ON.', 'Object reached the sensor but IN#1 never turns on; the program stalls at WAIT IN#1 ON.'),
    hints: [S('Xem biểu đồ I/O: IN#1 có xung nào không khi vật qua cảm biến?', 'Look at the I/O chart: does IN#1 pulse when an object passes?'),
      S('Nếu IN#1 phẳng: lỗi nằm ở cảm biến / dây / nguồn 24 V, không phải ở chương trình. Thử WAIT có thời gian T để chương trình không treo.', 'If IN#1 is flat the fault is in the sensor / wiring / 24 V, not the program. Try WAIT with a timeout T so the program does not hang.'),
      S('Xử lý: dừng chương trình (HOLD), kiểm tra đèn báo cảm biến, siết lại đầu dây, đo nguồn, thay cảm biến rồi chạy lại từ đầu job.', 'Fix: stop (HOLD), check the sensor LED, re-seat the wiring, measure the supply, replace the sensor and restart the job.')],
  },
  obstacle: {
    name: S('Va chạm với vật lạ', 'Collision with a stray object'),
    symptom: S('Đang chạy PLAY, robot dừng đột ngột, ALARM 4315 COLLISION DETECT, đèn tháp đỏ.', 'During PLAY the robot stops suddenly, ALARM 4315 COLLISION DETECT, red tower light.'),
    hints: [S('Đọc màn hình alarm và nhật ký: robot chạm gì, ở TCP nào?', 'Read the alarm screen and log: what did the robot hit, at which TCP?'),
      S('Nhìn vùng làm việc quanh TCP lúc dừng: có vật lạ nằm trong đường đi không?', 'Look around the TCP where it stopped: is there a stray object on the path?'),
      S('Xử lý: RESET → SERVO ON READY (giữ ENABLE) → chạy tay lùi ra → lấy vật lạ ra → START lại từ dòng cần chạy.', 'Fix: RESET → SERVO ON READY (hold ENABLE) → jog back out → remove the object → START again from the right line.')],
  },
  servo: {
    name: S('Alarm servo', 'Servo alarm'),
    symptom: S('Đang chạy, robot dừng, servo tắt, ALARM SERVO ERROR (mã giả định 5600).', 'While running the robot stops, servo off, ALARM SERVO ERROR (assumed code 5600).'),
    hints: [S('Servo tắt giữa chừng: xem mã alarm trên màn hình.', 'Servo dropped mid-run: read the alarm code on the screen.'),
      S('Alarm này không do va chạm. Phần cứng (encoder, quá tải, nguồn) hoặc nhiễu; chương trình có thể vẫn đúng.', 'This alarm is not a collision. Hardware (encoder, overload, supply) or noise; the program may be fine.'),
      S('Xử lý: HOLD/DỪNG, RESET alarm, SERVO ON READY rồi START lại; nếu lặp lại, báo kỹ thuật viên.', 'Fix: stop, RESET the alarm, SERVO ON READY and START again; if it repeats, call a technician.')],
  },
  eth: {
    name: S('Mất kết nối Ethernet', 'Ethernet link lost'),
    symptom: S('Máy tính / Machine Controller gửi lệnh nhưng robot không trả lời (timeout).', 'The PC / Machine Controller sends commands but the robot never answers (timeout).'),
    hints: [S('Gói gửi đi có, gói trả về không. Kiểm tra trạng thái MSG-SNDE (ERROR) hoặc bảng gói UDP.', 'Packets go out, none come back. Check MSG-SNDE (ERROR) or the UDP packet table.'),
      S('Cáp mạng, IP / cổng, switch, hoặc server High-Speed Ethernet của robot. Đặt IP cùng lớp mạng (192.168.1.x) và cổng 10040.', 'Cable, IP / port, switch, or the robot High-Speed Ethernet server. Use the same subnet (192.168.1.x) and port 10040.'),
      S('Xử lý: cắm lại cáp, kiểm tra IP, rồi kết nối lại (Connect trên máy tính hoặc lưu lại cấu hình 218IFD trên MPE720).', 'Fix: re-seat the cable, check the IP, then reconnect (Connect on the PC, or re-save the 218IFD setup in MPE720).')],
  },
  key: {
    name: S('Khóa chưa ở REMOTE', 'Key not at REMOTE'),
    symptom: S('Lệnh qua Ethernet (servo on, start job) bị từ chối; tay cầm đang ở PLAY.', 'Ethernet commands (servo on, start job) are rejected; the pendant is in PLAY.'),
    hints: [S('Nhìn thanh trạng thái tay cầm: đang PLAY / TEACH hay REMOTE?', 'Look at the pendant status bar: PLAY / TEACH or REMOTE?'),
      S('Robot chỉ nhận lệnh từ ngoài khi khóa ở REMOTE.', 'The robot only accepts external commands with the key at REMOTE.'),
      S('Xử lý: gạt khóa sang REMOTE, bật servo (SERVO ON READY hoặc lệnh 0x83) rồi gửi lại lệnh.', 'Fix: turn the key to REMOTE, switch servo on (SERVO ON READY or command 0x83), resend the command.')],
  },
  offset: {
    name: S('Vật bị lệch vị trí', 'Object offset'),
    symptom: S('Nam châm bật nhưng không hút được vật dù tới đúng điểm đã dạy (IN#2 không lên).', 'The magnet is on but picks nothing at the taught point (IN#2 stays off).'),
    hints: [S('So sánh vị trí vật thật với điểm đã dạy: nhìn từ trên xuống.', 'Compare the real object position with the taught point from above.'),
      S('Nam châm chỉ hút khi TCP cách tâm mặt trên ≤ 16 mm theo X/Y và đã chạm mặt trên.', 'The magnet only picks when the TCP is within 16 mm (X/Y) of the top-face centre and touching it.'),
      S('Xử lý: dạy lại điểm tại đúng vị trí vật (hoặc dùng camera tính toạ độ), rồi chạy lại.', 'Fix: re-teach the point at the real object position (or compute it with the camera) and run again.')],
  },
};

export class FaultManager {
  constructor(ctl) { this.ctl = ctl; this.enabled = false; this.active = new Set(); this.resolved = new Set(); this.level = {}; this.t0 = {}; this.seed = 1; ctl.world.faults = this.active; }
  _w() { return this.ctl.world; }
  setEnabled(on) { this.enabled = !!on; if (!on) this.clearAll(); }
  set(id, on) {
    if (!FAULTS[id]) return false;
    if (on && !this.enabled) return false;
    const w = this._w();
    if (on) { if (this.active.has(id)) return true; this.active.add(id); this.resolved.delete(id); this.t0[id] = w.t; this.level[id] = 0; this._inject(id); }
    else { this.active.delete(id); this._remove(id); }
    w.faults = this.active;
    return true;
  }
  clearAll() { for (const id of [...this.active]) this.set(id, false); this.resolved.clear(); }
  random(rand = Math.random) {
    const free = Object.keys(FAULTS).filter((k) => !this.active.has(k)); if (!free.length) return null;
    const id = free[Math.floor(rand() * free.length)]; this.set(id, true); this.hidden = (this.hidden || new Set()).add(id); return id;
  }
  _inject(id) {
    const w = this._w();
    if (id === 'key' && w.mode === 'remote') w.setMode('play');
    if (id === 'offset') {
      const a = 24 + (this.seed * 7 % 8), ang = (this.seed * 2.1) % 6.28; this.offs = [a * Math.cos(ang), a * Math.sin(ang)];
      for (const o of w.objects) if (o.state === 'tray' || o.state === 'rest') { o.p[0] += this.offs[0]; o.p[1] += this.offs[1]; }
    }
    w.flag('fault.' + id);
  }
  _remove(id) {
    const w = this._w();
    if (id === 'obstacle') w.faultBlock = null;
    if (id === 'offset' && this.offs) { for (const o of w.objects) if (o.state === 'tray' || o.state === 'rest') { o.p[0] -= this.offs[0]; o.p[1] -= this.offs[1]; } this.offs = null; }
  }
  /** Gọi khi người học làm đúng bước xử lý (Connect lại, lưu cấu hình 218IFD…). */
  notifyFixed(id) { if (this.active.has(id)) { this.resolved.add(id); this.active.delete(id); this._remove(id); this._w().faults = this.active; this._w().flag('fault.fixed.' + id); } }
  /** Vị trí vật mới được đặt (khay / palette) khi đang có lỗi lệch. */
  adjustNew(o) { if (this.active.has('offset') && this.offs && (o.state === 'tray' || o.state === 'rest')) { o.p[0] += this.offs[0]; o.p[1] += this.offs[1]; } }
  update(dt) {
    if (!this.active.size) return;
    const c = this.ctl, w = c.world, run = c.run.state === 'running' && w.mode !== 'teach';
    if (this.active.has('key') && w.mode === 'remote') this.notifyFixed('key');
    if (this.active.has('servo') && run && w.servo === 'on' && w.t - this.t0.servo > 6 && !w.alarm) { w.raiseAlarm(5600, 'SERVO ERROR', 'lỗi servo trục S (giả lập: encoder / quá tải)'); this._pendingReset = 'servo'; }
    if (this.active.has('obstacle') && run && w.motion && !w.faultBlock && w.t - this.t0.obstacle > 4) {
      const p = w.tcp(); w.faultBlock = { x: p[0], y: p[1], z0: Math.max(0, p[2] - 80), z1: p[2] + 12 };
      w.flag('fault.obstacle.dropped'); w.msg('(giả lập) Có vật lạ rơi vào vùng làm việc.', 'warn'); this._pendingReset = 'obstacle';
    }
    if (this._pendingReset && !w.alarm && w.alarmLog.length && this._seenAlarm) { const id = this._pendingReset; this._pendingReset = null; this._seenAlarm = false; this.notifyFixed(id); }
    if (this._pendingReset && w.alarm) this._seenAlarm = true;
  }
  /** Lời gợi ý tiếp theo (mức 1..3) cho một lỗi; mức tăng dần mỗi lần gọi. */
  nextHint(id) { const l = Math.min(3, (this.level[id] || 0) + 1); this.level[id] = l; return { level: l, text: FAULTS[id].hints[l - 1] }; }
}
export { tr };
