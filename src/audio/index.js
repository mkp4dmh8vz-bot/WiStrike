// Ton des Spiels. Hört auf den Ereignisbus und macht daraus Klänge im Raum.
//
//   bank.js      Dateien laden            voices.js    Ortung, Wände, Vorrang
//   mixer.js     Mischpult und Hall       emitters.js  Geräusche der Anlage
//   table.js     Welcher Klang wofür
//
// Grundsatz: Fehlt eine Datei, ein Feld oder die Welt, bleibt es still, aber nichts stürzt ab.
import { RULES } from '../core/const.js';
import { dirFrom } from '../core/mathx.js';
import { createBank } from './bank.js';
import { createMixer } from './mixer.js';
import { createVoices } from './voices.js';
import { createEmitters } from './emitters.js';
import { weaponSound, stepSound, hitSound, bounceSound, knifeSound, RICOCHET } from './table.js';

const num = (v, d = 0) => (Number.isFinite(v) ? v : d);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const rand = (a, b) => a + Math.random() * (b - a);
const vary = (p) => 1 + rand(-p, p);
const ease = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// context: nur für Tests (z. B. OfflineAudioContext), sonst entsteht er beim ersten Klick
export function createAudio({ bus, mapData = {}, world = null, settings = {}, onProgress, context = null } = {}) {
  const bank = createBank({ onProgress });
  let ctx = null, mixer = null, voices = null, plant = null;
  let volumes = settings?.vol || {};
  const me = { x: 0, y: 1.6, z: 0, yaw: 0, pitch: 0, alive: true, t: 0 };
  const round = { phase: '', team: null, endAt: 0, tick: -1, bombSignal: -9, plantedAt: 0 };
  const clouds = new Map();            // Rauch und Feuer: gid -> { voice, born, duration, type, x, y, z }
  let zoneAt = 0, zone = 'hall', side = 1, shellAt = 0, ricoAt = 0;

  const ready = () => ctx && ctx.state !== 'closed';
  const range = (e) => Math.hypot(num(e.x, me.x) - me.x, num(e.y, me.y) - me.y, num(e.z, me.z) - me.z);
  const has = (e) => Number.isFinite(e?.x) && Number.isFinite(e?.z);
  const at = (e, up = 0) => (has(e) ? { x: e.x, y: num(e.y) + up, z: e.z } : {});

  // Klang an einem Ort oder, bei der eigenen Figur, direkt im Kopf
  function sfx(name, e, kind, o = {}) {
    if (!ready() || !name) return null;
    if (e?.local || !has(e)) return voices.play(name, { kind: 'own', ...o, gain: num(o.gain, 1) * num(o.own, 1) });
    return voices.play(name, { ...at(e, o.up || 0), kind, ...o });
  }
  const signal = (name, o = {}) => (ready() ? voices.play(name, { kind: 'ui', group: 'voice', ...o }) : null);
  const ui = (name, o = {}) => (ready() ? voices.play(name, { kind: 'ui', ...o }) : null);

  // ---------------------------------------------------------------- Waffen
  function shell(e, w) {
    const now = ctx.currentTime;
    if (now < shellAt || range(e) > 11) return;
    shellAt = now + 0.075;
    let mat = 'concrete';
    try { mat = world?.ground?.(num(e.x, me.x), num(e.y, me.y), num(e.z, me.z), 4)?.mat || mat; } catch { /* Welt noch nicht bereit */ }
    const floor = ['metal', 'sheet', 'grating', 'mesh', 'roller'].includes(mat) ? 'metal' : 'concrete';
    const right = { x: Math.cos(me.yaw), z: -Math.sin(me.yaw) }, k = e.local ? 0.8 : 0;
    voices.play(`shell_${w.shell}_${floor}`, { x: num(e.x, me.x) + right.x * k, y: num(e.y, me.y) - 1.4, z: num(e.z, me.z) + right.z * k,
      kind: 'shell', delay: rand(0.36, 0.5), rate: w.shellRate * vary(0.05), gain: ['cardboard', 'rubber', 'wood', 'plastic'].includes(mat) ? 0.45 : 1 });
  }

  // Kugel fliegt am Kopf vorbei: nächster Punkt der Flugbahn zum Ohr
  function flyby(e, w) {
    const dirs = e.dirs || [];
    for (let i = 0; i < Math.min(dirs.length, 3); i++) {
      const d = dirs[i];
      if (!d || !Number.isFinite(d.x)) continue;
      const rx = me.x - e.x, ry = me.y - e.y, rz = me.z - e.z, along = rx * d.x + ry * d.y + rz * d.z;
      if (along < 1.5) continue;
      let end = 300;
      for (const p of e.impacts || []) {
        const ix = p.x - e.x, iy = p.y - e.y, iz = p.z - e.z, l = ix * d.x + iy * d.y + iz * d.z;
        if (!p.exit && Math.hypot(ix - d.x * l, iy - d.y * l, iz - d.z * l) < 0.4 + l * 0.01) end = Math.min(end, l + 60 * !!p.through);
      }
      const miss = Math.hypot(rx - d.x * along, ry - d.y * along, rz - d.z * along);
      if (along > end + 0.6 || miss > 3.4) continue;
      voices.play(w.fast ? 'crackby' : 'whiz', { x: e.x + d.x * along, y: e.y + d.y * along, z: e.z + d.z * along, kind: 'whiz', gain: 1 / (1 + miss * 0.55), rate: vary(0.08), delay: along / 750 });
    }
  }

  function impacts(e) {
    const list = e.impacts || [];
    let n = 0;
    for (const p of list) {
      if (!p || p.mat === 'flesh' || !has(p)) continue;         // Treffer an Figuren kommen über "hurt"
      if (++n > 4) break;
      const l = Math.hypot(p.x - num(e.x, p.x), p.y - num(e.y, p.y), p.z - num(e.z, p.z));
      const delay = l / 700 + (n > 1 ? rand(0, 0.014) : 0);
      voices.play(hitSound(p.mat), { x: p.x, y: p.y, z: p.z, kind: 'impact', delay, gain: (p.exit ? 0.45 : 1) * (list.length > 4 ? 0.7 : 1), rate: vary(0.06) });
      const d = e.dirs?.[Math.min(n - 1, e.dirs.length - 1)];
      const graze = d ? 1 - Math.abs(num(d.x) * num(p.nx) + num(d.y) * num(p.ny) + num(d.z) * num(p.nz)) : 0.3;
      if (!p.exit && Math.random() < (RICOCHET[p.mat] || 0) * graze * 1.3 && ctx.currentTime > ricoAt) {
        ricoAt = ctx.currentTime + 0.12;
        voices.play('ricochet', { x: p.x + num(p.nx) * 1.5, y: p.y + num(p.ny) * 1.5, z: p.z + num(p.nz) * 1.5, kind: 'impact', delay: delay + 0.01, rate: vary(0.12), gain: 0.8 });
      }
    }
  }

  const on = {
    shot(e) {
      const w = weaponSound(e.weapon);
      if (e.local || !has(e)) {
        voices.play(`shot_${e.weapon}`, { kind: 'own', key: `s${e.id}`, max: 4, rate: vary(0.012), send: 0.2 });
        mixer.duckAmbience(w.silenced ? 0.25 : 0.55, 0.3);
      } else {
        // Nah- und Fernschicht: bis 12 m nur nah, ab 38 m nur fern
        const d = range(e), k = ease(12, 38, d) * Math.PI / 2;
        if (k < 1.5) voices.play(`shot_${e.weapon}`, { ...at(e), kind: 'shot', key: `n${e.id}`, max: 3, gain: Math.cos(k), rate: vary(0.015), range: w.silenced ? 45 : undefined });
        if (k > 0.08) voices.play(`far_${e.weapon}`, { ...at(e), kind: 'far', key: `f${e.id}`, max: 2, gain: Math.sin(k), rate: vary(0.02), range: w.silenced ? 45 : undefined });
        if (d < 30) mixer.duckAmbience(0.35 * (1 - d / 40), 0.25);
        flyby(e, w);
      }
      impacts(e);
      if (!w.handBolt && !w.pump) shell(e, w);
    },
    melee(e) {
      sfx(e.heavy ? 'knife_heavy' : 'knife_light', e, 'melee', { rate: vary(0.06), own: 0.8 });
      const hit = e.hit === 'player' ? 'knife_body' : e.hit === 'world' ? knifeSound(e.mat) : null;
      if (hit) sfx(hit, e, 'melee', { delay: e.heavy ? 0.12 : 0.06, rate: vary(0.05) });
    },
    dryfire(e) { sfx(weaponSound(e.weapon).dry, e, 'mech'); },
    draw(e) { const w = weaponSound(e.weapon); sfx(w.draw, e, 'mech', { rate: w.rate, own: 0.8, tag: `h${e.id}` }); },
    reload(e) {
      const w = weaponSound(e.weapon), o = { rate: w.rate * vary(0.015), tag: `h${e.id}` };
      if (e.phase === 'start') sfx('jump', e, 'mech', { gain: 0.45, rate: 1.2 });       // Stoff und Gurtzeug
      else if (e.phase === 'magout') sfx(w.magout, e, 'mech', o);
      else if (e.phase === 'magin') sfx(w.magin, e, 'mech', o);
      else if (e.phase === 'bolt') sfx(w.bolt, e, 'mech', o);
      else if (e.phase === 'shell') sfx('shell_load', e, 'mech', { rate: vary(0.04) });
      else if (e.phase === 'end' && w.set === 'shotgun') sfx(w.pump ? 'pump' : 'bolt_shotgun', e, 'mech', { gain: 0.8 });
      else if (e.phase === 'cancel') voices.stopTag(`h${e.id}`, 0.06);
    },
    bolt(e) { const w = weaponSound(e.weapon); if (!w.gun) return; sfx(w.cycle, e, 'mech', { rate: vary(0.02), delay: 0.05 }); shell(e, w); },
    zoom(e) { ui(e.level > 0 ? 'zoom_in' : 'zoom_out', { group: 'effects', rate: e.level > 1 ? 1.12 : 1 }); },

    // -------------------------------------------------------------- Bewegung
    footstep(e) {
      const [name, rate] = stepSound(e.mat), loud = clamp(num(e.loud, 1), 0, 1);
      if (loud < 0.02) return;
      const file = name === 'ladder' ? 'ladder' : `step_${name}`;
      if (e.local) { side = -side; voices.play(file, { kind: 'own', gain: 0.42 * (0.35 + 0.65 * loud), rate: rate * vary(0.03), pan: 0.14 * side, send: 0.10 }); return; }
      const d = range(e);
      if (d < 16) mixer.duckAmbience(0.3, 0.35);
      sfx(file, e, 'step', { up: 0.1, gain: 0.4 + 0.6 * loud, range: 25 * (0.35 + 0.65 * loud), rate: rate * vary(0.035), key: `w${e.id}` });
    },
    jump(e) {
      sfx('jump', e, 'step', { own: 0.7, rate: vary(0.05) });
      sfx(`step_${stepSound(e.mat)[0].replace('ladder', 'metal')}`, e, 'step', { gain: 0.5, own: 0.6, rate: 1.06 });
    },
    land(e) {
      const [name, rate] = stepSound(e.mat), g = clamp(num(e.speed, 6) / 8.5, 0.25, 1.25);
      sfx(`land_${name === 'ladder' ? 'metal' : name}`, e, 'land', { gain: g, own: 0.55, rate: rate * vary(0.03), key: `w${e.id}` });
    },
    crush(e) { sfx('crush', e, 'body'); },
    spawn(e) { if (e.local) { round.team = e.team || round.team; mixer.dampen(0, 0.1); } },
    pickup(e) { sfx(weaponSound(e.weapon).draw, e, 'mech', { rate: 1.08, own: 0.8 }); },

    // -------------------------------------------------------------- Treffer
    hurt(e) {
      const head = e.part === 'head';
      if (e.local) {
        sfx('hurt_self', { local: true }, 'own', { gain: clamp(0.5 + num(e.dmg, 25) / 90, 0.5, 1.15), rate: vary(0.05) });
        if (head) sfx(e.armor ? 'hit_helmet' : 'hit_head', { local: true }, 'own', { gain: 0.6 });
        mixer.dampen(clamp(num(e.dmg) / 160, 0, 0.55), 0.5);
        return;
      }
      sfx(head ? (e.armor ? 'hit_helmet' : 'hit_head') : e.armor && e.part !== 'legs' ? 'hit_vest' : 'hit_body', e, 'body', { rate: vary(0.05), up: 0 });
    },
    hitmarker(e) { ui(e.kill ? 'hitmark_kill' : e.part === 'head' ? 'hitmark_head' : 'hitmark', { group: 'effects', rate: vary(0.01) }); },
    kill(e) { if (has(e)) voices.play('body_fall', { ...at(e, 0.2), kind: 'land', delay: 0.28, rate: vary(0.05) }); },

    // -------------------------------------------------------------- Granaten
    pin(e) { sfx('pin', e, 'mech', { own: 0.9 }); },
    throw(e) { sfx('throw', e, 'melee', { rate: vary(0.05) }); },
    bounce(e) {
      const s = num(e.speed, 4);
      if (s > 0.5) sfx(bounceSound(e.mat), e, 'nade', { gain: clamp(s / 8, 0.12, 1), rate: vary(0.05) * (e.type === 'fire' ? 0.9 : 1) });
    },
    explode(e) {
      const d = range(e);
      if (e.type === 'he') {
        const k = ease(16, 55, d) * Math.PI / 2;
        if (k < 1.5) voices.play('explode_he', { ...at(e, 0.2), kind: 'blast', gain: Math.cos(k), rate: vary(0.04) });
        if (k > 0.08) voices.play('explode_he_far', { ...at(e, 0.2), kind: 'blast', gain: Math.sin(k), rate: vary(0.04) });
        mixer.duckAmbience(0.8, 1.0);
        if (d < 14) mixer.dampen(0.85 * (1 - d / 16), 1.2 + 1.6 * (1 - d / 14));
        if (d < 8) ring(0.5 * (1 - d / 8));
      } else if (e.type === 'flash') {
        voices.play('explode_flash', { ...at(e, 0.2), kind: 'blast', rate: vary(0.04) });
        mixer.duckAmbience(0.6, 0.6);
      } else if (e.type === 'smoke' || e.type === 'fire') {
        voices.play(e.type === 'smoke' ? 'smoke_pop' : 'fire_start', { ...at(e, 0.2), kind: e.type === 'smoke' ? 'nade' : 'blast', gain: 1 });
        cloud(e);
      }
    },
    effectend(e) { endCloud(e.gid, e.type === 'fire' ? 0.6 : 1.4); },
    flash(e) { const a = clamp(num(e.amount), 0, 1); if (a > 0.05) { mixer.dampen(a, clamp(num(e.duration, 2), 0.4, 6)); ring(a * 0.9); } },

    // -------------------------------------------------------------- Bombe und Runde
    bomb(e) {
      const p = { ...at(e, 0.2), kind: 'bomb' }, s = e.state;
      if (s === 'plantstart') sfx('bomb_plant', e.local ? { local: true } : e, 'bomb', { tag: 'plant', range: 32 });
      else if (s === 'plantstop') voices.stopTag('plant', 0.05);
      else if (s === 'planted') { voices.stopTag('plant', 0.05); round.plantedAt = me.t; voices.play('bomb_armed', p); bombSignal(); }
      else if (s === 'beep') voices.play('bomb_beep', { ...p, rate: 1 + 0.14 * clamp((me.t - round.plantedAt) / RULES.bombTime, 0, 1) });
      else if (s === 'defusestart') voices.play('defuse_loop', { ...p, loop: true, tag: 'defuse', range: 26, fadeIn: 0.05 });
      else if (s === 'defusestop') voices.stopTag('defuse', 0.06);
      else if (s === 'defused') { voices.stopTag('defuse', 0.06); voices.play('bomb_defused', p); }
      else if (s === 'explode') {
        voices.stopTag('defuse', 0.02);
        const d = has(e) ? range(e) : 20;
        voices.play('explode_bomb', { ...p, kind: 'blast' });
        voices.play('bomb_rumble', { kind: 'own', send: 0, gain: clamp(1.1 - d / 90, 0.25, 1), prio: 99 });
        mixer.duckAmbience(0.95, 3.5);
        mixer.dampen(clamp(1 - d / 55, 0.15, 0.9), 4);
        if (d < 30) ring(0.8 * (1 - d / 32));
      } else if (s === 'pickup') sfx('draw_bomb', e, 'mech', { gain: 0.8 });
      else if (s === 'drop') sfx('bounce_metal', e, 'nade', { rate: 0.7, gain: 0.7 });
    },
    round(e) {
      const was = round.phase;
      round.phase = e.phase; round.tick = -1; round.endAt = 0;
      if (e.phase === was && e.phase !== 'live') return;
      if (e.phase === 'freeze' || e.phase === 'warmup') { for (const gid of [...clouds.keys()]) endCloud(gid, 0.2); voices.stopTag('defuse', 0.05); voices.stopTag('plant', 0.05); }
      else if (e.phase === 'live') { signal('round_start'); round.endAt = Number.isFinite(e.until) ? e.until : e.mode === 'dm' ? 0 : me.t + RULES.roundTime; }
      else if (e.phase === 'planted') bombSignal();
      else if (e.phase === 'end' || e.phase === 'matchend') {
        const win = !round.team || !e.winner || e.winner === round.team;
        signal(`${e.phase === 'end' ? 'round' : 'match'}_${win ? 'win' : 'lose'}`, { delay: e.phase === 'end' ? 0.35 : 0 });
      }
    },

    // -------------------------------------------------------------- Bedienung
    buy(e) { ui(e.ok ? 'ui_buy' : 'ui_deny'); },
    ui(e) { ui(`ui_${e.kind}`, { rate: e.kind === 'hover' ? vary(0.02) : 1 }); },
    chat() { ui('ui_chat'); },
    ping(e) { ui('ui_ping', { gain: e.local ? 0.55 : 1, rate: vary(0.01) }); },
    notice(e) { if (e.kind === 'info') ui('ui_chat', { gain: 0.6, rate: 0.9 }); },
    join() { ui('ui_chat', { gain: 0.6, rate: 1.2 }); },
    leave() { ui('ui_chat', { gain: 0.6, rate: 0.75 }); },
  };

  function bombSignal() { if (me.t - round.bombSignal > 3 || me.t < round.bombSignal) { round.bombSignal = me.t; signal('round_bomb'); } }
  function ring(level) { voices.stopTag('ring', 0.05); const v = voices.play('flash_ring', { kind: 'ui', gain: level, tag: 'ring' }); if (v) { v.gain.disconnect(); v.gain.connect(mixer.ear); } }

  // Rauch und Feuer laufen als Schleife, bis das Ereignis "effectend" kommt oder die Dauer um ist
  function cloud(e) {
    const c = { type: e.type, x: num(e.x), y: num(e.y) + 0.3, z: num(e.z), born: ctx.currentTime, duration: num(e.duration, e.type === 'fire' ? 7 : 18), voice: null, retry: 0 };
    clouds.set(e.gid ?? `${e.type}${c.born}`, c);
    startCloud(c);
  }
  function startCloud(c) {
    c.voice = voices.play(c.type === 'fire' ? 'fire_loop' : 'smoke_loop', { x: c.x, y: c.y, z: c.z, kind: 'nade', loop: true, fadeIn: 0.12, range: c.type === 'fire' ? 34 : 26, prio: 40 });
    c.retry = ctx.currentTime + 1;
  }
  function endCloud(gid, time) { const c = clouds.get(gid); if (c) { voices.stop(c.voice, time); clouds.delete(gid); } }
  function updateClouds() {
    const now = ctx.currentTime;
    for (const [gid, c] of clouds) {
      const age = now - c.born;
      if (age > c.duration + 1.5) { endCloud(gid, 0.8); continue; }
      if ((!c.voice || c.voice.dead) && now > c.retry && age < c.duration) startCloud(c);
      const left = clamp((c.duration - age) / 1.2, 0, 1);
      if (c.voice) voices.setLevel(c.voice, c.type === 'fire' ? 0.25 + 0.75 * left : (0.28 + 0.72 * Math.exp(-age / 2.2)) * left);
    }
  }

  // ---------------------------------------------------------------- Anmeldung am Bus
  // Jeder Empfänger ist abgesichert. Vor dem ersten Klick werden nur Team und Rundenstand gemerkt.
  const off = [];
  for (const [type, fn] of Object.entries(on)) {
    const safe = (e) => {
      const p = e || {};
      if (!ready()) {
        if (type === 'spawn' && p.local) round.team = p.team || round.team;
        if (type === 'round') round.phase = p.phase || '';
        return;
      }
      try { fn(p); } catch (err) { console.warn(`[klang] Ereignis ${type}:`, err); }
    };
    const undo = bus?.on?.(type, safe);
    if (undo) off.push(undo);
  }

  // ---------------------------------------------------------------- Raum bestimmen
  // Mehrere Zonen können sich überdecken, die kleinste gilt.
  function findZone() {
    let best = null, size = Infinity;
    for (const a of mapData?.acoustics || []) {
      const p = a?.min, q = a?.max;
      if (!p || !q || me.x < p[0] || me.x > q[0] || me.y < p[1] || me.y > q[1] || me.z < p[2] || me.z > q[2]) continue;
      const v = (q[0] - p[0]) * (q[1] - p[1]) * (q[2] - p[2]);
      if (v < size) { size = v; best = a.reverb; }
    }
    return best || 'hall';
  }

  const fwd = { x: 0, y: 0, z: -1 }, up = { x: 0, y: 1, z: 0 };
  function listen() {
    const l = ctx.listener;
    dirFrom(me.yaw, me.pitch, fwd); dirFrom(me.yaw, me.pitch + Math.PI / 2, up);
    if (l.positionX) {
      l.positionX.value = me.x; l.positionY.value = me.y; l.positionZ.value = me.z;
      l.forwardX.value = fwd.x; l.forwardY.value = fwd.y; l.forwardZ.value = fwd.z;
      l.upX.value = up.x; l.upY.value = up.y; l.upZ.value = up.z;
    } else { l.setPosition(me.x, me.y, me.z); l.setOrientation(fwd.x, fwd.y, fwd.z, up.x, up.y, up.z); }
  }

  function start(c) {
    ctx = c;
    mixer = createMixer(ctx, (name) => bank.get(name));
    voices = createVoices({ ctx, mixer, bank, getWorld: () => world });
    plant = createEmitters({ ctx, voices, mapData: mapData || {}, getWorld: () => world });
    mixer.setVolumes(volumes);
    mixer.setRoom(zone);
  }

  const audio = {
    load: () => bank.load(context),
    unlock() {
      try {
        if (!ctx) {
          const Ctx = globalThis.AudioContext || globalThis.webkitAudioContext;
          let c = context;
          if (!c && Ctx) { try { c = new Ctx({ latencyHint: 'interactive', sampleRate: 48000 }); } catch { c = new Ctx(); } }
          if (!c) return;
          start(c);
        }
        if (ctx.state === 'suspended' && !context) ctx.resume?.()?.catch?.(() => {});
      } catch (e) { console.warn('[klang] Ton lässt sich nicht starten:', e); ctx = null; }
    },
    update(s = {}) {
      for (const k of ['t', 'x', 'y', 'z', 'yaw', 'pitch']) if (Number.isFinite(s[k])) me[k] = s[k];
      if (!ready()) return;
      try {
        const now = ctx.currentTime;
        if (me.alive && s.alive === false) mixer.dampen(0.75, 1.4);
        if (s.alive !== undefined) me.alive = !!s.alive;
        listen();
        if (now >= zoneAt) { zoneAt = now + 0.15; zone = audio.room || findZone(); mixer.setRoom(zone); }
        voices.update(me.x, me.y, me.z);
        plant.update(me.t, num(s.dt, 0.016), me, zone);
        updateClouds();
        if (round.phase === 'live' && round.endAt > 0) {
          const left = Math.ceil(round.endAt - me.t);
          if (left <= 10 && left > 0 && left !== round.tick) { signal(round.tick < 0 ? 'round_last10' : 'round_tick', { rate: left <= 3 ? 1.12 : 1 }); round.tick = left; }
        }
        mixer.update(clamp(num(s.flash), 0, 1));
      } catch (e) { if (!audio.failed) { audio.failed = true; console.warn('[klang] update:', e); } }
    },
    setVolumes(vol) { volumes = vol || {}; mixer?.setVolumes(volumes); },
    play(name, o = {}) {
      if (!ready()) return null;
      const s = bank.get(name), placed = has(o);
      const kind = o.kind || (placed ? 'nade' : s?.group === 'bedienung' || s?.group === 'runde' ? 'ui' : 'own');
      try { return voices.play(name, { ...o, kind, group: o.group || (s?.group === 'runde' ? 'voice' : undefined) }); } catch (e) { console.warn('[klang] play:', e); return null; }
    },
    stopAll() { if (!ready()) return; clouds.clear(); voices.stopAll(); plant.reset(); },
    dispose() { off.forEach((f) => f()); audio.stopAll(); if (!context) ctx?.close?.().catch?.(() => {}); ctx = null; },
    names: () => bank.names(),
    room: null,                                      // zum Ausprobieren: Hallraum festhalten, z. B. 'trailer'
    stats: () => ({ state: ctx?.state || 'aus', voices: voices ? voices.list.filter((v) => !v.dead).length : 0, hrtf: voices ? voices.list.filter((v) => v.hrtf && !v.dead).length : 0,
      machines: plant?.activeCount() || 0, room: mixer?.room || null, sounds: bank.names().length, missing: [...bank.missing] }),
    get world() { return world; }, set world(w) { world = w; },
    get context() { return ctx; },
  };
  return audio;
}
