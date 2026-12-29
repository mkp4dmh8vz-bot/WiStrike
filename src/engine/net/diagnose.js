// Verbindungstest: prüft, welche Wege im eigenen Netz funktionieren. Zeigt bewusst keine IP-Adressen an.
import { Paths } from './paths.js';
import { createCrypt } from './crypt.js';
import { netConfig, ICE } from './rtc.js';

// onLine({ name, ok: true|false|null, text }) wird für jede Zeile aufgerufen, null = läuft noch
export async function diagnose(onLine) {
  const cfg = netConfig(), out = [], line = (name, ok, text) => { const o = { name, ok, text }; if (ok !== null) out.push(o); onLine(o); };
  const crypt = await createCrypt('TEST' + Math.random().toString(36).slice(2, 8));
  const paths = new Paths({ crypt, self: 'pruefer', cfg, onMessage: (m) => { m.t === 'echo' && back.get(m.n)?.(); } }), back = new Map();
  for (const p of paths.all) line(p.name, null, 'wird geprüft');
  await Promise.all([paths.open(9000).catch(() => {}), new Promise((r) => setTimeout(r, 200))]);
  await new Promise((r) => { const t0 = performance.now(); const w = setInterval(() => { if (paths.all.every((p) => p.state !== 'startet') || performance.now() - t0 > 9500) { clearInterval(w); r(); } }, 100); });
  // Echo: Nachricht an sich selbst schicken, erst dann ist der Weg wirklich brauchbar
  for (const p of paths.all) {
    if (p.state !== 'auf') { line(p.name, false, 'nicht erreichbar'); continue; }
    const n = Math.random().toString(36).slice(2), t0 = performance.now();
    const ok = await new Promise((r) => { back.set(n, () => r(true)); setTimeout(() => r(false), 4000); crypt.sealObj({ t: 'echo', n, i: n }).then((b) => p.send('pruefer', b)); });
    line(p.name, ok, ok ? `geht, ${Math.round(performance.now() - t0)} ms` : 'verbunden, aber Nachrichten kommen nicht an');
  }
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
  const sum = !n ? 'Hier geht kein Mehrspieler: Dein Netz sperrt alle Vermittler. Probier ein anderes Netz, z. B. einen Handy-Hotspot, und schalte ein VPN aus.'
    : stun || turn ? 'Alles gut: Räume werden gefunden und eine direkte Verbindung ist möglich.' : relay ? 'Räume werden gefunden. Direkt geht in deinem Netz nicht, das Spiel nimmt den Umweg und läuft etwas träger.' : 'Räume werden gefunden, aber es kommt keine Spielverbindung zustande.';
  return { lines: out, ok: n > 0 && (!!stun || !!turn || relay), text: sum };
}
