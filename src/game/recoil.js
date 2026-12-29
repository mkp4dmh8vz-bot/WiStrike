// Rückstoß und Streuung.
//
// Rückstoß: Jede Waffe hat ein festes Muster. Beim Dauerfeuer wandern die Kugeln immer auf demselben Weg,
//           man kann ihn also lernen und mit der Maus ausgleichen. Das Muster entsteht aus WEAPONS[id].recoil.
// Streuung: Zufälliger Kegel um den Zielpunkt. Er hängt von Haltung, Bewegung und Schussfolge ab (WEAPONS[id].spread).
//
// "heat" zählt die Schüsse der laufenden Schussfolge. In der Pause sinkt der Wert wieder auf 0.
import { WEAPONS } from '../core/weapons.js';
import { clamp, lerp, rng, damp, TAU } from '../core/mathx.js';
import { GUN } from './tuning.js';

const RAD = Math.PI / 180;

// Fester Startwert aus dem Namen der Waffe, damit das Muster auf jedem Rechner gleich ist
function seedOf(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

// Muster einer Waffe: Liste mit { up, side } in Grad. Eintrag 0 gilt für den ersten Schuss (keine Abweichung),
// Eintrag n für den Schuss nach n Schüssen in Folge. up = nach oben, side > 0 = nach rechts.
const patterns = new Map();
export function recoilPattern(id) {
  if (patterns.has(id)) return patterns.get(id);
  const w = WEAPONS[id], list = [{ up: 0, side: 0 }];
  if (w?.recoil) {
    const { up, side, pattern } = w.recoil;
    const rand = rng(seedOf(id)), count = Math.max(w.mag, 10);
    const wobble = (share) => 1 - share + rand() * 2 * share;   // kleine feste Unregelmäßigkeit
    if (pattern === 't') {
      // Form "T": erst steil nach oben, dann weite Schwenks nach links und rechts
      const first = rand() < 0.5 ? -1 : 1;                      // Seite der ersten Abweichung
      const bend = 7 + Math.floor(rand() * 3);                  // hier endet der steile Teil
      const swing = 7 + Math.floor(rand() * 3);                 // Schüsse je Schwenk
      let u = 0;
      const corner = [[0, 0], [3, 0.25 * first], [bend, 1.3 * first], [bend + swing, -4.6 * first]];
      for (let k = 2; corner.at(-1)[0] < count + swing; k++) corner.push([bend + swing * k, (k % 2 ? -3.9 : 4.1) * first * wobble(0.1)]);
      for (let i = 1; i <= count; i++) {
        const climb = i <= 2 ? 0.75 : i <= bend ? 1.12 : i <= bend + 3 ? 0.45 : 0.05;
        u += up * climb * wobble(0.08);
        let c = 1;
        while (corner[c][0] < i) c++;
        const [i0, s0] = corner[c - 1], [i1, s1] = corner[c];
        list.push({ up: u, side: side * (lerp(s0, s1, (i - i0) / (i1 - i0)) + (rand() - 0.5) * 0.35) });
      }
    } else {
      // Pistolen, Schrot, Scharfschützengewehre: ein kräftiger Ruck, der bald nicht weiter steigt
      for (let i = 1; i <= count; i++) list.push({ up: up * Math.min(Math.pow(i, 0.72), 3.6) * wobble(0.06), side: side * (rand() * 2 - 1) });
    }
  }
  patterns.set(id, list);
  return list;
}

// Abweichung bei einer beliebigen "heat", auch zwischen zwei Schüssen
export function recoilAt(id, heat, out = {}) {
  const list = recoilPattern(id), h = clamp(heat, 0, list.length - 1), i = Math.min(Math.floor(h), list.length - 1);
  const a = list[i], b = list[Math.min(i + 1, list.length - 1)], f = h - i;
  out.up = lerp(a.up, b.up, f); out.side = lerp(a.side, b.side, f);
  return out;
}

// Streuung in Grad.
// s = { heat, zoom (0 oder Stufe), move 0..1, air 0..1, crouch 0..1, steady 0..1 (Zielfernrohr zur Ruhe gekommen) }
export function spreadOf(id, { heat = 0, zoom = 0, move = 0, air = 0, crouch = 0, steady = 1 } = {}) {
  const w = WEAPONS[id], s = w?.spread;
  if (!s) return 0;
  let base = lerp(s.stand, s.crouch, crouch);
  if (zoom > 0 && s.zoom != null) base = lerp(base * 0.5, s.zoom, steady);
  else if (heat < 0.02 && move <= 0 && air <= 0 && !w.pellets && s.zoom == null) base *= GUN.firstShot;
  return base + s.move * move + s.air * air + s.shot * Math.min(heat, GUN.heatCap);
}

// Wie stark stört die Bewegung? 0 = ruhig, 1 = volles Tempo
export const moveShare = (speed, maxSpeed) =>
  clamp((speed / (maxSpeed || 6) - GUN.moveFrom) / (GUN.moveTo - GUN.moveFrom), 0, 1);

// Schussrichtung aus Blick plus Abweichung in Grad (nach oben, nach rechts)
export function shotDir(yaw, pitch, upDeg, sideDeg, o = {}) {
  const sy = Math.sin(yaw), cy = Math.cos(yaw), sp = Math.sin(pitch), cp = Math.cos(pitch);
  const u = Math.tan(upDeg * RAD), r = Math.tan(sideDeg * RAD);
  // Blick + rechts * r + oben * u
  const x = -sy * cp + cy * r + sy * sp * u;
  const y = sp + cp * u;
  const z = -cy * cp - sy * r + cy * sp * u;
  const l = Math.hypot(x, y, z);
  o.x = x / l; o.y = y / l; o.z = z / l;
  return o;
}

// Alle Kugeln eines Schusses. rand = Zufallsfunktion mit Startwert
export function pelletDirs(id, yaw, pitch, recoil, spread, rand) {
  const n = WEAPONS[id].pellets || 1, dirs = [];
  for (let i = 0; i < n; i++) {
    const a = rand() * TAU;
    // Einzelkugeln landen öfter in der Mitte, Schrot verteilt sich gleichmäßig
    const r = spread * (n > 1 ? Math.sqrt(rand()) : rand());
    dirs.push(shotDir(yaw, pitch, recoil.up + Math.sin(a) * r, recoil.side + Math.cos(a) * r));
  }
  return dirs;
}

// Laufender Zustand für eine Figur
export class Recoil {
  constructor() {
    this.id = 'cutter'; this.heat = 0; this.last = -99;
    this.up = 0; this.side = 0;            // aktuelle Abweichung der Kugeln in Grad
    this.camUp = 0; this.camSide = 0;      // geglättet für die Kamera
    this.air = 0; this.zoomAt = -99;
  }
  setWeapon(id) { this.id = id; this.heat = 0; this.up = 0; this.side = 0; }
  shot(t) { this.heat += 1; this.last = t; recoilAt(this.id, this.heat, this); }

  // t = Zeit, dt = vergangene Zeit, onGround = steht am Boden
  update(t, dt, onGround = true) {
    this.air = onGround ? Math.max(0, this.air - dt / GUN.landTime) : 1;
    const w = WEAPONS[this.id], s = w?.spread;
    if (s && this.heat > 0) {
      // Solange im Takt der Waffe geschossen wird, kühlt nichts ab. Danach sinkt heat in etwa "recover" Sekunden.
      const pause = t - this.last - Math.min((60 / w.rpm) * 1.1, 0.16);
      if (pause > 0) {
        const step = Math.min(dt, pause);
        this.heat = Math.max(0, this.heat - ((3.8 * this.heat + 0.42) * step) / s.recover);
        recoilAt(this.id, this.heat, this);
      }
    }
    this.camUp = damp(this.camUp, this.up * GUN.cameraShare, 28, dt);
    this.camSide = damp(this.camSide, this.side * GUN.cameraShare, 28, dt);
  }

  // Streuung gerade jetzt. motion = { speed, maxSpeed, crouch }
  spread(zoom, motion, t = 0) {
    return spreadOf(this.id, { heat: this.heat, zoom, move: moveShare(motion.speed, motion.maxSpeed), air: this.air, crouch: motion.crouch || 0,
      steady: clamp((t - this.zoomAt) / GUN.zoomSettle, 0, 1) });
  }
}
