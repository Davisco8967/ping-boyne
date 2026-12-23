// Serpentara Smash — comandi.
//
// Mouse e touchpad: il puntatore viene "bloccato" (Pointer Lock), quindi il
// cursore non compare mai e la racchetta segue i movimenti senza limiti di
// bordo dello schermo. Touchscreen: la racchetta sta sopra il dito.
// Il gesto (velocità della mano) decide il colpo.

import { clamp } from './physics.js';

const ZONE = { x: 1.4, zMin: 0.45, zMax: 3.0 };
const K_MOUSE = 0.0026;        // metri per pixel di movimento del mouse
const TOUCH_LIFT = 70;         // la racchetta sta 70 px sopra il dito
const AIM_MOUSE = 0.28;        // metri di movimento per la levetta del servizio al massimo
const AIM_PX = 55;             // pixel di trascinamento (touch) per la levetta al massimo

export class Input {
  constructor(el, renderer) {
    this.el = el;
    this.renderer = renderer;
    this.sens = 1;
    this.lx = 0; this.lz = 1.75;      // posizione nel riferimento del giocatore
    this.samples = [];                // { t, dx, dz } spostamenti grezzi (metri)
    this.serveReq = null;             // servizio richiesto: { x, y } levetta dell'effetto
    this.serveMode = false;           // vero quando tocca a me servire
    this.superReq = null;             // super colpo (Arcade): casella 0-2 o 'giro' (la prossima)
    this.superMap = null;             // dalla casella al colpo
    this.emotes = [];                 // reazioni rapide (tasti 1-4)
    this.aim = null;                  // levetta in uso mentre si tiene premuto
    this.locked = false;
    this.mode = 'mouse';              // 'mouse' | 'touch'
    this.lastAbs = null;
    this.keys = {};
    this.onLockChange = null;
    this.enabled = false;
    // Mouse "bloccato" (Pointer Lock: movimenti senza limiti, cursore nascosto)
    // oppure "libero": la racchetta sta sotto il cursore, che resta nascosto
    // sopra il gioco. Il libero non usa il blocco del puntatore, quindi il
    // tasto Esc non fa uscire dal gioco (utile su Safari).
    this.canLock = 'requestPointerLock' in Element.prototype;
    this.absMouse = !this.canLock;
    this.onPause = null;

    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === this.el;
      this.onLockChange && this.onLockChange(this.locked);
    });
    document.addEventListener('pointerlockerror', () => {
      this.locked = false;
      this.onLockChange && this.onLockChange(false, true);
    });

    el.addEventListener('mousemove', (e) => {
      if (!this.enabled || this.mode !== 'mouse') return;
      if (this.aim && this.aim.src === 'mouse') {
        // mentre si tiene premuto per servire, il mouse muove la levetta
        if (this.locked) this.aimBy(e.movementX * K_MOUSE * this.sens / AIM_MOUSE, -e.movementY * K_MOUSE * this.sens / AIM_MOUSE);
        else this.aimAt((e.clientX - this.aim.px) / AIM_PX, -(e.clientY - this.aim.py) / AIM_PX);
        return;
      }
      if (this.locked) this.move(e.movementX * K_MOUSE * this.sens, e.movementY * K_MOUSE * this.sens);
      else if (this.absMouse) this.absolute(e.clientX, e.clientY, false);
    });
    el.addEventListener('mousedown', (e) => {
      if (!this.enabled || !(this.locked || this.absMouse)) return;
      if (e.button === 2) { this.superReq = 'giro'; return; }
      if (e.button !== 0) return;
      this.startAim('mouse', e.clientX, e.clientY);
    });
    el.addEventListener('contextmenu', (e) => { if (this.enabled) e.preventDefault(); });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0 && this.aim && this.aim.src === 'mouse') this.releaseAim();
    });

    el.addEventListener('touchstart', (e) => this.touch(e, true), { passive: false });
    el.addEventListener('touchmove', (e) => this.touch(e, false), { passive: false });
    const touchEnd = (e, cancel) => {
      if (!this.enabled) return;
      if (e.cancelable) e.preventDefault();
      for (const t of e.changedTouches) {
        if (this.aim && this.aim.src === 'touch' && this.aim.id === t.identifier) {
          if (cancel) this.aim = null; else this.releaseAim();
        }
        if (t.identifier === this.padTouch) {
          // tocco veloce = servizio base
          const ts = this.tapStart;
          if (!cancel && this.serveMode && ts && performance.now() - ts.t < 300 && ts.moved < 14) this.serveReq = { x: 0, y: 0 };
          this.padTouch = null; this.lastAbs = null;
        }
      }
    };
    el.addEventListener('touchend', (e) => touchEnd(e, false), { passive: false });
    el.addEventListener('touchcancel', (e) => touchEnd(e, true), { passive: false });

    window.addEventListener('keydown', (e) => {
      if (!this.enabled) return;
      // pausa: P sempre; Esc quando il mouse non è bloccato (se è bloccato
      // Esc lo usa il browser per liberare il mouse)
      if ((e.code === 'KeyP' || (e.code === 'Escape' && !this.locked)) && !e.repeat) {
        e.preventDefault();
        this.onPause && this.onPause(e.code);
        return;
      }
      if (e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault();
        if (!e.repeat) this.startAim('key');
      }
      const sk = { KeyQ: 0, KeyE: 1, KeyR: 2, ShiftLeft: 'giro', ShiftRight: 'giro' }[e.code]; if (sk !== undefined && !e.repeat && !e.metaKey && !e.ctrlKey) this.superReq = sk;
      const em = { Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3 }[e.code];
      if (em !== undefined && !e.repeat) this.emotes.push(em);
      this.keys[e.code] = true;
    });
    // cambiando finestra mentre si tiene premuto un tasto il "rilascio" non
    // arriva: senza questo la racchetta continuerebbe a muoversi da sola
    window.addEventListener('blur', () => {
      this.keys = {};
      if (this.aim && this.aim.src === 'key') this.aim = null;
    });
    window.addEventListener('keyup', (e) => {
      this.keys[e.code] = false;
      if ((e.code === 'Space' || e.code === 'Enter') && this.aim && this.aim.src === 'key') this.releaseAim();
    });
  }

  // ---- levetta del servizio: tieni premuto, trascina, rilascia
  startAim(src, px = 0, py = 0) {
    if (!this.serveMode) return;
    this.aim = { src, x: 0, y: 0, px, py, t: performance.now() };
  }
  aimBy(dx, dy) { if (this.aim) this.aimAt(this.aim.x + dx, this.aim.y + dy); }
  aimAt(x, y) {
    const m = Math.hypot(x, y);
    if (m > 1) { x /= m; y /= m; }
    this.aim.x = x; this.aim.y = y;
  }
  releaseAim() {
    const a = this.aim;
    this.aim = null;
    if (!a || !this.serveMode) return;
    // levetta quasi al centro = servizio base
    const m = Math.hypot(a.x, a.y);
    this.serveReq = m < 0.12 ? { x: 0, y: 0 } : { x: a.x, y: a.y };
  }

  lock() {
    if (this.mode !== 'mouse' || this.absMouse || !this.el.requestPointerLock) return;
    try {
      const r = this.el.requestPointerLock({ unadjustedMovement: false });
      if (r && r.catch) r.catch(() => { this.onLockChange && this.onLockChange(false, true); });
    } catch (e) { /* ignorato */ }
  }

  unlock() { if (document.pointerLockElement) document.exitPointerLock(); }

  setMouseMode(m) {
    this.absMouse = m === 'free' || !this.canLock;
    if (this.absMouse) this.unlock();
  }

  reset(me) {
    this.me = me; this.lx = 0; this.lz = 1.75; this.samples = []; this.serveReq = null; this.lastAbs = null; this.aim = null; this.padTouch = null;
    this.superReq = null; this.emotes = [];
  }

  move(dx, dz) {
    this.samples.push({ t: performance.now(), dx, dz });
    this.lx = clamp(this.lx + dx, -ZONE.x, ZONE.x);
    this.lz = clamp(this.lz + dz, ZONE.zMin, ZONE.zMax);
  }

  // Touch: un dito muove la racchetta (sta sopra il dito). Al servizio la
  // levetta in basso a sinistra sceglie l'effetto (si può usare con l'altro
  // pollice); un tocco veloce altrove fa il servizio base.
  touch(e, start) {
    if (!this.enabled) return;
    if (e.cancelable) e.preventDefault();
    this.mode = 'touch';
    for (const t of e.changedTouches) {
      if (start) {
        const z = this.serveMode && !this.aim && this.aimZone && this.aimZone();
        if (z && t.clientX > z.left - 24 && t.clientX < z.right + 24 && t.clientY > z.top - 24 && t.clientY < z.bottom + 24) {
          this.startAim('touch', t.clientX, t.clientY);
          if (this.aim) { this.aim.id = t.identifier; continue; }
        }
        if (this.padTouch === null || this.padTouch === undefined) {
          this.padTouch = t.identifier;
          this.tapStart = { t: performance.now(), x: t.clientX, y: t.clientY, moved: 0 };
          this.absolute(t.clientX, t.clientY - TOUCH_LIFT, true);
        }
      } else if (this.aim && this.aim.src === 'touch' && this.aim.id === t.identifier) {
        this.aimAt((t.clientX - this.aim.px) / AIM_PX, -(t.clientY - this.aim.py) / AIM_PX);
      } else if (t.identifier === this.padTouch) {
        if (this.tapStart) this.tapStart.moved = Math.max(this.tapStart.moved, Math.hypot(t.clientX - this.tapStart.x, t.clientY - this.tapStart.y));
        this.absolute(t.clientX, t.clientY - TOUCH_LIFT, false);
      }
    }
  }

  absolute(cx, cy, start) {
    const w = this.renderer.pick(cx, cy);
    if (!w) return;
    const s = this.me === 0 ? 1 : -1;
    const lx = w.x * s, lz = w.z * s;
    if (this.lastAbs && !start) this.samples.push({ t: performance.now(), dx: lx - this.lastAbs.lx, dz: lz - this.lastAbs.lz });
    this.lx = clamp(lx, -ZONE.x, ZONE.x); this.lz = clamp(lz, ZONE.zMin, ZONE.zMax);
    this.lastAbs = { lx, lz };
  }

  // Tastiera: frecce/WASD per muoversi.
  tick(dt) {
    const k = this.keys, sp = 1.6 * dt;
    let dx = 0, dz = 0;
    if (k.ArrowLeft || k.KeyA) dx -= sp;
    if (k.ArrowRight || k.KeyD) dx += sp;
    if (k.ArrowUp || k.KeyW) dz -= sp;
    if (k.ArrowDown || k.KeyS) dz += sp;
    if (this.aim) { if (this.aim.src === 'key' && (dx || dz)) this.aimBy(dx * 1.2, -dz * 1.2); }
    else if (dx || dz) this.move(dx, dz);
    if (!this.serveMode) this.aim = null;
    const now = performance.now();
    while (this.samples.length && now - this.samples[0].t > 400) this.samples.shift();
  }

  target(p) {
    const s = p === 0 ? 1 : -1;
    return { x: this.lx * s, z: this.lz * s };
  }

  // Velocità della mano (m/s): il valore con |fwd| massimo negli ultimi 160 ms,
  // misurato su finestre di 45 ms. fwd > 0 = verso la rete.
  swing() {
    const now = performance.now(), S = this.samples;
    let best = { fwd: 0, lat: 0 };
    for (let i = S.length - 1; i >= 0 && now - S[i].t < 160; i--) {
      let dx = 0, dz = 0, j = i;
      for (; j >= 0 && S[i].t - S[j].t < 45; j--) { dx += S[j].dx; dz += S[j].dz; }
      // durata reale del tratto: dall'evento precedente al primo considerato
      const t0 = j >= 0 ? S[j].t : S[j + 1].t - 16;
      const span = Math.max((S[i].t - t0) / 1000, 0.012);
      const fwd = -dz / span, lat = dx / span;
      if (Math.abs(fwd) > Math.abs(best.fwd)) best = { fwd, lat };
      else if (Math.abs(fwd) < 1.2 && Math.abs(lat) > Math.abs(best.lat) && Math.abs(best.fwd) < 1.2) best = { fwd: best.fwd, lat };
    }
    if (this.mode === 'touch') {
      // sul telefono i gesti sono più corti: si amplificano, ma i più violenti
      // vengono compressi così che una "botta" esagerata resti rara
      const amp = (v, k) => { const a = Math.abs(v) * this.sens * k; return Math.sign(v) * (a < 17 ? a : 17 + (a - 17) * 0.45); };
      best = { fwd: amp(best.fwd, 2.2), lat: amp(best.lat, 1.6) };
    }
    return best;
  }

  takeServe() { const r = this.serveReq; this.serveReq = null; return r; }
  takeSuper() { const r = this.superReq; this.superReq = null; return r === null ? '' : this.superMap ? this.superMap(r) : 'auto'; }
  takeEmote() { return this.emotes.shift(); }
}
