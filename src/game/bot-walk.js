// Laufen der Bots: Wegen folgen, merken, wenn es nicht weitergeht, und Kränen ausweichen.
import { PLAYER } from '../core/const.js';
import { createMotor } from '../engine/motor.js';

const REACH = 0.5;             // so nah gilt ein Wegpunkt als erreicht (m)
const CHECK = 0.5;             // so oft wird geprüft, ob der Bot vorankommt (s)
const HW = PLAYER.halfWidth;

export class Walker {
  constructor(server, p) { this.s = server; this.p = p; this.reset(); }
  reset() {
    this.goal = null; this.path = null; this.i = 0; this.arrived = true; this.askAt = 0;
    this.stuck = 0; this.markAt = 0; this.mx = 0; this.mz = 0; this.my = 0; this.wanted = 0;
    this.sideUntil = 0; this.sideX = 0; this.sideZ = 0; this.jumpAt = 0; this.avoid = null;
  }

  // Neues Ziel setzen. Dasselbe Ziel noch einmal zu nennen kostet nichts.
  go(goal, t) {
    const g = this.goal;
    if (g && Math.hypot(goal.x - g.x, goal.z - g.z) < 0.8 && Math.abs(goal.y - g.y) < 1.2) return;
    this.goal = { x: goal.x, y: goal.y, z: goal.z }; this.path = null; this.arrived = false; this.askAt = t;
  }
  stop() { this.goal = null; this.path = null; this.arrived = true; this.wanted = 0; }
  // Entfernung zum Ziel, waagerecht
  get left() { return this.goal ? Math.hypot(this.goal.x - this.p.x, this.goal.z - this.p.z) : 0; }

  plan(t) {
    const m = this.p.motor;
    if (!m.onGround && !m.onLadder) { this.askAt = t + 0.1; return; }
    const path = this.s.nav?.path({ x: m.x, y: m.y, z: m.z }, this.goal, this.avoid ? { avoid: this.avoid } : undefined) || null;
    this.avoid = null;
    if (!path || !path.length) { this.askAt = t + 0.8 + Math.random() * 0.5; this.fails = (this.fails || 0) + 1; return; }
    this.fails = 0; this.path = path; this.i = 0;
    // Der erste Punkt liegt oft hinter dem Bot, dann gleich zum nächsten
    if (path.length > 1 && Math.hypot(path[0].x - m.x, path[0].z - m.z) < 0.9) this.i = 1;
  }

  // Wohin jetzt? Liefert { x, z, jump } mit Länge 1 oder null (stehen bleiben).
  steer(t, dt) {
    const m = this.p.motor, bots = this.s.bots;
    if (!this.goal || this.arrived) { this.wanted = 0; return null; }
    if (!this.path) {
      if (t >= this.askAt && bots.pathBudget > 0) { bots.pathBudget--; this.plan(t); }
      if (!this.path) return null;
    }
    let q = this.path[this.i];
    while (q) {
      const dx = q.x - m.x, dz = q.z - m.z, d = Math.hypot(dx, dz), last = this.i === this.path.length - 1;
      let done = d < (last ? 0.45 : REACH) && Math.abs(q.y - m.y) < 1.3;
      const a = this.path[this.i - 1];
      if (!done && a && !last && d < 1.4 && Math.abs(q.y - m.y) < 1) {      // schon vorbeigelaufen?
        const ex = q.x - a.x, ez = q.z - a.z;
        done = -(dx * ex + dz * ez) > 0;
      }
      if (!done) break;
      q = this.path[++this.i];
    }
    if (!q) { this.arrived = true; this.path = null; this.wanted = 0; return null; }

    this.progress(t, dt);
    const out = this.out || (this.out = { x: 0, z: 0, jump: false });
    const dx = q.x - m.x, dz = q.z - m.z, d = Math.hypot(dx, dz) || 1;
    out.x = dx / d; out.z = dz / d;
    out.jump = (!!q.jump && d < 1.5 && q.y > m.y + 0.3) || (this.jumpAt > 0 && t < this.jumpAt);
    if (t < this.sideUntil) { out.x = out.x * 0.35 + this.sideX; out.z = out.z * 0.35 + this.sideZ; const l = Math.hypot(out.x, out.z) || 1; out.x /= l; out.z /= l; }
    return out;
  }

  // Kommt der Bot voran? Sonst springen, ausweichen, neu planen, zuletzt versetzen.
  progress(t, dt) {
    const m = this.p.motor;
    this.wanted += dt;
    if (this.wanted < CHECK) return;
    const way = Math.hypot(m.x - this.mx, m.z - this.mz) + Math.abs(m.y - this.my);
    this.mx = m.x; this.mz = m.z; this.my = m.y; this.wanted = 0;
    if (way > 0.5) { this.stuck = Math.max(0, this.stuck - 2); return; }
    this.stuck++;
    if (this.stuck < 2) return;
    const q = this.path?.[this.i], dx = q ? q.x - m.x : 1, dz = q ? q.z - m.z : 0, l = Math.hypot(dx, dz) || 1, side = this.stuck % 4 < 2 ? 1 : -1;
    this.jumpAt = t + 0.12;
    this.sideX = (-dz / l) * side; this.sideZ = (dx / l) * side; this.sideUntil = t + 0.45;
    if (this.stuck === 4 || this.stuck === 8) { this.path = null; this.askAt = t; }
    if (this.stuck >= 14) this.rescue();
  }
  // Letzter Ausweg nach rund 7 Sekunden: auf den nächsten begehbaren Punkt setzen. Wird für die Statistik gezählt.
  rescue() {
    const m = this.p.motor, q = this.path?.[this.i] || this.s.nav?.nearest(m);
    this.s.bots.hung.push({ id: this.p.id, x: m.x, y: m.y, z: m.z, to: this.goal, next: q });
    if (q) this.p.motor = createMotor({ x: q.x, y: q.y + 0.05, z: q.z }, m.yaw);
    this.stuck = 0; this.path = null; this.askAt = 0;
  }
}

// Vorausschau für tödliche Teile: Wo sind Kräne und Hubwagen in den nächsten zwei Sekunden?
const AHEAD = [0, 0.2, 0.4, 0.6, 0.8, 1.0, 1.25, 1.5, 1.8, 2.1];
export class Dangers {
  constructor(world) {
    this.w = world; this.next = 0;
    this.list = world.movers.filter((m) => m.deadly > 0).map((m) => ({ m, boxes: AHEAD.map(() => ({ x: 0, y: 0, z: 0, speed: 0 })) }));
    this.pose = { x: 0, y: 0, z: 0, hidden: false };
  }
  update(t) {
    if (t < this.next) return;
    this.next = t + 0.1;
    for (const d of this.list) {
      let px = d.m.x, py = d.m.y, pz = d.m.z, at = 0;
      AHEAD.forEach((k, i) => {
        const o = this.w.poseAt(d.m, t + k, this.pose), b = d.boxes[i], step = k - at || 0.1;
        b.speed = i ? Math.hypot(o.x - px, o.y - py, o.z - pz) / step : 0;
        b.dx = o.x - px; b.dz = o.z - pz; b.x = o.x; b.y = o.y; b.z = o.z; px = o.x; py = o.y; pz = o.z; at = k;
      });
      if (d.boxes.length > 1) d.boxes[0].speed = d.boxes[1].speed;
    }
  }
  // Trifft innerhalb von "until" Sekunden ein tödliches Teil diesen Ort? Liefert { d, i } oder null.
  at(x, y, z, until = 1.5, from = 0, room = 0.3) {
    for (const d of this.list) {
      const m = d.m;
      for (let i = 0; i < AHEAD.length && AHEAD[i] <= until; i++) {
        if (AHEAD[i] < from) continue;
        const b = d.boxes[i];
        if (b.speed < m.deadly * 0.7) continue;
        for (const c of m.def.boxes) {
          if (y + PLAYER.height <= b.y + c.min[1] || y >= b.y + c.max[1]) continue;
          if (x > b.x + c.min[0] - HW - room && x < b.x + c.max[0] + HW + room && z > b.z + c.min[2] - HW - room && z < b.z + c.max[2] + HW + room) return { d, i, b, c };
        }
      }
    }
    return null;
  }
  // Seitlich aus der Fahrspur: liefert die Richtung mit freiem Platz
  escape(x, y, z, hit) {
    const { b, c } = hit, alongX = Math.abs(b.dx) >= Math.abs(b.dz);
    const lo = alongX ? b.z + c.min[2] - HW - 0.35 : b.x + c.min[0] - HW - 0.35, hi = alongX ? b.z + c.max[2] + HW + 0.35 : b.x + c.max[0] + HW + 0.35, p = alongX ? z : x;
    const free = (q) => {
      const cx = alongX ? x : q, cz = alongX ? q : z;
      return !this.w.overlapBox([cx - HW + 0.03, y + 0.5, cz - HW + 0.03], [cx + HW - 0.03, y + 1.7, cz + HW - 0.03]);
    };
    const near = p - lo < hi - p ? [lo, hi] : [hi, lo], q = free(near[0]) ? near[0] : free(near[1]) ? near[1] : null;
    if (q === null) { const l = Math.hypot(b.dx, b.dz) || 1; return { x: b.dx / l, z: b.dz / l }; }    // kein Platz: davonlaufen
    const s = Math.sign(q - p) || 1;
    return alongX ? { x: 0, z: s } : { x: s, z: 0 };
  }
}
