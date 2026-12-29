// Glättet Mitspieler: Zustände kommen etwa 32-mal pro Sekunde, gezeigt wird ein Zeitpunkt kurz in der Vergangenheit.
//
//   const buf = new InterpBuffer(world);        world ist freiwillig, macht aber das Auf- und Absteigen ruckfrei
//   buf.push(zeit, zustand);  const s = buf.sample(jetzt - NET.interpDelay);
//
// Das Ergebnis wird wiederverwendet. Bei s.mover >= 0 ist x,y,z relativ zum Mover: Lage = world.mover(id) + (x,y,z).
import { lerpAngle } from '../../core/mathx.js';

const KEEP = 40;          // so viele Zustände werden aufgehoben
const AHEAD = 0.2;        // höchstens so lange (s) mit dem letzten Tempo weiterrechnen
const JUMP = 4;           // ab dieser Entfernung (m) zwischen zwei Zuständen ist es ein Versetzen, kein Laufen

export class InterpBuffer {
  constructor(world = null) { this.world = world; this.list = []; this.out = {}; }
  clear() { this.list.length = 0; }

  push(time, state) {
    const l = this.list;
    let i = l.length;
    while (i > 0 && l[i - 1].time > time) i--;                // unzuverlässige Pakete können sich überholen
    if (i > 0 && l[i - 1].time === time) { l[i - 1].s = state; return; }
    l.splice(i, 0, { time, s: state });
    if (l.length > KEEP) l.shift();
  }

  sample(time) {
    const l = this.list, o = this.out;
    if (!l.length) return null;
    let i = l.length - 1;
    while (i > 0 && l[i].time > time) i--;
    const a = l[i], b = l[i + 1];
    Object.assign(o, a.s);
    if (time <= a.time) return o;                             // noch nichts Älteres da
    if (!b) {                                                 // nichts Neueres da: kurz weiterrechnen
      const dt = Math.min(AHEAD, time - a.time);
      o.x += (o.vx || 0) * dt; o.z += (o.vz || 0) * dt;
      return o;
    }
    const f = (time - a.time) / (b.time - a.time), p = a.s, q = b.s;
    let bx = q.x, by = q.y, bz = q.z;
    if (p.mover !== q.mover) {                                // Wechsel zwischen Boden und Palette
      if (!this.world) return f < 0.5 ? o : Object.assign(o, q);
      const m = p.mover >= 0 ? this.world.mover(p.mover) : null;
      if (m) { o.x += m.x; o.y += m.y; o.z += m.z; }
      const n = q.mover >= 0 ? this.world.mover(q.mover) : null;
      if (n) { bx += n.x; by += n.y; bz += n.z; }
      o.mover = -1;
    }
    const dx = bx - o.x, dy = by - o.y, dz = bz - o.z;
    if (dx * dx + dy * dy + dz * dz > JUMP * JUMP) return Object.assign(o, p);  // versetzt: nicht durch die Halle gleiten
    o.x += dx * f; o.y += dy * f; o.z += dz * f;
    o.vx = p.vx + (q.vx - p.vx) * f; o.vy = p.vy + (q.vy - p.vy) * f; o.vz = p.vz + (q.vz - p.vz) * f;
    o.yaw = lerpAngle(p.yaw, q.yaw, f); o.pitch = p.pitch + (q.pitch - p.pitch) * f; o.crouch = p.crouch + (q.crouch - p.crouch) * f;
    return o;
  }
}
