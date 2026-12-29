// Bildschirmfoto einer Testseite im kopflosen Chromium.
// node tools/shot.mjs "<pfad?query>" <datei.png> [--w 960] [--h 540] [--wait ms] [--ready] [--eval "js"] [--key "KeyW:500"]
// --ready wartet, bis die Seite window.__ready = true setzt (max. 120 s). Konsolenfehler werden ausgegeben.
// Startet bei Bedarf selbst einen Server. Bitte immer über tools/heavy.sh aufrufen.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const here = path.dirname(fileURLToPath(import.meta.url));
const a = process.argv.slice(2);
const opt = (n, d) => { const i = a.indexOf('--' + n); return i < 0 ? d : a[i + 1]; };
const has = (n) => a.includes('--' + n);
const [url, out] = a;
const port = 20000 + Math.floor(Math.random() * 20000);
const srv = spawn(process.execPath, [path.join(here, 'serve.mjs'), port], { stdio: 'pipe' });
await new Promise((r) => srv.stdout.once('data', r));
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: +opt('w', 960), height: +opt('h', 540) } });
page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) || has('log')) console.log(`[${m.type()}]`, m.text().slice(0, 600)); });
page.on('pageerror', (e) => console.log('[pageerror]', (e.stack || e.message).slice(0, 900)));
page.on('requestfailed', (r) => console.log('[requestfailed]', r.url()));
page.on('response', (r) => { if (r.status() >= 400) console.log('[http]', r.status(), r.url()); });
const t0 = Date.now();
await page.goto(`http://localhost:${port}/${url.replace(/^\//, '')}`, { waitUntil: 'load', timeout: 120000 });
if (has('ready')) await page.waitForFunction('window.__ready === true', null, { timeout: 180000 }).catch(() => console.log('[shot] __ready kam nicht'));
await page.waitForTimeout(+opt('wait', 500));
if (opt('key')) for (const k of opt('key').split(',')) { const [c, ms] = k.split(':'); await page.keyboard.down(c); await page.waitForTimeout(+ms || 50); await page.keyboard.up(c); }
if (opt('eval')) console.log('[eval]', JSON.stringify(await page.evaluate(opt('eval'))));
await page.screenshot({ path: out, timeout: 120000 });
console.log(`[shot] ${out} nach ${((Date.now() - t0) / 1000).toFixed(1)} s`);
await browser.close(); srv.kill();
