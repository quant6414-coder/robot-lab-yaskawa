// node tools/snap.mjs out.png [query] [W] [H] [js]  -- chụp dist ở cỡ W×H
import { launch } from './cdp.mjs';
const [out, qs = '?skipwelcome=1&fresh=1', W = 1600, H = 900, js = ''] = process.argv.slice(2);
const b = await launch(+W, +H, 1);
await b.goto('file:///home/claude/robot-lab-v2/dist/robot-lab-v2.html' + qs, 2500);
await b.ev(`(()=>{const a=__lab.app.actions;a.tray();a.tray();a.tray();return 1})()`);
if (js) await b.ev(js);
await b.sleep(2200);
await b.shot(out);
console.log('errors:', JSON.stringify(b.errors));
await b.close();
