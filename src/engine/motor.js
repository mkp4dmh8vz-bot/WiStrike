// Laufen, Springen, Ducken, Leitern und vor allem das Mitfahren auf der Anlage.
//
// Ein Schritt (stepMotor) rechnet so:
//   1. Mitnahme:  Der Untergrund (Palette, Heber, Band) ist weitergefahren, die Figur geht mit.
//   2. Schieben:  Andere bewegte Teile drücken die Figur weg. Geht das nicht, kommt das Ereignis 'crush'.
//   3. Eigene Bewegung: Reibung, Beschleunigung, Stufen, Springen, Fallen.
//   4. Boden suchen, Landung und Schritte melden.
//
// Geschwindigkeit: vx, vy, vz ist die EIGENE Geschwindigkeit relativ zum Untergrund. Wer auf einer fahrenden
// Palette steht, hat vx = vz = 0. gvx, gvy, gvz ist die Geschwindigkeit des Untergrunds (in der Luft 0).
// Geschwindigkeit in der Welt ist immer v + gv. Beim Abspringen geht gv in v über, der Schwung bleibt also.
//
// Vor jedem Schritt world.setTime(t) aufrufen. Der Motor merkt sich die Zeit seines letzten Schritts (m.t),
// deshalb bleibt die Figur auch dann genau auf der Palette, wenn die Uhr nachgeführt wird.
import { PLAYER, MOVE } from '../core/const.js';
import { Near, SOLID, LADDER, CONVEYOR, EPS } from './world.js';

const HW = PLAYER.halfWidth;
const TALL = PLAYER.height, LOW = PLAYER.crouchHeight, DIFF = TALL - LOW;
const STEP = PLAYER.stepHeight;
export const RUN_SPEED = 6.35;   // Tempo mit Messer, Maßstab für die Beschleunigung
const WALKABLE = 0.7;            // steilere Flächen (über 45 Grad) tragen nicht
const NUDGE = 0.1;               // Kantenhilfe: so weit rutscht die Figur um eine Ecke, statt hängen zu bleiben
const SIDESTEP = 0.3;            // so weit weicht sie beim Einklemmen seitlich aus
const CRUSH_DEPTH = 0.05;        // mehr als 5 cm Platzmangel bedeutet eingeklemmt
const JUMP_BUFFER = 0.05;        // Sprungtaste kurz vor der Landung zählt noch
const JUMP_CAP = 1.1;            // Absprung höchstens mit 110 % des Lauftempos (bremst Dauerhüpfen)
const LAND_SLOW = 0.01;          // Landung bremst kurz, je m/s Aufprall
const VIEW_RATE = 14;            // wie schnell das Auge Stufen ausgleicht

const L = new Near(512);         // Quader in der Nähe, für jeden Schritt neu gefüllt
const P = { x: 0, y: 0, z: 0, hidden: false };
let blockX = -1, blockZ = -1;    // Quader, an denen die letzte Bewegung hängen blieb
let airLeft = 0;                 // Restzeit nach einer Landung mitten im Schritt

export function createMotor(pos, yaw = 0) {
  return {
    x: pos.x, y: pos.y, z: pos.z, vx: 0, vy: 0, vz: 0, yaw: pos.yaw ?? yaw, pitch: 0,
    crouch: 0, eye: PLAYER.eye, height: TALL, onGround: false, onLadder: false, moverId: -1, mat: 'concrete',
    gvx: 0, gvy: 0, gvz: 0,      // Geschwindigkeit des Untergrunds
    speed: 0,                    // waagerechtes Tempo relativ zum Untergrund
    airTime: 0,                  // Sekunden ohne Boden
    t: NaN,                      // Weltzeit des letzten Schritts
    beltX: 0, beltZ: 0, groundBox: -1, jumpHeld: false, jumpWait: 0, slow: 0, stride: 0, viewY: 0, ladderWait: 0, crushWait: 0,
  };
}

// Figur versetzen (neue Runde, Wiedereinstieg)
export function placeMotor(m, pos, yaw = 0) { return Object.assign(m, createMotor(pos, yaw)); }

// ---------------------------------------------------------------------- Bewegungsbausteine

// Waagerecht verschieben und an Wänden entlanggleiten. Rückgabe: blockierte Achsen (1 = x, 2 = z)
function slide(world, m, dx, dz, skip) {
  const H = world.hit, B = world.box;
  let blocked = 0, nudges = 2;
  for (let n = 0; n < 6 && (dx !== 0 || dz !== 0); n++) {
    if (!world.sweep(L, m.x, m.y, m.z, dx, 0, dz, HW, m.height, skip)) { m.x += dx; m.z += dz; break; }
    const t = H.t, i = H.i, j = i * 6, alongX = H.axis === 0 || (H.axis === 3 && H.nx !== 0);
    m.x += dx * t; m.z += dz * t; dx *= 1 - t; dz *= 1 - t;
    if (H.axis !== 3 && !H.inside) {
      if (alongX) m.x = H.at; else m.z = H.at;
      // Kantenhilfe: Steht nur eine Ecke im Weg und dahinter ist frei, rutscht die Figur zur Seite
      const fwd = alongX ? dx : dz, far = Math.abs(fwd);
      if (nudges > 0 && far > 1e-6) {
        const p = alongX ? m.z : m.x, lo = (alongX ? B[j + 2] : B[j]) - HW, hi = (alongX ? B[j + 5] : B[j + 3]) + HW;
        const side = p - lo < hi - p ? -1 : 1, need = side < 0 ? p - lo : hi - p, other = alongX ? dz : dx;
        if (need <= NUDGE && other * side > -far) {
          const goal = side < 0 ? lo : hi, probe = Math.sign(fwd) * Math.max(far, 0.05), d = goal - p;
          const free = alongX
            ? !world.sweep(L, m.x, m.y, m.z, 0, 0, d, HW, m.height, skip) && !world.sweep(L, m.x, m.y, goal, probe, 0, 0, HW, m.height, skip)
            : !world.sweep(L, m.x, m.y, m.z, d, 0, 0, HW, m.height, skip) && !world.sweep(L, goal, m.y, m.z, 0, 0, probe, HW, m.height, skip);
          if (free) {
            nudges--;
            const reach = need <= far, q = reach ? goal : p + side * far, rest = reach ? Math.sign(fwd) * (far - need) : 0;
            if (alongX) { m.z = q; dx = rest; } else { m.x = q; dz = rest; }
            continue;
          }
        }
      }
    }
    if (alongX) { dx = 0; blocked |= 1; blockX = i; } else { dz = 0; blocked |= 2; blockZ = i; }
  }
  return blocked;
}

// Gehen: erst geradeaus. Bei Widerstand anheben, vorwärts, wieder absetzen (Stufen und Rampen).
function walk(world, m, dx, dz, skip) {
  const H = world.hit, x = m.x, y = m.y, z = m.z;
  const first = slide(world, m, dx, dz, skip);
  if (!first) return 0;
  const x1 = m.x, z1 = m.z, bx = blockX, bz = blockZ;
  m.x = x; m.z = z;
  const up = world.sweep(L, x, y, z, 0, STEP, 0, HW, m.height, skip) ? STEP * H.t : STEP;
  if (up > 0.005) {
    m.y = y + up;
    const second = slide(world, m, dx, dz, skip);
    if ((m.x - x1) * dx + (m.z - z1) * dz > 1e-7) {
      if (!world.sweep(L, m.x, m.y, m.z, 0, -up, 0, HW, m.height, skip)) { m.y = y; return second; }
      if (H.ny >= WALKABLE) { m.y = H.axis === 3 ? world.topAt(H.i, m.x, m.z, HW) : H.at; return second; }
    }
  }
  m.x = x1; m.y = y; m.z = z1; blockX = bx; blockZ = bz;
  return first;
}

// Flug. Rückgabe: Quader, auf dem die Figur gelandet ist, sonst -1
function fly(world, m, dt) {
  const H = world.hit;
  let rem = dt;
  airLeft = 0;
  for (let n = 0; n < 6 && rem > 1e-7; n++) {
    const dx = m.vx * rem, dy = m.vy * rem, dz = m.vz * rem;
    if (!world.sweep(L, m.x, m.y, m.z, dx, dy, dz, HW, m.height)) { m.x += dx; m.y += dy; m.z += dz; return -1; }
    const t = H.t, i = H.i, nx = H.nx, ny = H.ny, nz = H.nz;
    m.x += dx * t; m.y += dy * t; m.z += dz * t; rem *= 1 - t;
    if (!H.inside) { if (H.axis === 0) m.x = H.at; else if (H.axis === 1) m.y = H.at; else if (H.axis === 2) m.z = H.at; }
    if (ny >= WALKABLE) { m.y = world.topAt(i, m.x, m.z, HW); airLeft = rem; return i; }
    // Geschwindigkeit an der Fläche entlang lenken, bewegte Flächen geben ihr Tempo weiter
    let vn = m.vx * nx + m.vy * ny + m.vz * nz;
    if (world.owner[i] >= 0) { const v = world.mover(world.owner[i]); vn -= v.vx * nx + v.vy * ny + v.vz * nz; }
    if (vn < 0) { m.vx -= vn * nx; m.vy -= vn * ny; m.vz -= vn * nz; }
  }
  return -1;
}

// ---------------------------------------------------------------------- Untergrund

function leaveGround(m) {
  m.vx += m.gvx; m.vy += m.gvy; m.vz += m.gvz;
  m.gvx = m.gvy = m.gvz = 0; m.beltX = m.beltZ = 0;
  m.moverId = -1; m.groundBox = -1; m.onGround = false;
}

// Welche von mehreren gleich hohen Flächen trägt? Die unter der Körpermitte, sonst die mit der größten Überdeckung.
function support(world, m, i0) {
  const B = world.box;
  let best = i0, score = -1;
  for (let k = 0; k < L.n; k++) {
    const i = L.idx[k], j = i * 6;
    const w = Math.min(B[j + 3], m.x + HW) - Math.max(B[j], m.x - HW), d = Math.min(B[j + 5], m.z + HW) - Math.max(B[j + 2], m.z - HW);
    if (w <= EPS || d <= EPS || Math.abs(world.topAt(i, m.x, m.z, HW) - m.y) > 0.002) continue;
    let s = w * d;
    if (m.x >= B[j] && m.x <= B[j + 3] && m.z >= B[j + 2] && m.z <= B[j + 5]) s += 10;
    if (i === m.groundBox) s += 0.02;   // bei Gleichstand auf dem bisherigen bleiben
    if (s > score) { score = s; best = i; }
  }
  return best;
}

function standOn(world, m, box) {
  const i = support(world, m, box), o = world.owner[i];
  const belt = world.trait[i] & CONVEYOR ? world.cols[i].conveyor : null, bx = belt ? belt[0] : 0, bz = belt ? belt[2] : 0;
  let gx = bx, gy = 0, gz = bz;
  if (o >= 0) { const v = world.mover(o); gx += v.vx; gy = v.vy; gz += v.vz; }
  // Wechselt der Untergrund, bleibt die Geschwindigkeit in der Welt gleich. Bremst dieselbe Palette, bremst die Figur mit.
  if (!m.onGround || o !== m.moverId || bx !== m.beltX || bz !== m.beltZ) { m.vx += m.gvx - gx; m.vz += m.gvz - gz; }
  m.gvx = gx; m.gvy = gy; m.gvz = gz; m.beltX = bx; m.beltZ = bz;
  m.vy = 0; m.moverId = o; m.groundBox = i; m.mat = world.cols[i].mat; m.onGround = true;
}

function land(world, m, box, events) {
  const o = world.owner[box], down = (o >= 0 ? world.mover(o).vy : 0) - m.vy; // Aufprall relativ zum Untergrund
  standOn(world, m, box);
  m.airTime = 0; m.stride = 0;
  if (down < 1.5) return;                                    // kleine Kanten machen kein Geräusch
  m.slow = Math.min(0.2, Math.max(m.slow, down * LAND_SLOW));
  if (events) events.push({ type: 'land', mat: m.mat, speed: down, loud: Math.min(1, 0.25 + down / 14), moverId: m.moverId });
}

// ---------------------------------------------------------------------- Mitfahren und Schieben

function crush(m, mv, speed, i, world, events) {
  if (m.crushWait > 0) return;
  m.crushWait = 0.25;
  if (events) events.push({ type: 'crush', mat: world.cols[i].mat, speed, loud: 1, moverId: mv ? mv.id : -1 });
}

// Seitlich ausweichen, wenn nur eine Ecke des Quaders trifft
function sidestep(world, m, i, o, alongX) {
  const B = world.box, j = i * 6, p = alongX ? m.z : m.x;
  const lo = (alongX ? B[j + 2] : B[j]) - HW, hi = (alongX ? B[j + 5] : B[j + 3]) + HW;
  const goal = p - lo < hi - p ? lo : hi, d = goal - p;
  if (Math.abs(d) > SIDESTEP) return false;
  if (world.sweep(L, m.x, m.y, m.z, alongX ? 0 : d, 0, alongX ? d : 0, HW, m.height, o)) return false;
  if (world.firstOverlap(L, alongX ? m.x : goal, m.y, alongX ? goal : m.z, HW, m.height) >= 0) return false;
  if (alongX) m.z = goal; else m.x = goal;
  return true;
}

// Von oben oder unten eingeengt: erst ducken. Rückgabe: true, wenn es dann passt
function duckUnder(m, less) {
  const h = m.height - less;
  if (h < LOW - 1e-6) return false;
  m.height = h; m.crouch = Math.min(1, (TALL - h) / DIFF);
  return true;
}

// Der Mover-Quader i ist in die Figur gefahren (Einzelheiten in world._axis, _sign, _at)
function push(world, m, i, events) {
  const H = world.hit, axis = world._axis, sign = world._sign, at = world._at;
  const mv = world.mover(world.owner[i]), o = mv.id;
  const from = axis === 0 ? mv.vx * sign : axis === 2 ? mv.vz * sign : axis === 1 ? mv.vy * sign : mv.vy;
  if (mv.deadly > 0 && from > mv.deadly) crush(m, mv, from, i, world, events);

  if (axis === 3 || (axis === 1 && sign > 0)) {              // von unten angehoben
    const top = world.topAt(i, m.x, m.z, HW), up = top - m.y;
    if (up <= 0) return;
    if (world.sweep(L, m.x, m.y, m.z, 0, up, 0, HW, m.height, o)) {
      const rest = up * (1 - H.t);
      if (rest > EPS && !duckUnder(m, rest) && rest > CRUSH_DEPTH) crush(m, mv, from, i, world, events);
    }
    m.y = top;
    if (!m.onLadder) { if (m.onGround) standOn(world, m, i); else land(world, m, i, events); }
    return;
  }
  if (axis === 1) {                                          // von oben gedrückt
    const down = m.y - at;
    const rest = world.sweep(L, m.x, m.y, m.z, 0, -down, 0, HW, m.height, o) ? down * (1 - H.t) : 0;
    m.y -= down - rest;
    if (!m.onGround && m.vy > mv.vy) m.vy = mv.vy;
    if (rest <= EPS || duckUnder(m, rest)) return;
    if (sidestep(world, m, i, o, true) || sidestep(world, m, i, o, false)) return;
    if (rest > CRUSH_DEPTH) crush(m, mv, from, i, world, events);
    return;
  }
  // von der Seite geschoben
  const alongX = axis === 0, d = at - (alongX ? m.x : m.z);
  if (m.onGround) walk(world, m, alongX ? d : 0, alongX ? 0 : d, o); else {
    slide(world, m, alongX ? d : 0, alongX ? 0 : d, o);
    if (alongX) { if (m.vx * sign < from) m.vx = mv.vx; } else if (m.vz * sign < from) m.vz = mv.vz;
  }
  if (!world.overlaps(i, m.x, m.y, m.z, HW, m.height)) return;
  // Kein Platz: auf flache Teile aufsteigen, sonst um die Ecke ausweichen, sonst eingeklemmt
  const top = world.topAt(i, m.x, m.z, HW);
  if (top - m.y <= STEP && world.firstOverlap(L, m.x, top, m.z, HW, m.height) < 0) { m.y = top; return; }
  if (sidestep(world, m, i, o, alongX)) return;
  if (Math.abs(at - (alongX ? m.x : m.z)) > CRUSH_DEPTH) crush(m, mv, from, i, world, events);
}

function rideAndPush(world, m, dt, events) {
  const H = world.hit, own = m.moverId, x0 = m.x, y0 = m.y, z0 = m.z;
  const t0 = m.t === m.t ? m.t : world.time, gap = Math.abs(world.time - t0), limit = 0.6 + 12 * gap;
  let dx = 0, dy = 0, dz = 0;
  if (own >= 0) {
    const mv = world.movers[own];
    world.poseAt(mv, t0, P);
    dx = mv.x - P.x; dy = mv.y - P.y; dz = mv.z - P.z;
    if (mv.hidden || P.hidden || dx * dx + dy * dy + dz * dz > limit * limit) { dx = dy = dz = 0; leaveGround(m); m.onLadder = false; }
  }
  if (m.onGround) { dx += m.beltX * dt; dz += m.beltZ * dt; }
  if (dy > 0) {
    if (world.sweep(L, m.x, m.y, m.z, 0, dy, 0, HW, m.height, own)) {
      const rest = dy * (1 - H.t), i = H.i;
      if (rest > EPS && !duckUnder(m, rest) && !(sidestep(world, m, i, own, true) || sidestep(world, m, i, own, false))) {
        dy -= rest;
        if (m.y + dy < world.movers[own].y + world.movers[own].y0 - CRUSH_DEPTH || rest > 1e-3) crush(m, world.mover(own), world.mover(own).vy, i, world, events);
      }
    }
    m.y += dy;
  }
  if (dx !== 0 || dz !== 0) slide(world, m, dx, dz, own >= 0 ? own : -2);
  if (dy < 0) m.y = world.sweep(L, m.x, m.y, m.z, 0, dy, 0, HW, m.height, own) ? (H.axis === 1 ? H.at : m.y + dy * H.t) : m.y + dy;

  // Andere bewegte Teile: Bewegung der Figur relativ zum Teil prüfen, damit auch schnelle Teile nicht durchschlüpfen
  let last = -1, ex = 0, ey = 0, ez = 0, ok = false;
  for (let k = 0; k < L.n; k++) {
    const i = L.idx[k], o = world.owner[i];
    if (o < 0 || o === own) continue;
    if (o !== last) {
      last = o;
      const mv = world.movers[o];
      world.poseAt(mv, t0, P);
      ex = mv.x - P.x; ey = mv.y - P.y; ez = mv.z - P.z;
      ok = !P.hidden && ex * ex + ey * ey + ez * ez < limit * limit;
    }
    if (!ok) continue;
    const sx = x0 + ex, sy = y0 + ey, sz = z0 + ez;
    if (world._sweepOne(i, sx, sy, sz, m.x - sx, m.y - sy, m.z - sz, HW, m.height) <= 1) push(world, m, i, events);
  }
}

// Steckt die Figur trotz allem in etwas (Einstieg im Regal, Teil taucht auf), den kürzesten freien Weg heraus suchen
function unstick(world, m, events) {
  let i = -1;
  for (let k = 0; k < L.n; k++) {
    const q = L.idx[k];
    if (world.overlaps(q, m.x, m.y, m.z, HW, m.height)) { i = q; break; }
  }
  if (i < 0) return;
  const B = world.box, j = i * 6, top = world.topAt(i, m.x, m.z, HW);
  let best = Infinity, bx = 0, by = 0, bz = 0;
  for (let q = 0; q < 5; q++) {
    const dx = q === 1 ? B[j] - HW - m.x : q === 2 ? B[j + 3] + HW - m.x : 0;
    const dy = q === 0 ? top - m.y : 0;
    const dz = q === 3 ? B[j + 2] - HW - m.z : q === 4 ? B[j + 5] + HW - m.z : 0;
    const d = Math.abs(dx) + Math.abs(dy) + Math.abs(dz);
    if (d < best && d <= 0.7 && world.firstOverlap(L, m.x + dx, m.y + dy, m.z + dz, HW, m.height) < 0) { best = d; bx = dx; by = dy; bz = dz; }
  }
  if (best < Infinity) { m.x += bx; m.y += by; m.z += bz; return; }
  const o = world.owner[i];
  if (o < 0) return;
  // In einem Fahrzeug ohne Ausweg: nur melden, wenn es wirklich tief ist
  const depth = Math.min(m.x + HW - B[j], B[j + 3] - m.x + HW, m.z + HW - B[j + 2], B[j + 5] - m.z + HW, top - m.y, m.y + m.height - B[j + 1]);
  if (depth > CRUSH_DEPTH) crush(m, world.mover(o), 0, i, world, events);
}

// ---------------------------------------------------------------------- Ducken

function crouchStep(world, m, want, dt) {
  const goal = want ? Math.min(1, m.crouch + dt / MOVE.crouchTime) : Math.max(0, m.crouch - dt / MOVE.crouchTime);
  if (goal === m.crouch) return;
  const H = world.hit, air = !m.onGround && !m.onLadder;
  let grow = TALL - DIFF * goal - m.height;
  if (grow <= 0) {
    if (air) m.y -= grow;                                    // in der Luft werden die Füße angezogen
    m.height += grow; m.crouch = goal;
    return;
  }
  // Aufrichten braucht Platz: in der Luft zuerst die Füße ausstrecken, dann den Kopf heben
  if (air) {
    const down = world.sweep(L, m.x, m.y, m.z, 0, -grow, 0, HW, m.height) ? grow * H.t : grow;
    m.y -= down; m.height += down; grow -= down;
  }
  if (grow > 0) m.height += world.sweep(L, m.x, m.y, m.z, 0, grow, 0, HW, m.height) ? grow * H.t : grow;
  if (m.height > TALL - 1e-6) { m.height = TALL; m.crouch = 0; } else m.crouch = Math.min(1, Math.max(0, (TALL - m.height) / DIFF));
}

// ---------------------------------------------------------------------- Leitern

// wx, wz = gewünschte Laufrichtung (Länge 0..1). Rückgabe: true, wenn die Figur an der Leiter hängt
function climb(world, m, f, r, wx, wz, cmd, jump, dt, events) {
  let box = -1, nx = 0, nz = 0;
  if (m.ladderWait > 0) m.ladderWait -= dt;
  else for (let k = 0; k < L.n; k++) {
    const i = L.idx[k];
    if (!(world.trait[i] & LADDER)) continue;
    const j = i * 6, B = world.box, l = world.cols[i].ladder;
    const alongX = Math.abs(l.nx) > Math.abs(l.nz);
    const gap = alongX ? (l.nx < 0 ? B[j] - m.x - HW : m.x - HW - B[j + 3]) : (l.nz < 0 ? B[j + 2] - m.z - HW : m.z - HW - B[j + 5]);
    const p = alongX ? m.z : m.x, lo = alongX ? B[j + 2] : B[j], hi = alongX ? B[j + 5] : B[j + 3];
    if (gap < -0.05 || gap > (m.onLadder ? 0.2 : 0.1) || p < lo - 0.2 || p > hi + 0.2) continue;
    if (m.y >= B[j + 4] - 0.02 || m.y + m.height <= B[j + 1]) continue;
    box = i; nx = Math.sign(l.nx); nz = Math.sign(l.nz); if (nx) nz = 0;
    break;
  }
  const sy = Math.sin(m.yaw), cy = Math.cos(m.yaw);
  const into = -(wx * nx + wz * nz);                         // Anteil der Laufrichtung zur Leiter hin
  if (box >= 0 && !m.onLadder) {
    const facing = sy * nx + cy * nz;                        // 1 = Blick genau auf die Leiter
    const grab = !m.onGround && m.vy < 0 && facing > 0.4;    // im Fallen von selbst zugreifen
    if (!(into > 0.3 || grab)) box = -1;
  }
  if (box < 0) {
    if (m.onLadder) {
      m.onLadder = false; leaveGround(m);
      if (m.vy > 0.5) { m.vy = Math.min(m.vy, 3); m.vx += wx * 1.5; m.vz += wz * 1.5; } // oben über die Kante helfen
    }
    return false;
  }
  if (jump) {                                                // von der Leiter abspringen
    m.onLadder = false; leaveGround(m); m.ladderWait = 0.35;
    m.vx = nx * 4.2 + wx; m.vz = nz * 4.2 + wz; m.vy = 2.2;
    if (events) events.push({ type: 'jump', mat: world.cols[box].mat, speed: 4, loud: 0.5, moverId: world.owner[box] });
    return false;
  }
  // Blickrichtung und Tasten ergeben die Kletterrichtung: Druck zur Leiter hin geht nach oben
  const cp = Math.cos(m.pitch), sp = Math.sin(m.pitch);
  const vx = -sy * cp * f + cy * r, vz = -cy * cp * f - sy * r, vn = vx * nx + vz * nz;
  const tempo = MOVE.ladderSpeed * (cmd.walk || m.crouch > 0.5 ? 0.5 : 1);
  const up = Math.max(-1, Math.min(1, -vn + sp * f)) * tempo;
  if (m.onGround && up <= 0) { m.onLadder = false; return false; }
  if (!m.onLadder) { leaveGround(m); m.onLadder = true; }
  m.onGround = false; m.moverId = world.owner[box]; m.mat = world.cols[box].mat; m.airTime = 0;
  const side = tempo * 0.6, y0 = m.y;
  m.vx = (vx - vn * nx) * side - nx * 0.6; m.vz = (vz - vn * nz) * side - nz * 0.6; m.vy = up;
  const floor = fly(world, m, dt);
  m.vx = (vx - vn * nx) * side; m.vz = (vz - vn * nz) * side;
  if (floor >= 0) { m.onLadder = false; m.moverId = -1; land(world, m, floor, null); return true; }
  m.stride += Math.abs(m.y - y0);
  if (m.stride > 0.62) {
    m.stride = 0;
    if (events) events.push({ type: 'step', mat: m.mat, speed: Math.abs(up), loud: tempo < 3 ? 0.2 : 0.6, moverId: m.moverId });
  }
  return true;
}

// ---------------------------------------------------------------------- Ein Schritt

export function stepMotor(world, m, cmd, dt, events) {
  const H = world.hit, max = cmd.maxSpeed > 0 ? cmd.maxSpeed : RUN_SPEED;
  let f = cmd.frozen ? 0 : cmd.forward || 0, r = cmd.frozen ? 0 : cmd.right || 0;
  f = f > 1 ? 1 : f < -1 ? -1 : f; r = r > 1 ? 1 : r < -1 ? -1 : r;
  if (cmd.yaw === cmd.yaw && cmd.yaw != null) m.yaw = cmd.yaw;
  if (cmd.pitch === cmd.pitch && cmd.pitch != null) m.pitch = cmd.pitch;
  if (m.crushWait > 0) m.crushWait -= dt;

  // Alles in Reichweite einsammeln: Stufenhöhe plus die Strecke, die in diesem Schritt möglich ist
  const gap = m.t === m.t ? Math.min(1, Math.abs(world.time - m.t)) : 0;
  const reach = 0.6 + (Math.abs(m.vx) + Math.abs(m.vy) + Math.abs(m.vz) + 8) * dt + 8 * gap;
  world.gather(L, m.x - HW - reach, m.y - reach, m.z - HW - reach, m.x + HW + reach, m.y + TALL + reach, m.z + HW + reach, SOLID);

  // 1 und 2: Mitfahren und geschoben werden
  rideAndPush(world, m, dt, events);
  unstick(world, m, events);
  m.t = world.time;

  // Sprungtaste: ein Druck, ein Sprung. Gedrückt halten hüpft nicht weiter.
  const key = !!cmd.jump && !cmd.frozen;
  if (key && !m.jumpHeld) m.jumpWait = JUMP_BUFFER; else if (m.jumpWait > 0) m.jumpWait -= dt;
  m.jumpHeld = key;
  let jump = m.jumpWait > 0;

  crouchStep(world, m, !!cmd.crouch, dt);

  // Wunschrichtung aus Tasten und Blick
  const sy = Math.sin(m.yaw), cy = Math.cos(m.yaw);
  let wx = -sy * f + cy * r, wz = -cy * f - sy * r;
  const wl = Math.sqrt(wx * wx + wz * wz);
  if (wl > 1) { wx /= wl; wz /= wl; }

  if (climb(world, m, f, r, wx, wz, cmd, jump, dt, events)) { if (jump) m.jumpWait = 0; finish(m, dt); return m; }
  if (m.ladderWait > 0.34) jump = false;                     // Taste wurde schon für den Absprung von der Leiter benutzt

  const x0 = m.x, y0 = m.y, z0 = m.z;
  const slow = (1 + (MOVE.crouchFactor - 1) * m.crouch), factor = cmd.walk ? Math.min(slow, MOVE.walkFactor) : slow;
  const len = Math.min(1, wl), wish = max * factor * len;
  if (wl > 1e-6) { const q = Math.sqrt(wx * wx + wz * wz); wx /= q; wz /= q; }

  if (m.onGround && jump) {                                  // Absprung nimmt den Schwung des Untergrunds mit
    m.jumpWait = 0;
    const s = Math.sqrt(m.vx * m.vx + m.vz * m.vz), cap = max * JUMP_CAP;
    if (s > cap) { m.vx *= cap / s; m.vz *= cap / s; }
    if (events) events.push({ type: 'jump', mat: m.mat, speed: MOVE.jumpSpeed, loud: 0.7, moverId: m.moverId });
    leaveGround(m);
    m.vy += MOVE.jumpSpeed;
  }

  if (m.onGround) {
    // Reibung, dann beschleunigen bis zur Wunschgeschwindigkeit
    const s = Math.sqrt(m.vx * m.vx + m.vz * m.vz);
    if (s < 1e-3) { m.vx = 0; m.vz = 0; } else {
      const drop = Math.max(s, MOVE.stopSpeed) * MOVE.friction * dt, k = s > drop ? (s - drop) / s : 0;
      m.vx *= k; m.vz *= k;
    }
    if (wish > 0) {
      const add = wish - (m.vx * wx + m.vz * wz);
      if (add > 0) { const a = Math.min(add, MOVE.accel * dt * Math.max(wish, RUN_SPEED * factor)); m.vx += wx * a; m.vz += wz * a; }
    }
    if (m.slow > 0) {                                        // kurze Bremse nach der Landung
      const k = Math.pow(1 - m.slow, dt * 64); m.vx *= k; m.vz *= k;
      m.slow = Math.max(0, m.slow - dt * 0.6);
    }
    if (m.vx !== 0 || m.vz !== 0) stopAt(world, m, walk(world, m, m.vx * dt, m.vz * dt, -2));
    // Am Boden bleiben: Stufen und Rampen abwärts ohne Hopser
    const shape = m.groundBox >= 0 ? world.shape[m.groundBox] : 0;
    if (world.sweep(L, m.x, m.y, m.z, 0, -STEP - 0.01, 0, HW, m.height) && H.ny >= WALKABLE) {
      m.y = world.topAt(H.i, m.x, m.z, HW);
      standOn(world, m, H.i);
      const dy = m.y - y0;
      if ((dy > 0.03 || dy < -0.03) && !(shape || world.shape[m.groundBox])) m.viewY = Math.max(-0.45, Math.min(0.45, m.viewY - dy));
    } else leaveGround(m);
    footsteps(m, Math.sqrt((m.x - x0) * (m.x - x0) + (m.z - z0) * (m.z - z0)), events);
  } else {
    // In der Luft: kleine Wunschgeschwindigkeit, dafür kräftige Beschleunigung (erlaubt Strafe-Springen)
    if (wish > 0) {
      const add = Math.min(wish, MOVE.airMaxWish) - (m.vx * wx + m.vz * wz);
      if (add > 0) { const a = Math.min(add, MOVE.airAccel * dt * wish); m.vx += wx * a; m.vz += wz * a; }
    }
    m.airTime += dt;
    m.vy -= MOVE.gravity * dt * 0.5;
    const box = fly(world, m, dt);
    if (box >= 0) {
      land(world, m, box, events);
      if (airLeft > 0 && (m.vx !== 0 || m.vz !== 0)) stopAt(world, m, slide(world, m, m.vx * airLeft, m.vz * airLeft, -2));
    } else m.vy -= MOVE.gravity * dt * 0.5;
  }
  finish(m, dt);
  return m;
}

// Tempo an der Wand wegnehmen. Fährt das Hindernis selbst weg, darf die Figur sein Tempo behalten.
function stopAt(world, m, blocked) {
  if (blocked & 1) m.vx = follow(m.vx, blockX, world, true, m.gvx);
  if (blocked & 2) m.vz = follow(m.vz, blockZ, world, false, m.gvz);
}
function follow(v, box, world, x, ground) {
  const o = world.owner[box];
  if (o < 0) return 0;
  const mv = world.mover(o), w = (x ? mv.vx : mv.vz) - ground;
  return v > 0 ? Math.max(0, Math.min(v, w)) : Math.min(0, Math.max(v, w));
}

// Schritte nach Weg: Laufen etwa 1,9 m je Schritt, Schleichen 1,2 m. Unter Schleichtempo ist es leise.
function footsteps(m, dist, events) {
  const s = Math.sqrt(m.vx * m.vx + m.vz * m.vz);
  if (s < 0.4) { m.stride = 0.5; return; }                   // der erste Schritt kommt schon nach dem halben Weg
  m.stride += dist / (0.55 + 0.21 * s);
  if (m.stride < 1) return;
  m.stride -= 1;
  const k = Math.min(1, Math.max(0, (s - 3.4) / 1.2));
  if (events) events.push({ type: 'step', mat: m.mat, speed: s, loud: 0.15 + 0.85 * k * k * (3 - 2 * k) * Math.min(1, 0.4 + s / 10), moverId: m.moverId });
}

function finish(m, dt) {
  m.viewY *= Math.max(0, 1 - VIEW_RATE * dt);
  if (m.viewY < 1e-4 && m.viewY > -1e-4) m.viewY = 0;
  m.eye = PLAYER.eye + (PLAYER.crouchEye - PLAYER.eye) * m.crouch + m.viewY;
  m.speed = Math.sqrt(m.vx * m.vx + m.vz * m.vz);
}
