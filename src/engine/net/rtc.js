// Mehrspieler sternförmig: Jeder Mitspieler hat genau eine Verbindung, und zwar zum Host.
// Ablauf beim Beitreten:
//   1. Beide melden sich bei mehreren öffentlichen Vermittlern an (paths.js).
//   2. Der Mitspieler ruft den Raum, der Host antwortet mit seinen Verbindungsdaten.
//   3. Direkte Verbindung per WebRTC, notfalls über einen TURN-Server.
//   4. Klappt das nicht in wenigen Sekunden, laufen die Spieldaten als Umweg über einen Vermittler (relay.js).
// Testschalter in der Adresse: ?vermittler=ws://… (PeerJS), ?mqtt=ws://…, ?ntfy=http://… oder =aus, ?ice=aus, ?direkt=aus, ?tabs=aus
import { Hub } from './hub.js';
import { HostClock } from './clock.js';
import { Link } from './link.js';
import { RelayLink } from './relay.js';
import { Paths, BROKERS } from './paths.js';
import { createCrypt } from './crypt.js';
import { makeRoomCode } from './index.js';

export const NET_VERSION = 3;          // hochzählen, wenn alte und neue Fassungen nicht mehr zusammenpassen
export const ICE = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] },
  // Freier TURN-Server von Evan Brass (github.com/evan-brass/masquerade), öffentlicher Zugang
  { urls: ['turn:turn.evan-brass.net', 'turns:turn.evan-brass.net:443?transport=tcp'], username: 'guest', credential: 'password' },
];
export const NET_BLOCKED = 'Dein Netz lässt keinen Vermittler durch, darum können sich die Rechner nicht finden. Das ist typisch für Firmennetz und VPN. Zu Hause oder über einen Handy-Hotspot sollte es klappen.';
const DIRECT_WAIT = 7000;              // ms, so lange darf die direkte Verbindung brauchen, danach zusätzlich der Umweg
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (n) => 'abcdefghijkmnpqrstuvwxyz23456789'[n & 31]).join('');

export function netConfig(opts = {}) {
  const q = new URLSearchParams(typeof location === 'undefined' ? '' : location.search), cfg = {};
  const v = (k) => q.get(k);
  if (v('vermittler')) cfg.peerjs = v('vermittler') === 'aus' ? false : v('vermittler');
  if (v('mqtt')) cfg.mqtt = v('mqtt') === 'aus' ? [] : [{ name: 'MQTT Test', url: v('mqtt'), relay: true }];
  if (v('ntfy')) cfg.ntfy = v('ntfy') === 'aus' ? false : v('ntfy');
  cfg.noDirect = v('direkt') === 'aus'; if (v('tabs') === 'aus') cfg.local = false;
  cfg.rtc = { iceServers: v('ice') === 'aus' ? [] : ICE };
  return { ...cfg, ...opts.net };
}
const gathered = (pc, ms) => new Promise((ok) => {
  if (pc.iceGatheringState === 'complete') { ok(); return; }
  const t = setTimeout(ok, ms); pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); ok(); } });
});
const farewell = (fn) => { if (typeof window !== 'undefined') window.addEventListener('pagehide', fn, { once: true }); };

// ------------------------------------------------------------------ Host
export async function hostRtc(opts = {}) {
  const say = opts.onStatus || (() => {}), guestSay = opts.onGuest || (() => {}), cfg = netConfig(opts), hub = new Hub('host');
  const links = new Map();             // Kennung des Mitspielers -> benutzte Verbindung
  const calls = new Map();             // Anruf -> { link, answer, early }
  const relays = new Map();            // Kennung -> Umweg
  let paths, crypt, code;

  const callbacks = (id, get) => ({
    onMessage: (m, rel) => { if (links.get(id) === get()) hub._deliver(id, m, rel); },
    onPing: (p) => { const l = get(); l.rtt = p.r || 0; l.ping({ c: p.c, h: hub.now() }); },
    onGo: () => {                      // erst jetzt zählt der Mitspieler als da
      const l = get(), old = links.get(id); if (old === l) return;
      links.set(id, l); if (old) { old.replaced = true; old.close('ersetzt'); }
      hub._join(id); guestSay(l.kind === 'umweg' ? 'Mitspieler über den Umweg verbunden' : 'Mitspieler direkt verbunden', 'gut');
    },
    onClose: (reason) => { const l = get(); if (relays.get(id) === l) relays.delete(id); if (links.get(id) !== l) return; links.delete(id); hub._leave(id); },
  });

  const offer = async (m) => {
    const known = calls.get(m.call);
    if (known) { if (known.answer) paths.send(m.from, known.answer); return; }
    const c = { early: [] }; calls.set(m.call, c);
    guestSay('Jemand tritt bei', 'info');
    if (cfg.noDirect) { c.answer = { t: 'answer', call: m.call, v: NET_VERSION, sdp: null }; paths.send(m.from, c.answer); return; }
    const pc = new RTCPeerConnection(cfg.rtc);
    c.link = new Link(pc, callbacks(m.from, () => c.link));
    setTimeout(() => { if (!c.link.open) c.link.close('zu langsam'); }, 45000);
    let sent = false;
    pc.onicecandidate = (e) => { if (e.candidate && sent) paths.send(m.from, { t: 'cand', call: m.call, c: e.candidate }, { rare: false }); };
    try {
      await pc.setRemoteDescription({ type: 'offer', sdp: m.sdp });
      for (const x of c.early.splice(0)) pc.addIceCandidate(x).catch(() => {});
      c.ready = true;
      await pc.setLocalDescription(); await gathered(pc, 1500);
      c.answer = { t: 'answer', call: m.call, v: NET_VERSION, sdp: pc.localDescription.sdp }; sent = true;
      paths.send(m.from, c.answer);
    } catch (e) { console.warn('[netz] Anruf nicht lesbar', e); c.answer = { t: 'answer', call: m.call, v: NET_VERSION, sdp: null }; paths.send(m.from, c.answer); }
  };
  const onMessage = (m) => {
    if (m.t === 'offer') {
      if (m.v !== NET_VERSION) { paths.send(m.from, { t: 'deny', call: m.call, why: 'version' }); return; }
      offer(m);
    } else if (m.t === 'cand') { const c = calls.get(m.call); if (!c) return; if (c.ready) c.link?.pc.addIceCandidate(m.c).catch(() => {}); else c.early.push(m.c); }
  };
  const onRelay = (guest, bytes, path) => {
    let l = relays.get(guest);
    if (l && l.path !== path && links.get(guest) !== l) { l.close('gewechselt', true); l = null; } // Mitspieler probiert den nächsten Vermittler
    if (!l || l.closed) { l = new RelayLink(path, { to: guest, guest, crypt }, null); const mine = l; Object.assign(l._cbs, callbacks(guest, () => mine)); relays.set(guest, l); }
    if (l.path === path) l.receive(bytes);
  };

  say('Raum wird geöffnet, Vermittler werden geprüft', 'info');
  let reached = true;
  for (let n = 0; ; n++) {
    code = opts.code || makeRoomCode(); crypt = await createCrypt(code);
    paths = new Paths({ crypt, self: 'host', cfg, onMessage, onRelay, onState: () => hub.onPaths?.(paths.list()) });
    try { await paths.open(); break; } catch (e) {
      if (e.code === 'taken') {
        paths.close(); if (!opts.code && n < 5) continue;
        const text = `Der Raumcode ${code} ist gerade vergeben. Öffne einen neuen Raum.`; say(text, 'schlecht'); throw new Error(text);
      }
      reached = false; if (paths.local) break;
      paths.close(); say(NET_BLOCKED, 'schlecht'); throw new Error(NET_BLOCKED);
    }
  }
  hub.code = code;
  hub.paths = () => paths.list();
  hub.rtt = (id) => links.get(id)?.rtt || 0;
  hub.kind = (id) => links.get(id)?.kind;
  hub.send = (id, msg, reliable = true) => links.get(id)?.send(msg, reliable);
  hub.kick = (id) => links.get(id)?.close('entfernt');
  hub.close = () => { for (const l of [...links.values(), ...relays.values()]) l.close(); setTimeout(() => paths.close(), 250); };
  farewell(() => { for (const l of links.values()) l.close(); });
  hub.report = () => paths.report();
  if (reached) say(`Raum ${code} ist offen.`, 'gut'); else say(`Raum ${code} ist nur auf diesem PC erreichbar. ${NET_BLOCKED}`, 'schlecht');
  return hub;
}

// ------------------------------------------------------------------ Mitspieler
export async function joinRtc(opts = {}) {
  const say = opts.onStatus || (() => {}), cfg = netConfig(opts), code = opts.code, clock = new HostClock();
  if (!/^[A-Z0-9]{5}$/.test(code)) { say('Der Raumcode hat fünf Zeichen.', 'schlecht'); throw new Error('Der Raumcode hat fünf Zeichen.'); }
  const hub = new Hub('client', code), me = newId(), call = newId(), crypt = await createCrypt(code), early = [];
  let link = null, direct = null, relay = null, timer = 0, answered = false, over = false, pc = null, tell = null;
  const timers = new Set(), later = (fn, ms) => { const t = setTimeout(fn, ms); timers.add(t); return t; };

  const chosen = new Promise((ok, no) => { tell = { ok, no }; });
  chosen.catch(() => {});
  const make = (get) => ({
    onOpen: () => { if (link || over) { get().close('unnötig'); return; } link = get(); tell.ok(); },
    onMessage: (m, rel) => { if (get() === link) hub._deliver('host', m, rel); },
    onPing: (p) => { if (get() !== link) return; clock.add(p.c, p.h, performance.now() / 1000); if (clock.samples.length === 6) hub._synced?.(); },
    onClose: (reason) => {
      const l = get();
      if (l === link) { clearInterval(timer); paths.close(); say(reason === 'verlassen' ? 'Der Host hat das Spiel beendet.' : 'Verbindung zum Host verloren.', 'schlecht'); hub._leave('host'); return; }
      if (l === direct && !link && !over) startRelay();
    },
  });
  // Umweg: die geeigneten Vermittler der Reihe nach probieren, der schnellste zuerst
  let relayStarted = false;
  function startRelay() {
    if (relayStarted || link || over || !answered) return; relayStarted = true;
    const list = paths.relays().sort((a, b) => (a.ms || 0) - (b.ms || 0));
    if (list.length) say('Direkt klappt es nicht, der Umweg über den Vermittler wird aufgebaut', 'info');
    const next = (i) => {
      if (link || over) return;
      if (i >= list.length) { relay = null; if (!direct || direct.closed) tell.no(Object.assign(new Error('kein Umweg'), { code: 'blockiert' })); return; }
      const r = new RelayLink(list[i], { to: 'host', guest: me, crypt }, make(() => r)); relay = r; r.hello();
      later(() => { if (!r.open && !link) { r.close('langsam'); next(i + 1); } }, 5000);
    };
    next(0);
  }
  const onMessage = async (m) => {
    if (m.call !== call || m.from !== 'host') return;
    if (m.t === 'deny') { tell.no(Object.assign(new Error('version'), { code: 'version' })); return; }
    if (m.t === 'answer' && !answered) {
      answered = true;
      if (m.v !== NET_VERSION) { tell.no(Object.assign(new Error('version'), { code: 'version' })); return; }
      say('Raum gefunden, Verbindung wird aufgebaut', 'info');
      if (!m.sdp || !pc) { startRelay(); return; }
      later(startRelay, DIRECT_WAIT);
      try { await pc.setRemoteDescription({ type: 'answer', sdp: m.sdp }); for (const c of early.splice(0)) pc.addIceCandidate(c).catch(() => {}); } catch (e) { console.warn('[netz]', e); startRelay(); }
    } else if (m.t === 'cand') { if (pc?.remoteDescription) pc.addIceCandidate(m.c).catch(() => {}); else early.push(m.c); }
  };

  say('Vermittler werden verbunden', 'info');
  const paths = new Paths({ crypt, self: me, cfg, onMessage, onRelay: (_, bytes, path) => { if (relay && relay.path === path) relay.receive(bytes); } });
  const stop = (text) => { over = true; for (const t of timers) clearTimeout(t); clearInterval(timer); direct?.close(); relay?.close(); setTimeout(() => paths.close(), 300); say(text, 'schlecht'); return new Error(text); };
  let blocked = false;
  const opening = paths.open().catch(() => { blocked = true; later(() => { if (!answered) tell.no(Object.assign(new Error('gesperrt'), { code: 'netz' })); }, 3000); });
  await Promise.race([opening, new Promise((r) => setTimeout(r, 1200))]);

  let sdp = null;
  if (!cfg.noDirect && typeof RTCPeerConnection !== 'undefined') {
    pc = new RTCPeerConnection(cfg.rtc); direct = new Link(pc, make(() => direct)); let sent = false;
    pc.onicecandidate = (e) => { if (e.candidate && sent) paths.send('host', { t: 'cand', call, c: e.candidate }, { rare: false }); };
    try { await pc.setLocalDescription(); await gathered(pc, 1500); sdp = pc.localDescription.sdp; } catch (e) { console.warn('[netz] kein WebRTC', e); }
    sent = true;
  }
  say(`Raum ${code} wird gesucht`, 'info');
  let tries = 0;
  const knock = () => { if (answered || link || over) return; paths.send('host', { t: 'offer', v: NET_VERSION, call, sdp: sdp || '' }, { rare: tries % 3 === 0 }); tries++; later(knock, 1500); };
  knock();
  // Sobald ein weiterer Weg steht, dort gleich nochmal anklopfen
  let known = 0; paths.onState = () => { const n = paths.openCount; if (n > known) { known = n; if (!answered && !link && !over) paths.send('host', { t: 'offer', v: NET_VERSION, call, sdp: sdp || '' }); } };
  later(() => { if (!answered) tell.no(Object.assign(new Error('still'), { code: blocked || !paths.openCount ? 'netz' : 'keinraum' })); }, opts.timeout || 20000);
  later(() => tell.no(Object.assign(new Error('zeit'), { code: 'blockiert' })), 40000);
  try { await chosen; } catch (e) {
    if (e.code !== 'version') say(paths.report(), 'schlecht');
    throw stop(e.code === 'netz' ? NET_BLOCKED : e.code === 'keinraum' ? `Raum ${code} antwortet nicht. Dein Netz ist in Ordnung. Stimmt der Code, ist der Host noch im Spiel, und zeigt sein Pausenmenü erreichbare Vermittler?`
      : e.code === 'version' ? 'Ihr habt verschiedene Spielversionen. Ladet beide die Seite mit Strg+F5 neu.'
      : 'Der Raum wurde gefunden, aber keine Verbindung kommt durch. Mit „Verbindung testen“ siehst du, was dein Netz sperrt.');
  }
  for (const t of timers) clearTimeout(t);
  if (link !== direct) direct?.close(); if (link !== relay) relay?.close();
  link.go();

  // Uhr stellen: erst ein paar schnelle Pings, danach jede halbe Sekunde einer
  const ping = () => link.ping({ c: performance.now() / 1000, r: clock.rtt });
  await new Promise((done) => {
    hub._synced = done; const gap = link.kind === 'umweg' ? 120 : 50;
    const quick = setInterval(() => { if (link.closed || clock.samples.length >= 6) { clearInterval(quick); done(); } else ping(); }, gap);
    setTimeout(() => { clearInterval(quick); done(); }, 5000);
  });
  if (link.closed) throw stop('Verbindung zum Host verloren.');
  clock.ready = true; timer = setInterval(ping, 500);
  // Bei direkter Verbindung werden die Vermittler nicht mehr gebraucht. Späte Verbindungsdaten noch kurz annehmen.
  if (link.kind === 'direkt') setTimeout(() => paths.close(), 6000);

  hub.kind = () => link.kind; hub.now = () => clock.now(); hub.rtt = () => clock.rtt; hub.paths = () => paths.list();
  hub.send = (id, msg, reliable = true) => link.send(msg, reliable);
  hub.close = () => { link.close(); setTimeout(() => paths.close(), 300); };
  farewell(() => link.close());
  hub._join('host');
  say(link.kind === 'umweg' ? 'Verbunden über den Umweg' : 'Direkt verbunden', 'gut');
  return hub;
}
