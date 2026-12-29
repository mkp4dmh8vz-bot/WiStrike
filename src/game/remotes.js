// Mitspieler und Bots so, wie der eigene Rechner sie zeigt: 100 ms verzögert und dafür weich.
import { FLAG, NET } from '../core/const.js';
import { WEAPONS, WEAPON_LIST } from '../core/weapons.js';
import { InterpBuffer } from '../engine/net/interp.js';

export class Remotes {
  // emit(ereignis, daten): auf den Bus, isLocal(id): zählt diese Figur gerade als "eigene" (Zuschauen)?
  constructor({ world, emit, isLocal }) { this.world = world; this.emit = emit; this.isLocal = isLocal; this.map = new Map(); }

  get(id) { return this.map.get(id); }
  add(id, team) {
    let r = this.map.get(id);
    if (!r) {
      r = { buf: new InterpBuffer(this.world), way: 0, air: false, vyMax: 0, reload: null, boltAt: 0, mover: -1, ox: 0, oy: 0, oz: 0,
        e: { id, team, x: 0, y: -50, z: 0, yaw: 0, pitch: 0, vx: 0, vy: 0, vz: 0, crouch: 0, flags: 0, weapon: 'cutter', alive: false } };
      this.map.set(id, r);
    }
    r.e.team = team;
    return r;
  }
  remove(id) { this.map.delete(id); }

  spawn(id, team, p, yaw, weapon) {
    const r = this.add(id, team), e = r.e;
    r.buf.clear(); r.mover = -1; r.reload = null; r.way = 0; r.air = false; r.boltAt = 0;
    e.x = p.x; e.y = p.y; e.z = p.z; e.yaw = yaw; e.pitch = 0; e.vx = e.vy = e.vz = 0; e.crouch = 0; e.weapon = weapon; e.alive = true; e.flags = FLAG.ALIVE | FLAG.GROUND;
  }
  die(id) { const r = this.map.get(id); if (r) { r.e.alive = false; r.e.flags &= ~FLAG.ALIVE; r.reload = null; r.boltAt = 0; } }
  push(time, s) { const r = this.map.get(s.id); if (r && r.e.alive) r.buf.push(time, s); }

  update(t, dt) {
    for (const r of this.map.values()) {
      const e = r.e;
      if (!e.alive) {                                   // Gefallene bleiben liegen und fahren auf bewegten Teilen mit
        const m = r.mover >= 0 ? this.world.mover(r.mover) : null;
        if (m && !m.hidden) { e.x = m.x + r.ox; e.y = m.y + r.oy; e.z = m.z + r.oz; }
        continue;
      }
      const s = r.buf.sample(t - NET.interpDelay);
      if (s) {
        const m = s.mover >= 0 ? this.world.mover(s.mover) : null;
        r.mover = m ? s.mover : -1; r.ox = s.x; r.oy = s.y; r.oz = s.z;
        e.x = s.x + (m ? m.x : 0); e.y = s.y + (m ? m.y : 0); e.z = s.z + (m ? m.z : 0);
        e.vx = s.vx; e.vy = s.vy; e.vz = s.vz; e.yaw = s.yaw; e.pitch = s.pitch; e.crouch = s.crouch; e.flags = s.flags;
        e.weapon = WEAPON_LIST[s.weapon] || e.weapon;
      }
      this.sounds(r, e, dt);
      this.reloadMarks(r, e, t);
      if (r.boltAt && t >= r.boltAt) { r.boltAt = 0; this.say('bolt', e, { weapon: e.weapon }); }
    }
  }
  say(type, e, extra) { this.emit(type, { id: e.id, local: this.isLocal(e.id), x: e.x, y: e.y, z: e.z, ...extra }); }

  // Schritte, Sprünge und Landungen aus der Bewegung ableiten, das spart Nachrichten
  sounds(r, e, dt) {
    const ground = !!(e.flags & FLAG.GROUND), v = Math.hypot(e.vx, e.vz);
    if (!ground) { r.vyMax = Math.max(r.vyMax, -e.vy); if (!r.air && e.vy > 3) this.say('jump', e, { mat: this.matUnder(e), speed: e.vy }); r.air = true; return; }
    if (r.air) { r.air = false; if (r.vyMax > 3) this.say('land', e, { mat: this.matUnder(e), speed: r.vyMax }); r.vyMax = 0; }
    if (v < 1 || e.flags & (FLAG.WALK | FLAG.CROUCH)) { r.way = 1; return; }
    r.way += v * dt;
    if (r.way > 2.1) { r.way = 0; this.say('footstep', e, { mat: this.matUnder(e), loud: Math.min(1, v / 6) }); }
  }
  matUnder(e) { return this.world.ground(e.x, e.y + 0.1, e.z, 0.6)?.mat || 'concrete'; }

  // Nachladen der anderen: Der Server meldet nur den Anfang, die Zeitmarken stehen in der Waffentabelle
  startReload(id, weapon, shells, t) {
    const r = this.map.get(id), w = WEAPONS[weapon]?.reload; if (!r || !w) return;
    const marks = [];
    if (w.perShell) { for (let i = 1; i <= shells; i++) marks.push([t + w.begin + w.time * i, 'shell']); marks.push([t + w.begin + w.time * shells + w.end, 'end']); }
    else marks.push([t + w.time * w.magOut, 'magout'], [t + w.time * w.magIn, 'magin'], [t + w.time * w.bolt, 'bolt'], [t + w.time, 'end']);
    r.reload = { weapon, marks };
    this.say('reload', r.e, { weapon, phase: 'start' });
  }
  cancelReload(id) { const r = this.map.get(id); if (r?.reload) { this.say('reload', r.e, { weapon: r.reload.weapon, phase: 'cancel' }); r.reload = null; } }
  reloadMarks(r, e, t) {
    const q = r.reload; if (!q) return;
    while (q.marks.length && t >= q.marks[0][0]) this.say('reload', e, { weapon: q.weapon, phase: q.marks.shift()[1] });
    if (!q.marks.length) r.reload = null;
  }
}
