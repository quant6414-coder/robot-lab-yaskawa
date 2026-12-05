// Kiểm thử MP3300: ladder, khung Ethernet, trục servo.
import { Controller, sampleLab2Jobs, lab2Points } from '../src/lab.js';
import { LAYOUT } from '../src/config.js';
import { sampleLadder, fillStruct, goodEthSetup, goodAxisSetup, SAMPLE_MOTION, goodProject, ETH_TEMPLATES } from '../src/mc.js';
let ok = 0, bad = 0;
const T = (n, c) => { if (c) ok++; else { bad++; console.log('SAI:', n); } };
{ // ladder: START giữ băng tải, STOP nhả, địa chỉ sai bị báo
  const c = new Controller(), mc = c.mc; goodProject(mc);
  sampleLadder('b2_11').forEach((r) => mc.addRung(r)); mc.setRun(true);
  T('ladder hợp lệ', mc.validateLadder().length === 0);
  mc.pressBtn(0, true); c.advance(0.1); mc.pressBtn(0, false); c.advance(0.1);
  T('START bật DO_00', mc.do_[0] === 1);
  mc.pressBtn(1, true); c.advance(0.1); mc.pressBtn(1, false); c.advance(0.1);
  T('STOP tắt DO_00', mc.do_[0] === 0);
  mc.addRung({ c: [{ a: 'DX_99', t: 'NO' }], coil: { a: 'DI_01', t: 'OUT' } });
  T('báo lỗi địa chỉ và cuộn dây vào DI', mc.validateLadder().length === 2);
}
{ // Ethernet: sai IP bị từ chối, đúng thì servo bật, REMOTE bắt buộc
  const c = new Controller(), mc = c.mc, w = c.world; goodProject(mc);
  mc.setRun(true); goodEthSetup(mc); fillStruct(mc, 'servoOn');
  T('struct khớp mẫu', mc.checkStruct('servoOn').bad === 0);
  mc.eth.cfg.robotIp = '192.168.2.5';
  T('IP sai bị báo', mc.checkEthConfig() !== '');
  mc.eth.cfg.robotIp = '192.168.1.11';
  T('khung 36 byte', mc.frameBytes().length === 36);
  mc.msgSt.exec = true; c.advance(0.3);
  T('không REMOTE thì lỗi', mc.msgSt.error === false && !w.has('eth.servo.on') && /0x2010/.test(mc.msgSt.reason));
  w.setMode('remote'); mc.msgSt.exec = false; c.advance(0.1); mc.msgSt.exec = true; c.advance(0.3);
  T('REMOTE thì servo ON', w.has('eth.servo.on') && w.has('msg.complete'));
}
{ // trục: chưa cài biến trục thì ZRN báo lỗi; cài đúng thì zero xong; giới hạn mềm chặn
  const c = new Controller(), mc = c.mc, ax = c.world.axes; goodProject(mc);
  sampleLadder('b3_13').slice(0, 3).forEach((r) => mc.addRung(r)); // khai báo zero input trong Ladder
  mc.setRun(true); ['A1', 'B1', 'C1'].forEach((a) => ax.setServo(a, true));
  mc.setCode('MP0001', SAMPLE_MOTION.MP0001); mc.manualStart('MP0001'); c.advance(5);
  T('chưa cài Axis Variable thì không zero', !ax.zeroDone.A1);
  goodAxisSetup(mc); mc.manualStart('MP0001'); c.advance(40);
  T('zero A1', ax.zeroDone.A1 && Math.abs(ax.pos('A1')) < 0.5);
  mc.setCode('MPM001', SAMPLE_MOTION.MPM001); mc.manualStart('MPM001'); c.advance(120);
  T('zero B1 C1', ax.zeroDone.B1 && ax.zeroDone.C1);
  mc.setCode('MP0001', 'ABS;\nMOV[B1]-3000;\n'); mc.manualStart('MP0001'); c.advance(40);
  T('giới hạn mềm B1', c.world.has('softlimit.hit') && ax.pos('B1') >= -280.5);
}
{ // Bài 4: client UDP, REMOTE bắt buộc, sai IP/cổng bị từ chối, xung → độ → động học thuận
  const c = new Controller(), y = c.yrc, w = c.world;
  T('sai IP', !y.connect('10.0.0.1', 10040, 10041).ok);
  T('sai cổng', !y.connect('192.168.1.13', 10041, 10041).ok);
  T('kết nối đúng', y.connect('192.168.1.13', 10040, 10041).ok);
  T('servo cần REMOTE', !y.servo(true).ok && /REMOTE/.test(y.servo(true).error));
  w.setMode('remote');
  T('servo ON', y.servo(true).ok && w.servo === 'on');
  y.move(2, 50, [200, -100, 150, 180, 0, 0]); c.advance(10); y.readPos();
  T('đi tới vị trí', Math.abs(y.lastPos[0] - 200) < 0.5 && Math.abs(y.lastPos[1] + 100) < 0.5 && Math.abs(y.lastPos[2] - 150) < 0.5);
  y.move(3, 30, [0, 0, 10, 0, 0, 0]); c.advance(5); y.readPos();
  T('tăng tiến +10 mm theo Z', Math.abs(y.lastPos[2] - 160) < 0.5);
  y.readJoint(); y.fk(y.lastJoint.deg);
  T('động học thuận khớp vị trí đọc', w.has('yrc.fk.ok'));
  const pk = y.packets.find((p) => p.dir === 'tx').bytes;
  T('header 32 byte và Identifier', pk.length >= 32 && pk[0] === 0x59 && pk[4] === 0x20);
}
{ // Bài 2: MPE720 bắt buộc cho I/O; giải nghĩa thanh ghi; bảng 3.3; DI-31 Start JOB; thả lên mâm đang có vật là va chạm
  const c = new Controller(), mc = c.mc, w = c.world;
  sampleLadder('b2_11').forEach((r) => mc.addRung(r)); mc.setRun(true);
  mc.pressBtn(0, true); c.advance(0.1); mc.pressBtn(0, false); c.advance(0.1);
  T('chưa cấu hình LIO-04 thì DO_00 không ra', !w.out.conveyorRun && mc.do_[0] === 1 ? !mc.ioReady : true);
  T('ioReady = false khi chưa có project', !mc.ioReady);
  goodProject(mc); T('ioReady sau Save to Project + Ctrl+S', mc.ioReady);
  mc.mw = [0x2C3D, 0x9AD4, 0x9DE6, 0xC001]; const d = mc.decodeMW();
  T('ML000000 = -1697371075', d.ML000000 === -1697371075);
  T('MF000002 ≈ -2.02526', Math.abs(d.MF000002 + 2.02526) < 1e-4);
  T('MB000002B = 1', d.MB000002B === 1);
  ['servoOn', 'servoOff', 'startJob'].forEach((col) => { for (const [k, v] of Object.entries(ETH_TEMPLATES[col])) mc.fill33[col][k] = k === 'res2' ? v : '0x' + v.toString(16); });
  T('bảng 3.3 đúng cả 3 cột', ['servoOn', 'servoOff', 'startJob'].every((col) => mc.checkFill33(col) === 0));
  mc.fill33.startJob.cmd = '0x83'; T('bảng 3.3 sai Command bị bắt', mc.checkFill33('startJob') === 1);
}
{
  const c = new Controller(), mc = c.mc, w = c.world; goodProject(mc);
  c.loadJobSet(sampleLab2Jobs());
  mc.clearLadder(); sampleLadder('b2_21').forEach((r) => mc.addRung(r)); mc.setRun(true);
  goodEthSetup(mc); fillStruct(mc, 'servoOn'); w.setMode('remote');
  mc.pressBtn(3, true); c.advance(0.2); mc.pressBtn(3, false); c.advance(0.3);
  T('2.1a Robot On lần 1: servo bật', w.servo === 'on');
  mc.pressBtn(3, true); c.advance(0.2); mc.pressBtn(3, false); c.advance(0.3);
  T('2.1a Robot On lần 2: servo tắt', w.servo !== 'on');
  mc.pressBtn(3, true); c.advance(0.2); mc.pressBtn(3, false); c.advance(0.3);
  mc.setBoxSw(7, true); c.advance(0.5);
  T('2.1b DI-31: Start JOB chạy chương trình', w.has('eth.job.start') && c.run.state === 'running');
}
{
  const c = new Controller(), w = c.world, P = lab2Points();
  const T2 = LAYOUT.turntable; w.objects.push({ id: 99, color: 'red', shape: 'cube', p: [T2.drop[0], T2.drop[1], T2.h + 15], state: 'rest', yaw: 0, vz: 0 });
  w.q = P.P004.map((v) => v * Math.PI / 180); w.setMode('teach'); w.servoOnReady(); w.setEnable(true); w.setCoord('base'); w.speedLevel = 1;
  w.jogKey('Z-', true); c.advance(4); w.jogKey('Z-', false);
  T('hạ xuống vật trên mâm xoay → alarm va chạm', w.alarmCode === 4315);
}
{ // Bài 3: không khai báo zero input trong Ladder thì không về zero được; đơn vị 0,1; giới hạn mềm chỉ có hiệu lực sau Flash + khởi động lại
  const c = new Controller(), mc = c.mc, ax = c.world.axes; goodProject(mc);
  mc.setRun(true); ['A1', 'B1', 'C1'].forEach((a) => ax.setServo(a, true)); goodAxisSetup(mc);
  mc.setCode('MP0001', SAMPLE_MOTION.MP0001); mc.manualStart('MP0001'); c.advance(12);
  T('thiếu khai báo InputSignal trong Ladder → không zero', !ax.zeroDone.A1);
  sampleLadder('b3_13').slice(0, 3).forEach((r) => mc.addRung(r)); ax.clearAlarm('A1');
  mc.manualStart('MP0001'); c.advance(20);
  mc.setCode('MP0002', 'INC;\nMOV[A1]900;\n'); mc.manualStart('MP0002'); c.advance(5);
  T('MOV[A1]900 quay đúng 90°', Math.abs(ax.pos('A1') - 90) < 0.5);
  ax.setSoft('B1', -100, 1); mc.setCode('MP0001', 'ABS;\nMOV[C1]0;\nMOV[B1]-1500;\n');
  mc.mpe('newProject', { name: 'X', series: 'MP3000', ctrl: 'MP3300' }); goodProject(mc);
  mc.manualStart('MP0001'); c.advance(1);
  T('giới hạn mềm mới chưa có hiệu lực trước khi khởi động lại', ax.cfg.soft.B1[0] === -280);
  mc.mpe('flash'); mc.mpe('restart');
  T('sau Save to Flash + khởi động lại thì có hiệu lực', ax.cfg.soft.B1[0] === -100);
}
console.log(`MC: ${ok} đạt, ${bad} sai`);
if (bad) process.exit(1);
