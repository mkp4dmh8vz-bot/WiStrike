// Taktgeber: ruft fn(dt) etwa hz-mal pro Sekunde auf, dt = wirklich vergangene Sekunden.
// Läuft in einem Web Worker, weil Browser normale Zeitgeber im Hintergrund-Tab stark drosseln.
// Ohne Worker (Node) wird ein normaler Zeitgeber benutzt.
const LOOP = `let timer = 0, next = 0, step = 0;
const tick = () => { postMessage(0); next += step; const now = performance.now(); if (next < now) next = now; timer = setTimeout(tick, next - now); };
onmessage = (e) => { clearTimeout(timer); if (e.data > 0) { step = 1000 / e.data; next = performance.now() + step; timer = setTimeout(tick, step); } };`;

export function createTicker(hz, fn) {
  const step = 1 / hz;
  let worker = null, timer = 0, last = 0, on = false;

  const fire = () => {
    if (!on) return;
    const now = performance.now() / 1000, dt = now - last;
    if (dt < step * 0.25) return;      // nach einem Hänger stauen sich Takte, die überspringen wir
    last = now;
    fn(dt);
  };
  const loop = (next) => {
    timer = setTimeout(() => { fire(); if (on) loop(Math.max(next + step * 1000, performance.now())); }, Math.max(0, next - performance.now()));
  };
  return {
    start() {
      if (on) return;
      on = true; last = performance.now() / 1000;
      if (!worker && typeof Worker !== 'undefined' && typeof Blob !== 'undefined' && typeof document !== 'undefined') {
        try {
          const url = URL.createObjectURL(new Blob([LOOP], { type: 'text/javascript' }));
          worker = new Worker(url);
          URL.revokeObjectURL(url);
          worker.onmessage = fire;
          worker.onerror = () => { worker = null; if (on) loop(performance.now() + step * 1000); };
        } catch { worker = null; }
      }
      if (worker) worker.postMessage(hz); else loop(performance.now() + step * 1000);
    },
    stop() {
      on = false;
      clearTimeout(timer);
      if (worker) { worker.terminate(); worker = null; }
    },
  };
}
