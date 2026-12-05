// Kiểm thử "người dùng ảo": bấm phím tay cầm làm hết 4 bài, phải đủ 20/20.
import { Controller, Program, sampleLab1, sampleLab2Jobs } from '../src/lab.js';
import { Pendant } from '../src/pendant.js';
import { Progress } from '../src/progress.js';
import { nodeUi } from '../src/uimap.js';
import { Autopilot } from '../src/autopilot.js';
import { SHEETS } from '../src/manual.js';

const ctl = new Controller();
const pd = new Pendant(ctl);
const prog = new Progress();
const io = {
  ctl, pendant: pd,
  press: (k, d) => pd.press(k, d),
  wait: async (sec) => { let t = 0; while (t < sec - 1e-9) { const d = Math.min(0.05, sec - t); ctl.advance(d, 1 / 60); prog.update(ctl.world); t += d; } },
  tray: () => ctl.world.addTrayObject(),
  palette: () => ctl.world.addNextPaletteObject(),
  clear: () => ctl.world.clearObjects(),
  newJob: (n) => ctl.newJob(n),
  selectJob: (n) => ctl.selectJob(n),
  loadSample: (n) => ctl.loadJobSet(n === 'b2' ? sampleLab2Jobs() : sampleLab1(n)),
  snap: () => ctl.world.cameraSnap(),
  setSwitch: (n, on) => ctl.world.setSwitch(n, on),
  reset: () => { ctl.resetAll(); },
  newProgram: () => ctl.setProgram(new Program('LAB3')),
  ui: (k, v) => nodeUi(ctl, k, v),
  log: (s) => console.log(' >', s, JSON.stringify(prog.count())),
  runPC: async (code) => {
    let done = false;
    const p = ctl.runScript(code, () => {}).then((r) => { done = true; return r; });
    for (let i = 0; i < 20000 && !done; i++) { ctl.advance(0.05, 1 / 60); prog.update(ctl.world); await Promise.resolve(); }
    const r = await p;
    if (!r.ok) throw new Error('PC: ' + r.error + ' @' + r.line);
  },
};
const ap = new Autopilot(io);
let fail = 0;
try { await ap.all(); } catch (e) { console.log('LỖI:', e.message); fail = 1; }
for (const s of SHEETS) console.log(s.id, s.steps.map((st) => (prog.isDone(st.id) ? 'x' : '.')).join(''));
const c = prog.count();
console.log('Tổng:', c.done + '/' + c.total);
if (c.done !== c.total || fail) process.exit(1);
