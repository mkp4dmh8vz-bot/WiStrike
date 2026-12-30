// Taktik eines Bot-Teams: Wer geht wohin? Die einzelnen Bots fragen hier nach ihrem Ziel.
import { RULES } from '../core/const.js';
import { siteAt } from './bomb.js';

const pick = (list) => list[Math.floor(Math.random() * list.length)];
const dist2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const mean = (list) => ({ x: list.reduce((s, p) => s + p.x, 0) / list.length, y: list[0].y, z: list.reduce((s, p) => s + p.z, 0) / list.length });

export class TeamPlan {
  constructor(server, team) { this.s = server; this.team = team; this.contacts = []; this.site = 'A'; this.stage = 'sammeln'; this.posts = new Map(); this.next = 0; this.wins = {}; }

  // ---------------------------------------------------------------- Karte auswerten (einmal, beim ersten Bedarf)

  // Wege beider Teams zu beiden Plätzen. Daraus entstehen Sammelpunkte und Blickrichtungen.
  static study(server) {
    if (server.routes) return server.routes;
    const nav = server.nav, map = server.map, routes = { a: {}, d: {} };
    for (const team of ['a', 'd']) for (const site of map.sites) {
      const list = routes[team][site.id] = [], from = nav?.nearest(mean(map.spawns[team])), to = nav?.nearest(centerOf(site));
      if (!from || !to) continue;
      const blocked = [];
      for (let n = 0; n < 3; n++) {
        const path = nav.path(from, to, blocked.length ? { avoid: blocked } : undefined);
        if (!path || path.length < 2) break;
        const pts = spread([from, ...path], 1.5);
        if (list.some((r) => overlap(r, pts) > 0.75)) break;
        list.push(pts);
        const mid = pts[Math.floor(pts.length * 0.6)];              // beim nächsten Mal einen anderen Weg suchen
        blocked.push({ x: mid.x, y: mid.y, z: mid.z, r: 5 });
      }
    }
    // Haltepunkte: aus den Map-Daten, sonst selbst rund um den Platz gesucht
    server.holds = { a: {}, d: {} };
    for (const team of ['a', 'd']) for (const site of map.sites) {
      const list = (map.botHints?.hold?.[team] || []).filter((h) => h.site === site.id).map((h) => ({ ...h }));
      const c = centerOf(site);
      for (let n = 0; nav && list.length < 7 && n < 60; n++) {
        const a = Math.random() * 6.28, r = 3 + Math.random() * 9, q = nav.nearest({ x: c.x + Math.cos(a) * r, y: c.y, z: c.z + Math.sin(a) * r });
        if (q && dist2(q, c) < 14 && !list.some((h) => dist2(h, q) < 2)) list.push({ x: q.x, y: q.y, z: q.z, yaw: null, site: site.id });
      }
      server.holds[team][site.id] = list;
    }
    return (server.routes = routes);
  }
  // Wohin schaut man an diesem Ort? Zu den entferntesten sichtbaren Punkten der gegnerischen Wege.
  watchPoints(h, site) {
    if (h.watch) return h.watch;
    const s = this.s, eye = { x: h.x, y: h.y + 1.6, z: h.z }, out = [], foe = this.team === 'a' ? 'd' : 'a';
    for (const route of s.routes?.[foe]?.[site] || []) {
      let best = null;
      for (const q of route) { const e = { x: q.x, y: q.y + 1.4, z: q.z }, d = dist2(q, h); if (d > 3 && d < 45 && s.vision.line(eye, e)) { best = e; break; } }
      if (best && !out.some((o) => dist2(o, best) < 3)) out.push(best);
    }
    if (h.yaw != null) out.unshift({ x: h.x - Math.sin(h.yaw) * 10, y: h.y + 1.5, z: h.z - Math.cos(h.yaw) * 10 });
    if (!out.length) { const c = centerOf(s.map.sites.find((k) => k.id === site) || s.map.sites[0]); out.push({ x: c.x, y: c.y + 1.4, z: c.z }); }
    return (h.watch = out);
  }

  // ---------------------------------------------------------------- Runde

  bots() { return this.s.bots.list.filter((p) => p.team === this.team && p.alive); }

  newRound() {
    TeamPlan.study(this.s);
    this.contacts.length = 0; this.posts.clear(); this.stage = 'sammeln'; this.patience = 22 + Math.random() * 22; this.plantSpot = null; this.moveAt = 0;
    const ids = this.s.map.sites.map((x) => x.id);
    // Angreifer: meist dahin, wo es zuletzt geklappt hat, oft aber auch woanders
    this.site = this.lastWin && Math.random() < 0.45 ? this.lastWin : pick(ids);
    // Verteidiger: auf die Plätze verteilen, der letzte steht zufällig
    const list = this.s.bots.list.filter((p) => p.team === this.team).sort(() => Math.random() - 0.5);
    list.forEach((p, i) => { p.brain.site = i < ids.length * 2 ? ids[i % ids.length] : pick(ids); p.brain.route = Math.random(); });
  }
  roundEnded(winner) { if (winner === this.team && this.s.match.planted) this.lastWin = this.s.bomb.site || this.site; else if (winner !== this.team) this.lastWin = null; }

  // Ein Gegner wurde gesehen oder jemand ist gefallen: Das Team weiß es kurz darauf
  contact(x, y, z, t, id = 0) {
    const c = this.contacts.find((k) => (id && k.id === id) || (!id && Math.hypot(k.x - x, k.z - z) < 6));
    if (c) { c.x = x; c.y = y; c.z = z; c.t = t; } else { this.contacts.push({ x, y, z, t, id }); if (this.contacts.length > 12) this.contacts.shift(); }
  }
  recent(t, age = 6) { return this.contacts.filter((c) => t - c.t < age); }

  update(t) {
    if (t < this.next) return;
    this.next = t + 0.4;
    const s = this.s, m = s.match;
    if (m.mode === 'dm' || m.phase === 'warmup' || !s.routes) return;
    if (this.team === 'a') this.attack(t, m); else this.defend(t, m);
  }

  // ---------------------------------------------------------------- Angriff

  attack(t, m) {
    const s = this.s, bots = this.bots(), b = s.bomb, live = t - m.start;
    if (m.phase === 'planted') { this.stage = 'bewachen'; this.site = b.site; return; }
    if (m.phase !== 'live') return;
    // Trägt ein Mensch die Bombe und ist schon nah an einem Platz, richtet sich das Team nach ihm
    const carrier = s.byId.get(b.carrier);
    if (carrier?.human) for (const k of s.map.sites) if (dist2(carrier, centerOf(k)) < 16) this.site = k.id;
    if (this.stage === 'sammeln') {
      const near = bots.filter((p) => p.brain.atPost).length, hot = this.recent(t, 3).length > 0;
      if ((bots.length && near >= Math.ceil(bots.length * 0.7) && live > 6) || live > this.patience || m.until - t < 60 || (hot && live > 10)) this.stage = 'angriff';
    }
  }
  // Sammelpunkt: rund 18 m vor dem Platz, auf einem der Wege
  gatherPoint(brain) {
    const s = this.s, routes = s.routes.a[this.site]; if (!routes?.length) return null;
    const route = routes[Math.floor((brain.route || 0) * Math.min(2, routes.length))] || routes[0], c = centerOf(s.map.sites.find((k) => k.id === this.site));
    let i = route.length - 1; while (i > 0 && dist2(route[i], c) < 19) i--;
    return this.offBelt(route[Math.max(0, i - (brain.p.id % 4))], brain.p.id);
  }
  // Liegt der Punkt auf einem laufenden Band, einen festen Platz daneben nehmen
  offBelt(q, seed = 0) {
    const s = this.s, moving = (p) => !!s.world.ground(p.x, p.y + 0.3, p.z, 1)?.conveyor;
    if (!s.nav || !moving(q)) return q;
    for (let n = 0; n < 24; n++) {
      const a = (n + seed) * 2.4, r = 1.6 + n * 0.12, p = s.nav.nearest({ x: q.x + Math.cos(a) * r, y: q.y, z: q.z + Math.sin(a) * r });
      if (p && Math.abs(p.y - q.y) < 1 && dist2(p, q) < 5 && !moving(p)) return p;
    }
    return q;
  }
  plantPoint() {
    if (this.plantSpot?.site === this.site) return this.plantSpot;
    const s = this.s, site = s.map.sites.find((k) => k.id === this.site), box = pick(site.boxes);
    for (let n = 0; n < 40; n++) {
      const q = s.nav?.nearest({ x: box.min[0] + 0.8 + Math.random() * (box.max[0] - box.min[0] - 1.6), y: box.min[1] + 0.1, z: box.min[2] + 0.8 + Math.random() * (box.max[2] - box.min[2] - 1.6) });
      if (!q || siteAt(s.map, q) !== this.site) continue;
      const g = s.world.ground(q.x, q.y + 0.3, q.z, 1);
      if (!g || g.conveyor || g.moverId >= 0) continue;            // auf Band oder Palette lässt sich nicht in Ruhe legen
      return (this.plantSpot = { x: q.x, y: q.y, z: q.z, site: this.site });
    }
    const c = centerOf(site);
    return (this.plantSpot = { ...c, site: this.site });
  }

  // ---------------------------------------------------------------- Verteidigung

  defend(t, m) {
    const s = this.s, bots = this.bots();
    if (m.phase === 'planted') { for (const p of bots) p.brain.site = s.bomb.site; this.stage = 'zurück'; return; }
    if (m.phase !== 'live') return;
    // Wo ist mehr los? Dorthin rückt die Hälfte der anderen Seite nach.
    const heat = {};
    for (const k of s.map.sites) heat[k.id] = this.recent(t, 7).filter((c) => dist2(c, centerOf(k)) < 26).length;
    const hot = s.map.sites.map((k) => k.id).sort((x, y) => heat[y] - heat[x])[0];
    if (heat[hot] < 2 && !(heat[hot] === 1 && bots.length <= 3)) return;
    const away = bots.filter((p) => p.brain.site !== hot), here = bots.length - away.length;
    if (away.length > 1 || (away.length && here < 2)) { const p = away.sort((x, y) => dist2(x, centerOf(s.map.sites.find((k) => k.id === hot))) - dist2(y, centerOf(s.map.sites.find((k) => k.id === hot))))[0]; p.brain.site = hot; this.posts.delete(p.id); }
  }

  // Haltepunkt für einen Bot, jeder bekommt einen eigenen
  post(p, site, t) {
    let h = this.posts.get(p.id);
    if (h && h.site === site && t < h.until) return h;
    const used = new Set([...this.posts].filter(([id]) => id !== p.id && this.s.byId.get(id)?.alive).map(([, x]) => x.src));
    const list = (this.s.holds?.[this.team]?.[site] || []).filter((x) => !used.has(x) && x !== h?.src);
    if (!list.length) return h || null;
    // Lieber nahe Punkte, mit etwas Zufall
    const src = list.map((x) => [x, dist2(x, p) * 0.4 + Math.random() * 14]).sort((a, b) => a[1] - b[1])[0][0];
    h = { x: src.x, y: src.y, z: src.z, site, src, until: t + 24 + Math.random() * 26, watch: this.watchPoints(src, site) };
    this.posts.set(p.id, h);
    return h;
  }

  // ---------------------------------------------------------------- Ziel eines Bots: { x, y, z, art, watch? }

  goal(brain, t) {
    const s = this.s, m = s.match, b = s.bomb, p = brain.p;
    if (m.mode === 'dm' || m.phase === 'warmup') return this.roam(brain, t);
    if (!s.routes) return null;
    if (this.team === 'a') {
      if (b.state === 'dropped') {
        // Der Nächste holt die Bombe, die anderen sichern ab
        const near = this.bots().sort((x, y) => dist2(x, b) - dist2(y, b))[0];
        if (near === p) return { x: b.x, y: b.y, z: b.z, art: 'holen' };
      }
      if (m.phase === 'planted') { const h = this.post(p, b.site, t); return h && { ...h, art: 'halten' }; }
      if (p.inv[5] && this.stage === 'angriff') return { ...this.plantPoint(), art: 'legen' };
      if (this.stage === 'angriff') { const h = this.post(p, this.site, t); return h && { ...h, art: 'halten' }; }
      const g = this.gatherPoint(brain);
      return g && { x: g.x, y: g.y, z: g.z, art: 'sammeln' };
    }
    if (m.phase === 'planted') {
      const left = b.explodeAt - t, need = p.inv.kit ? RULES.defuseTimeKit : RULES.defuseTime;
      const near = this.bots().sort((x, y) => dist2(x, b) - dist2(y, b))[0];
      if (left < need + 0.3 && !p.use) return { ...s.map.spawns.d[p.id % s.map.spawns.d.length], art: 'fliehen' };
      if (near === p || p.use) return { x: b.x, y: b.y, z: b.z, art: 'entschärfen' };
      const h = this.post(p, b.site, t); return h && { ...h, art: 'halten' };
    }
    const h = this.post(p, brain.site || this.site, t);
    return h && { ...h, art: 'halten' };
  }
  // Warmspielen: zum letzten Kontakt oder an einen zufälligen Ort
  roam(brain, t) {
    if (brain.roamTo && t < brain.roamUntil && brain.walk.left > 2) return brain.roamTo;
    const s = this.s, c = this.recent(t, 8), foes = s.players.filter((q) => q.alive && q.team && q.team !== this.team);
    const at = c.length && Math.random() < 0.6 ? pick(c) : foes.length && Math.random() < 0.5 ? pick(foes) : pick(s.map.spawns.dm);
    const q = s.nav?.nearest({ x: at.x + Math.random() * 8 - 4, y: at.y, z: at.z + Math.random() * 8 - 4 }) || at;
    brain.roamUntil = t + 25;
    return (brain.roamTo = { x: q.x, y: q.y, z: q.z, art: 'suchen' });
  }
}

export function centerOf(site) { return { x: site.center[0], y: site.center[1], z: site.center[2] }; }
// Weg in gleichmäßige Stücke teilen
function spread(path, step) {
  const out = [];
  for (let i = 0; i + 1 < path.length; i++) {
    const a = path[i], b = path[i + 1], n = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) / step));
    for (let k = 0; k < n; k++) out.push({ x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n, z: a.z + ((b.z - a.z) * k) / n });
  }
  out.push(path.at(-1));
  return out;
}
const overlap = (a, b) => b.filter((p) => a.some((q) => dist2(p, q) < 2.5)).length / b.length;
