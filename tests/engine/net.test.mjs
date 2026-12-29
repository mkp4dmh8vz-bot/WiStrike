// Codec, Interpolation, Loopback, Zusammenlegen, Taktgeber
import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeStates, decodeStates, isStates } from '../../src/engine/net/codec.js';
import { InterpBuffer } from '../../src/engine/net/interp.js';
import { createLoopback, mergeTransports, makeRoomCode } from '../../src/engine/net/index.js';
import { createTicker } from '../../src/engine/ticker.js';
import { box, floor, worldOf } from './helper.mjs';

const near = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol, `${a} statt ${b}`);
const st = (o) => ({ id: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, crouch: 0, flags: 0, weapon: 0, mover: -1, ...o });

test('Codec-Rundlauf', () => {
  const list = Array.from({ length: 10 }, (_, i) => st({ id: i, x: -59.123 + i * 13, y: 4.2, z: 39.9 - i * 8, vx: 6.35, vy: -14.7, vz: -i, yaw: -3.1 + i * 0.68, pitch: 1.5 - i * 0.33, crouch: i / 9, flags: (1 << i) | 32768, weapon: i === 3 ? -1 : i, mover: i - 1 }));
  const buf = encodeStates(12345.678, list);
  assert.ok(isStates(buf)); assert.equal(buf.byteLength, 302); assert.equal(isStates(new ArrayBuffer(302)), false); assert.equal(isStates('x'), false);
  const r = decodeStates(buf); assert.equal(r.time, 12345.678);
  r.states.forEach((s, i) => {
    const a = list[i];
    for (const k of ['x', 'y', 'z']) near(s[k], a[k], 0.0006); for (const k of ['vx', 'vy', 'vz', 'crouch']) near(s[k], a[k], 0.003);
    near(s.yaw, a.yaw, 1e-4); near(s.pitch, a.pitch, 1e-4); assert.deepEqual([s.id, s.flags, s.weapon, s.mover], [a.id, a.flags, a.weapon, a.mover]);
  });
});

test('Interpolation: Mitte, Reihenfolge, Winkel über 180 Grad, Vorausrechnen, Versetzen', () => {
  const b = new InterpBuffer(); assert.equal(b.sample(1), null);
  b.push(1.1, st({ x: 1, yaw: -3.1, vx: 5 })); b.push(1.0, st({ x: 0, yaw: 3.1, vx: 5 }));
  near(b.sample(1.05).x, 0.5, 1e-9); near(Math.abs(b.sample(1.05).yaw), Math.PI, 1e-9); assert.equal(b.sample(0.5).x, 0);
  near(b.sample(1.2).x, 1.5, 1e-9); near(b.sample(9).x, 2, 1e-9);
  b.push(1.2, st({ x: 50 })); assert.equal(b.sample(1.15).x, 1);
});

test('Interpolation: Absteigen von der Palette ohne Sprung', () => {
  const w = worldOf([floor()], [{ kind: 'pallet', pose: (t, o) => { o.x = 10 + t; o.y = 0; o.z = 0; return o; }, boxes: [box([-1, 0, -1], [1, 0.15, 1], 'wood')] }]);
  w.setTime(5); const b = new InterpBuffer(w);
  b.push(1, st({ x: 0.5, y: 0.15, mover: 0 })); b.push(1.1, st({ x: 16, y: 0, mover: -1 }));
  near(b.sample(1.0001).x, 15.5, 0.01); near(b.sample(1.05).x, 15.75, 1e-6); near(b.sample(1.0999).x, 16, 0.01);
});

test('Loopback: Reihenfolge, Kopie statt Verweis, frühe Nachrichten gehen nicht verloren', () => {
  const { host, client } = createLoopback(), log = [];
  host.onPeer((id) => host.send(id, { t: 'hallo' }));
  client.onMessage((id, m) => { log.push(['c', id, m.t]); if (m.t === 'a') { client.send('host', { t: 'b' }); log.push(['c', 'fertig']); } });
  host.onMessage((id, m, r) => log.push(['h', id, m.t, r]));
  const o = { t: 'a', n: [1] }; let got; client.onMessage((_, m) => { got = m; }); host.broadcast(o); o.n[0] = 2;
  assert.deepEqual(log, [['c', 'host', 'hallo'], ['c', 'host', 'a'], ['c', 'fertig'], ['h', 'local', 'b', true]]); assert.equal(got.n[0], 1);
  let left = ''; host.onLeave((id) => { left = id; }); client.close(); assert.equal(left, 'local'); assert.deepEqual(host.peers(), []);
});

test('mergeTransports leitet an den richtigen Weg', () => {
  const a = createLoopback(), b = createLoopback(); b.host._leave('local'); b.host._join('p2'); b.host.code = 'ACDEF'; const sent = []; b.host.send = (id, m) => sent.push([id, m.t]);
  const m = mergeTransports(a.host, b.host); let got = ''; a.client.onMessage((_, x) => { got += x.t; });
  assert.deepEqual(m.peers(), ['local', 'p2']); assert.equal(m.code, 'ACDEF');
  m.send('p2', { t: 1 }); m.broadcast({ t: 2 }); m.broadcast({ t: 3 }, true, 'local'); assert.deepEqual(sent, [['p2', 1], ['p2', 2], ['p2', 3]]); assert.equal(got, '2');
});

test('Raumcode und Taktgeber', async () => {
  for (let i = 0; i < 200; i++) assert.match(makeRoomCode(), /^[ACDEFGHJKMNPQRTUVWXY34679]{5}$/);
  let n = 0, sum = 0; const t = createTicker(64, (dt) => { n++; sum += dt; }); t.start(); await new Promise((r) => setTimeout(r, 500)); t.stop();
  assert.ok(n >= 24 && n <= 34, `${n} Takte`); assert.ok(sum > 0.4 && sum < 0.55);
});
