// Waffen- und Ausrüstungstabelle. Alle Module lesen die Werte von hier (Logik, Modelle, Sound, Kaufmenü).
//
// slot:   1 Hauptwaffe, 2 Pistole, 3 Messer, 4 Granaten, 5 Bombe
// team:   'a' nur Saboteure, 'd' nur Werkschutz, null beide
// dmg:    Grundschaden pro Treffer (bei Schrot pro Kugel)
// pen:    Anteil des Schadens, der durch die Weste geht
// falloff: Schaden * falloff^(Entfernung / 12,7 m)
// rpm:    Schuss pro Minute, auto: Dauerfeuer
// speed:  Laufgeschwindigkeit in m/s mit dieser Waffe
// spread: Streuung in Grad: Grundwert, geduckt, Zusatz beim Laufen, in der Luft, pro Schuss, Erholzeit in s
// recoil: Rückstoß: up/side in Grad pro Schuss, pattern: Form des Verlaufs ('t' = hoch, dann links/rechts)
// reload: Zeit in s; marks = Zeitpunkte (Anteil 0..1) für Magazin raus, Magazin rein, Verschluss
//         perShell: Einzelladen (Schrot), time gilt dann je Patrone
// zoom:   Sichtfelder der Zoomstufen in Grad

export const WEAPONS = {
  // ---------------------------------------------------------------- Messer
  cutter: { id: 'cutter', name: 'Cuttermesser', cls: 'knife', slot: 3, team: null, price: 0, reward: 1500,
    dmg: 40, dmgFast: 25, dmgHeavy: 65, dmgBack: 180, pen: 0.85, rpm: 150, rpmHeavy: 60, range: 1.65, speed: 6.35, draw: 0.6 },

  // ---------------------------------------------------------------- Pistolen
  kp9: { id: 'kp9', name: 'KP-9', cls: 'pistol', slot: 2, team: 'a', price: 200, reward: 300, start: true,
    dmg: 30, pen: 0.47, falloff: 0.85, rpm: 400, auto: false, mag: 20, reserve: 120, speed: 6.1, draw: 0.8,
    spread: { stand: 0.55, crouch: 0.42, move: 1.1, air: 7, shot: 0.45, recover: 0.32 },
    recoil: { up: 0.75, side: 0.25, pattern: 'light' }, reload: { time: 2.2, magOut: 0.22, magIn: 0.6, bolt: 0.86 } },
  wp45: { id: 'wp45', name: 'WP-45 leise', cls: 'pistol', slot: 2, team: 'd', price: 200, reward: 300, start: true, silenced: true,
    dmg: 35, pen: 0.505, falloff: 0.91, rpm: 352, auto: false, mag: 12, reserve: 24, speed: 6.1, draw: 0.8,
    spread: { stand: 0.42, crouch: 0.32, move: 1.2, air: 7, shot: 0.5, recover: 0.35 },
    recoil: { up: 0.85, side: 0.2, pattern: 'light' }, reload: { time: 2.2, magOut: 0.24, magIn: 0.62, bolt: 0.87 } },
  komp357: { id: 'komp357', name: 'Kompakt 357', cls: 'pistol', slot: 2, team: null, price: 300, reward: 300,
    dmg: 38, pen: 0.64, falloff: 0.9, rpm: 400, auto: false, mag: 13, reserve: 26, speed: 6.1, draw: 0.8,
    spread: { stand: 0.6, crouch: 0.45, move: 1.0, air: 7, shot: 0.6, recover: 0.35 },
    recoil: { up: 1.0, side: 0.35, pattern: 'light' }, reload: { time: 2.2, magOut: 0.22, magIn: 0.6, bolt: 0.86 } },
  stapler50: { id: 'stapler50', name: 'Stapler .50', cls: 'pistol', slot: 2, team: null, price: 700, reward: 300,
    dmg: 53, pen: 0.932, falloff: 0.85, rpm: 267, auto: false, mag: 7, reserve: 35, speed: 5.84, draw: 0.9,
    spread: { stand: 0.45, crouch: 0.33, move: 3.2, air: 11, shot: 1.6, recover: 0.7 },
    recoil: { up: 2.6, side: 0.7, pattern: 'light' }, reload: { time: 2.2, magOut: 0.2, magIn: 0.58, bolt: 0.85 } },

  // ---------------------------------------------------------------- Maschinenpistolen
  rolli10: { id: 'rolli10', name: 'Rolli 10', cls: 'smg', slot: 1, team: null, price: 1050, reward: 600,
    dmg: 28, pen: 0.575, falloff: 0.8, rpm: 800, auto: true, mag: 30, reserve: 100, speed: 6.1, draw: 0.9,
    spread: { stand: 0.95, crouch: 0.8, move: 0.8, air: 4.5, shot: 0.12, recover: 0.38 },
    recoil: { up: 0.62, side: 0.45, pattern: 't' }, reload: { time: 2.6, magOut: 0.22, magIn: 0.58, bolt: 0.86 } },
  takt7: { id: 'takt7', name: 'Takt 7', cls: 'smg', slot: 1, team: null, price: 1500, reward: 600,
    dmg: 29, pen: 0.625, falloff: 0.86, rpm: 750, auto: true, mag: 30, reserve: 120, speed: 5.6, draw: 0.95,
    spread: { stand: 0.7, crouch: 0.55, move: 0.9, air: 5, shot: 0.1, recover: 0.36 },
    recoil: { up: 0.55, side: 0.34, pattern: 't' }, reload: { time: 3.0, magOut: 0.25, magIn: 0.6, bolt: 0.88 } },
  durchlauf50: { id: 'durchlauf50', name: 'Durchlauf 50', cls: 'smg', slot: 1, team: null, price: 2350, reward: 300,
    dmg: 26, pen: 0.69, falloff: 0.86, rpm: 857, auto: true, mag: 50, reserve: 100, speed: 5.84, draw: 1.0,
    spread: { stand: 0.8, crouch: 0.65, move: 0.75, air: 4.5, shot: 0.08, recover: 0.34 },
    recoil: { up: 0.45, side: 0.3, pattern: 't' }, reload: { time: 3.3, magOut: 0.28, magIn: 0.64, bolt: 0.9 } },

  // ---------------------------------------------------------------- Schrotflinten
  knacker: { id: 'knacker', name: 'Palettenknacker', cls: 'shotgun', slot: 1, team: null, price: 1050, reward: 900,
    dmg: 26, pellets: 9, pen: 0.5, falloff: 0.7, rpm: 68, auto: false, pump: true, mag: 8, reserve: 32, speed: 5.6, draw: 1.0,
    spread: { stand: 2.3, crouch: 2.1, move: 0.5, air: 3, shot: 0.6, recover: 0.5 },
    recoil: { up: 3.4, side: 0.9, pattern: 'light' }, reload: { time: 0.5, perShell: true, begin: 0.45, end: 0.5 } },
  schuett12: { id: 'schuett12', name: 'Schüttgut 12', cls: 'shotgun', slot: 1, team: null, price: 2000, reward: 900,
    dmg: 20, pellets: 6, pen: 0.8, falloff: 0.7, rpm: 171, auto: true, mag: 7, reserve: 32, speed: 5.46, draw: 1.0,
    spread: { stand: 2.6, crouch: 2.4, move: 0.6, air: 3, shot: 0.5, recover: 0.45 },
    recoil: { up: 2.4, side: 0.8, pattern: 'light' }, reload: { time: 0.45, perShell: true, begin: 0.4, end: 0.5 } },

  // ---------------------------------------------------------------- Gewehre
  kr545: { id: 'kr545', name: 'KR-545', cls: 'rifle', slot: 1, team: 'a', price: 1800, reward: 300,
    dmg: 30, pen: 0.775, falloff: 0.98, rpm: 666, auto: true, mag: 35, reserve: 90, speed: 5.46, draw: 1.0,
    spread: { stand: 0.45, crouch: 0.35, move: 3.4, air: 8, shot: 0.16, recover: 0.42 },
    recoil: { up: 0.72, side: 0.5, pattern: 't' }, reload: { time: 3.0, magOut: 0.26, magIn: 0.62, bolt: 0.88 } },
  wr223: { id: 'wr223', name: 'WR-223', cls: 'rifle', slot: 1, team: 'd', price: 1950, reward: 300,
    dmg: 30, pen: 0.7, falloff: 0.96, rpm: 666, auto: true, mag: 25, reserve: 90, speed: 5.6, draw: 1.0,
    spread: { stand: 0.42, crouch: 0.32, move: 3.2, air: 8, shot: 0.15, recover: 0.42 },
    recoil: { up: 0.7, side: 0.45, pattern: 't' }, reload: { time: 3.2, magOut: 0.28, magIn: 0.64, bolt: 0.9 } },
  kr762: { id: 'kr762', name: 'KR-762', cls: 'rifle', slot: 1, team: 'a', price: 2700, reward: 300,
    dmg: 36, pen: 0.775, falloff: 0.98, rpm: 600, auto: true, mag: 30, reserve: 90, speed: 5.46, draw: 1.0,
    spread: { stand: 0.4, crouch: 0.3, move: 4.4, air: 9, shot: 0.2, recover: 0.48 },
    recoil: { up: 0.95, side: 0.62, pattern: 't' }, reload: { time: 2.45, magOut: 0.22, magIn: 0.56, bolt: 0.84 } },
  wr556: { id: 'wr556', name: 'WR-556', cls: 'rifle', slot: 1, team: 'd', price: 2900, reward: 300,
    dmg: 33, pen: 0.7, falloff: 0.97, rpm: 666, auto: true, mag: 30, reserve: 90, speed: 5.72, draw: 1.0,
    spread: { stand: 0.36, crouch: 0.28, move: 3.6, air: 8.5, shot: 0.16, recover: 0.44 },
    recoil: { up: 0.78, side: 0.48, pattern: 't' }, reload: { time: 3.05, magOut: 0.26, magIn: 0.6, bolt: 0.88 } },

  // ---------------------------------------------------------------- Scharfschützengewehre
  komm308: { id: 'komm308', name: 'Kommissionierer 308', cls: 'sniper', slot: 1, team: null, price: 1700, reward: 300,
    dmg: 88, pen: 0.85, falloff: 0.98, rpm: 48, auto: false, bolt: true, mag: 10, reserve: 90, speed: 5.84, speedZoom: 5.84, draw: 1.1,
    spread: { stand: 1.6, crouch: 1.3, zoom: 0.08, move: 1.4, air: 5, shot: 0.6, recover: 0.5 },
    recoil: { up: 2.2, side: 0.4, pattern: 'light' }, reload: { time: 3.7, magOut: 0.24, magIn: 0.56, bolt: 0.84 }, zoom: [40, 15] },
  hochregal338: { id: 'hochregal338', name: 'Hochregal .338', cls: 'sniper', slot: 1, team: null, price: 4750, reward: 100,
    dmg: 115, pen: 0.975, falloff: 0.99, rpm: 41, auto: false, bolt: true, mag: 5, reserve: 30, speed: 5.08, speedZoom: 2.54, draw: 1.25,
    spread: { stand: 3.2, crouch: 2.6, zoom: 0.06, move: 6, air: 12, shot: 1.5, recover: 0.8 },
    recoil: { up: 3.6, side: 0.6, pattern: 'light' }, reload: { time: 3.67, magOut: 0.24, magIn: 0.56, bolt: 0.84 }, zoom: [40, 10] },

  // ---------------------------------------------------------------- Granaten
  he:    { id: 'he',    name: 'Splittergranate', cls: 'grenade', slot: 4, team: null, price: 300, reward: 300, max: 1, speed: 6.22, dmg: 98, radius: 8.9, pen: 0.57, fuse: 1.6, draw: 0.6 },
  flash: { id: 'flash', name: 'Blendgranate',    cls: 'grenade', slot: 4, team: null, price: 200, reward: 300, max: 2, speed: 6.22, radius: 28, fuse: 1.6, draw: 0.6 },
  smoke: { id: 'smoke', name: 'Rauchgranate',    cls: 'grenade', slot: 4, team: null, price: 300, reward: 300, max: 1, speed: 6.22, radius: 3.6, duration: 18, draw: 0.6 },
  fire:  { id: 'fire',  name: 'Brandsatz',       cls: 'grenade', slot: 4, team: null, price: 500, reward: 300, max: 1, speed: 6.22, radius: 3.0, duration: 7, dps: 40, fuse: 2.0, draw: 0.6 },

  // ---------------------------------------------------------------- Bombe
  bomb: { id: 'bomb', name: 'Sprengsatz', cls: 'bomb', slot: 5, team: 'a', price: 0, reward: 0, speed: 6.35, draw: 0.8, dmg: 500, radius: 32 },
};

// Feste Reihenfolge für das Netzwerk (Index statt Name). Neue Einträge nur hinten anhängen.
export const WEAPON_LIST = ['cutter', 'kp9', 'wp45', 'komp357', 'stapler50', 'rolli10', 'takt7', 'durchlauf50',
  'knacker', 'schuett12', 'kr545', 'wr223', 'kr762', 'wr556', 'komm308', 'hochregal338',
  'he', 'flash', 'smoke', 'fire', 'bomb'];
export const weaponIndex = (id) => WEAPON_LIST.indexOf(id);

// Ausrüstung, die keine Waffe ist
export const GEAR = {
  vest:     { id: 'vest',     name: 'Schutzweste',        price: 650,  team: null },
  vesthelm: { id: 'vesthelm', name: 'Weste und Helm',     price: 1000, team: null },
  kit:      { id: 'kit',      name: 'Entschärfer-Set',    price: 400,  team: 'd' },
};

// Aufbau des Kaufmenüs (Taste 1 bis 6, dann Unterpunkt)
export const BUY_MENU = [
  { key: 1, name: 'Pistolen',    items: ['kp9', 'wp45', 'komp357', 'stapler50'] },
  { key: 2, name: 'Schrot',      items: ['knacker', 'schuett12'] },
  { key: 3, name: 'MPs',         items: ['rolli10', 'takt7', 'durchlauf50'] },
  { key: 4, name: 'Gewehre',     items: ['kr545', 'wr223', 'kr762', 'wr556', 'komm308', 'hochregal338'] },
  { key: 5, name: 'Ausrüstung',  items: ['vest', 'vesthelm', 'kit'] },
  { key: 6, name: 'Granaten',    items: ['he', 'flash', 'smoke', 'fire'] },
];

// Startausrüstung je Team
export const LOADOUT = { a: ['cutter', 'kp9'], d: ['cutter', 'wp45'] };
