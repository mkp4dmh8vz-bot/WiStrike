// Gemeinsames Grundgerüst aller Transporte: Teilnehmerliste, Rückrufe und ein Zwischenspeicher für Nachrichten,
// die ankommen, bevor jemand zuhört.
export const localClock = () => performance.now() / 1000;

export class Hub {
  constructor(role, code = '') {
    this.role = role; this.code = code;
    this._ids = new Set(); this._peerCbs = new Set(); this._leaveCbs = new Set(); this._msgCbs = new Set(); this._early = [];
  }
  now() { return localClock(); }
  rtt() { return 0; }
  peers() { return [...this._ids]; }
  // Schon verbundene Teilnehmer werden beim Anmelden sofort gemeldet
  onPeer(cb) { this._peerCbs.add(cb); for (const id of [...this._ids]) cb(id); return () => this._peerCbs.delete(cb); }
  onLeave(cb) { this._leaveCbs.add(cb); return () => this._leaveCbs.delete(cb); }
  onMessage(cb) {
    this._msgCbs.add(cb);
    if (this._early.length) for (const [id, msg, rel] of this._early.splice(0)) this._deliver(id, msg, rel);
    return () => this._msgCbs.delete(cb);
  }
  broadcast(msg, reliable = true, exceptId) { for (const id of this._ids) if (id !== exceptId) this.send(id, msg, reliable); }

  _join(id) { if (this._ids.has(id)) return; this._ids.add(id); for (const cb of [...this._peerCbs]) guard(cb, id); }
  _leave(id) { if (!this._ids.delete(id)) return; for (const cb of [...this._leaveCbs]) guard(cb, id); }
  _deliver(id, msg, reliable) {
    if (!this._msgCbs.size) { if (this._early.length < 500) this._early.push([id, msg, reliable]); return; }
    for (const cb of [...this._msgCbs]) guard(cb, id, msg, reliable);
  }
}
// Ein Fehler in einem Rückruf darf die Verbindung nicht mitreißen
function guard(cb, ...a) { try { cb(...a); } catch (e) { console.error('[netz]', e); } }

export const toBuffer = (m) => (m instanceof ArrayBuffer ? m : ArrayBuffer.isView(m) ? m.buffer.slice(m.byteOffset, m.byteOffset + m.byteLength) : null);
