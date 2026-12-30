// Ladungen auf Europaletten. Höhe h = Gesamthöhe mit Palette (0,15 m).
// Kollision (kit.js) und Optik (visual.js) lesen beide diese Tabelle, damit alles zusammenpasst.
export const PALLET_H = 0.15;

export const LOADS = {
  leer:    { h: 0.15, mat: 'wood',      kind: 'leer' },
  // Stapel aus leeren Paletten
  stapel5:  { h: 0.75, mat: 'wood', kind: 'stapel', n: 5 },
  stapel9:  { h: 1.35, mat: 'wood', kind: 'stapel', n: 9 },
  stapel14: { h: 2.10, mat: 'wood', kind: 'stapel', n: 14 },
  // halbhohe Kartonware: Deckung im Ducken
  halb1: { h: 0.95, mat: 'cardboard', kind: 'karton', layers: 3 },
  halb2: { h: 1.05, mat: 'cardboard', kind: 'karton', layers: 3 },
  halb3: { h: 1.00, mat: 'cardboard', kind: 'karton', layers: 4 },
  halb4: { h: 1.10, mat: 'cardboard', kind: 'karton', layers: 4 },
  // volle Kartonware: ganze Deckung
  voll1: { h: 1.80, mat: 'cardboard', kind: 'karton', layers: 5 },
  voll2: { h: 1.95, mat: 'cardboard', kind: 'karton', layers: 6 },
  voll3: { h: 1.85, mat: 'cardboard', kind: 'karton', layers: 5 },
  voll4: { h: 2.00, mat: 'cardboard', kind: 'karton', layers: 7 },
  voll5: { h: 1.90, mat: 'cardboard', kind: 'karton', layers: 6 },
  voll6: { h: 1.75, mat: 'cardboard', kind: 'karton', layers: 4 },
  voll7: { h: 1.88, mat: 'cardboard', kind: 'karton', layers: 5 },
  voll8: { h: 1.98, mat: 'cardboard', kind: 'karton', layers: 8 },
  // Getränkekisten und gestapelte Trays aus Kunststoff
  kiste1: { h: 1.59, mat: 'plastic', kind: 'kisten', layers: 5 },
  kiste2: { h: 1.30, mat: 'plastic', kind: 'kisten', layers: 4 },
  trays1: { h: 1.70, mat: 'plastic', kind: 'trays', layers: 14 },
  // Mischpalette, wie sie aus der Kommissioniermaschine kommt
  misch1: { h: 1.92, mat: 'cardboard', kind: 'misch', layers: 6 },
  misch2: { h: 1.86, mat: 'cardboard', kind: 'misch', layers: 6 },
  // Geschmückter Weihnachtsbaum. Höher darf er nicht werden, sonst passt er im Kreisel nicht unter dem Überstieg durch.
  // tiers = Kollision in Stufen: [halbe Breite, von, bis]
  baum: { h: 2.05, mat: 'fir', kind: 'baum', tiers: [[0.44, 0.15, 0.85], [0.33, 0.85, 1.4], [0.18, 1.4, 1.9]] },
};

export const FULL = ['voll1', 'voll2', 'voll3', 'voll4', 'voll5', 'voll6', 'voll7', 'voll8'];
export const HALF = ['halb1', 'halb2', 'halb3', 'halb4'];
