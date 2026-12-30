// Zeichnet die Anlage von oben, direkt aus den Map-Daten.
// Wird im Hauptmenü als laufendes Anlagenbild und im Spiel als Radar und als große Karte benutzt.

export const THEMES = {
  // Leitstand-Bild im Menü: hellgrau, Farbe nur für Zustände
  leitstand: {
    floor: '#dfe3e0', low: '#c3c9c6', cover: '#a4aca9', tall: '#7b8589', wall: '#4b5458', fence: '#5f696d', platform: 'rgba(94,122,140,.20)', platformEdge: '#6d8494',
    belt: '#cdd3d0', arrow: '#7b8589', pallet: '#2f373b', load: '#59646a', crane: '#1f5fa8', site: '#8a6d00', siteFill: 'rgba(240,200,0,.20)',
    upper: '#7d919e', ride: '#4b5458', rideArrow: '#f0c800', stairs: '#eef1ef', stairsLine: '#7b8589', tree: '#2c8a4b',
  },
  // Große Karte im Spiel: dunkel und deckend, begehbare Flächen heller als alles, was im Weg steht
  karte: {
    floor: '#59666d', low: '#4c585f', cover: '#3d484e', tall: '#262d31', wall: '#d5dcda', fence: '#93a0a6', platform: 'rgba(108,150,180,.55)', platformEdge: '#a9cbe2',
    belt: '#48545a', arrow: '#8d9ba1', pallet: '#c9b18c', load: '#93836a', crane: '#6fb0ea', site: '#f0c800', siteFill: 'rgba(240,200,0,.16)',
    upper: '#38515f', ride: '#23292c', rideArrow: '#f0c800', stairs: '#8fb0c4', stairsLine: '#4b6271', tree: '#46c26f',
  },
  // Radar im Spiel: dunkel, damit helle Punkte gut zu sehen sind
  radar: {
    floor: 'rgba(120,134,142,.42)', low: 'rgba(150,164,172,.40)', cover: 'rgba(176,190,198,.55)', tall: 'rgba(30,36,40,.75)', wall: 'rgba(222,230,234,.80)', fence: 'rgba(222,230,234,.35)',
    platform: 'rgba(116,164,196,.26)', platformEdge: 'rgba(150,196,226,.75)', belt: 'rgba(150,164,172,.35)', arrow: 'rgba(222,230,234,.35)', pallet: 'rgba(222,230,234,.75)', load: 'rgba(222,230,234,.75)',
    crane: '#7fb8ec', site: '#f0c800', siteFill: 'rgba(240,200,0,.20)',
    upper: 'rgba(34,48,58,.75)', ride: 'rgba(20,25,28,.55)', rideArrow: 'rgba(240,200,0,.8)', stairs: 'rgba(190,214,230,.55)', stairsLine: 'rgba(30,36,40,.55)', tree: '#46c26f',
  },
};

function sort(map) {
  // ride = Gurte zum Mitfahren, upper und rail = Hindernisse und Geländer oben auf der Bühne
  const L = { floor: [], belt: [], low: [], cover: [], tall: [], wall: [], fence: [], platform: [], stairs: [], ride: [], upper: [], rail: [] };
  for (const c of map.colliders) {
    if (c.clip) continue;
    const [x0, y0, z0] = c.min, [x1, y1, z1] = c.max;
    const w = x1 - x0, d = z1 - z0, hgt = y1 - y0;
    if (y1 <= 0.06) { L.floor.push(c); continue; }
    if (c.ramp && hgt > 1) { L.stairs.push(c); continue; }
    if (y0 > 2.2) {
      if (c.conveyor && hgt < 0.5) L.ride.push(c);
      else if (y0 < 5.2 && hgt < 0.7 && w > 1 && d > 1) L.platform.push(c);
      else if (c.mat === 'mesh') { if (y0 < 5) L.rail.push(c); }
      else if (y0 > 3.9 && y0 < 4.7 && hgt > 0.5 && c.mat !== 'glass') L.upper.push(c);
      continue;
    }
    if (c.mat === 'mesh') { L.fence.push(c); continue; }
    if (c.conveyor || c.mat === 'roller' || c.mat === 'rubber') { L.belt.push(c); continue; }
    if (y1 < 0.75) L.low.push(c);
    else if (y1 < 1.7) L.cover.push(c);
    else if (c.mat === 'concrete' && Math.min(w, d) < 1.2 && Math.max(w, d) > 2) L.wall.push(c);
    else L.tall.push(c);
  }
  return L;
}

export function createPlan(map, themeName) {
  const T = THEMES[themeName];
  const layers = sort(map);
  const r = map.radar || {};
  let min = r.min || [map.bounds.min[0], map.bounds.min[2]];
  let max = r.max || [map.bounds.max[0], map.bounds.max[2]];
  if (themeName !== 'radar' && layers.wall.length) {
    // Nur die Halle zeigen, ohne leeren Rand
    const W = layers.wall; min = [Math.min(...W.map((c) => c.min[0])) - 1, Math.min(...W.map((c) => c.min[2])) - 1]; max = [Math.max(...W.map((c) => c.max[0])) + 1, Math.max(...W.map((c) => c.max[2])) + 1];
  }
  const size = { w: max[0] - min[0], d: max[1] - min[1] };

  // Festes Bild in gegebenem Maßstab (Bildpunkte je Meter)
  function base(scale) {
    const cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(size.w * scale)); cv.height = Math.max(1, Math.round(size.d * scale));
    const g = cv.getContext('2d');
    const X = (x) => (x - min[0]) * scale, Z = (z) => (z - min[1]) * scale;
    const fill = (list, color, grow = 0) => {
      g.fillStyle = color; g.beginPath();
      for (const c of list) g.rect(X(c.min[0]) - grow, Z(c.min[2]) - grow, (c.max[0] - c.min[0]) * scale + 2 * grow, (c.max[2] - c.min[2]) * scale + 2 * grow);
      g.fill();
    };
    fill(layers.floor, T.floor);
    for (const s of map.sites) for (const b of s.boxes) {
      const x = X(b.min[0]), z = Z(b.min[2]), w = (b.max[0] - b.min[0]) * scale, d = (b.max[2] - b.min[2]) * scale;
      g.fillStyle = T.siteFill; g.fillRect(x, z, w, d);
      g.save(); g.beginPath(); g.rect(x, z, w, d); g.clip();
      g.strokeStyle = T.site; g.globalAlpha = 0.35; g.lineWidth = Math.max(1, scale * 0.12); g.beginPath();
      for (let k = -d; k < w; k += scale * 1.1) { g.moveTo(x + k, z + d); g.lineTo(x + k + d, z); }
      g.stroke(); g.restore();
      g.strokeStyle = T.site; g.lineWidth = Math.max(1, scale * 0.14); g.strokeRect(x, z, w, d);
    }
    fill(layers.low, T.low); fill(layers.belt, T.belt); fill(layers.cover, T.cover); fill(layers.tall, T.tall);
    fill(layers.wall, T.wall); fill(layers.fence, T.fence, Math.max(0, 0.6 - scale * 0.03));
    // Bühne leicht durchscheinend darüber
    g.fillStyle = T.platform; g.strokeStyle = T.platformEdge; g.lineWidth = Math.max(0.6, scale * 0.06);
    for (const c of layers.platform) g.fillRect(X(c.min[0]), Z(c.min[2]), (c.max[0] - c.min[0]) * scale, (c.max[2] - c.min[2]) * scale);
    fill(layers.ride, T.ride); fill(layers.upper, T.upper);
    // Treppen mit Stufen
    fill(layers.stairs, T.stairs); g.strokeStyle = T.stairsLine; g.lineWidth = Math.max(0.6, scale * 0.08); g.beginPath();
    for (const c of layers.stairs) {
      const x0 = X(c.min[0]), x1 = X(c.max[0]), z0 = Z(c.min[2]), z1 = Z(c.max[2]), step = scale * 0.7;
      if (c.ramp.axis === 'x') for (let x = x0 + step; x < x1; x += step) { g.moveTo(x, z0); g.lineTo(x, z1); } else for (let z = z0 + step; z < z1; z += step) { g.moveTo(x0, z); g.lineTo(x1, z); }
    }
    g.stroke(); fill(layers.rail, T.platformEdge, Math.max(0, 0.5 - scale * 0.03));
    return cv;
  }

  const out = {};
  // Bewegte Teile zeichnen. g ist schon so verschoben, dass Meter * scale passt.
  function movers(g, scale, t) {
    for (const m of map.movers) {
      out.hidden = false; m.pose(t, out);
      if (out.hidden) continue;
      const crane = m.kind !== 'pallet' && m.kind !== 'tray';
      let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9, top = 0;
      for (const b of m.boxes) { x0 = Math.min(x0, b.min[0]); z0 = Math.min(z0, b.min[2]); x1 = Math.max(x1, b.max[0]); z1 = Math.max(z1, b.max[2]); top = Math.max(top, b.max[1]); }
      if (m.load === 'baum') {                               // Weihnachtsbaum im Kreisel: grüner Punkt mit gelber Mitte
        const x = (out.x - min[0]) * scale, z = (out.z - min[1]) * scale;
        g.fillStyle = T.tree; g.beginPath(); g.arc(x, z, scale * 0.95, 0, 7); g.fill(); g.fillStyle = '#f0c800'; g.beginPath(); g.arc(x, z, scale * 0.32, 0, 7); g.fill();
        continue;
      }
      const px = (out.x + x0 - min[0]) * scale, pz = (out.z + z0 - min[1]) * scale;
      g.fillStyle = crane ? T.crane : top > 0.4 ? T.pallet : T.load;
      g.fillRect(px, pz, (x1 - x0) * scale, (z1 - z0) * scale);
    }
  }

  // Laufende Pfeile auf den Förderstrecken, auf den Gurten zum Mitfahren kräftiger
  function arrows(g, scale, t) { lane(g, scale, t, layers.belt, T.arrow, 0.13, 0.28); lane(g, scale, t, layers.ride, T.rideArrow, 0.22, 0.42); }
  function lane(g, scale, t, list, color, width, size) {
    g.strokeStyle = color; g.lineWidth = Math.max(1, scale * width); g.beginPath();
    const a = scale * size;
    for (const c of list) {
      if (!c.conveyor) continue;
      const [vx, , vz] = c.conveyor, v = Math.hypot(vx, vz); if (!v) continue;
      const ux = vx / v, uz = vz / v;
      const w = c.max[0] - c.min[0], d = c.max[2] - c.min[2];
      const L = Math.abs(ux) > 0.5 ? w : d; if (L < 1.2) continue;
      const cx = (c.min[0] + c.max[0]) / 2, cz = (c.min[2] + c.max[2]) / 2, step = 2.4;
      const n = Math.max(1, Math.floor(L / step));
      for (let i = 0; i < n; i++) {
        let s = ((i + ((t * v) / step) % 1) / n) * L - L / 2;
        const x = (cx + ux * s - min[0]) * scale, z = (cz + uz * s - min[1]) * scale;
        g.moveTo(x - ux * a - uz * a, z - uz * a + ux * a); g.lineTo(x, z); g.lineTo(x - ux * a + uz * a, z - uz * a - ux * a);
      }
    }
    g.stroke();
  }
  return { min, max, size, base, movers, arrows, theme: T, sites: map.sites };
}

// Beschriftung, bei der sich nichts überlappt. X und Z rechnen Meter in Bildpunkte um.
export function labeler(g, { X, Z, width, halo }) {
  const taken = [];
  return (txt, x, z, px, color) => {
    g.font = `${px}px Gidole, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    const w = g.measureText(txt).width / 2 + px * 0.3, hh = px * 0.62, bx = X(x), by = Z(z);
    if (bx - w < 0 || bx + w > width || taken.some((r) => Math.abs(r[0] - bx) < r[2] + w && Math.abs(r[1] - by) < r[3] + hh)) return;
    taken.push([bx, by, w, hh]);
    g.lineWidth = px * 0.22; g.strokeStyle = halo; g.lineJoin = 'round'; g.strokeText(txt, bx, by); g.fillStyle = color; g.fillText(txt, bx, by);
  };
}
// Ortsnamen, die auf die Karte gehören. Auf einem Bombenplatz steht schon der Buchstabe
export function placeNames(map) {
  const coversSite = (p) => map.sites.some((s) => Math.abs((p.min[0] + p.max[0]) / 2 - s.center[0]) < 7 && Math.abs((p.min[2] + p.max[2]) / 2 - s.center[2]) < 4);
  return (map.places || []).filter((p) => p.label !== false && !/^Unter|^Platz/.test(p.name) && p.max[0] - p.min[0] > 7 && !coversSite(p)).map((p) => ({ name: p.name, x: (p.min[0] + p.max[0]) / 2, z: (p.min[2] + p.max[2]) / 2 + (p.dz || 0) }));
}
export const middle = (list) => { const s = list.reduce((a, p) => [a[0] + p.x, a[1] + p.z], [0, 0]); return [s[0] / list.length, s[1] / list.length]; };

// Laufendes Anlagenbild fürs Hauptmenü
export function plantView(canvas, map) {
  const plan = createPlan(map, 'leitstand');
  let base = null, scale = 1, ox = 0, oy = 0, raf = 0, last = 0;
  const g = canvas.getContext('2d');
  function layout() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2), b = canvas.getBoundingClientRect();
    if (b.width < 10) return false;
    canvas.width = Math.round(b.width * dpr); canvas.height = Math.round(b.height * dpr);
    scale = Math.min((canvas.width - 24 * dpr) / plan.size.w, (canvas.height - 24 * dpr) / plan.size.d);
    ox = (canvas.width - plan.size.w * scale) / 2; oy = (canvas.height - plan.size.d * scale) / 2;
    base = plan.base(scale);
    return true;
  }
  const ro = new ResizeObserver(() => { base = null; });
  ro.observe(canvas);
  const names = placeNames(map), a = middle(map.spawns.a), d = middle(map.spawns.d);
  function draw(now) {
    raf = requestAnimationFrame(draw);
    if (now - last < 33) return; last = now;
    if (!base && !layout()) return;
    const t = now / 1000;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, canvas.width, canvas.height);
    g.drawImage(base, ox, oy);
    g.save(); g.translate(ox, oy); plan.arrows(g, scale, t); plan.movers(g, scale, t); g.restore();
    const u = Math.max(12, Math.min(canvas.width, canvas.height * 1.5) / 62);
    const label = labeler(g, { X: (x) => ox + (x - plan.min[0]) * scale, Z: (z) => oy + (z - plan.min[1]) * scale, width: canvas.width, halo: 'rgba(223,227,224,.9)' });
    for (const s of map.sites) label(s.id, s.center[0], s.center[2], u * 3.4, '#2b3135');
    label('Saboteure', a[0], a[1], u * 1.25, '#9a5b00'); label('Werkschutz', d[0], d[1], u * 1.25, '#174f8c');
    for (const p of names) label(p.name, p.x, p.z, u * 0.92, '#3c454a');
  }
  return {
    start() { if (!raf) raf = requestAnimationFrame(draw); },
    stop() { cancelAnimationFrame(raf); raf = 0; },
    dispose() { this.stop(); ro.disconnect(); },
  };
}
