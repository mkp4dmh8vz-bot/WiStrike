// Radar oben links: Ausschnitt der Anlage, dreht sich mit dem Spieler.
import { TEAM } from '../core/const.js';
import { createPlan } from './plan.js';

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
      const P = (x, z) => { const dx = (x - cam.x) * s, dz = (z - cam.z) * s; return [c + dx * cos - dz * sin, c + dx * sin + dz * cos]; };
      const clampP = (p, m) => [Math.min(Math.max(p[0], m), n - m), Math.min(Math.max(p[1], m), n - m)];
      const u = n / 200;

      // Bombenplätze bleiben am Rand sichtbar
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `${17 * u}px Gidole, sans-serif`;
      for (const st of plan.sites) {
        const p = clampP(P(st.center[0], st.center[2]), 11 * u);
        g.lineWidth = 4 * u; g.strokeStyle = 'rgba(12,15,17,.8)'; g.strokeText(st.id, p[0], p[1]);
        g.fillStyle = '#f0c800'; g.fillText(st.id, p[0], p[1]);
      }

      const me = view.me, watch = view.spectate?.id ?? me.id;
      const mark = (x, z, yaw, color, big) => {
        const raw = P(x, z), p = clampP(raw, 6 * u), off = Math.hypot(p[0] - raw[0], p[1] - raw[1]) > 1;
        g.save(); g.translate(p[0], p[1]); g.rotate(rot - yaw);
        g.fillStyle = color; g.strokeStyle = 'rgba(12,15,17,.85)'; g.lineWidth = 1.4 * u;
        g.beginPath();
        if (off) g.arc(0, 0, 2.6 * u, 0, 7);
        else { const k = (big ? 7 : 5.6) * u; g.moveTo(0, -k * 1.15); g.lineTo(k * 0.78, k * 0.8); g.lineTo(0, k * 0.4); g.lineTo(-k * 0.78, k * 0.8); g.closePath(); }
        g.stroke(); g.fill(); g.restore();
      };
      for (const p of view.players) {
        if (!p.alive || p.id === watch) continue;
        const friend = p.team === me.team;
        if (!friend && !p.spotted) continue;
        mark(p.x, p.z, p.yaw, friend ? TEAM[p.team].color : '#e5484d', false);
        if (friend && p.hasBomb) { const q = clampP(P(p.x, p.z), 6 * u); g.fillStyle = '#f0c800'; g.fillRect(q[0] + 4 * u, q[1] - 8 * u, 5 * u, 5 * u); }
      }
      const b = view.bomb;
      if (b && (b.state === 'planted' || (b.state === 'dropped' && me.team === 'a'))) {
        const p = clampP(P(b.x, b.z), 6 * u), on = b.state === 'dropped' || Math.sin(now / 90) > -0.2;
        if (on) { g.fillStyle = b.state === 'planted' ? '#e5484d' : '#f0c800'; g.strokeStyle = 'rgba(12,15,17,.9)'; g.lineWidth = 1.4 * u; g.beginPath(); g.rect(p[0] - 4 * u, p[1] - 4 * u, 8 * u, 8 * u); g.stroke(); g.fill(); }
      }
      mark(cam.x, cam.z, cam.yaw, '#ffffff', true);
    },
  };
}
