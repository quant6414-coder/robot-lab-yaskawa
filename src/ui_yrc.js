// ============================================================================
// ui_yrc.js - Giao diện máy tính (mô phỏng chương trình Qt trong tài liệu Bài 4):
// Connection, Basic control, Current Position, Set Position, Incremental Position,
// Get Joint + Forward kinematic, và nhật ký gói UDP (header 32 byte).
// ============================================================================
import { tr, add } from './i18n.js';
import { toHex } from './yrc.js';

const S = (vi, en) => ({ vi, en });
add({
  'yrc.title': S('Giao tiếp robot - máy tính (UDP, High-Speed Ethernet Server)', 'Robot - PC communication (UDP, High-Speed Ethernet Server)'),
  'yrc.note': S('Cần chuyển robot sang REMOTE trên tay cầm. Mô phỏng đơn giản hóa: gói lệnh và mã lỗi là giả định.', 'Put the robot in REMOTE on the pendant. Simplified simulation: command layouts and error codes are assumptions.'),
  'yrc.conn': S('Connection', 'Connection'), 'yrc.ip': S('IP', 'IP'), 'yrc.port': S('Port', 'Port'), 'yrc.fport': S('File Port', 'File Port'),
  'yrc.connect': S('Connect', 'Connect'), 'yrc.disconnect': S('Disconnect', 'Disconnect'),
  'yrc.basic': S('Basic control', 'Basic control'), 'yrc.home': S('Go Home', 'Go Home'),
  'yrc.toolon': S('Tool On', 'Tool On'), 'yrc.tooloff': S('Tool Off', 'Tool Off'), 'yrc.servoon': S('ON Servo', 'ON Servo'), 'yrc.servooff': S('OFF Servo', 'OFF Servo'),
  'yrc.cur': S('Current Position', 'Current Position'), 'yrc.getpos': S('Get Position', 'Get Position'), 'yrc.rstatus': S('Robot Status', 'Robot Status'),
  'yrc.set': S('Set Position', 'Set Position'), 'yrc.speed': S('Speed (mm/s)', 'Speed (mm/s)'),
  'yrc.xyz': S('XYZ (giữ hướng hiện tại)', 'XYZ (keep orientation)'), 'yrc.rpy': S('XYZ + RPY', 'XYZ + RPY'),
  'yrc.linkabs': S('Link Abs', 'Link Abs'), 'yrc.lineabs': S('Line Abs', 'Line Abs'), 'yrc.lineinc': S('Line Inc', 'Line Inc'),
  'yrc.setbtn': S('Set Position', 'Set Position'),
  'yrc.inc': S('Incremental Position', 'Incremental Position'), 'yrc.dist': S('DISTANCE (mm hoặc độ)', 'DISTANCE (mm or deg)'), 'yrc.vel': S('SPEED (mm/s)', 'SPEED (mm/s)'),
  'yrc.joint': S('Get Joint', 'Get Joint'), 'yrc.getj': S('Get Joint', 'Get Joint'), 'yrc.fkbtn': S('Calculate Forward kinematic', 'Calculate Forward kinematic'),
  'yrc.pulse': S('xung', 'pulse'), 'yrc.deg': S('độ', 'deg'), 'yrc.fkres': S('Kết quả động học thuận', 'Forward kinematics result'),
  'yrc.fkok': S('Khớp với vị trí đọc ở Current Position.', 'Matches the Current Position read.'), 'yrc.fkbad': S('Lệch so với Current Position: đọc lại vị trí và khớp rồi tính lại.', 'Differs from Current Position: re-read position and joints, then recalculate.'),
  'yrc.log': S('Gói UDP (hex)', 'UDP packets (hex)'), 'yrc.tx': S('Gửi', 'Sent'), 'yrc.rx': S('Nhận', 'Received'),
  'yrc.hdr': S('Command No / Instance / Attribute / Service / Status', 'Command No / Instance / Attribute / Service / Status'),
  'yrc.reg': S('Ví dụ 2.3: ghi / đọc thanh ghi (Command 0x79, Instance = số thanh ghi)', 'Example 2.3: write / read a register (Command 0x79, Instance = register no.)'),
  'yrc.regno': S('Register No', 'Register No'), 'yrc.regval': S('Giá trị', 'Value'), 'yrc.regw': S('Ghi (Service 0x02)', 'Write (Service 0x02)'), 'yrc.regr': S('Đọc (Service 0x01)', 'Read (Service 0x01)'),
  'yrc.status': S('Đọc trạng thái (0x72)', 'Read status (0x72)'),
  'yrc.call': S('Hàm thư viện đã gọi', 'Library calls'), 'yrc.fields': S('Giải mã các trường', 'Decoded fields'),
  'yrc.msg.fail': S('Không thực hiện được: ', 'Failed: '), 'yrc.msg.ok': S('Đã thực hiện.', 'Done.'),
});

const h = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v === true) e.setAttribute(k, '');
    else if (v !== false && v != null) e.setAttribute(k, v);
  }
  for (const c of kids.flat()) if (c != null) e.append(c.nodeType ? c : document.createTextNode(c));
  return e;
};
const AXN = ['X', 'Y', 'Z', 'Roll', 'Pitch', 'Yaw'];

export class YrcPanel {
  constructor(app, root) { this.app = app; this.ctl = app.ctl; this.y = app.ctl.yrc; this.root = root; this.state = { mode: 'abs', frame: 'rpy', dist: 10, speed: 30, vals: [200, -100, 150, 180, 0, 0] }; this.render(); }

  _say(r, ok) { this.msg.textContent = r.ok ? tr('yrc.msg.ok') : tr('yrc.msg.fail') + r.error; this.msg.className = r.ok ? 'mcok' : 'mcerr'; this.refresh(); void ok; }

  render() {
    const t = tr, y = this.y, st = this.state;
    this.root.innerHTML = '';
    const box = (title, ...kids) => h('fieldset', { class: 'yrcbox' }, h('legend', {}, t(title)), ...kids);
    const num = (v, n = 6) => h('input', { size: n, class: 'yo', readonly: true, value: v });
    // Connection
    this.ip = h('input', { size: 13, value: y.cfg.ip, 'data-key': 'YRC_IP' });
    this.port = h('input', { size: 5, value: y.cfg.port, 'data-key': 'YRC_PORT' });
    this.fport = h('input', { size: 5, value: y.cfg.filePort, 'data-key': 'YRC_FPORT' });
    this.bConn = h('button', { 'data-key': 'YRC_CONNECT', onclick: () => {
      if (y.connected) { y.disconnect(); this.msg.textContent = ''; this.refresh(); return; }
      this._say(y.connect(this.ip.value, this.port.value, this.fport.value));
    } });
    const conn = box('yrc.conn', h('div', { class: 'yrcrow' }, h('span', {}, t('yrc.ip')), this.ip, h('span', {}, t('yrc.port')), this.port, h('span', {}, t('yrc.fport')), this.fport), h('div', { class: 'btnrow' }, this.bConn, this.chipC = h('span', { class: 'chip' })));
    // Basic control
    this.bTool = h('button', { 'data-key': 'YRC_TOOL', onclick: () => { this.toolOn = !this.toolOn; const r = y.tool(this.toolOn); if (!r.ok) this.toolOn = !this.toolOn; this._say(r); } });
    this.bServo = h('button', { 'data-key': 'YRC_SERVO', onclick: () => { const on = !this.servoOn; const r = y.servo(on); if (r.ok) this.servoOn = on; this._say(r); } });
    const basic = box('yrc.basic', h('div', { class: 'btnrow' }, h('button', { 'data-key': 'YRC_HOME', onclick: () => this._say(y.goHome(st.speed)) }, t('yrc.home')), this.bTool, this.bServo));
    // Current position
    this.curEls = AXN.map(() => num('', 7));
    this.statusEl = h('span', { class: 'chip' });
    const cur = box('yrc.cur', h('div', { class: 'yrcgrid' }, ...AXN.flatMap((n, i) => [h('span', {}, n), this.curEls[i]])),
      h('div', { class: 'btnrow' }, h('button', { 'data-key': 'YRC_GETPOS', onclick: () => { const r = y.readPos(); const s = y.readStatus(); this._say(r.ok ? s : r); } }, t('yrc.getpos')), h('span', {}, t('yrc.rstatus') + ': '), this.statusEl));
    // Set position
    this.setIn = AXN.map((n, i) => h('input', { size: 6, value: st.vals[i], 'data-key': 'YRC_SET_' + n.toUpperCase(), onchange: (e) => { st.vals[i] = +e.target.value || 0; } }));
    const radio = (name, val, label, key) => h('label', { class: 'rd' }, h('input', { type: 'radio', name: 'yrc_' + name, ...(st[name] === val ? { checked: '' } : {}), 'data-key': key, onchange: () => { st[name] = val; } }), ' ' + label);
    this.spd = h('input', { size: 4, value: st.speed, 'data-key': 'YRC_SPEED', onchange: (e) => { st.speed = Math.max(1, Math.min(100, +e.target.value || 1)); } });
    const set = box('yrc.set', h('div', { class: 'yrcgrid' }, ...AXN.flatMap((n, i) => [h('span', {}, n), this.setIn[i]])),
      h('div', { class: 'yrcrow' }, h('span', {}, t('yrc.speed')), this.spd),
      h('div', { class: 'yrcrow' }, radio('frame', 'xyz', t('yrc.xyz'), 'YRC_XYZ'), radio('frame', 'rpy', t('yrc.rpy'), 'YRC_RPY')),
      h('div', { class: 'yrcrow' }, radio('mode', 'link', t('yrc.linkabs'), 'YRC_LINK'), radio('mode', 'abs', t('yrc.lineabs'), 'YRC_LINE'), radio('mode', 'inc', t('yrc.lineinc'), 'YRC_INC')),
      h('div', { class: 'btnrow' }, h('button', { 'data-key': 'YRC_SETPOS', onclick: () => {
        const v = st.vals.slice();
        if (st.frame === 'xyz' && st.mode !== 'inc') { const p = y.lastPos || (y.readPos(), y.lastPos); if (p) { v[3] = p[3]; v[4] = p[4]; v[5] = p[5]; } }
        if (st.frame === 'xyz' && st.mode === 'inc') { v[3] = v[4] = v[5] = 0; }
        this._say(y.move(st.mode === 'link' ? 1 : st.mode === 'abs' ? 2 : 3, st.speed, v));
      } }, t('yrc.setbtn'))));
    // Incremental
    this.dist = h('input', { type: 'range', min: 1, max: 50, value: st.dist, 'data-key': 'YRC_DIST', oninput: () => { st.dist = +this.dist.value; this.dv.textContent = st.dist; } });
    this.vel = h('input', { type: 'range', min: 1, max: 100, value: st.speed, 'data-key': 'YRC_VEL', oninput: () => { st.speed = +this.vel.value; this.vv.textContent = st.speed; this.spd.value = st.speed; } });
    this.dv = h('b', {}, st.dist); this.vv = h('b', {}, st.speed);
    const ib = (i, sgn) => h('button', { class: 'ib', 'data-key': 'YRC_I' + AXN[i].toUpperCase() + (sgn > 0 ? 'P' : 'M'), onclick: () => { const d = [0, 0, 0, 0, 0, 0]; d[i] = sgn * st.dist; this._say(y.move(3, st.speed, d)); } }, (sgn > 0 ? '+' : '−') + AXN[i]);
    const inc = box('yrc.inc', h('div', { class: 'yrcrow' }, h('span', {}, t('yrc.dist')), this.dist, this.dv), h('div', { class: 'yrcrow' }, h('span', {}, t('yrc.vel')), this.vel, this.vv),
      h('div', { class: 'ibgrid' }, ...AXN.flatMap((n, i) => [ib(i, 1), ib(i, -1)])));
    // Joint + FK
    this.jEls = [0, 1, 2, 3, 4, 5].map(() => [num('', 8), num('', 7)]);
    this.fkEls = AXN.map(() => num('', 7));
    this.fkNote = h('div', { class: 'mcnote' });
    const joint = box('yrc.joint', h('div', { class: 'yrcgrid3' }, ...this.jEls.flatMap(([p, d], i) => [h('span', {}, 'J' + (i + 1)), p, d])),
      h('div', { class: 'mchint' }, t('yrc.pulse') + ' | ' + t('yrc.deg')),
      h('div', { class: 'btnrow' }, h('button', { 'data-key': 'YRC_GETJ', onclick: () => this._say(y.readJoint()) }, t('yrc.getj')),
        h('button', { 'data-key': 'YRC_FK', onclick: () => { if (!y.lastJoint) { this.fkNote.textContent = ''; this._say({ ok: false, error: 'Bấm Get Joint trước.' }); return; } y.fk(y.lastJoint.deg); this.refresh(); } }, t('yrc.fkbtn'))),
      h('div', { class: 'yrcgrid' }, ...AXN.flatMap((n, i) => [h('span', {}, n), this.fkEls[i]])), this.fkNote);
    // Gói UDP
    this.txEl = h('div', { class: 'hexline' }); this.rxEl = h('div', { class: 'hexline' }); this.decEl = h('div', { class: 'mcnote' });
    // ví dụ 2.3: thanh ghi và đọc trạng thái
    this.regNo = h('input', { size: 4, value: 0, 'data-key': 'YRC_REGNO' }); this.regVal = h('input', { size: 6, value: 1, 'data-key': 'YRC_REGVAL' });
    this.regOut = h('b', {}, '—');
    const reg = box('yrc.reg', h('div', { class: 'yrcrow' }, h('span', {}, t('yrc.regno')), this.regNo, h('span', {}, t('yrc.regval')), this.regVal),
      h('div', { class: 'btnrow' }, h('button', { 'data-key': 'YRC_REGW', onclick: () => this._say(y.writeReg(this.regNo.value, this.regVal.value)) }, t('yrc.regw')),
        h('button', { 'data-key': 'YRC_REGR', onclick: () => this._say(y.readReg(this.regNo.value)) }, t('yrc.regr')), this.regOut,
        h('button', { 'data-key': 'YRC_STATUS', onclick: () => this._say(y.readStatus()) }, t('yrc.status'))));
    this.callEl = h('div', { class: 'mcnote' }); this.fldEl = h('table', { class: 'mcstruct yrcf' });
    const pk = box('yrc.log', h('div', {}, h('b', {}, t('yrc.tx') + ': '), this.txEl), h('div', {}, h('b', {}, t('yrc.rx') + ': '), this.rxEl), h('div', { class: 'mchint' }, t('yrc.hdr')), this.decEl, h('div', {}, h('b', {}, t('yrc.call') + ': '), this.callEl), h('h4', {}, t('yrc.fields')), this.fldEl);
    this.msg = h('div', { class: 'mcnote' });
    this.root.append(h('p', { class: 'mchint' }, t('yrc.note')), conn, basic, cur, set, inc, joint, reg, this.msg, pk);
    this.refresh();
  }

  refresh() {
    const y = this.y, w = this.ctl.world, t = tr;
    if (!this.chipC) return;
    this.bConn.textContent = y.connected ? t('yrc.disconnect') : t('yrc.connect');
    this.chipC.textContent = y.connected ? 'ON' : 'OFF'; this.chipC.className = 'chip' + (y.connected ? ' on' : '');
    this.bTool.textContent = this.toolOn ? t('yrc.tooloff') : t('yrc.toolon');
    this.bServo.textContent = this.servoOn ? t('yrc.servooff') : t('yrc.servoon');
    if (!y.connected) { this.servoOn = false; this.toolOn = false; }
    if (y.lastPos) y.lastPos.forEach((v, i) => { this.curEls[i].value = v.toFixed(i < 3 ? 1 : 2); });
    const s = y.lastStatus;
    this.statusEl.textContent = s ? `${s.mode} · servo ${s.servo ? 'ON' : 'OFF'}${s.running ? ' · RUN' : ''}${s.alarm ? ' · ALARM' : ''}` : '—';
    if (y.lastJoint) y.lastJoint.pulse.forEach((p, i) => { this.jEls[i][0].value = p; this.jEls[i][1].value = y.lastJoint.deg[i].toFixed(2); });
    if (y.fkOut) {
      y.fkOut.forEach((v, i) => { this.fkEls[i].value = v.toFixed(i < 3 ? 1 : 2); });
      const ok = w.has('yrc.fk.ok');
      this.fkNote.textContent = ok ? t('yrc.fkok') : t('yrc.fkbad'); this.fkNote.className = ok ? 'mcok' : 'mcerr';
    }
    const last = (d) => { for (let i = y.packets.length - 1; i >= 0; i--) if (y.packets[i].dir === d) return y.packets[i]; return null; };
    const tx = last('tx'), rx = last('rx');
    this.txEl.textContent = tx ? toHex(tx.bytes) : '—'; this.rxEl.textContent = rx ? toHex(rx.bytes) : '—';
    if (tx) {
      const b = tx.bytes, cmd = b[24] | (b[25] << 8), inst = b[26] | (b[27] << 8);
      this.decEl.textContent = `${tx.note}: Command 0x${cmd.toString(16).toUpperCase()}, Instance ${inst}, Attribute ${b[28]}, Service 0x${b[29].toString(16).toUpperCase()}` + (rx ? `, Status 0x${rx.bytes[25].toString(16).toUpperCase()}` : '');
    } else this.decEl.textContent = '';
    if (this.regOut) this.regOut.textContent = y.lastReg == null ? '—' : String(y.lastReg);
    if (this.callEl) this.callEl.textContent = y.call || '—';
    if (this.fldEl) {
      this.fldEl.innerHTML = '';
      const row = (...c) => this.fldEl.append(h('tr', {}, ...c.map((x) => h('td', {}, x))));
      const u16 = (b, i) => b[i] | (b[i + 1] << 8), u32 = (b, i) => (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0;
      const hx = (v, n) => '0x' + v.toString(16).toUpperCase().padStart(n, '0');
      if (tx) {
        const b = tx.bytes;
        row(t('yrc.tx'), 'Identifier', '"YERC"'); row('', 'Header part size / Data part size', hx(u16(b, 4), 4) + ' / ' + hx(u16(b, 6), 4));
        row('', 'Reserve 1 / Processing division / ACK / Request ID', [b[8], b[9], b[10], b[11]].map((x) => hx(x, 2)).join(' '));
        row('', 'Block No', hx(u32(b, 12), 8)); row('', 'Command No / Instance', hx(u16(b, 24), 4) + ' / ' + u16(b, 26));
        row('', 'Attribute / Service', hx(b[28], 2) + ' / ' + hx(b[29], 2)); row('', 'Data size / Data division', (b.length - 32) + ' byte');
      }
      if (rx) {
        const b = rx.bytes;
        row(t('yrc.rx'), 'ACK / Request ID', hx(b[10], 2) + ' / ' + hx(b[11], 2)); row('', 'Block No', hx(u32(b, 12), 8));
        row('', 'Service / Status', hx(b[24], 2) + ' / ' + hx(b[25], 2) + (b[25] ? ' (lỗi)' : ' (bình thường)'));
        row('', 'Added status size / Added status', b[26] + ' / ' + hx(u16(b, 28), 4)); row('', 'Data size / Data division', (b.length - 32) + ' byte');
      }
    }
  }
}
