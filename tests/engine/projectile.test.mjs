// Wurfphysik
import test from 'node:test';
import assert from 'node:assert/strict';
import { createTestMap } from '../../src/map/testmap.js';
import { World } from '../../src/engine/world.js';
import { createProjectile, stepProjectile, simulateThrow } from '../../src/engine/projectile.js';
import { DT, box, floor, worldOf } from './helper.mjs';

const near = (a, b, tol, text = '') => assert.ok(Math.abs(a - b) <= tol, `${text} ${a} statt ${b}`);
const run = (w, p, sec, ev = []) => { for (let i = Math.round(sec / DT); i > 0; i--) stepProjectile(w, p, DT, ev); return ev; };

test('Prallt ab, rollt aus und bleibt liegen', () => {
  const w = worldOf([floor(), box([10, 0, -5], [11, 5, 5])]);
  const p = createProjectile({ type: 'he', x: 0, y: 1.6, z: 0, vx: 12, vy: 4 }), ev = run(w, p, 8);
  assert.ok(p.rest); near(p.y, 0.06, 1e-3); assert.ok(p.x < 10 && p.x > 0, `x ${p.x}`); assert.ok(ev.length >= 3 && ev[0].speed > ev.at(-1).speed);
});

test('Karton schluckt mehr Schwung als Beton', () => {
  const back = (mat) => { const w = worldOf([floor(), box([5, 0, -5], [6, 5, 5], mat)]); const p = createProjectile({ type: 'he', x: 0, y: 2, z: 0, vx: 15 }); run(w, p, 0.6); return -p.vx; };
  assert.ok(back('concrete') > 1.8 * back('cardboard'));
});

test('Gleiche Startwerte, gleiche Bahn, egal wie die Uhr der Welt steht', () => {
  const a = new World(createTestMap()), b = new World(createTestMap());
  for (let k = 0; k < 12; k++) {
    const s = { type: 'he', x: -14, y: 1.6, z: -7, vx: 6 + k, vy: 3, vz: (k % 5) - 2, t: k * 3.7 };
    const p = createProjectile(s), q = createProjectile(s);
    for (let i = 0; i < 400; i++) {
      a.setTime(p.t + DT); stepProjectile(a, p, DT, null);
      if (i % 7 === 0) b.setTime(q.t - 0.13); stepProjectile(b, q, DT, null);
    }
    assert.deepEqual([p.x, p.y, p.z, p.rest], [q.x, q.y, q.z, q.rest]);
  }
});

test('Fährt auf Band und Palette mit, wird vom Mover geschoben', () => {
  const belt = worldOf([floor(), box([-20, 0, -1], [40, 0.4, 1], 'rubber', { conveyor: [1.4, 0, 0] })]);
  const p = createProjectile({ type: 'smoke', x: 0, y: 0.8, z: 0 }); run(belt, p, 2); assert.ok(p.rest);
  const x = p.x; run(belt, p, 2); near(p.x - x, 2.8, 1e-6, 'Band');
  const mover = [{ kind: 'pallet', pose: (t, o) => { o.x = 1.3 * t; o.y = 0; o.z = 0; return o; }, boxes: [box([-0.6, 0, -0.4], [0.6, 0.15, 0.4], 'wood')] }];
  const pal = worldOf([floor()], mover), q = createProjectile({ type: 'smoke', x: 0.1, y: 0.4, z: 0, vx: 1.3 }); run(pal, q, 10);
  assert.equal(q.moverId, 0); near(q.y, 0.21, 1e-3); near(q.x - 13, 0, 0.6, 'Palette');
  const s = createProjectile({ type: 'smoke', x: 3, y: 0.1, z: 0 }); run(pal, s, 8); assert.ok(s.x > 1.3 * 8 + 0.6, `geschoben bis ${s.x}`); near(s.y, 0.06, 1e-3);
});

test('Fliegt durch clip, nicht durch Wände, auch schnell', () => {
  const w = worldOf([floor(), box([3, 0, -5], [3.1, 9, 5], 'concrete', { clip: true }), box([8, 0, -5], [8.05, 9, 5], 'sheet')]);
  const p = createProjectile({ type: 'he', x: 0, y: 2, z: 0, vx: 60 }); let max = 0;
  for (let i = 0; i < 200; i++) { stepProjectile(w, p, DT, null); max = Math.max(max, p.x); }
  assert.ok(max > 7 && max < 8 && p.x < 8, `${max}`);
  assert.ok(simulateThrow(w, { type: 'he', x: 0, y: 2, z: 0, vx: 5 }).rest);
});
