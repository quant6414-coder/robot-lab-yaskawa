// Chụp bộ ảnh minh họa từ bản dist MỚI (giao diện chốt lần 2, 1600x900).
//   node tools/capture2.mjs <thư_mục_ra> [--steps-only]
import { launch } from './cdp.mjs';
import fs from 'node:fs';
const OUT = process.argv[2] || '/home/claude/docs/img2';
fs.mkdirSync(OUT, { recursive: true });
const URL0 = 'file:///home/claude/robot-lab-v2/dist/robot-lab-v2.html';
const SC = 1.5;
const meta = { scale: SC };
const R = (sel) => `(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;const r=e.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}})()`;
const U = (sels) => `(()=>{let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;for(const s of ${JSON.stringify(sels)}){for(const e of document.querySelectorAll(s)){const r=e.getBoundingClientRect();x0=Math.min(x0,r.x);y0=Math.min(y0,r.y);x1=Math.max(x1,r.x+r.width);y1=Math.max(y1,r.y+r.height)}}return x0>1e8?null:{x:x0,y:y0,w:x1-x0,h:y1-y0}})()`;
const clipOf = (r, pad = 0) => ({ x: Math.max(0, r.x - pad), y: Math.max(0, r.y - pad), width: r.w + 2 * pad, height: r.h + 2 * pad });
const K = (keys) => keys.map((k) => `#pd [data-key="${k}"]`);

async function statics() {
  const b = await launch(1600, 900, SC);
  const settle = (ms = 1800) => b.sleep(ms);
  const L = (js) => b.ev(`(()=>{${js};return 1})()`);
  await b.goto(URL0 + '?skipwelcome=1&fresh=1', 2500);
  await L(`__lab.app.actions.tray4()`);
  await L(`__lab.ctl.advance(1,1/60)`); await settle(2500);
  await b.shot(OUT + '/overview_raw.png');
  meta.overview = {};
  for (const [k, s] of Object.entries({ top: '#top', tabs: '#tabs', pages: '#pages', viewbar: '#viewbar', gl: '#gl', stagebar: '#stagebar', panel: '#card_panel', io: '#card_io', log: '#card_log', pend: '#pend', left: '#left' })) meta.overview[k] = await b.ev(R(s));

  // ---- tay cầm
  const pr = await b.ev(U(['#pd', '#pd .enable']));
  await b.shot(OUT + '/pendant_raw.png', clipOf(pr, 6));
  meta.pendant = { origin: { x: Math.max(0, pr.x - 6), y: Math.max(0, pr.y - 6) }, groups: {} };
  const G = {
    mode: ['#pd .mode'], start: ['#pd .rnd:nth-child(2)'], hold: ['#pd .rnd:nth-child(3)'], estop: ['#pd .es'], screen: ['#pd .bez'], menu: ['#pd .smenu'],
    dpad: ['#pd .dpad'], fn: ['#pd .fn'], jogL: K(['J1-', 'J1+', 'J2-', 'J2+', 'J3-', 'J3+', 'E7-', 'E7+']), jogR: K(['J4-', 'J4+', 'J5-', 'J5+', 'J6-', 'J6+', 'E8-', 'E8+']),
    spd: ['#pd .spd'], fwdbwd: K(['BWD', 'FWD']), num: ['#pd .nk'], edit: ['#pd .ed'], enable: ['#pd .enable'],
  };
  for (const [g, sel] of Object.entries(G)) meta.pendant.groups[g] = await b.ev(U(sel));
  meta.pendant.parts = {};
  for (const [k, s] of Object.entries({ bar: '#pd .sbar', menu: '#pd .smenu', head: '#pd .shead', body: '#pd .sbody', ent: '#pd .sent', msg: '#pd .smsg', bez: '#pd .bez' })) meta.pendant.parts[k] = await b.ev(R(s));
  const bez = meta.pendant.parts.bez;
  meta.pendant.bez = bez;

  // ---- các màn hình của tay cầm
  await L(`__lab.app.actions.loadSample(2)`); await settle(700);
  await b.shot(OUT + '/scr_job.png', clipOf(bez, 2));
  await L(`__lab.pendant.press('INFORM_LIST')`); await settle(600);
  await b.shot(OUT + '/scr_inform.png', clipOf(bez, 2));
  await L(`const p=__lab.pendant;p.press('SELECT');p.press('INSERT')`); await settle(600);
  await b.shot(OUT + '/scr_insert.png', clipOf(bez, 2));
  await L(`const p=__lab.pendant;p.press('CANCEL');p.press('MAIN_MENU')`); await settle(600);
  await b.shot(OUT + '/scr_menu.png', clipOf(bez, 2));
  for (const name of ['robot', 'inout', 'home']) { await L(`__lab.pendant.openScreen(${JSON.stringify(name)})`); await settle(600); await b.shot(OUT + `/scr_${name}.png`, clipOf(bez, 2)); }
  await L(`__lab.pendant.openScreen('job')`);
  await L(`__lab.app.actions.newProgram()`);

  // ---- cảnh 3D
  const gl = await b.ev(R('#gl'));
  meta.gl = gl;
  const proj = async (pts) => { const o = {}; for (const [k, p] of Object.entries(pts)) o[k] = await b.ev(`(()=>{const e=__lab.engine;e.begin();const q=e.project(${JSON.stringify(p)});return {x:q[0],y:q[1]}})()`); return o; };
  const pts = { robot: [0, 0, 130], tray: [260, 0, 12], conveyor: [-80, -250, 30], sensor: [150, -250, 60], bin_common: [0, 250, 50], bin_red: [-106, 227, 50], bin_green: [-192, 161, 50], bin_blue: [-241, 65, 50], camera: [260, 0, 460], cabinet: [-370, 280, 130], tower: [-300, -120, 200] };
  const pts2 = { ...pts, hmi: [250, 430, 360], sign: [0, 430, 780], poster_safety: [-520, 430, 300], poster_dh: [520, 430, 300] };
  for (const v of [6, 1, 2, 3, 4, 5]) {
    await L(`__lab.engine.setView(${v},true)`); await settle(1800);
    const name = v === 6 ? 'view_top_raw' : v === 1 ? 'view_iso_raw' : `view${v}`;
    await b.shot(`${OUT}/${name}.png`, clipOf(gl));
    if (v === 6) meta.top = await proj(pts);
    if (v === 1) meta.iso = await proj(pts2);
  }
  // robot ở tư thế bất kỳ, có nhãn khớp
  await L(`const w=__lab.ctl.world;w.q=[25,35,20,30,-60,40].map(v=>v*Math.PI/180);__lab.engine.setView(2,true)`); await settle(1800);
  await b.shot(OUT + '/robot_labels.png', clipOf(gl));
  await L(`const w=__lab.ctl.world;w.q=[0,0,0,0,-90,0].map(v=>v*Math.PI/180);const e=__lab.engine;Object.assign(e.cam,{target:[10,-250,30],yaw:-1.0,pitch:0.55,dist:520});e.camGoal=null;w.setOut(2,true)`);
  await L(`__lab.ctl.advance(9.5,1/60)`); await settle(1800);
  await b.shot(OUT + '/conveyor.png', clipOf(gl));
  await L(`__lab.ctl.world.setOut(2,false)`);
  // camera 2D
  await L(`const w=__lab.ctl.world;w.clearObjects();const a=__lab.app.actions;a.tray4();a.snap();__lab.engine.setView(1,true)`); await settle(2000);
  const cw = await b.ev(U(['#camwin .hd', '#cam2d', '#camlist']));
  await b.shot(OUT + '/camwin.png', clipOf(cw));
  await b.shot(OUT + '/stage_cam.png', clipOf(await b.ev(U(['#viewbar', '#center', '#stagebar']))));
  await L(`__lab.app.actions.toggleCam()`);
  // bốn trang cột trái
  for (const id of ['lab', 'robot', 'pc', 'guide']) {
    await L(`__lab.app.ui.setTab(${JSON.stringify(id)});${id === 'lab' ? "__lab.app.ui.sheetId='b2';__lab.app.ui.labCollapsed=false;__lab.app.ui.renderLab()" : ''}`); await settle(500);
    await b.shot(`${OUT}/page_${id}.png`, clipOf(await b.ev(R('#left'))));
    meta['page_' + id] = await b.ev(R('#left'));
  }
  await L(`__lab.app.ui.setTab('lab');__lab.app.ui.labCollapsed=true;__lab.app.ui.renderLab()`); await settle(400);
  await b.shot(OUT + '/page_lab_list.png', clipOf(await b.ev(R('#left'))));
  // ba ô dưới khung 3D (có đèn I/O sáng)
  await L(`const w=__lab.ctl.world;w.setSwitch(3,true);w.setOut(1,true);w.setOut(2,true);__lab.ctl.world.msg('Bật servo.');`); await settle(900);
  const bt = await b.ev(R('#bottom'));
  await b.shot(OUT + '/bottom.png', clipOf(bt));
  meta.bottom = { origin: bt, panel: await b.ev(R('#card_panel')), io: await b.ev(R('#card_io')), log: await b.ev(R('#card_log')) };
  meta.stagebar = await b.ev(R('#stagebar')); meta.viewbar = await b.ev(R('#viewbar'));
  await b.shot(OUT + '/viewbar.png', clipOf(meta.viewbar)); await b.shot(OUT + '/stagebar.png', clipOf(meta.stagebar));
  b.close();

  const b2 = await launch(1600, 900, 1);
  await b2.goto(URL0 + '?fresh=1', 2200); await b2.sleep(1500);
  await b2.shot(OUT + '/welcome.png'); b2.close();
  const b3 = await launch(1600, 900, 1);
  await b3.goto(URL0 + '?skipwelcome=1&fresh=1&theme=dark&lang=en', 2500);
  await b3.ev(`(()=>{__lab.app.actions.tray4();return 1})()`); await b3.sleep(2500);
  await b3.shot(OUT + '/overview_dark_en.png'); b3.close();
}

async function steps() {
  const b = await launch(1600, 900, SC);
  await b.goto(URL0 + '?auto=all&capture=1', 1500);
  meta.steps = {};
  const t0 = Date.now();
  for (;;) {
    const w = await b.ev('window.__waiting || null');
    if (w) {
      const info = await b.ev(`(()=>{const st=__lab.SHEETS.flatMap(s=>s.steps).find(x=>x.id===${JSON.stringify(w)});const hint=st.hint||[];
        const pc=hint.includes('BTN_RUNPC'); const pend=hint.some(k=>!k.startsWith('BTN_'));
        __lab.app.ui.setTab(pc?'pc':'lab');
        for(const k of hint){for(const e of document.querySelectorAll('[data-key="'+k+'"]')){e.style.outline='3px solid #ff8a00';e.style.outlineOffset='1px';e.setAttribute('data-hl','1')}}
        return {pc,pend}})()`);
      await b.sleep(1500);
      const clip = info.pend ? { x: 326, y: 46, width: 1274, height: 854 } : info.pc ? { x: 0, y: 46, width: 1234, height: 854 } : { x: 326, y: 46, width: 908, height: 854 };
      await b.shot(`${OUT}/step_${w}.png`, clip);
      meta.steps[w] = { kind: info.pend ? 'pend' : info.pc ? 'pc' : 'stage' };
      await b.ev(`(()=>{document.querySelectorAll('[data-hl]').forEach(e=>{e.style.outline='';e.removeAttribute('data-hl')});window.__resume();return 1})()`);
      console.log('chụp', w);
    }
    if (await b.ev('!!window.__result')) break;
    if (Date.now() - t0 > 900000) { console.log('quá thời gian'); break; }
    await b.sleep(250);
  }
  console.log(JSON.stringify(await b.ev('window.__result')));
  b.close();
}
if (process.argv.includes('--steps-only')) Object.assign(meta, JSON.parse(fs.readFileSync(OUT + '/meta.json')));
else await statics();
fs.writeFileSync(OUT + '/meta.json', JSON.stringify(meta, null, 1));
await steps();
fs.writeFileSync(OUT + '/meta.json', JSON.stringify(meta, null, 1));
console.log('xong');
