// Stellschrauben der Spiellogik. Hier darfst du gefahrlos Zahlen ändern und ausprobieren.
//
// Wo steht was?
//   src/core/const.js     Rundenzeiten, Geld, Laufen und Springen, Trefferzonen
//   src/core/weapons.js   Preis, Schaden, Magazin, Streuung und Rückstoß jeder Waffe
//   hier                  alles Übrige: Schussgefühl, Durchschuss, Granaten, Bots

// ------------------------------------------------------------------ Schießen
export const GUN = {
  firstShot: 0.25,      // erster Schuss im Stehen: nur dieser Anteil der Grundstreuung bleibt übrig
  cameraShare: 0.55,    // so viel vom Rückstoß sieht man in der Kamera, die Kugeln folgen ihm ganz
  moveFrom: 0.34,       // bis zu diesem Anteil der Laufgeschwindigkeit bleibt die Waffe ruhig
  moveTo: 0.95,         // ab diesem Anteil wirkt die volle Streuung beim Laufen
  heatCap: 10,          // nach so vielen Schüssen in Folge wächst die Streuung nicht weiter
  landTime: 0.25,       // so lange (s) wirkt ein Sprung nach der Landung noch nach
  pressBuffer: 0.12,    // ein Klick kurz vor "bereit" (s) zählt trotzdem
  zoomSettle: 0.14,     // Zeit (s), bis das Zielfernrohr nach dem Anlegen genau ist
  maxRange: 220,        // weiter fliegt keine Kugel (m)
};

// Wie viel Material (Meter, alles zusammengezählt) eine Kugel höchstens durchschlägt.
// Ob ein Material überhaupt durchlässig ist, steht in SURFACE (core/const.js).
export const PENETRATION = { knife: 0, pistol: 0.45, smg: 0.6, shotgun: 0.25, rifle: 1.3, sniper: 2.2 };

export const DAMAGE = {
  teamFactor: 0.35,     // Eigentreffer bei eingeschaltetem Teamschaden
  assistFrom: 40,       // ab so viel Schaden gibt es eine Vorlage
  slowFactor: 0.6,      // wer getroffen wird, läuft kurz langsamer
  slowTime: 0.35,
};

// ------------------------------------------------------------------ Granaten
export const THROW = {
  speed: 17.0,          // Wurf mit linker Maustaste (m/s)
  shortSpeed: 7.0,      // kurzer Wurf mit rechter Maustaste
  lift: 0.16,           // so weit (Radiant) geht der Wurf über die Blickrichtung hinaus nach oben
  inherit: 0.85,        // Anteil der eigenen Geschwindigkeit, der mitgenommen wird
  switchBack: 0.45,     // danach (s) kommt die vorige Waffe zurück
  maxAir: 7,            // spätestens dann (s) löst jede Granate aus
};
export const FLASH = {
  maxTime: 4.6,         // längste Blendung in s (direkt hineingesehen, ganz nah)
  holdShare: 0.42,      // Anteil davon, in dem man gar nichts sieht
  fullAngle: 53,        // bis zu diesem Winkel (Grad) wirkt sie voll
  sideFactor: 0.45,     // Blitz am Rand des Blickfelds
  backFactor: 0.12,     // Blitz im Rücken
};
export const FIRE = {
  tick: 0.25,           // Abstand der Schadensschritte in s
  height: 1.3,          // Flammen reichen so hoch
};

// ------------------------------------------------------------------ Gegenstände
export const ITEM = {
  pickupRange: 1.0,     // so nah muss man an einer Waffe vorbeilaufen
  ownDelay: 1.2,        // selbst abgelegte Waffen nimmt man erst nach dieser Zeit (s) wieder auf
  dmLifetime: 8,        // im Warmspielen verschwinden Waffen nach dieser Zeit
  max: 40,              // mehr Gegenstände liegen nie herum, der älteste verschwindet
};

// ------------------------------------------------------------------ Ablauf
export const FLOW = {
  warmupDelay: 4,       // so lange (s) wird noch gewartet, wenn beide Teams besetzt sind
  matchEndTime: 14,     // Anzeige des Endergebnisses, danach beginnt ein neues Spiel
  deathCam: 2.2,        // so lange schaut man nach dem Tod auf den Schützen
  spawnShield: 1.5,     // Schutz nach dem Einstieg beim Warmspielen
  maxNameLength: 16,
  maxChatLength: 120,
};

// ------------------------------------------------------------------ Bots
// Vier Stufen. Zeiten in Sekunden, Winkel in Grad.
//   reaction   Zeit vom ersten Blick bis zur Reaktion
//   aimError   Zielfehler beim ersten Anvisieren, wird mit der Zeit kleiner
//   settle     Zeit, bis der Zielfehler etwa auf ein Drittel gesunken ist
//   turn       höchste Drehgeschwindigkeit (Grad je Sekunde)
//   recoil     0 = gleicht Rückstoß nicht aus, 1 = perfekt
//   hearing    Faktor auf die Hörweite
//   head       Wahrscheinlichkeit, auf den Kopf zu zielen
//   burst      Faktor auf die Länge der Feuerstöße
//   strafe     Wahrscheinlichkeit, zwischen Feuerstößen seitlich auszuweichen
//   nades      Wahrscheinlichkeit, eine Granate sinnvoll zu benutzen
//   fov        halber Blickwinkel, in dem Gegner bemerkt werden
export const BOT_LEVELS = [
  { name: 'Azubi',    reaction: 0.72, aimError: 5.0, settle: 0.95, turn: 190, recoil: 0.10, hearing: 0.55, head: 0.03, burst: 1.5, strafe: 0.05, nades: 0.15, fov: 48 },
  { name: 'Geselle',  reaction: 0.46, aimError: 3.2, settle: 0.65, turn: 300, recoil: 0.40, hearing: 0.8,  head: 0.15, burst: 1.2, strafe: 0.25, nades: 0.35, fov: 53 },
  { name: 'Techniker', reaction: 0.30, aimError: 2.0, settle: 0.45, turn: 450, recoil: 0.68, hearing: 1.0,  head: 0.35, burst: 1.0, strafe: 0.5,  nades: 0.55, fov: 57 },
  { name: 'Meister',  reaction: 0.20, aimError: 1.2, settle: 0.32, turn: 680, recoil: 0.88, hearing: 1.2,  head: 0.55, burst: 1.0, strafe: 0.7,  nades: 0.7,  fov: 60 },
];

// Hörweite von Geräuschen in Metern (für Bots, mal "hearing" der Stufe)
export const HEAR = { shot: 60, silenced: 18, step: 17, land: 14, reload: 9, nade: 30, bomb: 22, slash: 7 };

// Namen der Bots
export const BOT_NAMES = ['Achim', 'Birte', 'Detlef', 'Elke', 'Fiete', 'Gerd', 'Heike', 'Ingo', 'Jutta', 'Knut',
  'Lars', 'Maren', 'Nils', 'Olaf', 'Petra', 'Ralf', 'Silke', 'Torben', 'Uwe', 'Wiebke'];
