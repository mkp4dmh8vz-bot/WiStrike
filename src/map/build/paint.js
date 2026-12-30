// Malt alle Aufdrucke in einen gemeinsamen Atlas: Kartonstapel, Schilder, Bildschirme, Schranktüren. Alles erfunden.
import * as THREE from 'three';
import { rng } from '../../core/mathx.js';
import { LOADS } from '../loads.js';

const F = (px, w = 700) => `${w} ${px}px "Helvetica Neue", Arial, "Liberation Sans", sans-serif`;
const BRANDS = [['NORDKORN', '#b5372a', '#f3e7cf'], ['ALPENQUELL', '#1c67a8', '#e9f3fb'], ['TOMATELLA', '#c23a1f', '#fbeee0'], ['BOHNWERK', '#4a2c1a', '#e9d8b8'], ['PAPIERFUCHS', '#2f7d4f', '#eef5ea'], ['KEKSHAUS', '#c98a1b', '#fff4dc'],
  ['ZUCKERHOF', '#7a3b7e', '#f6ebf5'], ['FRISCHLING', '#3b8f3a', '#f2f8e6'], ['WEISSRAUSCH', '#2b4f9e', '#eef1fa'], ['PFANNENGLÜCK', '#d06a1a', '#fdf0e2'], ['MILCHKUHLE', '#5a7fa3', '#ffffff'], ['SUPPENTOPF', '#9c2f45', '#fbeceb']];

export function paintAtlas(aniso) {
  const W = 4096, H = 2048, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const c = cv.getContext('2d'); c.fillStyle = '#8a8d8f'; c.fillRect(0, 0, W, H); c.textAlign = 'center'; c.textBaseline = 'middle';
  const rects = {}, jobs = [];
  const put = (name, w, h, draw) => jobs.push({ name, w, h, draw });
  // Erst alles sammeln, dann nach Höhe sortiert in Reihen setzen. draw bekommt den Ursprung links oben
  const pack = () => {
    let px = 2, py = 2, row = 0;
    for (const { name, w, h, draw } of jobs.sort((a, b) => b.h - a.h)) {
      if (px + w + 4 > W) { px = 2; py += row + 4; row = 0; }
      if (py + h > H) throw new Error('Atlas voll bei ' + name);
      c.save(); c.translate(px, py); c.beginPath(); c.rect(-2, -2, w + 4, h + 4); c.clip(); draw(c, w, h); c.restore();
      rects[name] = [px / W, py / H, (px + w) / W, (py + h) / H]; px += w + 4; row = Math.max(row, h);
    }
  };

  // -------------------------------------------------------------- Ladungen: lange Seite, kurze Seite, oben
  const K = 230, loads = Object.entries(LOADS).filter(([, l]) => !['leer', 'stapel', 'baum'].includes(l.kind));
  loads.forEach(([id, L], n) => {
    const rand = rng(977 + n * 131), h = Math.round((L.h - 0.15) * K), foil = L.kind === 'misch' || (L.kind === 'karton' && rand() < 0.55);
    const b1 = Math.floor(rand() * 12), white = rand() < 0.3, cols = L.kind === 'kisten' ? [3, 2] : [2 + Math.floor(rand() * 2), 2];
    [['l', 276, cols[0]], ['s', 184, cols[1]]].forEach(([side, w, nx]) => put(`${id}.${side}`, w, h, (g) => {
      if (L.kind === 'kisten') crates(g, w, h, L.layers, nx, n);
      else if (L.kind === 'trays') trays(g, w, h, L.layers);
      else if (L.kind === 'misch') mixed(g, w, h, rand);
      else for (let r = 0; r < L.layers; r++) for (let k = 0, m = (r % 2) && L.layers > 4 ? nx + (side === 'l' ? 1 : 0) : nx; k < m; k++) carton(g, (k * w) / m, (r * h) / L.layers, w / m, h / L.layers, b1, white, rand);
      if (foil) wrap(g, w, h, rand);
      const sh = g.createLinearGradient(0, 0, 0, h); sh.addColorStop(0, 'rgba(255,255,255,.05)'); sh.addColorStop(1, 'rgba(0,0,0,.16)'); g.fillStyle = sh; g.fillRect(0, 0, w, h);
    }));
    put(`${id}.t`, 138, 92, (g, w, h2) => { for (let i = 0; i < cols[0]; i++) for (let j = 0; j < 2; j++) { g.fillStyle = L.kind === 'kisten' ? '#3b4a5c' : L.kind === 'trays' ? '#59636c' : shade(white ? '#d9d6cf' : '#b48a5c', 0.92 + rand() * 0.14); g.fillRect((i * w) / cols[0], (j * h2) / 2, w / cols[0], h2 / 2); g.fillStyle = 'rgba(120,85,45,.5)'; if (L.mat === 'cardboard') g.fillRect((i * w) / cols[0], ((j + 0.44) * h2) / 2, w / cols[0], h2 * 0.05); g.strokeStyle = 'rgba(30,20,10,.55)'; g.strokeRect((i * w) / cols[0], (j * h2) / 2, w / cols[0], h2 / 2); } if (foil) wrap(g, w, h2, rand); });
  });

  // -------------------------------------------------------------- Kleine Kartons für Trays: sechs Ansichten
  for (let i = 0; i < 6; i++) put(`k${i}`, 96, 64, (g, w, h) => carton(g, 0, 0, w, h, i * 2, i % 3 === 1, rng(50 + i)));

  // -------------------------------------------------------------- Schilder
  const plate = (g, w, h, bg, fg = null, r = 0.08) => { g.fillStyle = bg; g.fillRect(-2, -2, w + 4, h + 4); if (fg) { g.strokeStyle = fg; g.lineWidth = h * 0.035; g.strokeRect(h * r, h * r, w - 2 * h * r, h - 2 * h * r); } };
  const text = (g, s, x, y, px2, color, w = 700, max) => { g.fillStyle = color; g.font = F(px2, w); g.fillText(s, x, y, max); };
  const arrow = (g, x, y, s, dir, color) => { g.save(); g.translate(x, y); g.rotate(dir); g.fillStyle = color; g.beginPath(); g.moveTo(s, 0); g.lineTo(0, -s * 0.72); g.lineTo(0, -s * 0.28); g.lineTo(-s, -s * 0.28); g.lineTo(-s, s * 0.28); g.lineTo(0, s * 0.28); g.lineTo(0, s * 0.72); g.fill(); g.restore(); };
  for (const [id, bg] of [['A', '#c9471f'], ['B', '#1f66b0']]) {
    put('site' + id, 256, 256, (g, w, h) => { plate(g, w, h, bg, '#ffffff', 0.06); text(g, id, w / 2, h * 0.54, h * 0.82, '#ffffff', 800); });
    for (const [k, dir] of [['L', Math.PI], ['R', 0], ['U', -Math.PI / 2]]) put(`to${id}${k}`, 360, 150, (g, w, h) => { plate(g, w, h, bg, '#ffffff', 0.07); text(g, id, k === 'L' ? w * 0.7 : w * 0.3, h * 0.54, h * 0.78, '#ffffff', 800); arrow(g, k === 'L' ? w * 0.3 : w * 0.7, h * 0.5, h * 0.27, dir, '#ffffff'); });
  }
  for (const n of [1, 2, 3, 5]) put('gasse' + n, 420, 130, (g, w, h) => { plate(g, w, h, '#f2b200', '#1a1c1e', 0.07); text(g, 'GASSE ' + n, w / 2, h * 0.54, h * 0.58, '#1a1c1e', 800); });
  for (const n of [1, 2, 3, 4]) put('com' + n, 420, 130, (g, w, h) => { plate(g, w, h, '#23303b'); text(g, 'COM', w * 0.33, h * 0.54, h * 0.6, '#dfe6ea', 800); text(g, '0' + n, w * 0.76, h * 0.54, h * 0.72, '#f2b200', 800); });
  for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 9]) put('tor' + n, 110, 110, (g, w, h) => { plate(g, w, h, '#23303b'); text(g, String(n), w / 2, h * 0.55, h * 0.82, '#ffffff', 800); });
  const label = (name, s, bg = '#f4f5f4', fg = '#23303b', w = 520, h = 84) => put(name, w, h, (g) => { plate(g, w, h, bg, fg, 0.09); text(g, s, w / 2, h * 0.54, h * 0.5, fg, 700, w * 0.88); });
  label('leitstand', 'LEITSTAND'); label('depal', 'DEPALLETIERUNG'); label('nordgang', 'EINLAGERUNG'); label('wareneingang', 'WARENEINGANG', '#23303b', '#ffffff'); label('warenausgang', 'WARENAUSGANG', '#23303b', '#ffffff');
  label('zutritt', 'ZUTRITT NUR FÜR BEFUGTE', '#ffffff', '#b1241b'); label('achtung', 'ACHTUNG AUTOMATIKBETRIEB', '#f2b200', '#1a1c1e'); label('traylager', 'TRAY-LAGER'); label('server', 'SERVER · USV'); label('technik', 'SCHALTRAUM 2'); label('kontur', 'KONTURENKONTROLLE'); label('kreisel', 'PALETTENKREISEL');
  put('firma', 900, 110, (g, w, h) => { plate(g, w, h, '#23303b'); g.fillStyle = '#f2b200'; for (let i = 0; i < 4; i++) { g.save(); g.translate(26 + i * 24, h / 2); g.transform(1, 0, -0.45, 1, 0, 0); g.fillRect(-6, -h * 0.28, 13, h * 0.56); g.restore(); } text(g, 'WISTRIKE LOGISTIKZENTRUM', w * 0.56, h * 0.54, h * 0.47, '#ffffff', 800, w * 0.8); });
  put('ausgang', 220, 100, (g, w, h) => { plate(g, w, h, '#0c8a45'); arrow(g, w * 0.72, h * 0.5, h * 0.27, 0, '#ffffff'); g.fillStyle = '#ffffff'; g.fillRect(w * 0.4, h * 0.2, h * 0.34, h * 0.6); g.beginPath(); g.arc(w * 0.22, h * 0.28, h * 0.09, 0, 7); g.fill(); g.lineWidth = h * 0.09; g.strokeStyle = '#ffffff'; g.lineCap = 'round'; g.beginPath(); g.moveTo(w * 0.21, h * 0.4); g.lineTo(w * 0.2, h * 0.6); g.lineTo(w * 0.29, h * 0.82); g.moveTo(w * 0.2, h * 0.6); g.lineTo(w * 0.11, h * 0.76); g.moveTo(w * 0.1, h * 0.5); g.lineTo(w * 0.21, h * 0.42); g.lineTo(w * 0.32, h * 0.52); g.stroke(); });
  put('gefahr', 100, 100, (g, w, h) => { g.fillStyle = '#f4f5f4'; g.fillRect(0, 0, w, h); g.fillStyle = '#1a1c1e'; tri(g, w / 2, h * 0.56, h * 0.5); g.fillStyle = '#f2b200'; tri(g, w / 2, h * 0.57, h * 0.4); text(g, '!', w / 2, h * 0.63, h * 0.46, '#1a1c1e', 800); });
  put('verbot', 100, 100, (g, w, h) => { g.fillStyle = '#f4f5f4'; g.fillRect(0, 0, w, h); g.lineWidth = 11; g.strokeStyle = '#b1241b'; g.beginPath(); g.arc(50, 50, 38, 0, 7); g.moveTo(24, 24); g.lineTo(76, 76); g.stroke(); g.fillStyle = '#1a1c1e'; g.beginPath(); g.arc(50, 28, 6, 0, 7); g.fill(); g.fillRect(43, 36, 14, 22); g.fillRect(44, 56, 5, 20); g.fillRect(51, 56, 5, 20); });
  put('loescher', 100, 100, (g, w, h) => { plate(g, w, h, '#b1241b', '#ffffff', 0.08); g.fillStyle = '#ffffff'; g.fillRect(42, 38, 20, 40); g.fillRect(47, 26, 10, 12); g.fillRect(36, 24, 26, 6); });

  // -------------------------------------------------------------- Schaltschranktür, Bedienpanel, Bildschirme
  for (const v of [0, 1, 2]) put('schrank' + v, 128, 336, (g, w, h) => {
    g.fillStyle = '#c9cdce'; g.fillRect(-2, -2, w + 4, h + 4); g.strokeStyle = '#7e868a'; g.lineWidth = 2; g.strokeRect(5, 5, w - 10, h - 34); g.fillStyle = '#4b5257'; g.fillRect(0, h - 24, w, 26);
    g.fillStyle = '#3a4045'; g.fillRect(w - 20, h * 0.42, 6, 40); g.fillStyle = '#e9ecec'; g.fillRect(14, 16, 54, 16); text(g, `+S${v + 1}.0${v + 4}`, 41, 25, 12, '#23303b');
    if (v === 0) { g.fillStyle = '#f2b200'; g.fillRect(w * 0.42, h * 0.2, 30, 30); g.fillStyle = '#b1241b'; g.beginPath(); g.arc(w * 0.42 + 15, h * 0.2 + 15, 11, 0, 7); g.fill(); g.fillStyle = '#7d1610'; g.fillRect(w * 0.42 + 12, h * 0.2 + 5, 6, 20); }
    if (v === 1) { g.fillStyle = '#14202b'; g.fillRect(26, 62, 68, 46); g.fillStyle = '#4fd08a'; g.fillRect(32, 70, 30, 5); g.fillStyle = '#8fb6d6'; g.fillRect(32, 80, 50, 4); g.fillRect(32, 88, 42, 4); for (let i = 0; i < 4; i++) { g.fillStyle = ['#2fae5e', '#d8dcdc', '#e0b000', '#b1241b'][i]; g.beginPath(); g.arc(36 + i * 17, 124, 6, 0, 7); g.fill(); } }
    if (v === 2) { g.fillStyle = '#6d757a'; for (let i = 0; i < 9; i++) g.fillRect(28, 210 + i * 7, 66, 3); for (let i = 0; i < 7; i++) g.fillRect(28, 60 + i * 7, 66, 3); }
    g.save(); g.translate(20, h * 0.62); g.fillStyle = '#f2b200'; tri(g, 14, 12, 13); g.fillStyle = '#1a1c1e'; g.fillRect(12, 6, 3, 11); g.restore();
  });
  const scr = (name, draw) => put(name, 320, 180, (g, w, h) => { g.fillStyle = '#0d1a26'; g.fillRect(-2, -2, w + 4, h + 4); g.fillStyle = '#16324a'; g.fillRect(0, 0, w, 18); g.textAlign = 'left'; text(g, 'WISTRIKE LEITSYSTEM', 8, 10, 10, '#9fc4e0'); g.textAlign = 'center'; draw(g, w, h); });
  scr('bild0', (g, w) => { g.lineWidth = 5; g.strokeStyle = '#38a3d8'; g.strokeRect(70, 78, 130, 38); for (let i = 0; i < 14; i++) { g.fillStyle = ['#4fd08a', '#4fd08a', '#f2b200', '#4fd08a'][i % 4]; g.fillRect(66 + ((i * 41) % 130), i % 2 ? 74 : 112, 10, 8); } g.fillStyle = '#29465e'; for (let i = 0; i < 6; i++) g.fillRect(56, 28 + i * 7, 150, 4); g.fillStyle = '#4fd08a'; for (let i = 0; i < 4; i++) g.fillRect(230 + i * 21, 130, 16, 30); g.fillStyle = '#e25b3a'; g.fillRect(232, 40, 60, 22); text(g, 'STÖRUNG', 262, 51, 11, '#ffffff'); });
  scr('bild1', (g) => { for (let i = 0; i < 22; i++) { const v = 24 + 70 * Math.abs(Math.sin(i * 0.7)) + 20 * Math.sin(i * 0.23); g.fillStyle = i % 5 ? '#3b8fc4' : '#4fd08a'; g.fillRect(16 + i * 13, 160 - v, 9, v); } });
  scr('bild2', (g) => { for (let i = 0; i < 9; i++) { g.fillStyle = i % 2 ? '#122637' : '#183249'; g.fillRect(8, 26 + i * 16, 304, 15); g.fillStyle = ['#4fd08a', '#4fd08a', '#e25b3a', '#4fd08a', '#f2b200'][i % 5]; g.fillRect(14, 30 + i * 16, 8, 7); g.fillStyle = '#7fa6c4'; g.fillRect(30, 31 + i * 16, 90 + ((i * 37) % 60), 5); g.fillRect(230, 31 + i * 16, 50, 5); } });
  scr('bild3', (g) => { for (let a = 0; a < 3; a++) for (let i = 0; i < 26; i++) for (let j = 0; j < 9; j++) { g.fillStyle = ((i * 7 + j * 13 + a * 5) % 9) < 6 ? '#2f86b8' : '#17303f'; g.fillRect(14 + i * 11, 28 + a * 50 + j * 4.6, 9, 3.6); } });
  put('monitorrueck', 32, 32, (g, w, h) => { g.fillStyle = '#1c2024'; g.fillRect(0, 0, w, h); });

  pack();
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.flipY = false; tex.anisotropy = aniso; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true;
  return { tex, rect: (n) => { if (!rects[n]) throw new Error('Kein Atlasbild ' + n); return rects[n]; } };
}

const shade = (hex, f) => { const v = parseInt(hex.slice(1), 16); return `rgb(${[16, 8, 0].map((s) => Math.min(255, Math.round(((v >> s) & 255) * f))).join(',')})`; };
const tri = (g, x, y, r) => { g.beginPath(); g.moveTo(x, y - r); g.lineTo(x + r * 0.95, y + r * 0.66); g.lineTo(x - r * 0.95, y + r * 0.66); g.fill(); };

function carton(g, x, y, w, h, brand, white, rand) {
  const [name, main, light] = BRANDS[brand % BRANDS.length], base = white ? '#dcd9d2' : '#b78c5d', f = 0.9 + rand() * 0.16;
  g.save(); g.translate(x, y); g.beginPath(); g.rect(0, 0, w, h); g.clip();
  g.fillStyle = shade(base, f); g.fillRect(0, 0, w, h);
  g.fillStyle = 'rgba(80,50,20,.05)'; for (let i = 0; i < w; i += 3) g.fillRect(i, 0, 1, h);
  const kind = Math.floor(rand() * 5);
  if (kind === 0) { g.fillStyle = main; g.fillRect(0, h * 0.18, w, h * 0.5); }
  if (kind === 1) { g.fillStyle = main; g.beginPath(); g.moveTo(0, h); g.lineTo(0, h * 0.55); g.lineTo(w, h * 0.3); g.lineTo(w, h); g.fill(); }
  g.fillStyle = kind < 2 ? light : main; g.font = F(Math.min(h * 0.24, w * 0.15), 800); g.fillText(name, w * 0.5, h * 0.42, w * 0.84);
  g.globalAlpha = 0.75; g.font = F(Math.min(h * 0.1, w * 0.07), 600); g.fillText(['12 x 500 g', '6 x 1 l', '24 x 330 ml', '10 x 250 g'][Math.floor(rand() * 4)], w * 0.5, h * 0.6, w * 0.7); g.globalAlpha = 1;
  g.fillStyle = 'rgba(214,190,140,.55)'; g.fillRect(0, 0, w, h * 0.05);                        // Klebeband von oben
  if (rand() < 0.7) { const lw = w * 0.24, lh = h * 0.26, lx = w * 0.7, ly = h * 0.68; g.fillStyle = '#f3f3ef'; g.fillRect(lx, ly, lw, lh); g.fillStyle = '#26282a'; for (let i = 0; i < 11; i++) g.fillRect(lx + lw * 0.1 + i * lw * 0.073, ly + lh * 0.15, lw * (i % 3 ? 0.025 : 0.05), lh * 0.5); g.fillRect(lx + lw * 0.1, ly + lh * 0.74, lw * 0.6, lh * 0.08); }
  if (rand() < 0.5) { g.fillStyle = 'rgba(40,30,20,.7)'; const s = h * 0.09; for (const k of [0, 1]) { const ax = w * 0.08 + k * s * 1.6, ay = h * 0.74; tri(g, ax + s * 0.5, ay + s * 0.4, s * 0.6); g.fillRect(ax + s * 0.3, ay + s * 0.6, s * 0.4, s); } }
  const e = g.createLinearGradient(0, 0, 0, h); e.addColorStop(0, 'rgba(255,255,255,.18)'); e.addColorStop(0.07, 'rgba(255,255,255,0)'); e.addColorStop(0.9, 'rgba(0,0,0,0)'); e.addColorStop(1, 'rgba(20,10,0,.34)'); g.fillStyle = e; g.fillRect(0, 0, w, h);
  g.strokeStyle = 'rgba(28,18,8,.72)'; g.lineWidth = 2.2; g.strokeRect(0, 0, w, h);
  g.restore();
}
function mixed(g, w, h, rand) {                       // Mischpalette: jede Reihe andere Ware
  let y = 0; while (y < h - 8) { const rh = Math.min(h - y, 34 + rand() * 46); let x = 0; const hh = h - (y + rh) < 24 ? h - y : rh; while (x < w - 6) { let cw = 52 + rand() * 74; if (w - x - cw < 34) cw = w - x; carton(g, x, y, cw, hh, Math.floor(rand() * 12), rand() < 0.35, rand); x += cw; } y += hh; }
}
function crates(g, w, h, layers, nx, n) {
  const cs = n % 2 ? ['#2a62a6', '#1f4a80'] : ['#a83a22', '#7c2a18'];
  for (let r = 0; r < layers; r++) for (let k = 0; k < nx; k++) {
    const x = (k * w) / nx, y = (r * h) / layers, a = w / nx, b = h / layers; g.fillStyle = cs[0]; g.fillRect(x, y, a, b); g.fillStyle = cs[1]; g.fillRect(x + a * 0.08, y + b * 0.42, a * 0.84, b * 0.42); g.fillStyle = '#16181a'; g.fillRect(x + a * 0.3, y + b * 0.12, a * 0.4, b * 0.18);
    g.fillStyle = '#f2ede0'; g.font = F(b * 0.24, 800); g.fillText(n % 2 ? 'QUELLA' : 'HOPFENAU', x + a / 2, y + b * 0.64, a * 0.74); g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 2; g.strokeRect(x, y, a, b);
  }
}
function trays(g, w, h, layers) { for (let r = 0; r < layers; r++) { const y = (r * h) / layers, b = h / layers; g.fillStyle = '#59646d'; g.fillRect(0, y, w, b); g.fillStyle = '#79858f'; g.fillRect(0, y, w, b * 0.24); g.fillStyle = '#23282d'; g.fillRect(0, y + b * 0.86, w, b * 0.14); for (let i = 0; i < 9; i++) g.fillRect((i + 0.3) * (w / 9), y + b * 0.4, w / 22, b * 0.26); } }
function wrap(g, w, h, rand) {                        // Stretchfolie: helle schräge Schleier
  g.fillStyle = 'rgba(225,236,242,.10)'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 26; i++) { const y = rand() * h, d = (rand() - 0.5) * h * 0.2, a = 0.05 + rand() * 0.16; g.strokeStyle = `rgba(245,250,253,${a})`; g.lineWidth = 0.6 + rand() * 3.4; g.beginPath(); g.moveTo(0, y); g.quadraticCurveTo(w / 2, y + d * 0.2 + (rand() - 0.5) * 8, w, y + d); g.stroke(); }
}
