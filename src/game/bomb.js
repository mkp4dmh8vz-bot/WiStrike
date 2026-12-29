// Der Sprengsatz: tragen, verlieren, legen, ticken, entschärfen, explodieren.
import { RULES } from '../core/const.js';
import { WEAPONS } from '../core/weapons.js';
import { addMoney } from './rules.js';
import { packPos } from './protocol.js';
import { HEAR } from './tuning.js';

// Abstand zwischen zwei Pieptönen: am Anfang 1 s, kurz vor der Explosion 0,12 s
export const beepGap = (left, total = RULES.bombTime) => Math.max(0.12, 0.1 + 0.9 * Math.pow(Math.max(0, left / total), 1.15));

const inBox = (p, b) => p.x >= b.min[0] && p.x <= b.max[0] && p.z >= b.min[2] && p.z <= b.max[2] && p.y >= b.min[1] - 0.3 && p.y <= b.max[1];
// Auf welchem Bombenplatz steht der Punkt? 'A', 'B' oder null
export function siteAt(map, p) {
  for (const s of map.sites) for (const b of s.boxes) if (inBox(p, b)) return s.id;
  return null;
}
export const inAnyBox = (p, boxes) => boxes.some((b) => inBox(p, b));

export class Bomb {
  constructor(server) { this.s = server; this.reset(); }

  reset() {
    this.state = 'none'; this.carrier = null; this.site = null; this.x = 0; this.y = 0; this.z = 0;
    this.mover = -1; this.rx = 0; this.ry = 0; this.rz = 0;
    this.explodeAt = 0; this.beepAt = 0; this.item = null; this.lastSafe = null; this.lastDrop = null;
  }
  get left() { return this.state === 'planted' ? Math.max(0, this.explodeAt - this.s.time) : 0; }

  info() {
    return { state: this.state, id: this.carrier, site: this.site, p: this.mover >= 0 ? packPos({ x: this.rx, y: this.ry, z: this.rz }) : packPos(this), mover: this.mover,
      until: this.explodeAt || null };
  }
  tell(what, player = null) { this.s.broadcast({ m: 'bomb', what, by: player ? player.id : null, ...this.info() }); }

  // ---------------------------------------------------------------- Tragen

  // Neue Runde: ein zufälliger Angreifer bekommt sie
  newRound() {
    this.reset();
    const team = this.s.players.filter((p) => p.team === 'a' && p.alive);
    if (!team.length || this.s.match.mode !== 'bomb') return;
    const p = team[Math.floor(Math.random() * team.length)];
    this.taken(p, true);
    this.s.sendInventory(p);
    this.s.notice(p, 'Du trägst den Sprengsatz', 'bombe', 4);
  }
  taken(p, quiet = false) {
    this.item = null; this.state = 'carried'; this.carrier = p.id; p.inv[5] = true;
    this.lastSafe = { x: p.x, y: p.y, z: p.z };
    this.tell('pickup', p);
    this.s.rosterDirty = true;
    if (!quiet) this.s.teamNotice('a', `${p.name} hat den Sprengsatz`, 'bombe', 2.5, p.id);
    if (!quiet && p.human) this.s.notice(p, 'Du hast den Sprengsatz', 'bombe', 3);
  }
  drop(p, v) {
    if (!p.inv[5]) return;
    p.inv[5] = false; this.carrier = null; this.state = 'dropped';
    this.item = this.s.drops.add('bomb', { x: p.x, y: p.y + 0.9, z: p.z }, v || { x: 0, y: 1, z: 0 }, { by: p });
    this.x = p.x; this.y = p.y; this.z = p.z;
    this.tell('drop', p);
    this.s.rosterDirty = true;
    this.s.teamNotice('a', 'Der Sprengsatz liegt am Boden', 'bombe', 3);
  }

  // ---------------------------------------------------------------- Legen

  canPlant(p) {
    return p.alive && p.inv[5] && this.s.match.phase === 'live' && !!siteAt(this.s.map, p) && (p.bot ? p.motor.onGround : true);
  }
  planted(p) {
    const s = this.s;
    p.inv[5] = false; this.state = 'planted'; this.carrier = null; this.site = siteAt(s.map, p);
    // Die Bombe liegt vor den Füßen auf dem Boden. Steht der Spieler auf einem bewegten Teil, fährt sie mit.
    const g = s.world.ground(p.x, p.y + 0.4, p.z, 1.5);
    this.x = p.x; this.y = (g ? g.y : p.y); this.z = p.z;
    this.mover = g && (g.moverId ?? -1) >= 0 ? g.moverId : -1;
    if (this.mover >= 0) { const m = s.world.mover(this.mover); this.rx = this.x - m.x; this.ry = this.y - m.y; this.rz = this.z - m.z; }
    this.explodeAt = s.time + RULES.bombTime; this.beepAt = s.time + 1;
    p.money = addMoney(p.money, RULES.planterBonus);
    s.match.bombPlanted(p);
    this.tell('planted', p);
    s.sendInventory(p);
    s.notice(null, `Sprengsatz auf Platz ${this.site} gelegt, ${RULES.bombTime} Sekunden bis zur Explosion`, 'bombe', 4);
    s.bots.bombPlanted(this);
    s.rosterDirty = true;
  }

  // ---------------------------------------------------------------- Entschärfen

  near(p) { return Math.hypot(p.x - this.x, p.z - this.z) < RULES.useRange && Math.abs(p.y - this.y) < 1.4; }
  canDefuse(p) { return p.alive && p.team === 'd' && this.state === 'planted' && this.s.match.phase === 'planted' && this.near(p); }
  defused(p) {
    this.state = 'defused';
    p.money = addMoney(p.money, RULES.defuserBonus);
    this.s.match.hero = p.id;
    this.tell('defused', p);
    this.s.notice(null, `${p.name} hat den Sprengsatz entschärft`, 'gut', 4);
  }

  // ---------------------------------------------------------------- Jeder Takt

  update(t) {
    const s = this.s;
    if (this.state === 'carried') {
      const p = s.byId.get(this.carrier);
      if (p) { this.x = p.x; this.y = p.y; this.z = p.z; if (p.flags & 2 && p.mover < 0) this.lastSafe = { x: p.x, y: p.y, z: p.z }; }
    } else if (this.state === 'dropped' && this.item) { this.x = this.item.x; this.y = this.item.y; this.z = this.item.z; }
    else if (this.state === 'planted') {
      if (this.mover >= 0) { const m = s.world.mover(this.mover); this.x = m.x + this.rx; this.y = m.y + this.ry; this.z = m.z + this.rz; }
      if (t >= this.beepAt) { this.beepAt = t + beepGap(this.explodeAt - t); s.noise(this.x, this.y, this.z, HEAR.bomb, 'bomb', null); }
      if (t >= this.explodeAt) this.explode();
      else this.warn(t);
    }
  }
  // Wer kurz vor Schluss noch im gefährlichen Umkreis steht, bekommt eine Warnung
  warn(t) {
    if (this.explodeAt - t > 6 || this.warned === this.explodeAt) return;
    this.warned = this.explodeAt;
    for (const p of this.s.players) {
      if (p.human && p.alive && Math.hypot(p.x - this.x, p.z - this.z) < WEAPONS.bomb.radius * 0.65) this.s.notice(p, 'Du stehst zu nah am Sprengsatz, weg hier', 'bombe', 3);
    }
  }
  explode() {
    this.state = 'exploded';
    const s = this.s, planter = s.byId.get(s.match.hero);
    this.tell('explode');
    s.combat.blast({ weapon: 'bomb', x: this.x, y: this.y + 0.4, z: this.z, by: null, through: true });
    s.notice(null, 'Der Sprengsatz ist explodiert', 'bombe', 4);
    s.bots.noiseAt?.(this.x, this.y, this.z, 200, 'nade', planter);
  }
}
