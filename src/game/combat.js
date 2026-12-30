// Kampf auf dem Server: Schüsse prüfen, Schaden verteilen, Abschüsse zählen.
import { FLAG, RULES } from '../core/const.js';
import { WEAPONS } from '../core/weapons.js';
import { yawTo } from '../core/mathx.js';
import { traceBullet, powerUntil, bulletDamage, knifeDamage, blastDamage, isBackstab, throughSmoke } from './damage.js';
import { addMoney, killReward } from './rules.js';
import { packPos, packDir } from './protocol.js';
import { DAMAGE, HEAR } from './tuning.js';

const POS_TOLERANCE = 1.6;     // so weit darf die gemeldete Schussposition von der bekannten abweichen (m)
const HIT_TOLERANCE = 1.5;     // so weit darf ein gemeldeter Treffer neben der bekannten Figur liegen (m)
const MAX_AGE = 0.6;           // ältere Meldungen werden wie von vor 0,6 s behandelt

export class Combat {
  constructor(server) { this.s = server; this.rejected = {}; }

  // ---------------------------------------------------------------- Schüsse

  // Schuss eines Bots: Der Server verfolgt die Kugeln selbst.
  shot(p, { weapon, dirs, t }) {
    const s = this.s, o = { x: p.x, y: p.eye, z: p.z };
    const targets = s.players.filter((q) => q !== p && q.alive && this.mayHurt(p, q));
    const found = [];
    dirs.forEach((d, pellet) => { for (const h of traceBullet(s.world, o, d, weapon, targets).hits) found.push({ ...h, pellet }); });
    this.afterShot(p, weapon, o, dirs);
    this.apply(p, weapon, o, dirs, found);
    return found;
  }

  // Schuss eines Menschen: Er hat gezielt und meldet, was er getroffen hat. Hier wird geprüft, ob das stimmen kann.
  reported(p, f) {
    const s = this.s, t = s.time, gun = [p.inv[1], p.inv[2]].find((g) => g && g.uid === f.uid && g.id === f.weapon);
    const no = (why) => { this.rejected[why] = (this.rejected[why] || 0) + 1; return false; };
    if (!p.alive || p.waiting) return no('tot');
    if (!s.match.fighting) return no('phase');
    if (!gun) return no('waffe');
    if (gun.mag <= 0) return no('munition');
    if (!p.rate.allow(f.weapon, t)) return no('takt');
    const speed = Math.hypot(p.vx, p.vy, p.vz);
    if (Math.hypot(f.o.x - p.x, f.o.y - p.eye, f.o.z - p.z) > POS_TOLERANCE + speed * 0.25) return no('position');
    gun.mag--; p.weapon = f.weapon; p.reloading = null; p.shieldUntil = 0;
    this.afterShot(p, f.weapon, f.o, f.dirs);
    // Treffer einzeln prüfen, die Welt steht dabei auf dem Zeitpunkt des Schusses
    const when = Math.min(t, Math.max(f.t, t - MAX_AGE)), good = [];
    s.world.setTime(when);
    for (const h of f.hits) {
      const q = s.byId.get(h.id), d = f.dirs[h.pellet];
      if (!q || !q.alive || q === p || !this.mayHurt(p, q)) continue;
      const at = { x: f.o.x + d.x * h.dist, y: f.o.y + d.y * h.dist, z: f.o.z + d.z * h.dist };
      if (q.nearestPast(at, when - 0.5) > HIT_TOLERANCE) { no('ziel'); continue; }
      const way = this.clearWay(f.o, d, h.dist, f.weapon);
      if (way.power <= 0) { no('wand'); continue; }
      good.push({ id: h.id, part: h.part, dist: h.dist, ...at, wall: way.power, walls: way.walls, pellet: h.pellet });
    }
    s.world.setTime(t);
    this.apply(p, f.weapon, f.o, f.dirs, good);
    return true;
  }

  // Freie Bahn bis kurz vor das Ziel? Ein paar Zentimeter Versatz sind erlaubt, damit Rundungen nichts kaputt machen.
  clearWay(o, d, dist, weapon) {
    const end = Math.max(0, dist - 0.25), w = this.s.world;
    let best = powerUntil(w, o, d, end, weapon);
    if (best.power > 0 && best.walls === 0) return best;
    for (const [side, up] of [[0.12, 0], [-0.12, 0], [0, 0.1]]) {
      const q = { x: o.x - d.z * side, y: o.y + up, z: o.z + d.x * side };
      const r = powerUntil(w, q, d, end, weapon);
      if (r.power > best.power) best = r;
    }
    return best;
  }

  // Schuss an alle anderen melden und hörbar machen
  afterShot(p, weapon, o, dirs) {
    const s = this.s, w = WEAPONS[weapon];
    s.broadcast({ m: 'shot', id: p.id, w: weapon, o: packPos(o), d: dirs.map(packDir) }, p.peer);
    s.noise(p.x, p.y, p.z, w.silenced ? HEAR.silenced : HEAR.shot, 'shot', p);
    s.stats?.shot(p, weapon);
  }

  // Treffer zusammenfassen (bei Schrot mehrere Kugeln je Gegner) und Schaden geben
  apply(p, weapon, o, dirs, hits) {
    const sum = new Map();
    for (const h of hits) {
      const q = this.s.byId.get(h.id);
      let e = sum.get(h.id);
      if (!e) sum.set(h.id, e = { q, hp: 0, armor: q.inv.armor, best: null, worst: 0 });
      const r = bulletDamage({ weapon, dist: h.dist, part: h.part, armor: e.armor, helmet: q.inv.helmet, wall: h.wall });
      e.hp += r.hp; e.armor = Math.max(0, e.armor - r.armor);
      if (r.hp > e.worst) { e.worst = r.hp; e.best = h; }
    }
    for (const e of sum.values()) {
      const h = e.best;
      this.hurt(e.q, { by: p, weapon, dmg: e.hp, armorLoss: e.q.inv.armor - e.armor, part: h.part, head: h.part === 'head', wall: h.walls > 0,
        x: h.x, y: h.y, z: h.z, dir: dirs[h.pellet], smoke: throughSmoke(o, h, this.s.grenades.smokes) });
    }
  }

  // ---------------------------------------------------------------- Messer

  // Messerhieb. target = Spieler oder null
  slash(p, { heavy, fast, target, part = 'chest', back = false }) {
    const s = this.s, w = WEAPONS.cutter;
    if (!p.alive || !s.match.fighting || s.time - p.lastSlash < (60 / w.rpm) * 0.7) return;
    p.lastSlash = s.time; p.shieldUntil = 0;
    let hit = null;
    if (target && target.alive && this.mayHurt(p, target)) {
      const d = Math.hypot(target.x - p.x, target.z - p.z);
      if (d < w.range + 1.4 && Math.abs(target.y - p.y) < 2.2) hit = target;
    }
    s.broadcast({ m: 'slash', id: p.id, heavy: !!heavy, hit: !!hit }, p.peer);
    s.noise(p.x, p.y, p.z, HEAR.slash, 'slash', p);
    if (!hit) return;
    const behind = back && isBackstab(yawTo(p, hit), hit.yaw);
    const r = knifeDamage({ heavy, fast, back: behind, armor: hit.inv.armor });
    const dir = { x: hit.x - p.x, y: 0, z: hit.z - p.z }, l = Math.hypot(dir.x, dir.z) || 1;
    dir.x /= l; dir.z /= l;
    this.hurt(hit, { by: p, weapon: 'cutter', dmg: r.hp, armorLoss: r.armor, part, x: hit.x - dir.x * 0.2, y: hit.y + 1.2, z: hit.z - dir.z * 0.2, dir });
  }

  // ---------------------------------------------------------------- Schaden

  // Darf p dem Spieler q schaden?
  mayHurt(p, q) { return !p || p === q || p.team !== q.team || this.s.options.friendlyFire; }

  // Explosion mit Flächenschaden. through: wirkt auch durch Wände (Sprengsatz)
  blast({ weapon, x, y, z, by, through = false }) {
    const s = this.s, w = WEAPONS[weapon], c = { x, y: y + 0.15, z };
    for (const q of [...s.players]) {
      if (!q.alive || !this.mayHurt(by, q)) continue;
      const mid = { x: q.x, y: q.y + (q.eye - q.y) * 0.6, z: q.z };
      const dist = Math.hypot(mid.x - x, mid.y - y, mid.z - z);
      if (dist > w.radius) continue;
      // Splitter brauchen freie Bahn zu Kopf, Körper oder Beinen
      if (!through && !(s.vision.line(c, mid) || s.vision.line(c, { x: q.x, y: q.eye, z: q.z }) || s.vision.line(c, { x: q.x, y: q.y + 0.3, z: q.z }))) continue;
      const r = blastDamage(weapon, dist, q.inv.armor);
      if (r.hp <= 0) continue;
      const l = Math.hypot(q.x - x, q.z - z) || 1;
      this.hurt(q, { by, weapon, dmg: r.hp, armorLoss: r.armor, part: 'chest', x: q.x, y: mid.y, z: q.z, dir: { x: (q.x - x) / l, y: 0.2, z: (q.z - z) / l } });
    }
  }

  // Einem Spieler Schaden zufügen. by = Verursacher oder null (Unfall)
  hurt(q, { by = null, weapon, dmg, armorLoss = 0, part = 'chest', head = false, wall = false, smoke = false, x, y, z, dir }) {
    const s = this.s, t = s.time;
    if (!q.alive || !s.match.fighting || t < q.shieldUntil) return;
    if (by && by !== q && by.team === q.team) { dmg = Math.floor(dmg * DAMAGE.teamFactor); armorLoss *= DAMAGE.teamFactor; }
    dmg = Math.min(q.hp, Math.floor(dmg));
    if (dmg <= 0) return;
    q.hp -= dmg;
    q.inv.armor = Math.max(0, q.inv.armor - armorLoss);
    if (q.inv.armor <= 0) { q.inv.armor = 0; q.inv.helmet = false; }
    q.slowUntil = t + DAMAGE.slowTime;
    if (by && by !== q && by.team !== q.team) {
      q.damageBy.set(by.id, (q.damageBy.get(by.id) || 0) + dmg);
      by.roundDamage += dmg;
    }
    const d = dir || { x: 0, y: -1, z: 0 };
    s.broadcast({ m: 'hurt', id: q.id, by: by ? by.id : null, w: weapon, dmg, hp: q.hp, part, armor: Math.ceil(q.inv.armor), helmet: q.inv.helmet, p: packPos({ x: x ?? q.x, y: y ?? q.y + 1, z: z ?? q.z }), d: packDir(d) });
    s.stats?.damage(by, q, weapon, dmg);
    if (q.hp <= 0) this.kill(q, { by, weapon, part, head, wall, smoke, dir: d });
    else if (q.bot) s.bots.hurt(q, by, d);
  }

  // twin: Nummer des Zwillings, wenn einer von ihnen es war (Easteregg)
  kill(q, { by = null, weapon, part = 'chest', head = false, wall = false, smoke = false, dir = { x: 0, y: 0, z: 0 }, twin }) {
    const s = this.s, t = s.time, round = s.match.mode === 'bomb' && s.match.phase !== 'warmup';
    if (!q.alive) return;
    q.alive = false; q.hp = 0; q.d++; q.respawnAt = t + RULES.dmRespawn;
    if (q.use) s.stopUse(q);
    const killer = by && by !== q ? by : null, mate = killer && killer.team === q.team;
    if (killer) {
      if (mate) { killer.k--; if (round) killer.money = addMoney(killer.money, RULES.teamKillPenalty); }
      else { killer.k++; killer.roundKills++; if (round) killer.money = addMoney(killer.money, killReward(weapon)); }
      if (s.match.mode === 'dm' && !mate && s.match.phase === 'live') { s.match.score[killer.team]++; s.scoreDirty = true; }
      if (round) s.sendMoney(killer);
    } else if (by === q) q.k--;
    // Vorlage: wer außer dem Schützen den größten Schaden gemacht hat
    let assist = null, most = DAMAGE.assistFrom - 1;
    for (const [id, dmg] of q.damageBy) { const p = s.byId.get(id); if (p && p !== killer && p.team !== q.team && dmg > most) { most = dmg; assist = p; } }
    if (assist) assist.a++;
    const blind = !!killer && (killer.bot ? t < killer.blindUntil : !!(killer.flags & FLAG.BLIND));
    const names = { [q.id]: q.name }, teams = { [q.id]: q.team };
    for (const p of [killer, assist]) if (p) { names[p.id] = p.name; teams[p.id] = p.team; }
    s.broadcast({ m: 'kill', victim: q.id, attacker: killer ? killer.id : by === q ? q.id : null, assist: assist ? assist.id : null, weapon, head, wall, smoke, blind, part,
      p: packPos(q), d: [dir.x, dir.z], names, teams, twin });
    s.stats?.kill(killer, q, weapon, { head, wall });
    s.dropAll(q);
    s.rosterDirty = true;
    s.bots.playerDied(q, killer);
  }

  // Unfall: 'crush' = von der Anlage erfasst, 'fall' = Sturz
  accident(q, weapon, dmg = 1000) {
    if (!q.alive || !this.s.match.fighting) return;
    if (weapon === 'crush') this.s.broadcast({ m: 'crush', id: q.id, p: packPos(q) });
    this.hurt(q, { by: null, weapon, dmg, part: weapon === 'fall' ? 'legs' : 'chest', x: q.x, y: q.y + 0.8, z: q.z });
  }
}
