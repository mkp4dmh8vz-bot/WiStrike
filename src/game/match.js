// Ablauf einer Partie: Aufwärmen, Kaufphase, Runde, Rundenende, Seitenwechsel, Spielende.
// Entscheidet über Sieg und Geld. Die Regeln selbst stehen in rules.js.
import { RULES, TEAM } from '../core/const.js';
import { startInventory, refill } from './inventory.js';
import { roundResult, roundIncome, isSideSwitch, addMoney, pickMvp, otherTeam } from './rules.js';
import { FLOW } from './tuning.js';

export class Match {
  constructor(server) {
    this.s = server;
    this.phase = 'warmup'; this.start = server.time; this.until = Infinity;
    this.round = 0; this.score = { a: 0, d: 0 }; this.streak = { a: 0, d: 0 };
    this.winner = null; this.reason = null; this.mvp = null;
    this.planted = false; this.hero = null;       // Bombe lag in dieser Runde; wer gelegt oder entschärft hat
    this.history = [];                            // Ergebnis jeder Runde, für Statistik und Punkteliste
  }

  get mode() { return this.s.options.mode; }
  // Läuft gerade eine echte Runde, in der man Schaden machen kann?
  get fighting() { return this.phase !== 'freeze' && this.phase !== 'matchend' && this.phase !== 'lobby'; }
  // Freies Kaufen und Wiedereinstieg?
  get relaxed() { return this.phase === 'warmup' || this.mode === 'dm'; }
  get inRound() { return this.phase === 'live' || this.phase === 'planted'; }

  info() {
    return { phase: this.phase, start: this.start, until: Number.isFinite(this.until) ? this.until : null, mode: this.mode, round: this.round,
      roundsToWin: this.s.options.roundsToWin, score: { ...this.score }, winner: this.winner, reason: this.reason, mvp: this.mvp };
  }
  setPhase(phase, seconds) {
    this.phase = phase; this.start = this.s.time;
    this.until = this.s.time + seconds;
    this.s.broadcast({ m: 'phase', ...this.info() });
  }

  // ---------------------------------------------------------------- Beginn

  toWarmup() {
    this.round = 0; this.score = { a: 0, d: 0 }; this.streak = { a: 0, d: 0 }; this.winner = this.reason = this.mvp = null;
    this.s.clearField();
    this.setPhase('warmup', Infinity);
    for (const p of this.s.players) if (p.team) { p.money = RULES.maxMoney; p.inv = startInventory(p.team); this.s.spawn(p); }
    this.s.rosterDirty = true;
  }

  startMatch() {
    const s = this.s;
    this.round = 0; this.score = { a: 0, d: 0 }; this.streak = { a: 0, d: 0 }; this.winner = this.reason = this.mvp = null; this.history = [];
    for (const p of s.players) { p.resetStats(); p.money = RULES.startMoney; p.survived = false; }
    if (this.mode === 'dm') this.startDm(); else this.nextRound();
  }

  startDm() {
    const s = this.s;
    s.clearField(); s.bots.fill();
    this.round = 1;
    this.setPhase('live', RULES.dmTime);
    for (const p of s.players) if (p.team) { p.money = RULES.maxMoney; p.inv = startInventory(p.team); s.spawn(p); }
    s.notice(null, 'Warmspielen: Du steigst nach jedem Tod sofort wieder ein', 'info', 4);
  }

  nextRound() {
    const s = this.s;
    this.round++;
    this.winner = this.reason = this.mvp = null; this.planted = false; this.hero = null;
    const swap = isSideSwitch(this.round, s.options.roundsToWin);
    if (swap) this.switchSides();
    s.clearField();
    s.bots.fill();
    for (const p of s.players) {
      if (!p.team) continue;
      p.inv = p.survived ? refill(p.inv) : startInventory(p.team);
      p.roundKills = 0; p.roundDamage = 0;
    }
    this.setPhase('freeze', RULES.freezeTime);
    for (const team of ['a', 'd']) s.spawnTeam(team);
    for (const p of s.players) p.survived = false;
    s.bomb.newRound();
    s.bots.newRound();
    if (swap) s.notice(null, 'Seitenwechsel', 'info', 4);
    else if (this.score.a === s.options.roundsToWin - 1 || this.score.d === s.options.roundsToWin - 1) s.notice(null, 'Matchball: Diese Runde kann das Spiel entscheiden', 'info', 4);
    s.rosterDirty = true;
  }

  // Alle wechseln die Seite. Die Punkte gehören den Leuten, also wandern sie mit.
  switchSides() {
    for (const p of this.s.players) {
      if (!p.team) continue;
      p.team = otherTeam(p.team); p.money = RULES.startMoney; p.survived = false;
    }
    this.score = { a: this.score.d, d: this.score.a };
    this.streak = { a: 0, d: 0 };
    this.s.bots.sidesSwitched();
  }

  // ---------------------------------------------------------------- Ende einer Runde

  endRound({ winner, reason }) {
    const s = this.s, loser = otherTeam(winner);
    this.winner = winner; this.reason = reason;
    this.score[winner]++;
    this.streak[winner] = 0; this.streak[loser]++;
    for (const p of s.players) {
      if (!p.team) continue;
      p.money = addMoney(p.money, roundIncome({ team: p.team, winner, reason, lossStreak: this.streak[p.team], planted: this.planted }));
      p.survived = p.alive;
      s.sendInventory(p);
    }
    const best = pickMvp({ players: s.players, winner, reason, hero: this.hero });
    const hero = best && s.byId.get(best.id);
    if (hero) { hero.mvp++; this.mvp = { id: hero.id, name: hero.name, why: best.why }; }
    this.history.push({ round: this.round, winner, reason, time: s.time - this.liveStart, planted: this.planted });
    s.rosterDirty = true;
    this.setPhase('end', RULES.endTime);
    s.bots.roundEnded();
  }

  endMatch() {
    const { a, d } = this.score;
    this.winner = a === d ? null : a > d ? 'a' : 'd';
    this.setPhase('matchend', FLOW.matchEndTime);
    const text = !this.winner ? 'Unentschieden' : `${TEAM[this.winner].name} ${this.winner === 'a' ? 'gewinnen' : 'gewinnt'} das Spiel ${Math.max(a, d)} zu ${Math.min(a, d)}`;
    this.s.notice(null, text, 'info', 8);
  }

  // Wird vom Sprengsatz gemeldet
  bombPlanted(player) {
    this.planted = true; this.hero = player.id;
    this.setPhase('planted', RULES.bombTime);
  }

  // ---------------------------------------------------------------- Jeder Takt

  update(t) {
    const s = this.s;
    const count = { a: 0, d: 0 }, alive = { a: 0, d: 0 };
    let humans = 0;
    for (const p of s.players) {
      if (!p.team) continue;
      count[p.team]++; if (p.alive) alive[p.team]++;
      if (p.human) humans++;
    }
    const occupied = count.a > 0 && count.d > 0 && (humans > 0 || s.options.autoStart);

    if (this.phase === 'warmup') {
      this.respawns(t);
      if (humans > 0 || s.options.autoStart) s.bots.fill();
      if (!occupied) { if (this.until !== Infinity) this.setPhase('warmup', Infinity); return; }
      if (this.until === Infinity) this.setPhase('warmup', FLOW.warmupDelay);
      else if (t >= this.until) this.startMatch();
      return;
    }
    // Eine Seite ist leer (alle weg, keine Bots): zurück zum Aufwärmen
    if (!occupied && this.phase !== 'matchend') { this.toWarmup(); s.notice(null, 'Zu wenig Spieler, es geht zurück zum Aufwärmen', 'info', 4); return; }

    if (this.mode === 'dm' && this.phase === 'live') {
      this.respawns(t);
      if (t >= this.until) this.endMatch();
      return;
    }
    switch (this.phase) {
      case 'freeze':
        if (t >= this.until) { this.liveStart = t; this.setPhase('live', RULES.roundTime); s.bots.roundStarted(); }
        break;
      case 'live':
      case 'planted': {
        const b = s.bomb;
        const r = roundResult({ aliveA: alive.a, aliveD: alive.d, planted: this.phase === 'planted',
          defused: b.state === 'defused', exploded: b.state === 'exploded', timeUp: this.phase === 'live' && t >= this.until });
        if (r) this.endRound(r);
        break;
      }
      case 'end':
        if (t >= this.until) { if (Math.max(this.score.a, this.score.d) >= s.options.roundsToWin) this.endMatch(); else this.nextRound(); }
        break;
      case 'matchend':
        if (t >= this.until) { s.bots.fill(); this.toWarmup(); }
        break;
    }
  }

  // Wiedereinstieg beim Aufwärmen und Warmspielen
  respawns(t) {
    for (const p of this.s.players) {
      if (!p.team || p.alive || t < p.respawnAt) continue;
      p.money = RULES.maxMoney;
      p.inv = p.wish ? this.s.wishInventory(p) : startInventory(p.team);
      this.s.spawn(p);
    }
  }
}
