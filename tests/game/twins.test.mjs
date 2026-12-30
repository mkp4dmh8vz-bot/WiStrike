// Easteregg: Lennart und Christian Schlingelbach. Wichtig ist vor allem, dass das normale Spiel nichts davon merkt.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createMap } from '../../src/map/data.js';
import { navFromJSON } from '../../src/engine/nav.js';
import { TWINS } from '../../src/core/const.js';
import { yawTo, pitchTo, rng } from '../../src/core/mathx.js';
import { inAnyBox } from '../../src/game/bomb.js';
import { LINES } from '../../src/game/twins-text.js';
import { party, setup } from './helpers.mjs';

const mapData = createMap(), nav = navFromJSON(readFileSync(new URL('../../assets/nav.json', import.meta.url), 'utf8'));
const { sleep: SLEEP, up: UP, hunt: HUNT, still: STILL } = TWINS;
const put = (p, x, y, z) => Object.assign(p.client.me.motor, { x, y, z, vx: 0, vy: 0, vz: 0 });
const gap = (w, m) => Math.hypot(w.x - m.x, w.z - m.z);

// Freies Feld im Wareneingang: Lennart (0) liegt 4 m vor Eins, Christian (1) 9 m entfernt
function scene(options = {}, names = ['Eins', 'Zwei']) {
  const g = party({ mapData, nav, options: { mode: 'dm', bots: false, ...options }, names }), T = g.server.twins; T.rand = rng(4);
  g.run(0.5); g.all.forEach((p, i) => p.client.cmd.join(i % 2 ? 'd' : 'a')); g.run(2);
  for (let i = 0; i < 400 && names.length > 1 && g.server.match.phase !== 'live'; i++) g.run(0.1);      // erst nach dem Aufwärmen, sonst steigen alle neu ein
  if (options.mode !== 'bomb') g.run(1.8);                         // Schutz nach dem Einstieg abwarten
  const a = g.all[0], at = (i, x, z, yaw) => T.put(T.list[i], { x, y: 0, z }, yaw);
  T.lie = ((lie) => (w, t) => { lie.call(T, w, t); w.stirAt = w.moveAt = Infinity; })(T.lie);      // nicht von selbst aufstehen
  put(a, -50, 0, 6); at(0, -46, 6, 0); at(1, -50, 15, 1.57); for (const w of T.list) w.stirAt = w.moveAt = Infinity;
  g.run(0.4);
  const face = (p, w, back = false) => { const c = p.client, b = T.body(w)[1]; c.me.yaw = yawTo(c.camera, b) + (back ? Math.PI : 0); c.me.pitch = back ? 0 : pitchTo(c.camera, b); };
  return { ...g, T, a, L: T.list[0], C: T.list[1], face, bot: g.server.byId };
}

test('Schlafplätze: frei, eben, abseits von Einstieg und Fahrwegen, die Brüder nicht nebeneinander', () => {
  const g = setup({ mapData, nav, options: { mode: 'dm', bots: false } }), { twins: T, world } = g.server; T.rand = rng(11); let up = 0;
  g.run(0.2); assert.ok(T.on);
  for (let i = 0; i < 60; i++) {
    T.scatter(); const [a, b] = T.list; assert.ok(gap(a, b) >= 12);
    for (const w of T.list) {
      assert.equal(w.state, SLEEP); assert.ok(!inAnyBox(w, mapData.buyZones.a) && !inAnyBox(w, mapData.buyZones.d)); if (w.y > 1) up++;
      for (const q of T.body(w)) { const f = world.ground(q.x, w.y + 0.3, q.z, 1, 'solid'); assert.ok(f && Math.abs(f.y - w.y) < 0.06 && f.moverId < 0 && !f.conveyor, 'liegt auf festem Boden'); }
    }
  }
  assert.ok(up > 0, 'auch oben auf der Bühne'); assert.deepEqual(g.client.entities.twins.map((w) => w.name), TWINS.names);
});

test('Wer sie weckt, wird verfolgt: Hinschauen hält sie an, Wegschauen nicht, Berührung ist tödlich, danach schlafen sie weiter', () => {
  const { T, a, L, C, face, run, server, all } = scene(), me = () => server.byId.get(a.client.id), d = all[1];
  face(a, L); run(0.3); assert.equal(L.state, SLEEP);
  a.input.press('fire'); run(0.4);
  assert.equal(L.state, UP); assert.equal(C.state, UP, 'der Bruder wacht mit auf'); assert.ok(a.events('puff').length && d.events('puff').length);
  assert.match(a.events('notice').at(-1).text, /Lennart Schlingelbach ist wach/); assert.ok(!d.events('notice').some((n) => /ist wach/.test(n.text)));
  run(3, () => face(a, L)); assert.equal(L.state, STILL); assert.ok(C.state === HUNT || C.state === STILL);
  const old = { x: L.x, z: L.z }; run(2, () => face(a, L)); assert.ok(gap(L, old) < 0.01, 'steht still, solange man hinschaut');
  assert.equal(a.client.entities.twins[0].state, STILL); assert.equal(d.client.entities.twins[0].state, STILL, 'alle sehen dasselbe');
  run(1, () => face(a, L, true)); assert.equal(L.state, HUNT); const way = gap(L, old); assert.ok(way > 0.2 && way < 2, `kommt langsam näher (${way.toFixed(2)} m)`);
  const kd = { k: d.client.view.players.find((p) => p.id === d.client.id).k, money: server.byId.get(d.client.id).money };
  for (let i = 0; i < 80 && me().alive; i++) run(0.1, () => face(a, L, true));
  assert.ok(!me().alive); run(0.3);
  const k = a.events('kill').at(-1); assert.equal(k.weapon, 'zwilling'); assert.equal(k.attacker, null); assert.ok(TWINS.names[k.twin]); assert.equal(me().d, 1); assert.equal(me().k, 0);
  assert.deepEqual({ k: server.byId.get(d.client.id).k, money: server.byId.get(d.client.id).money }, kd, 'niemand bekommt dafür Punkte oder Geld');
  assert.match(a.events('notice').at(-1).text, /totgequatscht/);
  run(12); assert.equal(T.bad.size, 0); assert.deepEqual(T.list.map((w) => w.state), [SLEEP, SLEEP]); assert.ok(me().alive, 'nach dem Wiedereinstieg ist Ruhe');
});

test('Messer, Granate und Feuer wecken sie auch, Bots und fremde Kugeln nicht', () => {
  const { T, a, L, face, run, server } = scene({}, ['Eins']), me = server.byId.get(a.client.id), calm = () => { T.bad.clear(); T.put(L, { x: -46, y: 0, z: 6 }, 0); T.put(T.list[1], { x: -50, y: 0, z: 15 }, 1.57); };
  // Bot: getroffen wird er, aber es ist ihnen egal
  T.hit(L, { bot: true, human: false, alive: true, id: 99 }, L); T.blast({ x: L.x, y: 0, z: L.z }, null, 3); assert.equal(T.bad.size, 0); assert.equal(L.state, SLEEP);
  put(a, -47.2, 0, 6.2); run(0.3); a.input.press('slot3'); face(a, L); run(1); a.input.press('fire'); run(0.4); assert.equal(T.bad.size, 1, 'Messer'); calm();
  T.blast({ x: L.x + 1, y: 0, z: L.z }, me, 3); assert.equal(T.bad.size, 1, 'Granate'); calm();
  // Hinter einer Wand passiert nichts
  T.shot(me, { weapon: 'kp9', o: { x: -46, y: 1.6, z: 60 }, dirs: [{ x: 0, y: 0, z: -1 }] }); assert.equal(T.bad.size, 0);
});

test('Kugeln fliegen durch sie hindurch, Treffer auf Spieler bleiben unverändert', () => {
  const { T, a, L, face, run, server, all } = scene(), d = all[1], foe = () => server.byId.get(d.client.id);
  put(a, -50, 0, 6); put(d, -42, 0, 6); T.put(L, { x: -46, y: 0, z: 6 }, 0); L.state = UP; L.mode = 'wait'; L.until = Infinity; L.stirAt = Infinity; run(0.6);
  const hp = foe().hp; a.client.me.yaw = yawTo(a.client.camera, { x: -42, z: 6 }); a.client.me.pitch = pitchTo(a.client.camera, { x: -42, y: 1.25, z: 6 }); run(0.2); a.input.press('fire'); run(0.4);
  assert.ok(foe().hp < hp, 'der Gegner dahinter ist getroffen'); assert.equal(T.bad.size, 1, 'der Zwilling davor aber auch'); assert.deepEqual(server.combat.rejected, {});
});

test('Bombenmodus: Die Jagd geht über die Runde hinaus, sonst liegen sie jede Runde woanders', () => {
  const { T, a, run, server, all } = scene({ mode: 'bomb' }), me = server.byId.get(a.client.id), phase = (p) => { for (let i = 0; i < 1500 && server.match.phase !== p; i++) run(0.1); assert.equal(server.match.phase, p); };
  phase('live'); const places = T.list.map((w) => [w.x, w.z]); T.lie = Object.getPrototypeOf(T).lie;
  server.match.endRound({ winner: 'a', reason: 'time' }); phase('freeze'); run(0.2); assert.notDeepEqual(T.list.map((w) => [w.x, w.z]), places, 'neue Plätze');
  phase('live'); T.put(T.list[0], { x: 30, y: 0, z: 14 }, 0); T.put(T.list[1], { x: 40, y: 0, z: 14 }, 0); T.hit(T.list[0], me, T.list[0]); run(3); const before = T.list.map((w) => [w.x, w.z]);      // weit weg, damit sie ihn nicht vorher erwischen
  server.match.endRound({ winner: 'a', reason: 'time' }); phase('freeze'); assert.equal(T.bad.size, 1, 'er hat überlebt und wird weiter gejagt'); run(1);
  assert.ok(T.list.every((w) => w.state === UP), 'in der Kaufphase warten sie'); const here = T.list.map((w) => [w.x, w.z]); assert.notDeepEqual(here, before); run(2); assert.deepEqual(T.list.map((w) => [w.x, w.z]), here);
  a.transport.close(); run(6); assert.equal(T.bad.size, 0, 'wer das Spiel verlässt, wird vergessen'); assert.ok(all[1].client.view.connected);
});

test('Ein Fehler im Easteregg schaltet nur das Easteregg ab', () => {
  const { T, a, L, run, server } = scene({}, ['Eins']), warn = console.warn; console.warn = () => {};
  T.nav = null; T.step = () => { throw new Error('Absicht'); }; const t = server.time; run(1); console.warn = warn;
  assert.equal(T.on, false); assert.ok(server.time > t + 0.9, 'das Spiel läuft weiter'); assert.equal(a.client.entities.twins.length, 0, 'und die beiden sind verschwunden'); assert.ok(L);
  T.shot(server.byId.get(a.client.id), { weapon: 'kp9', o: { x: 0, y: 0, z: 0 }, dirs: [{ x: 1, y: 0, z: 0 }] });
});

test('Texte: kurz genug für eine Sprechblase', () => { for (const l of LINES) assert.ok(l.length > 1 && l.length <= 70 && l === l.trim(), l); });
