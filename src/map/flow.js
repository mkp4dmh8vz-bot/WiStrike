// Fahrpläne der Anlage. Alles ist eine reine Funktion der Zeit t, damit alle Rechner dasselbe Bild sehen.
import { makeTrack } from '../core/track.js';

const mod = (a, n) => ((a % n) + n) % n;

// Fahrplan mit festem Takt: Die letzte Haltezeit wird gestreckt, bis eine Runde genau "period" dauert.
// stops: [{ x, y, z, wait }]. Ergebnis: at(t, out) und stops[i].arrive / stops[i].depart (Zeit im Takt).
export function timetable(stops, opts, period, phase = 0) {
  const list = stops.map((s) => ({ ...s, wait: s.wait ?? 1 }));
  const first = makeTrack(list, opts);
  const rest = period - first.duration;
  if (rest < 0) throw new Error(`Takt ${period} s ist zu kurz, nötig sind ${first.duration.toFixed(1)} s`);
  list[list.length - 1].wait += rest;
  const track = makeTrack(list, opts);
  const waits = track.segments.filter((s) => s.d === 0);
  return {
    period, phase,
    stops: list.map((s, i) => ({ ...s, arrive: mod(waits[i].t0 + phase, period), depart: mod(waits[i].t1 + phase, period) })),
    at: (t, out) => track.at(mod(t - phase, period), out),
  };
}

// Reise einer Palette über mehrere Stationen: stehen, fahren, mitfahren, verschwinden.
// Alle Zeiten sind Taktzeiten, die Reise darf über das Taktende hinauslaufen.
export function journey(period) {
  const legs = [];
  let now = 0, start = 0, pos = [0, 0, 0], hidden = false;
  const add = (t1, fn) => { if (t1 > now + 1e-9) legs.push({ t0: now, t1, fn, hidden }); now = Math.max(now, t1); };
  const still = () => { const p = pos; return (u, t, o) => { o.x = p[0]; o.y = p[1]; o.z = p[2]; }; };
  // Taktzeit in die Zeitrechnung dieser Reise umrechnen (nächstes Mal nach "jetzt")
  const next = (tt) => now + mod(tt - now, period);
  const j = {
    begin(t, p) { now = start = t; pos = p; return j; },
    get now() { return now; },
    get pos() { return pos; },
    waitUntil(tt) { add(next(tt), still()); return j; },          // bis zur Taktzeit stehen
    wait(d) { add(now + d, still()); return j; },
    go(points, opts) {                                            // Strecke abfahren, an jedem Punkt kurz halten
      const pts = [{ x: pos[0], y: pos[1], z: pos[2], stop: true }, ...points.map((p) => ({ x: p[0], y: p[1], z: p[2], wait: p[3] ?? 0, stop: true }))];
      const last = pts[pts.length - 1];
      const tr = makeTrack(pts, { ...opts, loop: false });
      add(now + tr.duration, (u, t, o) => { tr.at(u, o); });
      pos = [last.x, last.y, last.z];
      return j;
    },
    slide(d, p) {                                                 // weich in d Sekunden verschieben
      const a = pos, b = p;
      add(now + d, (u, t, o) => {
        const k = Math.min(u / d, 1), s = k * k * (3 - 2 * k);
        o.x = a[0] + (b[0] - a[0]) * s; o.y = a[1] + (b[1] - a[1]) * s; o.z = a[2] + (b[2] - a[2]) * s;
      });
      pos = b;
      return j;
    },
    ride(carrier, tt, off) {                                      // auf einem Fahrzeug mitfahren
      const end = next(tt);
      add(end, (u, t, o) => { carrier(t, o); o.x += off[0]; o.y += off[1]; o.z += off[2]; });
      const o = carrier(end, {});
      pos = [o.x + off[0], o.y + off[1], o.z + off[2]];
      return j;
    },
    place(p) { pos = p; return j; },                              // unsichtbar versetzen
    hide() { hidden = true; return j; },
    show() { hidden = false; return j; },
    build() {
      if (now - start > period + 1e-6) throw new Error(`Reise dauert ${(now - start).toFixed(1)} s, Takt ist ${period} s`);
      add(start + period, still());
      return (t, o) => {
        const u = start + mod(t - start, period);
        let lo = 0, hi = legs.length - 1;
        while (lo < hi) { const m = (lo + hi) >> 1; if (u >= legs[m].t1) lo = m + 1; else hi = m; }
        const l = legs[lo];
        o.hidden = l.hidden;
        l.fn(u - l.t0, t, o);
        return o;
      };
    },
  };
  return j;
}

// Ablauf der Teleskopgabel an einem Halt von 4 s: ausfahren, anheben, einziehen.
// Ergebnis -1..1: 0 = eingezogen, 1 = ganz ausgefahren.
export const FORK_WAIT = 4;
export function forkPhase(u) {
  if (u <= 0.2 || u >= 3.8) return 0;
  const s = (k) => { k = Math.min(Math.max(k, 0), 1); return k * k * (3 - 2 * k); };
  if (u < 1.7) return s((u - 0.2) / 1.5);
  if (u < 2.3) return 1;
  return 1 - s((u - 2.3) / 1.5);
}
