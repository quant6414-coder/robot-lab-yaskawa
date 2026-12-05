// Thư viện nhỏ điều khiển Chrome không đầu qua CDP (dùng cho tools/capture.mjs).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
export async function launch(W = 1366, H = 768, scale = 1) {
  const port = 9800 + Math.floor(Math.random() * 400);
  const chrome = spawn('google-chrome', ['--headless=new', '--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist',
    `--remote-debugging-port=${port}`, `--window-size=${W},${H}`, '--user-data-dir=/tmp/chr' + port, 'about:blank'], { stdio: 'ignore' });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let ver;
  for (let i = 0; i < 60; i++) { try { ver = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); if (ver.length) break; } catch (e) { /* chờ */ } await sleep(250); }
  const ws = new WebSocket(ver.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0; const pend = new Map(); const errors = [];
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); } else if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text); };
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  await send('Runtime.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: scale, mobile: false });
  return {
    sleep, errors,
    async goto(url, wait = 1500) { await send('Page.navigate', { url }); await sleep(wait); },
    async ev(expr) { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error('EXC ' + JSON.stringify(r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text)); return r.result.result.value; },
    async shot(file, clip) { const p = { format: 'png' }; if (clip) p.clip = { ...clip, scale: 1 }; const s = await send('Page.captureScreenshot', p); fs.writeFileSync(file, Buffer.from(s.result.data, 'base64')); },
    /** Chuột thật (CDP Input): nhấn / nhả tại tọa độ. */
    async mouse(type, x, y) { await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 }); },
    async click(x, y, holdMs = 60) { await this.mouse('mouseMoved', x, y); await this.mouse('mousePressed', x, y); await sleep(holdMs); await this.mouse('mouseReleased', x, y); },
    /** Tâm của phần tử [data-key=k]. */
    async at(k) { return this.ev(`(()=>{const e=document.querySelector('[data-key="${k}"]');if(!e)return null;const r=e.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`); },
    close() { ws.close(); chrome.kill('SIGKILL'); },
  };
}
