// Chụp bộ ảnh minh họa cho tài liệu từ bản dist mới nhất.  node tools/capture.mjs <thư_mục_ra>
// Ghi thêm meta.json: toạ độ các vùng (để vẽ số chú thích bằng PIL).
import { launch } from './cdp.mjs';
import fs from 'node:fs';
const OUT = process.argv[2] || '/home/claude/docs/img';
fs.mkdirSync(OUT, { recursive: true });
const URL0 = 'file:///home/claude/robot-lab-v2/dist/robot-lab-v2.html';
const meta = {};
const rectJS = (sel) => `(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;const r=e.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}})()`;

// ---------------------------------------------------------------- A. ảnh tĩnh
async function statics() {
  const b = await launch(1366, 768, 2);
  const settle = (ms = 1800) => b.sleep(ms);
  const clipOf = (r, pad = 0) => ({ x: Math.max(0, r.x - pad), y: Math.max(0, r.y - pad), width: r.w + 2 * pad, height: r.h + 2 * pad });

  // 1. tổng quan
  await b.goto(URL0 + '?skipwelcome=1&fresh=1', 2500);
  await b.ev(`(()=>{const a=__lab.app.actions;a.tray();a.tray();a.tray();return 1})()`);
  await b.ev(`__lab.ctl.advance(1,1/60)`);
  await settle(2500);
  await b.shot(OUT + '/overview_raw.png');
  meta.overview = {};
  for (const [k, s] of Object.entries({ top: '#top', left: '#left', gl: '#gl', pend: '#pend', panel: '#card_panel', io: '#card_io', log: '#card_log', view: '#viewbar', lab: '#card_lab', robot: '#card_robot', pc: '#card_pc', guide: '#card_guide' })) meta.overview[k] = await b.ev(rectJS(s));

  // 2. tay cầm
  const pr = await b.ev(rectJS('#pd'));
  await b.shot(OUT + '/pendant_raw.png', clipOf(pr, 4));
  meta.pendant = { origin: pr, groups: {} };
  const groups = {
    mode: ['MODE_TEACH', 'MODE_PLAY'], start: ['START'], hold: ['HOLD'], estop: ['ESTOP'],
    row1: ['MAIN_MENU', 'SELECT', 'SERVO_ON_READY', 'COORD'], row2: ['CANCEL', 'MOTION_TYPE', 'INFORM_LIST', 'BACK_SPACE'],
    jog: ['J1-', 'J1+', 'J2-', 'J3+', 'J4-', 'J5+', 'J6+', 'J6-', 'J2+', 'J3-', 'J4+', 'J5-', 'E7-', 'E8+'],
    speed: ['HIGH_SPEED', 'HIGH', 'LOW'], fwdbwd: ['BWD', 'FWD'], cursor: ['UP', 'DOWN', 'LEFT', 'RIGHT'],
    num: ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '.'], edit: ['INSERT', 'DELETE', 'MODIFY', 'ENTER'], enable: ['ENABLE'],
  };
  for (const [g, keys] of Object.entries(groups)) {
    const rs = [];
    for (const k of keys) { const r = await b.ev(rectJS(`#pd [data-key="${k}"]`)); if (r) rs.push(r); }
    const x0 = Math.min(...rs.map((r) => r.x)), y0 = Math.min(...rs.map((r) => r.y)), x1 = Math.max(...rs.map((r) => r.x + r.w)), y1 = Math.max(...rs.map((r) => r.y + r.h));
    meta.pendant.groups[g] = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }
  meta.pendant.screen = await b.ev(rectJS('#pd .scr'));
  meta.pendant.screenParts = { bar: await b.ev(rectJS('#pd .sbar')), menu: await b.ev(rectJS('#pd .smenu')), body: await b.ev(rectJS('#pd .sbody')), ent: await b.ev(rectJS('#pd .sent')), msg: await b.ev(rectJS('#pd .smsg')) };

  // 3. các màn hình tay cầm
  await b.ev(`(()=>{const a=__lab.app.actions;a.loadSample(2);return 1})()`);
  await settle(700);
  await b.shot(OUT + '/scr_job.png', clipOf(meta.pendant.screen, 2));
  await b.ev(`(()=>{const p=__lab.pendant;p.press('INFORM_LIST');return 1})()`); await settle(600);
  await b.shot(OUT + '/scr_inform.png', clipOf(meta.pendant.screen, 2));
  await b.ev(`(()=>{const p=__lab.pendant;p.press('SELECT');p.press('INSERT');return 1})()`); await settle(600);
  await b.shot(OUT + '/scr_insert.png', clipOf(meta.pendant.screen, 2));
  await b.ev(`(()=>{const p=__lab.pendant;p.press('CANCEL');p.press('MAIN_MENU');return 1})()`); await settle(600);
  await b.shot(OUT + '/scr_menu.png', clipOf(meta.pendant.screen, 2));
  for (const [name, idx] of [['robot', 1], ['inout', 2], ['home', 3]]) {
    await b.ev(`(()=>{const p=__lab.pendant;p.openScreen(${JSON.stringify(name)});return 1})()`); await settle(600);
    await b.shot(OUT + `/scr_${name}.png`, clipOf(meta.pendant.screen, 2));
  }
  await b.ev(`__lab.pendant.openScreen('job')`);

  // 4. cảnh 3D: các góc nhìn
  const gl = await b.ev(rectJS('#gl'));
  meta.gl = gl;
  await b.ev(`(()=>{const e=__lab.engine;e.setView(3,true);return 1})()`); await settle(2200);
  await b.shot(OUT + '/view_top_raw.png', clipOf(gl));
  const pts = { robot: [0, 0, 130], tray: [260, 0, 12], conveyor: [-80, -250, 30], sensor: [150, -250, 60], bin_common: [0, 250, 50], bin_red: [-106, 227, 50], bin_green: [-192, 161, 50], bin_blue: [-241, 65, 50], camera: [260, 0, 460], cabinet: [-370, 280, 130], tower: [-300, -120, 200] };
  meta.top = {};
  for (const [k, p] of Object.entries(pts)) meta.top[k] = await b.ev(`(()=>{const e=__lab.engine;e.begin();const q=e.project(${JSON.stringify(p)});return {x:q[0],y:q[1]}})()`);
  await b.ev(`(()=>{const e=__lab.engine;e.setView(1,true);return 1})()`); await settle(2200);
  await b.shot(OUT + '/view_iso_raw.png', clipOf(gl));
  meta.iso = {};
  const pts2 = { ...pts, hmi: [250, 430, 360], sign: [0, 430, 780], poster_safety: [-520, 430, 300], poster_dh: [520, 430, 300], table: [-200, -330, 0], floor: [300, -500, -700] };
  for (const [k, p] of Object.entries(pts2)) meta.iso[k] = await b.ev(`(()=>{const e=__lab.engine;e.begin();const q=e.project(${JSON.stringify(p)});return {x:q[0],y:q[1]}})()`);
  // góc cận cảnh robot có nhãn khớp, ở tư thế bất kỳ
  await b.ev(`(()=>{const w=__lab.ctl.world;w.q=[25,35,20,30,-60,40].map(v=>v*Math.PI/180);const e=__lab.engine;e.setView(5,true);return 1})()`); await settle(2200);
  await b.shot(OUT + '/robot_labels.png', clipOf(gl));
  // băng tải và cảm biến
  await b.ev(`(()=>{const w=__lab.ctl.world;w.q=[0,0,0,0,-90,0].map(v=>v*Math.PI/180);const e=__lab.engine;Object.assign(e.cam,{target:[10,-250,30],yaw:-1.0,pitch:0.55,dist:520});e.camGoal=null;w.setOut(2,true);w.advance?w.advance(0):0;return 1})()`);
  await b.ev(`__lab.ctl.advance(9.5,1/60)`); await settle(2200);
  await b.shot(OUT + '/conveyor.png', clipOf(gl));
  await b.ev(`(()=>{const w=__lab.ctl.world;w.setOut(2,false);return 1})()`);
  // camera 2D
  await b.ev(`(()=>{const w=__lab.ctl.world;w.clearObjects();const a=__lab.app.actions;for(let i=0;i<4;i++)a.tray();a.snap();__lab.engine.setView(1,true);return 1})()`); await settle(2200);
  const cw = await b.ev(rectJS('#camwin'));
  await b.shot(OUT + '/camwin.png', clipOf(cw));
  await b.ev(`__lab.app.actions.toggleCam()`);
  // thẻ Lab, PC, Robot, Guide
  for (const [id, f] of [['lab', 'card_lab'], ['robot', 'card_robot'], ['pc', 'card_pc'], ['guide', 'card_guide']]) {
    await b.ev(`(()=>{const c=document.getElementById('card_${id}');c.scrollIntoView({block:'start'});return 1})()`); await settle(500);
    const r = await b.ev(rectJS('#card_' + id));
    const h = Math.min(r.h, 560);
    await b.shot(OUT + `/${f}.png`, clipOf({ x: r.x, y: r.y, w: r.w, h }));
  }
  await b.ev(`document.getElementById('left').scrollTop=0`);
  // thanh dưới
  const bt = await b.ev(rectJS('#bottom'));
  await b.shot(OUT + '/bottom.png', clipOf(bt));
  meta.bottom = { panel: await b.ev(rectJS('#card_panel')), io: await b.ev(rectJS('#card_io')), log: await b.ev(rectJS('#card_log')), origin: bt };
  // chào, tối, EN
  b.close();

  const b2 = await launch(1366, 768, 1);
  await b2.goto(URL0 + '?fresh=1', 2200); await b2.sleep(1500);
  await b2.shot(OUT + '/welcome.png');
  b2.close();
  const b3 = await launch(1366, 768, 1);
  await b3.goto(URL0 + '?skipwelcome=1&fresh=1&theme=dark&lang=en', 2500);
  await b3.ev(`(()=>{const a=__lab.app.actions;a.tray();a.tray();return 1})()`); await b3.sleep(2500);
  await b3.shot(OUT + '/overview_dark_en.png');
  b3.close();
  const b4 = await launch(1366, 768, 1);
  await b4.goto(URL0 + '?skipwelcome=1&fresh=1&theme=dark&lang=vi', 2500);
  await b4.ev(`(()=>{const a=__lab.app.actions;a.tray();return 1})()`); await b4.sleep(2500);
  await b4.shot(OUT + '/overview_dark_vi.png');
  b4.close();
}

// ---------------------------------------------------------------- B. ảnh từng bước
async function steps() {
  const b = await launch(1366, 768, 1.5);
  await b.goto(URL0 + '?auto=all&capture=1', 1500);
  meta.steps = {};
  const t0 = Date.now();
  for (;;) {
    const w = await b.ev('window.__waiting || null');
    if (w) {
      const info = await b.ev(`(()=>{const st=__lab.SHEETS.flatMap(s=>s.steps).find(x=>x.id===${JSON.stringify(w)});const hint=st.hint||[];
        const full=hint.some(k=>k.startsWith('BTN_'));
        for(const k of hint){for(const e of document.querySelectorAll('[data-key="'+k+'"]')){e.style.outline='3px solid #ff8a00';e.style.outlineOffset='1px';e.setAttribute('data-hl','1')}}
        if(hint.includes('BTN_RUNPC')){document.getElementById('card_pc').scrollIntoView({block:'center'})}
        return {full}})()`);
      await b.sleep(1600);
      const clip = info.full ? { x: 0, y: 36, width: 1366, height: 732 } : { x: 344, y: 36, width: 1022, height: 576 };
      await b.shot(`${OUT}/step_${w}.png`, clip);
      meta.steps[w] = { full: info.full };
      await b.ev(`(()=>{document.querySelectorAll('[data-hl]').forEach(e=>{e.style.outline='';e.removeAttribute('data-hl')});window.__resume();return 1})()`);
      console.log('chụp', w);
    }
    const done = await b.ev('!!window.__result');
    if (done) break;
    if (Date.now() - t0 > 600000) { console.log('quá thời gian'); break; }
    await b.sleep(250);
  }
  console.log(JSON.stringify(await b.ev('window.__result')));
  b.close();
}

if (!process.argv.includes('--steps-only')) await statics();
if (process.argv.includes('--steps-only')) Object.assign(meta, JSON.parse(fs.readFileSync(OUT + '/meta.json')));
fs.writeFileSync(OUT + '/meta.json', JSON.stringify(meta, null, 1));
await steps();
fs.writeFileSync(OUT + '/meta.json', JSON.stringify(meta, null, 1));
console.log('xong');
