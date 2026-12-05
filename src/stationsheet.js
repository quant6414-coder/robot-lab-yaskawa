// ============================================================================
// station.js - Phiếu thao tác trên trạm thật (điểm khác biệt B5): in ra giấy, có ô tick và ô ghi chú,
// đúng thứ tự các yêu cầu trong tờ thí nghiệm, kèm bảng khác biệt giữa phòng lab ảo và trạm thật.
// ============================================================================
import { SHEETS, L } from './manual.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const T = (vi, en) => ({ vi, en });

const SAFETY = [
  T('Vùng làm việc của robot không có người và vật lạ; nút DỪNG KHẨN trên tay cầm và tủ đều thử bấm được.', 'Robot work area clear of people and stray objects; both E-STOP buttons tested.'),
  T('Cầm tay cầm đúng cách, ngón giữ công tắc ENABLE 3 vị trí (giữ nhẹ = bật servo; bóp mạnh hoặc thả = tắt).', 'Hold the pendant correctly, fingers on the 3-position ENABLE switch (light = servo on; squeeze hard or release = off).'),
  T('Chế độ TEACH khi dạy / chạy từng bước (tốc độ bị giới hạn); chỉ chuyển sang PLAY khi mọi người đã ra khỏi vùng robot.', 'TEACH for jogging / step testing (speed limited); switch to PLAY only when everyone is clear.'),
  T('Không xoay khớp B và T quá mức để không đứt dây dụng cụ; kiểm tra nam châm và dây khí / điện trước khi chạy.', 'Do not over-rotate axes B and T; check the magnet and its cabling before running.'),
];

const DIFF = {
  all: [
    [T('Va chạm', 'Collision'), T('Mô phỏng dừng robot, báo ALARM 4315 (mã giả định).', 'Simulator stops the robot, raises ALARM 4315 (assumed code).'), T('Robot thật có thể hỏng vật / dụng cụ; mã alarm theo sách hướng dẫn thật.', 'The real robot may damage parts / tool; alarm codes per the real manual.')],
    [T('ENABLE', 'ENABLE'), T('Phím Space = nhẹ, Shift+Space = bóp mạnh.', 'Space = light, Shift+Space = hard squeeze.'), T('Công tắc 3 vị trí bằng tay, có lực bóp thật.', 'A real 3-position switch with physical force.')],
    [T('Thời gian', 'Timing'), T('Bước mô phỏng cố định, nhanh hơn / chậm hơn máy thật; có thể chỉnh tốc độ mô phỏng.', 'Fixed simulation step, faster / slower than the machine.'), T('Quán tính, gia tốc thật; đo lại thời gian bằng đồng hồ.', 'Real inertia and acceleration; re-measure times.')],
    [T('Nam châm', 'Magnet'), T('Hút khi TCP chạm mặt trên vật, sai số ≤ 16 mm.', 'Picks when the TCP touches the top face within 16 mm.'), T('Lực hút phụ thuộc khe hở, bề mặt, nguồn; có thể rơi vật.', 'Pull depends on gap, surface, supply; the part may drop.')],
  ],
  b1: [[T('Tọa độ', 'Coordinates'), T('Hệ USER song song hệ BASE (giả định).', 'USER frame parallel to BASE (assumed).'), T('Hệ USER do người dùng dạy 3 điểm, ghi lại giá trị thật.', 'USER frame is taught with 3 points; record the real values.')],
    [T('Ngõ ra', 'Outputs'), T('OUT#1 bật nam châm, Q4..Q7 là đèn ảo.', 'OUT#1 is the magnet, Q4..Q7 are virtual lamps.'), T('Đo bằng đèn Control Panel thật; ghi nhãn thực tế.', 'Check the real Control Panel lamps; record real labels.')]],
  b2: [[T('MPE720', 'MPE720'), T('Các hộp thoại rút gọn (Module Configuration, SVC, Test Run).', 'Simplified dialogs (Module Configuration, SVC, Test Run).'), T('Thực hiện đúng các bước trong phần mềm thật; ghi lại cảnh báo thật.', 'Follow the real software; note the real warnings.')],
    [T('Ethernet', 'Ethernet'), T('Khung MSG-SNDE giả lập, mã lỗi giả định.', 'Simulated MSG-SNDE frame, assumed error codes.'), T('Dùng địa chỉ IP thật (192.168.1.x), kiểm tra bằng ping.', 'Use the real IP (192.168.1.x); verify with ping.')]],
  b3: [[T('Servo trục', 'Axis servo'), T('Tự dò zero kiểu 19; quay quá 360° báo alarm 0xA9 (giả định).', 'Zero return method 19; no sensor within 360° raises 0xA9 (assumed).'), T('Cảm biến zero thật, dừng đúng điểm; mô tả hành trình thật.', 'Real zero sensors; describe the real stroke.')],
    [T('Đơn vị', 'Units'), T('Motion dùng đơn vị 0.1 (MOV[A1]900 = 90°).', 'Motion in 0.1 units (MOV[A1]900 = 90°).'), T('Theo tham số Fixed Parameter thật (reference unit).', 'Follows the real Fixed Parameters (reference unit).')]],
  b4: [[T('UDP', 'UDP'), T('Gói và mã lỗi đơn giản hóa.', 'Simplified packets and error codes.'), T('Dùng Wireshark / chương trình Qt thật để kiểm tra.', 'Verify with Wireshark / the real Qt program.')]],
  bx: [[T('Camera', 'Camera'), T('Camera 3D ảo nhận diện hoàn hảo.', 'The virtual 3D camera recognises perfectly.'), T('Ánh sáng, hiệu chuẩn ảnh hưởng độ chính xác thật.', 'Lighting and calibration affect the real accuracy.')]],
};

export function buildStationSheetHtml(sheetId, lang = 'vi', info = {}) {
  const sheet = SHEETS.find((s) => s.id === sheetId), vi = lang !== 'en', S = (a, b) => (vi ? a : b);
  const rows = sheet.steps.map((st, i) => `<tr class="st"><td class="n">${i + 1}</td><td><span class="box"></span></td><td><b>${esc(L(st.title, lang))}</b><div>${esc(L(st.how, lang))}</div><div class="exp">${esc(S('Kết quả đúng: ', 'Expected: ') + L(st.expect, lang))}</div></td><td class="note"><span class="box"></span> ${esc(S('Giống mô phỏng', 'Same as simulator'))}<br><span class="box"></span> ${esc(S('Khác (ghi bên dưới)', 'Different (note below)'))}<div class="ln"></div><div class="ln"></div></td></tr>`).join('');
  const diff = [...DIFF.all, ...(DIFF[sheetId] || [])].map((d) => `<tr><td><b>${esc(L(d[0], lang))}</b></td><td>${esc(L(d[1], lang))}</td><td>${esc(L(d[2], lang))}</td><td class="note"><div class="ln"></div></td></tr>`).join('');
  return `<!doctype html><html lang="${vi ? 'vi' : 'en'}"><head><meta charset="utf-8"><title>${esc(S('Phiếu thao tác trạm thật', 'Real-station worksheet'))} - ${esc(L(sheet.title, lang))}</title><style>
body{font:13px/1.35 "Times New Roman",serif;margin:18px;color:#000}h1{font-size:18px;text-align:center;margin:0 0 4px}h2{font-size:14px;margin:14px 0 4px;border-bottom:1px solid #000}table{border-collapse:collapse;width:100%}td,th{border:1px solid #444;padding:4px 6px;vertical-align:top}th{background:#e6e6e6}
.box{display:inline-block;width:13px;height:13px;border:1.5px solid #000;vertical-align:-2px;margin-right:4px}.n{width:24px;text-align:center}.exp{color:#333;font-style:italic;margin-top:2px}.note{width:34%}.ln{border-bottom:1px solid #888;height:20px}.info td{border:none;padding:2px 6px}.pr{margin:10px 0}@media print{.pr{display:none}body{margin:8mm}tr{break-inside:avoid}}</style></head><body>
<div class="pr"><button onclick="window.print()">${esc(S('In phiếu', 'Print'))}</button></div>
<h1>${esc(S('PHIẾU THAO TÁC TRÊN TRẠM THẬT', 'REAL-STATION WORKSHEET'))}</h1><div style="text-align:center"><b>${esc(L(sheet.title, lang))}</b></div>
<table class="info"><tr><td>${esc(S('Họ tên', 'Name'))}: ${esc(info.name || '................................')}</td><td>MSSV: ${esc(info.mssv || '..................')}</td><td>${esc(S('Nhóm', 'Group'))}: ${esc(info.group || '..........')}</td><td>${esc(S('Ngày', 'Date'))}: ......../......../........</td></tr></table>
<h2>${esc(S('A. An toàn trước khi thao tác', 'A. Safety before starting'))}</h2><table>${SAFETY.map((s, i) => `<tr><td class="n">${i + 1}</td><td><span class="box"></span></td><td>${esc(L(s, lang))}</td></tr>`).join('')}</table>
<h2>${esc(S('B. Các bước thực hiện (theo thứ tự tờ thí nghiệm)', 'B. Steps (in the order of the lab sheet)'))}</h2><table><tr><th>#</th><th>✓</th><th>${esc(S('Thao tác và kết quả đúng', 'Action and expected result'))}</th><th>${esc(S('Đối chiếu với phòng lab ảo / ghi chú', 'Compare with the virtual lab / notes'))}</th></tr>${rows}</table>
<h2>${esc(S('C. Khác biệt giữa phòng lab ảo và trạm thật (điền khi quan sát)', 'C. Virtual lab vs real station (fill in while observing)'))}</h2><table><tr><th>${esc(S('Nội dung', 'Topic'))}</th><th>${esc(S('Phòng lab ảo', 'Virtual lab'))}</th><th>${esc(S('Trạm thật (dự kiến)', 'Real station (expected)'))}</th><th>${esc(S('Quan sát thực tế', 'Observed'))}</th></tr>${diff}</table>
<h2>${esc(S('D. Ghi chú chung / sự cố', 'D. General notes / incidents'))}</h2>${'<div class="ln"></div>'.repeat(5)}
<p style="margin-top:14px">${esc(S('Giáo viên xác nhận', 'Instructor sign-off'))}: ............................................</p></body></html>`;
}
