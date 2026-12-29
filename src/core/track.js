// Fahrpläne für bewegte Teile (Paletten, Regalbediengeräte, Heber, Verschiebewagen).
// Jede Position ist eine reine Funktion der Serverzeit. Dadurch laufen alle Rechner synchron,
// ohne dass Positionen übers Netz müssen.

// points: [{ x, y, z, wait?, speed?, stop? }]
//   wait  = Haltezeit in s an diesem Punkt
//   stop  = true: hier auf null abbremsen (wait > 0 bedeutet automatisch stop)
//   speed = Geschwindigkeit in m/s auf dem Stück ab diesem Punkt
// opts:   { speed, accel (m/s², weglassen = konstante Fahrt), loop (Standard true) }
export function makeTrack(points, opts = {}) {
  const { speed = 1, accel = 0, loop = true } = opts;
  const pts = points.map((p) => ({ x: p.x ?? 0, y: p.y ?? 0, z: p.z ?? 0, wait: p.wait ?? 0, stop: !!p.stop || (p.wait ?? 0) > 0, speed: p.speed ?? speed }));
  const n = pts.length;
  const segs = [];
  let t = 0, length = 0;
  const count = loop ? n : n - 1;
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    if (a.wait > 0) { segs.push({ t0: t, t1: t + a.wait, a, b: a, d: 0 }); t += a.wait; }
    if (i >= count) break;
    const b = pts[(i + 1) % n];
    const d = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    if (d < 1e-6) continue;
    const s = { a, b, d, t0: t, v: a.speed, acc: 0, dec: 0 };
    let dur = d / a.speed;
    if (accel > 0) {
      // Trapezprofil: anfahren, fahren, bremsen
      const ta = a.stop ? a.speed / accel : 0, tb = b.stop ? a.speed / accel : 0;
      const da = 0.5 * accel * ta * ta, db = 0.5 * accel * tb * tb;
      if (da + db > d) {
        const parts = (a.stop ? 1 : 0) + (b.stop ? 1 : 0);
        const vp = Math.sqrt((2 * accel * d) / parts); // Strecke zu kurz: Dreiecksprofil
        s.v = vp; s.acc = a.stop ? vp / accel : 0; s.dec = b.stop ? vp / accel : 0;
        dur = s.acc + s.dec;
      } else {
        s.acc = ta; s.dec = tb;
        dur = ta + tb + (d - da - db) / a.speed;
      }
      s.k = accel;
    }
    s.t1 = t + dur; t = s.t1; length += d;
    segs.push(s);
  }
  const duration = t || 1;

  function at(time, out = {}) {
    let u = loop ? ((time % duration) + duration) % duration : Math.min(Math.max(time, 0), duration);
    let lo = 0, hi = segs.length - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (u >= segs[m].t1) lo = m + 1; else hi = m; }
    const s = segs[lo];
    let f = 0;
    if (s && s.d > 0) {
      const q = u - s.t0, T = s.t1 - s.t0;
      let x;
      if (s.k) {
        if (q < s.acc) x = 0.5 * s.k * q * q;
        else if (q <= T - s.dec) x = 0.5 * s.k * s.acc * s.acc + s.v * (q - s.acc);
        else { const r = T - q; x = s.d - 0.5 * s.k * r * r; }
      } else x = s.v * q;
      f = Math.min(Math.max(x / s.d, 0), 1);
    }
    out.x = s.a.x + (s.b.x - s.a.x) * f;
    out.y = s.a.y + (s.b.y - s.a.y) * f;
    out.z = s.a.z + (s.b.z - s.a.z) * f;
    return out;
  }
  return { duration, length, at, segments: segs };
}
