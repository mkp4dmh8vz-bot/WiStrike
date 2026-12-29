// Eine Verbindung zu einem Mitspieler: RTCPeerConnection mit zwei Datenkanälen.
//   fest:    kommt sicher und in Reihenfolge an (Käufe, Treffer, Chat). Große Nachrichten werden gestückelt.
//   schnell: darf verloren gehen (Positionen). Staut es sich, wird lieber weggeworfen als gewartet.
// Rahmen: Text 'J…' = JSON, 'C0…'/'C1…' = Stück/letztes Stück, 'B<n>' = die nächsten n Binärstücke gehören zusammen,
// 'P…' = Ping und Antwort, 'G' = los geht's, 'X' = Tschüss. Binär ohne Ankündigung = eine ganze ArrayBuffer-Nachricht.
import { toBuffer } from './hub.js';

const PIECE = 16000;            // sicher unter der Grenze aller Browser
const HIGH = 256 * 1024;        // so viel darf im festen Kanal warten
const JAM = 32 * 1024;          // ab hier werden schnelle Pakete verworfen
const SILENCE = 15000;          // ms ohne jede Nachricht = Verbindung verloren
const GRACE = 45000;            // kurz nach dem Beitritt mehr Geduld: Langsame Rechner hängen beim Laden der Grafik

export class Link {
  constructor(pc, { onOpen, onMessage, onPing, onClose, onGo }) {
    this.pc = pc; this.kind = 'direkt'; this.open = false; this.closed = false; this.dropped = 0; this.heard = performance.now();
    this._queue = []; this._parts = []; this._bin = null; this._cbs = { onOpen, onMessage, onPing, onClose, onGo };
    this.rel = pc.createDataChannel('fest', { negotiated: true, id: 0, ordered: true });
    this.fast = pc.createDataChannel('schnell', { negotiated: true, id: 1, ordered: false, maxRetransmits: 0 });
    this.rel.bufferedAmountLowThreshold = HIGH / 4;
    this.rel.onbufferedamountlow = () => this._pump();
    for (const c of [this.rel, this.fast]) {
      c.binaryType = 'arraybuffer';
      c.onopen = () => { if (!this.open && this.rel.readyState === 'open' && this.fast.readyState === 'open') { this.open = true; this.heard = this.since = performance.now(); this._pump(); onOpen?.(); } };
      c.onmessage = (e) => this._receive(e.data, c === this.rel);
      c.onclose = () => this.close('getrennt');
    }
    pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed') this.close(this.open ? 'verloren' : 'blockiert'); };
    let last = performance.now();
    this._watch = setInterval(() => {
      const now = performance.now(); if (now - last > 2500) this.heard += now - last; last = now;   // der eigene Rechner hing, nicht die Leitung
      if (this.open && now - this.heard > (now - this.since < 60000 ? GRACE : SILENCE)) this.close('verloren');
    }, 1000);
  }

  send(msg, reliable = true) {
    if (this.closed) return;
    const bin = toBuffer(msg), data = bin || 'J' + JSON.stringify(msg), size = bin ? bin.byteLength : data.length;
    if (!reliable && size <= PIECE) {
      if (this.fast.readyState !== 'open' || this.fast.bufferedAmount > JAM) { this.dropped++; return; }
      this._put(this.fast, data);
      return;
    }
    if (size <= PIECE) this._queue.push(data);
    else if (bin) { this._queue.push('B' + Math.ceil(size / PIECE)); for (let i = 0; i < size; i += PIECE) this._queue.push(bin.slice(i, i + PIECE)); }
    else for (let i = 1; i < size; i += PIECE) this._queue.push((i + PIECE >= size ? 'C1' : 'C0') + data.slice(i, i + PIECE));
    this._pump();
  }
  go() { this._put(this.rel, 'G'); }                          // Mitspieler hat sich für diese Verbindung entschieden
  ping(o) { if (this.fast.readyState === 'open' && this.fast.bufferedAmount < JAM) this._put(this.fast, 'P' + JSON.stringify(o)); }
  _put(channel, data) { try { channel.send(data); } catch { this.dropped++; } }
  _pump() { while (this._queue.length && this.rel.readyState === 'open' && this.rel.bufferedAmount < HIGH) this._put(this.rel, this._queue.shift()); }

  _receive(d, reliable) {
    this.heard = performance.now();
    if (typeof d !== 'string') {
      if (!reliable || !this._bin) { this._cbs.onMessage?.(d, reliable); return; }
      const b = this._bin; b.parts.push(d);
      if (b.parts.length < b.n) return;
      this._bin = null;
      const out = new Uint8Array(b.parts.reduce((s, p) => s + p.byteLength, 0)); let at = 0;
      for (const p of b.parts) { out.set(new Uint8Array(p), at); at += p.byteLength; }
      this._cbs.onMessage?.(out.buffer, true);
      return;
    }
    const k = d[0];
    try {
      if (k === 'J') this._cbs.onMessage?.(JSON.parse(d.slice(1)), reliable);
      else if (k === 'P') this._cbs.onPing?.(JSON.parse(d.slice(1)));
      else if (k === 'C') { this._parts.push(d.slice(2)); if (d[1] === '1') this._cbs.onMessage?.(JSON.parse(this._parts.splice(0).join('')), true); }
      else if (k === 'B') this._bin = { n: +d.slice(1), parts: [] };
      else if (k === 'G') this._cbs.onGo?.();
      else if (k === 'X') this.close('verlassen');
    } catch (e) { console.warn('[netz] unlesbare Nachricht', e); }
  }

  close(reason = 'beendet') {
    if (this.closed) return;
    this.closed = true; clearInterval(this._watch);
    if (this.rel.readyState === 'open') this._put(this.rel, 'X');
    setTimeout(() => this.pc.close(), 150);                   // dem Abschied kurz Zeit geben
    this._cbs.onClose?.(reason, this.open);
  }
}
