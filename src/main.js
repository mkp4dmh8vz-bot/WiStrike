// Einstieg: lädt alles, zeigt das Menü, startet und beendet Partien und treibt die Bildschleife an.
import { createBus } from './core/bus.js';
import { loadSettings } from './core/settings.js';
import { createMap } from './map/data.js';
import { h } from './ui/dom.js';
import { createMenu } from './ui/menu.js';
import { createHud } from './ui/hud.js';
import { createBuyMenu } from './ui/buymenu.js';
import { createScoreboard } from './ui/score.js';
import { createBigMap } from './ui/bigmap.js';
import { VERSION } from './core/const.js';

const params = new URLSearchParams(location.search);
const bus = createBus();
const settings = loadSettings();
const mapData = createMap();
const canvas = document.getElementById('game');
const ui = document.getElementById('ui');

const menu = createMenu({
  root: ui, bus, settings, mapData,
  onHost: () => start('host'), onJoin: (code) => start('join', code), onSolo: () => start('solo'),
  onSettings: applySettings,
  onTest: async (line) => (await import('./engine/net/index.js')).testNetwork(line),
});
const hud = createHud({ root: ui, bus, settings, mapData });
const buy = createBuyMenu({ root: ui, bus, settings });
const score = createScoreboard({ root: ui });
const bigMap = createBigMap({ root: ui, bus, settings, mapData, onPing: (x, z) => !!session?.client.cmd.ping(x, z) });

// ------------------------------------------------------------------ Laden
const parts = { halle: 0, modelle: 0, klang: 0 }, weight = { halle: 0.5, modelle: 0.35, klang: 0.15 };
let gfx = null, visual = null, models = null, audio = null, sceneSync = null, E = null, loadError = null;

function progress(key, f) {
  parts[key] = Math.max(parts[key], Math.min(1, f || 0));
  if (session?.busy) return;
  const all = Object.keys(parts).reduce((s, k) => s + parts[k] * weight[k], 0);
  menu.message(all < 0.999 ? 'Anlage wird geladen' : 'Bereit', all < 0.999 ? 'info' : 'ok', all < 0.999 ? all : null);
}

// Grafikstufe nach Grafikchip schätzen. Ruckelt es trotzdem, wird im Spiel heruntergeschaltet.
function guessQuality() {
  if (settings.quality !== 'auto') return settings.quality;
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    const x = gl.getExtension('WEBGL_debug_renderer_info');
    const n = String(x ? gl.getParameter(x.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    if (/swiftshader|llvmpipe|software|basic render/i.test(n)) return 'niedrig';
    if (/rtx|radeon rx|radeon pro|arc a\d|apple m\d|gtx 1[06]/i.test(n)) return 'hoch';
    if (/nvidia|geforce|radeon|iris xe|arc/i.test(n)) return 'mittel';
    return 'niedrig';
  } catch { return 'niedrig'; }
}

const warned = new Set();
const warnOnce = (k, e) => { if (!warned.has(k)) { warned.add(k); console.warn(`[${k}] einfache Fassung`, e); } };

const loading = (async () => {
  if (!matchMedia('(any-pointer: fine)').matches && !params.has('erzwingen')) throw new Error('WiStrike braucht Maus und Tastatur. Öffne den Link am PC.');
  const [world, net, ticker, input, nav, srv, cli, R] = await Promise.all([
    import('./engine/world.js'), import('./engine/net/index.js'), import('./engine/ticker.js'), import('./engine/input.js'), import('./engine/nav.js').catch((e) => { console.warn('[wegnetz]', e.message); return {}; }), import('./game/server.js'), import('./game/client.js'), import('./rohbau.js')]);
  E = { ...world, ...net, ...ticker, ...input, ...nav, ...srv, ...cli };
  // Fehlt ein Grafik- oder Tonteil, springt die einfache Fassung aus rohbau.js ein. Das Spiel bleibt spielbar.
  const rough = params.has('rohbau');
  const opt = async (path, what) => { if (rough) return null; try { return await import(path); } catch (e) { console.warn(`[${what}] nicht verfügbar, einfache Fassung`, e.message); return null; } };
  const [renderer, vis, mod, aud] = await Promise.all([opt('./gfx/renderer.js', 'renderer'), opt('./map/visual.js', 'halle'), opt('./gfx/models/index.js', 'modelle'), opt('./audio/index.js', 'klang')]);
  // Renderer und Halle gehören zusammen: fehlt eines, laufen beide in der einfachen Fassung
  gfx = (renderer && vis ? renderer : R).createGfx({ canvas, quality: params.get('q') || guessQuality() });
  const soundWorld = new E.World(mapData);
  audio = aud?.createAudio({ bus, mapData, world: soundWorld, settings, onProgress: (f) => progress('klang', f) }) || { load: async () => {}, unlock() {}, update() {}, setVolumes() {}, stopAll() {} };
  const safe = (f, fallback, what) => f().catch((e) => { console.warn(`[${what}] Laden fehlgeschlagen, einfache Fassung`, e); return fallback(); });
  [visual, models] = await Promise.all([
    vis && renderer ? safe(() => vis.createMapVisual({ gfx, mapData, onProgress: (f) => progress('halle', f) }), () => R.createMapVisual({ gfx, mapData }), 'halle') : R.createMapVisual({ gfx, mapData }),
    mod ? safe(() => mod.loadModels({ gfx, onProgress: (f) => progress('modelle', f) }), () => ({}), 'modelle') : {},
    audio.load().catch((e) => console.warn('[klang]', e)),
  ]);
  const M = models; // fehlende Teile einzeln ersetzen
  models = {
    worldWeapon: (id) => { try { const o = M.worldWeapon?.(id); if (o) return o; } catch { /* einfache Form */ } return R.simpleWeapon(id); },
    createCharacter: (t) => { try { const c = M.createCharacter?.(t); if (c) return c; } catch (e) { warnOnce('figur', e); } return R.simpleCharacter(t); },
    createTwin: (i) => { try { const c = M.createTwin?.(i); if (c !== undefined) return c; } catch (e) { warnOnce('zwilling', e); } return R.simpleTwin(i); },
    createViewModel: () => { try { const v = M.createViewModel?.(); if (v) return v; } catch (e) { warnOnce('hand', e); } return R.simpleView(gfx, models); },
    createEffects: (o) => { try { const x = M.createEffects?.(o); if (x) return x; } catch (e) { warnOnce('effekte', e); } return R.simpleEffects(gfx, o.world); },
  };
  audio.world = soundWorld;
  // Shader schon im Menü übersetzen, sonst steht das Bild beim Einstieg sekundenlang
  try { await gfx.renderer.compileAsync?.(gfx.scene, gfx.camera); } catch (e) { console.warn('[shader]', e); }
  for (const k in parts) progress(k, 1);
})();
loading.catch((e) => { loadError = e; console.error(e); menu.message(e.message || 'Laden fehlgeschlagen. Seite neu laden.', 'error'); });

// ------------------------------------------------------------------ Partie
let session = null, input = null, running = false;

async function start(kind, code) {
  if (session) return;
  const s = session = { kind, busy: true, code: null };
  menu.busy(true); menu.step(null);
  const status = (text, art) => { if (session !== s) return; if (kind !== 'solo') menu.step(text, art); menu.message(text, { schlecht: 'error', gut: 'ok', warn: 'warn' }[art] || 'info'); };
  // Host sieht im Spiel, wenn jemand beitritt oder hängen bleibt
  const guest = (text, art) => bus.emit('notice', { text, kind: art, time: 3 });
  try {
    status('Anlage wird geladen');
    const timer = setInterval(() => { const all = Object.keys(parts).reduce((a, k) => a + parts[k] * weight[k], 0); if (all < 0.999) menu.message('Anlage wird geladen', 'info', all); }, 200);
    try { await loading; } finally { clearInterval(timer); }
    if (loadError) throw loadError;
    input ??= new E.Input({ element: canvas, settings });
    const m = settings.match;
    if (kind === 'join') {
      status(`Verbinde mit Raum ${code}`);
      s.transport = await E.joinRoom({ code, onStatus: status });
      s.code = code;
    } else {
      const lb = E.createLoopback();
      s.transport = lb.client;
      let hostSide = lb.host;
      if (kind === 'host') {
        status('Raum wird geöffnet');
        s.net = await E.hostRoom({ code: params.get('raum') || undefined, onStatus: status, onGuest: guest });
        s.net.onPaths = showReach; s.code = s.net.code; hostSide = E.mergeTransports(lb.host, s.net);
      }
      const world = new E.World(mapData);
      const nav = await loadNav(world);
      s.server = new E.GameServer({ mapData, world, nav, transport: hostSide, options: { mode: m.mode, roundsToWin: m.roundsToWin, bots: m.bots, botLevel: m.botLevel, friendlyFire: false, twins: params.has('zwillinge') ? 'nah' : undefined } });
      s.ticker = E.createTicker(64, (dt) => { try { part('server', () => s.server.tick(dt)); } catch (e) { console.error('[server]', e); } });
      s.ticker.start();
    }
    const { createScene } = await import('./scene.js');
    s.world = new E.World(mapData);
    s.client = new E.GameClient({ mapData, world: s.world, transport: s.transport, bus, input, settings, profile: { name: settings.name } });
    s.scene = createScene({ gfx, models, bus, world: s.world, mapData });
    s.busy = false;
    if (s.code) history.replaceState(null, '', '#' + s.code);
    await until(() => s.client.connected || s.client.view?.refused || session !== s, 10000).catch(() => { throw new Error('Der Raum antwortet nicht. Versuch es noch einmal.'); });
    if (session !== s) return;
    if (s.client.view.refused) throw new Error(s.client.view.refused);
    menu.busy(false); menu.hide(); canvas.hidden = false; gfx.resize();
    input.guard?.(true);
    running = true; last = performance.now(); requestAnimationFrame(frame);
    chooseTeam();
  } catch (e) {
    console.error(e); cleanup(s); menu.busy(false);
    if (kind !== 'solo') menu.step(e.message, 'schlecht');
    menu.message(/dynamically imported|module script/i.test(e.message) ? 'Dieser Teil fehlt in der Testversion noch. „Allein gegen Bots“ geht schon.' : e.message || 'Das hat nicht geklappt.', 'error');
  }
}
const until = (f, ms) => new Promise((ok, no) => { const t0 = performance.now(); (function p() { if (f()) ok(); else if (performance.now() - t0 > ms) no(new Error('Zeit abgelaufen')); else setTimeout(p, 30); })(); });
let navCache = null;
async function loadNav(world) {
  if (navCache) return navCache;
  try { const r = await fetch(new URL('../assets/nav.json?v=' + VERSION, import.meta.url)); if (r.ok) navCache = E.navFromJSON(await r.json()); } catch (e) { console.warn('[wegnetz]', e); }
  return (navCache ??= E.buildNav?.(world) ?? null);
}

function cleanup(s) {
  running = false;
  for (const f of [() => s.ticker?.stop(), () => s.client?.dispose?.(), () => s.server?.dispose?.(), () => s.scene?.dispose(), () => s.transport?.close?.(), () => s.net?.close?.()]) { try { f(); } catch (e) { console.warn('[ende]', e); } }
  if (session === s) session = null;
}
function end(text = 'Spiel verlassen', art = 'info') {
  const s = session; if (!s) return;
  closeMap(false); cleanup(s); buy.hide(); score.hide(); hud.hide(); menu.hidePause(); menu.hideTeams();
  input?.unlock(); input?.guard?.(false); audio?.stopAll?.();
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  canvas.hidden = true; history.replaceState(null, '', location.pathname + location.search);
  menu.show(); menu.message(text, art);
}

bus.on('closed', (e) => { if (running && session) end(e.text || 'Die Verbindung ist weg.', 'error'); });

// ------------------------------------------------------------------ Teamwahl, Pause, Tasten
const room = () => (session?.code ? { code: session.code, link: `${location.origin}${location.pathname}#${session.code}` } : null);
// Wie gut ist der Raum erreichbar, und wie hängen wir dran?
function showReach() {
  const s = session; let r = null;
  if (s?.net) {
    const l = s.net.paths(), n = l.filter((p) => p.state === 'auf').length;
    r = n ? { text: `Freunde finden deinen Raum über ${n} von ${l.length} Vermittlern.` } : l.some((p) => p.state === 'startet') ? { text: 'Die Vermittler werden geprüft.' }
      : { bad: true, text: 'Achtung: Nur Tabs auf diesem PC kommen in deinen Raum. Dein Netz lässt keinen Vermittler durch, das ist typisch für Firmennetz und VPN.' };
  } else if (s?.kind === 'join' && s.transport?.kind) r = { text: `${s.transport.kind() === 'umweg' ? 'Verbunden über den Umweg' : 'Direkt verbunden'}, ${Math.round(s.transport.rtt() * 1000)} ms zum Host.` };
  menu.setReach(r);
}
function chooseTeam() {
  closeMap(false); release();
  menu.hidePause();
  showReach();
  menu.showTeams(session.client, (team) => { session.client.cmd.join(team); session.joined = true; grab(); }, room());
}
function openPause() {
  if (!session || menu.pauseOpen || menu.teamsOpen) return;
  closeMap(false); buy.hide(); release(); showReach();
  menu.showPause({ resume: closePause, team: () => { menu.hidePause(); chooseTeam(); }, leave: () => end(), room: room(), admin: session.server ? (o) => session.client.cmd.admin(o) : null });
}
function closePause() { menu.hidePause(); menu.panel.hide(); grab(); }

// Maus einfangen oder freigeben. "wanted" merkt sich, ob das Freigeben Absicht war.
let wanted = false, fsTime = -1e9;
async function grab() {
  wanted = true; audio?.unlock?.(); input.enabled = true;
  // Vollbild und Mausfang im selben Klick anfordern, sonst lehnt der Browser das zweite ab
  const jobs = [];
  if (settings.fullscreen && !document.fullscreenElement && !params.has('fenster')) { fsTime = performance.now(); jobs.push(input.fullscreen()); }
  jobs.push(input.lock());
  await Promise.allSettled(jobs);
}
function release() { wanted = false; input?.unlock(); }

// Große Karte: Die Maus bleibt gefangen und führt den Zeiger auf der Karte, laufen geht weiter
function openMap() {
  if (buy.open) buy.hide();
  bigMap.show(session.client); input.divert(bigMap.pointer);
  if (!input.locked) grab();
}
function closeMap(back = true) {
  if (!bigMap.open) return;
  bigMap.hide(); input?.divert(null);
  if (back && !input.locked) grab();
}

const isKey = (a, e) => settings.binds[a]?.includes(e.code);
addEventListener('keydown', (e) => {
  if (!session || session.busy || !session.client || !session.joined) return;
  if (hud.chatOpen || menu.panel.capturing) return;
  if (menu.panel.open) { if (e.code === 'Escape') { e.preventDefault(); menu.panel.hide(); } return; }
  if (e.code === 'Escape' && bigMap.open) { e.preventDefault(); e.stopImmediatePropagation(); closeMap(); return; }
  if (e.code === 'Escape') { e.preventDefault(); if (buy.open) { buy.hide(); grab(); } else if (menu.pauseOpen) closePause(); else if (!menu.teamsOpen) openPause(); return; }
  if (menu.pauseOpen || menu.teamsOpen) return;
  if (buy.open && /^(Digit|Numpad)\d$/.test(e.code)) { e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) buy.digit(+e.code.slice(-1)); return; }
  if (e.repeat) return;
  if (isKey('map', e)) { e.preventDefault(); if (bigMap.open) closeMap(); else openMap(); }
  else if (isKey('buy', e)) { e.preventDefault(); closeMap(false); if (buy.open) { buy.hide(); grab(); } else if (buy.show(session.client)) release(); }
  else if (isKey('score', e)) { e.preventDefault(); score.show(session.client.view, room() ? `Raum ${room().code}` : 'Allein gegen Bots'); }
  else if (isKey('chat', e) || isKey('teamchat', e)) {
    e.preventDefault(); if (buy.open) return; closeMap(false);
    const team = isKey('teamchat', e); input.enabled = false; release();
    hud.openChat(team, (txt) => { if (txt) session?.client.cmd.chat(txt, team); grab(); });
  }
}, true);
addEventListener('keyup', (e) => { if (isKey('score', e)) score.hide(); }, true);
document.addEventListener('pointerlockchange', () => {
  // Maus wurde ohne unser Zutun frei (Esc, Fensterwechsel): Pausenmenü zeigen
  if (document.pointerLockElement || !wanted || !session || session.busy) return;
  if (performance.now() - fsTime < 1500) { setTimeout(() => { if (wanted && !document.pointerLockElement) input.lock()?.catch?.(() => {}); }, 250); return; } // Wechsel ins Vollbild
  wanted = false; if (!buy.open && !hud.chatOpen && !menu.teamsOpen) openPause();
});
canvas.addEventListener('mousedown', () => { if (session?.joined && !input.locked && !menu.pauseOpen && !menu.teamsOpen) { if (buy.open) buy.hide(); grab(); } });
addEventListener('resize', () => gfx?.resize());
addEventListener('contextmenu', (e) => { if (session) e.preventDefault(); });

function applySettings(what) {
  if (gfx && settings.quality !== 'auto' && gfx.quality !== settings.quality) { gfx.setQuality(settings.quality); visual?.setQuality?.(settings.quality); }
  audio?.setVolumes?.(settings.vol);
  if (what === 'Dein Name') return;
}

// ------------------------------------------------------------------ Bildschleife
let last = 0;
const mess = params.has('messen') ? {} : null;                 // ?messen sammelt Rechenzeiten je Teil
const part = mess ? (n, f) => { const t = performance.now(); f(); const d = performance.now() - t, m = (mess[n] ||= { n: 0, sum: 0, max: 0 }); m.n++; m.sum += d; m.max = Math.max(m.max, d); } : (n, f) => f();
function frame(now) {
  if (!running || !session?.client) return;
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, Math.max(0.0005, (now - last) / 1000)); last = now;
  const s = session, c = s.client;
  try {
    part('spiel', () => c.update(dt));
    const t = s.transport.now(), cam = c.camera, v = c.view;
    part('szene', () => s.scene.update(c, t, dt));
    part('halle', () => visual.update(t, dt, cam));
    part('ton', () => { audio.world?.setTime(t);
    audio.update({ t, dt, x: cam.x, y: cam.y, z: cam.z, yaw: cam.yaw, pitch: cam.pitch, alive: v.me.alive, flash: v.me.flash }); });
    part('hud', () => { hud.update(c, t, dt); bigMap.update(c, t); buy.update(); score.update(v, room() ? `Raum ${room().code}` : 'Allein gegen Bots'); });
    if (v.phase === 'matchend' && score.el.hidden) score.show(v, 'Die nächste Partie startet gleich.');
    else if (v.phase !== 'matchend' && s.endBoard) score.hide();
    s.endBoard = v.phase === 'matchend';
    part('bild', () => gfx.render(dt));
    s.frames = (s.frames || 0) + 1; if (s.frames === 3) window.__ready = true;
  } catch (e) { if (!s.err) { s.err = 1; console.error('[bild]', e); } }
  smoothPlay(dt);
}

// Flüssig bleiben: Fällt die Bildrate, sinkt zuerst die Auflösung in Stufen. Reicht das bei „Automatisch“ nicht,
// geht die Grafikstufe eins runter. Läuft es lange gut, wird die Auflösung wieder angehoben.
const STEPS = [1, 0.85, 0.72, 0.61, 0.52];
const smooth = { t: 0, n: 0, step: 0, good: 0, hold: 0 };
function smoothPlay(dt) {
  if (!document.hasFocus() || !gfx.setScale) { smooth.t = smooth.n = 0; return; }
  smooth.t += dt; smooth.n++; smooth.hold = Math.max(0, smooth.hold - dt);
  if (smooth.t < 1.5) return;
  const fps = smooth.n / smooth.t; smooth.t = smooth.n = 0;
  if (!settings.dynRes && smooth.step) { smooth.step = 0; gfx.setScale(1); }
  if (fps < 50) {
    if (settings.dynRes && smooth.step < STEPS.length - 1) { if (smooth.good > 0) smooth.hold = 60; smooth.good = 0; gfx.setScale(STEPS[++smooth.step]); return; }
    if (settings.quality === 'auto' && !params.has('q') && fps < 45 && gfx.quality !== 'niedrig' && (smooth.bad = (smooth.bad || 0) + 1) >= 3) {
      const q = gfx.quality === 'hoch' ? 'mittel' : 'niedrig'; smooth.bad = 0; smooth.step = 1; gfx.setQuality(q); visual.setQuality?.(q); gfx.setScale(STEPS[1]);
      bus.emit('notice', { text: `Grafik auf „${q}“ gestellt, damit es flüssig läuft`, kind: 'info', time: 4 });
    }
  } else if (fps > 57 && smooth.step > 0 && !smooth.hold) { smooth.good += 1.5; if (smooth.good >= 12) { smooth.good = 0.1; gfx.setScale(STEPS[--smooth.step]); } }
}

// ------------------------------------------------------------------ Los
menu.show((location.hash.match(/^#([A-Za-z0-9]{5})$/)?.[1] || '').toUpperCase());
menu.message('Anlage wird geladen', 'info', 0.01);
addEventListener('hashchange', () => { const c = location.hash.slice(1).toUpperCase(); if (!session && c.length === 5) menu.show(c); });
window.__ws = { mess, get session() { return session; }, get gfx() { return gfx; }, get visual() { return visual; }, bus, settings, mapData, start, end };
// Schnellstart für Tests: ?solo=a
if (params.has('solo')) { settings.name ||= 'Tester'; start('solo').then(() => { menu.hideTeams(); session.client.cmd.join(params.get('solo') || 'auto'); session.joined = true; }); }
