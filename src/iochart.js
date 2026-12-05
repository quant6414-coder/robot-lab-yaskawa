// ============================================================================
// iochart.js - Biểu đồ thời gian I/O kiểu oscilloscope (điểm khác biệt B1).
// IoRecorder: ghi các cạnh lên/xuống của tín hiệu mỗi bước mô phỏng (chạy được trong Node).
// IoChart: giao diện vẽ canvas, chọn tín hiệu, con trỏ A/B và bảng đo độ rộng xung.
// ============================================================================
import { tr, add } from './i18n.js';

const S = (vi, en) => ({ vi, en });
add({
  'ioc.title': S('Biểu đồ thời gian I/O (oscilloscope)', 'I/O timing chart (oscilloscope)'),
  'ioc.sig': S('Tín hiệu hiển thị', 'Signals shown'),
  'ioc.win': S('Cửa sổ (s)', 'Window (s)'),
  'ioc.run': S('Chạy', 'Run'), 'ioc.freeze': S('Dừng hình', 'Freeze'),
  'ioc.clear': S('Xóa', 'Clear'),
  'ioc.pulses': S('Xung đo được', 'Measured pulses'),
  'ioc.sigcol': S('Tín hiệu', 'Signal'), 'ioc.start': S('Bắt đầu (s)', 'Start (s)'), 'ioc.width': S('Độ rộng', 'Width'),
  'ioc.curs': S('Con trỏ: bấm lên biểu đồ để đặt A, bấm lần nữa đặt B.', 'Cursors: click the chart to set A, click again to set B.'),
  'ioc.none': S('Chưa có xung nào.', 'No pulses yet.'),
});

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

/** Danh mục tín hiệu: id, nhãn, nhóm, hàm đọc. */
export function signalCatalog(ctl) {
  const w = () => ctl.world, mc = () => ctl.mc, out = [];
  const add1 = (id, label, group, read) => out.push({ id, label, group, read });
  for (let n = 1; n <= 8; n++) add1('IN' + n, `IN#${n}` + (n >= 5 ? ` (I${n - 1})` : ''), 'robot', () => w().getIn(n));
  for (let n = 1; n <= 8; n++) add1('OT' + n, `OT#${n}` + (n >= 5 ? ` (Q${n - 1})` : ''), 'robot', () => !!w().out[n]);
  for (let n = 0; n < 32; n++) { const p = String(n).padStart(2, '0'); add1('DI' + p, `DI_${p}`, 'mc', () => !!mc().di[n]); }
  for (let n = 0; n < 32; n++) { const p = String(n).padStart(2, '0'); add1('DO' + p, `DO_${p}`, 'mc', () => !!mc().do_[n]); }
  add1('SERVO', 'Servo robot ON', 'state', () => w().servo === 'on');
  add1('JOB', 'JOB đang chạy', 'state', () => ctl.run.state === 'running' || ctl.run.state === 'wait');
  add1('ALARM', 'ALARM', 'state', () => !!w().alarm);
  for (const a of ['A1', 'B1', 'C1']) add1('SV_' + a, 'Servo ' + a, 'state', () => !!w().axes.servo[a]);
  return out;
}

export const DEFAULT_SIGNALS = ['IN1', 'IN2', 'OT1', 'OT3', 'OT5', 'DO02', 'DI12', 'SERVO', 'JOB'];

export class IoRecorder {
  constructor(ctl) {
    this.ctl = ctl; this.t = 0; this.cap = signalCatalog(ctl); this.byId = Object.fromEntries(this.cap.map((s) => [s.id, s]));
    this.maxEdges = 4000;
    this.clear();
  }
  clear() { this.edges = {}; this.last = {}; this.tClear = this.t; for (const s of this.cap) { this.edges[s.id] = []; this.last[s.id] = null; } }
  /** Gọi sau mỗi bước mô phỏng (dt giây). */
  sample(dt) {
    this.t += dt;
    for (const s of this.cap) {
      let v; try { v = s.read() ? 1 : 0; } catch (e) { v = 0; }
      if (this.last[s.id] !== v) {
        const e = this.edges[s.id]; e.push([this.t, v]); this.last[s.id] = v;
        if (e.length > this.maxEdges) e.splice(0, e.length - this.maxEdges);
      }
    }
  }
  /** Giá trị của tín hiệu tại thời điểm t. */
  valueAt(id, t) { let v = 0; for (const [te, ve] of this.edges[id]) { if (te > t) break; v = ve; } return v; }
  /** Các xung mức cao (độ rộng tính bằng giây); xung chưa kết thúc có open = true. */
  pulses(id) {
    const out = []; let t0 = null; const e = this.edges[id];
    for (const [t, v] of e) { if (v === 1) t0 = t; else if (t0 != null) { out.push({ id, t0, width: t - t0 }); t0 = null; } }
    if (t0 != null) out.push({ id, t0, width: this.t - t0, open: true });
    return out;
  }
}

export const fmtWidth = (s) => { const ms = Math.round(s * 1000); return ms >= 1000 ? (ms / 1000).toFixed(3) + ' s' : ms + ' ms'; };

export class IoChart {
  constructor(app, root) {
    this.app = app; this.rec = app.recorder; this.root = root;
    this.sel = new Set(DEFAULT_SIGNALS); this.win = 10; this.frozen = false; this.cur = { a: null, b: null }; this._next = 'a';
    this.render();
  }
  render() {
    const t = tr, h = (tag, attrs = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) { if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (v === false || v == null) continue; else e.setAttribute(k, v === true ? '' : v); } for (const c of kids.flat()) if (c != null) e.append(c); return e; };
    this.h = h; this.root.innerHTML = '';
    const groups = { robot: 'Robot IN#/OT#', mc: 'MP3300 DI/DO', state: 'Servo / JOB' };
    const chk = (s) => h('label', { class: 'iocchk' }, h('input', { type: 'checkbox', 'data-key': 'IOC_' + s.id, ...(this.sel.has(s.id) ? { checked: '' } : {}), onchange: (e) => { e.target.checked ? this.sel.add(s.id) : this.sel.delete(s.id); this.draw(); this.table(); } }), s.label);
    const sigBox = h('div', { class: 'iocsig' });
    for (const g of Object.keys(groups)) {
      const list = this.rec.cap.filter((s) => s.group === g);
      sigBox.append(h('details', { ...(g !== 'mc' ? { open: '' } : {}) }, h('summary', {}, groups[g]), h('div', { class: 'iocgrid' }, list.map(chk))));
    }
    this.cv = h('canvas', { width: 440, height: 250, class: 'iocv', 'data-key': 'IOC_CANVAS' });
    this.cv.addEventListener('click', (e) => this._click(e));
    this.tbl = h('table', { class: 't mono' }); this.info = h('div', { class: 'mchint' }, t('ioc.curs'));
    const win = h('select', { 'data-key': 'IOC_WIN', onchange: (e) => { this.win = +e.target.value; this.draw(); } }, [2, 5, 10, 30, 60].map((n) => h('option', { value: n, ...(n === this.win ? { selected: '' } : {}) }, n + ' s')));
    this.bFreeze = h('button', { 'data-key': 'IOC_FREEZE', onclick: () => { this.frozen = !this.frozen; this.frozeAt = this.rec.t; this.bFreeze.textContent = this.frozen ? t('ioc.run') : t('ioc.freeze'); this.draw(); } }, t('ioc.freeze'));
    this.root.append(h('h4', {}, t('ioc.title')), sigBox,
      h('div', { class: 'btnrow' }, t('ioc.win') + ':', win, this.bFreeze, h('button', { 'data-key': 'IOC_CLEAR', onclick: () => { this.rec.clear(); this.cur = { a: null, b: null }; this.draw(); this.table(); } }, t('ioc.clear'))),
      this.cv, this.info, h('h4', {}, t('ioc.pulses')), this.tbl);
    this.draw(); this.table();
  }
  _range() { const end = this.frozen ? this.frozeAt : this.rec.t; return [Math.max(0, end - this.win), end]; }
  _click(e) {
    const r = this.cv.getBoundingClientRect(), [t0, t1] = this._range(), x = (e.clientX - r.left) / r.width * this.cv.width;
    const L = 86, W = this.cv.width - L - 6, t = t0 + clamp((x - L) / W, 0, 1) * (t1 - t0);
    if (!this.frozen) { this.frozen = true; this.frozeAt = this.rec.t; this.bFreeze.textContent = tr('ioc.run'); }
    this.cur[this._next] = t; this._next = this._next === 'a' ? 'b' : 'a'; this.draw();
  }
  setCursors(a, b) { this.frozen = true; this.frozeAt = this.rec.t; this.cur = { a, b }; this.draw(); }
  draw() {
    const c = this.cv; if (!c) return; const g = c.getContext('2d'), ids = this.rec.cap.filter((s) => this.sel.has(s.id));
    const dark = getComputedStyle(document.body).getPropertyValue('--ink') || '#222';
    g.fillStyle = '#0d1b14'; g.fillRect(0, 0, c.width, c.height);
    const [t0, t1] = this._range(), L = 86, W = c.width - L - 6, rowH = ids.length ? Math.min(34, (c.height - 22) / ids.length) : 30;
    const X = (t) => L + (t - t0) / (t1 - t0) * W;
    g.font = '11px monospace'; g.textBaseline = 'middle';
    const step = this.win <= 2 ? 0.25 : this.win <= 5 ? 0.5 : this.win <= 10 ? 1 : this.win <= 30 ? 5 : 10;
    for (let tt = Math.ceil(t0 / step) * step; tt <= t1; tt += step) { g.strokeStyle = '#1f3a2c'; g.beginPath(); g.moveTo(X(tt), 14); g.lineTo(X(tt), c.height); g.stroke(); g.fillStyle = '#6fa88a'; g.fillText(tt.toFixed(step < 1 ? 2 : 0), X(tt) - 8, 7); }
    ids.forEach((s, i) => {
      const y0 = 18 + i * rowH, hi = y0 + 4, lo = y0 + rowH - 6, E = this.rec.edges[s.id];
      g.fillStyle = '#9fe0b8'; g.fillText(s.label, 4, (hi + lo) / 2);
      g.strokeStyle = s.group === 'robot' ? '#59d98e' : s.group === 'mc' ? '#5fb6ff' : '#ffc857'; g.lineWidth = 1.6; g.beginPath();
      let v = this.rec.valueAt(s.id, t0); g.moveTo(L, v ? hi : lo);
      for (const [te, ve] of E) { if (te <= t0 || te > t1) continue; g.lineTo(X(te), v ? hi : lo); g.lineTo(X(te), ve ? hi : lo); v = ve; }
      g.lineTo(L + W, v ? hi : lo); g.stroke();
    });
    g.lineWidth = 1;
    for (const [k, col] of [['a', '#ff6b6b'], ['b', '#6bd3ff']]) {
      const tc = this.cur[k]; if (tc == null || tc < t0 || tc > t1) continue;
      g.strokeStyle = col; g.setLineDash([4, 3]); g.beginPath(); g.moveTo(X(tc), 12); g.lineTo(X(tc), c.height); g.stroke(); g.setLineDash([]); g.fillStyle = col; g.fillText(k.toUpperCase(), X(tc) + 3, 12);
    }
    void dark;
    const { a, b } = this.cur;
    this.info.textContent = a != null && b != null ? `A = ${a.toFixed(3)} s, B = ${b.toFixed(3)} s → |B − A| = ${fmtWidth(Math.abs(b - a))}` : tr('ioc.curs');
  }
  table() {
    const h = this.h, rows = [];
    for (const s of this.rec.cap) if (this.sel.has(s.id)) for (const p of this.rec.pulses(s.id).slice(-4)) rows.push([s, p]);
    this.tbl.innerHTML = '';
    this.tbl.append(h('tr', {}, h('th', {}, tr('ioc.sigcol')), h('th', {}, tr('ioc.start')), h('th', {}, tr('ioc.width'))));
    if (!rows.length) this.tbl.append(h('tr', {}, h('td', { colspan: 3 }, tr('ioc.none'))));
    for (const [s, p] of rows) this.tbl.append(h('tr', {}, h('td', {}, s.label), h('td', {}, p.t0.toFixed(3)), h('td', {}, fmtWidth(p.width) + (p.open ? ' …' : ''))));
  }
  refresh() { if (!this.frozen) this.draw(); if ((this._n = (this._n || 0) + 1) % 3 === 0) this.table(); }
}
