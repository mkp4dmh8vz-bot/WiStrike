// Stimmen: startet Klänge, ortet sie im Raum, dämpft sie hinter Wänden und begrenzt ihre Zahl.
import { KIND } from './table.js';

const MAX = 52, MAX_HRTF = 22;         // gleichzeitig laufende Klänge, davon mit genauer Ortung
const RAYS_FRAME = 10, RAYS_NEW = 24;  // Sichtprüfungen je Bild: laufende und neue Klänge
const db = (x) => 10 ** (x / 20);
const fin = (v, d) => (Number.isFinite(v) ? v : d);

export function distanceGain(k, d, range = k.range) {
  if (d >= range) return 0;
  const u = (d / range) ** 6;
  return (k.ref / (k.ref + k.roll * Math.max(0, d - k.ref))) * (1 - u) ** 1.5;
}

export function createVoices({ ctx, mixer, bank, getWorld }) {
  const list = [];
  const ear = { x: 0, y: 0, z: 0 };
  const last = new Map();              // zuletzt gespielte Variante je Klang
  const cache = new Map();             // letzte Wanddämpfung je Quelle
  let raysNew = 0, turn = 0;
  const o = { x: 0, y: 0, z: 0 }, d = { x: 0, y: 0, z: 0 }, hit = {};

  // ---------------------------------------------------------------- Wände
  function blocked(x, y, z) {
    const world = getWorld();
    if (!world?.raycast) return 0;
    const dx = x - ear.x, dy = y - ear.y, dz = z - ear.z, l = Math.hypot(dx, dy, dz);
    if (l < 0.8) return 0;
    o.x = ear.x; o.y = ear.y; o.z = ear.z; d.x = dx / l; d.y = dy / l; d.z = dz / l;
    try {
      const h = world.raycast(o, d, l, 'sight', hit);
      return h && h.dist < l - 0.45 ? 1 : 0;
    } catch { return 0; }
  }
  // 0 = freie Sicht, 1 = ganz verdeckt. Vier Strahlen, damit der Übergang an Kanten weich ist.
  function occlusion(x, y, z) {
    const dx = x - ear.x, dz = z - ear.z, l = Math.hypot(dx, dz) || 1, s = Math.min(1.1, l * 0.25);
    const px = (-dz / l) * s, pz = (dx / l) * s;
    return 0.4 * blocked(x, y, z) + 0.2 * blocked(x + px, y, z + pz) + 0.2 * blocked(x - px, y, z - pz) + 0.2 * blocked(x, y + 1.3, z);
  }

  // ---------------------------------------------------------------- Klang starten
  function pick(name, s) {
    const n = s.variants.length;
    if (n < 2) return 0;
    let i = Math.floor(Math.random() * n);
    if (i === last.get(name)) i = (i + 1 + Math.floor(Math.random() * (n - 1))) % n;
    last.set(name, i);
    return i;
  }

  function stop(v, time = 0.03) {
    if (!v || v.dead) return;
    v.dead = true;
    const now = ctx.currentTime;
    try {
      v.gain.gain.cancelScheduledValues(now);
      v.gain.gain.setTargetAtTime(0, now, Math.max(0.003, time / 3));
      v.src.stop(now + time * 1.7 + 0.01);
    } catch { /* war schon zu Ende */ }
    v.end = Math.min(v.end, now + time * 1.7 + 0.02);
  }

  function makeRoom(score, wantHrtf) {
    // Zu viele Stimmen: die unwichtigste weicht, oder der neue Klang fällt aus
    let live = 0, hrtf = 0, worst = null, worstH = null;
    for (const v of list) {
      if (v.dead || v.bed) continue;
      live++;
      if (!worst || v.score < worst.score) worst = v;
      if (v.hrtf) { hrtf++; if (!worstH || v.score < worstH.score) worstH = v; }
    }
    if (live >= MAX) { if (!worst || worst.score >= score) return null; stop(worst, 0.012); if (worst.hrtf) hrtf--; }
    if (wantHrtf && hrtf >= MAX_HRTF) { if (worstH && worstH.score < score - 8) stop(worstH, 0.012); else return false; }
    return wantHrtf;
  }

  // opt: x, y, z (fehlt = ohne Ort), kind, gain, rate, delay, pan, key und max (höchstens max Klänge je key),
  //      loop, group, range, wallHint, bed, fadeIn, send
  function play(name, opt = {}) {
    const s = bank.get(name);
    if (!s) return null;
    const k = KIND[opt.kind] || KIND.own;
    const placed = Number.isFinite(opt.x) && Number.isFinite(opt.z);
    const x = opt.x, y = fin(opt.y, ear.y), z = opt.z;
    const range = opt.range || k.range;
    let dist = 0, vol = fin(opt.gain, 1);
    if (placed) {
      dist = Math.hypot(x - ear.x, y - ear.y, z - ear.z);
      vol *= distanceGain(k, dist, range);
      if (vol < 0.0008 && !opt.loop) return null;
    }
    const base = s.gain * fin(opt.gain, 1);
    const score = fin(opt.prio, k.prio) + 12 * Math.log10(Math.max(1e-4, vol));
    // Genaue Ortung lohnt nur in Hörnähe, sonst reicht das günstige Verfahren
    const hrtf = opt.bed ? false : makeRoom(score, placed && k.hrtf && dist < 90);
    if (hrtf === null) return null;

    // Ältere Klänge derselben Quelle ausblenden (Dauerfeuer)
    if (opt.key && opt.max) {
      let n = 0;
      for (let i = list.length - 1; i >= 0; i--) if (list[i].key === opt.key && !list[i].dead && ++n >= opt.max) stop(list[i], 0.14);
    }

    const now = ctx.currentTime, at = now + Math.max(0, fin(opt.delay, 0));
    const src = ctx.createBufferSource();
    src.buffer = s.buffer;
    const rate = Math.min(4, Math.max(0.2, fin(opt.rate, 1)));
    src.playbackRate.value = rate;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass'; filter.Q.value = 0.3; filter.frequency.value = 20000;
    const gain = ctx.createGain();
    src.connect(filter); filter.connect(gain);
    const group = mixer.group[opt.group] || mixer.group[k === KIND.machine ? 'ambience' : k === KIND.ui ? 'ui' : 'effects'];
    let panner = null, send = null;
    if (placed) {
      panner = ctx.createPanner();
      panner.panningModel = hrtf ? 'HRTF' : 'equalpower';
      panner.rolloffFactor = 0;                      // Entfernung rechnen wir selbst
      place(panner, x, y, z);
      gain.connect(panner); panner.connect(group);
    } else if (opt.pan && ctx.createStereoPanner) {
      panner = ctx.createStereoPanner(); panner.pan.value = opt.pan;
      gain.connect(panner); panner.connect(group);
    } else gain.connect(group);
    const sendAmount = fin(opt.send, k.send);
    if (sendAmount > 0 && !opt.bed) {
      send = ctx.createGain(); send.gain.value = 0;
      filter.connect(send); send.connect(mixer.send[k === KIND.machine ? 'ambience' : 'effects']);
    }

    let wall = 0;
    if (placed && k.wall > 0 && dist > 1.2) {
      const c = opt.key && cache.get(opt.key);
      if (c && now - c.t < 0.25) wall = c.w;
      else if (raysNew >= 4) { raysNew -= 4; wall = occlusion(x, y + k.up, z); }
      else wall = c ? c.w : 0;
      if (opt.key) { if (cache.size > 200) cache.clear(); cache.set(opt.key, { t: now, w: wall }); }
    }
    const v = { name, src, filter, gain, panner, send, sendAmount, k, range, x, y, z, placed, base, wall, wallTo: wall, hrtf: !!hrtf, score,
      key: opt.key || null, loop: !!opt.loop, bed: !!opt.bed, dead: false, end: Infinity, next: now + 0.05 + Math.random() * 0.05, tag: opt.tag || null, rate, level: 1 };
    const level = apply(v, 0);
    if (opt.fadeIn) { gain.gain.setValueAtTime(0, at); gain.gain.linearRampToValueAtTime(level, at + opt.fadeIn); v.next = at + opt.fadeIn + 0.02; }

    if (s.loop && opt.loop) {
      src.loop = true; src.loopStart = s.loop[0]; src.loopEnd = s.loop[1];
      src.start(at, s.loop[0] + Math.random() * (s.loop[1] - s.loop[0]));
    } else {
      const [t0, len] = s.variants[pick(name, s)];
      src.start(at, t0, len);
      v.end = at + len / rate + 0.05;
    }
    list.push(v);
    return v;
  }

  function place(p, x, y, z) {
    if (p.positionX) { p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z; } else p.setPosition(x, y, z);
  }

  // Pegel, Klangfarbe und Hallanteil nach Entfernung und Wand setzen. time = 0: sofort
  function apply(v, time) {
    let g = v.base * v.level, f = 20000, far = 0;
    if (v.placed) {
      const dist = Math.hypot(v.x - ear.x, v.y - ear.y, v.z - ear.z), w = v.wall * v.k.wall;
      far = Math.min(1, dist / 45);
      const dg = distanceGain(v.k, dist, v.range);
      g *= dg * db(-10 * w);
      f = Math.max(500, 20000 * Math.exp(-dist / 70) * 0.05 ** w);
      v.score = v.score * 0.7 + 0.3 * (v.k.prio + 12 * Math.log10(Math.max(1e-4, dg * v.level)));
      // Der Hall eines entfernten oder verdeckten Klangs bleibt länger hörbar als der Klang selbst
      if (v.send) set(v.send.gain, v.base * v.level * v.sendAmount * dg ** 0.72 * db(-4 * w) * (1 + far), time);
    } else if (v.send) set(v.send.gain, g * v.sendAmount, time);
    set(v.gain.gain, g, time);
    set(v.filter.frequency, f, time);
    return g;
  }
  function set(param, value, time) {
    if (time > 0) param.setTargetAtTime(value, ctx.currentTime, time); else param.value = value;
  }

  // ---------------------------------------------------------------- je Bild
  function update(x, y, z) {
    ear.x = x; ear.y = y; ear.z = z;
    const now = ctx.currentTime;
    raysNew = RAYS_NEW;
    let rays = RAYS_FRAME;
    for (let i = list.length - 1; i >= 0; i--) {
      const v = list[i];
      if (now >= v.end) {
        v.dead = true;
        v.src.disconnect(); v.filter.disconnect(); v.gain.disconnect(); v.send?.disconnect(); v.panner?.disconnect();
        list[i] = list[list.length - 1]; list.pop();
      }
    }
    // Wände reihum prüfen, nie alle auf einmal
    for (let n = 0; n < list.length && rays >= 4; n++) {
      const v = list[turn++ % list.length];
      if (v.dead || !v.placed || v.k.wall <= 0 || v.end - now < 0.12) continue;
      if (distanceGain(v.k, Math.hypot(v.x - x, v.y - y, v.z - z), v.range) <= 0) continue;
      v.wallTo = occlusion(v.x, v.y + v.k.up, v.z); rays -= 4;
    }
    for (const v of list) {
      if (v.dead || !v.placed || now < v.next) continue;
      v.next = now + 0.06;
      v.wall += (v.wallTo - v.wall) * 0.5;
      apply(v, 0.04);
    }
  }

  function move(v, x, y, z) {
    if (!v || v.dead) return;
    v.x = x; v.y = y; v.z = z;
    if (v.panner?.positionX || v.panner?.setPosition) place(v.panner, x, y, z);
  }

  return {
    play, stop, move, update, list, distanceGain,
    setRate(v, r, time = 0.06) { if (v && !v.dead) v.src.playbackRate.setTargetAtTime(Math.min(4, Math.max(0.2, r)), ctx.currentTime, time); },
    setLevel(v, level) { if (v && !v.dead) { v.level = level; if (!v.placed) set(v.gain.gain, v.base * level, 0.08); } },
    stopTag(tag, time) { for (const v of list) if (v.tag === tag) stop(v, time); },
    stopAll() { for (const v of [...list]) stop(v, 0.04); },
    ear,
  };
}
