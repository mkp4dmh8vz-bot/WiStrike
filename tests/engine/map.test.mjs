// Prüft die echte Map mit der Engine: Startpunkte frei, Plätze erreichbar, Wege wirklich begehbar, Tempo der Wegsuche
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { rng } from '../../src/core/mathx.js';
import { World } from '../../src/engine/world.js';
import { buildNav } from '../../src/engine/nav.js';
import { createMotor, stepMotor } from '../../src/engine/motor.js';
import { follow } from './follow.mjs';

const file = new URL('../../src/map/data.js', import.meta.url);
test('Echte Map', { skip: !existsSync(file) }, async (t) => {
  const { createMap, RIDE } = await import(file.href);
  const map = createMap(), w = new World(map), nav = buildNav(w);
  await t.test('Startpunkte frei, beide Plätze von überall erreichbar', () => {
    for (const [team, list] of Object.entries(map.spawns)) list.forEach((s, i) => {
      assert.equal(w.overlapBox([s.x - 0.4, s.y, s.z - 0.4], [s.x + 0.4, s.y + 1.83, s.z + 0.4]), null, `${team}[${i}] steckt fest`);
      assert.ok(w.ground(s.x, s.y, s.z, 1, 'solid'), `${team}[${i}] ohne Boden`);
      for (const q of map.sites) assert.ok(nav.path(s, { x: q.center[0], y: q.center[1], z: q.center[2] }), `${team}[${i}] kommt nicht nach ${q.id}`);
    });
  });
  await t.test('Ein Läufer kommt ohne Verkehr überall an', () => {
    const empty = new World({ ...map, movers: [] }), r = rng(11), bad = [];
    for (const team of ['a', 'd']) for (const q of map.sites) { const s = follow(empty, nav, map.spawns[team][0], { x: q.center[0], y: q.center[1], z: q.center[2] }); console.log(`# ${team} nach ${q.id}: ${s.toFixed(1)} s`); if (s < 0) bad.push([team, q.id]); }
    for (let i = 0; i < 60; i++) { const a = nav.randomPoint(r), b = nav.randomPoint(r); if (follow(empty, nav, a, b, 60) < 0) bad.push([a, b]); }
    if (bad.length) console.log('# hängt:', JSON.stringify(bad)); assert.ok(bad.length <= 3, `${bad.length} von 64 Wegen`);
  });
  await t.test('Gurte auf der Bühne: einer nach Osten, einer nach Westen, Bots nehmen den richtigen', () => {
    const stage = 4.2;
    for (const l of RIDE.lanes) {
      const x0 = l.dir > 0 ? l.from + 2 : l.to - 2, m = createMotor({ x: x0, y: stage + 0.31, z: l.z }, 0); let now = 30;
      for (let i = 0; i < 64 * 5; i++) { now += 1 / 64; w.setTime(now); stepMotor(w, m, { forward: 0, right: 0, yaw: 0, pitch: 0, maxSpeed: 6 }, 1 / 64, []); }
      assert.ok(Math.abs(m.x - x0 - l.dir * RIDE.speed * 5) < 1.5, `Fahrt ${(m.x - x0).toFixed(1)} m in 5 s`); assert.ok(Math.abs(m.z - l.z) < 0.01 && m.onGround);
      const from = { x: l.dir > 0 ? -43 : 13, y: stage, z: 9 }, to = { x: l.dir > 0 ? 13 : -43, y: stage, z: 9 }, way = nav.path(from, to);
      assert.ok(way.some((q, i) => i && Math.abs(q.z - l.z) < 0.6 && Math.abs(q.x - way[i - 1].x) > 30), 'der Weg führt über den Gurt in Fahrtrichtung');
    }
  });
  await t.test('Wegsuche schnell genug für 10 Bots', () => {
    const r = rng(3), n = 300; for (let i = 0; i < 100; i++) nav.path(nav.randomPoint(r), nav.randomPoint(r));
    const t0 = performance.now(); let worst = 0; for (let i = 0; i < n; i++) { const q = performance.now(); nav.path(nav.randomPoint(r), nav.randomPoint(r)); worst = Math.max(worst, performance.now() - q); }
    const ms = (performance.now() - t0) / n; console.log(`# Wegsuche: ${ms.toFixed(2)} ms im Mittel, ${worst.toFixed(1)} ms höchstens, ${nav.count} Knoten`); assert.ok(ms < 8);
  });
});
