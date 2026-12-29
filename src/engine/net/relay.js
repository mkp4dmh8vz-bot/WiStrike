// Umweg: Kommt keine direkte Verbindung zustande (Firmennetz, Mobilfunk, strenge Firewall), laufen die Spieldaten
// verschlüsselt über einen der MQTT-Vermittler. Etwas träger, aber es geht fast überall, wo Webseiten gehen.
// Gleiche Schnittstelle wie Link in link.js.
// Rahmen: [Art][Folgenummer, 4 Byte][0 = Text, 1 = binär][Inhalt]
import { toBuffer } from './hub.js';
import { createTicker } from '../ticker.js';
const te = new TextEncoder(), td = new TextDecoder();
const HELLO = 72, WELCOME = 104, SURE = 82, FAST = 70, ACK = 65, PING = 80, GO = 71, BYE = 88;
const GAP = 60, RESEND = 900, SILENCE = 18000, GRACE = 45000;

export class RelayLink {
  constructor(path, { to, guest, crypt }, callbacks) {   // onOpen, onMessage, onPing, onClose, onGo
    Object.assign(this, { path, to, guest, crypt }); this._cbs = { ...callbacks };
    this.open = false; this.closed = false; this.heard = performance.now(); this.kind = 'umweg'; this.dropped = 0;
    this._seq = 0; this._next = 1; this._wait = new Map(); this._early = new Map(); this._lastFast = 0; this._tx = Promise.resolve(); this._rx = Promise.resolve();
    this._tick = createTicker(4, () => this._care()); this._tick.start();
  }
  hello() { this._hello = true; this._put(HELLO, 0, 0, new Uint8Array(0)); }
  go() { this._put(GO, 0, 0, new Uint8Array(0)); }
  send(msg, reliable = true) {
    if (this.closed) return;
    const bin = toBuffer(msg), body = bin ? new Uint8Array(bin) : te.encode(JSON.stringify(msg)), flag = bin ? 1 : 0;
    if (!reliable) { const now = performance.now(); if (now - this._lastFast < GAP || this.path.jam > 40000) { this.dropped++; return; } this._lastFast = now; this._put(FAST, 0, flag, body); return; }
    const seq = ++this._seq; this._wait.set(seq, { flag, body, t: performance.now() }); this._put(SURE, seq, flag, body);
  }
  ping(o) { this._put(PING, 0, 0, te.encode(JSON.stringify(o))); }
  _put(kind, seq, flag, body) {
    const f = new Uint8Array(6 + body.length); f[0] = kind; new DataView(f.buffer).setUint32(1, seq); f[5] = flag; f.set(body, 6);
    this._tx = this._tx.then(() => this.crypt.seal(f)).then((b) => { this.path.raw(this.to, this.guest, b); }).catch(() => {});
  }
  receive(bytes) { this._rx = this._rx.then(() => this.crypt.open(bytes)).then((f) => { if (f && f.length >= 6 && !this.closed) this._frame(f); }).catch((e) => console.warn('[umweg]', e)); }
  _frame(f) {
    this.heard = performance.now();
    const kind = f[0], seq = new DataView(f.buffer, f.byteOffset).getUint32(1), body = f.slice(6), val = () => (f[5] ? body.buffer : JSON.parse(td.decode(body)));
    if (kind === HELLO) { this._put(WELCOME, 0, 0, new Uint8Array(0)); this._ready(); }
    else if (kind === WELCOME) this._ready();
    else if (kind === GO) this._cbs.onGo?.();
    else if (kind === PING) this._cbs.onPing?.(val());
    else if (kind === FAST) this._cbs.onMessage?.(val(), false);
    else if (kind === ACK) { for (const k of this._wait.keys()) if (k <= seq) this._wait.delete(k); }
    else if (kind === SURE) {
      if (seq >= this._next) this._early.set(seq, val());
      while (this._early.has(this._next)) { const m = this._early.get(this._next); this._early.delete(this._next++); this._cbs.onMessage?.(m, true); }
      this._put(ACK, this._next - 1, 0, new Uint8Array(0));
    } else if (kind === BYE) this.close('verlassen', true);
  }
  _ready() { if (this.open) return; this.open = true; this.since = performance.now(); this._cbs.onOpen?.(); }
  _care() {
    const now = performance.now();
    if (!this.open && this._hello) this.hello();
    for (const [seq, w] of this._wait) if (now - w.t > RESEND) { w.t = now; this._put(SURE, seq, w.flag, w.body); }
    if (now - (this._last || now) > 2500) this.heard += now - this._last; this._last = now;           // der eigene Rechner hing
    if (now - this.heard > (this.open ? (now - this.since < 60000 ? GRACE : SILENCE) : 12000)) this.close(this.open ? 'verloren' : 'blockiert');
  }
  close(reason = 'beendet', silent) {
    if (this.closed) return;
    if (!silent) this._put(BYE, 0, 0, new Uint8Array(0));
    this.closed = true; this._tick.stop(); this._cbs.onClose?.(reason, this.open);
  }
}
