// Lokale Vermittler zum Testen ohne Internet: PeerJS-Dienst, MQTT-Broker (WebSocket) und ein nachgebautes ntfy.
// Pakete "peer", "aedes" und "ws" werden aus dem angegebenen Ordner geladen.
import http from 'node:http'; import path from 'node:path'; import { createRequire } from 'node:module'; import { pathToFileURL } from 'node:url';
export async function startBrokers(dir, base) {
  const req = createRequire(path.resolve(dir, 'x.js')), { PeerServer } = req('peer'), { WebSocketServer, createWebSocketStream } = req('ws');
  const { Aedes } = await import(pathToFileURL(req.resolve('aedes')).href), aedes = await Aedes.createBroker();
  const count = { mqtt: 0, ntfy: 0 }; aedes.on('publish', (p, c) => { if (c) count.mqtt++; });
  PeerServer({ port: base, path: '/', host: '127.0.0.1' });
  const mq = http.createServer(); new WebSocketServer({ server: mq, handleProtocols: () => 'mqtt' }).on('connection', (ws, r) => aedes.handle(createWebSocketStream(ws), r)); mq.listen(base + 1, '127.0.0.1');
  const subs = new Map();
  http.createServer((q, r) => {
    const h = { 'access-control-allow-origin': '*' }, u = new URL(q.url, 'http://x'), t = u.pathname.split('/')[1];
    if (u.pathname.endsWith('/sse')) { r.writeHead(200, { ...h, 'content-type': 'text/event-stream' }); r.write('event: open\ndata: {"event":"open"}\n\n'); if (!subs.has(t)) subs.set(t, new Set()); subs.get(t).add(r); q.on('close', () => subs.get(t).delete(r)); return; }
    let b = ''; q.on('data', (d) => { b += d; }); q.on('end', () => { count.ntfy++; for (const s of subs.get(t) || []) s.write(`data: ${JSON.stringify({ event: 'message', message: b })}\n\n`); r.writeHead(200, h).end('{}'); });
  }).listen(base + 2, '127.0.0.1');
  await new Promise((ok) => setTimeout(ok, 300));
  return { count, query: `vermittler=ws://localhost:${base}/peerjs&mqtt=ws://localhost:${base + 1}/mqtt&ntfy=http://localhost:${base + 2}&ice=aus` };
}
