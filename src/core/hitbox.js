// Trefferzonen der Spielfigur. Logik (Treffer) und Grafik (Figur) richten sich beide danach.
// Alle Maße lokal: x = rechts, y = oben, f = nach vorn (Blickrichtung). Werte: [stehend, geduckt].
import { lerp } from './mathx.js';

const J = {
  head:   [[0, 1.67, 0.05], [0, 1.21, 0.14]],
  chestA: [[0, 1.42, 0.0], [0, 1.0, 0.08]],
  chestB: [[0, 1.24, 0.0], [0, 0.84, 0.02]],
  stomA:  [[0, 1.1, 0.0], [0, 0.72, -0.02]],
  stomB:  [[0, 0.98, 0.0], [0, 0.6, -0.05]],
  shoulder: [[0.21, 1.42, 0.0], [0.21, 1.0, 0.08]],
  elbow:    [[0.25, 1.18, 0.14], [0.26, 0.78, 0.24]],
  hand:     [[0.09, 1.3, 0.42], [0.09, 0.92, 0.52]],
  hip:      [[0.1, 0.92, 0.0], [0.11, 0.55, -0.05]],
  knee:     [[0.12, 0.5, 0.03], [0.16, 0.48, 0.32]],
  foot:     [[0.12, 0.08, 0.0], [0.14, 0.08, -0.02]],
};
const PARTS = [
  { part: 'head', a: 'head', b: 'head', r: 0.14 },
  { part: 'chest', a: 'chestA', b: 'chestB', r: 0.2 },
  { part: 'stomach', a: 'stomA', b: 'stomB', r: 0.185 },
  { part: 'arms', a: 'shoulder', b: 'elbow', r: 0.065, mirror: true },
  { part: 'arms', a: 'elbow', b: 'hand', r: 0.055, mirror: true },
  { part: 'legs', a: 'hip', b: 'knee', r: 0.09, mirror: true },
  { part: 'legs', a: 'knee', b: 'foot', r: 0.075, mirror: true },
];

function joint(name, side, s, o) {
  const [st, cr] = J[name];
  const c = s.crouch || 0;
  let r = lerp(st[0], cr[0], c) * side;
  let y = lerp(st[1], cr[1], c), f = lerp(st[2], cr[2], c);
  // Kopf und Arme folgen ein Stück weit der Blickneigung
  if (name === 'head' || name === 'hand' || name === 'elbow') {
    const py = lerp(1.35, 0.95, c), k = name === 'head' ? 0.35 : 0.7, a = (s.pitch || 0) * k;
    const dy = y - py, ca = Math.cos(a), sa = Math.sin(a);
    const ny = dy * ca + f * sa, nf = f * ca - dy * sa;
    y = py + ny; f = nf;
  }
  const sy = Math.sin(s.yaw), cy = Math.cos(s.yaw);
  o.x = s.x + r * cy - f * sy;
  o.y = s.y + y;
  o.z = s.z - r * sy - f * cy;
  return o;
}

// Liste der Kapseln einer Figur. s = { x, y, z (Füße), yaw, pitch, crouch 0..1 }
export function hitCapsules(s) {
  const out = [];
  for (const p of PARTS) for (const side of p.mirror ? [1, -1] : [1]) {
    out.push({ part: p.part, r: p.r, a: joint(p.a, side, s, {}), b: joint(p.b, side, s, {}) });
  }
  return out;
}

// Schnitt Strahl gegen Kapsel, liefert Entfernung oder -1. d muss Länge 1 haben.
export function rayCapsule(o, d, a, b, r) {
  const bax = b.x - a.x, bay = b.y - a.y, baz = b.z - a.z;
  const oax = o.x - a.x, oay = o.y - a.y, oaz = o.z - a.z;
  const baba = bax * bax + bay * bay + baz * baz;
  const oaoa = oax * oax + oay * oay + oaz * oaz;
  const sphere = (cx, cy, cz) => {
    const x = o.x - cx, y = o.y - cy, z = o.z - cz;
    const bb = x * d.x + y * d.y + z * d.z, h = bb * bb - (x * x + y * y + z * z - r * r);
    return h < 0 ? -1 : -bb - Math.sqrt(h);
  };
  if (baba < 1e-9) return sphere(a.x, a.y, a.z);
  const bard = bax * d.x + bay * d.y + baz * d.z;
  const baoa = bax * oax + bay * oay + baz * oaz;
  const rdoa = d.x * oax + d.y * oay + d.z * oaz;
  const A = baba - bard * bard;
  if (A > 1e-9) {
    const B = baba * rdoa - baoa * bard;
    const Cc = baba * oaoa - baoa * baoa - r * r * baba;
    const h = B * B - A * Cc;
    if (h < 0) return -1;
    const t = (-B - Math.sqrt(h)) / A;
    const y = baoa + t * bard;
    if (y > 0 && y < baba) return t;
    return y <= 0 ? sphere(a.x, a.y, a.z) : sphere(b.x, b.y, b.z);
  }
  return Math.max(sphere(a.x, a.y, a.z), sphere(b.x, b.y, b.z));
}

// Trifft der Strahl die Figur? Liefert den ersten Treffer { part, dist } oder null.
export function rayPlayer(o, d, s, maxDist = 500) {
  // Grobprüfung gegen eine Kugel um die Figur
  const h = lerp(1.83, 1.37, s.crouch || 0) / 2;
  const cx = s.x - o.x, cy = s.y + h - o.y, cz = s.z - o.z;
  const t = cx * d.x + cy * d.y + cz * d.z;
  const q = cx * cx + cy * cy + cz * cz - t * t;
  if (t < -1.3 || q > 1.44) return null;
  let best = null;
  for (const c of hitCapsules(s)) {
    const k = rayCapsule(o, d, c.a, c.b, c.r);
    if (k >= 0 && k <= maxDist && (!best || k < best.dist)) best = { part: c.part, dist: k };
  }
  return best;
}
