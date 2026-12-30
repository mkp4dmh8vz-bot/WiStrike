// Große Karte im Spiel: Eine Taste öffnet sie, ein Klick setzt einen Ping fürs eigene Team. Gelaufen wird dabei weiter.
// Solange das Spiel die Maus gefangen hält, führt sie einen eigenen Zeiger auf der Karte (pointer, siehe Input.divert).
// Ist die Maus frei, gilt der normale Mauszeiger.
import { PING } from '../core/const.js';
import { clamp } from '../core/mathx.js';
import { h, text, keyName } from './dom.js';
import { createPlan, labeler, placeNames, middle } from './plan.js';
import { drawMarks, drawPings, PING_COLOR } from './marks.js';

export function createBigMap({ root, bus, settings, mapData, onPing }) {
  const plan = createPlan(mapData, 'karte'), names = placeNames(mapData), a = middle(mapData.spawns.a), d = middle(mapData.spawns.d);
  const canvas = h('canvas', { ariaLabel: 'Karte der Anlage' }), hint = h('p');
  const el = h('div.bigmap', { hidden: true }, h('div.bm-in', h('header', h('h2', 'Karte'), hint), canvas));
  canvas.style.setProperty('--seiten', (plan.size.w / plan.size.d).toFixed(4));
  root.append(el);
  const g = canvas.getContext('2d'), cur = { x: 0, z: 0 };   // cur = Zeiger in Metern
  let base = null, scale = 1, dpr = 1, last = 0;
  new ResizeObserver(() => { base = null; }).observe(canvas);

  const X = (x) => (x - plan.min[0]) * scale, Z = (z) => (z - plan.min[1]) * scale;
  // Festes Bild in Bildschirmgröße, die Beschriftung gleich mit hinein
  function layout() {
    const css = canvas.clientWidth; if (css < 10) return false;
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    canvas.width = Math.round(css * dpr); scale = canvas.width / plan.size.w; canvas.height = Math.round(plan.size.d * scale);
    base = plan.base(scale);
    const u = Math.max(11 * dpr, canvas.width / 78), label = labeler(base.getContext('2d'), { X, Z, width: canvas.width, halo: 'rgba(28,34,37,.85)' });
    for (const s of mapData.sites) label(s.id, s.center[0], s.center[2], u * 3.2, '#f0c800');
    label('Start Saboteure', a[0], a[1], u, '#f3b660'); label('Start Werkschutz', d[0], d[1], u, '#86c1f3');
    for (const p of names) label(p.name, p.x, p.z, u, '#f4f7f6');
    return true;
  }

  const put = (x, z) => { cur.x = clamp(x, plan.min[0] + 1, plan.max[0] - 1); cur.z = clamp(z, plan.min[1] + 1, plan.max[1] - 1); };
  const set = () => { if (!onPing(cur.x, cur.z)) bus.emit('ui', { kind: 'deny' }); };
  // Gefangene Maus: Tempo folgt der eingestellten Empfindlichkeit
  const pointer = {
    move(dx, dy) { const k = (clamp((settings.sens || 2) / 2, 0.4, 2.5) * plan.size.w) / (canvas.clientWidth || 1000); put(cur.x + dx * k, cur.z + dy * k); },
    click(button) { if (button === 0) set(); },
  };
  // Freie Maus
  const free = (e) => { const b = canvas.getBoundingClientRect(); put(plan.min[0] + ((e.clientX - b.left) / b.width) * plan.size.w, plan.min[1] + ((e.clientY - b.top) / b.height) * plan.size.d); };
  canvas.addEventListener('mousemove', free);
  canvas.addEventListener('mousedown', (e) => { e.preventDefault(); if (e.button === 0) { free(e); set(); } });

  function draw(view, cam, t, now) {
    if (now - last < 33 || (!base && !layout())) return;
    last = now;
    const u = dpr * clamp(canvas.width / dpr / 760, 1.1, 2), at = (x, z) => [X(x), Z(z)];
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, canvas.width, canvas.height); g.drawImage(base, 0, 0);
    plan.arrows(g, scale, t); plan.movers(g, scale, t);
    drawMarks(g, { view, cam, now, u, at, names: true });
    drawPings(g, { pings: view.pings, u, at, names: true });
    // Zeiger: Fadenkreuz mit freier Mitte
    const x = X(cur.x), z = Z(cur.z), i = 4 * u, o = 13 * u;
    for (const [w, c] of [[4.4 * u, 'rgba(12,15,17,.85)'], [2 * u, PING_COLOR]]) { g.strokeStyle = c; g.lineWidth = w; g.lineCap = 'round'; g.beginPath(); for (const [p, q] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { g.moveTo(x + p * i, z + q * i); g.lineTo(x + p * o, z + q * o); } g.stroke(); }
  }

  return {
    el, pointer,
    get open() { return !el.hidden; },
    show(client) {
      if (!el.hidden) return;
      text(hint, `Klick setzt einen Ping für dein Team, er verschwindet nach ${PING.time} Sekunden. ${keyName(settings.binds.map?.[0])} schließt die Karte.`);
      put(client.camera.x, client.camera.z); el.hidden = false; last = 0; bus.emit('ui', { kind: 'open' });
    },
    hide() { if (el.hidden) return; el.hidden = true; bus.emit('ui', { kind: 'close' }); },
    update(client, t) { if (!el.hidden) draw(client.view, client.camera, t, performance.now()); },
  };
}
