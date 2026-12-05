// ============================================================================
// ui.js - Giao diện: thanh trên, cột thẻ bên trái, tay cầm bên phải, thanh dưới
// (nút bấm, hộp I/O, nhật ký), cửa sổ camera, màn hình chào. Mọi thao tác bấm
// đều đi qua Pendant.press / hàm của Controller, giống bài kiểm thử Node.
// ============================================================================
import { tr, add, getLang, setLang } from './i18n.js';
import { SHEETS, L } from './manual.js';
import { SAMPLE_PC_CODE, sampleProgram2, sampleProgram3, Program } from './lab.js';
import { DHP, LIMITS_DEG, JOINT_NAMES, COLORS, LAYOUT, IO } from './config.js';
import { DEG } from './math.js';
import { poseToArrayDeg } from './robot.js';
import { McPanel } from './ui_mc.js';
import { YrcPanel } from './ui_yrc.js';
import { IoChart } from './iochart.js';
import { FaultPanel } from './ui_faults.js';
import { buildReportModel, buildDocx } from './report.js';
import { buildStationSheetHtml } from './stationsheet.js';
import { openCheckDialog } from './checker.js';

const S = (vi, en) => ({ vi, en });
add({
  'ui.title': S('Phòng thí nghiệm Robot ảo', 'Virtual Robot Laboratory'),
  'ui.guide': S('Hướng dẫn', 'Guide'),
  'ui.light': S('Sáng', 'Light'), 'ui.dark': S('Tối', 'Dark'),
  'ui.compact': S('Thu gọn tay cầm (P)', 'Collapse pendant (P)'),
  'ui.expand': S('Mở tay cầm (P)', 'Expand pendant (P)'),
  'st.teach': S('TEACH', 'TEACH'), 'st.play': S('PLAY', 'PLAY'),
  'st.servo.on': S('SERVO ON', 'SERVO ON'), 'st.servo.ready': S('SẴN SÀNG', 'READY'), 'st.servo.off': S('SERVO OFF', 'SERVO OFF'),
  'st.estop': S('DỪNG KHẨN', 'E-STOP'),
  'st.idle': S('DỪNG', 'STOP'), 'st.running': S('ĐANG CHẠY', 'RUNNING'), 'st.paused': S('TẠM DỪNG', 'HOLD'), 'st.done': S('XONG', 'DONE'), 'st.error': S('LỖI', 'ERROR'),
  'st.joint': S('JOINT', 'JOINT'), 'st.base': S('CARTESIAN', 'CARTESIAN'), 'st.tool': S('TOOL', 'TOOL'), 'st.user': S('USER', 'USER'),
  'card.lab': S('Bài thí nghiệm', 'Experiments'),
  'card.robot': S('Robot', 'Robot'),
  'card.pc': S('Lập trình PC', 'PC programming'),
  'card.mc': S('MP3300', 'MP3300'),
  'card.guide': S('Hướng dẫn', 'Guide'),
  'rep.title': S('Báo cáo Word (mục 5)', 'Word report (section 5)'), 'rep.name': S('Họ và tên', 'Name'), 'rep.mssv': S('MSSV', 'Student ID'), 'rep.cls': S('Lớp', 'Class'), 'rep.group': S('Nhóm', 'Group'),
  'rep.ans': S('Trả lời câu {0}', 'Answer to question {0}'), 'rep.comment': S('Nhận xét', 'Comments'), 'rep.conclusion': S('Kết luận', 'Conclusion'),
  'rep.snap': S('Chụp ảnh cảnh', 'Capture scene'), 'rep.snapio': S('Chụp biểu đồ I/O', 'Capture I/O chart'), 'rep.station': S('In phiếu trạm thật', 'Print real-station sheet'), 'rep.export': S('Xuất báo cáo Word', 'Export Word report'),
  'rep.shots': S('{0} ảnh', '{0} image(s)'), 'rep.cap.scene': S('Ảnh kết quả {0}', 'Result image {0}'), 'rep.cap.io': S('Biểu đồ thời gian I/O', 'I/O timing chart'),
  'card.io': S('Biểu đồ I/O', 'I/O chart'), 'card.flt': S('Chế độ lỗi', 'Fault mode'),
  'lab.pick': S('Chọn bài', 'Choose lab'),
  'lab.progress': S('Hoàn thành {0}/{1} bước', 'Completed {0}/{1} steps'),
  'lab.total': S('Tổng: {0}/{1} bước', 'Total: {0}/{1} steps'),
  'lab.purpose': S('Mục đích', 'Purpose'), 'lab.equip': S('Thiết bị', 'Equipment'), 'lab.theory': S('Cơ sở lý thuyết', 'Theory'),
  'lab.steps': S('Trình tự', 'Procedure'), 'lab.questions': S('Câu hỏi báo cáo', 'Report questions'),
  'lab.how': S('Cách làm', 'How to'), 'lab.expect': S('Kết quả đúng', 'Expected result'),
  'lab.hint': S('Chỉ chỗ bấm', 'Show me where'),
  'lab.stepdone': S('Đạt bước: {0}', 'Step passed: {0}'),
  'lab.reset': S('Xóa tiến độ', 'Clear progress'),
  'lab.allDone': S('Hoàn thành cả 4 bài!', 'All 4 labs completed!'),
  'rb.dh': S('Bảng DH (số tự chọn)', 'DH table (chosen values)'),
  'rb.joints': S('Góc khớp (độ)', 'Joint angles (deg)'),
  'rb.pose': S('Đầu dụng cụ (mm, độ)', 'Tool tip (mm, deg)'),
  'rb.labels': S('Hiện nhãn khớp và mũi tên ±', 'Show joint labels and +/- arrows'),
  'rb.limits': S('Giới hạn', 'Limits'),
  'pc.run': S('Chạy', 'Run'), 'pc.stop': S('Dừng', 'Stop'), 'pc.sample': S('Mã mẫu Bài 4', 'Bài 4 sample'),
  'pc.api': S('API: robot.moveJ/moveL/ik/home/joints/pose, lab.out/in/camera.snap/score, sleep, print.', 'API: robot.moveJ/moveL/ik/home/joints/pose, lab.out/in/camera.snap/score, sleep, print.'),
  'pc.err': S('Lỗi ở dòng {0}: {1}', 'Error at line {0}: {1}'),
  'pc.ok': S('Chạy xong.', 'Finished.'),
  'pc.stopped': S('Đã dừng.', 'Stopped.'),
  'gd.keys': S('Phím tắt', 'Shortcuts'),
  'gd.keys.txt': S('Space (giữ) = thanh ENABLE · P = thu gọn tay cầm · L = sáng/tối · 1-5 = góc nhìn · kéo chuột xoay, Shift+kéo dịch, lăn chuột zoom.', 'Space (hold) = ENABLE bar · P = collapse pendant · L = light/dark · 1-5 = views · drag to orbit, Shift+drag to pan, wheel to zoom.'),
  'gd.flow': S('Cách dạy một điểm', 'Teaching a point'),
  'gd.flow.txt': S('Chạy tay tới điểm → MOTION TYPE → gõ tốc độ → INSERT → ENTER. DELETE và MODIFY cũng phải bấm ENTER. INFORM LIST để chọn lệnh khác.', 'Jog to the point → MOTION TYPE → type speed → INSERT → ENTER. DELETE and MODIFY also need ENTER. INFORM LIST picks other commands.'),
  'gd.prog': S('Chương trình', 'Program'),
  'gd.save': S('Lưu .txt', 'Save .txt'), 'gd.open': S('Mở .txt', 'Open .txt'), 'gd.new': S('Chương trình trống', 'New empty program'),
  'gd.s2': S('Nạp mẫu Bài 2', 'Load Lab 2 sample'), 'gd.s3': S('Nạp mẫu Bài 3', 'Load Lab 3 sample'),
  'gd.note': S('Lưu ý: số I/O và bố trí trạm là giả định, đối chiếu với hình H01-H05 của phòng thí nghiệm thật. Thông báo của robot hiển thị bằng tiếng Việt.', 'Note: I/O numbers and station layout are assumptions; compare with the real lab figures H01-H05. Robot messages are shown in Vietnamese.'),
  'bt.panel': S('Bảng nút', 'Button panel'),
  'bt.tray': S('Vật lên khay', 'Object to tray'),
  'bt.belt': S('Thả vật lên băng', 'Put object on belt'),
  'bt.clear': S('Xóa hết vật', 'Clear objects'),
  'bt.snap': S('Chụp camera', 'Camera snap'),
  'bt.cam': S('Cửa sổ camera', 'Camera window'),
  'bt.reset': S('Đặt lại trạm', 'Reset station'),
  'bt.speed': S('Tốc độ mô phỏng', 'Sim speed'),
  'bt.score': S('Điểm', 'Score'),
  'io.title': S('Hộp I/O', 'I/O box'),
  'io.in': S('Ngõ vào IN#', 'Inputs IN#'), 'io.out': S('Ngõ ra OT#', 'Outputs OT#'),
  'log.title': S('Nhật ký sự kiện', 'Event log'),
  'cam.title': S('Camera 3D (nhìn xuống)', '3D camera (top view)'),
  'cam.none': S('Chưa chụp. Bấm "Chụp camera".', 'No snapshot yet. Press "Camera snap".'),
  'wel.title': S('Phòng thí nghiệm Robot ảo', 'Virtual Robot Laboratory'),
  'wel.sub': S('Trạm robot Yaskawa 6 trục mô phỏng. Nhập họ tên và MSSV để lưu tiến độ trên máy này.', 'Simulated 6-axis Yaskawa-style station. Enter your name and student ID to keep progress on this computer.'),
  'wel.name': S('Họ và tên', 'Full name'), 'wel.id': S('MSSV', 'Student ID'),
  'wel.go': S('Vào phòng thí nghiệm', 'Enter the lab'),
  'score.fmt': S('Thùng chung {0} · đúng màu {1} · sai {2} · trên khay {3} · trên băng {4}', 'Common {0} · correct {1} · wrong {2} · on tray {3} · on belt {4}'),
  'pd.mode': S('Khóa PLAY/TEACH', 'PLAY/TEACH key'),
  'ui.sub': S('Trạm R6-01 · robot 6 trục · bản sao số', 'Station R6-01 · 6-axis robot · digital twin'),
  'ui.collapse': S('Ẩn tay cầm', 'Hide pendant'), 'ui.expand': S('Mở rộng', 'Expand'), 'ui.pdtab': S('Tay cầm', 'Pendant'),
  'lab.steps.n': S('{0}/{1} bước', '{0}/{1} steps'),
  'pd.title': S('TAY CẦM LẬP TRÌNH', 'PROGRAMMING PENDANT'),
  'pd.job': S('chương trình', 'program'), 'pd.robot': S('vị trí', 'position'), 'pd.inout': S('vào / ra', 'in / out'),
  'lab.watch': S('▶ Xem tự làm', '▶ Watch it done'), 'lab.watch.stop': S('■ Dừng xem', '■ Stop watching'),
  'bt.pal': S('Vật lên palette', 'Object to palette'),
  'bt.belt': S('Vật lên băng tải', 'Object on conveyor'),
  'bt.pal2': S('Đặt vật 1.2a (A1, A2)', 'Objects 1.2a (A1, A2)'), 'bt.pal3': S('Đặt vật 1.2b (A1–A3)', 'Objects 1.2b (A1–A3)'),
  'pd.jobs': S('Chọn job', 'Select job'), 'pd.newjob': S('+ Job', '+ Job'),
  'pd.new': S('Mới', 'New'), 'pd.sample': S('Mẫu', 'Sample'), 'pd.save': S('Lưu', 'Save'), 'pd.open': S('Mở', 'Open'),
  'k.coord': S('hệ tọa độ', 'frame'), 'k.cancel': S('hủy', 'cancel'), 'k.select': S('chọn', 'select'),
  'k.bwd': S('lùi', 'back'), 'k.fwd': S('tiến', 'fwd'), 'k.ins': S('thêm', 'add'), 'k.del': S('xóa', 'del'), 'k.mod': S('sửa', 'edit'),
  'vw.all': S('Toàn cảnh', 'Overview'), 'vw.robot': S('Robot', 'Robot'), 'vw.belt': S('Băng tải', 'Conveyor'),
  'vw.tray': S('Khay + camera', 'Tray + camera'), 'vw.panel': S('Bảng điều khiển', 'Control panel'), 'vw.cam': S('Camera', 'Camera'),
  'bt.tray4': S('4 vật', '4 objects'), 'bt.clear2': S('Dọn', 'Clear'),
  'pnl.title': S('BẢNG ĐIỀU KHIỂN', 'CONTROL PANEL'), 'pnl.io': S('HỘP I/O', 'I/O BOX'), 'pnl.iohint': S('gạt IN#3–8', 'toggle IN#3-8'), 'pnl.log': S('NHẬT KÝ SỰ KIỆN', 'EVENT LOG'),
  'gd.station': S('Trạm', 'Station'),
});

const h = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v === true) e.setAttribute(k, '');
    else if (v !== false && v != null) e.setAttribute(k, v);
  }
  for (const c of kids.flat()) if (c != null) e.append(c.nodeType ? c : document.createTextNode(c));
  return e;
};
const $ = (s, r = document) => r.querySelector(s);

export class UI {
  constructor(app) {
    this.app = app;                       // { ctl, pendant, engine, station, progress, store, actions }
    this.ctl = app.ctl; this.pd = app.pendant;
    this.sheetId = app.store.sheet || 'b1';
    this.openStep = null;
    this.logCount = 0;
    this.camSnap = null;
    this.pcLine = 0;
    this.closed = app.store.closed || {};
    this._build();
  }

  // ------------------------------------------------------------------ dựng khung
  _build() {
    this.gl = [];                          // chữ chú thích đổi theo ngôn ngữ
    this._buildTop();
    this._buildLeft();
    this._buildPendant();
    this._buildStage();
    this._buildBottom();
    this.applyLang();
  }

  _buildTop() {
    const top = $('#top');
    top.innerHTML = '';
    this.el = {};
    top.append(
      h('div', { class: 'brand' }, h('h1', { id: 't_title' }), h('span', { class: 'subt', id: 't_sub' })),
      h('div', { class: 'mid' },
        this.el.cMode = h('span', { class: 'chip' }),
        this.el.cServo = h('span', { class: 'chip' }),
        this.el.cRun = h('span', { class: 'chip' }),
        this.el.cCoord = h('span', { class: 'chip' }),
        this.el.cJob = h('span', { class: 'job' })),
      h('div', { class: 'rt' },
        this.el.seg = h('span', { class: 'seg' },
          this.el.bVi = h('button', { onclick: () => this.app.actions.setLang('vi') }, 'VI'),
          this.el.bEn = h('button', { onclick: () => this.app.actions.setLang('en') }, 'EN')),
        this.el.bTheme = h('button', { onclick: () => this.app.actions.toggleTheme() }),
        this.el.bGuide = h('button', { id: 'bguide', onclick: () => this.setTab('guide') }),
        this.el.who = h('span', { class: 'chip' })),
    );
  }

  /** Khung có thanh tiêu đề nền xám (dùng cho ba ô dưới khung 3D). */
  frame(id, bodyEl) {
    return h('div', { class: 'frame', id: 'card_' + id },
      h('div', { class: 'fh' }, h('span', { id: 'hd_' + id }), h('small', { id: 'hs_' + id })),
      h('div', { class: 'fb' }, bodyEl));
  }

  // ---- cột trái: bốn thẻ chuyển trang, mỗi lúc một trang -------------------------------
  _buildLeft() {
    const tabs = $('#tabs'), pages = $('#pages');
    tabs.innerHTML = ''; pages.innerHTML = '';
    this.el.lab = h('div', { id: 'labbody' });
    this.el.rb = h('div', { id: 'rbbody' });
    this.el.mc = h('div', { id: 'mcbody' });
    this.el.pc = h('div', { id: 'pcbody' });
    this.el.io = h('div', { id: 'iobody' });
    this.el.flt = h('div', { id: 'fltbody' });
    this.el.gd = h('div', { id: 'gdbody' });
    this.tabBtn = {}; this.pageEl = {};
    for (const [id, el] of [['lab', this.el.lab], ['robot', this.el.rb], ['mc', this.el.mc], ['pc', this.el.pc], ['io', this.el.io], ['flt', this.el.flt], ['guide', this.el.gd]]) {
      this.tabBtn[id] = h('button', { id: 'tab_' + id, 'data-key': 'TAB_' + id, onclick: () => this.setTab(id) });
      tabs.append(this.tabBtn[id]);
      this.pageEl[id] = h('div', { class: 'page', id: 'page_' + id }, el);
      pages.append(this.pageEl[id]);
    }
    this._buildRobotCard();
    this.mcPanel = new McPanel(this.app, this.el.mc);
    this._buildPcCard();
    this.ioChart = new IoChart({ recorder: this.app.ctl.recorder }, this.el.io);
    this.faultPanel = new FaultPanel(this.app, this.el.flt);
    this._buildGuideCard();
    this.setTab(this.app.store.tab || 'lab');
  }
  setTab(id) {
    this.tab = id; this.app.store.tab = id;
    for (const k of Object.keys(this.tabBtn)) { this.tabBtn[k].classList.toggle('act', k === id); this.pageEl[k].classList.toggle('show', k === id); }
    $('#pages').scrollTop = 0;
  }

  // ---- trang Bài thí nghiệm ----------------------------------------------------------
  renderLab() {
    const lang = getLang(), el = this.el.lab, pr = this.app.progress;
    const tot = pr.count();
    el.innerHTML = '';
    el.append(
      h('div', { class: 'pghd' }, h('b', {}, tr('card.lab')), h('span', { id: 'lab_cnt' }, tr('lab.steps.n', tot.done, tot.total))),
      h('div', { class: 'bar' }, h('i', { style: `width:${(100 * tot.done) / tot.total}%` })));
    if (tot.done === tot.total) el.append(h('p', { style: 'color:var(--ok);font-weight:700' }, tr('lab.allDone')));
    const cur0 = pr.current(this.sheetId);
    for (const sheet of SHEETS) {
      const c = pr.count(sheet.id), sel = this.sheetId === sheet.id && !this.labCollapsed;
      const [lab, ...rest] = L(sheet.title, lang).split('. ');
      el.append(h('div', { class: 'labrow' + (sel ? ' sel' : '') + (c.done === c.total ? ' done' : ''), 'data-lab': sheet.id,
        onclick: () => { if (this.sheetId === sheet.id) this.labCollapsed = !this.labCollapsed; else { this.sheetId = sheet.id; this.labCollapsed = false; this.openStep = null; } this.app.store.sheet = this.sheetId; this.renderLab(); } },
        h('span', { class: 'no' }, c.done === c.total ? '✓' : sheet.id.slice(1)),
        h('span', { class: 'tt' }, h('small', {}, lab.toUpperCase()), rest.join('. ')),
        h('span', { class: 'ct' }, `${c.done}/${c.total}`), h('span', { class: 'ct' }, sel ? '▾' : '▸')));
      if (!sel) continue;
      const d = h('div', { class: 'labdet' });
      const sec = (key, body) => { d.append(h('h4', {}, tr(key))); d.append(body); };
      const watching = window.__watching === sheet.id;
      d.append(h('div', { class: 'btnrow' }, h('button', { class: 'watch', 'data-key': 'WATCH_' + sheet.id, onclick: () => window.__lab.watch(sheet.id) }, watching ? tr('lab.watch.stop') : tr('lab.watch'))));
      sec('lab.purpose', h('p', {}, L(sheet.purpose, lang)));
      sec('lab.equip', h('ul', {}, sheet.equip.map((x) => h('li', {}, L(x, lang)))));
      sec('lab.theory', h('ul', {}, sheet.theory.map((x) => h('li', {}, L(x, lang)))));
      const cur = pr.current(sheet.id);
      if (this.openStep == null) this.openStep = cur ? cur.id : null;
      d.append(h('h4', {}, tr('lab.steps')));
      sheet.steps.forEach((st, i) => {
        const done = pr.isDone(st.id), isCur = cur && cur.id === st.id, open = this.openStep === st.id;
        d.append(h('div', { class: 'step' + (done ? ' done' : '') + (isCur ? ' cur' : '') + (open ? ' open' : ''), 'data-step': st.id },
          h('div', { class: 'sh', onclick: () => { this.openStep = open ? '' : st.id; this.renderLab(); } },
            h('span', { class: 'no' }, done ? '✓' : String(i + 1)), h('b', {}, L(st.title, lang))),
          h('div', { class: 'sb' },
            h('div', { class: 'lbl' }, tr('lab.how')), h('div', {}, L(st.how, lang)),
            h('div', { class: 'lbl', style: 'margin-top:4px' }, tr('lab.expect')), h('div', {}, L(st.expect, lang)),
            st.hint.length ? h('button', { style: 'margin-top:5px', onclick: () => this.showHint(st.hint) }, tr('lab.hint')) : null)));
      });
      sec('lab.questions', h('ul', {}, sheet.questions.map((x) => h('li', {}, L(x, lang)))));
      sec('rep.title', this._reportForm(sheet));
      el.append(d);
    }
    el.append(h('div', { style: 'margin-top:8px' }, h('button', { onclick: () => { if (confirm(tr('lab.reset') + '?')) { this.app.progress.reset(); this.openStep = null; this.renderLab(); this.app.save(); } } }, tr('lab.reset'))));
  }

  /** "Chỉ chỗ bấm": các phím liên quan nháy viền cam 5 giây. */
  showHint(keys) {
    document.querySelectorAll('.blink').forEach((e) => e.classList.remove('blink'));
    if (keys.includes('BTN_RUNPC')) this.setTab('pc');
    if (this.app.store.compact && keys.some((k) => { const e = document.querySelector(`#pend [data-key="${k}"]`); return !!e; })) this.app.actions.toggleCompact();
    if (keys.some((k) => /^YRC_/.test(k))) this.setTab('pc');
    if (keys.some((k) => /^(MC_|MO_|MCBTN_|BOXSW|PANSW|BTN_TAKE)/.test(k))) this.setTab('mc');
    const els = [];
    for (const k of keys) for (const e of document.querySelectorAll(`[data-key="${k}"]`)) { e.classList.add('blink'); els.push(e); }
    if (els[0]) els[0].scrollIntoView({ block: 'nearest', inline: 'nearest' });
    clearTimeout(this._hintT);
    this._hintT = setTimeout(() => els.forEach((e) => e.classList.remove('blink')), 5000);
  }

  /** Chú thích của chế độ "Xem tự làm" (dải chữ trên khung 3D). */
  caption(text) {
    let c = $('#autocap');
    if (!c) { c = h('div', { id: 'autocap' }); document.body.append(c); }
    c.textContent = text; c.style.display = text ? 'block' : 'none';
  }
  toast(text) {
    const c = $('#cap');
    c.textContent = text; c.style.display = 'block';
    clearTimeout(this._toastT);
    this._toastT = setTimeout(() => { c.style.display = 'none'; }, 3200);
  }

  // ---- thẻ Robot -----------------------------------------------------------------
  _buildRobotCard() {
    const el = this.el.rb;
    el.innerHTML = '';
    this.el.dh = h('table', { class: 't mono' });
    this.el.jt = h('table', { class: 't mono' });
    this.el.pt = h('table', { class: 't mono' });
    el.append(h('div', { class: 'pghd' }, h('b', { id: 'rb_title' })), h('h4', { id: 'rb_dh' }), this.el.dh, h('h4', { id: 'rb_j' }), this.el.jt, h('h4', { id: 'rb_p' }), this.el.pt,
      h('label', { style: 'display:flex;gap:6px;margin-top:6px;align-items:center' },
        this.el.chkLab = h('input', { type: 'checkbox', checked: true, onchange: (e) => { this.app.station.showLabels = e.target.checked; this.app.store.labels = e.target.checked; } }),
        h('span', { id: 'rb_lab' })));
    this.el.chkLab.checked = this.app.store.labels !== false;
    this.app.station.showLabels = this.el.chkLab.checked;
    const rows = [['i', 'a', 'α', 'd', 'θ'], [1, 0, 90, DHP.d1, 'q1'], [2, DHP.a2, 0, 0, '90−q2'], [3, DHP.a3, 90, 0, 'q3'], [4, 0, -90, DHP.d4, 'q4'], [5, 0, 90, 0, 'B−90'], [6, 0, 0, DHP.d6, 'q6']];
    this.el.dh.append(...rows.map((r, i) => h('tr', {}, r.map((v) => h(i ? 'td' : 'th', {}, String(v))))));
    this.el.jt.append(h('tr', {}, ['', ...JOINT_NAMES].map((x) => h('th', {}, x))),
      h('tr', {}, [h('th', { id: 'rb_lim' }), ...LIMITS_DEG.map(([a, b]) => h('td', {}, `${a}…${b}`))]),
      this.el.jrow = h('tr', {}, [h('th', {}, 'q'), ...JOINT_NAMES.map(() => h('td', {}, '0'))]));
    this.el.pt.append(h('tr', {}, ['X', 'Y', 'Z', 'Rx', 'Ry', 'Rz'].map((x) => h('th', {}, x))), this.el.prow = h('tr', {}, [0, 0, 0, 0, 0, 0].map(() => h('td', {}, '0'))));
  }

  // ---- thẻ Lập trình PC -----------------------------------------------------------
  // ---- báo cáo Word (B4) ----
  _reportForm(sheet) {
    const app = this.app, R = (app.store.report = app.store.report || {}), f = (R[sheet.id] = R[sheet.id] || {});
    if (f.name == null) f.name = app.store.name || '';
    app.shots = app.shots || {}; const shots = (app.shots[sheet.id] = app.shots[sheet.id] || []);
    const inp = (k, ph, rows) => { const e = h(rows ? 'textarea' : 'input', { 'data-key': `REP_${sheet.id}_${k}`, placeholder: ph, rows: rows || null, class: 'repin', oninput: (ev) => { f[k] = ev.target.value; app.save && app.save(); } }); e.value = f[k] || ''; return e; };
    const ans = f.answers = f.answers || [];
    const cnt = h('span', { class: 'chip' }, tr('rep.shots', shots.length));
    const addShot = (data, w, hh, cap) => { const b = atob(data.split(',')[1]), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); shots.push({ data: u, mime: data.startsWith('data:image/jpeg') ? 'image/jpeg' : 'image/png', w, h: hh, caption: cap }); cnt.textContent = tr('rep.shots', shots.length); };
    const snap = () => app.wantShot = (d, w, hh) => d && addShot(d, w, hh, tr('rep.cap.scene', shots.length + 1));
    const snapIo = () => { const ic = this.ioChart; if (!ic) return; ic.draw(); addShot(ic.cv.toDataURL('image/png'), ic.cv.width, ic.cv.height, tr('rep.cap.io')); };
    const exp = () => {
      const m = buildReportModel({ ctl: app.ctl, progress: app.progress, sheetId: sheet.id, form: f, images: shots, pcCode: app.store.pcCode || '', lang: getLang() });
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([buildDocx(m)], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }));
      a.download = `BaoCao_${sheet.id.toUpperCase()}_${(f.mssv || f.name || 'SV').replace(/[^\w\-]+/g, '_')}.docx`; document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    };
    return h('div', { class: 'repbox' },
      h('div', { class: 'repgrid' }, inp('name', tr('rep.name')), inp('mssv', tr('rep.mssv')), inp('cls', tr('rep.cls')), inp('group', tr('rep.group'))),
      ...sheet.questions.map((q, i) => { const e = h('textarea', { 'data-key': `REP_${sheet.id}_ans${i}`, rows: 2, class: 'repin', placeholder: tr('rep.ans', i + 1), oninput: (ev) => { ans[i] = ev.target.value; app.save && app.save(); } }); e.value = ans[i] || ''; return e; }),
      inp('comment', tr('rep.comment'), 2), inp('conclusion', tr('rep.conclusion'), 2),
      h('div', { class: 'btnrow' }, h('button', { 'data-key': `REP_${sheet.id}_SHOT`, onclick: snap }, tr('rep.snap')), h('button', { 'data-key': `REP_${sheet.id}_IO`, onclick: snapIo }, tr('rep.snapio')), cnt,
        h('button', { 'data-key': `REP_${sheet.id}_STATION`, onclick: () => { const html = buildStationSheetHtml(sheet.id, getLang(), f), url = URL.createObjectURL(new Blob([html], { type: 'text/html' })); if (!window.open(url, '_blank')) { const a = document.createElement('a'); a.href = url; a.download = `PhieuTramThat_${sheet.id.toUpperCase()}.html`; document.body.append(a); a.click(); a.remove(); } } }, tr('rep.station')),
        h('button', { 'data-key': `REP_${sheet.id}_EXPORT`, class: 'watch', onclick: exp }, tr('rep.export'))));
  }

  _buildPcCard() {
    const el = this.el.pc;
    el.innerHTML = '';
    this.el.src = h('textarea', { id: 'pcsrc', spellcheck: false, rows: 10, oninput: () => { this._gutter(); this.app.store.pcCode = this.el.src.value; }, onscroll: () => { this.el.gut.scrollTop = this.el.src.scrollTop; } });
    this.el.gut = h('div', { id: 'gut' });
    this.el.src.value = this.app.store.pcCode || SAMPLE_PC_CODE;
    this.el.pcout = h('div', { id: 'pcout' });
    this.el.bRun = h('button', { id: 'bpcrun', 'data-key': 'BTN_RUNPC', onclick: () => this.app.actions.runPC(this.el.src.value) });
    this.el.bStop = h('button', { id: 'bpcstop', onclick: () => this.app.actions.stopPC() });
    this.el.bSample = h('button', { onclick: () => { this.el.src.value = SAMPLE_PC_CODE; this._gutter(); this.app.store.pcCode = SAMPLE_PC_CODE; } });
    const yroot = h('div', { id: 'yrcroot' });
    this.yrcPanel = new YrcPanel(this.app, yroot);
    el.append(h('details', { class: 'mcsec', open: '' }, h('summary', { id: 'yrc_sum' }), yroot),
      h('div', { class: 'pghd' }, h('b', { id: 'pc_title' })), this.el.pcApi = h('div', { style: 'font-size:11px;color:var(--ink2);margin-bottom:4px' }),
      h('div', { class: 'edwrap' }, this.el.gut, this.el.src),
      h('div', { class: 'btnrow', style: 'margin-top:4px' }, this.el.bRun, this.el.bStop, this.el.bSample),
      this.el.pcout);
    this._gutter();
  }
  _gutter(errLine = 0) {
    const n = this.el.src.value.split('\n').length;
    this.el.gut.innerHTML = '';
    for (let i = 1; i <= n; i++) this.el.gut.append(h('div', { class: i === errLine ? 'er' : '' }, String(i)));
    this.el.gut.scrollTop = this.el.src.scrollTop;
  }
  pcPrint(text, isErr = false) {
    const d = h('div', { class: isErr ? 'e' : '' }, text);
    this.el.pcout.append(d);
    this.el.pcout.scrollTop = 1e9;
  }
  pcClear() { this.el.pcout.innerHTML = ''; this._gutter(0); }
  pcError(line, msg) { this._gutter(line); this.pcPrint(tr('pc.err', line, msg), true); if (line) { const lh = parseFloat(getComputedStyle(this.el.src).lineHeight) || 16; this.el.src.scrollTop = Math.max(0, (line - 3) * lh); } }

  // ---- thẻ Hướng dẫn ---------------------------------------------------------------
  _buildGuideCard() {
    const el = this.el.gd;
    el.innerHTML = '';
    this.el.file = h('input', { type: 'file', accept: '.txt', style: 'display:none', onchange: (e) => this.app.actions.openFile(e.target.files[0]) });
    el.append(h('div', { class: 'pghd' }, h('b', { id: 'gd_title' })), h('h4', { id: 'gd_st' }),
      h('div', { class: 'btnrow' }, h('button', { id: 'b_belt', onclick: () => this.app.actions.belt() }), h('button', { id: 'b_reset', 'data-key': 'BTN_RESET', onclick: () => this.app.actions.reset() })),
      h('h4', { id: 'gd_k' }), h('p', { id: 'gd_kt' }), h('h4', { id: 'gd_f' }), h('p', { id: 'gd_ft' }), h('h4', { id: 'gd_p' }),
      h('div', { class: 'btnrow' },
        h('button', { id: 'g_save', onclick: () => this.app.actions.saveFile() }),
        h('button', { id: 'g_open', onclick: () => this.el.file.click() }),
        h('button', { id: 'g_new', onclick: () => this.app.actions.newProgram() }),
        h('button', { id: 'g_s2', onclick: () => this.app.actions.loadSample(2) }),
        h('button', { id: 'g_s3', onclick: () => this.app.actions.loadSample(3) })),
      this.el.file, h('p', { id: 'gd_n', style: 'color:var(--ink2);font-size:12px;margin-top:8px' }));
  }

  // ------------------------------------------------------------------ tay cầm Yaskawa
  /** Nút bấm của tay cầm; gắn data-key để "Chỉ chỗ bấm" và người dùng ảo tìm thấy. */
  _key(key, kids, cls = '') {
    const pd = this.pd;
    const b = h('button', { class: cls, 'data-key': key }, kids);
    // INTERLOCK / SHIFT: bấm nhanh bằng chuột thì "chốt" tới khi bấm phím kế tiếp (một chuột không giữ được hai phím)
    const sticky = key === 'INTERLOCK' || key === 'SHIFT';
    this._latched = this._latched || new Set();
    const down = (ev) => {
      ev.preventDefault();
      if (sticky && this._latched.has(key)) { this._latched.delete(key); b.classList.remove('dn', 'latch'); pd.press(key, false); return; }
      b.classList.add('dn'); b._t0 = performance.now(); b._trusted = ev.isTrusted;
      try { b.setPointerCapture(ev.pointerId); } catch (e) { /* bỏ qua */ }
      pd.press(key, true);
    };
    const up = () => {
      if (!b.classList.contains('dn') || (sticky && this._latched.has(key))) return;
      if (sticky && b._trusted && performance.now() - b._t0 < 350 && !this._latched.has(key)) { this._latched.add(key); b.classList.add('latch'); return; }
      b.classList.remove('dn');
      pd.press(key, false);
      if (!sticky && this._latched.size) {
        for (const k of this._latched) { pd.press(k, false); const e = document.querySelector(`#pd [data-key="${k}"]`); if (e) e.classList.remove('dn', 'latch'); }
        this._latched.clear();
      }
    };
    b.addEventListener('pointerdown', down);
    b.addEventListener('pointerup', up);
    b.addEventListener('pointercancel', up);
    b.addEventListener('lostpointercapture', up);
    return b;
  }
  /** Hai dòng chữ trên phím; dòng nhỏ (chú thích tiếng Việt/Anh) có thể đổi theo ngôn ngữ. */
  _lab2(big, small, smallKey) {
    const s = h('span', { class: 's' }, small || '');
    if (smallKey) this.gl.push({ el: s, key: smallKey });
    return [h('span', {}, big), s];
  }

  _buildPendant() {
    const root = $('#pend');
    root.innerHTML = '';
    const pd = this.pd, K = (k, kids, c) => this._key(k, kids, c), L2 = (b, s, sk) => this._lab2(b, s, sk);
    const pdEl = h('div', { class: 'pd', id: 'pd' });
    this.el.pdRoot = pdEl;
    // hàng trên: khóa PLAY/TEACH, START, HOLD, dừng khẩn
    this.el.kn = h('div', { class: 'kn', onclick: () => pd.press({ teach: 'MODE_PLAY', play: 'MODE_REMOTE', remote: 'MODE_TEACH' }[this.ctl.world.mode], true) });
    this.el.kPlay = K('MODE_PLAY', 'PLAY', 'ml pl');
    this.el.kTeach = K('MODE_TEACH', 'TEACH', 'ml te');
    this.el.kEstop = h('button', { class: 'es', 'data-key': 'ESTOP', title: 'E-STOP', onclick: () => pd.press('ESTOP', true) }, h('span'));
    const phead = h('div', { class: 'phead' }, h('i'), h('b', { id: 'pd_title' }),
      this.el.btnCompact = h('button', { id: 'bcompact', onclick: () => this.app.actions.toggleCompact() }));
    const ptop = h('div', { class: 'ptop' },
      h('div', { class: 'mode' }, (this.el.kRemote = K('MODE_REMOTE', 'REMOTE', 'ml rm')), this.el.kPlay, this.el.kn, this.el.kTeach),
      h('div', { class: 'rnd' }, K('START', '', 'st'), h('span', {}, 'START')),
      h('div', { class: 'rnd' }, K('HOLD', '', 'ho'), h('span', {}, 'HOLD')),
      this.el.kEstop);
    // màn hình
    this.el.sbar = h('div', { class: 'sbar' });
    this.el.smenu = h('div', { class: 'smenu' });
    this.el.shead = h('div', { class: 'shead' });
    this.el.sbody = h('div', { class: 'sbody' });
    this.el.sent = h('div', { class: 'sent' });
    this.el.smsg = h('div', { class: 'smsg' });
    const scr = this.el.scr = h('div', { class: 'scr' }, this.el.sbar,
      h('div', { class: 'smain' }, this.el.smenu, h('div', { class: 'scol' }, this.el.shead, this.el.sbody)),
      this.el.sent, this.el.mbar = h('div', { class: 'mbar' }, ...['DATA', 'EDIT', 'DISPLAY', 'UTILITY'].map((x) => h('span', {}, x))), this.el.smsg);
    // bàn phím theo tay cầm YKS-700E (nhãn tiếng Anh in hoa như máy thật)
    // phím chưa có chức năng trong mô phỏng: hiện thông báo thay vì im lặng
    const NA = (label, big, small, o = {}) => {
      const b = h('button', { class: 'na' + (o.cls ? ' ' + o.cls : ''), 'data-top': o.top || '', 'data-key': 'NA_' + label.replace(/\W+/g, '_'),
        onclick: () => pd.say(label + ': phím này chưa có chức năng trong bản mô phỏng.', 'info') }, [h('span', {}, big), small ? h('span', { class: 's' }, small) : null]);
      return b;
    };
    const fl = (key, big, small, top) => { const b = K(key, [h('span', {}, big), small ? h('span', { class: 's' }, small) : null], 'fl'); b.dataset.top = top; return b; };
    const dpad = h('div', { class: 'dpad' },
      K('UP', '▲', 'u'), K('LEFT', '◀', 'l'), K('RIGHT', '▶', 'r'), K('DOWN', '▼', 'd'), NA('ĐIỂM GIỮA', '', '', { cls: 'c' }));
    const naFl = (l, big, small, top) => NA(l, big, small, { cls: 'fl', top });
    const fn = h('div', { class: 'fn' },
      naFl('MULTI LAYOUT', 'LAYOUT', '', 'MULTI'), fl('COORD', 'COORD', '', 'TOOL SEL'), fl('DIRECT_OPEN', 'DIRECT', 'OPEN', ''), fl('PAGE', 'PAGE', '', 'GO BACK'), fl('AREA', 'AREA', '', 'LANGUAGE'),
      K('MAIN_MENU', [h('span', {}, 'MAIN'), h('span', { class: 's' }, 'MENU')], 'fk'), naFl('SIMPLE MENU', 'SIMPLE', 'MENU', 'ENTRY'), K('SERVO_ON_READY', [h('span', {}, 'SERVO'), h('span', { class: 's' }, 'ON READY')], 'fk'),
      NA('ASSIST', 'ASSIST', '', { cls: 'pu' }), K('CANCEL', 'CANCEL', 'fk'));
    const selk = K('SELECT', 'SELECT', 'selk');
    const names = [['S', 'X'], ['L', 'Y'], ['U', 'Z'], ['R', 'Rx'], ['B', 'Ry'], ['T', 'Rz']];
    const jk = (i, sign) => K(`J${i + 1}${sign === '+' ? '+' : '-'}`, [h('span', { class: 's' }, names[i][1] + sign), h('span', { class: 's' }, names[i][0] + sign)], 'jk');
    const off = (n, sign) => K(`E${n}${sign === '+' ? '+' : '-'}`, [h('span', { class: 's' }, (n === 7 ? 'E' : '8') + sign)], 'jk off');
    this.el.lv = [];
    const rk = (i, sign) => K(`J${i + 1}${sign === '+' ? '+' : '-'}`, [h('span', { class: 's' }, (sign === '+' ? '↻' : '↺') + ['X', 'Y', 'Z'][i - 3] + sign), h('span', { class: 's' }, names[i][0] + sign)], 'jk');
    const rnames = [['S', 'X'], ['L', 'Y'], ['U', 'Z']];
    void rnames;
    this.el.svLamp = h('div', { class: 'svl' }, 'SERVO ON');
    const jog = h('div', { class: 'jog' },
      h('div', { class: 'jgl' }, jk(0, '−'), jk(0, '+'), jk(1, '−'), jk(1, '+'), jk(2, '−'), jk(2, '+'), off(7, '−'), off(7, '+')),
      h('div', { class: 'spd' }, this.el.svLamp,
        K('HIGH_SPEED', [h('span', {}, 'HIGH'), h('span', {}, 'SPEED'), h('span', { class: 's' }, '⇞')], 'hs'),
        h('div', { class: 'msp' },
          K('HIGH', [h('span', {}, 'FAST'), h('span', { class: 's' }, '▲')], 'fk'),
          h('div', { class: 'mn' }, 'MANUAL SPEED'),
          K('LOW', [h('span', {}, 'SLOW'), h('span', { class: 's' }, '▽')], 'fk'))),
      h('div', { class: 'jgr' }, rk(3, '−'), rk(3, '+'), rk(4, '−'), rk(4, '+'), rk(5, '−'), rk(5, '+'), off(8, '−'), off(8, '+')));
    const nk = (c, small) => K(c, [h('span', {}, c), small ? h('span', { class: 's' }, small) : null], 'nk fl');
    const nn = (label, c, small) => NA(label, c, small, { cls: 'nk fl' });
    const ed = (k) => K(k, k, 'fk');
    const low = h('div', { class: 'low' },
      K('SHIFT', 'SHIFT', 'fl'), K('INTERLOCK', [h('span', {}, 'INTER'), h('span', { class: 's' }, 'LOCK')], 'pu'), nk('7', 'SYNCRO'), nk('8'), nk('9'), K('TEST_START', [h('span', {}, 'TEST'), h('span', { class: 's' }, 'START')], 'pu'), K('SHIFT', 'SHIFT', 'fl'),
      K('ROBOT', 'ROBOT', 'fk'), K('INFORM_LIST', [h('span', {}, 'INFORM'), h('span', { class: 's' }, 'LIST')], 'fk'), nk('4', 'SMOV'), nk('5'), nk('6'), K('BWD', 'BWD', 'pu'), K('FWD', 'FWD', 'pu'),
      NA('EX.AXIS', 'EX.AXIS', ''), NA('USAGE', 'USAGE', ''), nk('1'), nk('2', 'TOOL ON'), nn('3 · TOOL ON JOB', '3', 'TOOL ON JOB'), ed('DELETE'), ed('INSERT'),
      NA('AUX', 'AUX', ''), K('MOTION_TYPE', [h('span', {}, 'MOTION'), h('span', { class: 's' }, 'TYPE')], 'fk fl'), nk('0'), nk('.', 'TOOL OFF'), nn('− · TOOL OFF JOB', '−', 'TOOL OFF JOB'), ed('MODIFY'), ed('ENTER'));
    const kb = h('div', { class: 'kb' }, h('div', { class: 'kr1' }, dpad, fn, selk), h('div', { class: 'jogw' }, jog), low, h('div', { class: 'model' }, 'YKS-700E'));
    this.el.enable = K('ENABLE', 'ENABLE', 'enable');
    pdEl.append(ptop, h('div', { class: 'bez' }, scr), h('div', { class: 'grip l' }), h('div', { class: 'grip r' }), kb, this.el.enable);
    this.el.pdFit = h('div', { class: 'pdfit' }, pdEl);
    root.append(phead, this.el.pdFit);
    this.fitPendant();
    this._lastCoord = null;
  }

  /** Thu phóng cả tay cầm cho vừa chiều cao cột phải (thấy hết phím như tay cầm thật). */
  fitPendant() {
    const pend = document.getElementById('pend'), pd = this.el.pdRoot, fit = this.el.pdFit;
    if (!pend || !pd || !fit) return;
    fit.style.zoom = 1;
    const head = pend.querySelector('.phead');
    const availH = pend.clientHeight - (head ? head.offsetHeight : 0) - 22;
    const availW = pend.clientWidth - 30;
    const z = Math.max(0.6, Math.min(1, availH / pd.offsetHeight, availW / pd.offsetWidth));
    fit.style.zoom = z.toFixed(3);
  }

  updatePendant() {
    const v = this.pd.view(), st = v.status, w = this.ctl.world, run = this.ctl.run, A = this.app.actions;
    this.el.kTeach.classList.toggle('on', st.mode === 'teach');
    this.el.kPlay.classList.toggle('on', st.mode === 'play');
    this.el.kRemote.classList.toggle('on', st.mode === 'remote');
    this.el.kn.style.setProperty('--ang', { teach: '40deg', play: '-40deg', remote: '0deg' }[st.mode]);
    this.el.kEstop.classList.toggle('act', !!st.estop);
    this.el.enable.classList.toggle('dn', !!st.enable);
    this.el.svLamp.classList.toggle('on', st.servo === 'on' && !st.estop);
    const lvIdx = { LOW: 0, MED: 1, HIGH: 2 }[st.speed];
    this.el.lv.forEach((e, i) => e.classList.toggle('on', i === lvIdx));
    // thanh trạng thái trên màn hình
    const sb = this.el.sbar;
    sb.innerHTML = '';
    const stRun = { idle: 'STOP', running: 'RUN', paused: 'HOLD', done: 'STOP', error: 'ERROR' }[run.state] || 'STOP';
    sb.append(h('span', { class: st.mode === 'teach' ? 'te' : '' }, { teach: 'TEACH', play: 'PLAY', remote: 'REMOTE' }[st.mode]),
      h('span', {}, { joint: 'JOINT', base: 'CARTESIAN', tool: 'TOOL', user: 'USER' }[st.coord] || String(st.coord).toUpperCase()),
      h('span', {}, st.speed), h('span', { class: run.state === 'error' ? 'bad' : run.state === 'running' ? 'ok' : '' }, stRun),
      h('span', { title: 'Cấp bảo mật' }, st.security), h('span', { title: 'Chỉ số dụng cụ' }, 'T' + String(st.tool).padStart(2, '0')),
      h('span', { class: 'rt ' + (st.estop || st.alarmCode ? 'bad' : st.servo === 'on' ? 'ok' : '') }, st.estop ? 'E-STOP' : st.alarmCode ? 'ALARM' : 'SERVO' + (st.servo === 'on' ? '' : st.servo === 'ready' ? ' RDY' : ' OFF')));
    // đèn trên phím (Bảng 2): START sáng khi chạy, HOLD sáng khi dừng tạm, PAGE khi nhiều trang, DIRECT OPEN khi đang mở
    const lamp = (k, on) => { const e = document.querySelector(`#pd [data-key="${k}"]`); if (e) e.classList.toggle('lit', !!on); };
    this.el.mbar.classList.toggle('on', st.area === 1); this.el.smenu.classList.toggle('area', st.area === 0); this.el.smsg.classList.toggle('area', st.area === 3);
    lamp('START', run.state === 'running' && !run.test); lamp('HOLD', run.state === 'paused' || st.hold); lamp('PAGE', st.pageLamp); lamp('DIRECT_OPEN', st.directLamp);
    this.el.scr && (this.el.scr.style.filter = `brightness(${0.6 + st.bright * 0.1})`);
    this.el.svLamp.classList.toggle('blink', st.servo === 'ready');
    // chỉ dựng lại màn hình khi nội dung đổi (để bấm chạm trên màn hình không bị mất)
    const sig = JSON.stringify([v, this.ctl.jobNames()]);
    if (sig === this._scrSig) return;
    this._scrSig = sig;
    const T = (key, cls, ...kids) => {
      const e = h('div', { class: 'tch ' + (cls || ''), 'data-key': key }, ...kids);
      e.addEventListener('pointerdown', (ev) => { ev.preventDefault(); this.pd.press(key, true); });
      return e;
    };
    // menu chính bên trái màn hình (chạm)
    const sm = this.el.smenu;
    sm.innerHTML = '';
    const grpOf = { job: 'JOB', jobsel: 'JOB', jobnew: 'JOB', pvar: 'VARIABLE', gin: 'IN/OUT', gout: 'IN/OUT', robot: 'ROBOT', home: 'ROBOT' };
    for (const m of v.menu.tree) {
      const b = h('button', { class: grpOf[v.screen] === m.id ? 'on' : '', 'data-key': 'MENU_' + m.id }, m.id);
      b.addEventListener('pointerdown', (ev) => { ev.preventDefault(); this.pd.press('MENU_' + m.id, true); });
      sm.append(b);
    }
    const body = this.el.sbody, sh = this.el.shead;
    body.innerHTML = ''; sh.innerHTML = '';
    const ln = (text, cls = '') => h('span', { class: 'ln ' + cls }, text);
    const titles = { job: 'JOB CONTENT', jobsel: 'SELECT JOB', jobnew: 'CREATE NEW JOB', pvar: 'POSITION VARIABLE', gin: 'GENERAL PURPOSE INPUT', gout: 'GENERAL PURPOSE OUTPUT', robot: 'CURRENT POSITION', home: 'WORK HOME POS' };
    if (v.screen === 'job') {
      const j = v.job;
      sh.style.display = '';
      sh.append(h('b', {}, 'JOB: ' + j.name),
        h('select', { onchange: (e) => { if (e.target.value) A.loadSample(e.target.value); e.target.value = ''; } },
          h('option', { value: '' }, tr('pd.sample') + ' ▾'), h('option', { value: 'a21' }, tr('pd.sample') + ' 2.1')),
        h('button', { onclick: () => A.saveFile() }, tr('pd.save')),
        h('button', { onclick: () => this.el.file.click() }, tr('pd.open')));
      const lines = j.lines, rows = 7;
      const start = Math.max(0, Math.min(j.cursor - 3, lines.length - rows));
      for (let i = start; i < Math.min(lines.length, start + rows); i++) {
        const l = lines[i];
        body.append(ln(`${l.addr} ${l.text}`, (l.current ? 'cur' : '') + (l.running ? ' run' : '')));
      }
    } else {
      sh.style.display = '';
      sh.append(h('b', {}, titles[v.screen] || ''));
      if (v.screen === 'jobsel') {
        v.jobsel.names.forEach((n, i) => body.append(T('JSEL_' + i, 'ln' + (i === v.jobsel.cursor ? ' cur' : ''), (n === v.jobsel.cur ? '▶ ' : '  ') + n)));
      } else if (v.screen === 'jobnew') {
        const jn = v.jobnew;
        body.append(ln('JOB NAME : ' + (jn.name || '________') + (jn.vk ? '▌' : ''), jn.row === 0 ? 'cur' : ''), ln('   EXECUTE', jn.row === 1 ? 'cur' : ''));
        if (jn.vk) {
          const kb = h('div', { class: 'vk' });
          for (const row of jn.rows) kb.append(h('div', {}, ...[...row].map((ch) => T('VK_' + ch, 'vkk', ch))));
          kb.append(h('div', {}, T('VK_BS', 'vkk w', '⌫ BS')));
          body.append(kb);
        }
      } else if (v.screen === 'pvar') {
        const p = v.pvar;
        body.append(ln(`${p.name}        (PAGE ▶  SHIFT+PAGE ◀)`), ln('DATA TYPE : ' + p.type, 'cur'));
        JOINT_NAMES.forEach((n, i) => body.append(ln(`  ${n} : ${p.q ? p.q[i].toFixed(3).padStart(9) : '     ----'}`)));
        if (p.pop) body.append(h('div', { class: 'pop' }, p.pop.items.map((s, i) => h('div', { class: i === p.pop.index ? 'on' : '' }, s))));
      } else if (v.screen === 'robot') {
        const r = v.robot;
        r.names.forEach((n, i) => body.append(ln(`${n}: ${r.joints[i].toFixed(2).padStart(8)}   ${['X', 'Y', 'Z', 'Rx', 'Ry', 'Rz'][i]}: ${r.pose[i].toFixed(1).padStart(8)}`)));
      } else if (v.screen === 'gin' || v.screen === 'gout') {
        const io = v.io, out = v.screen === 'gout', arr = out ? io.out : io.in;
        const names = out ? { 1: 'nam châm', 2: 'băng tải', 3: '→ MP3300 DI_12', 5: 'Q4', 6: 'Q5', 7: 'Q6', 8: 'Q7' } : { 1: 'MP3300 DO_1', 2: 'MP3300 DO_2', 5: 'I4', 6: 'I5', 7: 'I6', 8: 'I7' };
        arr.forEach((b, i) => {
          const txt = `${out ? 'OUT' : 'IN'}#${String(i + 1).padStart(2, '0')}  ${b ? '●' : '○'}  ${names[i + 1] || ''}`;
          body.append(out ? T('IO_' + (i + 1), 'ln' + (io.cursor === i + 1 ? ' cur' : ''), txt) : ln(txt));
        });
        if (out) body.append(ln('INTERLOCK + SELECT: ON / OFF', 'hint'));
      } else {
        body.append(ln(v.home.joints.map((q) => q.toFixed(1)).join('  ')));
        body.append(ln(v.home.atHome ? 'HOME (all axes = 0)' : 'Hold [FWD] (servo ON + ENABLE)'));
      }
    }
    if (v.menu.open) {
      const m = v.menu;
      if (m.level === 0) body.append(h('div', { class: 'pop' }, m.tree.map((x, i) => h('div', { class: i === m.index ? 'on' : '' }, x.id))));
      else body.append(h('div', { class: 'pop' }, h('div', { class: 'pt' }, m.tree[m.index].id), m.tree[m.index].items.map(([label, scr], i) => T('SUB_' + scr, i === m.sub ? 'on' : '', label))));
    }
    if (v.inform.open) {
      const f = v.inform;
      body.append(h('div', { class: 'pop' }, f.level === 0 ? f.groups.map((g, i) => h('div', { class: i === f.g ? 'on' : '' }, g[0]))
        : [h('div', { class: 'pt' }, f.groups[f.g][0]), ...f.groups[f.g][1].map((s, i) => h('div', { class: i === f.i ? 'on' : '' }, s))]));
    }
    if (st.alarmCode) {
      body.append(h('div', { class: 'alm' }, h('b', {}, `ALARM ${st.alarmCode}`), ' ' + st.alarm, T('RESET_ALARM', 'rst', 'RESET')));
    }
    // dòng đệm với thông số đang chọn
    const sent = this.el.sent;
    sent.innerHTML = '';
    if (v.job) {
      sent.append('⇒ ' + v.job.buffer);
      if (v.job.field) sent.append(h('span', { class: 'fld' }, ` [${v.job.field}${v.edit ? '=' + v.edit.typed + '▌' : ''}]`));
    }
    if (v.pending) sent.append(`   [${v.pending === 'pvmodify' ? 'MODIFY' : v.pending.toUpperCase()}? ENTER]`);
    if (st.interlock) sent.append(h('span', { class: 'fld' }, '  INTERLOCK'));
    this.el.smsg.textContent = v.note;
    this.el.smsg.className = 'smsg ' + v.noteLevel;
  }

  // ------------------------------------------------------------------ khung 3D: hàng nút góc nhìn + thanh dưới
  _buildStage() {
    const vb = $('#viewbar');
    vb.innerHTML = '';
    const A = this.app.actions;
    this.viewBtns = [];
    for (const [i, key] of [[1, 'vw.all'], [2, 'vw.robot'], [3, 'vw.belt'], [4, 'vw.tray'], [5, 'vw.panel']]) {
      const b = h('button', { 'data-view': i, id: 'vw' + i, onclick: () => this.app.engine.setView(i) });
      this.gl.push({ el: b, key });
      vb.append(b);
    }
    vb.append(h('span', { class: 'sep' }));
    this.el.bCamWin = h('button', { id: 'b_cam', onclick: () => A.toggleCam() });
    this.gl.push({ el: this.el.bCamWin, key: 'vw.cam' });
    vb.append(this.el.bCamWin);
    const sb = $('#stagebar');
    sb.innerHTML = '';
    this.el.simSpeed = h('select', { id: 'simspeed', onchange: (e) => { this.app.sim.speed = +e.target.value; } }, [1, 2, 4, 8].map((s) => h('option', { value: s }, '×' + s)));
    this.el.score = h('span', { class: 'sc' });
    const lsp = h('span', { id: 'l_speed' });
    const mk = (id, key, fn, dk) => { const b = h('button', { id, 'data-key': dk || false, onclick: fn }); this.gl.push({ el: b, key }); return b; };
    sb.append(lsp, this.el.simSpeed, this.el.score, h('span', { class: 'sp' }),
      mk('b_tray', 'bt.tray', () => A.tray(), 'BTN_TRAY'), mk('b_tray4', 'bt.tray4', () => A.tray4()), mk('b_belt2', 'bt.belt', () => A.belt(), 'BTN_BELT'), mk('b_pal2', 'bt.pal2', () => A.paletteSet(2), 'BTN_PAL2'), mk('b_pal3', 'bt.pal3', () => A.paletteSet(3), 'BTN_PAL3'),
      mk('b_snap', 'bt.snap', () => A.snap(), 'BTN_SNAP'), mk('b_clear', 'bt.clear2', () => A.clearObjects(), 'BTN_CLEAR'));
  }

  // ------------------------------------------------------------------ ba ô dưới khung 3D
  _buildBottom() {
    const b = $('#bottom');
    b.innerHTML = '';
    const pd = this.pd;
    const tap = (key) => () => { pd.press(key, true); pd.press(key, false); };
    const mkb = (cls, key, label, fn, big) => {
      const btn = h('button', { class: 'rb ' + cls, 'data-key': 'PNL_' + key, onclick: fn });
      this.panelBtn = this.panelBtn || {};
      this.panelBtn[key] = btn;
      return h('div', { class: 'pb' + (big ? ' big' : '') }, btn, h('span', { text: label }));
    };
    const w = () => this.ctl.world;
    const panel = this.frame('panel', h('div', { class: 'pnl' },
      mkb('y', 'SERVO', 'SERVO ON', tap('SERVO_ON_READY')),
      mkb('g', 'START', 'START', tap('START')),
      mkb('b', 'CHECK', tr('chk.btn'), () => openCheckDialog(this.app)),
      mkb('r', 'HOLD', 'HOLD', tap('HOLD')),
      mkb('y', 'RESET', 'RESET', () => { if (w().estop) pd.press('ESTOP', true); else pd.press('RESET_ALARM', true); }),
      mkb('', 'ESTOP', '', () => { if (!w().estop) pd.press('ESTOP', true); }, true)));
    this.el.ioIn = h('div', { class: 'iorow' });
    this.el.ioOut = h('div', { class: 'iorow' });
    // Control Panel Hình 14: công tắc I4..I7 → IN#5..8, đèn Q4..Q7 ← OUT#5..8
    this.el.cpSw = []; this.el.cpLamp = [];
    const cp = h('div', { class: 'cp14' },
      h('div', { class: 'cpr' }, ...[4, 5, 6, 7].map((k) => { const e = h('button', { class: 'tsw', 'data-key': 'SW' + (k + 1), title: 'I' + k + ' → IN#' + (k + 1), onclick: () => this.app.actions.toggleSwitch(k + 1) }, h('i'), 'I' + k); this.el.cpSw[k + 1] = e; return e; })),
      h('div', { class: 'cpr' }, ...[4, 5, 6, 7].map((k) => { const e = h('span', { class: 'qlamp', title: 'Q' + k + ' ← OUT#' + (k + 1) }, 'Q' + k); this.el.cpLamp[k + 1] = e; return e; })));
    panel.querySelector('.pnl').prepend(cp);
    const io = this.frame('io', h('div', {}, this.el.ioIn, this.el.ioOut));
    this.el.log = h('div', { id: 'log' });
    const lg = this.frame('log', this.el.log);
    b.append(panel, io, lg);
    // nhãn nút DỪNG KHẨN
    this.gl.push({ el: this.panelBtn.ESTOP.nextSibling, key: 'st.estop' });
    // đèn IN/OUT: IN#3-8 bấm để gạt công tắc
    const A = this.app.actions;
    this.inLeds = []; this.outLeds = []; this.swBtns = [];
    this.el.ioIn.append(h('span', { class: 'rl' }, 'IN'));
    this.el.ioOut.append(h('span', { class: 'rl' }, 'OT'));
    for (let i = 1; i <= IO.nIn; i++) {
      this.inLeds[i] = h('span', i >= 3 ? { class: 'lp sw', 'data-key': i >= 5 ? 'IOSW' + i : 'SW' + i, title: 'IN#' + i + (i >= 5 ? ' ← I' + (i - 1) : ''), onclick: () => A.toggleSwitch(i) } : { class: 'lp', title: 'IN#' + i }, String(i));
      this.swBtns[i] = this.inLeds[i];
      this.el.ioIn.append(this.inLeds[i]);
    }
    for (let i = 1; i <= IO.nOut; i++) { this.outLeds[i] = h('span', { class: 'lp out', title: 'OT#' + i + (i >= 5 ? ' → Q' + (i - 1) : '') }, String(i)); this.el.ioOut.append(this.outLeds[i]); }
  }

  // ------------------------------------------------------------------ cập nhật định kỳ
  /** Gọi ~10 lần/giây. */
  refresh() {
    const w = this.ctl.world, t = tr, run = this.ctl.run;
    if (this.mcPanel && this.tab === 'mc') this.mcPanel.refresh();
    if (this.yrcPanel && this.tab === 'pc') this.yrcPanel.refresh();
    if (this.ioChart && this.tab === 'io') this.ioChart.refresh();
    if (this.faultPanel && this.tab === 'flt') this.faultPanel.refresh();
    const set = (e, text, cls) => { e.textContent = text; e.className = 'chip' + (cls ? ' ' + cls : ''); };
    set(this.el.cMode, w.mode === 'teach' ? t('st.teach') : w.mode === 'remote' ? 'REMOTE' : t('st.play'), w.mode === 'teach' ? 'teach' : '');
    set(this.el.cServo, w.estop ? t('st.estop') : t('st.servo.' + w.servo), w.estop ? 'bad' : w.servo === 'on' ? 'on' : w.servo === 'ready' ? 'warn' : '');
    set(this.el.cRun, t('st.' + run.state), run.state === 'running' ? 'on' : run.state === 'error' ? 'bad' : run.state === 'paused' ? 'warn' : '');
    set(this.el.cCoord, t('st.' + w.coord) + ' · ' + w.speedName);
    this.el.cJob.textContent = 'Job: ' + this.ctl.program.name;
    this.el.who.textContent = this.app.store.name || '';
    this.el.who.style.display = this.app.store.name ? '' : 'none';
    this.el.bCamWin.classList.toggle('act', !!this.camOn);
    // robot
    for (let i = 5; i <= 8; i++) { if (this.el.cpSw[i]) this.el.cpSw[i].classList.toggle('on', !!w.sw[i]); if (this.el.cpLamp[i]) this.el.cpLamp[i].classList.toggle('on', !!w.out[i]); }
    const cells = this.el.jrow.children;
    for (let i = 0; i < 6; i++) cells[i + 1].textContent = (w.q[i] / DEG).toFixed(1);
    const pose = poseToArrayDeg(w.pose());
    [...this.el.prow.children].forEach((c, i) => { c.textContent = pose[i].toFixed(1); });
    // bảng điều khiển: đèn các nút đang tác dụng
    const pb = this.panelBtn;
    pb.SERVO.classList.toggle('lit', w.servo === 'on');
    pb.START.classList.toggle('lit', run.state === 'running');
    pb.HOLD.classList.toggle('lit', run.state === 'paused');
    pb.ESTOP.classList.toggle('lit', !!w.estop);
    // I/O
    for (let i = 1; i <= IO.nIn; i++) this.inLeds[i].classList.toggle('on', !!w.getIn(i));
    for (let i = 1; i <= IO.nOut; i++) this.outLeds[i].classList.toggle('on', !!w.out[i]);
    // điểm
    const s = w.score();
    this.el.score.textContent = t('bt.score') + ': ' + t('score.fmt', s.inCommon, s.correct, s.wrong, s.onTray, s.onBelt);
    this.el.score.title = this.el.score.textContent;
    // nhật ký: giờ + nội dung
    const msgs = w.messages;
    if (msgs.length !== this.logCount || this._logLast !== msgs[msgs.length - 1]) {
      this._logLast = msgs[msgs.length - 1];
      this.logCount = msgs.length;
      this.el.log.innerHTML = '';
      const pad = (n) => String(n).padStart(2, '0');
      for (const m of msgs.slice(-40).reverse()) {
        if (!m._wall) m._wall = new Date();
        const d = m._wall;
        this.el.log.append(h('div', { class: m.level }, h('span', { class: 'tm' }, `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`), m.text));
      }
    }
    this.updatePendant();
    this.updateCam();
    const tot = this.app.progress.count();
    const lc = document.getElementById('lab_cnt'); if (lc) lc.textContent = t('lab.steps.n', tot.done, tot.total);
  }

  updateCam() {
    const win = $('#camwin');
    if (!this.camOn) { win.classList.remove('show'); return; }
    win.classList.add('show');
    const w = this.ctl.world, c = (this._c2 = this._c2 || $('#cam2d').getContext('2d', { willReadFrequently: true }));
    const W = 320, H = 240, k = W / LAYOUT.camera.imgW;
    c.fillStyle = '#1b2026'; c.fillRect(0, 0, W, H);
    // khay (vùng sáng) theo phép chiếu của camera
    const live = w.cameraSnap(true);
    c.strokeStyle = '#3a434d'; c.strokeRect(2, 2, W - 4, H - 4);
    const snap = this.camSnap;
    const hex = (col) => `rgb(${Math.round(COLORS[col][0] * 255)},${Math.round(COLORS[col][1] * 255)},${Math.round(COLORS[col][2] * 255)})`;
    for (const o of live) {
      const x = o.u * k, y = o.v * k, s = Math.max(8, o.size * k);
      c.fillStyle = hex(o.color);
      if (o.shape === 'cube') c.fillRect(x - s / 2, y - s / 2, s, s);
      else if (o.shape === 'cylinder') { c.beginPath(); c.arc(x, y, s / 2, 0, 7); c.fill(); } else { c.beginPath(); c.moveTo(x, y - s * 0.58); c.lineTo(x + s * 0.5, y + s * 0.29); c.lineTo(x - s * 0.5, y + s * 0.29); c.closePath(); c.fill(); }
    }
    if (snap) {
      c.font = '10px Consolas, monospace'; c.textBaseline = 'top';
      snap.forEach((o, i) => {
        const x = o.u * k, y = o.v * k, s = Math.max(8, o.size * k) + 6;
        c.strokeStyle = '#ffd24a'; c.lineWidth = 1.5; c.strokeRect(x - s / 2, y - s / 2, s, s);
        c.fillStyle = '#ffd24a'; c.fillText(String(i + 1), x - s / 2 + 2, y - s / 2 - 11);
      });
      this.el.camList = $('#camlist');
      this.el.camList.textContent = snap.length ? snap.map((o, i) => `${i + 1}. ${o.color}/${o.shape}  x=${o.x} y=${o.y} z=${o.z}`).join('\n') : '';
      this.el.camList.style.whiteSpace = 'pre';
    } else $('#camlist').textContent = tr('cam.none');
    $('#camtitle').textContent = tr('cam.title');
  }

  // ------------------------------------------------------------------ ngôn ngữ
  applyLang() {
    const t = tr, lang = getLang();
    document.documentElement.lang = lang;
    const sets = {
      t_title: t('ui.title'), t_sub: t('ui.sub'), tab_lab: t('card.lab'), tab_robot: t('card.robot'), tab_mc: t('card.mc'), tab_pc: t('card.pc'), tab_io: t('card.io'), tab_flt: t('card.flt'), tab_guide: t('card.guide'),
      rb_title: t('card.robot'), pc_title: t('card.pc'), gd_title: t('card.guide'), pd_title: t('pd.title'),
      rb_dh: t('rb.dh'), rb_j: t('rb.joints'), rb_p: t('rb.pose'), rb_lab: t('rb.labels'), rb_lim: t('rb.limits'),
      gd_k: t('gd.keys'), gd_kt: t('gd.keys.txt'), gd_f: t('gd.flow'), gd_ft: t('gd.flow.txt'), gd_p: t('gd.prog'), gd_st: t('gd.station'),
      g_save: t('gd.save'), g_open: t('gd.open'), g_new: t('gd.new'), g_s2: t('gd.s2'), g_s3: t('gd.s3'), gd_n: t('gd.note'),
      b_belt: t('bt.belt'), b_reset: t('bt.reset'), l_speed: t('bt.speed'),
      hd_panel: t('pnl.title'), hd_io: t('pnl.io'), hs_io: t('pnl.iohint'), hd_log: t('pnl.log'),
      bpcrun: t('pc.run'), bpcstop: t('pc.stop'), bguide: t('ui.guide'),
    };
    for (const [id, text] of Object.entries(sets)) { const e = document.getElementById(id); if (e) e.textContent = text; }
    for (const g of this.gl) g.el.textContent = t(g.key);
    this.el.pcApi.textContent = t('pc.api');
    this.el.bSample.textContent = t('pc.sample');
    this.el.bTheme.textContent = document.documentElement.dataset.theme === 'dark' ? t('ui.light') : t('ui.dark');
    this.el.bVi.classList.toggle('act', lang === 'vi'); this.el.bEn.classList.toggle('act', lang === 'en');
    this.el.btnCompact.textContent = t('ui.collapse');
    const pt = document.getElementById('pdtab'); if (pt) pt.textContent = t('ui.pdtab');
    const cl = $('#camtitle'); if (cl) cl.textContent = t('cam.title');
    if (this.mcPanel) this.mcPanel.render();
    if (this.yrcPanel) { this.yrcPanel.render(); const ys = document.getElementById('yrc_sum'); if (ys) ys.textContent = t('yrc.title'); }
    this.renderLab();
    this._lastCoord = null;
  }

  // ------------------------------------------------------------------ màn hình chào
  showWelcome(onGo) {
    const w = $('#welcome');
    w.style.display = 'flex';
    const name = h('input', { id: 'w_name', placeholder: 'Nguyễn Văn A' });
    const id = h('input', { id: 'w_id', placeholder: '20xxxxxx' });
    name.value = this.app.store.name || ''; id.value = this.app.store.mssv || '';
    w.innerHTML = '';
    w.append(h('div', { class: 'box' },
      h('h2', {}, tr('wel.title')), h('div', { style: 'color:var(--ink2)' }, tr('wel.sub')),
      h('label', {}, tr('wel.name')), name, h('label', {}, tr('wel.id')), id,
      h('button', { class: 'go', id: 'w_go', onclick: () => { this.app.store.name = name.value.trim(); this.app.store.mssv = id.value.trim(); w.style.display = 'none'; onGo(); } }, tr('wel.go'))));
  }
}
