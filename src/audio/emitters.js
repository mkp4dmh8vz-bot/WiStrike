// Geräusche der Anlage: Dauergeräusche an festen Orten und an fahrenden Teilen, dazu Einzelklänge beim Anfahren,
// Bremsen und Umsetzen. Nur die lautesten Quellen laufen wirklich.
import { machineFor, KIND, ROOM } from './table.js';
import { distanceGain } from './voices.js';
import { makeTrack } from '../core/track.js';
import { rng, clamp } from '../core/mathx.js';

const MAX_ACTIVE = 9;                  // so viele Maschinen klingen gleichzeitig
const AUTO = ['crane', 'transfer', 'lift', 'pallet'];   // Mover dieser Art klingen auch ohne Eintrag in emitters
const rand = (a, b) => a + Math.random() * (b - a);

export function createEmitters({ ctx, voices, mapData, getWorld }) {
  const items = [];
  const add = (e, def, index) => {
    if (!def) return;
    const p = e.pos || [0, 0, 0], s = e.size || [0, 0, 0];
    const it = { def, gain: Number.isFinite(e.gain) ? e.gain : 1, mover: Number.isInteger(e.mover) ? e.mover : -1, pose: typeof e.pose === 'function' ? e.pose : null,
      c: { x: p[0], y: p[1], z: p[2] }, h: { x: s[0] / 2, y: s[1] / 2, z: s[2] / 2 }, x: p[0], y: p[1], z: p[2],
      speed: 0, lift: 0, was: 0, moving: false, braked: true, idleAt: 0, beepAt: 0, hidden: false, active: false, loops: {}, level: 0, a: {}, b: {},
      next: (def.extra || []).map((q) => ctx.currentTime + rand(0.3, q.every[1])) };
    if (def.run && it.mover < 0 && !it.pose) it.pose = ownRun(it, def.run, index);
    items.push(it);
  };
  const used = new Set();
  (mapData?.emitters || []).forEach((e, i) => { if (e) { if (Number.isInteger(e.mover)) used.add(e.mover); add(e, machineFor(e.kind), i); } });
  (mapData?.movers || []).forEach((m, i) => { if (m && !used.has(m.id ?? i) && AUTO.includes(m.kind)) add({ mover: m.id ?? i }, machineFor(m.kind), i); });

  // Maschine ohne Fahrplan (nur Optik): fährt für das Ohr entlang ihrer größten Ausdehnung zu zufälligen Plätzen
  function ownRun(it, run, index) {
    const r = rng(9173 + index * 131), along = it.h.x >= it.h.z ? 'x' : 'z', points = [];
    for (let i = 0; i < 12; i++) points.push({ x: it.c.x, y: it.c.y + (r() * 2 - 1) * it.h.y * 0.8, z: it.c.z, [along]: it.c[along] + (r() * 2 - 1) * it.h[along] * 0.92, wait: run.wait * (0.6 + r()) });
    const track = makeTrack(points, { speed: run.speed, accel: run.accel });
    return (t, o) => track.at(t, o);
  }

  function locate(it, t, ear) {
    if (it.mover >= 0 || it.pose) {
      const w = getWorld();
      let m = null;
      if (it.mover >= 0) { try { m = w?.mover?.(it.mover) || null; } catch { m = null; } }
      if (m && Number.isFinite(m.vx)) {
        it.x = m.x; it.y = m.y; it.z = m.z; it.hidden = !!m.hidden;
        it.speed = Math.hypot(m.vx, m.vz); it.lift = Math.abs(m.vy || 0);
      } else {
        // Ohne Welt: Geschwindigkeit aus zwei Lagen des Fahrplans
        const pose = it.pose || mapData.movers?.[it.mover]?.pose;
        if (!pose) { it.hidden = true; return; }
        const h = 0.03, p = pose(t, it.a) || it.a, q = pose(t - h, it.b) || it.b;
        const jump = Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) > 1;
        it.x = p.x; it.y = p.y; it.z = p.z; it.hidden = !!p.hidden;
        it.speed = jump ? 0 : Math.hypot(p.x - q.x, p.z - q.z) / h; it.lift = jump ? 0 : Math.abs(p.y - q.y) / h;
      }
    } else {
      // Ausgedehnte Quelle: Der Klang kommt vom nächsten Punkt der Strecke
      it.x = clamp(ear.x, it.c.x - it.h.x, it.c.x + it.h.x);
      it.y = clamp(ear.y, it.c.y - it.h.y, it.c.y + it.h.y);
      it.z = clamp(ear.z, it.c.z - it.h.z, it.c.z + it.h.z);
    }
  }

  const single = (it, name, gain = 1, spread = false) => {
    if (!name) return;
    const q = spread ? { x: it.c.x + rand(-1, 1) * it.h.x, y: it.c.y + rand(-1, 1) * it.h.y, z: it.c.z + rand(-1, 1) * it.h.z } : it;
    voices.play(name, { x: q.x, y: q.y, z: q.z, kind: 'machine', range: it.def.range, gain: gain * it.gain, rate: rand(0.95, 1.05) });
  };

  function loop(it, slot, name, level, rate, move) {
    let v = it.loops[slot];
    if (!name) return;
    if (!v || v.dead) {
      if (level < 0.02) return;
      v = it.loops[slot] = voices.play(name, { x: it.x, y: it.y, z: it.z, kind: 'machine', range: it.def.range, gain: it.gain * (it.def.gain ?? 1), rate, loop: true, fadeIn: 0.3 });
      if (!v) return;
      v.quiet = 0;
    }
    if (move) voices.move(v, it.x, it.y, it.z);
    voices.setLevel(v, level); voices.setRate(v, rate);
    if (level < 0.02) { v.quiet = v.quiet || ctx.currentTime; if (ctx.currentTime - v.quiet > 3) { voices.stop(v, 0.1); it.loops[slot] = null; } } else v.quiet = 0;
  }
  const silence = (it, time = 0.5) => { for (const k of Object.keys(it.loops)) { voices.stop(it.loops[k], time); it.loops[k] = null; } };

  let sortAt = 0, bed = null, bedName = '', gongAt = ctx.currentTime + rand(40, 90), clankAt = ctx.currentTime + rand(6, 14);
  function setBed(room) {
    const name = ROOM[room]?.bed || '';
    if (name === bedName && bed && !bed.dead) return;
    const v = name ? voices.play(name, { bed: true, loop: true, group: 'ambience', gain: ROOM[room].bedGain, fadeIn: 1.0 }) : null;
    if (!v) return;                                  // Datei noch nicht da: altes Grundrauschen behalten
    voices.stop(bed, 1.0);
    bed = v; bedName = name;
  }

  function update(t, dt, ear, room) {
    const now = ctx.currentTime;
    setBed(room);
    if (now >= sortAt) {
      sortAt = now + 0.2;
      for (const it of items) {
        locate(it, t, ear);
        const range = it.def.range || KIND.machine.range;
        it.level = it.hidden ? 0 : distanceGain(KIND.machine, Math.hypot(it.x - ear.x, it.y - ear.y, it.z - ear.z), range) * it.gain * (it.def.gain ?? 1) * (it.active ? 1.3 : 1);
      }
      items.sort((a, b) => b.level - a.level);
      items.forEach((it, i) => { const on = i < MAX_ACTIVE && it.level > 0.006; if (it.active && !on) silence(it); it.active = on; });
    }
    for (const it of items) {
      if (!it.active) continue;
      locate(it, t, ear);
      const d = it.def, moves = it.mover >= 0 || !!it.pose;
      if (d.loop) loop(it, 'loop', d.loop, 1, d.rate || 1, true);
      if (moves) {
        const u = Math.min(1.25, it.speed / (d.top || 1)), h = Math.min(1.25, it.lift / (d.hoistTop || 1));
        if (d.drive) loop(it, 'drive', d.drive, u < 0.02 ? 0 : 0.35 + 0.65 * Math.min(1, u), (0.4 + 0.65 * u) * (d.rate || 1), true);
        if (d.rail) loop(it, 'rail', d.rail, Math.min(1, u) ** 1.2, 0.6 + 0.5 * u, true);
        if (d.hoist) loop(it, 'hoist', d.hoist, h < 0.02 ? 0 : 0.4 + 0.6 * Math.min(1, h), 0.55 + 0.5 * h, true);
        // Anfahren, Bremsen, Stehen
        const s = it.speed + (d.hoist ? it.lift : 0), top = d.top || d.hoistTop || 1;
        if (!it.moving && s > 0.12) { it.moving = true; it.braked = false; it.idleAt = 0; single(it, d.start); }
        else if (it.moving && !it.braked && s < it.was - 0.02 * dt && s < top * 0.4) { it.braked = true; single(it, d.brake); }
        else if (it.moving && s < 0.05) { it.moving = false; single(it, d.stop); if (d.idle) it.idleAt = now + 0.5; }
        if (it.idleAt && now > it.idleAt) { it.idleAt = 0; if (!it.moving) single(it, d.idle); }
        if (d.beep && it.moving && now > it.beepAt) { it.beepAt = now + 1.5; single(it, d.beep, 0.8); }
        it.was = s;
      }
      (d.extra || []).forEach((q, i) => { if (now >= it.next[i]) { it.next[i] = now + rand(q.every[0], q.every[1]); single(it, q.name, q.gain ?? 1, !moves); } });
    }
    // Weit entfernte Klänge der Halle, ohne bestimmte Maschine
    if (now > clankAt) {
      clankAt = now + rand(9, 22);
      const a = rand(0, Math.PI * 2), r = rand(24, 38);
      voices.play('clank_far', { x: ear.x + Math.sin(a) * r, y: 5, z: ear.z + Math.cos(a) * r, kind: 'machine', range: 90, gain: rand(0.5, 1), rate: rand(0.85, 1.1) });
    }
    if (now > gongAt) { gongAt = now + rand(120, 220); voices.play('gong', { x: ear.x + 9, y: 12, z: ear.z - 14, kind: 'machine', range: 120, gain: 0.8 }); }
  }

  return {
    update, items,
    reset() { for (const it of items) { silence(it, 0.05); it.active = false; } voices.stop(bed, 0.05); bed = null; bedName = ''; },
    activeCount: () => items.filter((i) => i.active).length,
  };
}
