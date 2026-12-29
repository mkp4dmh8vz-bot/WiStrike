// Strahlen, Bodenabfrage, Überlappung
import test from 'node:test';
import assert from 'node:assert/strict';
import { createTestMap } from '../../src/map/testmap.js';
import { World } from '../../src/engine/world.js';
import { box, floor, worldOf } from './helper.mjs';

const near = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${a} statt ${b}`);
const E = { x: 1, y: 0, z: 0 };

test('Treffer mit Eintritt, Austritt, Normale, Material und Arten', () => {
  const w = worldOf([floor(), box([2, 0, -1], [2.5, 2, 1], 'mesh'), box([4, 0, -1], [5, 2, 1], 'concrete', { clip: true }), box([6, 0, -1], [7, 2, 1], 'wood'), box([8, 0, -1], [9, 2, 1], 'concrete')]);
  const o = { x: 0, y: 1, z: 0 };
  const b = w.raycast(o, E, 50, 'bullet'); near(b.dist, 2); near(b.exitDist, 2.5); assert.deepEqual([b.nx, b.mat, b.bullet, b.moverId], [-1, 'mesh', 1, -1]);
  near(w.raycast(o, E, 50, 'sight').dist, 6); near(w.raycast({ x: 3, y: 1, z: 0 }, E, 50, 'solid').dist, 1);
  assert.deepEqual(w.raycastAll(o, E, 50, 'bullet').map((h) => h.mat), ['mesh', 'wood', 'concrete']);
  assert.equal(w.raycast(o, E, 1.9, 'bullet'), null);
  assert.equal(w.sees(o, { x: 5.9, y: 1, z: 0 }), true); assert.equal(w.sees(o, { x: 7.5, y: 1, z: 0 }), false);
});

test('Strahl gegen Keil trifft die Schräge', () => {
  const w = worldOf([box([0, 0, -1], [4, 2, 1], 'metal', { ramp: { axis: 'x', dir: 1 } })]);
  const h = w.raycast({ x: 2, y: 5, z: 0 }, { x: 0, y: -1, z: 0 }, 50, 'solid');
  near(h.y, 1); near(h.ny, 2 / Math.sqrt(5)); near(h.nx, -1 / Math.sqrt(5));
  assert.equal(w.raycast({ x: 1, y: 1.5, z: -5 }, { x: 0, y: 0, z: 1 }, 50, 'solid'), null);
});

test('Strahlen treffen bewegte Teile an ihrer aktuellen Stelle', () => {
  const w = worldOf([floor()], [{ kind: 'crane', pose: (t, o) => { o.x = 4 * t; o.y = 0; o.z = 0; o.hidden = t > 5; return o; }, boxes: [box([-0.5, 0, -0.5], [0.5, 2, 0.5], 'metal')] }]);
  const o = { x: -5, y: 1, z: 0 };
  w.setTime(1); let h = w.raycast(o, E, 50); near(h.dist, 8.5); assert.equal(h.moverId, 0); near(w.mover(0).vx, 4, 1e-6);
  w.setTime(3); near(w.raycast(o, E, 50).dist, 16.5);
  w.setTime(6); assert.equal(w.raycast(o, E, 50), null);
});

test('Gitter liefert dasselbe wie einfaches Durchsuchen aller Quader', () => {
  let s = 1; const r = (a, b) => { s = (s * 16807) % 2147483647; return a + (s / 2147483647) * (b - a); };
  const parts = Array.from({ length: 800 }, () => { const x = r(-30, 30), y = r(0, 10), z = r(-20, 20); return box([x, y, z], [x + r(0.1, 3), y + r(0.1, 3), z + r(0.1, 3)], 'wood'); });
  const w = worldOf(parts);
  for (let n = 0; n < 1500; n++) {
    const o = { x: r(-40, 40), y: r(-2, 12), z: r(-30, 30) }, a = r(0, 6.283), p = r(-1.5, 1.5), d = { x: Math.cos(a) * Math.cos(p), y: Math.sin(p), z: Math.sin(a) * Math.cos(p) };
    let best = Infinity, cnt = 0;
    for (let i = 0; i < w.count; i++) if (w._rayBox(i, o.x, o.y, o.z, d.x, d.y, d.z) && w._near <= 60) { best = Math.min(best, Math.max(0, w._near)); cnt++; }
    const h = w.raycast(o, d, 60, 'bullet');
    assert.equal(h ? h.dist : Infinity, best); assert.equal(w.raycastAll(o, d, 60, 'bullet').length, cnt);
  }
});

test('ground und overlapBox auf der Testhalle', () => {
  const map = createTestMap(), w = new World(map);
  near(w.ground(15, 5, 10, 10).y, 3); near(w.ground(-6, 1, -13, 5).y, 0.5); assert.deepEqual(w.ground(-6, 1, -13, 5).conveyor, [1.4, 0, 0]);
  assert.equal(w.ground(0, 100, 0, 1), null);
  assert.equal(w.overlapBox([4.2, 0.1, 3.2], [4.4, 0.3, 3.4]).mat, 'wood'); assert.equal(w.overlapBox({ x: 0, y: 0.1, z: 5 }, { x: 1, y: 2, z: 6 }), null);
  for (const l of Object.values(map.spawns)) for (const p of l) assert.equal(w.overlapBox([p.x - 0.4, p.y, p.z - 0.4], [p.x + 0.4, p.y + 1.83, p.z + 0.4]), null);
});

test('Strahl durch 8.000 Quader ist schnell genug', () => {
  let s = 7; const r = (a, b) => { s = (s * 16807) % 2147483647; return a + (s / 2147483647) * (b - a); };
  const w = worldOf([floor(), ...Array.from({ length: 8000 }, () => { const x = r(-60, 60), y = r(0, 14), z = r(-40, 40); return box([x, y, z], [x + 0.5, y + 0.5, z + 0.5]); })]);
  const o = { x: 0, y: 1.6, z: 0 }, d = { x: 0, y: 0, z: 0 }, out = {};
  const go = (n) => { for (let i = 0; i < n; i++) { o.x = r(-50, 50); const a = r(0, 6.283); d.x = Math.cos(a); d.z = Math.sin(a); w.raycast(o, d, 100, 'bullet', out); } };
  go(20000); const t = performance.now(); go(50000); const us = (performance.now() - t) / 50;
  console.log(`# Strahl: ${us.toFixed(2)} µs`); assert.ok(us < 30);
});
