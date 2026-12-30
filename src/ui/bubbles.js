// Sprechblasen der Zwillinge (Easteregg): klein, nur in der Nähe und nur, wenn man sie auch sieht.
import { fovV, clamp } from '../core/mathx.js';
import { h, text, cls } from './dom.js';

const NEAR = 15;               // weiter weg liest es ohnehin keiner (m)

// Rechnet Orte in der Halle in Bildpunkte um, gemessen von der Bildmitte (x nach rechts, y nach oben).
// deep = Abstand in Blickrichtung. Was hinter einem liegt, landet weit außerhalb links oder rechts.
export function projector(cam, H) {
  const k = H / 2 / Math.tan((fovV(cam.fov || 90) * Math.PI) / 360), sy = Math.sin(cam.yaw), cy = Math.cos(cam.yaw), sp = Math.sin(cam.pitch), cp = Math.cos(cam.pitch);
  return (px, py, pz) => {
    const dx = px - cam.x, dy = py - cam.y, dz = pz - cam.z, ahead = -dx * sy - dz * cy, right = dx * cy - dz * sy, deep = ahead * cp + dy * sp;
    return deep > 0.1 ? { x: (right / deep) * k, y: ((dy * cp - ahead * sp) / deep) * k, deep } : { x: right < 0 ? -1e5 : 1e5, y: 0, deep };
  };
}

export function createBubbles(root) {
  const all = new Map();
  function update(client, t) {
    const list = client.entities.twins, cam = client.camera;
    if (!list.length && !all.size) return;
    const W = window.innerWidth, H = window.innerHeight, look = projector(cam, H);
    // Verdeckt die Blase einen Spieler, den man sonst sähe? Dann wird sie durchsichtig, damit sich dahinter niemand versteckt.
    const covers = (e, x0, x1, y0, y1, far) => {
      if (!e.alive || Math.hypot(e.x - cam.x, e.z - cam.z) < far) return false;
      const c = look(e.x, e.y + 1, e.z); if (c.deep < 0.4) return false;
      const r = Math.abs(look(e.x, e.y + 1.9, e.z).y - c.y) + 8;
      return c.x + r > x0 && c.x - r < x1 && c.y + r > y0 && c.y - r < y1 && client.world.sees(cam, { x: e.x, y: e.y + 1.4, z: e.z }, 'sight');
    };
    for (const w of list) {
      let b = all.get(w.id);
      if (!b) { const name = h('b', w.name), say = h('span'); b = { el: root.appendChild(h(`div.bubble.b${w.id}`, name, say)), say, seen: false, at: 0, on: null }; all.set(w.id, b); }
      const q = w.head, far = Math.hypot(q.x - cam.x, q.y - cam.y, q.z - cam.z), p = look(q.x, q.y, q.z);
      const inView = !!w.text && far < NEAR && !client.view.me.zoom && p.deep > 0.4 && Math.abs(p.x) < W * 0.6 && Math.abs(p.y) < H * 0.6;
      // Steht etwas dazwischen? Achtmal je Sekunde nachsehen reicht.
      if (inView && (t >= b.at || t < b.at - 1)) { b.at = t + 0.125; b.seen = client.world.sees(cam, { x: q.x, y: q.y - 0.25, z: q.z }, 'sight'); }
      const on = inView && b.seen;
      if (on !== b.on) { b.on = on; b.el.classList.toggle('on', on); }
      if (!on) continue;
      text(b.say, w.text); cls(b.el, 'zzz', w.text === 'Zzz');
      // Im Bild halten: Der Zwilling kann direkt vor einem stehen
      const s = clamp(1.15 - far / 22, 0.5, 1.05), wide = b.el.offsetWidth * s, tall = b.el.offsetHeight * s, y = Math.min(p.y, H / 2 - tall - 14);
      cls(b.el, 'thin', client.entities.players.some((e) => covers(e, p.x - wide / 2, p.x + wide / 2, y, y + tall, far)));
      b.el.style.transform = `translate(${(W / 2 + p.x).toFixed(1)}px, ${(H / 2 - y).toFixed(1)}px) translate(-50%, -100%) scale(${s.toFixed(3)})`;
    }
    if (!list.length) { for (const b of all.values()) b.el.remove(); all.clear(); }
  }
  return { update };
}
