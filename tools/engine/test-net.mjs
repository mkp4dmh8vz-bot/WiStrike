// Zwei Browserfenster über WebRTC verbinden und messen. Braucht das npm-Paket "peer" (lokaler Vermittler), Ordner als Parameter:
//   tools/heavy.sh node tools/engine/test-net.mjs <ordner-mit-node_modules>
// Prüft außerdem Eingabe und Taktgeber im echten Browser.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), req = createRequire(import.meta.url), reqPeer = createRequire(path.resolve(process.argv[2], 'x.js'));
const { chromium } = req('playwright'), { PeerServer } = reqPeer('peer');
const web = 21000 + Math.floor(Math.random() * 9000), sig = web + 10000;
const srv = spawn(process.execPath, [path.join(here, '../serve.mjs'), web], { stdio: 'pipe' }); await new Promise((r) => srv.stdout.once('data', r));
process.on('exit', () => srv.kill());
const peer = PeerServer({ port: sig, path: '/', host: '127.0.0.1' });
const browser = await chromium.launch({ args: ['--disable-features=WebRtcHideLocalIpsWithMdns'] });
let bad = 0; const check = (name, ok, info = '') => { if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FEHLER'} ${name} ${info}`); };
const url = `http://localhost:${web}/leer.html?vermittler=ws://localhost:${sig}/peerjs&ice=aus`;
const open = async () => { const p = await (await browser.newContext()).newPage(); p.on('pageerror', (e) => console.log('[seite]', e.message)); p.on('console', (m) => { if (m.type() === 'error') console.log('[konsole]', m.text()); }); await p.route('**/leer.html*', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Test</title><body style="height:500px">' })); await p.goto(url); return p; };
try {
  const A = await open(), B = await open();
  const code = await A.evaluate(async () => {
    const n = await import('/src/engine/net/index.js'); window.log = [];
    const loop = n.createLoopback(), rtc = await n.hostRoom({ onStatus: (t, a) => log.push(a + ': ' + t) });
    window.T = n.mergeTransports(loop.host, rtc); window.left = [];
    T.onLeave((id) => left.push([id, performance.now()]));
    T.onMessage((id, m, rel) => { if (m instanceof ArrayBuffer) T.send(id, m, rel); else if (m.t === 'echo') T.send(id, { ...m, rel }, rel); });
    return T.code;
  });
  check('Raum offen', /^[A-Z0-9]{5}$/.test(code), code);
  const miss = await B.evaluate(async () => { const n = await import('/src/engine/net/index.js'); const t = performance.now(); try { await n.joinRoom({ code: 'AAAAA' }); return 'verbunden?'; } catch (e) { return `${e.message} (${((performance.now() - t) / 1000).toFixed(1)} s)`; } });
  check('Falscher Code wird verständlich gemeldet', miss.includes('nicht gefunden'), miss);
  const secs = await B.evaluate(async (c) => { const n = await import('/src/engine/net/index.js'); window.log = []; const t = performance.now(); window.T = await n.joinRoom({ code: ' ' + c.toLowerCase(), onStatus: (x, a) => log.push(a + ': ' + x) }); window.left = []; T.onLeave((id) => left.push(id)); return (performance.now() - t) / 1000; }, code);
  check('Beitritt', secs < 10, `${secs.toFixed(2)} s`); console.log('     ', (await B.evaluate(() => log)).join(' | '));
  const r = await B.evaluate(async () => {
    const got = []; T.onMessage((id, m, rel) => got.push([m, rel, performance.now()]));
    const wait = async (n) => { const t = performance.now(); while (got.length < n && performance.now() - t < 8000) await new Promise((r) => setTimeout(r, 2)); };
    for (let i = 0; i < 200; i++) T.send('host', { t: 'echo', i }); await wait(200);
    const order = got.length === 200 && got.every(([m], i) => m.i === i); got.length = 0;
    const big = 'ä'.repeat(400000); let t = performance.now(); T.send('host', { t: 'echo', big }); await wait(1); const bigOk = got[0]?.[0].big === big, bigMs = performance.now() - t; got.length = 0;
    const b = new Uint8Array(100000).map((_, i) => i * 7); T.send('host', b.buffer); await wait(1); const back = new Uint8Array(got[0]?.[0] || 0), binOk = back.length === b.length && back.every((v, i) => v === b[i]); got.length = 0;
    const lat = []; for (let i = 0; i < 60; i++) { got.length = 0; t = performance.now(); T.send('host', new ArrayBuffer(302), false); await new Promise((r) => { const c = new MessageChannel(); const go = () => (got.length || performance.now() - t > 500 ? r() : c.port1.postMessage(0)); c.port2.onmessage = go; go(); }); if (got.length) lat.push(got[0][2] - t); await new Promise((r) => setTimeout(r, 10)); }
    lat.sort((a, b) => a - b); return { order, bigOk, bigMs, binOk, n: lat.length, med: lat[lat.length >> 1], p95: lat[Math.floor(lat.length * 0.95)], rtt: T.rtt('host') * 1000 };
  });
  check('Reihenfolge von 200 festen Nachrichten', r.order); check('Große Nachricht 400.000 Zeichen', r.bigOk, `${r.bigMs.toFixed(0)} ms hin und zurück`); check('Binär 100 KB', r.binOk);
  check('Schnelle Pakete (302 Byte)', r.n > 55, `${r.n}/60, hin und zurück ${r.med.toFixed(1)} ms im Mittel, 95 %: ${r.p95.toFixed(1)} ms, rtt() ${r.rtt.toFixed(1)} ms`);
  const clock = () => ({ t: T.now(), wall: (performance.timeOrigin + performance.now()) / 1000 }), dev = [];
  let back = 0;
  for (let i = 0; i < 12; i++) { const [a, b] = await Promise.all([A.evaluate(clock), B.evaluate(clock)]); dev.push(((b.t - b.wall) - (a.t - a.wall)) * 1000); back += await B.evaluate(() => { let l = T.now(), n = 0; for (let k = 0; k < 2000; k++) { const x = T.now(); if (x < l) n++; l = x; } return n; }); await A.waitForTimeout(250); }
  const worst = Math.max(...dev.map(Math.abs)); check('Uhrabweichung unter 5 ms', worst < 5, `höchstens ${worst.toFixed(2)} ms, Rücksprünge ${back}`);
  check('Host kennt die Laufzeit', await A.evaluate(() => T.peers().length === 2 && T.rtt(T.peers()[1]) > 0));

  // Eingabe im echten Browser
  await B.evaluate(async () => { const { Input } = await import('/src/engine/input.js'), { DEFAULTS } = await import('/src/core/settings.js'); window.I = new Input({ element: document.body, settings: structuredClone(DEFAULTS) }); window.stopped = {}; window.addEventListener('keydown', (e) => { stopped[(e.ctrlKey ? 'Strg+' : '') + e.code] = e.defaultPrevented; }); });
  await B.keyboard.down('w'); await B.keyboard.down('Control'); for (const k of ['s', 'd', 'f', 'g', 'p', 'r', 'u']) await B.keyboard.press(k);
  const i1 = await B.evaluate(() => { const o = I.poll(), reload = o.pressed.has('reload'); I.poll(); return { f: o.forward, c: o.crouch, rel: reload, s: Object.entries(stopped).filter(([k]) => k !== 'ControlLeft').every(([, v]) => v), n: Object.keys(stopped).length }; });
  await B.evaluate(() => window.dispatchEvent(new Event('blur'))); const i2 = await B.evaluate(() => { const o = I.poll(); return [o.forward, o.crouch, o.released.has('forward')]; }); await B.keyboard.up('w'); await B.keyboard.up('Control');
  check('Eingabe: Tasten, Kürzel abgefangen, Loslassen bei Fokusverlust', i1.f === 1 && i1.c && i1.rel && i1.s && i1.n >= 8 && i2[0] === 0 && !i2[1] && i2[2], JSON.stringify([i1, i2]));
  await B.mouse.click(200, 200); const lock = await B.evaluate(() => I.lock()); await B.waitForTimeout(200); await B.mouse.move(300, 200); await B.mouse.move(400, 180); const m = await B.evaluate(() => { const o = I.poll(); return [I.locked, o.dx, o.dy]; });
  console.log('     Mausfang:', lock, JSON.stringify(m));
  const ticks = await B.evaluate(async () => { const { createTicker } = await import('/src/engine/ticker.js'); let n = 0; const t = createTicker(64, () => n++); t.start(); await new Promise((r) => setTimeout(r, 1000)); t.stop(); return n; }); check('Taktgeber 64 Hz im Worker', ticks > 55 && ticks < 68, `${ticks}`);

  // Abschied und Abbruch
  await B.evaluate(() => { I.dispose(); }); const t0 = Date.now(); await B.close(); await A.waitForFunction(() => left.length > 0, null, { timeout: 12000 }).catch(() => {});
  check('Host bemerkt das Gehen', (await A.evaluate(() => left.length)) === 1, `nach ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  const C = await open(); await C.evaluate(async (c) => { const n = await import('/src/engine/net/index.js'); window.T = await n.joinRoom({ code: c }); window.left = []; T.onLeave((id) => left.push(id)); }, code);
  await A.evaluate(() => { const id = T.peers().find((p) => p !== 'local'); T.kick(id); }); await C.waitForFunction(() => left.length > 0, null, { timeout: 5000 }).catch(() => {}); check('kick trennt den Mitspieler', (await C.evaluate(() => left.length)) === 1);
} catch (e) { bad++; console.log('FEHLER', e.stack || e); }
await browser.close(); srv.kill(); console.log(bad ? `${bad} Fehler` : 'Alles in Ordnung'); process.exit(bad ? 1 : 0);
