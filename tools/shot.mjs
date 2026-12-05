// Chụp ảnh / chạy kiểm thử trình duyệt bằng Chrome không đầu qua giao thức CDP.
// Dùng: node tools/shot.mjs <url> <ra.png> [--w=1366 --h=768 --wait=1500 --eval="js" --waitfor="js biểu thức" --timeout=120000]
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const [url, out, ...rest] = process.argv.slice(2);
const opt = Object.fromEntries(rest.map((a) => { const m = /^--([^=]+)=(.*)$/.exec(a); return m ? [m[1], m[2]] : [a.replace(/^--/, ''), true]; }));
const W = +(opt.w || 1366), H = +(opt.h || 768);
const port = 9300 + Math.floor(Math.random() * 500);
const chrome = spawn('google-chrome', ['--headless=new', '--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist',
  `--remote-debugging-port=${port}`, `--window-size=${W},${H}`, '--user-data-dir=/tmp/chr' + port, 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ver;
for (let i = 0; i < 60; i++) { try { ver = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); if (ver.length) break; } catch (e) { /* chờ */ } await sleep(250); }
const ws = new WebSocket(ver.find((t) => t.type === 'page').webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0; const pend = new Map(); const errors = [];
ws.onmessage = (m) => {
  const d = JSON.parse(m.data);
  if (d.id && pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); }
  else if (d.method === 'Runtime.exceptionThrown') errors.push('EXC ' + (d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text));
  else if (d.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(d.params.type)) errors.push(d.params.type + ' ' + d.params.args.map((a) => a.value ?? a.description).join(' '));
};
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
await send('Runtime.enable'); await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url });
await sleep(+(opt.wait || 1500));
const ev = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) return 'EXC: ' + JSON.stringify(r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text); return r.result.result.value; };
if (opt.eval) { const t0 = Date.now(); const v = await ev(opt.eval); console.log('eval =>', JSON.stringify(v), (Date.now() - t0) + 'ms'); }
if (opt.waitfor) { const t0 = Date.now(); while (Date.now() - t0 < +(opt.timeout || 120000)) { if (await ev(opt.waitfor)) break; await sleep(500); } console.log('waitfor ok after', Date.now() - t0, 'ms'); }
if (opt.after) { await sleep(300); console.log('after =>', JSON.stringify(await ev(opt.after))); }
await sleep(+(opt.settle || 1500));
if (out && out !== '-') { const s = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(out, Buffer.from(s.result.data, 'base64')); console.log('saved', out); }
if (errors.length) console.log('CONSOLE:\n' + [...new Set(errors)].slice(0, 15).join('\n'));
ws.close(); chrome.kill('SIGKILL'); process.exit(0);
