// Radar oben links: Ausschnitt der Anlage, dreht sich mit dem Spieler.
import { createPlan } from './plan.js';
import { drawMarks, drawPings } from './marks.js';

export function createRadar(canvas, map, settings) {
  const plan = createPlan(map, 'radar');
  const SCALE = 6;                 // Bildpunkte je Meter im vorgerenderten Bild
  const RANGE = 27;                // Meter vom Mittelpunkt bis zum Rand
  const base = plan.base(SCALE);
  const g = canvas.getContext('2d');
  let last = 0;

  return {
    // view = Daten des Spiels, cam = Kamera (Ort und Blickrichtung), t = Serverzeit
    draw(view, cam, t, now) {
      if (now - last < 33) return; last = now;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const css = canvas.clientWidth; if (!css) return;
      const n = Math.round(css * dpr);
      if (canvas.width !== n) { canvas.width = n; canvas.height = n; }
      const c = n / 2, s = c / RANGE;            // Bildpunkte je Meter
      const rot = settings.radarRotate ? cam.yaw : 0;
      g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, n, n);
      g.save(); g.beginPath(); g.rect(0, 0, n, n); g.clip();
      g.translate(c, c); g.rotate(rot); g.scale(s, s); g.translate(-cam.x, -cam.z);
      g.drawImage(base, plan.min[0], plan.min[1], plan.size.w, plan.size.d);
      g.save(); g.translate(plan.min[0], plan.min[1]); plan.movers(g, 1, t); g.restore();
      g.restore();

      const sin = Math.sin(rot), cos = Math.cos(rot);
      const at = (x, z) => { const dx = (x - cam.x) * s, dz = (z - cam.z) * s; return [c + dx * cos - dz * sin, c + dx * sin + dz * cos]; };
      const keep = (p, m) => [Math.min(Math.max(p[0], m), n - m), Math.min(Math.max(p[1], m), n - m)];
      const u = n / 200;

      // Bombenplätze bleiben am Rand sichtbar
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `${17 * u}px Gidole, sans-serif`;
      for (const st of plan.sites) {
        const p = keep(at(st.center[0], st.center[2]), 11 * u);
        g.lineWidth = 4 * u; g.strokeStyle = 'rgba(12,15,17,.8)'; g.strokeText(st.id, p[0], p[1]);
        g.fillStyle = '#f0c800'; g.fillText(st.id, p[0], p[1]);
      }
      drawMarks(g, { view, cam, now, u, at, keep, rot });
      drawPings(g, { pings: view.pings, u, at, keep });
    },
  };
}
