// Einstieg ins Netzwerk. Transport-Schnittstelle siehe docs/ARCHITEKTUR.md, Abschnitt 7. Ergänzung: kick(peerId) beim Host.
import { Hub, toBuffer } from './hub.js';

// Verbindung im selben Browser: Der Host spielt selbst mit. Nachrichten kommen sofort an, aber nie verschachtelt:
// Was ein Empfänger beim Verarbeiten sendet, wird danach zugestellt. So laufen auch ganze Partien in Node.
export function createLoopback() {
  const host = new Hub('host'), client = new Hub('client');
  const queue = [];
  let busy = false;
  const pass = (to, from, msg, reliable) => {
    const bin = toBuffer(msg);
    queue.push([to, from, bin ? (bin === msg ? bin.slice(0) : bin) : JSON.parse(JSON.stringify(msg)), reliable]);
    if (busy) return;
    busy = true;
    try { while (queue.length) { const [t, f, m, r] = queue.shift(); if (t._ids.has(f)) t._deliver(f, m, r); } } finally { busy = false; }
  };
  host.send = (id, msg, reliable = true) => { if (host._ids.has(id)) pass(client, 'host', msg, reliable); };
  client.send = (id, msg, reliable = true) => { if (client._ids.has('host')) pass(host, 'local', msg, reliable); };
  host.close = client.close = () => { host._leave('local'); client._leave('host'); };
  host.kick = () => host.close();
  host._join('local'); client._join('host');
  return { host, client };
}

// Fasst mehrere Host-Transporte zu einem zusammen (eigener Spieler plus Mitspieler aus dem Netz)
export function mergeTransports(...list) {
  const owner = (id) => list.find((t) => t.peers().includes(id));
  const all = (name) => (cb) => { const offs = list.map((t) => t[name](cb)); return () => offs.forEach((f) => f?.()); };
  return {
    role: 'host',
    get code() { return list.find((t) => t.code)?.code || ''; },
    now: () => list[0].now(),
    rtt: (id) => owner(id)?.rtt(id) ?? 0,
    peers: () => list.flatMap((t) => t.peers()),
    onPeer: all('onPeer'), onLeave: all('onLeave'), onMessage: all('onMessage'),
    send: (id, msg, reliable = true) => owner(id)?.send(id, msg, reliable),
    broadcast: (msg, reliable = true, exceptId) => { for (const t of list) t.broadcast(msg, reliable, exceptId); },
    kick: (id) => owner(id)?.kick?.(id),
    close: () => { for (const t of list) t.close(); },
  };
}

// Raumcode: fünf Zeichen, ohne solche, die man verwechselt (0 O, 1 I L, 2 Z, 5 S, 8 B)
const ALPHABET = 'ACDEFGHJKMNPQRTUVWXY34679';
export function makeRoomCode() {
  const r = crypto.getRandomValues(new Uint32Array(5));
  return Array.from(r, (n) => ALPHABET[n % ALPHABET.length]).join('');
}
export const cleanRoomCode = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

// Raum eröffnen und beitreten. onStatus(text, art) mit art 'info' | 'gut' | 'schlecht', beim Host zusätzlich onGuest(text, art)
export async function hostRoom(opts = {}) { return (await import('./rtc.js')).hostRtc({ ...opts, code: cleanRoomCode(opts.code) }); }
export async function joinRoom(opts = {}) { return (await import('./rtc.js')).joinRtc({ ...opts, code: cleanRoomCode(opts.code) }); }
export async function testNetwork(onLine) { return (await import('./diagnose.js')).diagnose(onLine); }
