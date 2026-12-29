// Wegnetz: finden, laden, und die Figur läuft die Wege wirklich ab
import test from 'node:test';
import assert from 'node:assert/strict';
import { createTestMap } from '../../src/map/testmap.js';
import { rng } from '../../src/core/mathx.js';
import { World } from '../../src/engine/world.js';
import { buildNav, navFromJSON } from '../../src/engine/nav.js';
import { follow } from './follow.mjs';

const still = () => { const map = createTestMap(); map.movers = []; return map; };   // ohne Verkehr, sonst schieben Paletten den Läufer weg

test('Wege auf der Testhalle: Boden, Bühne, Rampe, Rollenbahn', () => {
  const w = new World(still()), nav = navFromJSON(JSON.parse(JSON.stringify(buildNav(w))));
  const a = { x: -21, y: 0, z: 0 };
  for (const [name, to] of Object.entries({ A: { x: 9.5, y: 0, z: -7 }, 'Bühne': { x: 16, y: 3, z: 11 }, Rampe: { x: -12, y: 1.5, z: 9.5 }, Rollenbahn: { x: -6, y: 0.5, z: -13.3 } })) {
    const s = follow(w, nav, a, to); assert.ok(s > 0, `${name}: ${s}`);
  }
  assert.ok(nav.path({ x: 16, y: 3, z: 9 }, { x: 18, y: 0, z: 1 }).some((p) => p.drop), 'von der Bühne springt man herunter');
});

test('Zufällige Wege sind begehbar', () => {
  const w = new World(still()), nav = buildNav(w), r = rng(5); let bad = 0;
  for (let i = 0; i < 40; i++) { const a = nav.randomPoint(r), b = nav.randomPoint(r), s = follow(w, nav, a, b, 30); if (s < 0) { bad++; console.log('#', s, JSON.stringify([a, b])); } }
  assert.equal(bad, 0);
});

test('Tödlicher Fahrweg und avoid werden umgangen', () => {
  const w = new World(createTestMap()), nav = buildNav(w);
  const on = nav.nearestNode({ x: -9, y: 0, z: 15 }); assert.equal(nav.kind[on], 4);
  const a = { x: -10, y: 0, z: -8 }, b = { x: 20, y: 0, z: -8 }, wall = [{ x: 3, y: 0, z: -8, r: 4 }];
  const min = (p) => { let d = 99, q = a; for (const e of p) { for (let f = 0; f <= 1; f += 0.02) d = Math.min(d, Math.hypot(q.x + (e.x - q.x) * f - 3, q.z + (e.z - q.z) * f + 8)); q = e; } return d; };
  assert.ok(min(nav.path(a, b)) < 2.5); assert.ok(min(nav.path(a, b, { avoid: wall })) > 3);
});
