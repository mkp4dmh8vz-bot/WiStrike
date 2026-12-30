// Wurfphysik für Granaten, fallengelassene Waffen und den Sprengsatz: Abprallen, Rollen, Liegenbleiben, Mitfahren.
//
// Gleiche Startwerte ergeben auf jedem Rechner dieselbe Bahn: fester Schritt, kein Zufall, und bewegte Teile
// werden zur Flugzeit p.t befragt, nicht zur Uhr der Welt. Deshalb ist world.setTime hier nicht nötig:
//   while (p.t + MOVE.tick <= jetzt) stepProjectile(world, p, MOVE.tick, events);
//
// p.rest = true: liegt still auf seinem Untergrund. Auf Band oder Palette fährt es trotzdem mit, also weiter steppen.
import { Near, THROW } from './world.js';
import { MOVE } from '../core/const.js';

// r Radius, g Schwerkraft, e Faktor auf das Abprallen, roll Rollreibung in m/s²
const HEAVY = { r: 0.09, g: MOVE.gravity, e: 0.35, roll: 9 };
const KIND = { drop: HEAVY, bomb: HEAVY };
const GRENADE = { r: 0.06, g: 8.2, e: 1, roll: 3.2 };
export const THROW_SPEED = 17;   // Vorschlag für einen vollen Wurf in m/s

// Anteil der Geschwindigkeit, der beim Abprallen senkrecht zur Fläche übrig bleibt
const BOUNCE = { concrete: 0.46, metal: 0.5, sheet: 0.42, grating: 0.36, mesh: 0.12, roller: 0.36, rubber: 0.3,
  cardboard: 0.2, wood: 0.36, plastic: 0.36, glass: 0.42, flesh: 0.1, fir: 0.12 };
const GRIP = 0.8;                // Anteil, der entlang der Fläche übrig bleibt

const L = new Near(256);
const HIT = { t: 2, nx: 0, ny: 0, nz: 0, i: -1, near: null };
const near = [];                 // Mover in der Nähe mit Lage zu Beginn (a) und Weg (d) in diesem Schritt
let nNear = 0;
const A = { x: 0, y: 0, z: 0, hidden: false }, B = { x: 0, y: 0, z: 0, hidden: false };

export function createProjectile({ type, x, y, z, vx = 0, vy = 0, vz = 0, t = 0 }) {
  return { type, x, y, z, vx, vy, vz, t, rest: false, onGround: false, moverId: -1, box: -1, mat: '', spin: 0,
    rx: 0, rz: 0 };              // Rollgeschwindigkeit relativ zum Untergrund
}

function collectMovers(world, p, ta, tb, reach) {
  nNear = 0;
  const slack = reach + 0.5 + 10 * Math.abs(tb - world.time);
  for (const mv of world.movers) {
    if (mv.id !== p.moverId && !mv.hidden && (mv.x + mv.x0 > p.x + slack || mv.x + mv.x1 < p.x - slack || mv.y + mv.y0 > p.y + slack
      || mv.y + mv.y1 < p.y - slack || mv.z + mv.z0 > p.z + slack || mv.z + mv.z1 < p.z - slack)) continue;
    world.poseAt(mv, ta, A); world.poseAt(mv, tb, B);
    const dx = B.x - A.x, dy = B.y - A.y, dz = B.z - A.z;
    if (A.hidden || B.hidden || dx * dx + dy * dy + dz * dz > 1) continue;
    if (nNear === near.length) near.push({ mv: null, ax: 0, ay: 0, az: 0, dx: 0, dy: 0, dz: 0 });
    const q = near[nNear++];
    q.mv = mv; q.ax = A.x; q.ay = A.y; q.az = A.z; q.dx = dx; q.dy = dy; q.dz = dz;
  }
}

// Verschieben gegen feste und bewegte Quader. u = schon vergangener Anteil des Schritts, w = Dauer dieser Teilbewegung
function sweep(world, p, r, dx, dy, dz, u, w, skip) {
  HIT.t = 2; HIT.i = -1; HIT.near = null;
  if (world.sweep(L, p.x, p.y - r, p.z, dx, dy, dz, r, 2 * r)) {
    const h = world.hit;
    HIT.t = h.t; HIT.nx = h.nx; HIT.ny = h.ny; HIT.nz = h.nz; HIT.i = h.i;
  }
  for (let k = 0; k < nNear; k++) {
    const q = near[k], mv = q.mv;
    if (mv.id === skip) continue;
    const sx = p.x - q.ax - q.dx * u + mv.x, sy = p.y - r - q.ay - q.dy * u + mv.y, sz = p.z - q.az - q.dz * u + mv.z;
    for (let i = mv.first; i < mv.last; i++) {
      if (!(world.mask[i] & THROW)) continue;
      const t = world._sweepOne(i, sx, sy, sz, dx - q.dx * w, dy - q.dy * w, dz - q.dz * w, r, 2 * r);
      if (t >= HIT.t) continue;
      const h = world.hit;
      h.i = i; h.axis = world._axis; h.nx = world._sign; world._normal(h);
      HIT.t = t; HIT.nx = h.nx; HIT.ny = h.ny; HIT.nz = h.nz; HIT.i = i; HIT.near = q;
    }
  }
  return HIT.i >= 0;
}

function settle(world, p, dt) {
  const q = HIT.near, belt = world.cols[HIT.i].conveyor;
  p.onGround = true; p.box = HIT.i; p.moverId = q ? q.mv.id : -1; p.mat = world.cols[HIT.i].mat;
  p.rx = p.vx - (q ? q.dx / dt : 0) - (belt ? belt[0] : 0);
  p.rz = p.vz - (q ? q.dz / dt : 0) - (belt ? belt[2] : 0);
}

export function stepProjectile(world, p, dt, events) {
  const k = KIND[p.type] || GRENADE, r = k.r, ta = p.t, tb = p.t + dt;
  p.t = tb;
  const reach = r + 0.2 + (Math.abs(p.vx) + Math.abs(p.vy) + Math.abs(p.vz)) * dt * 1.5;
  collectMovers(world, p, ta, tb, reach);
  if (p.rest && nNear === 0 && !world.cols[p.box].conveyor) return p;   // liegt auf festem Boden, nichts in der Nähe
  world.gather(L, p.x - reach, p.y - reach, p.z - reach, p.x + reach, p.y + reach, p.z + reach, THROW, false);
  if (p.onGround) roll(world, p, k, dt, events); else fly(world, p, k, dt, events);
  return p;
}

function fly(world, p, k, dt, events) {
  p.vy -= k.g * dt * 0.5;
  let rem = 1;
  for (let n = 0; n < 6 && rem > 1e-6; n++) {
    const dx = p.vx * dt * rem, dy = p.vy * dt * rem, dz = p.vz * dt * rem;
    if (!sweep(world, p, k.r, dx, dy, dz, 1 - rem, rem, -1)) { p.x += dx; p.y += dy; p.z += dz; break; }
    const t = HIT.t, { nx, ny, nz } = HIT;
    p.x += dx * t; p.y += dy * t; p.z += dz * t; rem *= 1 - t;
    bounce(world, p, k, dt, nx, ny, nz, events);
    if (p.onGround) return;
  }
  p.vy -= k.g * dt * 0.5;
  p.spin += Math.sqrt(p.vx * p.vx + p.vy * p.vy + p.vz * p.vz) * dt * 3;
}

function bounce(world, p, k, dt, nx, ny, nz, events) {
  const q = HIT.near, c = world.cols[HIT.i];
  const mx = q ? q.dx / dt : 0, my = q ? q.dy / dt : 0, mz = q ? q.dz / dt : 0;
  const ux = p.vx - mx, uy = p.vy - my, uz = p.vz - mz, vn = ux * nx + uy * ny + uz * nz;
  if (vn >= 0) return;
  const back = -vn * (BOUNCE[c.mat] ?? 0.4) * k.e;
  p.vx = mx + (ux - vn * nx) * GRIP + back * nx;
  p.vy = my + (uy - vn * ny) * GRIP + back * ny;
  p.vz = mz + (uz - vn * nz) * GRIP + back * nz;
  if (events && vn < -0.7) events.push({ type: 'bounce', mat: c.mat, speed: -vn, moverId: q ? q.mv.id : -1 });
  if (ny > 0.7 && back < 0.5) { settle(world, p, dt); p.vy = my; }
}

function roll(world, p, k, dt, events) {
  const r = k.r;
  // Mitnahme durch Palette, Heber oder Band
  let q = null;
  for (let n = 0; n < nNear; n++) if (near[n].mv.id === p.moverId) q = near[n];
  if (p.moverId >= 0 && !q) { p.onGround = false; p.rest = false; p.moverId = -1; return; }  // Teil ist verschwunden
  const belt = world.cols[p.box].conveyor, bx = belt ? belt[0] : 0, bz = belt ? belt[2] : 0;
  const cx = (q ? q.dx : 0) + bx * dt, cy = q ? q.dy : 0, cz = (q ? q.dz : 0) + bz * dt;
  if (sweep(world, p, r, cx, cy, cz, 0, 1, p.moverId)) {
    const t = HIT.t, o = HIT.near;
    p.x += cx * t; p.y += cy * t; p.z += cz * t;
    if (o) {                                                  // ein anderes Teil schiebt: mitgehen
      const vn = o.dx * HIT.nx + o.dy * HIT.ny + o.dz * HIT.nz, s = Math.max(0, vn) * (1 - t);
      p.x += HIT.nx * s; p.y += HIT.ny * s; p.z += HIT.nz * s;
      if (HIT.ny < 0.7) { p.rx = (o.dx - cx) / dt; p.rz = (o.dz - cz) / dt; }
    }
  } else { p.x += cx; p.y += cy; p.z += cz; }

  // Rollen mit Reibung, auf Schrägen zieht die Schwerkraft
  const shape = world.shape[p.box];
  if (shape && world.slope[p.box] > 0.15) {
    const a = k.g * world.sn[p.box] * world.cs[p.box] * dt;
    if (shape === 1) p.rx -= a; else if (shape === 2) p.rx += a; else if (shape === 3) p.rz -= a; else p.rz += a;
  }
  let s = Math.sqrt(p.rx * p.rx + p.rz * p.rz);
  const slow = Math.max(0, s - (k.roll + 0.6 * s) * dt);
  if (slow < 0.04) { p.rx = 0; p.rz = 0; } else { p.rx *= slow / s; p.rz *= slow / s; }
  s = slow < 0.04 ? 0 : slow;
  if (s > 0) {
    let dx = p.rx * dt, dz = p.rz * dt;
    if (shape) p.y += Math.abs(dx) + Math.abs(dz);           // auf der Schräge knapp darüber bleiben, unten wird abgesetzt
    for (let n = 0; n < 2 && (dx !== 0 || dz !== 0); n++) {
      if (!sweep(world, p, r, dx, 0, dz, 1, 0, -1)) { p.x += dx; p.z += dz; break; }
      const t = HIT.t, e = BOUNCE[world.cols[HIT.i].mat] ?? 0.4;
      p.x += dx * t; p.z += dz * t; dx *= 1 - t; dz *= 1 - t;
      if (HIT.nx !== 0) { p.rx *= -e; dx *= -e; } else { p.rz *= -e; dz *= -e; }
      if (events && s > 1) events.push({ type: 'bounce', mat: world.cols[HIT.i].mat, speed: s, moverId: HIT.near ? HIT.near.mv.id : -1 });
    }
    p.spin += s * dt / r * 0.5;
  }
  // Liegt noch etwas darunter?
  const gx = cx / dt, gy = cy / dt, gz = cz / dt;
  p.vx = p.rx + gx; p.vy = gy; p.vz = p.rz + gz;
  const drop = shape ? 0.06 + Math.abs(p.rx * dt) * 3 + Math.abs(p.rz * dt) * 3 : 0.02;
  if (sweep(world, p, r, 0, -drop, 0, 1, 0, -1) && HIT.ny > 0.7) {
    p.y -= drop * HIT.t;
    if (HIT.i !== p.box) settle(world, p, dt);
    p.rest = p.rx === 0 && p.rz === 0;
  } else { p.onGround = false; p.rest = false; p.moverId = -1; p.box = -1; }
}

// Vorausberechnung für Bots und Wurfhilfe: Wo liegt das Geschoss nach höchstens maxTime Sekunden?
export function simulateThrow(world, start, maxTime = 4, dt = MOVE.tick) {
  const p = createProjectile(start);
  for (let n = Math.ceil(maxTime / dt); n > 0 && !p.rest; n--) stepProjectile(world, p, dt, null);
  return p;
}
