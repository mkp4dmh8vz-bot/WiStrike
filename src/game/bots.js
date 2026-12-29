// Verwaltung der Bots: Teams auffüllen, Geräusche verteilen, jeden Takt alle handeln lassen.
import { WEAPONS } from '../core/weapons.js';
import { rayPlayer } from '../core/hitbox.js';
import { dirFrom, yawTo } from '../core/mathx.js';
import { createMotor } from '../engine/motor.js';
import { Hands } from './hands.js';
import { Brain } from './bot-brain.js';
import { Dangers } from './bot-walk.js';
import { TeamPlan } from './bot-team.js';
import { teamBudget, shoppingList } from './bot-buy.js';
import { throwOrigin, throwVelocity } from './flight.js';
import { halfLength } from './rules.js';
import { isBackstab } from './damage.js';
import { BOT_LEVELS, BOT_NAMES } from './tuning.js';

export class BotManager {
  constructor(server) {
    this.s = server; this.list = []; this.pathBudget = 1; this.hung = [];
    this.teams = { a: new TeamPlan(server, 'a'), d: new TeamPlan(server, 'd') };
    this.dangers = new Dangers(server.world);
  }
  get level() { return BOT_LEVELS[this.s.options.botLevel]; }

  // ---------------------------------------------------------------- Auffüllen

  // Beide Teams auf die eingestellte Größe bringen. Menschen haben Vorrang.
  fill() {
    const s = this.s, want = s.options.bots;
    for (const team of ['a', 'd']) {
      let humans = 0; const bots = [];
      for (const p of s.players) if (p.team === team) { if (p.bot) bots.push(p); else humans++; }
      const need = Math.max(0, want - humans);
      while (bots.length > need) this.removeOne(bots);
      while (bots.length < need) bots.push(this.add(team));
    }
  }
  add(team) {
    const s = this.s, used = new Set(s.players.map((p) => p.name)), free = BOT_NAMES.filter((n) => !used.has(n));
    const p = s.addPlayer({ name: free[Math.floor(Math.random() * free.length)] || 'Bot', bot: true });
    p.team = team; p.respawnAt = 0;
    p.motor = createMotor({ x: 0, y: -50, z: 0 }, 0);
    p.hands = new Hands({ inv: p.inv, emit: (kind, d) => this.onHands(p, kind, d), seed: p.id * 7919 + Math.floor(Math.random() * 1e6) });
    p.brain = new Brain(s, p);
    this.list.push(p);
    s.broadcast({ m: 'joined', id: p.id, name: p.name, bot: true });
    return p;
  }
  removeOne(bots) {
    // Zuerst einen, der gerade tot ist, sonst einen ohne Bombe
    const p = bots.find((q) => !q.alive) || bots.find((q) => !q.inv[5]) || bots[0];
    bots.splice(bots.indexOf(p), 1); this.list.splice(this.list.indexOf(p), 1);
    this.s.removePlayer(p);
  }
  // Ein Mensch kommt ins Team: ein Bot geht. In der laufenden Runde nur, wenn einer schon tot ist.
  makeRoom(team) {
    const s = this.s, bots = this.list.filter((p) => p.team === team), all = s.players.filter((p) => p.team === team).length;
    if (!bots.length || all <= Math.max(1, s.options.bots)) return;
    if (s.match.inRound && s.match.mode === 'bomb' && !bots.some((p) => !p.alive)) return;
    this.removeOne(bots);
  }

  // ---------------------------------------------------------------- Meldungen vom Server

  spawned(p) {
    const s = this.s;
    p.motor = createMotor({ x: p.x, y: p.y, z: p.z }, p.yaw);
    p.hands.inv = p.inv; p.hands.reset(s.time); p.brain.reset();
    if (s.match.relaxed) {
      // Warmspielen: jeder nimmt eine zufällige Waffe
      const guns = Object.values(WEAPONS).filter((w) => w.slot === 1 && (!w.team || w.team === p.team)).map((w) => w.id);
      p.brain.shop = [guns[Math.floor(Math.random() * guns.length)], 'vesthelm']; p.brain.shopAt = s.time + 0.2;
    }
  }
  newRound() {
    const s = this.s, m = s.match, goal = s.options.roundsToWin;
    for (const team of ['a', 'd']) {
      this.teams[team].newRound();
      const mates = s.players.filter((p) => p.team === team);
      const last = m.round === halfLength(goal) || Math.max(m.score.a, m.score.d) === goal - 1;
      const budget = teamBudget(mates.map((p) => p.money), { round: m.round, half: halfLength(goal), lastChance: last });
      for (const p of mates) if (p.bot) { p.brain.shop = shoppingList(p, budget); p.brain.shopAt = s.time + 0.5 + Math.random() * 3; }
      s.stats?.budget?.(team, budget);
    }
  }
  roundStarted() {}
  roundEnded() { for (const t of ['a', 'd']) this.teams[t].roundEnded(this.s.match.winner); }
  sidesSwitched() { this.teams.a.lastWin = this.teams.d.lastWin = null; }
  bombPlanted(b) { for (const t of ['a', 'd']) this.teams[t].posts.clear(); this.teams.d.contact(b.x, b.y, b.z, this.s.time); }
  playerDied(q, killer) {
    if (!q.team) return;
    this.teams[q.team].contact(q.x, q.y, q.z, this.s.time);
    if (q.bot) q.brain.target = null;
  }
  hurt(q, by, dir) { q.brain.hurtBy(by, dir, this.s.time); }
  blinded(q) { q.brain.target = null; }

  noise(x, y, z, range, kind, by) {
    const t = this.s.time, k = this.level.hearing;
    for (const p of this.list) {
      if (!p.alive || p === by || (by && by.team === p.team)) continue;
      const d = Math.hypot(p.x - x, p.y - y, p.z - z);
      if (d < range * k) p.brain.hear(x, y, z, kind, t);
    }
  }

  // Was die Hände eines Bots tun
  onHands(p, kind, d) {
    const s = this.s;
    if (!p.alive) return;
    if (kind === 'draw') { p.weapon = d.weapon; s.broadcast({ m: 'select', id: p.id, w: d.weapon }); }
    else if (kind === 'fire') { p.shieldUntil = 0; p.brain.fired(s.time); s.combat.shot(p, d); }
    else if (kind === 'reload') { if (d.phase === 'start' || d.phase === 'cancel') s.broadcast({ m: 'reload', id: p.id, w: d.weapon, phase: d.phase, shells: d.shells || 0 }); if (d.phase === 'start') s.noise(p.x, p.y, p.z, 9, 'reload', p); }
    else if (kind === 'slash') this.slash(p, d);
    else if (kind === 'throw') { const eye = { x: p.x, y: p.eye, z: p.z }; s.grenades.throw(p, d.weapon, s.grenades.newGid(p), throwOrigin(s.world, eye, p.yaw, p.pitch), throwVelocity(p.yaw, p.pitch, d.power, p.motor)); }
  }
  slash(p, d) {
    const s = this.s, o = { x: p.x, y: p.eye, z: p.z }, dir = {};
    let hit = null;
    for (const [a, b] of [[0, 0], [0.12, 0], [-0.12, 0], [0, -0.2]]) {
      dirFrom(p.yaw + a, p.pitch + b, dir);
      for (const q of s.players) if (!hit && q.alive && q.team !== p.team && rayPlayer(o, dir, q, WEAPONS.cutter.range)) hit = q;
    }
    s.combat.slash(p, { heavy: d.heavy, fast: d.fast, target: hit, back: !!hit && isBackstab(yawTo(p, hit), hit.yaw) });
  }

  // ---------------------------------------------------------------- Jeder Takt

  update(t, dt) {
    const s = this.s;
    if (!this.list.length) return;
    this.pathBudget = 1;
    this.dangers.update(t);
    this.teams.a.update(t); this.teams.d.update(t);
    for (const p of this.list) if (p.alive) p.brain.act(t, dt);
    s.world.setTime(t);
  }
}
