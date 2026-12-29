// Gegenstände am Boden: abgelegte Waffen, Granaten und der verlorene Sprengsatz.
// Sie fallen, bleiben liegen und fahren mit, wenn sie auf einer Palette oder einem Förderband landen.
import { WEAPONS } from '../core/weapons.js';
import { createProjectile, stepProjectile } from '../engine/projectile.js';
import { makeGun, owns } from './inventory.js';
import { MAX_GRENADES } from './rules.js';
import { packPos } from './protocol.js';
import { ITEM } from './tuning.js';

const SEND_GAP = 0.1;          // bewegte Gegenstände werden so oft verschickt (s)
const LIFT = 0.07;             // die Wurfphysik rechnet mit der Mitte einer Kugel, gezeigt wird knapp über dem Boden

export class Drops {
  constructor(server) { this.s = server; this.list = []; this.nextId = 1; this.sendAt = 0; }

  // Gegenstand in die Welt legen. gun = Schusswaffe mit Munition, v = Wurfgeschwindigkeit
  add(weapon, pos, v, { gun = null, by = null, yaw = Math.random() * 6.28 } = {}) {
    const s = this.s;
    const it = { id: this.nextId++, weapon, gun, x: pos.x, y: pos.y, z: pos.z, yaw, mover: -1, still: false, dirty: false, born: s.time, by: by ? by.id : null,
      p: createProjectile({ type: weapon === 'bomb' ? 'bomb' : 'drop', x: pos.x, y: pos.y + LIFT, z: pos.z, vx: v.x, vy: v.y, vz: v.z, t: s.time }) };
    this.list.push(it);
    s.broadcast({ m: 'drop', ...this.pack(it) });
    // Zu viele Gegenstände: den ältesten entfernen, aber nie die Bombe
    if (this.list.length > ITEM.max) { const old = this.list.find((d) => d.weapon !== 'bomb'); if (old) this.remove(old); }
    return it;
  }
  // Liegt der Gegenstand auf einem bewegten Teil, wird seine Lage relativ dazu verschickt
  pack(it) {
    const m = it.mover >= 0 ? this.s.world.mover(it.mover) : null;
    return { id: it.id, w: it.weapon, p: packPos({ x: it.x - (m ? m.x : 0), y: it.y - (m ? m.y : 0), z: it.z - (m ? m.z : 0) }), yaw: Math.round(it.yaw * 100) / 100, mover: it.mover };
  }

  remove(it) {
    const i = this.list.indexOf(it); if (i < 0) return;
    this.list.splice(i, 1);
    this.s.broadcast({ m: 'dropgone', id: it.id });
  }
  clear() { this.list.length = 0; this.s.broadcast({ m: 'dropgone', id: 0 }); }

  // Einmal je Takt: bewegen, einsammeln, aufräumen
  update(t, dt) {
    const s = this.s, low = s.map.bounds.min[1] - 3;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const it = this.list[i], p = it.p;
      if (s.match.relaxed && t - it.born > ITEM.dmLifetime) { this.remove(it); continue; }
      stepProjectile(s.world, p, dt, null);
      const mover = p.onGround ? p.moverId : -1, still = p.rest && (mover >= 0 || !s.world.cols[p.box]?.conveyor);
      if (!still || !it.still || mover !== it.mover) it.dirty = true;
      it.x = p.x; it.y = p.y - LIFT; it.z = p.z; it.mover = mover; it.still = still;
      if (it.y < low) this.lost(it);
    }
    this.pickups(t);
    if (t >= this.sendAt) {
      this.sendAt = t + SEND_GAP;
      const moved = [];
      for (const it of this.list) if (it.dirty) { it.dirty = false; const q = this.pack(it); moved.push([q.id, q.p[0], q.p[1], q.p[2], q.mover]); }
      if (moved.length) s.broadcast({ m: 'dropmove', l: moved });
    }
  }
  // Aus der Welt gefallen: Waffen verschwinden, die Bombe kommt an einen erreichbaren Ort zurück
  lost(it) {
    if (it.weapon !== 'bomb') { this.remove(it); return; }
    const q = this.s.bomb.lastSafe || this.s.map.spawns.a[0];
    it.p = createProjectile({ type: 'bomb', x: q.x, y: q.y + 0.4, z: q.z, t: this.s.time }); it.dirty = true;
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
