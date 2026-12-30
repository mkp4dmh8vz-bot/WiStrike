// Zwei Browser spielen zusammen: einer öffnet einen Raum, der andere tritt über den Code bei.
// node tools/spiel/test-mehrspieler.mjs <ordner mit npm-Paketen peer, aedes, ws> [zusatz-parameter] [bilderordner]
import { createRequire } from 'node:module'; import { spawn } from 'node:child_process'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), req = createRequire(import.meta.url);
const { chromium } = req('playwright'); const { startBrokers } = await import('../engine/vermittler.mjs');
const extra = process.argv[3] || 'rohbau', out = process.argv[4], web = 21000 + Math.floor(Math.random() * 9000), sig = web + 1;
const srv = spawn(process.execPath, [path.join(here, '..', 'serve.mjs'), web], { stdio: 'pipe' }); await new Promise((r) => srv.stdout.once('data', r));
const br = await startBrokers(process.argv[2], sig);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
const base = `http://localhost:${web}/index.html?fenster&q=niedrig&${extra}&${br.query}`;
const open = async (name, hash = '') => { const p = await (await browser.newContext({ viewport: { width: 640, height: 360 } })).newPage(); p.on('pageerror', (e) => console.log(`[${name}]`, e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) console.log(`[${name}]`, m.text().slice(0, 300)); }); await p.goto(base + hash); await p.fill('#name', name); return p; };
const st = (p) => p.evaluate(() => { const s = __ws.session, c = s?.client, v = c?.view; return v ? { phase: v.phase, runde: v.round, ich: [v.me.name, v.me.team, v.me.alive, v.me.hp], spieler: v.players.map((q) => `${q.name}/${q.team}${q.bot ? '/bot' : ''} ${Math.round(q.x)},${Math.round(q.z)}`), ping: v.players.find((q) => q.id === v.me.id)?.ping, bilder: s.frames } : document.querySelector('.msg').textContent; });
const A = await open('Wirt'); await A.click('.act.main'); await A.waitForSelector('.team.a', { state: 'visible', timeout: 90000 });
const code = await A.evaluate(() => __ws.session.code); console.log('Raum', code); await A.evaluate(() => document.querySelector('.team.a').click());
const B = await open('Gast', '#' + code); console.log('Code im Feld:', await B.inputValue('#code')); await B.click('.join .act'); await B.waitForSelector('.team.d', { state: 'visible', timeout: 90000 }); await B.evaluate(() => document.querySelector('.team.d').click());
await A.waitForTimeout(6000); await B.evaluate(() => __ws.session.client.cmd.chat('Hallo Wirt', false)); await A.waitForTimeout(1500);
console.log('Wirt', JSON.stringify(await st(A))); console.log('Gast', JSON.stringify(await st(B)));
console.log('Weg:', await B.evaluate(() => __ws.session.transport.kind()), '| Pausenmenü beim Wirt:', await A.evaluate(() => __ws.session.net.paths().map((p) => p.name + ' ' + p.state).join(', '))); console.log('Chat beim Wirt:', await A.evaluate(() => document.querySelector('.chat').textContent));
await B.evaluate(() => __ws.session.client.cmd.ping(0, 0)); await A.waitForTimeout(1200); const pings = (p) => p.evaluate(() => __ws.session.client.view.pings.length); console.log('Ping des Gasts: beim Gast', await pings(B), '(soll 1), beim Wirt auf der anderen Seite', await pings(A), '(soll 0)');
await A.waitForTimeout(12000); console.log('Wirt', JSON.stringify(await st(A))); console.log('Gast', JSON.stringify(await st(B)));
// Easteregg: Beide Browser sehen die Zwillinge am selben Ort, und wenn der Gast einen trifft, wachen sie bei beiden auf
const twins = (p) => p.evaluate(() => __ws.session.client.entities.twins.map((w) => `${w.name.split(' ')[0]} ${w.x.toFixed(1)} ${w.z.toFixed(1)} ${['schläft', 'steht', 'läuft', 'erstarrt'][w.state]}`).join(', '));
console.log('Zwillinge beim Wirt:', await twins(A), '| beim Gast:', await twins(B));
await A.evaluate(() => { const s = __ws.session.server, g = s.players.find((q) => q.name === 'Gast'), w = s.twins.list[0]; if (g?.alive) s.twins.hit(w, g, w); });
await A.waitForTimeout(3500); console.log('Vom Gast geweckt, beim Wirt:', await twins(A), '| beim Gast:', await twins(B), '| Hinweis beim Gast:', await B.evaluate(() => document.querySelector('.notice').textContent));
if (out) { await A.screenshot({ path: path.join(out, 'mp-wirt.png') }); await B.screenshot({ path: path.join(out, 'mp-gast.png') }); }
await A.close(); await B.waitForTimeout(11000); console.log('Nach Abgang des Wirts, Gast sieht:', JSON.stringify(await st(B)), '|', await B.evaluate(() => document.querySelector('.msg').textContent));
await browser.close(); srv.kill(); process.exit(0);
