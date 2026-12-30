// Mehrere Menschen im selben Spiel, mit 50 ms Laufzeit je Richtung.
import test from 'node:test';
import assert from 'node:assert/strict';
import { yawTo, pitchTo } from '../../src/core/mathx.js';
import { createTestMap } from '../../src/map/testmap.js';
import { party } from './helpers.mjs';

const mapData = createTestMap();
const put = (p, x, y, z) => Object.assign(p.client.me.motor, { x, y, z, vx: 0, vy: 0, vz: 0 });

test('Zwei Menschen: Treffer auf ein laufendes Ziel, trotz Verzögerung', () => {
  const g = party({ mapData, options: { bots: false } }), [a, d] = g.all;
  g.run(0.5); a.client.cmd.join('a'); d.client.cmd.join('d'); g.run(2);
  assert.equal(a.client.view.me.team, 'a'); assert.equal(d.client.view.me.team, 'd');
  for (let i = 0; i < 400 && a.client.view.phase !== 'live'; i++) g.run(0.1);
  assert.equal(a.client.view.phase, 'live');
  put(a, -10, 0, 5.5); put(d, 0, 0, 3); g.run(0.5);
  d.client.me.yaw = 0; let shots = 0;
  // Zwei läuft hin und her, Eins zielt auf das, was er sieht, und schießt
  for (let i = 0; i < 40 && d.client.view.me.alive; i++) {
    d.input.hold('forward', i % 10 < 5); d.input.hold('back', i % 10 >= 5);
    g.run(0.25, () => { const e = a.client.remotes.get(d.client.id)?.e, c = a.client.camera; if (e?.alive) { a.client.me.yaw = yawTo(c, { x: e.x, z: e.z }); a.client.me.pitch = pitchTo(c, { x: e.x, y: e.y + 1.25, z: e.z }); } });
    a.input.press('fire'); shots++;
  }
  assert.deepEqual(g.server.combat.rejected, {}, 'kein ehrlicher Treffer wird abgelehnt');
  assert.ok(!d.client.view.me.alive, `Ziel nach ${shots} Schüssen ausgeschaltet`); assert.ok(shots <= 14, `${shots} Schüsse gebraucht`);
  const k = d.events('kill').at(-1); assert.equal(k.names[a.client.id], 'Eins'); assert.equal(k.teams[k.victim], 'd'); assert.ok(d.events('hurt').every((e) => e.local));
  assert.ok(d.events('shot').some((e) => e.id === a.client.id && !e.local && e.impacts), 'der andere sieht und hört die Schüsse');
});

test('Gelogene Meldungen werden abgelehnt', () => {
  const g = party({ mapData, options: { bots: false } }), [a, d] = g.all;
  g.run(0.5); a.client.cmd.join('a'); d.client.cmd.join('d');
  for (let i = 0; i < 400 && a.client.view.phase !== 'live'; i++) g.run(0.1);
  const me = g.server.byId.get(a.client.id), foe = g.server.byId.get(d.client.id), gun = me.inv[2], o = [me.x, me.eye, me.z];
  const lie = (x) => { a.client.send({ m: 'fire', uid: gun.uid, w: gun.id, t: g.clock.t, o, d: [[1, 0, 0]], h: [[foe.id, 'head', 5, 0]], ...x }); g.run(0.3); };
  lie({}); lie({ o: [foe.x - 2, foe.y + 1.6, foe.z] }); lie({ uid: 99999 });
  assert.equal(foe.hp, 100); assert.ok(g.server.combat.rejected.ziel >= 1 && g.server.combat.rejected.position >= 1 && g.server.combat.rejected.waffe >= 1);
  a.client.cmd.admin({ t: 'option', key: 'roundsToWin', value: 9 }); d.client.cmd.admin({ t: 'option', key: 'roundsToWin', value: 3 }); g.run(0.3);
  assert.equal(g.server.options.roundsToWin, 9, 'nur der Host darf Einstellungen ändern');
});

test('Beitreten mitten im Spiel, doppelte Namen, voller Raum, Verlassen', () => {
  const g = party({ mapData, options: { bots: true }, names: ['Uli'] });
  g.run(0.5); g.all[0].client.cmd.join('a');
  for (let i = 0; i < 400 && g.all[0].client.view.phase !== 'live'; i++) g.run(0.1);
  const late = g.join('Uli'); g.run(0.5); assert.equal(late.client.view.connected, true); assert.equal(late.client.view.phase, g.server.match.phase); assert.equal(late.client.view.me.team, null);
  late.client.cmd.join('a'); g.run(0.5);
  assert.equal(late.client.view.players.find((p) => p.id === late.client.id).name, 'Uli 2');
  for (let i = 0; i < 1600 && !late.client.view.me.alive; i++) g.run(0.1);
  assert.ok(late.client.view.me.alive, 'steigt zur nächsten Runde ein'); assert.equal(g.server.players.filter((p) => p.team === 'a').length, 5, 'ein Bot hat Platz gemacht');
  for (let i = 0; i < 8; i++) g.join('Gast ' + i); g.run(0.5);
  const extra = g.join('Elfter'); g.run(0.5); assert.equal(extra.client.view.connected, false); assert.match(extra.client.view.refused, /voll/);
  late.transport.close(); g.run(0.5); assert.ok(g.all[0].events('leave').some((e) => e.name === 'Uli 2')); assert.ok(!g.all[0].client.view.players.some((p) => p.name === 'Uli 2'));
});

test('Pings: nur das eigene Team sieht sie, höchstens drei je Spieler, nach acht Sekunden sind sie weg', () => {
  const g = party({ mapData, options: { bots: false }, names: ['Eins', 'Zwei', 'Drei'] }), [a, b, d] = g.all;
  assert.equal(a.client.cmd.ping(3, -4), false, 'ohne Team kein Ping');
  g.run(0.5); a.client.cmd.join('a'); d.client.cmd.join('d'); g.run(0.2); b.client.cmd.join('a'); g.run(0.5);
  assert.equal(a.client.cmd.ping(3, -4), true); assert.equal(a.client.cmd.ping(4, -4), false, 'zwei auf einmal gehen nicht'); g.run(0.3);
  for (const p of [a, b]) { assert.equal(p.client.view.pings.length, 1); assert.equal(p.client.view.pings[0].name, 'Eins'); assert.deepEqual([p.client.view.pings[0].x, p.client.view.pings[0].z], [3, -4]); }
  assert.equal(d.client.view.pings.length, 0, 'der Gegner sieht nichts'); assert.equal(d.events('ping').length, 0);
  assert.equal(a.events('ping')[0].local, true); assert.equal(b.events('ping')[0].local, false);
  for (let i = 0; i < 4; i++) { a.client.cmd.ping(i, 1); g.run(0.4); }
  assert.deepEqual(b.client.view.pings.map((p) => p.x), [1, 2, 3], 'die ältesten weichen'); g.run(8.1); assert.equal(b.client.view.pings.length, 0);
  // Unsinn von außen: wird verworfen oder auf die Halle begrenzt
  a.client.send({ m: 'ping', p: [1, 'x', 2] }); a.client.send({ m: 'ping' }); g.run(0.4); assert.equal(b.client.view.pings.length, 0);
  a.client.send({ m: 'ping', p: [1e9, 5, -1e9] }); g.run(0.4); const q = b.client.view.pings[0]; assert.ok(q.x <= mapData.bounds.max[0] && q.z >= mapData.bounds.min[2]);
  // Teamwechsel: die Pings der alten Seite sind weg
  b.client.cmd.join('d'); g.run(0.5); assert.equal(b.client.view.pings.length, 0);
});
