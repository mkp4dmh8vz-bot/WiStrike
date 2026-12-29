// Wer kann was sehen? Sichtlinien durch die Welt, dazu der Rauch.
import { FLAG } from '../core/const.js';
import { dirFrom, lerp } from '../core/mathx.js';
import { throughSmoke } from './damage.js';

export class Vision {
  constructor(server) { this.s = server; this.d = { x: 0, y: 0, z: 0 }; this.rays = 0; }

  // Freie Sicht von a nach b? (ohne Rauch)
  line(a, b) {
    const d = this.d, dist = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    if (dist < 0.05) return true;
    d.x = (b.x - a.x) / dist; d.y = (b.y - a.y) / dist; d.z = (b.z - a.z) / dist;
    this.rays++;
    return !this.s.world.raycast(a, d, dist - 0.02, 'sight');
  }
  smoky(a, b) { return throughSmoke(a, b, this.s.grenades.smokes); }

  // Sieht das Auge "eye" den Spieler q? Geprüft werden Kopf, Brust und Knie.
  // Liefert die sichtbare Stelle { x, y, z, part } oder null.
  spot(eye, q, out = {}) {
    const c = q.crouch;
    for (const [part, st, cr] of BODY) {
      out.x = q.x; out.y = q.y + lerp(st, cr, c); out.z = q.z; out.part = part;
      if (!this.smoky(eye, out) && this.line(eye, out)) return out;
    }
    return null;
  }
  // Liegt der Punkt im Blickfeld? half = halber Öffnungswinkel in Radiant
  inView(p, target, half) {
    const d = dirFrom(p.yaw, p.pitch, this.d), x = target.x - p.x, y = target.y - p.eye, z = target.z - p.z, l = Math.hypot(x, y, z) || 1;
    return (d.x * x + d.y * y + d.z * z) / l > Math.cos(half);
  }
}
const BODY = [['head', 1.67, 1.21], ['chest', 1.3, 0.92], ['legs', 0.45, 0.4]];

// Gegner auf dem Radar: sichtbar, wenn ihn gerade jemand aus dem Team sieht. Bots melden selbst, hier zählen die Menschen.
export function updateSpotted(server, t, turn) {
  const list = server.players;
  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    if (p.bot || !p.alive || (i + turn) % 4) continue;       // reihum, damit nie viel auf einmal gerechnet wird
    if (p.flags & FLAG.BLIND) continue;
    const eye = { x: p.x, y: p.eye, z: p.z };
    for (const q of list) {
      if (q.team === p.team || !q.alive || !q.team) continue;
      if (Math.hypot(q.x - p.x, q.z - p.z) > 70 || !server.vision.inView(p, { x: q.x, y: q.y + 1, z: q.z }, 0.9)) continue;
      if (server.vision.spot(eye, q)) q.spottedUntil = t + 0.6;
    }
  }
}
