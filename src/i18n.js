// ============================================================================
// i18n.js - Chuỗi giao diện hai ngôn ngữ (VI | EN). Đổi ngôn ngữ có hiệu lực ngay,
// không tải lại trang. Mỗi khóa có { vi, en }. Dùng tr('khóa', ...đối số).
// Chuỗi có {0}, {1} sẽ được thay bằng đối số.
// ============================================================================

let lang = 'vi';
const S = {};
export function add(obj) { Object.assign(S, obj); }
export function setLang(l) { lang = l === 'en' ? 'en' : 'vi'; }
export function getLang() { return lang; }
export function tr(key, ...args) {
  const e = S[key];
  if (!e) return key;
  let s = e[lang] || e.vi || key;
  args.forEach((a, i) => { s = s.split('{' + i + '}').join(a); });
  return s;
}
/** Danh sách khóa chưa có bản dịch (dùng trong kiểm thử). */
export function missing() {
  return Object.keys(S).filter((k) => !S[k].vi || !S[k].en);
}
export function allKeys() { return Object.keys(S); }

add({
  lang: { vi: 'vi', en: 'en' },
  'sign.title': { vi: 'PHÒNG THÍ NGHIỆM KỸ THUẬT ROBOT', en: 'ROBOTICS ENGINEERING LABORATORY' },
  'poster.safety.title': { vi: 'AN TOÀN KHI DÙNG ROBOT', en: 'ROBOT SAFETY' },
  'poster.safety.1': { vi: 'Không đưa cơ thể vào vùng làm việc của robot.', en: 'Keep your body out of the robot workspace.' },
  'poster.safety.2': { vi: 'Đọc kỹ hướng dẫn, chưa hiểu thì chưa vận hành.', en: 'Read the manual; do not operate until you understand.' },
  'poster.safety.3': { vi: 'Chỉnh tốc độ vừa phải, luôn quan sát robot.', en: 'Use moderate speed and always watch the robot.' },
  'poster.safety.4': { vi: 'Có sự cố: nhấn nút dừng khẩn màu đỏ.', en: 'In an emergency, press the red stop button.' },
  'poster.dh.title': { vi: 'BẢNG DH (SỐ GẦN ĐÚNG)', en: 'DH TABLE (APPROXIMATE)' },
  'poster.dh.note': { vi: 'Đơn vị mm và độ. Đây là số tự chọn để mô phỏng, không phải số của hãng.', en: 'Units: mm and degrees. Values are chosen for the simulation, not manufacturer data.' },
  'hmi.title': { vi: 'HMI TRẠM ROBOT', en: 'ROBOT STATION HMI' },
  'hmi.sub': { vi: 'Sẵn sàng', en: 'Ready' },
  'bin.common': { vi: 'THÙNG CHUNG', en: 'COMMON' },
  'bin.red': { vi: 'ĐỎ', en: 'RED' },
  'bin.green': { vi: 'XANH LÁ', en: 'GREEN' },
  'bin.blue': { vi: 'XANH DƯƠNG', en: 'BLUE' },
});
