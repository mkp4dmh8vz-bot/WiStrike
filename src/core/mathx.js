// Kleine Rechenhelfer ohne Abhängigkeiten.
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
export const TAU = Math.PI * 2;
// Winkel auf -PI..PI
export const wrapAngle = (a) => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };
export const lerpAngle = (a, b, t) => a + wrapAngle(b - a) * t;
// Exponentielles Annähern, unabhängig von der Bildrate
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));

export const v3 = (x = 0, y = 0, z = 0) => ({ x, y, z });
export const copy = (o, a) => { o.x = a.x; o.y = a.y; o.z = a.z; return o; };
export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
export const dist2d = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export const len = (a) => Math.hypot(a.x, a.y, a.z);
export const norm = (a) => { const l = len(a) || 1; return { x: a.x / l, y: a.y / l, z: a.z / l }; };
export const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;

// Blickrichtung aus yaw und pitch
export const dirFrom = (yaw, pitch, o = {}) => {
  const c = Math.cos(pitch);
  o.x = -Math.sin(yaw) * c; o.y = Math.sin(pitch); o.z = -Math.cos(yaw) * c;
  return o;
};
export const yawTo = (from, to) => Math.atan2(-(to.x - from.x), -(to.z - from.z));
export const pitchTo = (from, to) => Math.atan2(to.y - from.y, Math.hypot(to.x - from.x, to.z - from.z));

// Zufall mit Startwert: gleicher Startwert, gleiche Folge (z. B. für Streuung auf allen Rechnern)
export function rng(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Sichtfeld: Angaben im Spiel sind waagerecht bei 4:3 (üblich bei Taktik-Shootern), three.js braucht senkrecht.
export const fovV = (h) => (2 * Math.atan(Math.tan((h * Math.PI) / 360) * 0.75) * 180) / Math.PI;
