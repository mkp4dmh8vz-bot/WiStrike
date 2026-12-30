// Was sich auf Radar und großer Karte bewegt: Mitspieler, entdeckte Gegner, Sprengsatz und Pings.
// at(x, z) rechnet Meter in Bildpunkte um. keep(punkt, rand) zieht einen Punkt an den Rand, wenn er außerhalb liegt (Radar).
import { TEAM, PING } from '../core/const.js';

export const PING_COLOR = '#3ce6d2';
const DARK = 'rgba(12,15,17,.85)', stay = (p) => p;

// u = Größe eines Bildpunkts der Zeichen, rot = Drehung der Karte, names = Namen der Mitspieler dazuschreiben
export function drawMarks(g, { view, cam, now, u, at, keep = stay, rot = 0, names = false }) {
  const me = view.me, watch = view.spectate?.id ?? me.id;
  const mark = (x, z, yaw, color, big) => {
    const raw = at(x, z), p = keep(raw, 6 * u), off = Math.hypot(p[0] - raw[0], p[1] - raw[1]) > 1;
    g.save(); g.translate(p[0], p[1]); g.rotate(rot - yaw);
    g.fillStyle = color; g.strokeStyle = DARK; g.lineWidth = 1.4 * u;
    g.beginPath();
    if (off) g.arc(0, 0, 2.6 * u, 0, 7);
    else { const k = (big ? 7 : 5.6) * u; g.moveTo(0, -k * 1.15); g.lineTo(k * 0.78, k * 0.8); g.lineTo(0, k * 0.4); g.lineTo(-k * 0.78, k * 0.8); g.closePath(); }
    g.stroke(); g.fill(); g.restore();
    return p;
  };
  for (const p of view.players) {
    if (!p.alive || p.id === watch) continue;
    const friend = p.team === me.team;
    if (!friend && !p.spotted) continue;
    const q = mark(p.x, p.z, p.yaw, friend ? TEAM[p.team].color : '#e5484d', false);
    if (friend && p.hasBomb) { g.fillStyle = '#f0c800'; g.fillRect(q[0] + 4 * u, q[1] - 8 * u, 5 * u, 5 * u); }
    if (friend && names) write(g, p.name, q[0], q[1] + 13 * u, 10.5 * u, '#f4f7f6');
  }
  const b = view.bomb;
  if (b && (b.state === 'planted' || (b.state === 'dropped' && me.team === 'a'))) {
    const p = keep(at(b.x, b.z), 6 * u), on = b.state === 'dropped' || Math.sin(now / 90) > -0.2;
    if (on) { g.fillStyle = b.state === 'planted' ? '#e5484d' : '#f0c800'; g.strokeStyle = DARK; g.lineWidth = 1.4 * u; g.beginPath(); g.rect(p[0] - 4 * u, p[1] - 4 * u, 8 * u, 8 * u); g.stroke(); g.fill(); }
  }
  mark(cam.x, cam.z, cam.yaw, '#ffffff', true);
}

// Pings: fester Punkt mit Ring, der sich ausbreitet. Zum Schluss blenden sie aus.
export function drawPings(g, { pings, u, at, keep = stay, names = false }) {
  for (const p of pings || []) {
    const q = keep(at(p.x, p.z), 7 * u), wave = (p.age % 1.2) / 1.2, pop = 1 + 1.6 * Math.max(0, 1 - p.age / 0.3);
    g.save(); g.globalAlpha = pingFade(p);
    g.strokeStyle = PING_COLOR; g.lineWidth = 2 * u; g.beginPath(); g.arc(q[0], q[1], (6 + 15 * wave) * u, 0, 7); g.globalAlpha *= 1 - wave; g.stroke();
    g.globalAlpha = pingFade(p); g.fillStyle = PING_COLOR; g.strokeStyle = DARK; g.lineWidth = 1.8 * u; g.beginPath(); g.arc(q[0], q[1], 4.6 * u * pop, 0, 7); g.stroke(); g.fill();
    if (names) write(g, p.name, q[0], q[1] - 15 * u, 12.5 * u, PING_COLOR);
    g.restore();
  }
}
// Deckkraft: volle Stärke, in der letzten Sekunde ausblenden
export const pingFade = (p) => Math.max(0, Math.min(1, PING.time - p.age));

function write(g, txt, x, y, px, color) {
  g.font = `${px}px B612, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  g.lineWidth = px * 0.3; g.strokeStyle = 'rgba(12,15,17,.8)'; g.strokeText(txt, x, y); g.fillStyle = color; g.fillText(txt, x, y);
}
