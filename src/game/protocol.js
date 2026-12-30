// Nachrichten zwischen Client und Server, dazu das Prüfen und Säubern von allem, was von außen kommt.
//
// Jede Nachricht ist ein kleines Objekt mit dem Feld "m" (Art der Nachricht). Dazu kommen die Bewegungsdaten
// aller Spieler, die als kompakte Binärpakete laufen (engine/net/codec.js).
//
// Client -> Server
//   hello   { name, v }                     erster Gruß nach dem Verbinden
//   team    { team: 'a'|'d'|'auto' }
//   ready   { n, t }                        Einstieg Nummer n übernommen, ab Zeit t gelten neue Positionen
//   fire    { uid, w, t, o, d:[…], h:[…] }  Schuss: Ursprung, Richtungen, gemeldete Treffer
//   slash   { heavy, fast, id, part, back } Messerhieb, id = getroffener Spieler oder null
//   select  { w }                           Waffe in der Hand
//   reload  { uid, phase }                  start, magin, shell, end, cancel
//   throw   { gid, w, t, o, v }             Granate: Ursprung und Geschwindigkeit
//   use     { on }                          Legen oder Entschärfen beginnen und abbrechen
//   pickup  { id }                          Waffe mit E aufheben
//   drop    { w }                           Waffe ablegen
//   buy     { item }
//   crush   { mover }                       von der Anlage erfasst
//   fall    { speed }                       harter Aufprall
//   blind   { amount, time }                eigene Blendung, damit Bots und Abschussliste davon wissen
//   chat    { text, team }
//   ping    { p: [x,y,z] }                  Stelle auf der Karte zeigen, nur das eigene Team sieht sie
//   admin   { t, … }                        nur vom Host
//
// Server -> Client
//   welcome, full, bye, roster, phase, spawn, inv, shot, slash, select, reload, throw, bounce, explode, effectend,
//   hurt, kill, bomb, drop, dropmove, dropgone, pickup, buy, chat, ping, notice, spotted, joined, left
//   twins   { l: [[x, y, z, yaw, Haltung, Spruch], …] }   Lage der Zwillinge (Easteregg), leer = es gibt sie nicht
//   puff    { p: [x,y,z] }                  ein Zwilling wurde getroffen, ein paar Daunen fliegen
import { WEAPONS } from '../core/weapons.js';
import { FLOW } from './tuning.js';

export const PROTOCOL = 3;      // erhöhen, wenn sich Nachrichten oder die Map ändern. Alte Seiten werden dann abgewiesen.

// ------------------------------------------------------------------ Texte säubern

// Steuerzeichen, unsichtbare Zeichen und Umkehrzeichen (Schreibrichtung) entfernen
const HIDDEN = /[\u0000-\u001f\u007f-\u009f\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180b-\u180f\u200b-\u200f\u2028-\u202e\u2060-\u206f\u3164\ufe00-\ufe0f\ufeff\uffa0\ufff9-\uffff]/g;
export function cleanText(value, max) {
  if (typeof value !== 'string') return '';
  const text = value.slice(0, max * 8).normalize('NFC').replace(HIDDEN, '').replace(/\s+/g, ' ').trim();
  // [...text] zählt echte Zeichen, damit ein Emoji nicht in der Mitte zerschnitten wird
  return [...text].slice(0, max).join('').trim();
}
export function cleanName(value, taken = []) {
  let name = cleanText(value, FLOW.maxNameLength).replace(/[<>]/g, '').trim() || 'Gast';
  const used = new Set(taken.map((n) => n.toLowerCase()));
  if (!used.has(name.toLowerCase())) return name;
  // Name schon vergeben: Zahl anhängen
  for (let i = 2; ; i++) {
    const tail = ' ' + i, next = [...name].slice(0, FLOW.maxNameLength - tail.length).join('').trimEnd() + tail;
    if (!used.has(next.toLowerCase())) return next;
  }
}
export const cleanChat = (value) => cleanText(value, FLOW.maxChatLength);

// ------------------------------------------------------------------ Zahlen prüfen

export const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
export const num = (v, min, max, fallback = min) => (isNum(v) ? Math.min(max, Math.max(min, v)) : fallback);
// [x, y, z] -> { x, y, z } oder null
export function vec(a) {
  return Array.isArray(a) && a.length === 3 && isNum(a[0]) && isNum(a[1]) && isNum(a[2]) ? { x: a[0], y: a[1], z: a[2] } : null;
}
// Richtung mit Länge 1 oder null
export function dirVec(a) {
  const d = vec(a); if (!d) return null;
  const l = Math.hypot(d.x, d.y, d.z);
  if (l < 0.5 || l > 1.5) return null;
  d.x /= l; d.y /= l; d.z /= l;
  return d;
}

const round = (v, k) => Math.round(v * k) / k;
export const packPos = (p) => [round(p.x, 1000), round(p.y, 1000), round(p.z, 1000)];
export const packDir = (d) => [round(d.x, 100000), round(d.y, 100000), round(d.z, 100000)];

// ------------------------------------------------------------------ Schussmeldung prüfen

// Bringt eine Schussmeldung in feste Form. Liefert null, wenn etwas nicht stimmen kann.
export function readFire(msg) {
  const w = WEAPONS[msg.w];
  if (!w || !w.mag || !isNum(msg.uid) || !isNum(msg.t)) return null;
  const o = vec(msg.o);
  if (!o || !Array.isArray(msg.d) || msg.d.length !== (w.pellets || 1)) return null;
  const dirs = msg.d.map(dirVec);
  if (dirs.includes(null)) return null;
  const hits = [];
  // Höchstens so viele Treffer wie Kugeln mal drei (eine Kugel kann mehrere Figuren durchschlagen)
  if (Array.isArray(msg.h)) for (const h of msg.h.slice(0, dirs.length * 3)) {
    if (!Array.isArray(h) || h.length !== 4) return null;
    const [id, part, dist, pellet] = h;
    if (!isNum(id) || typeof part !== 'string' || !isNum(dist) || !dirs[pellet]) return null;
    hits.push({ id, part, dist, pellet });
  }
  return { weapon: msg.w, uid: msg.uid, t: msg.t, o, dirs, hits };
}

export function readThrow(msg) {
  const w = WEAPONS[msg.w], o = vec(msg.o), v = vec(msg.v);
  if (!w || w.cls !== 'grenade' || !o || !v || !isNum(msg.gid)) return null;
  if (Math.hypot(v.x, v.y, v.z) > 40) return null;
  return { weapon: msg.w, gid: msg.gid, o, v, t: isNum(msg.t) ? msg.t : null };
}

// Prüft den Takt einer Waffe. Etwas Spielraum bleibt, weil Nachrichten gebündelt ankommen können.
export class RateGuard {
  constructor() { this.credit = 0; this.last = -99; this.id = null; }
  // Darf jetzt noch ein Schuss angenommen werden?
  allow(id, t) {
    const perSecond = WEAPONS[id].rpm / 60, most = 2 + perSecond * 0.35;
    if (this.id !== id) { this.id = id; this.credit = most; }
    this.credit = Math.min(most, this.credit + Math.max(0, t - this.last) * perSecond * 1.1);
    this.last = t;
    if (this.credit < 1) return false;
    this.credit -= 1;
    return true;
  }
}
