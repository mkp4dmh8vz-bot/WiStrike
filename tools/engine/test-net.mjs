// Prüft Raumsuche und Verbindung in mehreren Netzlagen mit zwei Browserfenstern: node tools/engine/test-net.mjs <ordner mit peer, aedes, ws>
import { createRequire } from 'node:module'; import { spawn } from 'node:child_process'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { startBrokers } from './vermittler.mjs';
const here = path.dirname(fileURLToPath(import.meta.url)), { chromium } = createRequire(import.meta.url)('playwright');
const web = 24000 + Math.floor(Math.random() * 9000), srv = spawn(process.execPath, [path.join(here, '..', 'serve.mjs'), web], { stdio: 'pipe' }); await new Promise((r) => srv.stdout.once('data', r));
const br = await startBrokers(process.argv[2], web + 10), browser = await chromium.launch({ args: ['--disable-background-timer-throttling'] });
const page = async (q) => { const p = await (await browser.newContext()).newPage(); p.on('pageerror', (e) => console.log('   [seite]', e.message)); await p.goto(`http://localhost:${web}/assets/icon.svg?${q}`); return p; };
const tot = (k) => br.query.split('&').map((x) => (k.includes(x.split('=')[0]) ? x.split('=')[0] + '=' + (x.startsWith('ntfy') ? 'http' : 'ws') + '://localhost:9' : x)).join('&');
const stumm = `vermittler=ws://localhost:${web + 13}/peerjs&mqtt=ws://localhost:9&ntfy=http://localhost:${web + 12}/stumm&ice=aus`;
const cases = [['Alles frei', br.query, br.query], ['Direkt gesperrt beim Mitspieler', br.query, br.query + '&direkt=aus'], ['Direkt gesperrt beim Host', br.query + '&direkt=aus', br.query], ['PeerJS ausgefallen', tot(['vermittler']), tot(['vermittler'])],
  ['Nur PeerJS geht', tot(['mqtt', 'ntfy']), tot(['mqtt', 'ntfy'])], ['Nur ntfy geht', tot(['mqtt', 'vermittler']), tot(['mqtt', 'vermittler'])], ['Host nur MQTT, Mitspieler alles', tot(['vermittler', 'ntfy']), br.query],
  ['Firmenfilter: Leitungen offen, aber stumm', stumm, stumm]];
let bad = 0;
for (const [name, qa, qb] of cases) {
  const A = await page(qa), B = await page(qb); br.count.mqtt = 0;
  const code = await A.evaluate(async () => { const n = await import('/src/engine/net/index.js'); window.log = []; window.H = await n.hostRoom({ onStatus: (t) => log.push(t), onGuest: (t) => log.push('* ' + t) }); window.got = []; H.onMessage((id, m, r) => { got.push([m.n ?? m.byteLength, r]); if (m.n != null) H.send(id, { echo: m.n }, r); }); return H.code; });
  const res = await B.evaluate(async (c) => {
    const n = await import('/src/engine/net/index.js'), log = [], t0 = performance.now();
    try {
      const T = await n.joinRoom({ code: c, onStatus: (t) => log.push(t) }), t1 = performance.now(), back = []; T.onMessage((_, m) => back.push(m.echo));
      for (let i = 0; i < 200; i++) T.send('host', { n: i }, true);
      T.send('host', { n: 'groß', x: 'ä'.repeat(40000) }, true); const f = setInterval(() => T.send('host', new Uint8Array(40).buffer, false), 31); await new Promise((r) => setTimeout(r, 2500)); clearInterval(f);
      return { art: T.kind(), beitritt: Math.round(t1 - t0), ordnung: back.filter((x) => typeof x === 'number').every((v, i) => v === i) && back.length === 201, zurueck: back.length, rtt: Math.round(T.rtt() * 1000), uhr: T.now(), wand: Date.now(), log };
    } catch (e) { return { fehler: e.message, log }; }
  }, code);
  const h = await A.evaluate(() => ({ uhr: H.now(), wand: Date.now(), peers: H.peers().length, schnell: got.filter((g) => !g[1]).length, log, wege: H.paths().filter((p) => p.state === 'auf').map((p) => p.name) }));
  const drift = res.uhr ? Math.round(((h.uhr - res.uhr) - (h.wand - res.wand) / 1000) * 1000) : null, ok = !res.fehler && res.ordnung && h.peers === 1; if (!ok) bad++;
  console.log(`${ok ? 'OK    ' : 'FEHLER'} ${name}: ${res.fehler || `${res.art}, Beitritt ${res.beitritt} ms, RTT ${res.rtt} ms, Uhr ${drift} ms daneben, ${h.schnell} schnelle Pakete in 2,5 s, MQTT-Nachrichten ${br.count.mqtt}`}  | Wege: ${h.wege.join(', ')}`);
  if (!ok) console.log('   Mitspieler:', res.log?.join(' > '), '\n   Host:', h.log.join(' > '), res.zurueck);
  await B.close(); await A.waitForTimeout(name === 'Alles frei' ? 1200 : 200); if (name === 'Alles frei') console.log('   nach Abgang beim Host:', await A.evaluate(() => H.peers().length)); await A.close();
}
const C = await page(br.query); console.log('Falscher Code:', await C.evaluate(async () => { const n = await import('/src/engine/net/index.js'), t = performance.now(); try { await n.joinRoom({ code: 'QQQQQ', timeout: 6000 }); return 'verbunden?!'; } catch (e) { return `${e.message} (${Math.round(performance.now() - t)} ms)`; } }));
for (const [n, q] of [['alles frei', br.query], ['alles gesperrt', tot(['vermittler', 'mqtt', 'ntfy'])], ['Firmenfilter', stumm]]) { const D = await page(q); console.log(`Verbindungstest (${n}):`, JSON.stringify(await D.evaluate(async () => { const n = await import('/src/engine/net/index.js'); const r = await n.testNetwork(() => {}); return r.lines.map((l) => `${l.name}: ${l.text}`).concat(r.text); }))); await D.close(); }
const G = await page(tot(['vermittler', 'mqtt', 'ntfy'])); console.log('Alles gesperrt, Beitritt:', await G.evaluate(async () => { const n = await import('/src/engine/net/index.js'), t = performance.now(), log = []; try { await n.joinRoom({ code: 'QQQQQ', onStatus: (x) => log.push(x) }); return 'verbunden?!'; } catch (e) { return `${log.join(' > ')} (${Math.round(performance.now() - t)} ms)`; } }));
if (false) console.log('Verbindungstest:', JSON.stringify(await C.evaluate(async () => { const n = await import('/src/engine/net/index.js'); const r = await n.testNetwork(() => {}); return r.lines.map((l) => `${l.name}: ${l.text}`).concat(r.text); }), null, 1));
await browser.close(); srv.kill(); console.log(bad ? `${bad} Lagen mit Fehler` : 'Alle Lagen bestanden'); process.exit(bad ? 1 : 0);
