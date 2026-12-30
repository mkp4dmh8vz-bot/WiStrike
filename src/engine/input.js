// Tastatur und Maus. Tastenbelegung und Empfindlichkeit kommen aus core/settings.js und dürfen sich jederzeit ändern.
//
// Anwendung einmal pro Bild:
//   const i = input.poll();  yaw -= i.dx;  pitch -= i.dy;       (dx > 0: Maus nach rechts, dy > 0: Maus nach unten)
// Gleichwertig: yaw += i.dyaw; pitch += i.dpitch. Das Ergebnisobjekt wird wiederverwendet.
// Für gezoomte Waffen input.scale setzen (z. B. settings.zoomSens * Sichtfeld / 90).
//
// Escape: Der Browser löst die Maus. Im Vollbild mit Tastensperre macht das diese Klasse selbst, dort bleibt das
// Vollbild bestehen (Escape lang halten verlässt es). Das Menü also einfach an onLock((an) => …) hängen.
const DEG = Math.PI / 180;
const HELD = ['jump', 'crouch', 'walk', 'fire', 'altfire', 'use'];
const FREE_KEYS = new Set(['F5', 'F11', 'F12']);   // diese Browser-Tasten bleiben erreichbar

const isEditable = (el) => !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName || ''));

export class Input {
  constructor({ element, settings }) {
    this.element = element; this.settings = settings;
    this.enabled = true;         // false: Menü oder Chat ist offen, das Spiel bekommt nichts
    this.scale = 1;
    this.keysLocked = false;     // Vollbild mit gesperrten Browser-Kürzeln (Strg+W usw.)
    this._down = new Set(); this._pressed = new Set(); this._released = new Set();
    this._spareP = new Set(); this._spareR = new Set();
    this._mx = 0; this._my = 0; this._wheel = 0; this._skip = 0; this._crouched = false;
    this._other = null;          // Empfänger der Maus, solange die Karte offen ist (siehe divert)
    this._lockCbs = new Set(); this._offs = [];
    this._out = { forward: 0, right: 0, jump: false, crouch: false, walk: false, fire: false, altfire: false, use: false,
      dx: 0, dy: 0, dyaw: 0, dpitch: 0, pressed: this._spareP, released: this._spareR };

    const on = (target, type, fn, opts) => { target.addEventListener(type, fn, opts); this._offs.push(() => target.removeEventListener(type, fn, opts)); };
    on(window, 'keydown', (e) => this._onKeyDown(e), true);
    on(window, 'keyup', (e) => this._onKeyUp(e), true);
    on(window, 'blur', () => this.releaseAll());
    on(document, 'visibilitychange', () => { if (document.hidden) this.releaseAll(); });
    on(document, 'pointerlockchange', () => this._onLockChange());
    on(document, 'mousemove', (e) => {
      if (!this.locked || !this.enabled) return;
      if (this._skip > 0) { this._skip--; return; }          // erste Meldung nach dem Sperren enthält oft einen Sprung
      if (this._other) { this._other.move(e.movementX, e.movementY); return; }
      this._mx += e.movementX; this._my += e.movementY;
    });
    on(document, 'mousedown', (e) => { if (!this.locked || !this.enabled) return; e.preventDefault(); if (this._other) this._other.click(e.button); else this._press('Mouse' + e.button); });
    on(document, 'mouseup', (e) => { if (this.locked && e.button > 2) e.preventDefault(); this._release('Mouse' + e.button); });
    on(document, 'auxclick', (e) => { if (this.locked) e.preventDefault(); });
    on(document, 'contextmenu', (e) => { if (this.locked || e.target === this.element) e.preventDefault(); });
    on(window, 'wheel', (e) => this._onWheel(e), { passive: false, capture: true });
    on(document, 'fullscreenchange', () => { if (!document.fullscreenElement && this.keysLocked) { this.keysLocked = false; navigator.keyboard?.unlock?.(); } });
    this._ask = (e) => { e.preventDefault(); e.returnValue = ''; return ''; };
  }

  // ---------------------------------------------------------------- Mausfang und Vollbild
  get locked() { return document.pointerLockElement === this.element; }

  // Muss aus einem Klick heraus aufgerufen werden. Rückgabe: Promise<boolean>
  async lock() {
    if (this.locked) return true;
    const ask = async (opts) => { const p = this.element.requestPointerLock(opts); if (p?.then) await p; };
    try {
      if (this.settings.rawMouse !== false) {
        try { await ask({ unadjustedMovement: true }); return true; } // ohne Mausbeschleunigung des Betriebssystems
        catch (e) { if (e?.name !== 'NotSupportedError') return false; }
      }
      await ask();
      return true;
    } catch { return false; }                                 // z. B. zu kurz nach Escape, Nutzer klickt nochmal
  }
  unlock() { if (this.locked) document.exitPointerLock(); }
  onLock(cb) { this._lockCbs.add(cb); return () => this._lockCbs.delete(cb); }
  // Maus an ein Fenster im Spiel weitergeben: to = { move(dx, dy), click(taste) }. Laufen geht weiter, Blick und Waffe ruhen.
  // null gibt die Maus an das Spiel zurück.
  divert(to) { this._other = to; this._mx = this._my = this._wheel = 0; for (const c of [...this._down]) if (c.startsWith('Mouse')) this._release(c); }

  // Vollbild an oder aus. Im Vollbild gehören auch Strg+W, Strg+T und Strg+1..9 dem Spiel (Chrome, Edge).
  async fullscreen(on = true) {
    if (!on) { if (document.fullscreenElement) await document.exitFullscreen().catch(() => {}); return false; }
    try { if (!document.fullscreenElement) await document.documentElement.requestFullscreen({ navigationUI: 'hide' }); } catch { return false; }
    try { if (navigator.keyboard?.lock) { await navigator.keyboard.lock(); this.keysLocked = true; } } catch { this.keysLocked = false; }
    return true;
  }

  // Rückfrage vor dem Schließen der Seite, damit Strg+W beim Ducken nicht das Spiel beendet
  guard(on) {
    window.removeEventListener('beforeunload', this._ask);
    if (on) window.addEventListener('beforeunload', this._ask);
  }

  // ---------------------------------------------------------------- Ereignisse
  _actions(code) {
    const list = [], binds = this.settings.binds;
    for (const a in binds) if (binds[a].includes(code)) list.push(a);
    return list;
  }
  _isDown(action) { for (const c of this.settings.binds[action] || []) if (this._down.has(c)) return true; return false; }
  _press(code) {
    if (this._down.has(code)) return;
    for (const a of this._actions(code)) if (!this._isDown(a)) { this._pressed.add(a); if (a === 'crouch') this._crouched = !this._crouched; }
    this._down.add(code);
  }
  _release(code) {
    if (!this._down.delete(code)) return;
    for (const a of this._actions(code)) if (!this._isDown(a)) this._released.add(a);
  }
  releaseAll() {
    for (const c of [...this._down]) this._release(c);
    this._mx = this._my = 0; this._crouched = false;
  }
  _onKeyDown(e) {
    if (!this.enabled || isEditable(e.target)) return;
    if (e.code === 'Escape' && this.locked) this.unlock();
    const devtools = e.ctrlKey && e.shiftKey && e.code === 'KeyI';
    if (!FREE_KEYS.has(e.code) && !devtools) e.preventDefault(); // Strg+S, Strg+D, Strg+F, Strg+R, Tab, Leertaste …
    if (!e.repeat) this._press(e.code);
  }
  _onKeyUp(e) {
    if (this.enabled && !isEditable(e.target)) e.preventDefault();
    this._release(e.code);
    if (e.key === 'Meta') this.releaseAll();                  // macOS meldet das Loslassen anderer Tasten sonst nicht
  }
  _onWheel(e) {
    if (e.ctrlKey) e.preventDefault();                        // nie zoomen
    if (!this.enabled || !this.locked) return;
    e.preventDefault();
    if (this._other) return;
    const d = e.deltaMode === 0 ? e.deltaY : e.deltaY * 40;   // Zeilen in Bildpunkte umrechnen
    if (d * this._wheel < 0) this._wheel = 0;
    this._wheel += d;
    if (Math.abs(this._wheel) < 30) return;                   // Mausrad-Raste oder genug Weg auf dem Touchpad
    const code = this._wheel > 0 ? 'WheelDown' : 'WheelUp';
    this._wheel = 0;
    this._press(code); this._release(code);
  }
  _onLockChange() {
    const on = this.locked;
    this._skip = on ? 1 : 0;
    if (!on) this.releaseAll();
    for (const cb of [...this._lockCbs]) cb(on);
  }

  // ---------------------------------------------------------------- Abfrage
  poll() {
    const o = this._out, p = this._pressed, r = this._released;
    // Mengen tauschen: die gerade gefüllten ausliefern, die alten geleert weiterbenutzen
    this._spareP.clear(); this._spareR.clear();
    this._pressed = this._spareP; this._released = this._spareR; this._spareP = p; this._spareR = r;
    if (!this.enabled) { p.clear(); r.clear(); this._mx = this._my = 0; }
    const is = (a) => this.enabled && (p.has(a) || this._isDown(a)); // kurzes Antippen zwischen zwei Bildern zählt mit
    for (const a of HELD) o[a] = is(a);
    if (this.settings.crouchToggle) o.crouch = this.enabled && this._crouched;
    o.forward = (is('forward') ? 1 : 0) - (is('back') ? 1 : 0);
    o.right = (is('right') ? 1 : 0) - (is('left') ? 1 : 0);
    const k = 0.022 * DEG * (this.settings.sens || 1) * this.scale;
    o.dx = this._mx * k; o.dy = this._my * k * (this.settings.invertY ? -1 : 1);
    o.dyaw = -o.dx; o.dpitch = -o.dy;
    this._mx = this._my = 0;
    o.pressed = p; o.released = r;
    return o;
  }

  dispose() { this.guard(false); this.unlock(); for (const f of this._offs) f(); this._offs.length = 0; this._lockCbs.clear(); }
}
