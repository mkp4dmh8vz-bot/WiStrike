// Klangspeicher: liest das Manifest, lädt und entpackt alle Dateien. Fehlende Dateien werden übersprungen.
import { VERSION } from '../core/const.js';
const BASE = new URL('../../assets/audio/', import.meta.url);
const ORDER = ['bedienung', 'waffen', 'schritte', 'einschlaege', 'treffer', 'waffen_mechanik', 'messer', 'sprengung', 'runde', 'raum', 'waffen_fern', 'anlage'];
const PARALLEL = 8;

export function createBank({ onProgress } = {}) {
  const sounds = new Map(), missing = [];
  let manifest = null;

  // Manche Browser verschieben Ogg-Dateien beim Entpacken um wenige Millisekunden. Der erste scharfe Einsatz
  // steht im Manifest, die Abweichung wird ausgeglichen.
  function align(buffer, def) {
    if (!Number.isFinite(def.onset)) return 0;
    const x = buffer.getChannelData(0), n = Math.min(x.length, Math.round((def.onset + 0.05) * buffer.sampleRate));
    for (let i = 0; i < n; i++) if (Math.abs(x[i]) > 0.1) { const off = i / buffer.sampleRate - def.onset; return Math.abs(off) > 0.0012 && Math.abs(off) < 0.04 ? off : 0; }
    return 0;
  }

  async function one(name, def, decoder) {
    try {
      const r = await fetch(new URL(def.file, BASE));
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const buffer = await decoder.decodeAudioData(await r.arrayBuffer());
      const off = align(buffer, def), end = buffer.duration;
      const variants = (def.variants || [[0, end]]).map(([t, len]) => { const a = Math.max(0, t + off); return [a, Math.min(len, end - a)]; });
      sounds.set(name, { name, group: def.group, buffer, gain: Number.isFinite(def.gain) ? def.gain : 1, loop: def.loop || null, variants });
    } catch (e) { missing.push(name); if (missing.length <= 3) console.warn(`[klang] ${name} fehlt:`, e.message || e); }
  }

  async function load(context) {
    const Offline = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
    const decoder = context || (Offline ? new Offline(1, 1, 48000) : null);
    if (!decoder) { onProgress?.(1); return false; }
    try {
      const r = await fetch(new URL('manifest.json?v=' + VERSION, BASE));
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      manifest = await r.json();
    } catch (e) { console.warn('[klang] Manifest fehlt, das Spiel läuft stumm:', e.message || e); onProgress?.(1); return false; }
    const todo = Object.entries(manifest.sounds || {}).sort((a, b) => ORDER.indexOf(a[1].group) - ORDER.indexOf(b[1].group));
    let next = 0, done = 0;
    const worker = async () => {
      while (next < todo.length) {
        const [name, def] = todo[next++];
        await one(name, def, decoder);
        try { onProgress?.(++done / todo.length); } catch { /* Anzeige ist nicht unser Problem */ }
      }
    };
    await Promise.all(Array.from({ length: PARALLEL }, worker));
    return true;
  }

  return { load, get: (name) => sounds.get(name) || null, has: (name) => sounds.has(name), names: () => [...sounds.keys()], missing, get manifest() { return manifest; } };
}
