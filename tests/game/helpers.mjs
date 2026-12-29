// Gemeinsames für Tests und Simulation: Verbindung mit eigener Uhr, Eingabe-Attrappe, fertiger Spielaufbau.
import { createLoopback } from '../../src/engine/net/index.js';
import { World } from '../../src/engine/world.js';
import { createBus } from '../../src/core/bus.js';
import { DEFAULTS } from '../../src/core/settings.js';
import { GameServer } from '../../src/game/server.js';
import { GameClient } from '../../src/game/client.js';

// Loopback, dessen Zeit von Hand weitergestellt wird. So läuft eine Partie in Node im Zeitraffer.
export function clockedLoopback(start = 100) {
  const net = createLoopback(), clock = { t: start };
  net.host.now = net.client.now = () => clock.t;
  return { ...net, clock };
}

// Tut so, als wäre sie Tastatur und Maus. keys = gehaltene Aktionen, press() = einmaliger Tastendruck
export function fakeInput() {
  const held = {}, out = { forward: 0, right: 0, dx: 0, dy: 0, pressed: new Set(), released: new Set() };
  let next = new Set();
  return {
    held, look: { dx: 0, dy: 0 },
    hold(a, on = true) { if (on && !held[a]) next.add(a); held[a] = on; },
    press(a) { next.add(a); },
    poll() {
      Object.assign(out, { forward: (held.forward ? 1 : 0) - (held.back ? 1 : 0), right: (held.right ? 1 : 0) - (held.left ? 1 : 0), jump: !!held.jump, crouch: !!held.crouch, walk: !!held.walk,
        fire: !!held.fire, altfire: !!held.altfire, use: !!held.use, dx: this.look.dx, dy: this.look.dy });
      this.look.dx = this.look.dy = 0; out.pressed = next; next = new Set();
      return out;
    },
  };
}

// Server und ein Client auf derselben Map, jeder mit eigener Kollisionswelt
export function setup({ mapData, nav = null, options = {}, name = 'Tester', stats = null }) {
  const net = clockedLoopback(), bus = createBus(), input = fakeInput(), log = [];
  bus.on('*', (type, data) => log.push([type, data]));
  const server = new GameServer({ mapData, world: new World(mapData), nav, transport: net.host, options, stats });
  const client = new GameClient({ mapData, world: new World(mapData), transport: net.client, bus, input, settings: structuredClone(DEFAULTS), profile: { name } });
  const run = (seconds, each) => {
    for (let n = Math.round(seconds * 60); n > 0; n--) { net.clock.t += 1 / 60; server.tick(1 / 60); client.update(1 / 60); each?.(); }
  };
  const me = () => server.byId.get(client.id);
  return { net, bus, input, log, server, client, run, me, events: (type) => log.filter((e) => e[0] === type).map((e) => e[1]) };
}

// Nachgebautes Netz mit mehreren Clients und Laufzeit (delay in s je Richtung), dazu ein Server
export function party({ mapData, nav = null, options = {}, names = ['Eins', 'Zwei'], delay = 0.05 }) {
  const clock = { t: 100 }, queue = [], copy = (m) => (m instanceof ArrayBuffer ? m.slice(0) : JSON.parse(JSON.stringify(m)));
  const post = (fn, m, rel) => queue.push({ at: clock.t + delay, fn, m: copy(m), rel });
  const ends = new Map(), H = { msg: [], leave: [], peer: [] };
  const host = { role: 'host', now: () => clock.t, rtt: () => delay * 2, peers: () => [...ends.keys()], onPeer: (f) => H.peer.push(f), onLeave: (f) => H.leave.push(f), onMessage: (f) => H.msg.push(f),
    send: (id, m, rel = true) => { const e = ends.get(id); if (e) post((x) => e.msg.forEach((f) => f('host', x, rel)), m, rel); },
    broadcast: (m, rel = true, except) => { for (const id of ends.keys()) if (id !== except) host.send(id, m, rel); }, close() {} };
  const server = new GameServer({ mapData, world: new World(mapData), nav, transport: host, options });
  const join = (name) => {
    const id = 'p' + (ends.size + 1) + name, e = { msg: [], leave: [] }, log = [], bus = createBus(), input = fakeInput();
    ends.set(id, e); H.peer.forEach((f) => f(id)); bus.on('*', (type, data) => log.push([type, data]));
    const transport = { role: 'client', now: () => clock.t, rtt: () => delay * 2, peers: () => ['host'], onPeer() {}, onLeave: (f) => e.leave.push(f), onMessage: (f) => e.msg.push(f), send: (_, m, rel = true) => post((x) => H.msg.forEach((f) => f(id, x, rel)), m, rel), close() { ends.delete(id); H.leave.forEach((f) => f(id)); } };
    const client = new GameClient({ mapData, world: new World(mapData), transport, bus, input, settings: structuredClone(DEFAULTS), profile: { name } });
    return { id, client, input, log, transport, events: (type) => log.filter((x) => x[0] === type).map((x) => x[1]) };
  };
  const all = names.map(join);
  const run = (seconds, each) => {
    for (let n = Math.round(seconds * 60); n > 0; n--) {
      clock.t += 1 / 60;
      while (queue.length && queue[0].at <= clock.t) { const q = queue.shift(); q.fn(q.m); }
      server.tick(1 / 60); for (const p of all) p.client.update(1 / 60); each?.();
    }
  };
  return { server, all, run, join: (name) => { const p = join(name); all.push(p); return p; }, clock };
}
