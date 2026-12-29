// Flug einer Granate auf dem gemeinsamen Zeitraster.
// Server und alle Clients starten mit denselben Werten zur selben Zeit und rechnen in gleichen Schritten,
// deshalb fliegt die Granate überall auf derselben Bahn, ohne dass ständig Positionen verschickt werden.
import { MOVE } from '../core/const.js';
import { createProjectile, stepProjectile } from '../engine/projectile.js';
import { THROW } from './tuning.js';

const TICK = MOVE.tick;
export const onGrid = (t) => Math.round(t / TICK) * TICK;

export class Flight {
  constructor(type, o, v, t) {
    this.start = this.time = onGrid(t);
    this.p = createProjectile({ type, x: o.x, y: o.y, z: o.z, vx: v.x, vy: v.y, vz: v.z, t: this.time });
    this.old = { x: o.x, y: o.y, z: o.z };       // Lage einen Schritt vorher, zum weichen Anzeigen
    this.events = [];
    this.spin = 0;
  }
  // Rechnet bis zur Zeit t. onStep(flug, ereignisse) wird nach jedem Schritt gerufen, true beendet den Flug.
  // Danach steht die Welt auf der Zeit des letzten Schritts, der Aufrufer stellt sie wieder richtig.
  advance(world, t, onStep) {
    while (this.time + TICK <= t + 1e-6) {
      this.time += TICK;
      world.setTime(this.time);
      const p = this.p, ev = this.events; ev.length = 0;
      this.old.x = p.x; this.old.y = p.y; this.old.z = p.z;
      stepProjectile(world, p, TICK, ev);
      this.spin += Math.min(14, Math.hypot(p.vx, p.vy, p.vz)) * TICK;
      if (onStep(this, ev)) return true;
    }
    return false;
  }
  get speed() { return Math.hypot(this.p.vx, this.p.vy, this.p.vz); }
}

// Startgeschwindigkeit eines Wurfs. power: 1 = weit, 0 = kurz. own = Spieler mit eigener Geschwindigkeit
export function throwVelocity(yaw, pitch, power, own) {
  const speed = THROW.shortSpeed + (THROW.speed - THROW.shortSpeed) * power;
  // Der Wurf geht etwas über die Blickrichtung hinaus nach oben, beim Blick steil hinauf oder hinab weniger.
  const p = pitch + THROW.lift * Math.max(0, Math.cos(pitch)), c = Math.cos(p);
  return { x: -Math.sin(yaw) * c * speed + own.vx * THROW.inherit, y: Math.sin(p) * speed + Math.max(-2, own.vy * 0.5), z: -Math.cos(yaw) * c * speed + own.vz * THROW.inherit };
}

// Startpunkt: etwas vor dem Auge, aber nie in einer Wand
export function throwOrigin(world, eye, yaw, pitch) {
  const c = Math.cos(pitch), d = { x: -Math.sin(yaw) * c, y: Math.sin(pitch), z: -Math.cos(yaw) * c };
  const hit = world.raycast(eye, d, 0.55, 'throw'), k = hit ? Math.max(0, hit.dist - 0.2) : 0.35;
  return { x: eye.x + d.x * k, y: eye.y + d.y * k - (hit ? 0 : 0.05), z: eye.z + d.z * k };
}
