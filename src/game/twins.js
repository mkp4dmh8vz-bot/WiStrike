// Easteregg: Lennart und Christian Schlingelbach, zwei Zwillinge, die irgendwo in der Halle schlafen.
// Wer einen von ihnen trifft, wird von beiden verfolgt, bis er stirbt. Sie laufen nur, solange ihr Opfer wegschaut.
//
// Das normale Spiel merkt davon nichts: Die zwei sind keine Spieler, haben keine Kollision, Kugeln fliegen durch sie hindurch
// und Bots beachten sie nicht. Geht hier etwas schief, schalten sie sich ab (siehe safe) und das Spiel läuft weiter.
import { FLAG, TWINS } from '../core/const.js';
import { WEAPONS } from '../core/weapons.js';
import { rng, dirFrom, fovV, yawTo, lerp, clamp, TAU } from '../core/mathx.js';
import { rayPlayer, rayCapsule } from '../core/hitbox.js';
import { inAnyBox } from './bomb.js';
import { packPos } from './protocol.js';
import { Talk, lineOf } from './twins-text.js';

const { sleep: SLEEP, up: UP, hunt: HUNT, still: STILL } = TWINS;
const SEND = 0.1;              // Abstand der Lagemeldungen, solange einer läuft (s)
const LOOK = 0.06;             // so oft wird geprüft, ob das Opfer hinschaut (s)
const HOLD = 0.35;             // so lange zögern sie noch, nachdem es weggeschaut hat (s)
const TOUCH = 0.85;            // näher als das: erwischt (m)
const LENGTH = 1.65;           // im Liegen: von den Füßen bis zum Kopf (m)
const EARSHOT = 18;            // nur wenn jemand so nah ist, reden sie (m)

export class Twins {
  constructor(server) {
    this.s = server; this.on = !!server.nav; this.near = server.options.twins === 'nah';
    this.rand = rng(Date.now() % 1e9); this.talker = new Talk(this.rand);
    this.bad = new Set();                                    // Kennungen derer, die gerade gejagt werden
    this.sendAt = 0; this.dirty = false; this.free = true; this.lives = new Map();
    this.list = TWINS.names.map((name, i) => ({
      i, name, x: 0, y: 0, z: 0, yaw: 0, state: SLEEP, say: -1, placed: false,
      mode: 'sleep',                                         // sleep, wait (steht bis "until", dann "next"), hunt, bed (sucht einen Schlafplatz)
      until: 0, next: '', bed: null, sayAt: 0, stirAt: 0, moveAt: 0, lookAt: 0, stillUntil: 0, goAt: 0, ouchAt: 0, turn: i === 0,
      path: null, k: 0, askAt: 0, goal: { x: 0, y: 0, z: 0 }, from: { x: 0, y: 0, z: 0, d: 1 },
    }));
  }

  // Ein Fehler im Easteregg darf nie das Spiel anhalten
  safe(f) {
    if (!this.on) return;
    try { f(); } catch (e) { this.on = false; this.s.broadcast({ m: 'twins', l: [] }); console.warn('[zwillinge] abgeschaltet', e); }
  }

  // ---------------------------------------------------------------- Das ruft der Server auf

  update(t, dt) { this.safe(() => this.step(t, dt)); }
  scatter() { this.safe(() => { if (!this.bad.size) for (const w of this.list) this.place(w); }); }      // neue Runde, neue Schlafplätze
  // Schuss eines Menschen: Ursprung o, Richtungen dirs
  shot(p, { weapon, o, dirs }) {
    this.safe(() => {
      for (const w of this.list) for (const d of dirs) {
        const k = this.ray(w, o, d);
        if (k < 0 || this.s.combat.clearWay(o, d, k, weapon).power <= 0) continue;
        this.hit(w, p, { x: o.x + d.x * k, y: o.y + d.y * k, z: o.z + d.z * k });
        break;
      }
    });
  }
  slash(p) {
    this.safe(() => {
      const o = { x: p.x, y: p.eye, z: p.z }, d = dirFrom(p.yaw, p.pitch), reach = WEAPONS.cutter.range + 0.5;
      for (const w of this.list) {
        const q = this.body(w).find((b) => { const l = Math.hypot(b.x - o.x, b.y - o.y, b.z - o.z); return l < reach && ((b.x - o.x) * d.x + (b.y - o.y) * d.y + (b.z - o.z) * d.z) / l > 0.55 && this.s.vision.line(o, b); });
        if (q) this.hit(w, p, q);
      }
    });
  }
  // Explosion oder Feuer
  blast(at, by, radius) {
    this.safe(() => {
      const o = { x: at.x, y: at.y + 0.3, z: at.z };
      for (const w of this.list) for (const q of this.body(w)) if (Math.hypot(q.x - o.x, q.y - o.y, q.z - o.z) < radius && this.s.vision.line(o, q)) { this.hit(w, by, q); break; }
    });
  }
  // Lage für die Mitspieler: [x, y, z, yaw, Haltung, Nummer des Spruchs]
  pack() { return this.on ? this.list.map((w) => [r2(w.x), r2(w.y), r2(w.z), r2(w.yaw), w.state, w.say]) : []; }

  // ---------------------------------------------------------------- Ablauf

  step(t, dt) {
    if (!this.list[0].placed) this.scatter();
    for (const id of this.bad) if (!this.s.byId.get(id)?.alive) this.bad.delete(id);      // Übeltäter tot oder weg: erledigt
    if (this.near) this.lieNear();
    let moving = false; this.free = true;
    for (const w of this.list) {
      if (w.mode === 'sleep') this.dream(w, t);
      else if (w.mode === 'wait') { if (t >= w.until) this.goOn(w, t); }
      else if (w.mode === 'hunt') this.hunt(w, t, dt);
      else if (this.walk(w, w.bed, t, dt)) { Object.assign(w, { x: w.bed.x, z: w.bed.z, y: w.bed.y }); this.rest(w, t); }
      this.chat(w, t);
      moving ||= w.state === HUNT;
    }
    if (this.dirty || (moving && t >= this.sendAt)) { this.dirty = false; this.sendAt = t + SEND; this.s.broadcast({ m: 'twins', l: this.pack() }); }
  }

  // Schlafend: ab und zu aufstehen, etwas sagen und wieder umfallen, wenn jemand in der Nähe ist
  dream(w, t) {
    if (t >= w.stirAt) {
      const near = this.company(w, 12);
      w.stirAt = t + (near ? 15 + this.rand() * 25 : 1);
      if (near && this.rand() < 0.45) { this.wait(w, t, 6.5, 'rest'); this.say(w, t, this.rand() < 0.5 ? 'fact' : 'ask'); return; }
    }
    // Ohne Runden (Aufwärmen, Warmspielen) ziehen sie um, sobald niemand in der Nähe ist
    if (t >= w.moveAt) { w.moveAt = t + 60 + this.rand() * 60; if (this.s.match.relaxed && !this.near && !this.company(w, 25)) this.place(w); }
  }

  goOn(w, t) {
    if (this.bad.size) { w.mode = 'hunt'; w.path = null; w.askAt = 0; w.stillUntil = 0; this.pose(w, HUNT); }
    else if (w.next === 'sleep') this.lie(w, t);
    else this.rest(w, t);
  }

  hunt(w, t, dt) {
    const s = this.s, p = this.prey(w);
    if (!p) { this.wait(w, t, 2.2, 'rest'); this.say(w, t, 'lost'); return; }
    if (!s.match.fighting) { this.pose(w, UP); return; }                                  // Kaufphase und Spielende: Pause
    if (Math.hypot(p.x - w.x, p.z - w.z) < TOUCH && Math.abs(p.y - w.y) < 1.2 && t >= p.shieldUntil) { this.grab(w, p, t); return; }
    if (t >= w.lookAt) { w.lookAt = t + LOOK; if (this.seenBy(p, w, t)) w.stillUntil = t + HOLD; }
    if (t < w.stillUntil) {
      if (w.state !== STILL) { w.yaw = yawTo(w, p); this.pose(w, STILL); if (t > w.sayAt - 2 && this.rand() < 0.6) this.say(w, t, 'seen'); }
      return;
    }
    this.pose(w, HUNT);
    if (!this.behind(w, p)) this.walk(w, p, t, dt);
  }
  // Läuft der Bruder direkt vor mir demselben Opfer nach? Dann Abstand halten, sonst stecken sie ineinander.
  behind(w, p) {
    const o = this.list[1 - w.i], gap = (q) => Math.hypot(p.x - q.x, p.z - q.z);
    return o.mode === 'hunt' && Math.hypot(o.x - w.x, o.y - w.y, o.z - w.z) < 0.9 && (gap(o) < gap(w) || (gap(o) === gap(w) && w.i > 0));
  }
  // Den nächsten Übeltäter nehmen
  prey(w) {
    let best = null, d = Infinity;
    for (const id of this.bad) { const p = this.s.byId.get(id), k = Math.hypot(p.x - w.x, (p.y - w.y) * 3, p.z - w.z); if (k < d) { d = k; best = p; } }
    return best;
  }

  grab(w, p, t) {
    const l = Math.hypot(p.x - w.x, p.z - w.z) || 1;
    this.bad.delete(p.id);
    this.wait(w, t, 3, 'rest'); this.say(w, t, 'got');
    this.s.combat.kill(p, { by: null, weapon: 'zwilling', twin: w.i, dir: { x: (p.x - w.x) / l, y: 0, z: (p.z - w.z) / l } });
    this.s.notice(p, `${w.name} hat dich totgequatscht`, 'schlecht', 4);
  }

  // Getroffen: Beide wachen auf und jagen den Übeltäter. Bots sind ihnen egal.
  hit(w, p, at) {
    const s = this.s, t = s.time;
    if (!p?.human || !p.alive || !s.match.fighting) return;
    if (t >= w.ouchAt) s.broadcast({ m: 'puff', p: packPos(at) });
    if (!this.bad.has(p.id)) { this.bad.add(p.id); s.notice(p, `${w.name} ist wach. Dreh ihm nicht den Rücken zu!`, 'schlecht', 5); }
    for (const q of this.list) {
      if (q.mode === 'hunt' || (q.mode === 'wait' && q.next === 'hunt')) { if (q === w && t >= w.ouchAt && q.mode === 'hunt') this.say(q, t, 'ouch'); }
      else { q.yaw = yawTo(q, p); this.wait(q, t, q === w ? 1.6 : 2.4, 'hunt'); if (q === w) this.say(q, t, 'wake'); else this.say(q, t, 'brother', q.i); }
    }
    w.ouchAt = t + 1.5;
  }

  // ---------------------------------------------------------------- Haltung und Worte

  pose(w, state) { if (w.state === state) return; w.state = state; w.goAt = this.s.time; this.dirty = true; }
  wait(w, t, time, next) { w.mode = 'wait'; w.until = t + time; w.next = next; w.path = null; this.pose(w, UP); }
  lie(w, t) { w.mode = 'sleep'; w.stirAt = t + 15 + this.rand() * 25; w.moveAt = t + 60 + this.rand() * 60; w.sayAt = Math.min(w.sayAt, t + 1.5); this.pose(w, SLEEP); }
  say(w, t, kind, i) { w.say = i == null ? this.talker.next(kind) : lineOf(kind, i); w.sayAt = t + (kind === 'zzz' ? 3.5 : 5.5); this.dirty = true; }
  chat(w, t) {
    if (t < w.sayAt) return;
    if (!this.company(w, EARSHOT, true)) { w.sayAt = t + 0.7; if (w.say >= 0) { w.say = -1; this.dirty = true; } return; }
    w.turn = !w.turn;
    const wise = this.rand() < 0.5 ? 'fact' : 'ask';
    if (w.mode === 'sleep') this.say(w, t, w.turn ? 'zzz' : this.rand() < 0.2 ? 'sleep' : wise);
    else if (w.state === STILL && this.rand() < 0.3) this.say(w, t, 'seen');
    else this.say(w, t, wise);
  }
  // Ist ein Mensch in der Nähe? watchers: Tote schauen anderen zu, dann zählt jeder Lebende
  company(w, range, watchers = false) {
    const all = watchers && this.s.players.some((p) => p.human && p.team && !p.alive);
    return this.s.players.some((p) => p.alive && (p.human || all) && Math.hypot(p.x - w.x, p.z - w.z) < range);
  }

  // ---------------------------------------------------------------- Sehen und Treffen

  // Hat der Spieler p den Zwilling w im Bild? Blickfeld des Spielers, dazu freie Sicht auf Kopf, Brust oder Knie.
  seenBy(p, w, t) {
    if (t < p.blindUntil) return false;
    const x = w.x - p.x, y = w.y + 1 - p.eye, z = w.z - p.z, sy = Math.sin(p.yaw), cy = Math.cos(p.yaw), sp = Math.sin(p.pitch), cp = Math.cos(p.pitch);
    const ahead = -x * sy - z * cy, side = x * cy - z * sy, deep = ahead * cp + y * sp, up = y * cp - ahead * sp;
    const zoom = p.flags & FLAG.SCOPED ? WEAPONS[p.weapon]?.zoom?.[0] : 0, k = Math.tan((fovV(zoom || 100) * Math.PI) / 360);      // 100 Grad: weitestes Sichtfeld in den Einstellungen
    if (deep < 0.05 || Math.abs(side) > deep * k * 1.78 + 0.3 || Math.abs(up) > deep * k + 0.9) return false;
    return !!this.s.vision.spot({ x: p.x, y: p.eye, z: p.z }, { x: w.x, y: w.y, z: w.z, crouch: 0 });
  }
  ray(w, o, d) {
    if (w.state !== SLEEP) return rayPlayer(o, d, { x: w.x, y: w.y, z: w.z, yaw: w.yaw, pitch: 0, crouch: 0 })?.dist ?? -1;
    const [a, , b] = this.body(w);
    return rayCapsule(o, d, a, b, 0.27);
  }
  // Drei Punkte des Körpers: Füße, Mitte, Kopf
  body(w) {
    if (w.state !== SLEEP) return [0.2, 1, 1.65].map((h) => ({ x: w.x, y: w.y + h, z: w.z }));
    return [0, 0.5, 1].map((k) => ({ x: w.x + Math.sin(w.yaw) * LENGTH * k, y: w.y + 0.24, z: w.z + Math.cos(w.yaw) * LENGTH * k }));
  }

  // ---------------------------------------------------------------- Wege

  // Auf dem Wegnetz ein Stück weitergehen. Liefert true, wenn das Ziel erreicht ist.
  walk(w, to, t, dt) {
    const g = w.goal, bots = this.s.bots;
    // Neuer Weg, wenn sich das Ziel bewegt hat: höchstens eine Suche je Takt, die Bots gehen vor, und weit weg seltener
    if (t >= w.askAt && this.free && !(bots.list.length && bots.pathBudget <= 0) && (!w.path || Math.hypot(to.x - g.x, (to.y - g.y) * 2, to.z - g.z) > 0.6)) {
      this.free = false;
      w.path = this.s.nav.path(w, to); w.k = 0; w.askAt = t + (w.path ? clamp(Math.hypot(to.x - w.x, to.z - w.z) / 12, 0.6, 3) : 1.5);
      g.x = to.x; g.y = to.y; g.z = to.z; this.leg(w);
    }
    const way = lerp(...TWINS.speed, clamp((t - w.goAt) / 2, 0, 1)) * dt;      // sie kommen erst langsam in Gang
    let left = way;
    while (left > 0) {
      const q = w.path?.[w.k]; if (!q) return !!w.path;
      const dx = q.x - w.x, dz = q.z - w.z, d = Math.hypot(dx, dz);
      if (d > 0.05) w.yaw = yawTo(w, q);
      if (d <= left) { w.x = q.x; w.y = q.y; w.z = q.z; left -= d; w.k++; this.leg(w); continue; }
      w.x += (dx / d) * left; w.z += (dz / d) * left;
      // Höhe: am Boden entlang, über Kanten in einem kleinen Bogen
      const f = w.from, u = clamp(1 - (d - left) / f.d, 0, 1), y = f.y + (q.y - f.y) * u;
      if (q.jump || q.drop) w.y = y + 1.6 * u * (1 - u);
      else { const gr = this.s.world.ground(w.x, w.y + 0.5, w.z, 1.2, 'solid'); w.y = gr && gr.moverId < 0 ? gr.y : y; }
      left = 0;
    }
    return false;
  }
  leg(w) { const q = w.path?.[w.k], f = w.from; f.x = w.x; f.y = w.y; f.z = w.z; f.d = q ? Math.hypot(q.x - w.x, q.z - w.z) || 1 : 1; }

  // Hinlegen, wo er steht. Ist dort kein Platz, sucht er sich eine Stelle in der Nähe.
  rest(w, t) {
    const yaw = this.room(w);
    if (yaw !== null) { w.yaw = yaw; this.wait(w, t, 2.6, 'sleep'); this.say(w, t, 'doze'); return; }
    w.bed = this.bedNear(w); w.path = null; w.askAt = 0;
    if (w.bed) { w.mode = 'bed'; this.pose(w, HUNT); } else this.place(w);
  }
  bedNear(w) {
    for (const r of [0.8, 1.6, 2.4, 3.6, 5, 7, 10]) for (let i = 0; i < 8; i++) {
      const a = (i * TAU) / 8, q = this.s.nav.nearest({ x: w.x + Math.cos(a) * r, y: w.y, z: w.z + Math.sin(a) * r });
      if (q && Math.abs(q.y - w.y) < 0.6 && this.room(q) !== null && this.s.nav.path(w, q)) return q;
    }
    return null;
  }
  // In welche Richtung kann man hier liegen? Liefert den Winkel oder null.
  room(p) {
    const turn = this.rand() * TAU;
    for (let i = 0; i < 8; i++) { const yaw = r2(((turn + (i * TAU) / 8) % TAU) - Math.PI); if (this.flat(p, yaw)) return yaw; }
    return null;
  }
  // Liegt der Körper überall eben, frei, abseits der Fahrwege und nicht auf dem Bruder?
  flat(p, yaw) {
    const { nav, world } = this.s, sx = Math.sin(yaw), cz = Math.cos(yaw), o = this.list.find((w) => w !== p && w.placed && (w.mode === 'sleep' || (w.mode === 'wait' && w.next === 'sleep')) && Math.hypot(w.x - p.x, w.z - p.z) < 5);
    const taken = o ? [0, 0.5, 1].map((k) => [o.x + Math.sin(o.yaw) * LENGTH * k, o.z + Math.cos(o.yaw) * LENGTH * k]) : [];
    for (let d = -0.15; d < 2; d += 0.34) {
      const x = p.x + sx * d, z = p.z + cz * d, n = nav.nearestNode({ x, y: p.y, z }, 0.6);
      if (n < 0 || nav.kind[n] !== 0 || Math.abs(nav.y[n] / 100 - p.y) > 0.08) return false;
      if (taken.some(([a, b]) => Math.hypot(a - x, b - z) < 0.9)) return false;
      const g = world.ground(x, p.y + 0.3, z, 0.6, 'solid');
      if (!g || Math.abs(g.y - p.y) > 0.05 || g.moverId >= 0 || g.conveyor) return false;
      if (world.overlapBox([x - 0.36, p.y + 0.08, z - 0.36], [x + 0.36, p.y + 0.75, z + 0.36])) return false;
    }
    return true;
  }

  // Irgendwo in der Halle schlafen legen, nicht im Einstieg der Teams und nicht direkt nebeneinander
  place(w) {
    const { map, nav } = this.s;
    for (let i = 0; i < 400; i++) {
      const q = nav.randomPoint(this.rand);
      if (this.list.some((o) => o !== w && o.placed && Math.hypot(o.x - q.x, o.z - q.z) < 12)) continue;
      if (inAnyBox(q, map.buyZones.a) || inAnyBox(q, map.buyZones.d)) continue;
      if (Object.values(map.spawns).some((l) => l.some((k) => Math.hypot(k.x - q.x, k.z - q.z) < 2.5))) continue;
      const yaw = this.room(q);
      if (yaw !== null) return this.put(w, q, yaw);
    }
    throw new Error('kein Schlafplatz gefunden');
  }
  put(w, q, yaw) {
    const t = this.s.time;
    Object.assign(w, { x: q.x, y: q.y, z: q.z, yaw, placed: true, mode: 'sleep', state: SLEEP, say: -1, sayAt: t, stirAt: t + 4, moveAt: t + 60 + this.rand() * 60, path: null });
    this.dirty = true;
  }
  // Zum Ausprobieren (?zwillinge in der Adresse): Nach jedem Einstieg liegen beide ein paar Meter vor dem Spieler
  lieNear() {
    const p = this.s.players.find((q) => q.human && q.alive && !q.waiting);
    if (!p || this.bad.size || this.lives.get(p.id) === p.life) return;
    this.lives.set(p.id, p.life);
    const eye = { x: p.x, y: p.eye, z: p.z };
    for (const w of this.list) {
      const taken = this.list[0];
      search: for (let r = 3.5; r < 12; r += 0.5) for (const a of [0, 0.25, -0.25, 0.5, -0.5, 0.8, -0.8]) {
        const q = this.s.nav.nearest({ x: p.x - Math.sin(p.yaw + a) * r, y: p.y, z: p.z - Math.cos(p.yaw + a) * r });
        if (!q || Math.abs(q.y - p.y) > 1 || (w !== taken && Math.hypot(q.x - taken.x, q.z - taken.z) < 2.4) || !this.s.vision.line(eye, { x: q.x, y: q.y + 0.4, z: q.z })) continue;
        const yaw = this.room(q);
        if (yaw !== null) { this.put(w, q, yaw); break search; }
      }
    }
  }
}

const r2 = (v) => Math.round(v * 100) / 100;
