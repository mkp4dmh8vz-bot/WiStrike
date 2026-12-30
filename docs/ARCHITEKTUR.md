# WiStrike: Architektur und Schnittstellen

Taktik-Shooter im Browser, 5 gegen 5, Runden mit Sprengsatz und Kaufmenü, eine Map: eine automatisierte Logistikanlage.
Läuft als reine Webseite auf GitHub Pages. Kein Build-Schritt: Der Browser lädt die ES-Module aus `src/` direkt.

Dieses Dokument ist der Vertrag zwischen den Modulen. Wer eine Schnittstelle ändern muss, ändert zuerst hier und meldet es im Abschlussbericht.

## 1. Zuständigkeiten

| Ordner | Wer | Inhalt |
|---|---|---|
| `src/core/` | Leitung | Konstanten, Waffentabelle, Ereignisbus, Mathe, Fahrpläne, Trefferzonen, Einstellungen |
| `src/engine/` | Engine-KI | Kollision, Bewegung, Wurfphysik, Wegnetz, Eingabe, Taktgeber, Netzwerk |
| `src/map/`, `src/gfx/*.js` | Grafik-KI | Map (Daten und Optik), Renderer, Texturen, Material, Licht |
| `src/gfx/models/` | Modell-KI | Waffen, Figuren, Hände, Effekte, Waffensymbole |
| `src/audio/`, `assets/audio/` | Sound-KI | Klänge, 3D-Audio, Hall, Mischung |
| `src/game/` | Programmier-KI | Regeln, Runden, Geld, Waffenlogik, Granaten, Bombe, Bots, Client- und Server-Logik |
| `src/ui/`, `css/`, `index.html`, `src/main.js` | Leitung | HUD, Menüs, Kaufmenü, Zusammenbau |

Jeder schreibt nur in seine Ordner, dazu eigene Testseiten in `dev/`, Tests in `tests/` und Werkzeuge in `tools/<bereich>/`. `git` bedient nur die Leitung.

## 2. Grundregeln

- **Einheiten:** Meter, Sekunden, Radiant. **Achsen:** +X Osten, +Y oben, +Z Süden (rechtshändig, wie three.js).
- **Blick:** `yaw = 0` schaut nach −Z, positives `yaw` dreht nach links. `pitch > 0` schaut nach oben. `dirFrom(yaw, pitch)` aus `core/mathx.js`.
- **Positionen:** Laufzeitwerte als `{x,y,z}`, Map-Daten kompakt als `[x,y,z]`. Spielerposition = Mitte der Füße.
- **Zeit `t`:** Serverzeit in Sekunden als Kommazahl. Einzige Quelle ist `transport.now()`.
- **Bewegte Teile** sind reine Funktionen von `t` (`pose(t)`). Sie werden nie übers Netz geschickt.
- **Module:** ES-Module mit relativen Pfaden und Dateiendung. three.js über die Importmap: `import * as THREE from 'three'`, `import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'`. N8AO über `'n8ao'`.
- **Pfade zu Dateien** relativ zum Modul: `new URL('../../assets/…', import.meta.url)`. Die Seite liegt unter `/WiStrike/`, absolute Pfade gehen kaputt.
- **Datenmodule ohne DOM und ohne three.js** (`core`, `map/data.js`, `engine/world|motor|projectile|nav`, `game/server|bots|rules`) müssen auch in Node laufen, damit Tests ganze Partien durchspielen können.
- **Sprache:** Bezeichner englisch, Kommentare und sichtbare Texte deutsch, kurz und in ganzen Worten. Der Besitzer des Projekts lernt gerade Programmieren und soll den Code lesen können.
- **Eigene Inhalte:** keine fremden Marken, Logos oder echten Waffennamen, keine heruntergeladenen Dateien. Alles selbst erzeugt. Der Betreiber der Anlage im Spiel ist erfunden: „WiStrike Logistikzentrum“.

## 3. Werkzeuge

- `node tools/serve.mjs 8080` startet den Testserver.
- `tools/heavy.sh node tools/shot.mjs "dev/map.html?cam=0,2,0,0,0" bild.png --ready` macht ein Bildschirmfoto im kopflosen Chromium (Software-Rendering, langsam). `--eval`, `--key`, `--log`, `--w`, `--h` siehe Datei.
- Blender 5.3 als Python-Modul: `tools/heavy.sh /home/claude/tools-env/blender/bin/python <skript.py>`. Cycles läuft nur auf der CPU.
- Die Maschine hat nur zwei Kerne für alle. Browser, Blender und lange Rechenläufe **immer** über `tools/heavy.sh` starten und klein halten.
- Zwischendateien ins Scratchpad, nicht ins Projekt.

## 4. Map-Daten (`src/map/data.js`, Grafik-KI)

`export function createMap()` liefert reine Daten. Vorbild und Testersatz: `src/map/testmap.js`.

```
MapData = {
  name, bounds: { min, max },
  colliders: Collider[],            // fest
  movers: Mover[],                  // bewegt, movers[i].id === i
  spawns: { a: Spawn[], d: Spawn[], dm: Spawn[] },   // Spawn = { x, y, z, yaw }; a und d je >= 8, dm >= 16
  buyZones: { a: Box[], d: Box[] },
  sites: [{ id: 'A'|'B', name, boxes: Box[], center: [x,y,z] }],
  places: [{ name, min, max }],     // Ortsnamen für HUD und Bots, erster Treffer zählt
  emitters: [{ id, kind, pos | mover, size?, gain }],   // Geräuschquellen
  acoustics: [{ name, min, max, reverb: 'hall'|'rack'|'room'|'trailer'|'outdoor' }],
  radar: { min: [x,z], max: [x,z], image: URL-Text oder null },
  botHints?: { hold: { a: […], d: […] } }   // gute Haltepunkte { x,y,z, yaw, site }
}
Collider = { min, max, mat,                 // achsparalleler Quader, mat aus SURFACE
  solid?: true, sight?: Vorgabe false bei mesh/grating/glass sonst true, bullet?: überschreibt SURFACE,
  clip?: true        // nur für Spieler undurchlässig (unsichtbare Wand), Kugeln und Granaten gehen durch
  conveyor?: [vx,0,vz]                      // schiebt alles, was darauf steht
  ramp?: { axis: 'x'|'z', dir: 1|-1 }       // Keil: Höhe steigt von min.y auf max.y in Richtung dir
  ladder?: { nx, nz }                       // Leiter, Normale zeigt zum Spieler
  tag?: string }
Mover = { id, kind: 'pallet'|'crane'|'carriage'|'transfer'|'lift'|…, boxes: Collider[] (lokal),
  pose(t, out) → out { x, y, z, hidden? }, // immer achsparallel, keine Drehung
  deadly?: m/s }                            // ab dieser Geschwindigkeit tödlich beim Anfahren
```
Fahrpläne baut `makeTrack` aus `core/track.js`.

`src/map/visual.js`: `export async function createMapVisual({ gfx, mapData, onProgress }) → { update(t, dt, cam), setQuality(q), dispose() }`. Hängt alles in `gfx.scene`.

## 5. Renderer (`src/gfx/renderer.js`, Grafik-KI)

```
createGfx({ canvas, quality }) → gfx = {
  renderer, scene, camera,          // Hauptszene
  viewScene, viewCamera,            // Hände und Waffe, wird mit eigener Tiefe darüber gezeichnet
  quality,                          // 'niedrig' | 'mittel' | 'hoch'
  setQuality(q), setFov(senkrechtGrad), resize(), render(dt), info() }
```

## 6. Modelle und Effekte (`src/gfx/models/index.js`, Modell-KI)

```
loadModels({ gfx, onProgress }) → models = {
  worldWeapon(id) → Object3D        // Griff im Ursprung, Lauf nach -Z, oben +Y, Maßstab 1:1
  muzzle(id) → {x,y,z}              // Mündung in diesen Koordinaten
  icon(id) → URL                    // Seitenansicht als Bild, auch für vest, vesthelm, kit
  createCharacter(team) → Character
  createTwin(0|1) → { root, bed, update(dt, w), dispose() } | null     // Zwilling. null: lädt noch, undefined: fehlt
  createViewModel() → ViewModel
  createEffects({ world }) → Effects }

Character = { root, update(dt, s), play(action), die({ dx, dz, part }), revive(), dispose() }
  s = { x,y,z,yaw,pitch,vx,vy,vz,crouch,flags,weapon }  // weapon = Id-Text, flags = FLAG
  action: 'fire' 'reload' 'draw' 'throw' 'slash' 'hit' 'plant' 'defuse'
  Körper deckt sich mit den Kapseln aus core/hitbox.js.
  Beide Teams tragen dieselbe Baseballcap: Werkschutz dunkelblau, Saboteure rot, vorn gestickt „WISTRIKE“.

ViewModel = { root, setWeapon(id, { team }), play(action, opts), update(dt, m), muzzleWorld(out), ejectWorld(out) }
  action: 'draw' 'fire' 'reload' 'shellStart' 'shell' 'shellEnd' 'bolt' 'pump' 'slash' 'stab'
          'throwReady' 'throw' 'plant' 'plantStop' 'defuse' 'defuseStop' 'inspect' 'cancel'
  m = { speed, onGround, crouch, walk, dyaw, dpitch, zoom, recoilUp, recoilSide, visible }
  Zeitmarken beim Nachladen aus WEAPONS[id].reload (magOut, magIn, bolt), damit Bild und Ton passen.

Effects = { muzzle({weapon,x,y,z,dx,dy,dz,local}), tracer({x,y,z,tx,ty,tz,weapon}), impact({x,y,z,nx,ny,nz,mat,moverId}),
  blood({x,y,z,dx,dy,dz}), shell({x,y,z,dx,dy,dz,weapon}), explode({x,y,z}), bombExplode({x,y,z}),
  smoke({gid,x,y,z,radius,duration}), smokeEnd(gid), fire({gid,x,y,z,radius,duration}), fireEnd(gid),
  sparks({x,y,z}), down({x,y,z}) Daunen, update(t, dt), clear() }
```

## 7. Engine (`src/engine/`, Engine-KI)

```
world.js    new World(mapData)
  setTime(t)                         // stellt alle Mover auf t (gleicher Wert = keine Arbeit)
  time, mover(id) → { x,y,z,vx,vy,vz,hidden }
  raycast(o, d, max, mode) → Hit|null, raycastAll(o, d, max, mode) → Hit[]    // mode 'bullet'|'sight'|'solid'
    Hit = { dist, exitDist, x,y,z, nx,ny,nz, mat, bullet, moverId (-1 = fest), collider }
  overlapBox(min, max) → Collider|null
  ground(x, y, z, maxDown) → { y, mat, moverId, conveyor } | null

motor.js    createMotor(pos, yaw) → m;  stepMotor(world, m, cmd, dt, events)
  m = { x,y,z, vx,vy,vz, yaw, pitch, crouch 0..1, eye, onGround, onLadder, moverId, mat }
  cmd = { forward -1..1, right -1..1, yaw, pitch, jump, crouch, walk, maxSpeed, frozen }
  events (Array, wird gefüllt): { type:'jump'|'land'|'step'|'crush', mat, speed, loud, moverId }
  Vorher world.setTime(t) aufrufen. Fester Schritt MOVE.tick.

projectile.js  createProjectile({ type, x,y,z, vx,vy,vz, t });  stepProjectile(world, p, dt, events)  // 'bounce' { mat, speed }, p.rest

nav.js      buildNav(world, opts) → Nav, navFromJSON(json) → Nav, nav.toJSON()
  nav.path(from, to, { avoid? }) → [{ x,y,z, jump? }] | null, nav.nearest(p) → {x,y,z}|null, nav.randomPoint(rand) → {x,y,z}
  Schnelle Gurte (ab 3 m/s) kosten mit der Fahrtrichtung weniger und dagegen viel mehr als normaler Boden.
  tools/engine/build-nav.mjs schreibt assets/nav.json aus der echten Map. Nach jeder Änderung an src/map/data.js ausführen.

input.js    new Input({ element, settings })
  lock(), unlock(), locked, enabled, onLock(cb), fullscreen()
  poll() → { forward, right, jump, crouch, walk, fire, altfire, use, dx, dy (Radiant, fertig skaliert), pressed: Set<Aktion>, released: Set<Aktion> }
  divert({ move(dx, dy), click(taste) } | null)       // Maus an die Karte weitergeben, Laufen geht weiter
  Aktionen und Tasten aus core/settings.js.

ticker.js   createTicker(hz, fn(dt)) → { start(), stop() }     // Web Worker, läuft auch im Hintergrund-Tab weiter

net/index.js
  createLoopback() → { host, client }                          // Host spielt selbst mit
  mergeTransports(...host) → Transport
  hostRoom({ code?, onStatus }) → Promise<Transport>, joinRoom({ code, onStatus }) → Promise<Transport>, makeRoomCode()
  Transport = { role, code, now(), rtt(peerId), peers(), onPeer(cb), onLeave(cb), onMessage(cb(peerId, msg, reliable)),
                send(peerId, msg, reliable = true), broadcast(msg, reliable = true, exceptId), close() }
  msg: JSON-fähiges Objekt oder ArrayBuffer. Beim Client ist die Gegenstelle immer 'host'.
net/codec.js   encodeStates(time, states) → ArrayBuffer, decodeStates(buf) → { time, states }, isStates(buf)
  State = { id, x,y,z, vx,vy,vz, yaw, pitch, crouch, flags, weapon (Index), mover (-1 oder Id) }
  Bei mover >= 0 sind x,y,z relativ zum Ursprung des Movers.
net/interp.js  new InterpBuffer(): push(time, state), sample(time) → state|null, clear()
```

## 8. Spiellogik (`src/game/`, Programmier-KI)

```
server.js   new GameServer({ mapData, world, nav, transport, options })   options = { mode:'bomb'|'dm', roundsToWin, bots, botLevel 0..3, friendlyFire }
  tick(dt), dispose()                 // läuft beim Host, auch in Node
client.js   new GameClient({ mapData, world, transport, bus, input, settings, profile: { name } })
  update(dt), dispose()
  camera = { x,y,z, yaw, pitch, roll, fov (waagerecht 4:3), firstPerson, bodyId }
  view, entities, cmd, viewmodel (Zustand für ViewModel.update)
```

`client.view` für das HUD:
```
{ connected, mode, phase: 'lobby'|'warmup'|'freeze'|'live'|'planted'|'end'|'matchend',
  timeLeft, round, roundsToWin, score: { a, d }, winner, reason,
  me: { id, name, team: 'a'|'d'|null, alive, hp, armor, helmet, kit, money, weapon, mag, reserve,
        slots: { 1: id|null, 2: id|null, 3: 'cutter', 4: [ids], 5: bool }, reload: 0..1|null, spread (Grad), zoom 0|1|2,
        flash 0..1, place, canBuy, buyLeft, site: 'A'|'B'|null, hasBomb, hint: Text|null,
        progress: null | { kind: 'plant'|'defuse', value 0..1 } },
  spectate: null | { id, name, team, hp, weapon },
  players: [{ id, name, team, alive, bot, k, d, a, mvp, money, ping, hasBomb, x, z, yaw, spotted }],
  pings: [{ key, id, name, place, x, y, z, age }],         // nur eigenes Team, ältester zuerst, nach PING.time Sekunden weg
  bomb: { state: 'none'|'carried'|'dropped'|'planted'|'defused'|'exploded', x, y, z, site, left } }
```
`client.entities` für die Darstellung:
```
{ players: [{ id, team, x,y,z,yaw,pitch,vx,vy,vz,crouch,flags,weapon,alive }],   // ohne die eigene Figur in Ich-Sicht
  drops: [{ id, weapon, x,y,z,yaw }], grenades: [{ gid, type, x,y,z, spin }], bomb: { visible, x,y,z, planted, blink },
  twins: [{ id 0|1, name, x,y,z,yaw,vx,vz, state (TWINS), tilt 0 steht … 1 liegt, text, head: {x,y,z}, bed: null | { x,y,z,yaw,age } }] }
```
`client.cmd`: `join(team|'auto')`, `buy(id)`, `drop()`, `chat(text, teamOnly)`, `ping(x, z)` (Rückgabe false = gerade nicht möglich), `spectateNext()`, `admin({ t:'addbot'|'kickbots'|'restart'|'option', … })`.

### Easteregg: die Zwillinge

Lennart und Christian Schlingelbach schlafen in jedem Modus irgendwo in der Halle, jede Runde an einem anderen Platz.
Trifft ein Mensch einen von ihnen, jagen ihn beide, bis er stirbt: Schaut er weg, kommen sie langsam näher, schaut er hin, erstarren sie. Berührung ist tödlich.

- `game/twins.js` Ablauf beim Host. `game/twins-text.js` alle Sprüche. `game/twins-view.js` ruhige Bewegung beim Mitspieler.
- `gfx/models/twin.js` Figur (Netz aus `tools/models/build_twins.py`), `ui/bubbles.js` Sprechblasen.
- Getrennt vom Spiel: keine Kollision, Kugeln fliegen hindurch, Bots beachten sie nicht, keine Punkte und kein Geld. Eigener Zufall, damit gleiche Saat in `tools/game/sim.mjs` weiter dieselbe Partie ergibt.
  Ein Fehler darin schaltet nur die Zwillinge ab (`Twins.safe`).
- Zum Ausprobieren: `?zwillinge` in der Adresse des Hosts, dann liegen beide nach jedem Einstieg direkt vor dem Spieler.

## 9. Ereignisse auf dem Bus

Sendet `GameClient`, hören tun Sound, Effekte und HUD. `id` = Spieler, `local: true` = eigene Figur oder beobachtete Figur in Ich-Sicht.

| Ereignis | Nutzlast |
|---|---|
| `shot` | `{ id, local, weapon, x,y,z, dirs:[{x,y,z}], impacts:[{x,y,z,nx,ny,nz,mat,moverId,exit}] }` |
| `melee` | `{ id, local, heavy, hit: 'player'|'world'|null, mat, x,y,z }` |
| `dryfire`, `draw` | `{ id, local, weapon, x,y,z }` |
| `reload` | `{ id, local, weapon, phase: 'start'|'magout'|'magin'|'bolt'|'shell'|'end'|'cancel', x,y,z }` |
| `bolt` | `{ id, local, weapon, x,y,z }` Repetieren bei Schrot und Scharfschützengewehr |
| `zoom` | `{ level, weapon }` |
| `footstep` | `{ id, local, mat, loud 0..1, x,y,z }` |
| `jump`, `land` | `{ id, local, mat, speed, x,y,z }` |
| `hurt` | `{ id, local, attacker, dmg, hp, part, armor, x,y,z, dx,dy,dz }` |
| `hitmarker` | `{ dmg, part, kill }` eigener Treffer |
| `kill` | `{ victim, attacker, assist, weapon, head, wall, smoke, blind, x,y,z, dx,dz, part, names:{…}, teams:{…}, twin? }` twin = Nummer des Zwillings, wenn einer von ihnen es war |
| `spawn` | `{ id, local, team, x,y,z }` |
| `throw` | `{ id, local, gid, type, x,y,z }` |
| `bounce` | `{ gid, type, mat, speed, x,y,z }` |
| `explode` | `{ gid, type: 'he'|'flash'|'smoke'|'fire', x,y,z, radius, duration }` |
| `effectend` | `{ gid, type }` |
| `flash` | `{ amount 0..1, duration }` eigene Blendung |
| `bomb` | `{ state: 'plantstart'|'plantstop'|'planted'|'beep'|'defusestart'|'defusestop'|'defused'|'explode'|'pickup'|'drop', id, site, x,y,z }` |
| `round` | `{ phase, round, winner, reason, score }` |
| `buy` | `{ ok, item, reason }` |
| `pickup` | `{ id, local, weapon, x,y,z }` |
| `crush` | `{ id, local, x,y,z }` von der Anlage erfasst |
| `chat` | `{ id, name, team, text, teamOnly }` |
| `ping` | `{ id, local, name, place, x,y,z }` Stelle auf der Karte, nur vom eigenen Team |
| `puff` | `{ x,y,z }` ein Zwilling wurde getroffen |
| `notice` | `{ text, kind: 'info'|'gut'|'schlecht'|'bombe', time }` |
| `join`, `leave` | `{ id, name, bot }` |
| `ui` | `{ kind: 'hover'|'click'|'open'|'close'|'deny' }` sendet das HUD |

## 10. Sound (`src/audio/index.js`, Sound-KI)

```
createAudio({ bus, mapData, world, settings, onProgress }) → audio = {
  load() → Promise, unlock()          // nach dem ersten Klick
  update({ t, dt, x,y,z, yaw, pitch, alive, flash })
  setVolumes(vol), play(name, { x,y,z, gain, rate }), stopAll() }
```

## 11. Leistungsziele

- 60 Bilder pro Sekunde bei 1080p: „niedrig“ auf einem Bürorechner mit Chipsatzgrafik, „hoch“ auf einem Rechner mit Mittelklasse-Grafikkarte.
- Höchstens rund 300 Zeichenaufrufe und 1,5 Mio. Dreiecke im Blick bei „hoch“, 150 und 0,5 Mio. bei „niedrig“.
- Keine Speicheranforderungen in den Bildschleifen (Objekte wiederverwenden).
- Gesamtdownload unter 45 MB, Ziel 30 MB. Kein Einzelfile über 20 MB.
