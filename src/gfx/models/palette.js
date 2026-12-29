// Werkstoffliste der Modelle. Jede Ecke eines Modells trägt nur eine Nummer, Farbe und Glanz stehen hier.
// Reihenfolge nicht ändern (die Nummern stecken in den GLB-Dateien), Neues hinten anhängen.
//
// color  Farbe als sRGB-Hexzahl       metal 0..1     rough 0..1 (0 = spiegelnd)
// detail Feinstruktur: 0 glatt, 1 Metall, 2 Kunststoff, 3 Holz, 4 Gewebe        bump Tiefe der Struktur (1 = normal)
// wear   was an Kanten durchscheint: 0 nichts, 1 blankes Metall, 2 aufgehellt, 3 helles Holz      amount 0..1 Stärke
// glow   Leuchtkraft
const P = (name, color, metal, rough, detail, bump, wear, amount, glow = 0) => ({ name, color, metal, rough, detail, bump, wear, amount, glow });

export const PALETTE = [
  P('steel_black', 0x55585e, 0.92, 0.46, 1, 1.0, 1, 0.55),
  P('steel_dark', 0x6d7076, 0.95, 0.40, 1, 1.0, 1, 0.50),
  P('steel', 0x9a9b9d, 1.0, 0.33, 1, 0.8, 1, 0.35),
  P('steel_bright', 0xc9c8c4, 1.0, 0.22, 1, 0.5, 0, 0.0),
  P('alu_black', 0x3f4247, 0.75, 0.50, 1, 0.7, 1, 0.60),
  P('alu_grey', 0x8b8f94, 0.85, 0.44, 1, 0.7, 1, 0.40),
  P('poly_black', 0x2b2d30, 0.0, 0.62, 2, 1.0, 2, 0.55),
  P('poly_grey', 0x55595e, 0.0, 0.60, 2, 1.0, 2, 0.50),
  P('poly_tan', 0x8d7b60, 0.0, 0.62, 2, 1.0, 2, 0.45),
  P('poly_olive', 0x575d48, 0.0, 0.62, 2, 1.0, 2, 0.45),
  P('rubber', 0x1f2022, 0.0, 0.84, 2, 1.4, 2, 0.30),
  P('wood_red', 0x7c4526, 0.0, 0.44, 3, 1.0, 3, 0.50),
  P('wood_pal', 0xb88d5a, 0.0, 0.66, 3, 1.3, 3, 0.40),
  P('orange', 0xe07a1f, 0.0, 0.42, 0, 0.5, 1, 0.75),
  P('yellow', 0xf0b20a, 0.0, 0.40, 0, 0.5, 1, 0.75),
  P('blue', 0x2f66a8, 0.0, 0.42, 0, 0.5, 1, 0.70),
  P('white', 0xd9dad6, 0.0, 0.46, 0, 0.5, 1, 0.55),
  P('grey', 0xa9adae, 0.0, 0.46, 0, 0.5, 1, 0.55),
  P('red', 0xb8291d, 0.0, 0.40, 0, 0.5, 1, 0.55),
  P('green', 0x3f7a4c, 0.0, 0.48, 0, 0.5, 1, 0.55),
  P('brass', 0xd9ab5e, 1.0, 0.26, 1, 0.4, 0, 0.0),
  P('copper', 0xc98259, 1.0, 0.30, 1, 0.4, 0, 0.0),
  P('glass', 0x14161c, 0.0, 0.06, 0, 0.0, 0, 0.0),
  P('lens', 0x2a2044, 0.55, 0.05, 0, 0.0, 0, 0.0),
  P('hole', 0x060607, 0.0, 0.90, 0, 0.0, 0, 0.0),
  P('smoke_plastic', 0x4c4238, 0.0, 0.16, 0, 0.0, 2, 0.35),
  P('glow_green', 0x5dff7b, 0.0, 0.40, 0, 0.0, 0, 0.0, 1.6),
  P('glow_red', 0xff3a22, 0.0, 0.40, 0, 0.0, 0, 0.0, 2.2),
  P('glow_amber', 0xffa526, 0.0, 0.40, 0, 0.0, 0, 0.0, 1.8),
  P('fabric_black', 0x2a2b2e, 0.0, 0.92, 4, 1.0, 0, 0.0),
  P('fabric_blue', 0x24406b, 0.0, 0.90, 4, 1.0, 0, 0.0),
  P('fabric_tan', 0x7a6a50, 0.0, 0.92, 4, 1.0, 0, 0.0),
  P('fabric_orange', 0xd9661a, 0.0, 0.88, 4, 1.0, 0, 0.0),
  P('reflex', 0xd5dadd, 0.35, 0.30, 4, 0.6, 0, 0.0),
  P('blade', 0xb9bcbf, 1.0, 0.24, 1, 0.6, 1, 0.80),
  P('paper', 0xc8ab80, 0.0, 0.90, 0, 0.3, 2, 0.20),
  P('wire_red', 0xc42a20, 0.0, 0.38, 0, 0.0, 0, 0.0),
  P('wire_blue', 0x2456b0, 0.0, 0.38, 0, 0.0, 0, 0.0),
  P('steel_blued', 0x3a4150, 0.95, 0.30, 1, 0.7, 1, 0.60),
  P('steel_tan', 0x8c7c62, 0.25, 0.52, 1, 0.6, 1, 0.65),
];

export const MAT = Object.fromEntries(PALETTE.map((p, i) => [p.name, i]));

const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

// Tabelle als Zahlenfeld für die Grafikkarte: je Werkstoff drei Bildpunkte mit vier Werten
export function paletteData() {
  const n = PALETTE.length, d = new Float32Array(n * 3 * 4);
  PALETTE.forEach((p, i) => {
    const o = i * 4;
    d.set([lin(((p.color >> 16) & 255) / 255), lin(((p.color >> 8) & 255) / 255), lin((p.color & 255) / 255), p.rough], o);
    d.set([p.metal, p.detail, p.bump, p.wear], n * 4 + o);
    d.set([p.amount, p.glow, 0, 0], n * 8 + o);
  });
  return { data: d, width: n, height: 3 };
}
