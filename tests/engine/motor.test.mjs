// Laufgefühl, Stufen, Springen, Mitfahren, Schieben, Einklemmen
import test from 'node:test';
import assert from 'node:assert/strict';
import { createTestMap } from '../../src/map/testmap.js';
import { makeTrack } from '../../src/core/track.js';
import { World } from '../../src/engine/world.js';
import { stepMotor } from '../../src/engine/motor.js';
import { DT, box, floor, worldOf, cmd, play, motorAt, count } from './helper.mjs';

const near = (a, b, tol, text) => assert.ok(Math.abs(a - b) <= tol, `${text}: ${a} statt ${b} (±${tol})`);
const EAST = -Math.PI / 2;
const line = (v, x = 0, y = 0, z = 0) => (t, o) => { o.x = x + v[0] * t; o.y = y + (v[1] || 0) * t; o.z = z + (v[2] || 0) * t; return o; };

test('Endgeschwindigkeit 6,35 m/s, Bremsweg rund 1 m, Gegensteuern stoppt schneller', () => {
  const w = worldOf([floor()]), m = motorAt(0, 0, 0);
  play(w, m, cmd({ forward: 1 }), 2);
  near(m.speed, 6.35, 0.01, 'Tempo');
  const z0 = m.z, t0 = m.t;
  let stop = 0;
  play(w, m, cmd(), 1, (t) => { if (!stop && m.speed === 0) stop = t - t0; });
  near(z0 - m.z, 1.0, 0.15, 'Bremsweg'); assert.ok(stop < 0.5, `steht nach ${stop}`);
  const m2 = motorAt(0, 0, 0);
  play(w, m2, cmd({ forward: 1 }), 2);
  let n = 0; while (m2.vz < 0 && n < 60) { play(w, m2, cmd({ forward: -1 }), DT); n++; }
  assert.ok(n * DT < 0.15, `Gegensteuern: ${n * DT} s`);
  const m3 = motorAt(0, 0, 0); play(w, m3, cmd({ forward: 1, walk: true }), 2); near(m3.speed, 6.35 * 0.52, 0.01, 'Schleichen');
  const m4 = motorAt(0, 0, 0); play(w, m4, cmd({ forward: 1, crouch: true, maxSpeed: 5.08 }), 2); near(m4.speed, 5.08 * 0.34, 0.02, 'Ducken');
  near(m4.eye, 1.17, 1e-6, 'Augenhöhe geduckt'); near(m4.height, 1.37, 1e-6, 'Höhe geduckt');
});

test('Sprunghöhe rund 1,45 m, Halten hüpft nicht weiter', () => {
  const w = worldOf([floor()]), m = motorAt(0, 0, 0);
  play(w, m, cmd(), 0.1);
  let top = 0;
  const ev = play(w, m, cmd({ jump: true }), 3, () => { top = Math.max(top, m.y); });
  near(top, 1.449, 0.01, 'Sprunghöhe'); assert.equal(count(ev, 'jump'), 1); assert.equal(count(ev, 'land'), 1);
  near(ev.find((e) => e.type === 'land').speed, 7.67, 0.2, 'Aufprall'); assert.equal(m.y, 0);
});

test('Stufe 0,45 m geht, 0,5 m nicht', () => {
  for (const [h, ok] of [[0.45, true], [0.5, false]]) {
    const w = worldOf([floor(), box([-2, 0, -10], [2, h, -3])]), m = motorAt(0, 0, 0);
    play(w, m, cmd({ forward: 1 }), 1.2);
    if (ok) { near(m.y, h, 1e-9, 'oben'); assert.ok(m.z < -5); } else { assert.equal(m.y, 0); near(m.z, -2.6, 1e-3, 'an der Kante'); }
  }
});

test('Kiste 1,6 m nur mit Ducksprung, 1,4 m mit normalem Sprung', () => {
  const run = (h, duck) => {
    const w = worldOf([floor(), box([-2, 0, -10], [2, h, -4])]), m = motorAt(0, 0, 0);
    play(w, m, (t) => cmd({ forward: 1, jump: t > 0.35, crouch: duck && t > 0.4 }), 1.6);
    return m.y;
  };
  near(run(1.4, false), 1.4, 1e-9, 'normaler Sprung'); assert.equal(run(1.6, false), 0); near(run(1.6, true), 1.6, 1e-9, 'Ducksprung');
});

test('Treppe und Rampe rauf und runter ohne Abheben, Tempo bleibt', () => {
  const steps = Array.from({ length: 15 }, (_, i) => box([-1, 0, -3 - (i + 1) * 0.3], [1, 0.2 * (i + 1), -3 - i * 0.3], 'grating'));
  const top = box([-1, 2.8, -20], [1, 3, -7.5]);
  const ramp = [box([-1, 0, -9], [1, 3, -3], 'metal', { ramp: { axis: 'z', dir: -1 } }), box([-1, 2.8, -20], [1, 3, -9])];
  for (const parts of [[...steps, top], ramp]) {
    const w = worldOf([floor(), ...parts]), m = motorAt(0, 0, 0);
    let air = 0, slow = 9;
    play(w, m, cmd({ forward: 1 }), 0.4);
    play(w, m, cmd({ forward: 1 }), 1.4, () => { if (!m.onGround) air++; slow = Math.min(slow, m.speed); });
    near(m.y, 3, 1e-6, 'oben'); assert.equal(air, 0); assert.ok(slow > 6, `kleinstes Tempo ${slow}`);
    play(w, m, cmd({ forward: -1 }), 2.2, () => { if (!m.onGround) air++; });
    near(m.y, 0, 1e-6, 'unten'); assert.equal(air, 0);
  }
});

test('Kein Hängenbleiben: Wand aus vielen Quadern, Fugen im Boden, kleine Vorsprünge', () => {
  const parts = [];
  for (let i = 0; i < 40; i++) parts.push(box([i, 0, -3], [i + 1, 3, -2]), box([i, -1, -2], [i + 1, 0, 3]));
  for (let i = 5; i < 40; i += 5) parts.push(box([i, 0, -2], [i + 0.1, 3, -1.94]));   // Stützen, 6 cm vorstehend
  const w = worldOf(parts), m = motorAt(1, 0, -1.6, EAST);
  play(w, m, cmd({ forward: 1, right: -0.3, yaw: EAST }), 5);
  assert.ok(m.x > 27, `nur bis x = ${m.x}`);
});

test('Kopffreiheit: unter 1,5 m Decke bleibt die Figur geduckt und richtet sich danach auf', () => {
  const w = worldOf([floor(), box([-2, 1.5, -8], [2, 3, -2])]), m = motorAt(0, 0, 0);
  play(w, m, cmd({ forward: 1, crouch: true }), 2.5);
  play(w, m, cmd({ forward: 1 }), 0.3);
  assert.ok(m.z < -2 && m.height <= 1.5 + 1e-6 && m.crouch > 0.5, `Höhe ${m.height} bei z ${m.z}`);
  play(w, m, cmd({ forward: 1 }), 3);
  assert.ok(m.z < -9); assert.equal(m.crouch, 0);
});

test('Leiter hoch auf die Bühne', () => {
  const w = new World(createTestMap()), m = motorAt(15.5, 0, 4.5, Math.PI);
  play(w, m, cmd({ forward: 1, yaw: Math.PI }), 2.5);
  near(m.y, 3, 1e-6, 'Bühne'); assert.ok(m.onGround);
});

test('60 s auf fahrender Palette stehen: kein Abdriften, kein Landen, auch um Ecken', () => {
  // Der Schutzzaun der Testhalle steht quer im Palettenkreislauf und würde die Figur abstreifen
  const map = createTestMap(); map.colliders = map.colliders.filter((c) => c.mat !== 'mesh');
  const w = new World(map);
  w.setTime(0);
  const p = w.mover(1), m = motorAt(p.x + 0.1, p.y + 0.15, p.z - 0.05);
  play(w, m, cmd(), 1);   // erst Tritt fassen
  const ox = m.x - w.mover(1).x, oz = m.z - w.mover(1).z;
  let worst = 0, off = 0;
  const ev = play(w, m, cmd(), 60, () => {
    const q = w.mover(1);
    worst = Math.max(worst, Math.hypot(m.x - q.x - ox, m.z - q.z - oz), Math.abs(m.y - q.y - 0.15));
    if (!m.onGround || m.moverId !== 1) off++;
  });
  assert.ok(worst < 1e-9, `Abweichung ${worst} m`); assert.equal(off, 0); assert.equal(ev.length, 0); assert.equal(m.speed, 0);
});

test('Absprung nimmt die Fahrt mit', () => {
  const w = worldOf([floor()], [{ kind: 'pallet', pose: line([1.3, 0, 0]), boxes: [box([-0.6, 0, -0.4], [0.6, 0.15, 0.4], 'wood')] }]);
  const m = motorAt(0, 0.15, 0);
  play(w, m, cmd(), 0.5);
  const x0 = m.x - w.mover(0).x;
  play(w, m, cmd({ jump: true }), 0.3); near(m.vx, 1.3, 0.01, 'Schwung in der Luft');
  play(w, m, cmd(), 1); near(m.x - w.mover(0).x, x0, 0.02, 'landet an derselben Stelle'); assert.equal(m.moverId, 0);
});

test('Heber rauf und runter: fest am Boden, keine Landungen', () => {
  const lift = makeTrack([{ y: 0.1, wait: 1 }, { y: 4.2, wait: 1 }], { speed: 1.5, accel: 2 });
  const w = worldOf([floor()], [{ kind: 'lift', pose: (t, o) => lift.at(t, o), boxes: [box([-1, -0.1, -1], [1, 0, 1], 'metal')] }]);
  const m = motorAt(0, 0.1, 0); play(w, m, cmd(), DT);
  let worst = 0, top = 0;
  const ev = play(w, m, cmd(), 30, () => { worst = Math.max(worst, Math.abs(m.y - w.mover(0).y), m.onGround ? 0 : 1, Math.abs(m.eye - 1.63)); top = Math.max(top, m.y); });
  assert.ok(worst < 1e-9, `Abweichung ${worst}`); near(top, 4.2, 1e-6, 'oben'); assert.equal(ev.length, 0);
});

test('Förderband: stehend mitfahren, laufend addiert sich das Tempo', () => {
  const w = worldOf([floor(), box([-30, 0, -1], [50, 0.4, 1], 'roller', { conveyor: [1.4, 0, 0] })]);
  const m = motorAt(-20, 0.4, 0, EAST); play(w, m, cmd({ yaw: EAST }), 1);
  const x0 = m.x; play(w, m, cmd({ yaw: EAST }), 2); near(m.x - x0, 2.8, 0.001, 'Weg stehend'); assert.equal(m.speed, 0);
  play(w, m, cmd({ forward: 1, yaw: EAST }), 2); const x1 = m.x;
  play(w, m, cmd({ forward: 1, yaw: EAST }), 1); near(m.x - x1, 7.75, 0.01, 'Weg laufend');
});

test('Mover schiebt die Figur vor sich her, auch mit 6 m/s ohne Durchtunneln', () => {
  for (const v of [1.3, 6]) {
    const w = worldOf([floor()], [{ kind: 'pallet', pose: line([v, 0, 0], -4), boxes: [box([-0.6, 0, -0.4], [0.6, 1.2, 0.4], 'wood')] }]);
    const m = motorAt(0, 0, 0);
    const ev = play(w, m, cmd(), 5);
    near(m.x - w.mover(0).x, 1.0, 1e-3, `Abstand bei ${v} m/s`); assert.equal(count(ev, 'crush'), 0);
  }
});

test('Einklemmen an der Wand meldet crush, an der Ecke weicht die Figur aus', () => {
  const make = (z) => {
    const w = worldOf([floor(), box([2, 0, -5], [3, 3, 5])], [{ kind: 'pallet', pose: line([1, 0, 0], -3), boxes: [box([-0.6, 0, -0.4], [0.6, 1.2, 0.4], 'wood')] }]);
    const m = motorAt(1, 0, z);
    return count(play(w, m, cmd(), 4.2), 'crush');
  };
  assert.ok(make(0) >= 1, 'mittig'); assert.equal(make(0.65), 0, 'Ecke');
});

test('Tödlicher Kran: vorn erfasst heißt crush, langsam oder von der Seite nicht', () => {
  const crane = (v) => [{ kind: 'crane', deadly: 1.5, pose: line([v, 0, 0], -6), boxes: [box([-1.5, 0, -0.5], [1.5, 2, 0.5], 'metal')] }];
  const hit = (v, z, c) => { const w = worldOf([floor()], crane(v)), m = motorAt(0, 0, z); return count(play(w, m, c, 2.5), 'crush'); };
  assert.ok(hit(4, 0, cmd()) >= 1); assert.equal(hit(1.2, 0, cmd()), 0);
  assert.equal(hit(4, 2, cmd({ forward: 1 })), 0, 'läuft seitlich dagegen');
});

test('Schritte: Rennen laut, Schleichen leise', () => {
  const w = worldOf([floor()]);
  const a = play(w, motorAt(0, 0, 0), cmd({ forward: 1 }), 3).filter((e) => e.type === 'step');
  const b = play(w, motorAt(0, 0, 0), cmd({ forward: 1, walk: true }), 3).filter((e) => e.type === 'step');
  assert.ok(a.length >= 8 && a.length <= 11, `${a.length} Schritte`); assert.ok(a.at(-1).loud > 0.9); assert.ok(b.at(-1).loud < 0.2);
});

test('Ein Schritt dauert unter 0,05 ms', () => {
  const map = createTestMap(), r = (a, b) => a + ((Math.sin(++seed * 12.9898) * 43758.5453) % 1 + 1) % 1 * (b - a);
  let seed = 0;
  for (let i = 0; i < 6000; i++) { const x = r(-60, 60), y = r(0, 12), z = r(-40, 40); map.colliders.push(box([x, y + 2.5, z], [x + 1, y + 3, z + 1], 'metal')); }
  const w = new World(map), m = motorAt(-21, 0, 0), ev = [];
  const go = (n) => { for (let i = 0; i < n; i++) { w.setTime(i * DT); ev.length = 0; stepMotor(w, m, cmd({ forward: 1, yaw: i * 0.01, jump: i % 90 === 0 }), DT, ev); } };
  go(3000); const t0 = performance.now(); go(20000); const us = (performance.now() - t0) / 20;
  console.log(`# Bewegungsschritt samt setTime: ${us.toFixed(1)} µs`);
  assert.ok(us < 50, `${us} µs`);
});
