// Gegenstände am Boden: abgelegte Waffen, Granaten und der verlorene Sprengsatz.
// Sie fallen, bleiben liegen und fahren mit, wenn sie auf einer Palette oder einem Förderband landen.
import { MOVE } from '../core/const.js';
import { WEAPONS } from '../core/weapons.js';
import { makeGun, owns } from './inventory.js';
import { MAX_GRENADES } from './rules.js';
import { packPos } from './protocol.js';
import { ITEM } from './tuning.js';

const SEND_GAP = 0.1;          // bewegte Gegenstände werden so oft verschickt (s)
const HOVER = 0.03;            // Abstand zum Boden

export class Drops {
  constructor(server) { this.s = server; this.list = []; this.nextId = 1; this.sendAt = 0; }

  // Gegenstand in die Welt legen. gun = Schusswaffe mit Munition, v = Wurfgeschwindigkeit
  add(weapon, pos, v, { gun = null, by = null, yaw = Math.random() * 6.28 } = {}) {
    const s = this.s;
    const it = { id: this.nextId++, weapon, gun, x: pos.x, y: pos.y, z: pos.z, vx: v.x, vy: v.y, vz: v.z, yaw, mover: -1, rx: 0, ry: 0, rz: 0,
      rest: false, still: false, belt: false, born: s.time, by: by ? by.id : null, dirty: false, check: 0 };
    this.list.push(it);
    s.broadcast({ m: 'drop', ...this.pack(it) });
    // Zu viele Gegenstände: den ältesten entfernen, aber nie die Bombe
    if (this.list.length > ITEM.max) { const old = this.list.find((d) => d.weapon !== 'bomb'); if (old) this.remove(old); }
    return it;
  }
  pack(it) { return { id: it.id, w: it.weapon, p: it.mover >= 0 ? packPos({ x: it.rx, y: it.ry, z: it.rz }) : packPos(it), yaw: Math.round(it.yaw * 100) / 100, mover: it.mover }; }

  remove(it) {
    const i = this.list.indexOf(it); if (i < 0) return;
    this.list.splice(i, 1);
    this.s.broadcast({ m: 'dropgone', id: it.id });
  }
  clear() { this.list.length = 0; this.s.broadcast({ m: 'dropgone', id: 0 }); }

  // Neue Runde: alles weg. Einmal je Takt: bewegen, einsammeln, aufräumen.
  update(t, dt) {
    const s = this.s, w = s.world;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const it = this.list[i];
      if (s.match.relaxed && t - it.born > ITEM.dmLifetime) { this.remove(it); continue; }
      if (!it.rest) this.fall(it, dt, w);
      else if (it.mover >= 0) this.ride(it, w);
      else if (it.belt) this.roll(it, dt, w);
      else if (t >= it.check) { it.check = t + 0.5; this.support(it, w); }
      if (it.y < s.map.bounds.min[1] - 3) this.lost(it);
    }
    this.pickups(t);
    if (t >= this.sendAt) {
      this.sendAt = t + SEND_GAP;
      const moved = [];
      for (const it of this.list) if (it.dirty) { it.dirty = false; const p = this.pack(it); moved.push([p.id, p.p[0], p.p[1], p.p[2], p.mover]); }
      if (moved.length) s.broadcast({ m: 'dropmove', l: moved });
    }
  }

  fall(it, dt, w) {
    it.vy -= MOVE.gravity * 0.7 * dt; it.dirty = true;
    const step = Math.hypot(it.vx, it.vy, it.vz) * dt;
    if (step < 1e-6) return;
    const d = { x: (it.vx * dt) / step, y: (it.vy * dt) / step, z: (it.vz * dt) / step };
    const hit = w.raycast(it, d, step + HOVER, 'throw');
    if (!hit) { it.x += d.x * step; it.y += d.y * step; it.z += d.z * step; return; }
    if (hit.ny > 0.6) {
      it.x = hit.x; it.y = hit.y + HOVER; it.z = hit.z; this.land(it, w, hit.moverId ?? -1);
    } else {
      // Wand oder Decke: abprallen und weiterfallen
      const k = Math.max(0, hit.dist - HOVER);
      it.x += d.x * k; it.y += d.y * k; it.z += d.z * k;
      const n = it.vx * hit.nx + it.vy * hit.ny + it.vz * hit.nz;
      it.vx = (it.vx - 1.3 * n * hit.nx) * 0.5; it.vy = it.vy - 1.3 * n * hit.ny; it.vz = (it.vz - 1.3 * n * hit.nz) * 0.5;
    }
  }
  land(it, w, mover) {
    it.rest = true; it.vx = it.vy = it.vz = 0; it.mover = mover; it.belt = false; it.dirty = true;
    if (mover >= 0) { const m = w.mover(mover); it.rx = it.x - m.x; it.ry = it.y - m.y; it.rz = it.z - m.z; }
    else this.support(it, w);
  }
  // Was ist unter dem Gegenstand? Nichts: weiterfallen. Förderband: mitfahren.
  support(it, w) {
    const g = w.ground(it.x, it.y + 0.25, it.z, 0.5);
    if (!g) { it.rest = false; it.belt = false; it.mover = -1; it.vx = it.vy = it.vz = 0; return null; }
    if ((g.moverId ?? -1) >= 0) { it.y = g.y + HOVER; this.land(it, w, g.moverId); return g; }
    it.belt = !!g.conveyor;
    if (Math.abs(it.y - g.y - HOVER) > 0.02) { it.y = g.y + HOVER; it.dirty = true; }
    return g;
  }
  ride(it, w) {
    const m = w.mover(it.mover);
    if (!m || m.hidden) { it.mover = -1; it.rest = false; it.dirty = true; return; }
    it.x = m.x + it.rx; it.y = m.y + it.ry; it.z = m.z + it.rz;
  }
  roll(it, dt, w) {
    const g = this.support(it, w);
    if (!g || !g.conveyor || it.mover >= 0) return;
    const [vx, , vz] = g.conveyor, v = Math.hypot(vx, vz);
    if (v < 0.01) return;
    const d = { x: vx / v, y: 0, z: vz / v };
    if (w.raycast({ x: it.x, y: it.y + 0.12, z: it.z }, d, 0.3, 'throw')) return;   // vor einem Hindernis bleibt er liegen
    it.x += vx * dt; it.z += vz * dt; it.dirty = true;
  }
  // Aus der Welt gefallen: Waffen verschwinden, die Bombe kommt an einen erreichbaren Ort zurück
  lost(it) {
    if (it.weapon !== 'bomb') { this.remove(it); return; }
    const p = this.s.bomb.lastSafe || this.s.map.spawns.a[0];
    Object.assign(it, { x: p.x, y: p.y + 0.3, z: p.z, vx: 0, vy: 0, vz: 0, rest: false, mover: -1, belt: false, dirty: true });
  }

  // ---------------------------------------------------------------- Aufheben

  reach(p, it, range) { return Math.hypot(p.x - it.x, p.z - it.z) < range && it.y - p.y > -0.7 && it.y - p.y < 1.9; }

  // Im Vorbeilaufen: nur, wenn der Platz frei ist
  pickups(t) {
    const s = this.s;
    if (!this.list.length || s.match.phase === 'matchend') return;
    for (const p of s.players) {
      if (!p.alive || p.waiting) continue;
      for (let i = this.list.length - 1; i >= 0; i--) {
        const it = this.list[i];
        if (!this.reach(p, it, ITEM.pickupRange) || (it.by === p.id && t - it.born < ITEM.ownDelay)) continue;
        if (this.fits(p, it)) this.take(p, it);
      }
    }
  }
  // Passt der Gegenstand in einen freien Platz?
  fits(p, it) {
    const w = WEAPONS[it.weapon];
    if (it.weapon === 'bomb') return p.team === 'a';
    if (w.slot === 4) return p.inv[4].length < MAX_GRENADES && p.inv[4].filter((id) => id === it.weapon).length < w.max;
    return !p.inv[w.slot];
  }
  take(p, it) {
    const s = this.s, w = WEAPONS[it.weapon];
    this.remove(it);
    let select = 0;
    if (it.weapon === 'bomb') { s.bomb.taken(p); }
    else if (w.slot === 4) p.inv[4].push(it.weapon);
    else { p.inv[w.slot] = makeGun(it.weapon, it.gun?.mag, it.gun?.reserve); if (w.slot === 1 || !p.inv[1]) select = w.slot; }
    s.broadcast({ m: 'pickup', id: p.id, w: it.weapon, p: packPos(it) });
    s.sendInventory(p, select);
  }
  // Mit E: eine bestimmte Waffe nehmen, die eigene im selben Platz fällt dafür zu Boden
  swap(p, id) {
    const it = this.list.find((d) => d.id === id);
    if (!it || !p.alive || !this.reach(p, it, 2.6)) return false;
    if (this.fits(p, it)) { this.take(p, it); return true; }
    const slot = WEAPONS[it.weapon].slot;
    if (slot !== 1 && slot !== 2) return false;
    if (owns(p.inv, it.weapon) && it.gun && it.gun.mag + it.gun.reserve <= p.inv[slot].mag + p.inv[slot].reserve) return false;
    this.s.dropGun(p, slot);
    this.take(p, it);
    return true;
  }
}
