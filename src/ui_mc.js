// ============================================================================
// ui_mc.js - Thẻ "Machine Controller": Ladder dạng bảng, Control Panel / I/O Box,
// Ethernet (cấu hình 218IFD, struct, MSG-SNDE), Motion và trục servo (Bài 2, 3).
// Dựng DOM một lần mỗi lần đổi ngôn ngữ; refresh() chỉ cập nhật đèn và số liệu.
// ============================================================================
import { tr, add } from './i18n.js';
import { PROGRAMS, CONTACT_TYPES, COIL_TYPES, BTN_NAMES, ETH_FIELDS, ETH_TEMPLATES, sampleLadder, SAMPLE_MOTION, goodAxisSetup } from './mc.js';
import { toHex } from './yrc.js';

const S = (vi, en) => ({ vi, en });
add({
  'mc.title': S('Machine Controller MP3300', 'Machine Controller MP3300'),
  'mc.cpu': S('CPU', 'CPU'), 'mc.run': S('RUN', 'RUN'), 'mc.stop': S('STOP', 'STOP'),
  'mc.sec.ladder': S('Ladder (dạng bảng)', 'Ladder (table form)'),
  'mc.sec.panel': S('Control Panel và I/O Box', 'Control Panel and I/O Box'),
  'mc.sec.eth': S('Ethernet: 218IFD và MSG-SNDE', 'Ethernet: 218IFD and MSG-SNDE'),
  'mc.sec.motion': S('Motion và trục servo A, B, C', 'Motion and servo axes A, B, C'),
  'mc.ladder.hint': S('Mỗi rung: tối đa 4 tiếp điểm nối tiếp (NO thường mở, NC thường đóng, P cạnh lên, N cạnh xuống) rồi một cuộn dây (OUT, SET, RST, TOG đảo trạng thái, MOV gán số). Địa chỉ: DI_00..31, DO_00..31, M0..M31, SB1, CLK1S, A1.ServoOn, MPM002.Start, MSG.Execute, ETH.DATA...', 'Each rung: up to 4 series contacts (NO, NC, P rising edge, N falling edge) then one coil (OUT, SET, RST, TOG toggle, MOV load a number). Addresses: DI_00..31, DO_00..31, M0..M31, SB1, CLK1S, A1.ServoOn, MPM002.Start, MSG.Execute, ETH.DATA...'),
  'mc.addrung': S('+ Rung', '+ Rung'), 'mc.clear': S('Xóa hết', 'Clear all'),
  'mc.sample': S('Nạp ladder mẫu', 'Load sample ladder'),
  'mc.coil': S('cuộn dây', 'coil'), 'mc.val': S('giá trị', 'value'),
  'mc.ladder.on': S('Ladder có hiệu lực (Enable)', 'Ladder enabled'),
  'mc.panel.hint': S('Nút: giữ chuột để nhấn. Công tắc: bấm để gạt. Đèn Q lấy từ DO_16..23 (panel) và DO_24..31 (hộp I/O).', 'Buttons: hold the mouse. Switches: click to toggle. Q lamps follow DO_16..23 (panel) and DO_24..31 (I/O box).'),
  'mc.panel': S('Control Panel (DI_16..23, DO_16..23)', 'Control Panel (DI_16..23, DO_16..23)'),
  'mc.box': S('I/O Box (DI_24..31, DO_24..31)', 'I/O Box (DI_24..31, DO_24..31)'),
  'mc.btn.START': S('START (DI_00)', 'START (DI_00)'), 'mc.btn.STOP': S('STOP (DI_01)', 'STOP (DI_01)'),
  'mc.btn.SERVO_ON': S('Servo ON (DI_02)', 'Servo ON (DI_02)'), 'mc.btn.ROBOT_ON': S('Robot ON (DI_03)', 'Robot ON (DI_03)'),
  'mc.take': S('Lấy vật khỏi mâm xoay', 'Take object off the turntable'),
  'mc.bits': S('Bit theo dõi', 'Monitored bits'),
  'mc.eth.cfg': S('Cấu hình module 218IFD', '218IFD module setup'),
  'mc.eth.ip': S('IP của Machine Controller', 'Machine Controller IP'), 'mc.eth.mask': S('Subnet mask', 'Subnet mask'),
  'mc.eth.rip': S('Node Port IP Address (robot)', 'Node Port IP Address (robot)'), 'mc.eth.port': S('Port No (robot)', 'Port No (robot)'),
  'mc.eth.type': S('Connect Type', 'Connect Type'), 'mc.eth.code': S('Code', 'Code'), 'mc.eth.proto': S('Communication protocol Type', 'Communication protocol Type'),
  'mc.eth.save': S('File → Save (218IFD)', 'File → Save (218IFD)'),
  'mc.sec.mpe': S('MPE720 (mô phỏng đơn giản hóa)', 'MPE720 (simplified simulation)'),
  'mc.sec.reg': S('Thanh ghi và kiểu dữ liệu (3.1)', 'Registers and data types (3.1)'),
  'mc.mpe.new': S('File → New Project', 'File → New Project'), 'mc.mpe.name': S('Tên file', 'File name'),
  'mc.mpe.series': S('Series', 'Series'), 'mc.mpe.ctrl': S('Controller', 'Controller'), 'mc.mpe.create': S('Create', 'Create'),
  'mc.mpe.mc': S('Module Configuration', 'Module Configuration'),
  'mc.mpe.ifd': S('218IFD: IP 192.168.1.1 / 255.255.255.0 → File → Save', '218IFD: IP 192.168.1.1 / 255.255.255.0 → File → Save'),
  'mc.mpe.lio': S('01 - UNDEFINED → chọn LIO-04 → OK', '01 - UNDEFINED → select LIO-04 → OK'), 'mc.mpe.lioSave': S('LIO-04 → File → Save', 'LIO-04 → File → Save'),
  'mc.mpe.svc': S('SVC: servopack SGD7S cho trục A1, B1, C1 → OK', 'SVC: SGD7S servopacks for A1, B1, C1 → OK'), 'mc.mpe.svcSave': S('SVC → File → Save', 'SVC → File → Save'),
  'mc.mpe.fixed': S('Axis0101–0103 → Fixed Parameter → Import → Import all together (đơn vị deg/mm, 1 chữ số thập phân, Incremental)', 'Axis0101–0103 → Fixed Parameter → Import all together (deg/mm, 1 decimal digit, Incremental)'),
  'mc.mpe.fixedSave': S('Fixed Parameter → Save to Project', 'Fixed Parameter → Save to Project'),
  'mc.mpe.setting': S('Setting Parameter → Save to Project', 'Setting Parameter → Save to Project'),
  'mc.mpe.toProject': S('Save to Project', 'Save to Project'), 'mc.mpe.save': S('Ctrl + S (lưu project)', 'Ctrl + S (save project)'),
  'mc.mpe.flash': S('Nạp xuống + Save to Flash', 'Download + Save to Flash'), 'mc.mpe.restart': S('Tắt / bật nguồn MC', 'Power-cycle the MC'),
  'mc.mpe.io': S('I/O LIO-04 chưa sẵn sàng: cấu hình module, Save to Project, Ctrl + S.', 'LIO-04 I/O not ready: configure the module, Save to Project, Ctrl + S.'),
  'mc.mpe.restartNeed': S('Đã Save to Flash: cần tắt / bật nguồn để cấu hình có hiệu lực.', 'Saved to Flash: power-cycle so the setup takes effect.'),
  'mc.reg.hint': S('Nhập giá trị hex của MW00000..MW00003 (ví dụ 2C3D, 9AD4, 9DE6, C001), bấm Giải nghĩa.', 'Enter MW00000..MW00003 in hex (e.g. 2C3D, 9AD4, 9DE6, C001), press Decode.'),
  'mc.reg.decode': S('Giải nghĩa', 'Decode'),
  'mc.reg.types': S('S hệ thống · M dữ liệu (non-volatile) · G toàn cục (volatile) · I ngõ vào · O ngõ ra · C hằng số (chỉ đọc) · D cục bộ. Kiểu: B bit · W 1 word · L 2 word · Q 4 word · F số thực 2 word · D số thực 4 word · A địa chỉ.', 'S system · M data (non-volatile) · G global (volatile) · I input · O output · C constant (read-only) · D local. Types: B bit · W 1 word · L 2 words · Q 4 words · F real 2 words · D double 4 words · A address.'),
  'mc.eth.saved': S('Đã lưu, cấu hình có hiệu lực', 'Saved, setup in effect'), 'mc.eth.unsaved': S('Chưa lưu / chưa khởi động lại', 'Not saved / not restarted'),
  'mc.struct': S('Struct khung truyền (MAxxxxx), nhập thập lục phân', 'Frame struct (MAxxxxx), hexadecimal'),
  'mc.f33': S('Bảng 3.3: khung bật / tắt servo, bắt đầu JOB (hex)', 'Table 3.3: servo on / off, start JOB frames (hex)'),
  'mc.struct.import': S('User structure → Import → HighSpeedEthernetFunctionHeader.csv', 'User structure → Import → HighSpeedEthernetFunctionHeader.csv'),
  'mc.struct.need': S('Nhấp chuột phải User structure, chọn Import để nạp file .csv của header.', 'Right-click User structure and Import the header .csv file.'),
  'mc.struct.var': S('Variable Name', 'Variable Name'),
  'mc.struct.addr': S('Register MAxxxxx (nhập xxxxx); dữ liệu Long ở ML(xxxxx+32)', 'Register MAxxxxx (enter xxxxx); Long data at ML(xxxxx+32)'),
  'mc.struct.check': S('Kiểm tra với khung', 'Check against frame'),
  'mc.tpl.servoOn': S('Bật servo robot', 'Robot servo ON'), 'mc.tpl.servoOff': S('Tắt servo robot', 'Robot servo OFF'), 'mc.tpl.startJob': S('Bắt đầu JOB', 'Start JOB'),
  'mc.msg': S('Hàm MSG-SNDE', 'MSG-SNDE function'),
  'mc.msg.dev': S('Dev-Type', 'Dev-Type'), 'mc.msg.pro': S('Pro-Type', 'Pro-Type'), 'mc.msg.cir': S('Cir-No', 'Cir-No'), 'mc.msg.ch': S('Ch-No', 'Ch-No'),
  'mc.msg.adr': S('SENDER_DATA_ADR', 'SENDER_DATA_ADR'), 'mc.msg.size': S('DATA_SIZE (word)', 'DATA_SIZE (words)'),
  'mc.msg.exec': S('Execute', 'Execute'), 'mc.msg.busy': S('Busy', 'Busy'), 'mc.msg.complete': S('Complete', 'Complete'), 'mc.msg.error': S('Error', 'Error'),
  'mc.tx': S('Gói gửi đi', 'Frame sent'), 'mc.rx': S('Gói nhận về', 'Frame received'),
  'mc.mo.prog': S('Chương trình Motion', 'Motion program'),
  'mc.mo.check': S('Kiểm tra cú pháp', 'Check syntax'), 'mc.mo.start': S('Chạy thử', 'Test start'), 'mc.mo.stop': S('Dừng', 'Stop'),
  'mc.mo.sample': S('Nạp mẫu', 'Load sample'),
  'mc.mo.help': S('Lệnh: ZRN[A1]0; ABS; INC; MOV[A1]90[B1]-100; MVS[...]; IOW DI_12==1; TIM1MS T250; WHILE SB1==1; ... WEND; GL100=-10; DO_05=1;. Đơn vị mm và độ.', 'Commands: ZRN[A1]0; ABS; INC; MOV[A1]90[B1]-100; MVS[...]; IOW DI_12==1; TIM1MS T250; WHILE SB1==1; ... WEND; GL100=-10; DO_05=1;. Units mm and deg.'),
  'mc.axvar': S('Axis Variable (dò zero cách 19)', 'Axis Variable (zero return method 19)'),
  'mc.creep': S('Creep Speed', 'Creep Speed'), 'mc.ref': S('Speed Reference', 'Speed Reference'), 'mc.dist': S('Travel Distance', 'Travel Distance'), 'mc.input': S('Input Signal', 'Input Signal'),
  'mc.write': S('Ghi', 'Write'),
  'mc.soft': S('Fixed Parameter: giới hạn mềm (mm) – có hiệu lực sau Save to Flash và khởi động lại', 'Fixed Parameter: software limits (mm) – effective after Save to Flash and restart'), 'mc.neg': S('Âm', 'Negative'), 'mc.pos': S('Dương', 'Positive'),
  'mc.axes': S('Trạng thái trục', 'Axis status'), 'mc.pos.now': S('Vị trí', 'Position'), 'mc.zero': S('đã zero', 'zeroed'),
  'mc.jog': S('Test Run (MPE720) và Jog', 'Test Run (MPE720) and Jog'), 'mc.enable': S('Enable servo', 'Enable servo'),
  'mc.gl': S('Tọa độ di chuyển (mm)', 'Move coordinates (mm)'), 'mc.gl.write': S('Ghi vào biến', 'Write to variables'),
  'mc.sample.b2': S('Mẫu 1.1 (Bài 2)', 'Sample 1.1 (Lab 2)'), 'mc.sample.b2e': S('Mẫu 2.1 (Bài 2)', 'Sample 2.1 (Lab 2)'),
  'mc.sample.b3a': S('Mẫu 1.3 (Bài 3)', 'Sample 1.3 (Lab 3)'), 'mc.sample.b3b': S('Mẫu 2.3 (Bài 3)', 'Sample 2.3 (Lab 3)'),
  'mc.struct.bad': S('Còn {0} trường chưa đúng (viền đỏ).', '{0} field(s) still wrong (red border).'),
  'mc.struct.good': S('Struct khớp khung mẫu.', 'Struct matches the template.'),
  'mc.mo.ok': S('Cú pháp đúng.', 'Syntax OK.'), 'mc.mo.err': S('Dòng {0}: {1}', 'Line {0}: {1}'),
  'mc.tr.warn': S('Đọc kỹ các cảnh báo an toàn trước khi chạy thử.', 'Read the safety warnings before the test run.'),
  'mc.gl.unit': S('Nhập theo đơn vị tham chiếu 0,1 mm (ví dụ −240 mm → −2400).', 'Enter in reference units of 0.1 mm (e.g. −240 mm → −2400).'),
  'mc.axisok': S('Cài đủ biến trục + giới hạn mềm (mẫu)', 'Set axis variables + soft limits (sample)'),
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
const opt = (v, sel) => h('option', { value: v, ...(sel ? { selected: '' } : {}) }, v);

export class McPanel {
  constructor(app, root) { this.app = app; this.ctl = app.ctl; this.mc = app.ctl.mc; this.root = root; this.prog = 'MPM002'; this.open = { ladder: true }; this.render(); }

  /** Ô nhập đang gõ dở (chưa bấm nút) được giữ lại khi bảng vẽ lại theo trạng thái mô phỏng. */
  _draftHooks() {
    if (this._drafts) return;
    this._drafts = new Map();
    const keep = (e) => { const k = e.target && e.target.dataset && e.target.dataset.key; if (k && /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) && e.target.type !== 'checkbox' && e.target.type !== 'radio') this._drafts.set(k, e.target.value); };
    this.root.addEventListener('input', keep); this.root.addEventListener('change', keep);
    this.root.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('button')) this._drafts.clear(); });
  }
  render() {
    const t = tr, mc = this.mc, w = this.ctl.world;
    this._draftHooks();
    this.root.innerHTML = '';
    this.lamps = {}; this.dyn = [];
    const sec = (id, title, ...kids) => {
      const d = h('details', { class: 'mcsec', 'data-sec': id, ...(this.open[id] ? { open: '' } : {}) }, h('summary', {}, t(title)), ...kids);
      d.addEventListener('toggle', () => { this.open[id] = d.open; });
      return d;
    };
    const cpu = h('div', { class: 'btnrow', style: 'margin:4px 0' },
      h('b', {}, t('mc.cpu') + ': '),
      this.bRun = h('button', { 'data-key': 'MC_RUN', onclick: () => { mc.setRun(!mc.run); this.refresh(); } }),
      this.cpuLamp = h('span', { class: 'chip' }));
    this.root.append(h('div', { class: 'pghd' }, h('b', {}, t('mc.title'))), cpu,
      sec('reg', 'mc.sec.reg', this._reg()),
      sec('mpe', 'mc.sec.mpe', this._mpe()),
      sec('ladder', 'mc.sec.ladder', this._ladder()),
      sec('panel', 'mc.sec.panel', this._panel()),
      sec('eth', 'mc.sec.eth', this._eth()),
      sec('motion', 'mc.sec.motion', this._motion()));
    void w;
    for (const [k, v] of this._drafts) { const el = this.root.querySelector(`[data-key="${k}"]`); if (el && el.value !== v) el.value = v; }
    this.refresh();
  }

  // ---- MPE720 (mô phỏng) ---------------------------------------------------------------------
  _mpe() {
    const t = tr, mc = this.mc, P = mc.proj;
    const name = h('input', { size: 10, value: P.name || '', 'data-key': 'MPE_NAME' });
    const series = h('select', { 'data-key': 'MPE_SERIES' }, ...['', 'MP2000', 'MP3000'].map((x) => h('option', { value: x, ...(P.series === x ? { selected: '' } : {}) }, x || '—')));
    const ctrl = h('select', { 'data-key': 'MPE_CTRL' }, ...['', 'MP3200', 'MP3300'].map((x) => h('option', { value: x, ...(P.ctrl === x ? { selected: '' } : {}) }, x || '—')));
    const run = (step, arg) => () => { const e = mc.mpe(step, typeof arg === 'function' ? arg() : arg); this.mpeMsg.textContent = e; this.mpeMsg.className = e ? 'mcerr' : 'mcok'; if (!e) this.mpeMsg.textContent = '✓ ' + step; this.refresh(); };
    const B = (key, label, step, arg) => { const b = h('button', { 'data-key': key, onclick: run(step, arg) }, t(label)); this.mpeBtns[step] = b; return b; };
    this.mpeBtns = {};
    this.mpeMsg = h('div', { class: 'mcok' });
    this.mpeIo = h('div', { class: 'mcerr' });
    return h('div', {},
      h('div', { class: 'fldgrid' }, h('label', { class: 'fld' }, h('span', {}, t('mc.mpe.name')), name), h('label', { class: 'fld' }, h('span', {}, t('mc.mpe.series')), series), h('label', { class: 'fld' }, h('span', {}, t('mc.mpe.ctrl')), ctrl)),
      h('div', { class: 'btnrow' }, B('MPE_NEW', 'mc.mpe.create', 'newProject', () => ({ name: name.value.trim(), series: series.value, ctrl: ctrl.value }))),
      h('h4', {}, t('mc.mpe.mc')),
      h('div', { class: 'mpecol' }, B('MPE_IFD', 'mc.mpe.ifd', 'ifdSave'), B('MPE_LIO', 'mc.mpe.lio', 'lio'), B('MPE_LIOSAVE', 'mc.mpe.lioSave', 'lioSave'),
        B('MPE_SVC', 'mc.mpe.svc', 'svc', { ok: true }), B('MPE_SVCSAVE', 'mc.mpe.svcSave', 'svcSave'),
        B('MPE_FIXED', 'mc.mpe.fixed', 'fixedImport'), B('MPE_FIXEDSAVE', 'mc.mpe.fixedSave', 'fixedSave'),
        h('div', { class: 'btnrow' }, 'Speed unit', this.spU = h('select', { 'data-key': 'SET_SPEEDUNIT' }, ...['', 'reference unit/s', 'mm/min', '%'].map((x) => h('option', { value: x }, x || '—'))),
          'Acc/Dec unit', this.acU = h('select', { 'data-key': 'SET_ACCUNIT' }, ...['', 'reference unit/s^2', 'ms'].map((x) => h('option', { value: x }, x || '—')))),
        B('MPE_SETTING', 'mc.mpe.setting', 'settingSet', () => ({ speedUnit: this.spU.value, accUnit: this.acU.value })), B('MPE_TOPROJ', 'mc.mpe.toProject', 'toProject'), B('MPE_SAVE', 'mc.mpe.save', 'save'),
        B('MPE_FLASH', 'mc.mpe.flash', 'flash'), B('MPE_RESTART', 'mc.mpe.restart', 'restart')),
      this.mpeMsg, this.mpeIo);
  }
  // ---- Thanh ghi 3.1 --------------------------------------------------------------------------
  _reg() {
    const t = tr, mc = this.mc;
    const ins = [0, 1, 2, 3].map((i) => h('input', { size: 5, class: 'hex', 'data-key': 'MW' + i, value: mc.mw[i] ? mc.mw[i].toString(16).toUpperCase() : '' }));
    const out = h('table', { class: 'mcstruct' });
    const dec = () => {
      ins.forEach((e, i) => { mc.mw[i] = parseInt(e.value.replace(/^0x/i, ''), 16) || 0; });
      const r = mc.decodeMW();
      out.innerHTML = '';
      for (const [k, v] of Object.entries(r)) out.append(h('tr', {}, h('td', {}, k), h('td', {}, String(v))));
      this.ctl.world.flag('reg.decode');
    };
    return h('div', {}, h('p', { class: 'mchint' }, t('mc.reg.types')), h('p', { class: 'mchint' }, t('mc.reg.hint')),
      h('div', { class: 'btnrow' }, ...ins.flatMap((e, i) => [h('span', {}, `MW0000${i}`), e]), h('button', { 'data-key': 'MW_DECODE', onclick: dec }, t('mc.reg.decode'))), out);
  }

  // ---- Ladder -----------------------------------------------------------------------------
  _ladder() {
    const t = tr, mc = this.mc;
    const sel = h('select', { 'data-key': 'MC_SAMPLE', onchange: (e) => {
      const v = e.target.value; e.target.value = '';
      if (!v) return;
      mc.clearLadder(); sampleLadder(v).forEach((r) => mc.addRung(r)); this._rungs(); this.refresh();
    } }, h('option', { value: '' }, t('mc.sample') + ' ▾'),
    h('option', { value: 'b2_11' }, t('mc.sample.b2')), h('option', { value: 'b2_21' }, t('mc.sample.b2e')),
    h('option', { value: 'b3_13' }, t('mc.sample.b3a')), h('option', { value: 'b3_23' }, t('mc.sample.b3b')));
    this.rungBox = h('div', { class: 'rungs' });
    this.ladErr = h('div', { class: 'mcerr' });
    const en = h('label', { style: 'font-size:12px' }, this.chkLad = h('input', { type: 'checkbox', 'data-key': 'MC_LADON', checked: mc.ladderOn ? '' : null, onchange: (e) => { mc.ladderOn = e.target.checked; } }), ' ' + t('mc.ladder.on'));
    this.chkLad.checked = mc.ladderOn;
    const box = h('div', {}, h('p', { class: 'mchint' }, t('mc.ladder.hint')),
      h('div', { class: 'btnrow' }, h('button', { 'data-key': 'MC_ADDRUNG', onclick: () => { mc.addRung({ c: [{ a: '', t: 'NO' }], coil: { a: '', t: 'OUT' } }); this._rungs(); } }, t('mc.addrung')),
        h('button', { onclick: () => { mc.clearLadder(); this._rungs(); } }, t('mc.clear')), sel, en),
      this.rungBox, this.ladErr);
    this._rungs();
    return box;
  }
  _rungs() {
    const mc = this.mc;
    this.rungBox.innerHTML = '';
    this.rungRows = [];
    mc.rungs.forEach((r, i) => {
      const cells = [];
      const read = () => {
        const c = cells.map(([ty, ad]) => ({ t: ty.value, a: ad.value })).filter((x) => x.a.trim());
        const co = { t: coilT.value, a: coilA.value, v: coilV.value === '' ? 1 : +coilV.value };
        mc.setRung(i, { c, coil: co });
        coilV.style.display = co.t === 'MOV' ? '' : 'none';
        this._validate();
      };
      for (let k = 0; k < 4; k++) {
        const c = r.c[k] || { t: 'NO', a: '' };
        const ty = h('select', { onchange: read }, ...CONTACT_TYPES.map((x) => opt(x, x === c.t)));
        const ad = h('input', { class: 'addr', size: 8, value: c.a, placeholder: '—', onchange: read });
        cells.push([ty, ad]);
      }
      const coilT = h('select', { onchange: read }, ...COIL_TYPES.map((x) => opt(x, x === r.coil.t)));
      const coilA = h('input', { class: 'addr', size: 10, value: r.coil.a, placeholder: tr('mc.coil'), onchange: read });
      const coilV = h('input', { class: 'addr', size: 3, value: r.coil.v, title: tr('mc.val'), onchange: read, style: r.coil.t === 'MOV' ? '' : 'display:none' });
      const row = h('div', { class: 'rung' }, h('span', { class: 'rn' }, String(i + 1)),
        ...cells.flatMap(([ty, ad]) => [h('span', { class: 'ct' }, ty, ad)]), h('span', { class: 'arr' }, '→'),
        h('span', { class: 'ct co' }, coilT, coilA, coilV),
        h('button', { class: 'x', title: 'xóa', onclick: () => { mc.deleteRung(i); this._rungs(); } }, '×'));
      this.rungRows.push(row);
      this.rungBox.append(row);
    });
    this._validate();
  }
  _validate() {
    const errs = this.mc.validateLadder();
    this.ladErr.innerHTML = '';
    errs.forEach((e) => this.ladErr.append(h('div', {}, e.text)));
    this.rungRows && this.rungRows.forEach((r, i) => r.classList.toggle('bad', errs.some((e) => e.rung === i)));
  }

  // ---- Control Panel / I/O Box ---------------------------------------------------------
  _panel() {
    const t = tr, mc = this.mc;
    const lamp = (key) => { const e = h('span', { class: 'ql' }); this.lamps[key] = e; return e; };
    const sw = (i, box) => h('span', { class: 'sw8' },
      h('span', { class: 'swb', 'data-key': (box ? 'BOXSW' : 'PANSW') + i, title: (box ? 'DI_' + (24 + i) : 'DI_' + (16 + i)), onclick: () => { if (box) mc.setBoxSw(i, !mc.boxSw[i]); else mc.setPanelSw(i, !mc.panelSw[i]); this.refresh(); } }, 'I' + i),
      lamp((box ? 'bq' : 'pq') + i));
    const btns = BTN_NAMES.map((n, i) => {
      const b = h('button', { class: 'pbtn', 'data-key': 'MCBTN_' + n }, t('mc.btn.' + n));
      const down = (ev) => { ev.preventDefault(); mc.pressBtn(i, true); b.classList.add('dn'); try { b.setPointerCapture(ev.pointerId); } catch (e) { /* bỏ qua */ } };
      const up = () => { mc.pressBtn(i, false); b.classList.remove('dn'); };
      b.addEventListener('pointerdown', down); b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up);
      return b;
    });
    this.bitsEl = h('div', { class: 'mcbits' });
    return h('div', {}, h('p', { class: 'mchint' }, t('mc.panel.hint')),
      h('div', { class: 'btnrow' }, ...btns),
      h('div', { class: 'swrow' }, h('b', {}, t('mc.panel')), ...Array.from({ length: 8 }, (_, i) => sw(i, false))),
      h('div', { class: 'swrow' }, h('b', {}, t('mc.box')), ...Array.from({ length: 8 }, (_, i) => sw(i, true))),
      h('div', { class: 'btnrow' }, h('button', { 'data-key': 'BTN_TAKE', onclick: () => this.app.actions.takeFromTurntable() }, t('mc.take'))),
      h('h4', {}, t('mc.bits')), this.bitsEl);
  }

  // ---- Ethernet -----------------------------------------------------------------------------
  _eth() {
    const t = tr, mc = this.mc, e = mc.eth;
    const f = (label, el) => h('label', { class: 'fld' }, h('span', {}, label), el);
    const inp = (obj, key, size = 14, isNum = false) => h('input', { size, value: obj[key], 'data-key': 'ETH_' + key, onchange: (ev) => { obj[key] = isNum && ev.target.value !== '' ? +ev.target.value : ev.target.value; e.saved = false; this.refresh(); } });
    const selc = (obj, key, list) => h('select', { 'data-key': 'ETH_' + key, onchange: (ev) => { obj[key] = ev.target.value; e.saved = false; this.refresh(); } }, ...list.map((x) => opt(x, x === obj[key])));
    this.ethSaved = h('span', { class: 'chip' });
    const cfg = h('div', { class: 'fldgrid' },
      f(t('mc.eth.ip'), inp(e.cfg, 'ip')), f(t('mc.eth.mask'), inp(e.cfg, 'mask')),
      f(t('mc.eth.rip'), inp(e.cfg, 'robotIp')), f(t('mc.eth.port'), inp(e.cfg, 'port', 6, true)),
      f(t('mc.eth.type'), selc(e.cfg, 'type', ['UDP', 'TCP'])), f(t('mc.eth.code'), selc(e.cfg, 'code', ['BIN', 'ASCII'])),
      f(t('mc.eth.proto'), selc(e.cfg, 'proto', ['None', 'MEMOBUS', 'MELSEC'])));
    const save = h('div', { class: 'btnrow' }, h('button', { 'data-key': 'MC_ETHSAVE', onclick: () => { e.saved = false; mc.mpe('ifdSave'); this.ctl.world.flag('eth.cfg.saved'); if (this.ctl.faults) this.ctl.faults.notifyFixed('eth'); this.refresh(); } }, t('mc.eth.save')), this.ethSaved);
    // struct
    this.stInputs = {};
    const rows = ETH_FIELDS.map((fl) => {
      const val = fl.k === 'res2' ? e.struct.res2 : (e.struct[fl.k] ? '0x' + e.struct[fl.k].toString(16).toUpperCase() : '');
      const input = h('input', { size: 20, class: 'hex', placeholder: '0x', value: val, 'data-key': 'ST_' + fl.k, onchange: (ev) => {
        const s = ev.target.value.trim();
        if (fl.k === 'res2') e.struct.res2 = s.replace(/^0x/i, '');
        else e.struct[fl.k] = s === '' ? 0 : (parseInt(s.replace(/^0x/i, ''), 16) >>> 0) || 0;
        this._structOk = null; this.refresh();
      } });
      this.stInputs[fl.k] = input;
      return h('tr', {}, h('td', {}, fl.label), h('td', {}, input));
    });
    this.tplSel = h('select', { 'data-key': 'MC_TPL' }, ...Object.keys(ETH_TEMPLATES).map((k) => h('option', { value: k }, t('mc.tpl.' + k))));
    this.stMsg = h('span', { class: 'mcnote' });
    const addr = f(t('mc.struct.addr'), h('input', { size: 8, value: e.structAddr, 'data-key': 'MC_STADDR', onchange: (ev) => { e.structAddr = ev.target.value.trim(); this.refresh(); } }));
    const imp = h('button', { 'data-key': 'MC_IMPORT', onclick: () => { e.imported = true; this.ctl.world.flag('struct.import'); this.render(); } }, t('mc.struct.import'));
    const vname = f(t('mc.struct.var'), h('input', { size: 10, value: e.varName || '', 'data-key': 'MC_STVAR', onchange: (ev) => { e.varName = ev.target.value.trim(); } }));
    const struct = !e.imported ? h('div', {}, h('p', { class: 'mchint' }, t('mc.struct.need')), h('div', { class: 'btnrow' }, imp)) : h('div', {}, h('table', { class: 'mcstruct' }, ...rows), vname, addr,
      h('div', { class: 'btnrow' }, this.tplSel, h('button', { 'data-key': 'MC_STCHECK', onclick: () => this._checkStruct() }, t('mc.struct.check')), this.stMsg));
    // MSG-SNDE
    const m = e.msg;
    const mi = (k) => h('input', { size: 5, value: m[k], 'data-key': 'MSG_' + k, onchange: (ev) => { m[k] = ev.target.value === '' ? '' : +ev.target.value; this.refresh(); } });
    this.msgLamps = {};
    const lp = (k, label) => { const s = h('span', { class: 'chip' }, label); this.msgLamps[k] = s; return s; };
    this.msgReason = h('div', { class: 'mcerr' });
    this.txEl = h('div', { class: 'hexline' }); this.rxEl = h('div', { class: 'hexline' });
    const msg = h('div', {}, h('div', { class: 'fldgrid' },
      f(t('mc.msg.dev'), mi('dev')), f(t('mc.msg.pro'), mi('pro')), f(t('mc.msg.cir'), mi('cir')), f(t('mc.msg.ch'), mi('ch')),
      f(t('mc.msg.adr'), mi('adr')), f(t('mc.msg.size'), mi('size'))),
    h('div', { class: 'btnrow' }, lp('exec', t('mc.msg.exec')), lp('abort', 'Abort'), lp('busy', t('mc.msg.busy')), lp('complete', t('mc.msg.complete')), lp('error', t('mc.msg.error'))),
    this.msgReason, h('div', {}, h('b', {}, t('mc.tx') + ': '), this.txEl), h('div', {}, h('b', {}, t('mc.rx') + ': '), this.rxEl));
    // Bảng 3.3: điền giá trị hex của 3 hàm
    const cols = ['servoOn', 'servoOff', 'startJob'];
    this.f33 = {};
    const f33 = h('table', { class: 'mcstruct' }, h('tr', {}, h('th', {}, ''), ...cols.map((c) => h('th', {}, t('mc.tpl.' + c)))),
      ...ETH_FIELDS.map((fl) => h('tr', {}, h('td', {}, fl.label), ...cols.map((c) => {
        const inp = h('input', { size: 9, class: 'hex', 'data-key': `F33_${c}_${fl.k}`, value: mc.fill33[c][fl.k] || '', onchange: (ev) => { mc.fill33[c][fl.k] = ev.target.value; } });
        this.f33[c + fl.k] = inp; return h('td', {}, inp);
      }))));
    const f33msg = h('span', { class: 'mcnote' });
    const f33chk = h('button', { 'data-key': 'F33_CHECK', onclick: () => {
      const bads = cols.map((c) => mc.checkFill33(c));
      f33msg.textContent = cols.map((c, i) => t('mc.tpl.' + c) + ': ' + (bads[i] ? bads[i] + ' ✗' : '✓')).join(' · ');
    } }, t('mc.struct.check'));
    return h('div', {}, h('h4', {}, t('mc.f33')), h('div', { class: 'f33' }, f33), h('div', { class: 'btnrow' }, f33chk, f33msg),
      h('h4', {}, t('mc.eth.cfg')), cfg, save, h('h4', {}, t('mc.struct')), struct, h('h4', {}, t('mc.msg')), msg);
  }
  _checkStruct() {
    const r = this.mc.checkStruct(this.tplSel.value);
    for (const fl of ETH_FIELDS) { this.stInputs[fl.k].classList.toggle('okf', r.ok[fl.k]); this.stInputs[fl.k].classList.toggle('badf', !r.ok[fl.k]); }
    this.stMsg.textContent = r.bad ? tr('mc.struct.bad', r.bad) : tr('mc.struct.good');
  }

  // ---- Motion và trục ------------------------------------------------------------------------
  _motion() {
    // trục lấy theo world hiện tại (world.reset() tạo đối tượng Axes mới, nút bấm không được giữ bản cũ)
    const t = tr, mc = this.mc, ax = new Proxy({}, { get: (_, k) => { const o = this.ctl.world.axes, v = o[k]; return typeof v === 'function' ? v.bind(o) : v; } });
    const tabs = h('div', { class: 'btnrow' }, ...PROGRAMS.map((n) => h('button', { 'data-key': 'MO_' + n, class: n === this.prog ? 'act' : '', onclick: () => { this.prog = n; this.render(); } }, n)));
    this.moSrc = h('textarea', { rows: 9, spellcheck: false, class: 'mosrc', 'data-key': 'MO_SRC', oninput: () => { mc.setCode(this.prog, this.moSrc.value); this.moMsg.textContent = ''; } });
    this.moSrc.value = mc.code[this.prog] || '';
    this.moMsg = h('div', { class: 'mcerr' });
    this.moState = h('span', { class: 'chip' });
    const check = () => {
      const r = mc.compile(this.prog);
      this.moMsg.textContent = r.ok ? tr('mc.mo.ok') : tr('mc.mo.err', r.line, r.error);
      this.moMsg.className = r.ok ? 'mcok' : 'mcerr';
      if (r.ok) this.ctl.world.flag('motion.syntax.' + this.prog);
    };
    const manual = (go) => () => {
      if (go) { mc.setCode(this.prog, this.moSrc.value); const r = mc.compile(this.prog); if (!r.ok) { this.moMsg.textContent = tr('mc.mo.err', r.line, r.error); this.moMsg.className = 'mcerr'; return; } mc.manualStart(this.prog); } else mc.manualStop(this.prog);
    };
    const smp = h('button', { onclick: () => { this.moSrc.value = SAMPLE_MOTION[this.prog]; mc.setCode(this.prog, this.moSrc.value); } }, t('mc.mo.sample'));
    const editor = h('div', {}, h('p', { class: 'mchint' }, t('mc.mo.help')), tabs, this.moSrc,
      h('div', { class: 'btnrow' }, h('button', { 'data-key': 'MO_CHECK', onclick: check }, t('mc.mo.check')), h('button', { 'data-key': 'MO_TEST', onclick: manual(true) }, t('mc.mo.start')), h('button', { 'data-key': 'MO_STOP', onclick: manual(false) }, t('mc.mo.stop')), smp, this.moState), this.moMsg);
    // Axis variable
    const avRows = ['A1', 'B1', 'C1'].map((a) => {
      const c = ax.cfg[a];
      const inp = (k, size, v) => h('input', { size, value: v, 'data-key': `AX_${a}_${k}` });
      const ins = { creep: inp('creep', 4, c.creep || ''), ref: inp('ref', 4, c.ref || ''), dist: inp('dist', 4, c.dist == null ? '' : c.dist), input: inp('input', 6, c.input || '') };
      const w = () => ax.setCfg(a, { creep: +ins.creep.value || 0, ref: +ins.ref.value || 0, dist: ins.dist.value === '' ? null : +ins.dist.value, input: ins.input.value.trim().toUpperCase() });
      return h('tr', {}, h('td', {}, a), ...['creep', 'ref', 'dist', 'input'].map((k) => h('td', {}, ins[k])), h('td', {}, h('button', { 'data-key': 'MC_AX_' + a, onclick: w }, t('mc.write'))));
    });
    const av = h('table', { class: 'mcstruct' }, h('tr', {}, h('th', {}, ''), h('th', {}, t('mc.creep')), h('th', {}, t('mc.ref')), h('th', {}, t('mc.dist')), h('th', {}, t('mc.input')), h('th', {})), ...avRows);
    // Soft limits
    const slRows = ['B1', 'C1'].map((a) => {
      const sl = (ax.softPending && ax.softPending[a]) || ax.cfg.soft[a];
      const neg = h('input', { size: 5, value: sl ? sl[0] : '', 'data-key': `SL_${a}_neg` }), pos = h('input', { size: 5, value: sl ? sl[1] : '', 'data-key': `SL_${a}_pos` });
      return h('tr', {}, h('td', {}, a), h('td', {}, neg), h('td', {}, pos), h('td', {}, h('button', { 'data-key': 'MC_SL_' + a, onclick: () => { if (neg.value !== '' && pos.value !== '') ax.setSoft(a, +neg.value, +pos.value); } }, t('mc.write'))));
    });
    const sl = h('table', { class: 'mcstruct' }, h('tr', {}, h('th', {}, ''), h('th', {}, t('mc.neg')), h('th', {}, t('mc.pos')), h('th', {})), ...slRows);
    // trạng thái trục và jog
    this.axEls = {};
    const axs = h('div', { class: 'axst' }, ...['A1', 'B1', 'C1'].map((a) => {
      const pos = h('b', {}), z = h('span', { class: 'chip' }), en = h('span', { class: 'chip' }), al = h('span', { class: 'chip' });
      this.axEls[a] = { pos, z, en, al };
      return h('div', {}, h('b', {}, a + ' '), pos, ' ', en, ' ', z, ' ', al);
    }));
    // Test Run của MPE720 (Yêu cầu 2.4): tắt Ladder → Test Run → Agree → chọn trục → Yes → Enable → Jog (≤ 10 mm/s) → Set → Forward / Backward
    const trs = mc.testRun, R = (step, arg) => () => { const e = mc.mpe(step, typeof arg === 'function' ? arg() : arg); this.trMsg.textContent = e || '✓'; this.trMsg.className = e ? 'mcerr' : 'mcok'; this.render(); };
    const trAx = h('select', { 'data-key': 'TR_AXIS' }, h('option', { value: '' }, '—'), h('option', { value: 'B1' }, 'B1'), h('option', { value: 'C1' }, 'C1'));
    trAx.value = trs.axis || '';
    const trSp = h('input', { size: 3, value: trs.speed || '', 'data-key': 'TR_SPEED', title: '≤ 10' });
    const jb = (label, dir) => {
      const b = h('button', { 'data-key': 'MC_JOG' + (dir > 0 ? 'F' : 'B') }, label);
      const dn = (ev) => { ev.preventDefault(); mc.trJog(dir); try { b.setPointerCapture(ev.pointerId); } catch (e) { /* bỏ qua */ } };
      const up = () => mc.trJog(0);
      b.addEventListener('pointerdown', dn); b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up);
      return b;
    };
    this.trMsg = h('div', { class: 'mcnote' });
    const jog = h('div', {},
      h('div', { class: 'btnrow' }, h('button', { 'data-key': 'MPE_TESTRUN', onclick: R('testRun') }, 'Test Run'),
        trs.open ? h('span', { class: 'mchint' }, t('mc.tr.warn')) : null, trs.open ? h('button', { 'data-key': 'MPE_AGREE', onclick: R('agree') }, 'Agree') : null),
      trs.agreed ? h('div', { class: 'btnrow' }, 'Axis', trAx, h('button', { 'data-key': 'MPE_AXISOK', onclick: R('axisOk', () => ({ axis: trAx.value })) }, 'OK'),
        trs.axis ? h('button', { 'data-key': 'MPE_AXISYES', onclick: R('axisYes') }, 'Yes') : null) : null,
      trs.confirmed ? h('div', { class: 'btnrow' }, h('button', { 'data-key': 'MC_JOGEN', onclick: () => { const a = trs.axis; ax.setServo(a, !ax.servo[a]); this.refresh(); } }, 'Enable'),
        'Jog', trSp, 'mm/s', h('button', { 'data-key': 'MPE_JOGSET', onclick: R('jogSet', () => ({ speed: +trSp.value })) }, 'Set'), jb('◀ Backward', -1), jb('Forward ▶', 1)) : null,
      this.trMsg);
    // bảng toạ độ GL
    const GL = ['GL100', 'GL102', 'GL104', 'GL200', 'GL202'];
    const gi = GL.map((n) => h('input', { size: 5, value: mc.gl[n] == null ? '' : mc.gl[n], 'data-key': 'MC_' + n }));
    const glw = h('button', { 'data-key': 'MC_GLW', onclick: () => { GL.forEach((n, i) => { if (gi[i].value !== '') mc.gl[n] = +gi[i].value; }); this.ctl.world.flag('gl.written'); } }, t('mc.gl.write'));
    const gl = h('div', {}, h('table', { class: 'mcstruct' }, h('tr', {}, ...GL.map((n) => h('th', {}, n))), h('tr', {}, ...gi.map((i) => h('td', {}, i)))), h('div', { class: 'btnrow' }, glw));
    return h('div', {}, h('h4', {}, t('mc.mo.prog')), editor, h('h4', {}, t('mc.axvar')), av, h('h4', {}, t('mc.soft')), sl,
      h('h4', {}, t('mc.axes')), axs, h('h4', {}, t('mc.jog')), jog, h('h4', {}, t('mc.gl')), h('p', { class: 'mchint' }, t('mc.gl.unit')), gl);
  }

  // ---- cập nhật định kỳ -------------------------------------------------------------------------
  refresh() {
    const mc = this.mc, w = this.ctl.world, ax = w.axes, t = tr;
    if (!this.bRun) return;
    this.bRun.textContent = mc.run ? t('mc.stop') : t('mc.run');
    this.cpuLamp.textContent = mc.run ? 'RUN' : 'STOP'; this.cpuLamp.className = 'chip' + (mc.run ? ' on' : '');
    this.rungRows && this.rungRows.forEach((r, i) => r.classList.toggle('on', !!(mc.rungPower()[i])));
    for (let i = 0; i < 8; i++) {
      if (this.lamps['pq' + i]) this.lamps['pq' + i].classList.toggle('on', !!mc.do_[16 + i]);
      if (this.lamps['bq' + i]) this.lamps['bq' + i].classList.toggle('on', !!mc.do_[24 + i]);
    }
    this.root.querySelectorAll('.swb').forEach((b) => { const k = b.getAttribute('data-key'); const i = +k.slice(5); b.classList.toggle('on', k.startsWith('BOXSW') ? mc.boxSw[i] : mc.panelSw[i]); });
    if (this.bitsEl) {
      const bit = (n, v) => `${n}=${v ? 1 : 0}`;
      this.bitsEl.textContent = [bit('DI_11', mc.di[11]), bit('DI_12', mc.di[12]), bit('DO_00', mc.do_[0]), bit('DO_01', mc.do_[1]), bit('DO_02', mc.do_[2]), bit('DO_05', mc.do_[5]), bit('DO_19', mc.do_[19])].join('   ');
    }
    if (this.mpeBtns) {
      const P = mc.proj, done = { newProject: P.created, ifdSave: P.ifd, lio: P.lio, lioSave: P.lioSaved, svc: P.svc, svcSave: P.svcSaved, toProject: P.toProject, save: P.saved, flash: P.flashed, restart: P.flashed && !P.pendingRestart };
      for (const [k, b] of Object.entries(this.mpeBtns)) b.classList.toggle('okb', !!done[k]);
      this.mpeIo.textContent = !mc.ioReady ? t('mc.mpe.io') : P.pendingRestart ? t('mc.mpe.restartNeed') : '';
    }
    if (this.ethSaved) { const ok = mc.eth.saved; this.ethSaved.textContent = ok ? t('mc.eth.saved') : t('mc.eth.unsaved'); this.ethSaved.className = 'chip' + (ok ? ' on' : ' warn'); }
    const s = mc.msgSt;
    if (this.msgLamps) {
      for (const [k, el] of Object.entries(this.msgLamps)) el.className = 'chip' + (s[k] ? (k === 'error' ? ' bad' : ' on') : '');
      this.msgReason.textContent = s.reason;
      this.txEl.textContent = mc.lastTx ? toHex(mc.lastTx) : '—';
      this.rxEl.textContent = mc.lastRx ? toHex(mc.lastRx) : '—';
    }
    if (this.moState) {
      const p = mc.prog[this.prog];
      this.moState.textContent = p.state + (p.err ? ' · ' + p.err : '');
      this.moState.className = 'chip' + (p.state === 'run' ? ' on' : p.state === 'alarm' || p.state === 'syspause' ? ' bad' : p.state === 'pause' ? ' warn' : '');
    }
    for (const a of ['A1', 'B1', 'C1']) {
      const e = this.axEls && this.axEls[a];
      if (!e) continue;
      e.pos.textContent = ax.pos(a).toFixed(1) + (a === 'A1' ? '°' : ' mm');
      e.en.textContent = ax.servo[a] ? 'ON' : 'OFF'; e.en.className = 'chip' + (ax.servo[a] ? ' on' : '');
      e.z.textContent = ax.zeroDone[a] ? t('mc.zero') : '—'; e.z.className = 'chip' + (ax.zeroDone[a] ? ' on' : '');
      e.al.textContent = ax.alarm[a] ? 'ALM 0x' + ax.alarm[a].toString(16) : ''; e.al.className = 'chip' + (ax.alarm[a] ? ' bad' : '');
      e.al.style.display = ax.alarm[a] ? '' : 'none';
    }
  }
}
