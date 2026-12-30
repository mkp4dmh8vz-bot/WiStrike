# WiStrike

Taktik-Shooter im Browser: 5 gegen 5 in einer vollautomatischen Logistikanlage. Kräne fahren, Paletten laufen im Kreis, auf der Fördertechnik kann man mitfahren.

**Spielen:** https://mkp4dmh8vz-bot.github.io/WiStrike/ (nur am PC, am besten Chrome oder Edge im Vollbild)

## So geht's

1. Namen eintragen.
2. **Raum öffnen** und den Link an Freunde schicken, oder **Allein gegen Bots** spielen.
3. Team wählen. Saboteure legen den Sprengsatz auf Platz A oder B, der Werkschutz verhindert das.

| Taste | Wirkung |
|---|---|
| W A S D | Laufen |
| Shift | Schleichen, lautlos |
| Strg (oder C) | Ducken |
| Leertaste | Springen |
| Maus links / rechts | Schießen / Zielfernrohr |
| R | Nachladen |
| B | Kaufmenü am Rundenanfang |
| M | Karte öffnen und schließen. Klick setzt einen Ping fürs eigene Team, nach 8 Sekunden ist er weg |
| E | Sprengsatz legen, entschärfen, Waffe aufheben |
| 1 bis 5, Q, Mausrad | Waffe wechseln |
| G | Waffe ablegen |
| Tab | Punkteliste |
| Y / U | Chat an alle / ans Team |

Alle Tasten lassen sich in den Einstellungen ändern.

**Schnell über die Map:** Oben auf der Bühne laufen zwei Gurte, einer nach Osten, einer nach Westen. Wer mitläuft, ist in 5 statt 8 Sekunden auf der anderen Seite.

## Mehrspieler: was dahinter steckt

GitHub Pages liefert nur Dateien aus, einen Spielserver gibt es nicht. Darum läuft das Spiel **im Browser des Hosts**, die anderen verbinden sich direkt mit ihm (WebRTC).

- Der Host muss die Seite offen lassen. Geht er raus, ist die Partie vorbei.
- Zum Finden des Raums werden mehrere öffentliche Vermittler gleichzeitig benutzt (PeerJS, MQTT-Broker, ntfy). Einer genügt. Danach laufen die Spieldaten direkt zwischen den Rechnern.
- Sperrt ein Netz die direkte Verbindung, geht es über einen TURN-Server oder verschlüsselt über einen MQTT-Broker weiter. Das ist etwas träger. Diese Dienste sind kostenlos und ohne Garantie.
- Beim Öffnen eines Raums steht unter dem Code, über wie viele Vermittler Freunde ihn finden. Steht dort eine gelbe Warnung, sperrt dein Netz alles. Im Menü zeigt **Verbindung testen** die Einzelheiten.
- Zum Ausprobieren allein: zwei Fenster im selben Browser öffnen, das geht auch ganz ohne Vermittler.
- **Datenschutz:** Bei einer Direktverbindung können Mitspieler technisch die IP-Adresse der Gegenseite sehen. Den Raum-Link also nur an Leute geben, denen du vertraust.
- In manchen Firmennetzen ist alles gesperrt. Dann hilft ein Handy-Hotspot oder das Ausschalten des VPN.

## Selbst basteln

Es gibt keinen Build-Schritt. Datei auf GitHub ändern, speichern, etwa eine Minute warten, Seite mit Strg+F5 neu laden.

| Was | Wo |
|---|---|
| Waffenwerte, Preise | `src/core/weapons.js` |
| Rundenzeit, Geld, Bombenzeit, Laufgefühl, Dauer der Pings | `src/core/const.js` |
| Tasten und Voreinstellungen | `src/core/settings.js` |
| Aufbau der Map, Fahrpläne von Kränen und Paletten | `src/map/data.js` |
| Verhalten der Bots | `src/game/bots.js` |
| Menüs und Anzeige im Spiel | `src/ui/`, `css/` |

Wie alles zusammenhängt, steht in [docs/ARCHITEKTUR.md](docs/ARCHITEKTUR.md). Lokal starten: `node tools/serve.mjs 8080`, dann http://localhost:8080 öffnen. Nach Änderungen am Code `node tools/stempeln.mjs` ausführen, damit niemand alte Dateien aus dem Zwischenspeicher bekommt.

## Lizenzen

Modelle, Texturen und Klänge sind für dieses Projekt erzeugt. Fremde Bestandteile: [three.js](vendor/three/LICENSE) (MIT), [N8AO](vendor/n8ao/LICENSE) (CC0), [PeerJS](vendor/peerjs/LICENSE) (MIT), Schriften [B612](assets/fonts/LICENSE-b612.txt) und [Gidole](assets/fonts/LICENSE-gidole.txt) (OFL).

Die Anlage ist frei erfunden. Das Projekt gehört zu keinem Hersteller von Lagertechnik und zu keinem anderen Spiel.
