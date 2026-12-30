// Zwei Tabs im selben Browserfenster, so wie man es am Laptop ausprobiert: Der Host-Tab liegt wirklich im Hintergrund.
// Spricht direkt mit Chromium, weil Playwright verdeckte Tabs künstlich wach hält.
// xvfb-run -a node tools/spiel/test-zwei-tabs.mjs <ordner mit peer, aedes, ws> [zusatz-parameter]      WARTEN=60 lässt den Host vorher 60 s verdeckt
import { createRequire } from 'node:module'; import { spawn } from 'node:child_process'; import path from 'node:path'; import { mkdtempSync } from 'node:fs'; import os from 'node:os'; import { fileURLToPath } from 'node:url'; import { startBrokers } from '../engine/vermittler.mjs';
const here = path.dirname(fileURLToPath(import.meta.url)), { chromium } = createRequire(import.meta.url)('playwright'), WS = createRequire(path.resolve(process.argv[2], 'x.js'))('ws');
const extra = process.argv[3] || 'rohbau', web = 21000 + Math.floor(Math.random() * 9000), dbg = web + 50, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const srv = spawn(process.execPath, [path.join(here, '..', 'serve.mjs'), web], { stdio: 'pipe' }); await new Promise((r) => srv.stdout.once('data', r));
const br = await startBrokers(process.argv[2], web + 10);
const chrome = spawn(chromium.executablePath(), [`--remote-debugging-port=${dbg}`, `--user-data-dir=${mkdtempSync(path.join(os.tmpdir(), 'tabs-'))}`, '--no-sandbox', '--no-first-run', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--window-size=1000,700', 'about:blank'], { stdio: 'ignore' });
let info; for (let i = 0; i < 60 && !info; i++) { await sleep(250); info = await fetch(`http://127.0.0.1:${dbg}/json/version`).then((r) => r.json()).catch(() => null); }
const ws = new WS(info.webSocketDebuggerUrl), wait = new Map(); let nr = 0; await new Promise((r) => ws.on('open', r));
ws.on('message', (d) => { const m = JSON.parse(d); if (m.id) { wait.get(m.id)?.(m); wait.delete(m.id); } else if (m.method === 'Runtime.exceptionThrown') console.log('   [fehler]', m.params.exceptionDetails.exception?.description?.slice(0, 300)); else if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(m.params.type)) { const t = m.params.args.map((a) => a.value ?? a.description).join(' '); if (!/GPU stall|KHR_par/.test(t)) console.log('   [konsole]', t.slice(0, 300)); } });
const cdp = (method, params = {}, sessionId) => new Promise((r) => { const id = ++nr; wait.set(id, r); ws.send(JSON.stringify({ id, method, params, sessionId })); });
const netz = extra.includes('vermittler=') ? '' : '&' + br.query, base = `http://localhost:${web}/index.html?q=niedrig&fenster&${extra}${netz}`;
async function tab(url) { const { result: { targetId } } = await cdp('Target.createTarget', { url }); const { result: { sessionId } } = await cdp('Target.attachToTarget', { targetId, flatten: true }); await cdp('Runtime.enable', {}, sessionId);
  const ev = async (e) => { const r = await cdp('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true, userGesture: true }, sessionId); if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || 'Fehler'); return r.result?.result?.value; };
  const until = async (e, s) => { const t = Date.now(); while (Date.now() - t < s * 1000) { if (await ev(e).catch(() => false)) return true; await sleep(200); } return false; }; return { ev, until, targetId }; }
const name = (n) => `(()=>{const i=document.querySelector('#name');i.value='${n}';i.dispatchEvent(new Event('input'));return true})()`;
const A = await tab(base); await A.until("!!document.querySelector('#name')", 30); await A.ev(name('Wirt')); await A.ev("document.querySelector('.act.main').click()");
if (!await A.until("[...document.querySelectorAll('.over')].some(o=>!o.hidden&&o.querySelector('.team.a'))", 120)) { console.log('Host startet nicht:', await A.ev("document.querySelector('.msg').textContent")); process.exit(1); }
const code = await A.ev('__ws.session.code'); if (process.env.TEAM !== 'nein') await A.ev("document.querySelector('.team.a').click()"); console.log('Raum', code);
const B = await tab(base + '#' + code); await B.until("!!document.querySelector('#name')", 30); await B.ev(name('Gast')); await sleep(500);
console.log('Host-Tab:', await A.ev('document.visibilityState'), '| Gast-Tab:', await B.ev('document.visibilityState'));
if (process.env.WARTEN) { console.log(`Host bleibt ${process.env.WARTEN} s verdeckt`); await sleep(process.env.WARTEN * 1000); }
const t0 = Date.now(); await B.ev("document.querySelector('.join .act').click()");
await B.until("[...document.querySelectorAll('.over')].some(o=>!o.hidden&&o.querySelector('.team.d')) || !!document.querySelector('.steps .bad')", 120);
console.log(`nach ${((Date.now() - t0) / 1000).toFixed(1)} s:`, await B.ev("[...document.querySelectorAll('.steps li')].map(l=>l.className+': '+l.textContent).join(' > ')"));
const ok = await B.ev('!!__ws.session?.transport'); if (ok) { await B.ev("document.querySelector('.team.d').click()"); await sleep(4000); console.log('Weg:', await B.ev('__ws.session?.transport.kind()'), '| Menschen laut Gast:', await B.ev("__ws.session?.client.view.players.filter(p=>!p.bot).map(p=>p.name).join(', ')"), '| Host-Tab:', await A.ev('document.visibilityState')); }
else console.log('Wege beim Host:', await A.ev("__ws.session?.net.paths().map(p=>p.name+' '+p.state).join(', ')"));
chrome.kill(); srv.kill(); console.log(ok ? 'BESTANDEN' : 'FEHLER'); process.exit(ok ? 0 : 1);
