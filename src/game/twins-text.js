// Was die Zwillinge sagen. Neue Sprüche einfach in die passende Zeile schreiben, kurz halten (bis etwa 60 Zeichen).
// Host und Mitspieler schicken sich nur die Nummer einer Zeile, deshalb muss bei allen dieselbe Liste geladen sein.
const GROUPS = {
  zzz: ['Zzz'],
  sleep: ['Zzz … noch fünf Minuten …', 'Zzz … ist doch erst Sonntag …', 'Zzz … wer hat das Licht an …', 'Zzz … nächster Halt Kreisel …'],
  // Unnützes Wissen, alles nachgeschlagen
  fact: [
    'Eine Europalette hat 78 Nägel. Ich hab nachgezählt.',
    'Bananen sind Beeren. Erdbeeren nicht.',
    'Oktopusse haben drei Herzen und blaues Blut.',
    'Wombats machen Würfel. Hinten raus.',
    'Koalas schlafen bis zu 20 Stunden am Tag. Vorbilder.',
    'Schottlands Nationaltier ist das Einhorn.',
    'Seeotter halten beim Schlafen manchmal Händchen.',
    'Der kürzeste Krieg ging keine Stunde. Mein Mittagsschlaf geht drei.',
    'Auf der Venus ist ein Tag länger als ein Jahr.',
    'Der Eiffelturm wird im Sommer größer. Ich nicht.',
    'Pinguine haben Knie. Sieht man nur nicht.',
    'Gabelstapler lenken hinten.',
    'Kaffeebohnen sind gar keine Bohnen.',
  ],
  ask: [
    'Wird dem Drehstrom nicht schwindelig?',
    'Ist Gleichstrom für alle gleich?',
    'Hält hier der Bus?',
    'Bist du der WLAN-Mann?',
    'Haben Fische Durst?',
    'Ist Montag ansteckend?',
    'Wird dem Baum im Kreisel nicht schlecht?',
    'Hast du mal fünf Minuten? Oder acht Stunden?',
    'Wer macht nachts das Dunkel an?',
    'Darf man auf dem Förderband wohnen?',
    'Ist hier noch Norden oder schon Dienstag?',
    'Wie viel wiegt eine Stunde?',
    'Wo schläft eigentlich der Stapler?',
  ],
  seen: ['Ich seh dich nicht, du siehst mich nicht.', 'Ich bin ein Regal.', 'Guck woanders hin.', 'Wir stehen hier nur rum.', 'Weitergehen, hier gibt es nichts zu sehen.'],
  wake: ['Aua! Ich hab geschlafen!', 'Wer war das?!', 'Das war mein Kopfkissen!', 'Jetzt bin ich wach. Selber schuld.'],
  brother: ['Wer hat Christian geweckt?', 'Wer hat Lennart geweckt?'],      // der erste Satz gehört Lennart, der zweite Christian
  ouch: ['Aua.', 'Das kitzelt.', 'Getroffen. Und jetzt?'],
  got: ['Totgequatscht.', 'So. Weiterschlafen.', 'Keine Antwort? Unhöflich.'],
  lost: ['Endlich Ruhe.', 'Wo waren wir? Ach ja.', 'Weg. Einfach so.'],
  doze: ['Ich mach nur kurz die Augen zu.', 'Gute Nacht zusammen.', 'Kurz die Beine hochlegen.'],
};

const LINES = [], RANGE = {};
for (const [kind, list] of Object.entries(GROUPS)) { RANGE[kind] = [LINES.length, list.length]; LINES.push(...list); }

export const lineText = (n) => LINES[n] || '';
export const lineOf = (kind, i = 0) => RANGE[kind][0] + i;
export { LINES };

// Zieht Sprüche wie aus einem Kartenstapel: Erst wenn alle dran waren, wird neu gemischt.
export class Talk {
  constructor(rand) { this.rand = rand; this.stacks = {}; }
  next(kind) {
    const stack = (this.stacks[kind] ||= []);
    if (!stack.length) {
      const [from, n] = RANGE[kind];
      for (let i = 0; i < n; i++) stack.splice(Math.floor(this.rand() * (stack.length + 1)), 0, from + i);
    }
    return stack.pop();
  }
}
