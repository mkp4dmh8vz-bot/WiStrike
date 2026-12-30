// Lokale Vermittler zum Testen ohne Internet: PeerJS-Dienst, MQTT-Broker (WebSocket) und ein nachgebautes ntfy.
// Pakete "peer", "aedes" und "ws" werden aus dem angegebenen Ordner geladen.
import http from 'node:http'; import path from 'node:path'; import { createRequire } from 'node:module'; import { pathToFileURL } from 'node:url';
export async function startBrokers(dir, base) {
  const req = createRequire(path.resolve(dir, 'x.js')), { PeerServer } = req('peer'), { WebSocketServer, createWebSocketStream } = req('ws');
  const { Aedes } = await import(pathToFileURL(req.resolve('aedes')).href), aedes = await Aedes.createBroker();
  const count = { mqtt: 0, ntfy: 0, poll: 0 }; aedes.on('publish', (p, c) => { if (c) count.mqtt++; });
  PeerServer({ port: base, path: '/', host: '127.0.0.1' });
  const mq = http.createServer(); new WebSocketServer({ server: mq, handleProtocols: () => 'mqtt' }).on('connection', (ws, r) => aedes.handle(createWebSocketStream(ws), r)); mq.listen(base + 1, '127.0.0.1');
  // ntfy: offene Leitung (sse), Abruf (json?poll=1) und Senden. Unter /stumm/… bleibt die offene Leitung stumm wie hinter manchem Firmenfilter
  const subs = new Map(), store = new Map(); let nr = 0;
  http.createServer((q, r) => {
    const h = { 'access-control-allow-origin': '*' }, u = new URL(q.url, 'http://x'), seg = u.pathname.split('/').filter(Boolean), mute = seg[0] === 'stumm'; if (mute) seg.shift(); const t = seg[0];
    if (seg[1] === 'sse') { r.writeHead(200, { ...h, 'content-type': 'text/event-stream' }); r.flushHeaders(); if (mute) return; r.write('event: open\ndata: {"event":"open"}\n\n'); if (!subs.has(t)) subs.set(t, new Set()); subs.get(t).add(r); q.on('close', () => subs.get(t).delete(r)); return; }
    if (seg[1] === 'json') { count.poll++; const l = store.get(t) || [], s = u.searchParams.get('since'), i = l.findIndex((m) => m.id === s); r.writeHead(200, h).end(l.slice(i + 1).map((m) => JSON.stringify(m) + '\n').join('')); return; }
    let b = ''; q.on('data', (d) => { b += d; }); q.on('end', () => { count.ntfy++; const m = { id: 'm' + ++nr, event: 'message', topic: t, message: b }; if (!store.has(t)) store.set(t, []); store.get(t).push(m); if (b.length > 4096) console.log('   ntfy: Nachricht zu lang', b.length); for (const s of subs.get(t) || []) s.write(`data: ${JSON.stringify(m)}\n\n`); r.writeHead(200, h).end('{}'); });
  }).listen(base + 2, '127.0.0.1');
  // PeerJS-Dienst, der zwar „offen“ meldet, aber nichts weiterreicht
  new WebSocketServer({ port: base + 3, host: '127.0.0.1' }).on('connection', (ws) => ws.send('{"type":"OPEN"}'));
  await new Promise((ok) => setTimeout(ok, 300));
  return { count, query: `vermittler=ws://localhost:${base}/peerjs&mqtt=ws://localhost:${base + 1}/mqtt&ntfy=http://localhost:${base + 2}&ice=aus` };
}
