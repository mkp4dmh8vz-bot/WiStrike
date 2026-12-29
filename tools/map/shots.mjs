// Mehrere Bilder der Map mit einem Seitenaufruf: node tools/map/shots.mjs <Ordner> <hoch|mittel|niedrig> name=x,y,z,yaw,pitch[,t] …   (über tools/heavy.sh)
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..'), [dir, q, ...views] = process.argv.slice(2);
const port = 20000 + Math.floor(Math.random() * 20000), srv = spawn(process.execPath, [root + '/tools/serve.mjs', port], { stdio: 'pipe' });
await new Promise((r) => srv.stdout.once('data', r));
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
let dead = null;
page.on('console', (m) => { const t = m.text(); if (['error', 'warning'].includes(m.type()) && !t.includes('GPU stall')) console.log(`[${m.type()}]`, t.slice(0, 900)); });
page.on('pageerror', (e) => { dead = e; console.log('[pageerror]', (e.stack || e.message).slice(0, 900)); });
await page.goto(`http://localhost:${port}/dev/map.html?t=12&ui=0&q=${q}`, { waitUntil: 'load', timeout: 120000 });
for (let i = 0; i < 600 && !dead; i++) { if (await page.evaluate('window.__ready === true')) break; await page.waitForTimeout(300); }
if (!dead) for (const v of views) {
  const [name, list] = v.split('='), n = list.split(',').map(Number), t0 = Date.now();
  const i = await page.evaluate(([c, t]) => window.__shot(c, t), [n.slice(0, 5), n[5] ?? 12]);
  await page.screenshot({ path: `${dir}/${name}.png`, timeout: 120000 });
  console.log(name, i.calls, 'Aufrufe', Math.round(i.triangles / 1000) + 'k Dreiecke', 'geladen in', i.load, 'ms', 'Bild', Date.now() - t0, 'ms');
}
await browser.close(); srv.kill();
