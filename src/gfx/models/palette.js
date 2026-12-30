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
  // Stoffe der Hände und Figuren, _a Saboteure, _d Werkschutz
  P('glove_a', 0x5a4c3c, 0.0, 0.88, 4, 0.8, 0, 0.0),
  P('glove_d', 0x2f4568, 0.0, 0.88, 4, 0.8, 0, 0.0),
  P('coat_a', 0x26231f, 0.0, 0.58, 2, 0.9, 0, 0.0),
  P('coat_d', 0x23272e, 0.0, 0.58, 2, 0.9, 0, 0.0),
  P('sleeve_a', 0x423b32, 0.0, 0.93, 4, 1.0, 0, 0.0),
  P('sleeve_d', 0x24406f, 0.0, 0.92, 4, 1.0, 0, 0.0),
  P('pants_a', 0x35312c, 0.0, 0.93, 4, 1.0, 0, 0.0),
  P('pants_d', 0x20304f, 0.0, 0.92, 4, 1.0, 0, 0.0),
  P('cap_a', 0xa8161c, 0.0, 0.86, 4, 0.8, 0, 0.0),
  P('cap_d', 0x24345c, 0.0, 0.86, 4, 0.8, 0, 0.0),
  P('scarf', 0x232324, 0.0, 0.94, 4, 1.0, 0, 0.0),
  P('skin', 0xb98465, 0.0, 0.58, 0, 0.0, 0, 0.0),
  P('hair', 0x2b211a, 0.0, 0.80, 4, 1.0, 0, 0.0),
  P('hivis', 0xe8e21e, 0.0, 0.80, 4, 0.8, 0, 0.0, 0.10),
  P('stripe', 0xdfe4e8, 0.10, 0.35, 4, 0.5, 0, 0.0, 0.10),
  P('boot', 0x2a2521, 0.0, 0.62, 2, 1.0, 2, 0.30),
  P('thread', 0xc9ccd0, 0.0, 0.70, 0, 0.0, 0, 0.0),
  P('eye', 0x101014, 0.0, 0.10, 0, 0.0, 0, 0.0),
  P('seam_a', 0x7a0f15, 0.0, 0.80, 0, 0.0, 0, 0.0),
  P('seam_d', 0x3d5288, 0.0, 0.80, 0, 0.0, 0, 0.0),
  P('jacket_a', 0x3a352e, 0.0, 0.92, 4, 1.0, 0, 0.0),
  P('rig_a', 0x27241f, 0.0, 0.90, 4, 1.0, 0, 0.0),
  // Die Zwillinge und ihr Nachtlager. hat_z1 trägt Lennart, hat_z2 Christian (getauscht wird in twin.js)
  P('parka_z', 0x66643f, 0.0, 0.94, 4, 1.0, 0, 0.0),
  P('patch_z1', 0x3d6480, 0.0, 0.92, 4, 1.0, 0, 0.0),
  P('patch_z2', 0x8b4a2c, 0.0, 0.92, 4, 1.0, 0, 0.0),
  P('jeans_z', 0x42526a, 0.0, 0.93, 4, 1.0, 0, 0.0),
  P('hat_z1', 0x46b364, 0.0, 0.95, 4, 1.0, 0, 0.0),
  P('hat_z2', 0xa268d4, 0.0, 0.95, 4, 1.0, 0, 0.0),
  P('wool_z', 0xe4ddca, 0.0, 0.95, 4, 1.0, 0, 0.0),
  P('beard_z', 0x6f5a43, 0.0, 0.88, 4, 1.0, 0, 0.0),
  P('glove_z', 0x55504a, 0.0, 0.92, 4, 0.8, 0, 0.0),
  P('rope_z', 0xb79a63, 0.0, 0.90, 4, 1.0, 0, 0.0),
  P('bag_z', 0x1f6d7d, 0.0, 0.72, 4, 0.6, 0, 0.0),
  P('lining_z', 0xd08a3c, 0.0, 0.85, 4, 0.8, 0, 0.0),
  P('boot_z', 0x5f6a72, 0.0, 0.70, 2, 1.0, 2, 0.30),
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
