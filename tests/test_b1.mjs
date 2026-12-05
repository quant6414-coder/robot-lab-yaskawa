// Kiểm thử Bài 1 (lỗi đã sửa thành bài kiểm thử): nam châm, IN/OUT + INTERLOCK, Work Home, va chạm, ENABLE 3 trạng thái, mẫu PDF.
import { Controller, sampleLab1, lab1Points, formatLine } from '../src/lab.js';
import { Pendant } from '../src/pendant.js';
import { DEG } from '../src/math.js';
let ok = 0, bad = 0;
const T = (n, c) => { if (c) ok++; else { bad++; console.log('SAI:', n); } };
const fresh = () => { const c = new Controller(), p = new Pendant(c); return { c, p, w: c.world }; };
{ // IN/OUT: SELECT một mình không đổi; INTERLOCK + SELECT đổi OUT#1
  const { p, w } = fresh();
  p.press('MENU_IN/OUT'); p.press('SUB_gout');
  T('mở General Purpose Output', p.screen === 'gout');
  p.press('SELECT'); T('SELECT một mình không bật', !w.out[1]);
  p.press('INTERLOCK', true); p.press('SELECT'); p.press('INTERLOCK', false);
  T('INTERLOCK + SELECT bật OUT#1', !!w.out[1]);
}
{ // nam châm hút khi chạm sát mặt trên, không hút khi cách xa
  const { c, w } = fresh(); const P = lab1Points();
  w.addNextPaletteObject();
  w.q = P.P001.map((v) => v * DEG); w.setOut(1, true); c.advance(0.1);
  T('cách 50 mm không hút', !w.held);
  w.setOut(1, false); w.q = P.P002.map((v) => v * DEG); w.setOut(1, true); c.advance(0.1);
  T('chạm mặt trên thì hút', !!w.held);
  w.q = P.P001.map((v) => v * DEG); c.advance(0.05); w.setOut(1, false); c.advance(1);
  T('tắt OUT#1 vật rơi về chỗ bên dưới', !w.held && Math.abs(w.objects[0].p[2] - 23) < 0.6);
}
{ // va chạm: hạ quá sâu → alarm 4315, servo tắt, không xuyên; RESET + lùi được, tiến tiếp thì báo lại
  const { c, w } = fresh(); const P = lab1Points();
  w.addNextPaletteObject();
  w.q = P.P001.map((v) => v * DEG);
  w.setMode('teach'); w.servoOnReady(); w.setEnable(true); w.setCoord('base'); w.speedLevel = 3;
  w.jogKey('Z-', true); c.advance(3); w.jogKey('Z-', false);
  T('alarm 4315', w.alarmCode === 4315 && w.servo === 'off');
  T('không xuyên vật (≤ 2.5 mm)', w.tcp()[2] > 38 - 2.5);
  w.servoOnReady(); T('chưa RESET thì không bật servo', w.servo === 'off');
  w.resetAlarm(); w.servoOnReady(); w.setEnable(false); w.setEnable(true);
  w.jogKey('Z-', true); c.advance(0.3); w.jogKey('Z-', false);
  T('tiến tiếp vào vật thì báo lại', w.alarmCode === 4315);
  w.resetAlarm(); w.servoOnReady(); w.setEnable(false); w.setEnable(true);
  w.jogKey('Z+', true); c.advance(0.5); w.jogKey('Z+', false);
  T('lùi ra được', !w.alarmCode && w.tcp()[2] > 50);
}
{ // va chạm palette khi chạy chương trình PLAY → lỗi, phải START lại
  const { c, w } = fresh();
  const s = sampleLab1('a21'); s.points.P002 = lab1Points().P002.slice(); s.points.P002[1] += 4; // điểm P002 bị dạy thấp
  c.loadJobSet(s); w.addNextPaletteObject();
  w.setMode('play'); w.servoOnReady(); c.start(); c.advance(30);
  T('PLAY chạm vật → alarm + chương trình lỗi', w.alarmCode === 4315 && c.run.state === 'error');
}
{ // ENABLE 3 trạng thái
  const { c, w, p } = fresh();
  w.setMode('teach'); w.servoOnReady(); p.press('ENABLE', true);
  T('giữ nhẹ → servo bật', w.servo === 'on');
  p.press('ENABLE_HARD', true);
  T('bóp mạnh → servo ngắt', w.servo !== 'on');
  p.press('ENABLE', true); T('đang bóp mạnh, giữ lại không bật', w.servo !== 'on');
  p.press('ENABLE', false); p.press('ENABLE', true); T('nhả hẳn rồi giữ nhẹ → bật lại', w.servo === 'on');
  void c;
}
{ // Work Home Pos bằng FWD
  const { c, w, p } = fresh();
  w.setMode('teach'); w.servoOnReady(); p.press('ENABLE', true);
  p.press('J2+', true); c.advance(1); p.press('J2+', false);
  p.press('MENU_ROBOT'); p.press('SUB_home'); p.press('FWD', true); c.advance(10); p.press('FWD', false);
  T('Work Home Pos về đủ 0', w.has('workhome.reached'));
}
{ // mẫu PDF chép nguyên văn
  const s = sampleLab1('a21'), f = (n) => s.jobs.find((j) => j.name === n).lines.map(formatLine).join(' | ');
  T('PICK-A1 đúng PDF', f('PICK-A1') === 'NOP | MOVJ P000 VJ=10.00 | MOVJ P001 VJ=10.00 | MOVJ P002 VJ=5.00 PL=0 | DOUT OT#(1) ON | MOVJ P001 VJ=10.00 | END');
  T('PLACE-B đúng PDF', f('PLACE-B') === 'NOP | MOVJ P000 VJ=10.00 | MOVJ P007 VJ=10.00 | MOVJ P008 VJ=5.00 PL=0 | DOUT OT#(1) OFF | MOVJ P007 VJ=5.00 | END');
  T('MAIN đúng PDF', f('MAIN') === 'NOP | CALL JOB:PICK-A1 | CALL JOB:PLACE-B | END');
}
{ // COORD 4 hệ, 4 mức tốc độ
  const { w, p } = fresh();
  const seen = []; for (let i = 0; i < 4; i++) { p.press('COORD'); seen.push(w.coord); }
  T('COORD Joint→Cartesian→Tool→User', seen.join(',') === 'base,tool,user,joint');
  for (let i = 0; i < 4; i++) p.press('LOW');
  T('có mức Rất chậm (INCH)', w.speedName === 'INCH');
}
{ // Bảng 2: DIRECT OPEN / SHIFT + DIRECT OPEN, AREA, PAGE, độ sáng
  const { c, p } = fresh();
  c.loadJobSet(sampleLab1('a21')); c.selectJob('MAIN'); c.cursor = 1;
  p.press('DIRECT_OPEN'); T('DIRECT OPEN trên CALL mở job được gọi', c.program.name === 'PICK-A1');
  c.cursor = 3; p.press('DIRECT_OPEN'); T('DIRECT OPEN trên MOVJ mở biến vị trí', p.screen === 'pvar' && p.pv === 2);
  p.press('SHIFT', true); p.press('DIRECT_OPEN'); p.press('DIRECT_OPEN'); p.press('SHIFT', false);
  T('SHIFT + DIRECT OPEN quay lại dòng ban đầu', c.program.name === 'MAIN' && c.cursor === 1 && p.screen === 'job');
  p.press('AREA'); p.press('AREA'); T('AREA về Main Menu mở menu', p.area === 0 && p.menu.open);
  p.press('CANCEL'); p.press('CANCEL');
  p.press('MAIN_MENU', true); p.press('UP'); p.press('MAIN_MENU', false); T('MAIN MENU + UP tăng độ sáng, menu giữ nguyên', p.bright === 4 && !p.menu.open);
  p.openScreen('pvar'); T('đèn PAGE ở Position Variable', p.view().status.pageLamp);
}
console.log(`Bài 1: ${ok} đạt, ${bad} sai`);
if (bad) process.exit(1);
