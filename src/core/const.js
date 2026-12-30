// Gemeinsame Konstanten für alle Module.
// Einheiten: Meter, Sekunden, Radiant.
// Achsen: +X = Osten, +Y = oben, +Z = Süden.
// yaw 0 schaut nach -Z (Norden), positives yaw dreht nach links. pitch > 0 schaut nach oben.

export const VERSION = '0.4.0';

export const TEAM = {
  a: { id: 'a', name: 'Saboteure', short: 'SAB', color: '#e8a33d', role: 'Angreifer' },
  d: { id: 'd', name: 'Werkschutz', short: 'WS', color: '#58a6e8', role: 'Verteidiger' },
};

// Maße der Spielfigur
export const PLAYER = {
  halfWidth: 0.4,      // Kollisionsbox 0,8 x 0,8 m
  height: 1.83,
  crouchHeight: 1.37,
  eye: 1.63,           // Augenhöhe über den Füßen
  crouchEye: 1.17,
  stepHeight: 0.46,    // Stufen bis zu dieser Höhe werden überlaufen
  maxHp: 100,
};

// Bewegungswerte (Laufgefühl wie bei klassischen Taktik-Shootern)
export const MOVE = {
  tick: 1 / 64,        // fester Zeitschritt der Bewegung
  gravity: 20.3,
  jumpSpeed: 7.67,     // ergibt rund 1,45 m Sprunghöhe
  accel: 5.5,
  airAccel: 12,
  airMaxWish: 0.76,
  friction: 5.2,
  stopSpeed: 2.03,
  walkFactor: 0.52,    // Schleichen
  crouchFactor: 0.34,  // Ducken
  crouchTime: 0.18,    // Dauer bis ganz geduckt
  safeFall: 14.7,      // Aufprall in m/s ohne Schaden
  deadlyFall: 26.0,    // Aufprall in m/s, ab dem es tödlich ist
  ladderSpeed: 3.8,
};

// Oberflächen. bullet = Anteil des Schadens, der nach dem Durchschuss übrig bleibt (0 = Kugel stoppt).
export const SURFACE = {
  concrete:  { bullet: 0 },
  metal:     { bullet: 0 },
  sheet:     { bullet: 0.55 },  // dünnes Blech, Verkleidungen
  grating:   { bullet: 0.9 },   // Gitterrost
  mesh:      { bullet: 1 },     // Schutzzaun, durchsichtig und durchschießbar
  roller:    { bullet: 0 },     // Rollenbahn
  rubber:    { bullet: 0 },     // Gurtförderer
  cardboard: { bullet: 0.7 },   // Kartonware
  wood:      { bullet: 0.6 },   // Paletten
  plastic:   { bullet: 0.7 },   // Trays, Behälter
  fir:       { bullet: 0.85 },  // Tannenzweige
  glass:     { bullet: 0.9 },
  flesh:     { bullet: 0.4 },
};
export const SURFACE_LIST = Object.keys(SURFACE);

// Trefferzonen mit Schadensfaktor
export const HIT_PART = {
  head:    { mul: 4.0,  armor: 'helmet' },
  chest:   { mul: 1.0,  armor: 'vest' },
  stomach: { mul: 1.25, armor: 'vest' },
  arms:    { mul: 1.0,  armor: 'vest' },
  legs:    { mul: 0.75, armor: null },
};

// Bitmaske "flags" im Spielerzustand (Netzwerk, Figuren, Sound)
export const FLAG = {
  ALIVE: 1, GROUND: 2, CROUCH: 4, WALK: 8, FIRING: 16, RELOADING: 32, SCOPED: 64,
  PLANTING: 128, DEFUSING: 256, HAS_BOMB: 512, HELMET: 1024, VEST: 2048, KIT: 4096, FROZEN: 8192,
  THROWING: 16384, BLIND: 32768,
};

// Rundenregeln Modus "Bombe"
export const RULES = {
  startMoney: 800,
  maxMoney: 16000,
  freezeTime: 12,
  buyTime: 20,           // Sekunden nach Rundenbeginn, in denen noch gekauft werden darf
  roundTime: 115,
  endTime: 6,
  bombTime: 40,
  plantTime: 3.2,
  defuseTime: 10,
  defuseTimeKit: 5,
  useRange: 1.6,
  winElimination: 3250,
  winBomb: 3500,
  lossBase: 1400,
  lossStep: 500,
  lossMax: 3400,
  plantTeamBonus: 800,   // Angreifer verlieren trotz gelegter Bombe
  planterBonus: 300,
  defuserBonus: 300,
  teamKillPenalty: -300,
  roundsToWin: 7,        // Standard, in der Lobby einstellbar
  dmRespawn: 2.5,
  dmTime: 600,
};

// Pings auf der Karte: nur zur kurzen Verständigung im Team
export const PING = {
  time: 8,               // so lange (s) ist ein Ping zu sehen
  max: 3,                // so viele kann ein Spieler gleichzeitig setzen, der älteste verschwindet
  gap: 0.3,              // Mindestabstand zwischen zwei Pings eines Spielers (s)
};

// Easteregg: zwei Zwillinge, die irgendwo in der Halle schlafen (Ablauf in game/twins.js, Texte in game/twins-text.js)
export const TWINS = {
  names: ['Lennart Schlingelbach', 'Christian Schlingelbach'],
  speed: [0.8, 2],                         // so schnell (m/s) schleichen sie hinter dir her: beim Loslaufen und nach zwei Sekunden
  sleep: 0, up: 1, hunt: 2, still: 3,      // Haltung: liegt und schläft, steht herum, läuft, erstarrt unter deinem Blick
};

export const NET = {
  inputRate: 32,         // Zustand Client -> Host pro Sekunde
  snapshotRate: 32,      // Schnappschuss Host -> alle pro Sekunde
  interpDelay: 0.1,      // Mitspieler werden 100 ms verzögert dargestellt
  maxPlayers: 10,
};
