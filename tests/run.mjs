// Chạy tất cả bài kiểm thử Node:  node tests/run.mjs
import { spawnSync } from 'node:child_process';
const files = ['test_robot.mjs', 'test_sim.mjs', 'test_b1.mjs', 'test_mc.mjs', 'test_i18n.mjs', 'test_static.mjs', 'test_iochart.mjs', 'test_checker.mjs', 'test_faults.mjs', 'test_report.mjs', 'test_stationsheet.mjs', 'test_lab.mjs'];
let bad = 0;
for (const f of files) {
  console.log('=== ' + f);
  const r = spawnSync('node', [new URL('./' + f, import.meta.url).pathname], { stdio: 'inherit' });
  if (r.status !== 0) bad++;
}
console.log(bad ? `\n${bad} tệp kiểm thử lỗi` : '\nTất cả kiểm thử đạt');
process.exit(bad ? 1 : 0);
