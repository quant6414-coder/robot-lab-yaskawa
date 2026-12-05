// ============================================================================
// uimap.js - Bản Node (không DOM) của các nút / ô nhập trên giao diện, theo cùng data-key.
// Người dùng ảo trong kiểm thử Node "bấm" giao diện qua đây; trong trình duyệt nó bấm phần tử thật.
// Mỗi mục phải làm ĐÚNG việc mà handler trong ui.js / ui_mc.js / ui_yrc.js làm.
// ============================================================================
import { sampleLadder, BTN_NAMES } from './mc.js';

/** Thực hiện thao tác giao diện `key` (giá trị `val` cho ô nhập / danh sách). */
export function nodeUi(ctl, key, val) {
  const w = ctl.world, mc = ctl.mc, ax = w.axes, y = ctl.yrc;
  let m;
  // ---- chế độ lỗi ----
  if (key === 'FLT_MASTER') return ctl.faults.setEnabled(!!val);
  if (key === 'FLT_RANDOM') return ctl.faults.random();
  if (key === 'FLT_CLEAR') return ctl.faults.clearAll();
  if ((m = /^FLT_HINT_(\w+)$/.exec(key))) return ctl.faults.nextHint(m[1]);
  if ((m = /^FLT_(sensor|obstacle|servo|eth|key|offset)$/.exec(key))) return ctl.faults.set(m[1], val == null ? !ctl.faults.active.has(m[1]) : !!val);
  // ---- trạm, bảng điều khiển robot ----
  if ((m = /^SW(\d)$/.exec(key))) return w.setSwitch(+m[1], !w.sw[+m[1]]);
  if (key === 'BTN_PAL2' || key === 'BTN_PAL3') { const n = +key.slice(-1); w.clearObjects(); for (let i = 0; i < n; i++) w.addNextPaletteObject(); w.flag('palette.set' + n); return; }
  if (key === 'BTN_BELT') return w.spawnOnBelt();
  if (key === 'BTN_CLEAR') return w.clearObjects();
  if (key === 'BTN_TAKE') return w.removeFromTurntable();
  // ---- MP3300: thanh ghi 3.1 ----
  if ((m = /^MW(\d)$/.exec(key))) { mc._mwIn = mc._mwIn || ['', '', '', '']; mc._mwIn[+m[1]] = String(val); return; }
  if (key === 'MW_DECODE') { (mc._mwIn || []).forEach((v, i) => { mc.mw[i] = parseInt(String(v).replace(/^0x/i, ''), 16) || 0; }); mc.decodeMW(); w.flag('reg.decode'); return; }
  // ---- MPE720 ----
  if (key === 'MPE_NAME' || key === 'MPE_SERIES' || key === 'MPE_CTRL') { mc._mpeIn = { ...(mc._mpeIn || {}), [key]: val }; return; }
  const mpe = { MPE_NEW: 'newProject', MPE_IFD: 'ifdSave', MPE_LIO: 'lio', MPE_LIOSAVE: 'lioSave', MPE_SVC: 'svc', MPE_SVCSAVE: 'svcSave', MPE_TOPROJ: 'toProject', MPE_SAVE: 'save', MPE_FLASH: 'flash', MPE_RESTART: 'restart' }[key];
  if (mpe) {
    const a = mc._mpeIn || {};
    return mc.mpe(mpe, mpe === 'newProject' ? { name: String(a.MPE_NAME || '').trim(), series: a.MPE_SERIES, ctrl: a.MPE_CTRL } : mpe === 'svc' ? { ok: true } : {});
  }
  // ---- Ladder ----
  if (key === 'MC_RUN') return mc.setRun(!mc.run);
  if (key === 'MC_SAMPLE') { if (val) { mc.clearLadder(); sampleLadder(val).forEach((r) => mc.addRung(r)); } return; }
  if ((m = /^MCBTN_(\w+)$/.exec(key))) { const i = BTN_NAMES.indexOf(m[1]); mc.pressBtn(i, val !== false); return; }
  if ((m = /^BOXSW(\d)$/.exec(key))) return mc.setBoxSw(+m[1], !mc.boxSw[+m[1]]);
  if ((m = /^PANSW(\d)$/.exec(key))) return mc.setPanelSw(+m[1], !mc.panelSw[+m[1]]);
  // ---- Ethernet ----
  if ((m = /^F33_(\w+?)_(\w+)$/.exec(key))) { mc.fill33[m[1]][m[2]] = String(val); return; }
  if (key === 'F33_CHECK') { ['servoOn', 'servoOff', 'startJob'].forEach((c) => mc.checkFill33(c)); return; }
  if ((m = /^ETH_(\w+)$/.exec(key))) { mc.eth.cfg[m[1]] = m[1] === 'port' ? +val : val; mc.eth.saved = false; return; }
  if (key === 'MC_ETHSAVE') { mc.eth.saved = false; mc.mpe('ifdSave'); w.flag('eth.cfg.saved'); if (ctl.faults) ctl.faults.notifyFixed('eth'); return; }
  if (key === 'MC_IMPORT') { mc.eth.imported = true; w.flag('struct.import'); return; }
  if (key === 'MC_STVAR') { mc.eth.varName = String(val).trim(); return; }
  if (key === 'MC_STADDR') { mc.eth.structAddr = String(val).trim(); return; }
  if ((m = /^ST_(\w+)$/.exec(key))) {
    const s = String(val).trim();
    if (m[1] === 'res2') mc.eth.struct.res2 = s.replace(/^0x/i, '');
    else mc.eth.struct[m[1]] = s === '' ? 0 : (parseInt(s.replace(/^0x/i, ''), 16) >>> 0) || 0;
    return;
  }
  if (key === 'MC_TPL') { mc._tpl = val; return; }
  if (key === 'MC_STCHECK') return mc.checkStruct(mc._tpl || 'servoOn');
  if ((m = /^MSG_(\w+)$/.exec(key))) { mc.eth.msg[m[1]] = val === '' ? '' : +val; return; }
  // ---- Motion / trục (Bài 3) ----
  if ((m = /^MO_(MP\w+)$/.exec(key))) { mc._prog = m[1]; return; }
  if (key === 'MO_SRC') { mc.setCode(mc._prog || 'MP0001', String(val)); return; }
  if (key === 'MO_CHECK') { const r = mc.compile(mc._prog); if (r.ok) w.flag('motion.syntax.' + mc._prog); return r; }
  if (key === 'MO_TEST') { const r = mc.compile(mc._prog); if (r.ok) mc.manualStart(mc._prog); return r; }
  if (key === 'MO_STOP') { mc.manualStop(mc._prog); return; }
  if ((m = /^AX_(\w\d)_(\w+)$/.exec(key))) { mc._axIn = mc._axIn || {}; mc._axIn[m[1]] = { ...(mc._axIn[m[1]] || {}), [m[2]]: val }; return; }
  if ((m = /^MC_AX_(\w\d)$/.exec(key))) {
    const c = { ...ax.cfg[m[1]], ...((mc._axIn || {})[m[1]] || {}) };
    ax.setCfg(m[1], { creep: +c.creep || 0, ref: +c.ref || 0, dist: c.dist === '' || c.dist == null ? null : +c.dist, input: String(c.input || '').trim().toUpperCase() });
    return;
  }
  if ((m = /^SL_(\w\d)_(neg|pos)$/.exec(key))) { mc._slIn = mc._slIn || {}; mc._slIn[m[1] + m[2]] = val; return; }
  if ((m = /^MC_SL_(\w\d)$/.exec(key))) { const n = (mc._slIn || {})[m[1] + 'neg'], p = (mc._slIn || {})[m[1] + 'pos']; if (n !== undefined && p !== undefined && n !== '' && p !== '') ax.setSoft(m[1], +n, +p); return; }
  if (key === 'MC_LADON') { mc.ladderOn = !!val; return; }
  if (key === 'SET_SPEEDUNIT' || key === 'SET_ACCUNIT' || key === 'TR_AXIS' || key === 'TR_SPEED') { mc._in = { ...(mc._in || {}), [key]: val }; return; }
  const mpe2 = { MPE_FIXED: 'fixedImport', MPE_FIXEDSAVE: 'fixedSave', MPE_TESTRUN: 'testRun', MPE_AGREE: 'agree', MPE_AXISYES: 'axisYes' }[key];
  if (mpe2) return mc.mpe(mpe2);
  const i2 = mc._in || {};
  if (key === 'MPE_SETTING') return mc.mpe('settingSet', { speedUnit: i2.SET_SPEEDUNIT, accUnit: i2.SET_ACCUNIT });
  if (key === 'MPE_AXISOK') return mc.mpe('axisOk', { axis: i2.TR_AXIS });
  if (key === 'MPE_JOGSET') return mc.mpe('jogSet', { speed: +i2.TR_SPEED });
  if (key === 'MC_JOGEN') { const a = mc.testRun.axis; if (a) ax.setServo(a, !ax.servo[a]); return; }
  if (key === 'MC_JOGF' || key === 'MC_JOGB') { mc.trJog(val === false ? 0 : key === 'MC_JOGF' ? 1 : -1); return; }
  if ((m = /^MC_(GL\d+)$/.exec(key))) { mc._glIn = { ...(mc._glIn || {}), [m[1]]: val }; return; }
  if (key === 'MC_GLW') { for (const [k, v] of Object.entries(mc._glIn || {})) if (v !== '') mc.gl[k] = +v; w.flag('gl.written'); return; }
  // ---- Bài 4: giao diện kiểu Qt ----
  if ((m = /^YRC_(IP|PORT|FPORT|REGNO|REGVAL|SPEED|DIST|VEL)$/.exec(key))) { y._in = { ...(y._in || {}), [m[1]]: val }; return; }
  const st = y._ui || (y._ui = { mode: 'abs', frame: 'rpy', dist: 10, speed: 30, vals: [200, -100, 150, 180, 0, 0], servoOn: false, toolOn: false });
  const I = y._in || {};
  if (key === 'YRC_CONNECT') { if (y.connected) return y.disconnect(); return y.connect(I.IP ?? y.cfg.ip, I.PORT ?? y.cfg.port, I.FPORT ?? y.cfg.filePort); }
  if (key === 'YRC_STATUS') return y.readStatus();
  if (key === 'YRC_REGW') return y.writeReg(I.REGNO ?? 0, I.REGVAL ?? 1);
  if (key === 'YRC_REGR') return y.readReg(I.REGNO ?? 0);
  if (key === 'YRC_SERVO') { const on = !st.servoOn; const r = y.servo(on); if (r.ok) st.servoOn = on; return r; }
  if (key === 'YRC_TOOL') { st.toolOn = !st.toolOn; const r = y.tool(st.toolOn); if (!r.ok) st.toolOn = !st.toolOn; return r; }
  if (key === 'YRC_HOME') return y.goHome(st.speed);
  if (key === 'YRC_GETPOS') { const r = y.readPos(); y.readStatus(); return r; }
  if (key === 'YRC_GETJ') return y.readJoint();
  if (key === 'YRC_FK') { if (y.lastJoint) y.fk(y.lastJoint.deg); return; }
  if ((m = /^YRC_SET_(X|Y|Z|ROLL|PITCH|YAW)$/.exec(key))) { st.vals[['X', 'Y', 'Z', 'ROLL', 'PITCH', 'YAW'].indexOf(m[1])] = +val || 0; return; }
  if (key === 'YRC_XYZ' || key === 'YRC_RPY') { st.frame = key === 'YRC_XYZ' ? 'xyz' : 'rpy'; return; }
  if (key === 'YRC_LINK' || key === 'YRC_LINE' || key === 'YRC_INC') { st.mode = { YRC_LINK: 'link', YRC_LINE: 'abs', YRC_INC: 'inc' }[key]; return; }
  if (key === 'YRC_SPEED' || key === 'YRC_VEL') { st.speed = Math.max(1, Math.min(100, +val || 1)); return; }
  if (key === 'YRC_DIST') { st.dist = +val; return; }
  if (key === 'YRC_SETPOS') {
    const v = st.vals.slice();
    if (st.frame === 'xyz' && st.mode !== 'inc') { const p = y.lastPos || (y.readPos(), y.lastPos); if (p) { v[3] = p[3]; v[4] = p[4]; v[5] = p[5]; } }
    if (st.frame === 'xyz' && st.mode === 'inc') { v[3] = v[4] = v[5] = 0; }
    return y.move(st.mode === 'link' ? 1 : st.mode === 'abs' ? 2 : 3, st.speed, v);
  }
  if ((m = /^YRC_I(X|Y|Z|ROLL|PITCH|YAW)(P|M)$/.exec(key))) { const d = [0, 0, 0, 0, 0, 0]; d[['X', 'Y', 'Z', 'ROLL', 'PITCH', 'YAW'].indexOf(m[1])] = (m[2] === 'P' ? 1 : -1) * st.dist; return y.move(3, st.speed, d); }
  void ax;
  throw new Error('nodeUi: chưa có thao tác cho ' + key);
}
