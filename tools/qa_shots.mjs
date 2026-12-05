// 8 ảnh: 2 cỡ × 2 theme × 2 ngôn ngữ; kèm kiểm tra tràn chữ bằng DOM
import { launch } from './cdp.mjs';
const sizes = [[1600, 900], [1366, 768]], out = [];
for (const [W, H] of sizes) for (const theme of ['light', 'dark']) for (const lang of ['vi', 'en']) {
  const b = await launch(W, H, 1);
  await b.goto(`file:///home/claude/robot-lab-v2/dist/robot-lab-v2.html?skipwelcome=1&fresh=1&theme=${theme}&lang=${lang}&open=b2`, 2500);
  await b.ev(`(()=>{const a=__lab.app.actions;a.tray();a.tray();a.tray();return 1})()`);
  await b.sleep(2000);
  const name = `/tmp/qa/${W}_${theme}_${lang}.png`;
  await b.shot(name);
  // tràn chữ: phần tử có chữ mà scrollWidth > clientWidth (và overflow không cho cuộn), hoặc nút bị che
  const issues = await b.ev(`(()=>{
    const bad=[];const vis=e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0};
    for(const e of document.querySelectorAll('button,.tab,label,span,b,small,h1,h2,h3,td,th,div,select,a')){
      if(!vis(e)||!e.childNodes.length)continue;
      const hasText=[...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim());
      if(!hasText)continue;
      const cs=getComputedStyle(e);
      if(e.scrollWidth>e.clientWidth+2&&cs.overflowX!=='auto'&&cs.overflowX!=='scroll'&&cs.display!=='inline')bad.push('tràn ngang: '+(e.id||e.className)+' "'+e.textContent.trim().slice(0,30)+'" '+e.scrollWidth+'>'+e.clientWidth);
      if(e.scrollHeight>e.clientHeight+3&&cs.overflowY==='hidden'&&cs.display!=='inline')bad.push('tràn dọc: '+(e.id||e.className)+' "'+e.textContent.trim().slice(0,30)+'" '+e.scrollHeight+'>'+e.clientHeight);
    }
    // nút bị che: điểm giữa của nút không thuộc nút/ con của nó
    for(const e of document.querySelectorAll('#app button,#app select,#app input')){
      if(!vis(e))continue;const r=e.getBoundingClientRect();
      if(r.bottom<0||r.right<0||r.top>innerHeight||r.left>innerWidth){bad.push('ngoài màn hình: '+(e.id||e.dataset.key||e.textContent.trim().slice(0,20)));continue}
      const x=Math.min(innerWidth-1,Math.max(0,r.left+r.width/2)),y=Math.min(innerHeight-1,Math.max(0,r.top+r.height/2));
      const t=document.elementFromPoint(x,y);
      if(t&&!e.contains(t)&&!t.contains(e)&&!(e.closest('label')&&e.closest('label').contains(t)))bad.push('bị che: '+(e.id||e.dataset.key||e.textContent.trim().slice(0,20))+' bởi '+(t.id||t.className));
    }
    const de=document.documentElement;
    if(de.scrollWidth>innerWidth||de.scrollHeight>innerHeight)bad.push('trang cuộn: '+de.scrollWidth+'x'+de.scrollHeight+' > '+innerWidth+'x'+innerHeight);
    return [...new Set(bad)]})()`);
  // chớp hình: so sánh 3 khung liên tiếp ở vùng giao diện tĩnh (cột trái)
  out.push({ file: name, issues, errors: b.errors });
  await b.close();
}
for (const o of out) console.log(o.file, '\n  ' + (o.issues.length ? o.issues.join('\n  ') : 'không phát hiện') + (o.errors.length ? '\n  JS: ' + o.errors : ''));
