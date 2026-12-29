// Prüft die Map-Daten: node tests/map/data.test.mjs
// Startpunkte frei, Hülle dicht, Paletten ohne Überlappung, Mover ohne Durchdringung, Durchgänge breit genug, Laufzeiten.
import { createMap } from '../../src/map/data.js';
import { SURFACE, PLAYER } from '../../src/core/const.js';

const t0 = performance.now();
const map = createMap();
let bad = 0;
const fail = (...a) => { bad++; console.log('FEHLER', ...a); };
const ok = (...a) => console.log('ok    ', ...a);
const f1 = (v) => v.map((n) => +n.toFixed(2)).join(',');

// 1. Grundform der Daten
for (const [i, c] of map.colliders.entries()) {
  if (!SURFACE[c.mat]) fail('unbekannte Oberfläche', c.mat, i);
  for (let a = 0; a < 3; a++) if (!(c.max[a] - c.min[a] > 0.005)) fail('Quader ohne Ausdehnung', i, f1(c.min), f1(c.max), c.tag ?? '');
}
map.movers.forEach((m, i) => { if (m.id !== i) fail('Mover-Id', i, m.id); });
if (map.spawns.a.length < 8 || map.spawns.d.length < 8 || map.spawns.dm.length < 16) fail('zu wenige Startpunkte');
ok(`${map.colliders.length} Quader, ${map.movers.length} Mover, ${map.parts.length} Teile, Aufbau in ${(performance.now() - t0).toFixed(0)} ms`);

const solid = map.colliders.filter((c) => c.solid !== false);
const hitBox = (mn, mx, list, eps = 0) => list.find((c) => c.max[0] > mn[0] + eps && c.min[0] < mx[0] - eps && c.max[1] > mn[1] + eps && c.min[1] < mx[1] - eps && c.max[2] > mn[2] + eps && c.min[2] < mx[2] - eps);
const body = (s, h = PLAYER.height) => [[s.x - 0.4, s.y + 0.01, s.z - 0.4], [s.x + 0.4, s.y + h, s.z + 0.4]];

// 2. Startpunkte: frei von festen Teilen, mit Boden darunter, nie von einem Mover getroffen
for (const [team, list] of Object.entries(map.spawns)) for (const s of list) {
  const [mn, mx] = body(s);
  const c = hitBox(mn, mx, solid);
  if (c) fail('Start', team, s.x, s.z, 'steckt in', c.mat, f1(c.min), f1(c.max));
  if (!hitBox([s.x - 0.1, s.y - 0.2, s.z - 0.1], [s.x + 0.1, s.y - 0.01, s.z + 0.1], solid)) fail('Start ohne Boden', team, s.x, s.z);
}
const O = {};
for (let t = 0; t < 400; t += 0.2) for (const m of map.movers) {
  m.pose(t, O); if (O.hidden) continue;
  for (const [team, list] of Object.entries(map.spawns)) for (const s of list) {
    const [mn, mx] = body(s);
    for (const b of m.boxes) if (b.min[0] + O.x < mx[0] && b.max[0] + O.x > mn[0] && b.min[1] + O.y < mx[1] && b.max[1] + O.y > mn[1] && b.min[2] + O.z < mx[2] && b.max[2] + O.z > mn[2]) { fail('Mover', m.id, m.kind, 'trifft Start', team, s.x, s.z, 't', t.toFixed(1)); t = 1e9; }
  }
}
ok('Startpunkte geprüft');

// 3. Mover: keine Durchdringung fester Teile, keine Überlappung untereinander
const seen = new Set();
const near = map.movers.map((m) => { // Vorauswahl der festen Quader im Fahrbereich
  const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
  for (let t = 0; t < 400; t += 0.25) { m.pose(t, O); if (O.hidden) continue; for (const b of m.boxes) ['x', 'y', 'z'].forEach((a, i) => { mn[i] = Math.min(mn[i], O[a] + b.min[i]); mx[i] = Math.max(mx[i], O[a] + b.max[i]); }); }
  return solid.filter((c) => !c.clip && c.max[0] > mn[0] && c.min[0] < mx[0] && c.max[1] > mn[1] && c.min[1] < mx[1] && c.max[2] > mn[2] && c.min[2] < mx[2]);
});
const inRack = (c) => c.tag === 'regal';
let maxSpeed = 0;
const last = map.movers.map(() => null);
for (let t = 0; t < 400; t += 0.1) {
  const world = [];
  for (const m of map.movers) {
    const o = m.pose(t, {});
    if (!Number.isFinite(o.x + o.y + o.z)) { fail('Pose ungültig', m.id); continue; }
    const l = last[m.id];
    if (l && !l.hidden && !o.hidden) { const v = Math.hypot(o.x - l.x, o.y - l.y, o.z - l.z) / 0.1; if (v > maxSpeed) maxSpeed = v; if (v > 4.3 && !seen.has('v' + m.id)) { seen.add('v' + m.id); fail('Sprung in der Bewegung', m.id, m.kind, 't', t.toFixed(1), v.toFixed(1), 'm/s'); } }
    last[m.id] = o;
    if (o.hidden) continue;
    for (const b of m.boxes) {
      const mn = [b.min[0] + o.x, b.min[1] + o.y, b.min[2] + o.z], mx = [b.max[0] + o.x, b.max[1] + o.y, b.max[2] + o.z];
      const c = near[m.id].find((k) => !inRack(k) && k.max[0] > mn[0] + 0.01 && k.min[0] < mx[0] - 0.01 && k.max[1] > mn[1] + 0.01 && k.min[1] < mx[1] - 0.01 && k.max[2] > mn[2] + 0.01 && k.min[2] < mx[2] - 0.01);
      const key = c && `${m.id}|${c.min}`;
      if (c && !seen.has(key)) { seen.add(key); fail('Mover', m.id, m.kind, m.load ?? '', 'in', c.mat, c.tag ?? '', f1(c.min), f1(c.max), 't', t.toFixed(1), 'bei', f1([o.x, o.y, o.z])); }
      world.push({ m, mn, mx });
    }
  }
  for (let i = 0; i < world.length; i++) for (let j = i + 1; j < world.length; j++) {
    const a = world[i], b = world[j]; if (a.m === b.m) continue;
    if (a.mx[0] > b.mn[0] + 0.01 && a.mn[0] < b.mx[0] - 0.01 && a.mx[2] > b.mn[2] + 0.01 && a.mn[2] < b.mx[2] - 0.01 && a.mx[1] > b.mn[1] + 0.01 && a.mn[1] < b.mx[1] - 0.01) {
      const key = `${a.m.id}/${b.m.id}`; if (!seen.has(key)) { seen.add(key); fail('Mover überlappen', a.m.id, a.m.kind, b.m.id, b.m.kind, 't', t.toFixed(1), f1(a.mn), f1(b.mn)); }
    }
  }
}
ok(`Mover geprüft, schnellste Bewegung ${maxSpeed.toFixed(2)} m/s`);

// 4. Begehbare Fläche: Flutung im 0,2-m-Raster mit dem Spielerquader. Prüft Hülle, Erreichbarkeit, Engstellen und Laufzeiten.
const G = 0.2, X0 = -76, Z0 = -42, NX = 760, NZ = 420;
const buckets = new Map();
const bkey = (i, j) => i * 1000 + j;
for (const c of solid) for (let i = Math.floor((c.min[0] - 0.5 - X0) / 2); i <= Math.floor((c.max[0] + 0.5 - X0) / 2); i++) for (let j = Math.floor((c.min[2] - 0.5 - Z0) / 2); j <= Math.floor((c.max[2] + 0.5 - Z0) / 2); j++) {
  const q = bkey(i, j); if (!buckets.has(q)) buckets.set(q, []); buckets.get(q).push(c);
}
const top = (c, x, z) => { if (!c.ramp) return c.max[1]; const a = c.ramp.axis === 'x' ? 0 : 2, p = a === 0 ? x : z; let k = (p - c.min[a]) / (c.max[a] - c.min[a]); k = Math.min(Math.max(k, 0), 1); return c.min[1] + (c.max[1] - c.min[1]) * (c.ramp.dir > 0 ? k : 1 - k); };
// Standhöhen an einer Stelle für einen Quader mit halber Breite hw
function floors(x, z, hw) {
  const list = buckets.get(bkey(Math.floor((x - X0) / 2), Math.floor((z - Z0) / 2))) ?? [];
  const cs = list.filter((c) => c.max[0] > x - hw && c.min[0] < x + hw && c.max[2] > z - hw && c.min[2] < z + hw);
  const tops = [...new Set(cs.map((c) => +top(c, x, z).toFixed(3)))];
  return tops.filter((y) => !cs.some((c) => { const t = top(c, x, z); const lo = c.min[1]; return t > y + 0.02 && lo < y + PLAYER.height - 0.02 && !(c.ramp && t <= y + 0.35); }));
}
function flood(starts, hw, step) {
  const dist = new Map(); let front = [];
  for (const s of starts) { const i = Math.round((s.x - X0) / G), j = Math.round((s.z - Z0) / G); for (const y of floors(X0 + i * G, Z0 + j * G, hw)) if (Math.abs(y - s.y) < 0.1) { dist.set(`${i},${j},${y}`, 0); front.push([i, j, y, 0]); } }
  const cache = new Map();
  const fl = (i, j) => { const q = i * 1000 + j; let v = cache.get(q); if (!v) cache.set(q, v = floors(X0 + i * G, Z0 + j * G, hw)); return v; };
  const diag = Math.SQRT2 * G;
  const qs = [front]; // grobe Eimerwarteschlange nach Entfernung
  for (let d = 0; d < qs.length; d++) for (let n = 0; n < (qs[d]?.length ?? 0); n++) {
    const [i, j, y, w] = qs[d][n]; if (dist.get(`${i},${j},${y}`) < w - 1e-6) continue;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      if (!a && !b) continue;
      const ni = i + a, nj = j + b; if (ni < 0 || nj < 0 || ni >= NX || nj >= NZ) continue;
      for (const ny of fl(ni, nj)) {
        if (ny > y + step) continue;                         // zu hoch, Fallen ist erlaubt
        const w2 = w + (a && b ? diag : G), q = `${ni},${nj},${ny}`;
        if (w2 < (dist.get(q) ?? 1e9) - 1e-6) { dist.set(q, w2); const e = Math.floor(w2 / 0.5); (qs[e] ??= []).push([ni, nj, ny, w2]); }
      }
    }
  }
  return dist;
}
const walk = flood(map.spawns.a, 0.4, 0.46);
// 4a. Hülle dicht: niemand darf außerhalb der Halle oder der Auflieger stehen
let out = 0, maxY = 0;
for (const q of walk.keys()) { const [i, j, y] = q.split(',').map(Number), x = X0 + i * G, z = Z0 + j * G; if (y > maxY) maxY = y; const inHall = Math.abs(x) < 60.5 && Math.abs(z) < 40; const inTrailer = Math.abs(x) >= 60 && Math.abs(x) < 74.5 && (Math.abs(z + 4.5) < 1.3 || Math.abs(z - 2.5) < 1.3 || Math.abs(z - 14.5) < 1.3); if ((!inHall && !inTrailer) || y < -0.05) { out++; if (out < 5) fail('Lücke in der Hülle bei', x.toFixed(1), y, z.toFixed(1)); } }
if (!out) ok(`Hülle dicht, ${walk.size} begehbare Rasterpunkte, höchste Standfläche ohne Springen ${maxY} m`);
// 4a2. Auch mit Sprüngen (1,45 m) kommt niemand hinaus oder in gesperrte Höhen
const hop = flood(map.spawns.a, 0.4, 1.46);
let out2 = 0, top2 = 0, topAt = '';
for (const q of hop.keys()) { const [i, j, y] = q.split(',').map(Number), x = X0 + i * G, z = Z0 + j * G; if (y > top2) { top2 = y; topAt = `${x.toFixed(1)},${z.toFixed(1)}`; } if (Math.abs(z) > 40 || (Math.abs(x) > 60.5 && !(Math.abs(x) < 74.5 && y < 2.8))) { if (out2++ < 5) fail('mit Sprung hinaus bei', x.toFixed(1), y, z.toFixed(1)); } }
ok(`mit Sprüngen: ${hop.size} Punkte, höchste Standfläche ${top2} m bei ${topAt}`);
// 4b. Alle Startpunkte und beide Plätze erreichbar, Laufzeiten
const at = (m, x, z, y = 0) => { const i = Math.round((x - X0) / G), j = Math.round((z - Z0) / G); let b = 1e9; for (let a = -3; a <= 3; a++) for (let c = -3; c <= 3; c++) for (const [q, w] of [[`${i + a},${j + c},`, 0]]) for (const yy of floors(X0 + (i + a) * G, Z0 + (j + c) * G, 0.4)) if (Math.abs(yy - y) < 0.5) b = Math.min(b, (m.get(q + yy) ?? 1e9) + w); return b; };
for (const [n, l] of Object.entries(map.spawns)) for (const s of l) if (at(walk, s.x, s.z, s.y) > 1e8) fail('Start nicht erreichbar', n, s.x, s.z);
const walkD = flood([map.spawns.d[2]], 0.4, 0.46), walkA = flood([map.spawns.a[2]], 0.4, 0.46);
const V = 6.35, A = map.sites[0].center, B = map.sites[1].center;
const near2 = (m, box) => { let b = 1e9; for (const [q, w] of m) { const [i, j, y] = q.split(',').map(Number), x = X0 + i * G, z = Z0 + j * G; if (w < b && y < 1 && x > box.min[0] && x < box.max[0] && z > box.min[2] && z < box.max[2]) b = w; } return b; };
const row = (n, m) => console.log(`       ${n}: Rand A ${(near2(m, map.sites[0].boxes[0]) / V).toFixed(1)} s, Mitte A ${(at(m, A[0], A[2]) / V).toFixed(1)} s, Rand B ${(near2(m, map.sites[1].boxes[0]) / V).toFixed(1)} s, Mitte B ${(at(m, B[0], B[2]) / V).toFixed(1)} s, Kreisel ${(at(m, -11, -8) / V).toFixed(1)} s, Bühne ${(at(m, -5, 8.4, 4.2) / V).toFixed(1)} s, Leitstand ${(at(m, 16, -2, 4.2) / V).toFixed(1)} s`);
row('Laufzeit Saboteure', walkA); row('Laufzeit Werkschutz', walkD);
// 4c. Hauptwege auch mit 1,4 m Breite (halbe Breite 0,68) passierbar
const wide = flood([map.spawns.a[2]], 0.68, 0.46);
for (const [n, p] of Object.entries({ 'Platz A': [20, -26.6], 'Platz B': [26, 18.6], Warenausgang: [52, -3], 'Gasse 5': [-9, 28], Nordgang: [-44, -30], Depalletierung: [-34, 28.6], 'Gang Nordost': [48, -27.9] })) if (near2(wide, { min: [p[0] - 1.2, 0, p[1] - 1.2], max: [p[0] + 1.2, 1, p[1] + 1.2] }) > 1e8) fail('kein 1,4 m breiter Weg nach', n);
ok('Hauptwege mindestens 1,4 m breit geprüft');

// 5. Keine Sicht zwischen den Startzonen
const seg = (a, b) => { const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; return solid.some((c) => { if (c.clip || (c.sight ?? !['mesh', 'grating', 'glass'].includes(c.mat)) === false || c.ramp) return false; let lo = 0, hi = 1; for (let i = 0; i < 3; i++) { if (Math.abs(d[i]) < 1e-9) { if (a[i] < c.min[i] || a[i] > c.max[i]) return false; continue; } let p = (c.min[i] - a[i]) / d[i], q = (c.max[i] - a[i]) / d[i]; if (p > q) [p, q] = [q, p]; lo = Math.max(lo, p); hi = Math.min(hi, q); if (lo > hi) return false; } return true; }); };
let sight = 0;
for (let ax = -58; ax <= -44; ax += 2) for (let az = -12; az <= 18; az += 2) for (let bx = 42; bx <= 58; bx += 2) for (let bz = -12; bz <= 22; bz += 2) if (!seg([ax, 1.7, az], [bx, 1.7, bz])) { if (sight++ < 3) fail('Sicht zwischen den Starts', ax, az, '->', bx, bz); }
if (!sight) ok('keine Sicht zwischen den Startzonen');
console.log(bad ? `\n${bad} Fehler` : '\nAlles in Ordnung', `(${((performance.now() - t0) / 1000).toFixed(1)} s)`);
process.exit(bad ? 1 : 0);
