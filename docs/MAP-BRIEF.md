# Map-Auftrag: automatisierte Logistikanlage

Wunsch des Auftraggebers: Industrie-Map, die aussieht wie eine echte vollautomatische WITRON-Anlage. Kräne fahren hin und her, Fördertechnik ist sichtbar und man kann darauf mitfahren, Paletten fahren ebenfalls hin und her. Spielgefühl wie ein klassischer Taktik-Shooter mit zwei Bombenplätzen.

Marke, Logo und Firmenname bleiben draußen. Betreiber im Spiel ist „WiStrike Logistikzentrum“. Nachgebaut wird die Technik, nicht ein bestimmter Standort.

## Was öffentlich über solche Anlagen bekannt ist

**Ablauf (OPM, automatische Filialkommissionierung):**
1. Wareneingang: Paletten kommen vom Lkw auf die zentrale Fördertechnik, Kontrolle, dann ins Hochregallager.
2. Paletten-Hochregallager (HRL) mit Regalbediengeräten (RBG), gassengebunden auf Schiene.
3. Depalletierung: Ware wird lagenweise von der Palette genommen und vereinzelt, jeder Karton kommt auf ein Tray.
4. Tray-Lager (automatisches Kleinteilelager) mit sehr schnellen Regalbediengeräten.
5. Sequenzpuffer, dann die Kommissioniermaschinen (COM): Trays fahren in richtiger Reihenfolge ein, Kartons werden automatisch auf Palette oder Rollcontainer gestapelt, seitliche Stützwände („Packecke“) halten den Stapel, die Palette senkt sich beim Stapeln ab.
6. Folienwickler stretcht die fertige Palette.
7. Versandpuffer mit eigenen Regalbediengeräten, dann Gefälle-Rollenbahnen vor den Toren, dann Lkw.
Nebenbereiche: Kleinteilplätze mit Lichtanzeige (Pick-by-Light) an Behältern, Kommissionierfahrzeuge für sperrige Ware, Leitstand, Schaltschrankreihen.

**Zahlen zur Orientierung:** 12 bis 31 COM je Standort, 24 bis 91 Regalbediengeräte, 140.000 bis 450.000 Tray-Plätze, bis 9 km Fördertechnik. Tray-Regalbediengeräte: einteiliger Aluminiummast mit 10 m, zwei Geräte übereinander in einer Gasse, über 6 m/s Fahrt, über 4 m/s² Beschleunigung, 3 m/s Hub, zwei Lastaufnahmen. Paletten-RBG allgemein: 8 bis 45 m hoch, bis 4 m/s Fahrt, bis 1,5 m/s Hub, Ein- oder Zweimast. Palettenförderer: real 0,2 bis 0,5 m/s, Rollen 60 mm, Teilung 90 bis 120 mm, Modulbreite 1000 bis 1435 mm, Förderhöhe ab 350 mm. Europalette 1200 x 800 x 144 mm. Rollcontainer etwa 720 x 810 x 1650 mm. Tray etwa 650 x 450 mm.

Quellen: [Materialfluss OPM](https://og.mhi.org/media/members/14010/130282363551987145.pdf), [Coop Schweden](https://www.mmh.com/article/inside_coops_distribution_center_bringing_automation_to_grocery_distributio), [ASKO Norwegen](https://newsgames.pageflow.io/witron), [Tray-RBG](https://www.scm.dk/dynamic-multi-functional-energy-efficient), [Mercadona](https://logistik-heute.de/news/logistikstandort-mercadona-automatisiert-trockensortiment-verteilzentrum-granada-mithilfe-von-witron-100850.html), [Palettenförderer](https://www.interroll.com/fileadmin/products/product_data/PM-9712/PM9712_DE.pdf), [Paletten-RBG](https://www.ssi-schaefer.com/resource/blob/3148/81041d3ca250833098127f3b08cc24d2/brochure-storage-and-retrieval-machines-de-dam-download-en-1438--data.pdf).

**Optik (Branchenstandard, da Fotos hier nicht einsehbar sind):** hell, sauber, sehr aufgeräumt. Glatter hellgrauer Betonboden mit leichtem Glanz, Fugen, Reifenspuren, gelben Markierungslinien. Weiße Sandwichpaneele, Trapezblechdecke, Stahlbinder, rote Sprinklerrohre, verzinkte Kabeltrassen, lange LED-Lichtbänder. Verzinkte Regale mit gelochten Stützen, einzelne blaue oder orange Traversen. Fördertechnik mit seitlichen Blechprofilen in Lichtgrau, dunklen Rollen, Gurten in Schwarz oder Grün, Lichtschranken mit Reflektoren, Getriebemotoren, gelben Not-Halt-Kästen. Schutzzäune mit gelben Pfosten und schwarzem Gitter. Stahlbühnen in Grau oder Blau mit Gitterrost, gelbe Geländer. Schaltschränke in Lichtgrau mit Hauptschalter und Bedienpanel, Signalsäulen rot/gelb/grün. Warnschilder, Gassennummern, Rettungszeichen. Paletten mit Kartonware in Stretchfolie, viele verschiedene Kartons mit erfundenen Aufdrucken.

## Grundriss (Vorschlag, darf verfeinert werden)

Halle 120 x 80 m: x von −60 (West) bis +60 (Ost), z von −40 (Nord) bis +40 (Süd). Decke 14 m, über dem Hochregallager 24 m. Boden y = 0, Bühne y = 4,2.

```
 z=-40 ┌───────────┬────────────────────────────────┬───────────────┬─────────────┐
       │ Nordgang  │  HOCHREGALLAGER                 │  PLATZ A      │ Gang Nordost│
       │           │  Gasse 1  <— RBG —>             │  Vorzone HRL  │             │
       │           │  Gasse 2  <— RBG —>             │  Verschiebe-  │             │
       │           │  Gasse 3 (hinter Zaun)          │  wagen, Heber │             │
 z=-20 ├───────────┴────────────────────────────────┴──┐ ┌──────────┴──┐ ┌────────┤
       │ WARENEINGANG   MITTE: Palettenkreisel          │ │  LEITSTAND  │ │ WAREN-  │
       │ Start          (Ring aus Rollen- und           │ │  oben y=4,2 │ │ AUSGANG │
       │ Saboteure      Kettenförderern, Paletten       │ │  unten frei │ │ Start   │
       │ Lkw-Tore       fahren im Kreis)                │ │  durchgehen │ │ Werk-   │
 z= +4 ├──────┐ ┌──────────────────────────────────────┴─┴─────────────┴─┤ schutz  │
       │      │ │ BÜHNE y=4,2: Tray-Bänder nach Osten (2,2 m/s)           │ Rollbahn│
 z=+14 │ DEPALLETIERUNG │ TRAY-LAGER            │  PLATZ B                │ Tore    │
       │ 3 Portale      │ Gasse 5 begehbar,     │  COM-Halle, 4 Maschinen │         │
       │                │ RBG hinter Gitter     │  Folienwickler          │         │
 z=+40 └────────────────┴───────────────────────┴─────────────────────────┴─────────┘
      x=-60           -42      -14             +6/+14                    +40       +60
```

| Bereich | Lage (x, z) | Hinweise |
|---|---|---|
| Wareneingang, Start Saboteure | −60..−42, −14..20 | 4 Tore nach Westen, zwei Auflieger angedockt und begehbar, Bodenblöcke mit Paletten. Ausgänge: Nordgang, Mitte, Süden, Treppe zur Bühne |
| Hochregallager | −38..6, −40..−21 | 3 Gassen je 3,4 m breit, Regale 24 m hoch. Gasse 1 und 2 bespielbar mit fahrendem RBG, Gasse 3 nur Kulisse. Durchgang quer durch die Regale bei x ≈ −16. Unterste Ebene teils leer als Nische zum Ausweichen |
| Platz A „Vorzone Hochregal“ | 6..30, −40..−16 | Übergabeplätze an den Gassen, Verschiebewagen in Nord-Süd-Richtung, Konturenkontrolle, Palettenheber, Schaltschränke. Bombenfläche etwa 12 x 14 m |
| Mitte | −42..30, −20..4 | Palettenkreisel etwa x −30..8, z −14..−2, Überstieg (Treppe und Steg über die Bahn), Säulen, Maschineninsel. Der umkämpfte Kern |
| Leitstand | 12..26, −8..4 | Oben Kontrollraum mit Fenstern zur Mitte, Pulte mit Bildschirmen. Unten Durchgang. Steg zu Platz A, Treppe zur Bühne |
| Bühne | −44..14, 4..14, y 4,2 | Gitterrost, gelbe Geländer, zwei Gurte als Schnellstrecke, einer nach Osten, einer nach Westen. Treppe im Westen, Palettenheber bei x ≈ −34, im Osten Treppe und Sprung hinunter auf Platz B |
| Depalletierung | −42..−16, 14..40 | 3 Portale mit Greifer, Schutzzäune mit Durchgängen, Weg nach Osten |
| Tray-Lager | −14..14, 16..40 | Begehbare Gasse 5 in West-Ost-Richtung, links und rechts hinter Gitter schnelle RBG, zwei übereinander |
| Platz B „COM-Halle“ | 14..40, 8..40 | 4 COM in Reihe an der Südseite, Folienwickler, Abtransport nach Osten. Bombenfläche etwa 14 x 12 m |
| Warenausgang, Start Werkschutz | 40..60, −14..24 | Gefälle-Rollenbahnen, Rollcontainer, Tore nach Osten. Ausgänge zu A, Mitte und B |

**Laufzeiten (Laufen mit Messer 6,35 m/s):** Saboteure zu A oder B 13 bis 17 s, Werkschutz zu A oder B 6 bis 9 s, zur Mitte 5 s. Jeder Platz braucht drei Zugänge, davon einer von oben oder über die Mitte.

## Bewegte Teile (alle als Fahrplan über `t`)

| Teil | Bewegung | Spielwirkung |
|---|---|---|
| Palettenkreisel | 14 bis 18 Paletten, 1,2 bis 1,4 m/s, kurze Stopps an den Eckumsetzern | Mitfahren. Mischung aus leeren Paletten (0,15 m), halbhohen (0,9 bis 1,1 m, Deckung im Ducken) und vollen (1,8 bis 2,0 m, volle Deckung) |
| RBG Gasse 1 und 2 | Fahrt bis 4 m/s mit weichem Anfahren, Hubwagen bis 18 m, Haltezeiten zum Ein- und Auslagern | Tödlich beim Anfahren, Fahrwerk höchstens 1,2 m breit, sodass beidseitig 1 m Platz bleibt. Warnleuchte. Hubwagen kann man als Aufzug nutzen, Regalfächer oberhalb 4,5 m mit `clip` sperren |
| Verschiebewagen | quer vor den Gassen, 2,5 m/s, Haltezeiten | Schiebt, trägt, verdeckt Sicht |
| Palettenheber, 2 Stück | y 0 bis 4,2, Haltezeiten je 3 s | Schneller Weg auf die Bühne |
| Rollenbahnen und Gurte | `conveyor` auf den Flächen, Bühne 4 m/s in beide Richtungen (`RIDE` in `data.js`), sonst 0,8 bis 1,4 m/s | Schneller oder langsamer laufen, stehend mitfahren |
| Nur Optik | Tray-RBG, Trays auf den Bändern, Depalletier-Greifer, COM-Schieber, Wickelring, Signalsäulen, Bildschirme | Leben in der Anlage |

Wo Paletten durch Wandöffnungen verschwinden, stoppt eine `clip`-Fläche den Spieler. Schöner sind geschlossene Kreisläufe.

## Regeln für gutes Spielen

- Keine Klemmstellen: Kleinteile bekommen vereinfachte Quader oder `clip`. Durchgänge mindestens 1,4 m breit, Türen 2,2 m hoch.
- Treppen: Stufen bis 0,2 m aus Quadern oder ein `ramp`-Keil. Geländer als `mesh`, blockiert Spieler, lässt Kugeln durch.
- Deckung abwechslungsreich: hart (Beton, Maschinen), durchschießbar (Kartons, Holz, Blech), durchsichtig (Zaun).
- Orientierung: große Schilder und Bodenbeschriftung „A“ und „B“ mit Pfeilen, Gassennummern, jede Zone mit eigener Farbstimmung.
- Keine Stelle, an der man von unten durch die Decke oder in Regale gerät. Außen herum dichte Hülle.
- Sicht vom Start eines Teams auf den Start des anderen darf nicht möglich sein.
