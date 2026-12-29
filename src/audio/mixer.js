// Mischpult: Lautstärkegruppen, Hallräume, Dämpfer nach Explosionen und Begrenzer am Ausgang.
//
//   Klang -> Gruppe (effects, ambience) -> Dämpfer -> Hauptregler -> Begrenzer -> Ausgang
//        \-> Hallraum der Zone ---------^
//   Bedienung, Signale und Ohrenpfeifen gehen am Dämpfer vorbei.
import { ROOM } from './table.js';

const GROUPS = ['effects', 'ambience', 'ui', 'voice'];
const LIMIT = { threshold: -6, ratio: 16 };
const WORLD = 0.72;                    // Spielwelt etwas zurücknehmen, damit der Begrenzer nur Spitzen fängt
const db = (x) => 10 ** (x / 20);

// getSound(name) liefert { buffer, gain } aus dem Klangspeicher oder null
export function createMixer(ctx, getSound) {
  const gain = (v, to) => { const g = ctx.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
  const glide = (param, value, time = 0.05) => param.setTargetAtTime(value, ctx.currentTime, time);

  // Ausgang: schneller Begrenzer, dahinter eine weiche Kappe, damit nie etwas übersteuert
  const cap = ctx.createWaveShaper();
  const curve = new Float32Array(4097);
  for (let i = 0; i < curve.length; i++) {
    const u = ((i / (curve.length - 1)) * 2 - 1) * 4, a = Math.abs(u);
    curve[i] = Math.sign(u) * (a < 0.6 ? a : 0.6 + 0.28 * Math.tanh((a - 0.6) / 0.28));
  }
  cap.curve = curve;
  cap.connect(ctx.destination);
  // Der eingebaute Kompressor hebt den Pegel selbst an (feste Formel im Standard), das wird hier zurückgenommen
  const makeup = 0.6 * -LIMIT.threshold * (1 - 1 / LIMIT.ratio);
  const afterLimit = gain(db(-makeup) / 4, cap);
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = LIMIT.threshold; limiter.ratio.value = LIMIT.ratio; limiter.knee.value = 0;
  limiter.attack.value = 0.002; limiter.release.value = 0.16;
  limiter.connect(afterLimit);
  const master = gain(0.8, limiter);

  // Dämpfer auf alles aus der Spielwelt (Explosion, Blendung, Tod)
  const muffleGain = gain(1, master);
  const muffle = ctx.createBiquadFilter();
  muffle.type = 'lowpass'; muffle.frequency.value = 20000; muffle.Q.value = 0.4;
  muffle.connect(muffleGain);
  const world = gain(WORLD, muffle);

  const group = { effects: gain(1, world), ambience: null, ui: gain(1, master), voice: gain(1, master) };
  const duck = gain(1, world);                       // Anlage tritt für Schüsse und Schritte zurück
  group.ambience = gain(1, duck);
  const ear = gain(1, master);                       // Ohrenpfeifen

  // Hall: jede Zone hat eine eigene Raumantwort, beim Wechsel wird übergeblendet
  const send = { effects: gain(1), ambience: gain(1) };
  const rooms = {};
  let room = null, dryRoom = null;
  function roomNode(name) {
    if (rooms[name]) return rooms[name];
    const ir = getSound(`ir_${name}`);
    if (!ir) return null;
    const conv = ctx.createConvolver();
    conv.normalize = false;
    conv.buffer = ir.buffer;
    const input = gain(0, conv), out = gain(ir.gain, world);
    conv.connect(out);
    return (rooms[name] = { input, conv, out, live: false, off: 0 });
  }
  function setRoom(name, time = 0.35) {
    if (name === room) return;
    room = name;
    for (const k of Object.keys(rooms)) if (k !== name && rooms[k].live) { glide(rooms[k].input.gain, 0, time); rooms[k].off = ctx.currentTime + 5; }
    const r = roomNode(name);
    dryRoom = r ? null : name;                       // Raumantwort fehlt noch: später noch einmal versuchen
    if (!r) return;
    if (!r.live) { send.effects.connect(r.input); send.ambience.connect(r.input); r.live = true; }
    r.off = 0;
    glide(r.input.gain, ROOM[name]?.wet ?? 0.8, time);
  }

  // Dämpfer: amount 0..1, klingt über time Sekunden ab. amount 0 hebt ihn sofort auf.
  let hush = 0, hushUntil = 0, hushTime = 1;
  function dampen(amount, time) {
    const now = ctx.currentTime, left = hushUntil > now ? hush * ((hushUntil - now) / hushTime) : 0;
    if (amount > 0 && amount < left) return;
    hush = Math.min(1, amount); hushTime = Math.max(0.1, time); hushUntil = now + hushTime;
  }

  let duckUntil = 0, duckAmount = 0;
  function duckAmbience(amount, hold) {
    const now = ctx.currentTime;
    if (now > duckUntil || amount >= duckAmount) duckAmount = amount;
    duckUntil = Math.max(duckUntil, now + hold);
    glide(duck.gain, 1 - duckAmount, 0.03);
  }

  let lastF = 20000, lastG = 1, ducked = false;
  function update(flash) {
    const now = ctx.currentTime;
    if (dryRoom && getSound(`ir_${dryRoom}`)) { const n = dryRoom; room = null; setRoom(n); }
    for (const k of Object.keys(rooms)) {
      const r = rooms[k];
      if (r.off && now > r.off) { send.effects.disconnect(r.input); send.ambience.disconnect(r.input); r.live = false; r.off = 0; }
    }
    if (now > duckUntil) { if (ducked) { glide(duck.gain, 1, 0.5); ducked = false; } } else ducked = true;
    const u = hushUntil > now ? (hushUntil - now) / hushTime : 0;
    const h = Math.max(hush * Math.min(1, u * 1.5), (flash || 0) * 0.85);
    const f = 20000 * (0.02 ** h), g = 1 - 0.62 * h;
    if (Math.abs(f - lastF) > lastF * 0.02) { glide(muffle.frequency, f, h > 0.5 ? 0.015 : 0.08); lastF = f; }
    if (Math.abs(g - lastG) > 0.01) { glide(muffleGain.gain, g, h > 0.5 ? 0.015 : 0.08); lastG = g; }
  }

  function setVolumes(vol = {}) {
    const v = (k, d) => (Number.isFinite(vol[k]) ? Math.min(1.5, Math.max(0, vol[k])) : d);
    glide(master.gain, v('master', 0.8) ** 1.4, 0.03);        // Regler fürs Ohr gleichmäßiger
    for (const k of GROUPS) glide(group[k].gain, v(k, 1) ** 1.4, 0.03);
    glide(send.effects.gain, v('effects', 1) ** 1.4, 0.03);
    glide(send.ambience.gain, v('ambience', 1) ** 1.4, 0.03);
  }

  return { group, send, ear, setRoom, dampen, duckAmbience, update, setVolumes, get room() { return room; }, master };
}
