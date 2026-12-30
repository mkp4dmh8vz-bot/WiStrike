// Verbindungstest: prüft, welche Wege im eigenen Netz funktionieren. Zeigt bewusst keine IP-Adressen an.
import { Paths } from './paths.js';
import { createCrypt } from './crypt.js';
import { netConfig, ICE } from './rtc.js';

// onLine({ name, ok: true|false|null, text }) wird für jede Zeile aufgerufen, null = läuft noch
export async function diagnose(onLine) {
  const cfg = netConfig(), out = [], line = (name, ok, text) => { const o = { name, ok, text }; if (ok !== null) out.push(o); onLine(o); };
  const crypt = await createCrypt('TEST' + Math.random().toString(36).slice(2, 8));
  let shown = new Map();
  const show = () => { for (const p of paths.all) { const k = p.state + (p.ms || ''); if (shown.get(p) === k || p.state === 'startet') continue; shown.set(p, k); line(p.base || p.name, p.state === 'auf', p.state === 'auf' ? `geht, ${p.ms} ms${/Abruf/.test(p.name) ? ', nur durch Nachfragen' : ''}` : p.state === 'stumm' ? 'verbunden, aber Nachrichten kommen nicht an' : 'nicht erreichbar'); } };
  const paths = new Paths({ crypt, self: 'pruefer1', cfg: { ...cfg, local: false }, onMessage: () => {}, onState: show });
  for (const p of paths.all) line(p.name, null, 'wird geprüft');
  paths.open().catch(() => {});
  await new Promise((r) => { const t0 = performance.now(), w = setInterval(() => { if (paths.all.every((p) => p.state !== 'startet') || performance.now() - t0 > 20000) { clearInterval(w); r(); } }, 150); });
  for (const p of paths.all) if (p.state === 'startet') p.state = 'zu'; show();
  const relay = paths.relays().length > 0;
  setTimeout(() => paths.close(), 200);

  // Direkte Verbindung: Findet ein STUN-Server unsere öffentliche Adresse, kommt UDP grundsätzlich durch
  const gather = (rtc, want, ms) => new Promise((r) => {
    let pc; try { pc = new RTCPeerConnection(rtc); } catch { r(null); return; }
    const ports = new Set(); const end = (v) => { clearTimeout(t); pc.close(); r(v); }; const t = setTimeout(() => end(ports.size ? ports : null), ms);
    pc.createDataChannel('x'); pc.onicecandidate = (e) => { if (!e.candidate) end(ports.size ? ports : null); else if (e.candidate.type === want) ports.add(e.candidate.port + '/' + e.candidate.protocol); };
    pc.setLocalDescription().catch(() => end(null));
  });
  line('Direkte Verbindung', null, 'wird geprüft'); line('TURN-Server', null, 'wird geprüft');
  const ice = cfg.rtc.iceServers.length ? ICE : [];
  const [stun, turn] = await Promise.all([gather({ iceServers: ice.slice(0, 1) }, 'srflx', 6000), gather({ iceServers: ice.slice(1), iceTransportPolicy: 'relay' }, 'relay', 8000)]);
  line('Direkte Verbindung', !!stun, stun ? 'dein Netz lässt sie zu' : 'wird von deinem Netz gesperrt');
  line('TURN-Server', !!turn, turn ? 'geht' : 'nicht erreichbar');
  const n = out.filter((o) => o.ok && !/Direkt|TURN/.test(o.name)).length;
  const sum = !n ? 'Hier geht kein Mehrspieler mit anderen Rechnern: Dein Netz lässt keinen Vermittler durch. Zu Hause oder über einen Handy-Hotspot sollte es klappen. Auch ein VPN kann der Grund sein.'
    : stun || turn ? 'Alles gut: Räume werden gefunden und eine direkte Verbindung ist möglich.' : relay ? 'Räume werden gefunden. Direkt geht in deinem Netz nicht, das Spiel nimmt den Umweg und läuft etwas träger.' : 'Räume werden gefunden, aber es kommt keine Spielverbindung zustande.';
  return { lines: out, ok: n > 0 && (!!stun || !!turn || relay), text: sum };
}
