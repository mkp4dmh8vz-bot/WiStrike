// Granaten auf dem Server: Flug, Auslösen, Rauch, Feuer, Blendung.
// Die Flugbahn rechnet jeder Rechner selbst mit denselben Startwerten, deshalb reicht eine Nachricht beim Wurf.
import { WEAPONS } from '../core/weapons.js';
import { packPos } from './protocol.js';
import { flashStrength } from './flash.js';
import { Flight } from './flight.js';
import { THROW, FIRE, HEAR } from './tuning.js';

export class Grenades {
  constructor(server) {
    this.s = server; this.flying = []; this.smokes = []; this.fires = []; this.nextGid = 1;
  }
  clear() {
    for (const e of [...this.smokes, ...this.fires]) this.s.broadcast({ m: 'effectend', gid: e.gid, type: e.type });
    this.flying.length = 0; this.smokes.length = 0; this.fires.length = 0;
  }
  // Nummer für Granaten der Bots. Menschen vergeben ihre Nummern selbst (Kennung * 100000 + Zähler).
  newGid(p) { return p.id * 100000 + (this.nextGid++ % 100000); }

  // Wurf anmelden. t = Zeitpunkt des Wurfs, bei Menschen ein paar Millisekunden vor "jetzt".
  // Der Server holt diese kleine Verspätung beim nächsten Takt nach.
  throw(p, type, gid, o, v, t = this.s.time) {
    const s = this.s, start = Math.min(s.time, Math.max(t, s.time - 0.3));
    const f = new Flight(type, o, v, start);
    this.flying.push({ gid, type, by: p.id, team: p.team, f, fuse: f.start + (WEAPONS[type].fuse ?? THROW.maxAir), lying: 0 });
    s.broadcast({ m: 'throw', id: p.id, gid, w: type, t: f.start, o: [o.x, o.y, o.z], v: [v.x, v.y, v.z] });
    s.stats?.grenade(p, type);
  }

  update(t, dt) {
    const s = this.s;
    for (let i = this.flying.length - 1; i >= 0; i--) {
      const g = this.flying[i];
      const bang = g.f.advance(s.world, t, (f, events) => this.ripe(g, f, events, dt));
      if (bang || g.f.p.y < s.map.bounds.min[1] - 5) { this.flying.splice(i, 1); if (bang) this.explode(g, t); else s.broadcast({ m: 'effectend', gid: g.gid, type: g.type }); }
    }
    s.world.setTime(t);
    for (let i = this.smokes.length - 1; i >= 0; i--) if (t >= this.smokes[i].until) this.end(this.smokes, i);
    for (let i = this.fires.length - 1; i >= 0; i--) {
      const f = this.fires[i];
      if (t >= f.until || this.smokes.some((k) => Math.hypot(k.x - f.x, k.y - f.y, k.z - f.z) < k.radius + f.radius * 0.4)) { this.end(this.fires, i); continue; }
      if (t >= f.tick) { f.tick += FIRE.tick; this.burn(f); }
    }
  }
  // Löst die Granate in diesem Schritt aus?
  ripe(g, f, events, dt) {
    const p = f.p, bounced = events.some((e) => e.type === 'bounce');
    if (bounced) this.s.noise(p.x, p.y, p.z, 10, 'bounce', null);
    if (f.time >= g.fuse) return true;
    if (g.type === 'fire') return bounced && !!this.floor(p, 0.4);                 // Brandsatz platzt am Boden
    if (g.type === 'smoke') { g.lying = p.rest || f.speed < 0.35 ? g.lying + dt : 0; return g.lying > 0.15; }   // Rauch startet, wenn die Dose liegt
    return false;
  }
  end(list, i) { const e = list[i]; list.splice(i, 1); this.s.broadcast({ m: 'effectend', gid: e.gid, type: e.type }); }

  floor(p, depth) { return this.s.world.ground(p.x, p.y + 0.15, p.z, depth + 0.15); }

  explode(g, t) {
    const s = this.s, w = WEAPONS[g.type], by = s.byId.get(g.by) || null, at = { x: g.f.p.x, y: g.f.p.y, z: g.f.p.z };
    s.noise(at.x, at.y, at.z, HEAR.nade, 'nade', by);
    if (g.type === 'fire') {
      // In der Luft gezündet: Das Feuer fällt bis zu 4 m auf den Boden, sonst verpufft es
      const ground = this.floor(at, 4);
      if (!ground) { s.broadcast({ m: 'effectend', gid: g.gid, type: 'fire' }); return; }
      at.y = ground.y + 0.05;
    }
    s.broadcast({ m: 'explode', gid: g.gid, w: g.type, p: packPos(at), radius: w.radius, duration: w.duration || 0, by: g.by });
    const area = { gid: g.gid, type: g.type, by: g.by, team: g.team, x: at.x, y: at.y, z: at.z, radius: w.radius, until: t + (w.duration || 0) };
    if (g.type === 'he') { s.combat.blast({ weapon: 'he', ...at, by }); s.twins.blast(at, by, w.radius * 0.7); }
    else if (g.type === 'flash') this.flash(at, by, t);
    else if (g.type === 'smoke') this.smokes.push({ ...area, y: at.y + w.radius * 0.45 });
    else if (g.type === 'fire') this.fires.push({ ...area, tick: t + FIRE.tick });
  }

  // Bots blendet der Server, Menschen rechnen ihre Blendung selbst aus und melden sie
  flash(at, by, t) {
    for (const q of this.s.players) {
      if (!q.alive || !q.bot) continue;
      const eye = { x: q.x, y: q.eye, z: q.z };
      const f = flashStrength(at, eye, q.yaw, q.pitch, (a, b) => this.s.vision.line(a, b));
      if (f.time > 0.25) { q.blindUntil = Math.max(q.blindUntil, t + f.time * 0.7); q.lastFlashBy = by ? by.id : null; this.s.bots.blinded(q); }
    }
  }

  // Schaden für alle, die im Feuer stehen
  burn(f) {
    const s = this.s, by = s.byId.get(f.by) || null, dmg = WEAPONS.fire.dps * FIRE.tick;
    s.twins.blast(f, by, f.radius);
    for (const q of [...s.players]) {
      if (!q.alive || q.y - f.y > FIRE.height || q.y - f.y < -0.8 || Math.hypot(q.x - f.x, q.z - f.z) > f.radius + 0.25) continue;
      if (by && !s.combat.mayHurt(by, q)) continue;
      if (!s.vision.line({ x: f.x, y: f.y + 0.4, z: f.z }, { x: q.x, y: q.y + 0.5, z: q.z })) continue;
      s.combat.hurt(q, { by, weapon: 'fire', dmg, part: 'legs', x: q.x, y: q.y + 0.4, z: q.z });
    }
  }
  // Brennt es an dieser Stelle? (für die Bots)
  burning(x, y, z, extra = 0.6) { return this.fires.some((f) => Math.abs(y - f.y) < 1.6 && Math.hypot(x - f.x, z - f.z) < f.radius + extra); }
}
