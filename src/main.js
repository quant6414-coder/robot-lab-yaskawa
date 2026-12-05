// ============================================================================
// main.js - Khởi động: tạo mô phỏng, tay cầm, bộ vẽ 3D, giao diện; vòng lặp
// khung hình; lưu tự động (localStorage); phím tắt; "người dùng ảo" để kiểm thử.
// Tham số URL (chỉ để kiểm thử): ?auto=all | ?auto=b3 (chạy tới bài 3) | ?skipwelcome=1
//   &theme=dark &lang=en &view=3 &open=b2 &demo=1
// ============================================================================
import { Engine } from './engine.js';
import { Station } from './station.js';
import { Controller, Program, sampleProgram2, sampleProgram3, sampleLab1, sampleLab2Jobs } from './lab.js';
import { Pendant } from './pendant.js';
import { Progress } from './progress.js';
import { Autopilot } from './autopilot.js';
import { UI } from './ui.js';
import { tr, setLang, getLang } from './i18n.js';
import { SHEETS } from './manual.js';

const KEY = 'robotlab2.v2';
const q = new URLSearchParams(location.search);
const noStore = q.has('auto') || q.has('fresh');

let store = {};
if (!noStore) { try { store = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { store = {}; } }
if (q.get('lang')) store.lang = q.get('lang');
if (q.get('theme')) store.theme = q.get('theme');
if (q.get('open')) store.sheet = q.get('open');

setLang(store.lang || 'vi');
document.documentElement.dataset.theme = store.theme || 'light';

const ctl = new Controller();
const pendant = new Pendant(ctl);
const progress = new Progress();
progress.load(store.progress);
if (store.jobs) {
  try {
    for (const t of Object.values(store.jobs)) { const p = Program.parse(t); ctl.jobs[p.name] = p; }
    ctl.selectJob(store.jobMain || Object.keys(ctl.jobs)[0]);
  } catch (e) { /* bỏ qua */ }
} else if (store.program) { try { ctl.setProgram(Program.parse(store.program)); } catch (e) { /* bỏ qua */ } }

const canvas = document.getElementById('gl');
const engine = new Engine(canvas);
engine.theme = document.documentElement.dataset.theme;
const station = new Station(engine, ctl, tr);
engine.setView(+(q.get('view') || 1), true);

const sim = { speed: 1 };
const app = { ctl, pendant, progress, store, engine, station, sim, ui: null, actions: {} };
const A = app.actions;

function save() {
  if (noStore) return;
  store.progress = progress.toJSON();
  store.program = ctl.program.serialize();
  store.jobs = Object.fromEntries(Object.entries(ctl.jobs).map(([k, p]) => [k, p.serialize()]));
  store.jobMain = ctl.main.name;
  store.lang = getLang();
  store.theme = document.documentElement.dataset.theme;
  try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) { /* đầy bộ nhớ: bỏ qua */ }
}
app.save = save;

A.takeFromTurntable = () => { ctl.world.removeFromTurntable(); app.ui.mcPanel && app.ui.mcPanel.refresh(); };
A.setLang = (l) => { setLang(l); station.refreshTextures(); app.ui.applyLang(); save(); };
A.toggleTheme = () => {
  const d = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = d; engine.theme = d; station.refreshTextures(); app.ui.applyLang(); save();
};
A.applyCompact = () => {
  document.getElementById('main').classList.toggle('nopend', !!store.compact);
  if (!store.compact && app.ui) setTimeout(() => app.ui.fitPendant(), 0);
  const tab = document.getElementById('pdtab'); if (tab) tab.style.display = store.compact ? 'block' : 'none';
  engine.resize();
};
A.toggleCompact = () => { store.compact = !store.compact; A.applyCompact(); save(); };
A.togglePendant = () => { const m = document.getElementById('main'); m.classList.toggle('nopend'); engine.resize(); };
A.tray = () => { ctl.world.addTrayObject(); };
A.palette = () => { ctl.world.addNextPaletteObject(); };
/** Đặt vật cho Yêu cầu 1.2a (A1, A2) hoặc 1.2b / 2.2 (A1, A2, A3); xóa vật cũ trên palette. */
A.paletteSet = (n) => { const w = ctl.world; w.clearObjects(); for (let i = 0; i < n; i++) w.addNextPaletteObject(); w.flag('palette.set' + n); };
A.tray4 = () => { for (let i = 0; i < 4; i++) ctl.world.addTrayObject(); };
A.belt = () => { ctl.world.spawnOnBelt(); };
A.clearObjects = () => { ctl.world.clearObjects(); app.ui.camSnap = null; };
A.snap = () => { app.ui.camOn = true; app.ui.camSnap = ctl.world.cameraSnap(); };
A.toggleCam = () => { app.ui.camOn = !app.ui.camOn; };
A.reset = () => { ctl.resetAll(); app.ui.camSnap = null; };
A.toggleSwitch = (n) => { ctl.world.setSwitch(n, !ctl.world.sw[n]); };
A.newProgram = () => { ctl.setProgram(new Program(ctl.program.name)); save(); };
A.selectJob = (n) => { if (ctl.selectJob(n)) save(); };
A.newJob = (n) => { const p = ctl.newJob(n); if (p) { ctl.world.msg('Job ' + p.name + ' sẵn sàng.'); save(); } else ctl.world.msg('Tên job không hợp lệ.', 'warn'); };
A.loadSample = (n) => {
  if (n === 'b2') { ctl.loadJobSet(sampleLab2Jobs()); ctl.world.msg('Đã nạp chương trình mẫu Bài 2.'); save(); return; }
  if (typeof n === 'string' && n.startsWith('a2')) { ctl.loadJobSet(sampleLab1(n)); ctl.world.msg('Đã nạp bộ job mẫu ' + n.replace('a', '') + ' (MAIN + PICK + PLACE).'); }
  else { ctl.setProgram(+n === 2 ? sampleProgram2() : sampleProgram3()); ctl.world.msg('Đã nạp chương trình mẫu ' + n + '.'); }
  save();
};
A.saveFile = () => {
  const blob = new Blob([ctl.program.serialize()], { type: 'text/plain' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = ctl.program.name + '.txt'; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
};
A.openFile = async (f) => {
  if (!f) return;
  try { ctl.setProgram(Program.parse(await f.text())); ctl.world.msg('Đã mở ' + f.name); save(); } catch (e) { ctl.world.msg('Không đọc được tệp: ' + e.message, 'error'); }
};
A.runPC = async (code) => {
  const ui = app.ui;
  ui.pcClear();
  if (ctl.scriptRunning) { ctl.stopScript(); }
  const r = await ctl.runScript(code, (...a) => ui.pcPrint(a.join(' ')));
  if (r.ok) ui.pcPrint(tr('pc.ok'));
  else if (r.stopped) ui.pcPrint(tr('pc.stopped'));
  else ui.pcError(r.line, r.error);
  return r;
};
A.stopPC = () => { ctl.stopScript(); };

app.ui = new UI(app);
A.applyCompact();
window.addEventListener('resize', () => app.ui.fitPendant());
setTimeout(() => app.ui.fitPendant(), 50);
app.ui.labCollapsed = !q.get('open');
app.ui.renderLab();
ctl.world.on((e) => { if (e.type === 'msg' && e.level === 'error') { /* hiện trong nhật ký */ } });
progress.onDone = (st, sheet) => {
  if (window.__capture) (window.__newSteps = window.__newSteps || []).push(st.id);
  app.ui.toast(tr('lab.stepdone', (st.title[getLang()] || st.title.vi)));
  const nxt = progress.current(sheet.id);
  app.ui.openStep = nxt ? nxt.id : null;
  app.ui.renderLab();
  save();
};

// ---- chuột / bàn phím trên cảnh 3D -----------------------------------------------
let drag = null;
canvas.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, pan: e.shiftKey || e.button === 2 }; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointermove', (e) => {
  if (!drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  drag.x = e.clientX; drag.y = e.clientY;
  if (drag.pan) engine.pan(dx, dy); else engine.orbit(dx, dy);
});
canvas.addEventListener('pointerup', () => { drag = null; });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('wheel', (e) => { e.preventDefault(); engine.zoom(e.deltaY > 0 ? 1.1 : 0.9); }, { passive: false });
window.addEventListener('keydown', (e) => {
  const tag = (e.target.tagName || '').toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
  // ENABLE 3 trạng thái (Hình 9): Space = giữ nhẹ (bật); Shift + Space = bóp mạnh (tắt)
  if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) { if (e.shiftKey) pendant.press('ENABLE_HARD', true); else pendant.press('ENABLE', true); } return; }
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key.toLowerCase();
  if (k === 'p') A.toggleCompact();
  else if (k === 'l') A.toggleTheme();
  else if (k >= '1' && k <= '6') engine.setView(+k);
});
window.addEventListener('keyup', (e) => { if (e.code === 'Space') pendant.press('ENABLE', false); });
window.addEventListener('blur', () => pendant.press('ENABLE', false));
window.addEventListener('resize', () => engine.resize());

// ---- vòng lặp -------------------------------------------------------------------
let last = performance.now(), acc = 0, uiT = 0, saveT = 0, frames = 0;
function frame(now) {
  const dtMs = Math.min(100, now - last);
  last = now;
  if (!app.paused) {
    acc += (dtMs / 1000) * sim.speed;
    let n = 0;
    while (acc >= 1 / 120 && n < 40) { ctl.step(1 / 120); acc -= 1 / 120; n++; }
    if (n >= 40) acc = 0;
    progress.update(ctl.world);
  }
  station.update(dtMs / 1000);
  engine.begin();
  station.render();
  engine.end(dtMs);
  if (app.wantShot) { const cb = app.wantShot; app.wantShot = null; try { cb(canvas.toDataURL('image/jpeg', 0.88), canvas.width, canvas.height); } catch (e) { cb(null); } }
  uiT += dtMs; saveT += dtMs; frames++;
  if (uiT > 100) { uiT = 0; app.ui.refresh(); }
  if (saveT > 2500) { saveT = 0; save(); }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
app.ui.refresh();

// ---- chào + kiểm thử tự động ------------------------------------------------------
if (q.has('auto') || q.has('skipwelcome') || (store.name && q.has('fresh'))) {
  document.getElementById('welcome').style.display = 'none';
} else {
  app.ui.showWelcome(() => save());
  if (store.name) { /* vẫn hiện để đổi tên nếu muốn */ }
}

function domPress(key, down) {
  const el = document.querySelector(`#pd [data-key="${CSS.escape(key)}"]`);
  if (!el || key === 'HIGH_SPEED' || key === 'ESTOP') { pendant.press(key, down); return; }
  const ev = (type) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1 }));
  if (down) ev('pointerdown'); else ev('pointerup');
}

window.__lab = {
  app, ctl, pendant, progress, engine, SHEETS,
  /** "Xem tự làm": chạy một bài chậm theo thời gian thật, có chú thích; gọi lại để dừng. */
  async watch(lab) {
    if (window.__watching) { window.__watchAbort = true; return; }
    window.__watching = lab; window.__watchAbort = false;
    app.ui.renderLab();
    const r = await window.__lab.autopilot(lab, { watch: true, only: true });
    window.__watching = null;
    app.ui.caption('');
    app.ui.renderLab();
    return r;
  },
  async autopilot(upto = 'all', opt = {}) {
    const watch = !!opt.watch;
    app.paused = !watch;                   // nhanh: người dùng ảo tự tiến thời gian; xem: vòng lặp chạy thời gian thật
    let yields = 0;
    // chế độ chụp ảnh (chỉ dùng khi làm tài liệu): dừng lại mỗi khi một bước vừa đạt
    const checkpoint = async () => {
      if (window.__capture && window.__newSteps && window.__newSteps.length) {
        window.__waiting = window.__newSteps.shift();
        await new Promise((r) => { window.__resume = r; });
        window.__waiting = null;
      }
    };
    const io = {
      ctl, pendant,
      press: domPress,
      wait: watch ? async (sec) => {
        if (window.__watchAbort) throw new Error('Đã dừng xem tự làm.');
        await new Promise((r) => setTimeout(r, Math.max(4, (sec * 1000) / (sim.speed || 1))));
      } : async (sec) => {
        let t = 0;
        while (t < sec - 1e-9) { const d = Math.min(0.05, sec - t); ctl.advance(d, 1 / 60); progress.update(ctl.world); t += d; }
        if (++yields % 40 === 0) await new Promise((r) => setTimeout(r, 0));
        await checkpoint();
      },
      clear: () => A.clearObjects(), newJob: (n) => A.newJob(n), selectJob: (n) => A.selectJob(n),
      ui: async (k, v) => {
        const el = document.querySelector(`[data-key="${CSS.escape(k)}"]`);
        if (!el) throw new Error('ui: không thấy ' + k);
        if (el.type === 'radio') { el.checked = true; el.dispatchEvent(new Event('change', { bubbles: true })); return; }
        if (el.type === 'checkbox') { el.checked = !!v; el.dispatchEvent(new Event('change', { bubbles: true })); return; }
        if (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA') {
          el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); return;
        }
        if (/^MCBTN_|^MC_JOG[FB]$/.test(k)) { el.dispatchEvent(new PointerEvent(v === false ? 'pointerup' : 'pointerdown', { bubbles: true })); return; }
        el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      },
      caption: (t) => { if (watch) app.ui.caption(t); },
      loadSample: (n) => A.loadSample(n), mcSync: () => app.ui.mcPanel && app.ui.mcPanel.render(),
      tray: () => A.tray(), palette: () => A.palette(), snap: () => A.snap(),
      setSwitch: (n, on) => ctl.world.setSwitch(n, on),
      reset: () => A.reset(),
      newProgram: () => ctl.setProgram(new Program('LAB3')),
      runPC: async (code) => {
        let done = false;
        const p = A.runPC(code).then((r) => { done = true; return r; });
        for (let i = 0; i < 20000 && !done; i++) { ctl.advance(0.05, 1 / 60); progress.update(ctl.world); await Promise.resolve(); if (i % 50 === 0) await new Promise((r) => setTimeout(r, 0)); await checkpoint(); }
        const r = await p;
        if (!r.ok) throw new Error('PC: ' + r.error + ' @' + r.line);
      },
    };
    const ap = new Autopilot(io);
    const order = ['b1', 'b2', 'b3', 'b4', 'bx'];
    const last = upto === 'all' ? 4 : order.indexOf(upto);
    const first = opt.only ? last : 0;
    const labs = [() => ap.lab1(), () => ap.lab2(), () => ap.lab3(), () => ap.lab4(), () => ap.labX()];
    try {
      for (let i = first; i <= last; i++) { if (i || opt.only) A.reset(); await labs[i](); }
      window.__result = { ok: true, ...progress.count(), steps: SHEETS.map((s) => s.steps.map((st) => (progress.isDone(st.id) ? 'x' : '.')).join('')) };
    } catch (e) { window.__result = { ok: false, error: String(e && e.message), ...progress.count() }; }
    for (const s of SHEETS) { /* chốt tiến độ */ }
    app.paused = false;
    app.ui.renderLab();
    document.title = 'AUTO ' + progress.count().done + '/' + progress.count().total;
    return window.__result;
  },
};
if (q.has('capture')) window.__capture = true;
if (q.has('auto')) window.__lab.autopilot(q.get('auto') || 'all');
