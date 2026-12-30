// Die Zwillinge beim Mitspieler: macht aus den Meldungen des Hosts ruhige Bewegungen.
// Gezeichnet werden sie in scene.js, ihre Sprechblasen in ui/bubbles.js.
import { TWINS } from '../core/const.js';
import { clamp, lerp, lerpAngle, smooth } from '../core/mathx.js';
import { lineText } from './twins-text.js';

const STEP = 0.13;             // so lange dauert der Weg zur letzten gemeldeten Stelle (s), etwas mehr als der Abstand der Meldungen
const FALL = 0.85, RISE = 1.1; // Dauer von Umfallen und Aufstehen (s)

export class TwinsView {
  constructor() {
    this.list = [];            // leer, solange der Host nichts gemeldet hat
    this.all = TWINS.names.map((name, id) => ({ id, name, x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: 0, state: 0, text: '', lie: 0, tilt: 0, bed: null, head: { x: 0, y: 0, z: 0 }, a: {}, b: {}, at: 0, toYaw: 0 }));
  }

  take(rows, t) {
    const ok = Array.isArray(rows) && rows.length === this.all.length && rows.every((r) => Array.isArray(r) && r.length === 6 && r.every(Number.isFinite));
    if (!ok) { this.list = []; return; }
    rows.forEach(([x, y, z, yaw, state, say], i) => {
      const e = this.all[i], far = !this.list.length || Math.hypot(x - e.x, y - e.y, z - e.z) > 3;
      if (far) { Object.assign(e, { x, y, z, yaw, vx: 0, vz: 0, lie: state === TWINS.sleep ? 9 : 0, bed: null }); }      // neuer Platz: nicht hinübergleiten
      e.a = { x: e.x, y: e.y, z: e.z }; e.b = { x, y, z }; e.at = t; e.toYaw = yaw; e.state = state; e.text = lineText(say);
      // Der Karton liegt da, wo er zuletzt geschlafen hat
      if (state === TWINS.sleep && (!e.bed || Math.hypot(e.bed.x - x, e.bed.z - z) > 0.3 || e.bed.yaw !== yaw)) e.bed = { x, y, z, yaw, since: far ? -9 : t, age: 0 };
    });
    this.list = this.all;
  }

  update(t, dt) {
    for (const e of this.list) {
      const k = clamp((t - e.at) / STEP, 0, 1), x = lerp(e.a.x, e.b.x, k), z = lerp(e.a.z, e.b.z, k), d = Math.max(dt, 1e-3);
      e.vx = (x - e.x) / d; e.vz = (z - e.z) / d; e.x = x; e.z = z; e.y = lerp(e.a.y, e.b.y, k);
      e.yaw = lerpAngle(e.yaw, e.toYaw, 1 - Math.exp(-9 * dt)); if (e.bed) e.bed.age = t - e.bed.since;
      // Stehen und Liegen: umfallen wie ein Brett, aufstehen auch. lie zählt über 1 hinaus, das ist das Nachwippen.
      const down = e.state === TWINS.sleep;
      e.lie = down ? e.lie + dt / FALL : Math.max(0, Math.min(1, e.lie) - dt / RISE);
      const q = Math.min(1, e.lie), after = clamp((e.lie - 1) / 0.45, 0, 1);
      e.tilt = down ? q * q * (1.4 - 0.4 * q) - 0.06 * Math.sin(after * Math.PI) * (1 - after) : smooth(q);
      const a = (e.tilt * Math.PI) / 2, back = Math.sin(a) * 1.62;
      e.head.x = e.x + Math.sin(e.yaw) * back; e.head.z = e.z + Math.cos(e.yaw) * back; e.head.y = e.y + Math.cos(a) * 1.92 + Math.sin(a) * 0.5;
    }
  }
}
