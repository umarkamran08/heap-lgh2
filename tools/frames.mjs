// HARNESS: grab frames from a .webm via Chromium. node tools/frames.mjs <video> <outPrefix> <t1,t2,...|fractions>
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
const require = createRequire('C:/Users/QS/Desktop/Copilotkit/Antigravity-react/autorecorder/package.json');
const { chromium } = require('playwright');
const [video, out, fr] = process.argv.slice(2);
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
await p.setContent(`<video id=v src="${pathToFileURL(video).href}" muted style="width:1280px;height:720px"></video>`);
const dur = await p.evaluate(() => new Promise(r => { const v = document.getElementById('v'); const go = () => { if (isFinite(v.duration)) r(v.duration); else { v.currentTime = 1e9; v.ondurationchange = () => isFinite(v.duration) && r(v.duration); } }; v.readyState >= 1 ? go() : v.onloadedmetadata = go; }));
for (const [i, f] of fr.split(',').map(Number).entries()) {
  await p.evaluate(t => new Promise(r => { const v = document.getElementById('v'); v.onseeked = () => r(); v.currentTime = t; }), f * dur);
  await p.waitForTimeout(300); await p.screenshot({ path: `${out}-${i}.png` });
}
console.log(video, 'duration', dur.toFixed(1)); await b.close();
