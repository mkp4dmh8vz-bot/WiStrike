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
