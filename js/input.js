// Ping Boyne — comandi.
//
// Mouse e touchpad: il puntatore viene "bloccato" (Pointer Lock), quindi il
// cursore non compare mai e la racchetta segue i movimenti senza limiti di
// bordo dello schermo. Touchscreen: la racchetta sta sopra il dito.
// Il gesto (velocità della mano) decide il colpo.

import { clamp } from './physics.js';

const ZONE = { x: 1.4, zMin: 0.85, zMax: 3.0 };
const K_MOUSE = 0.0026;        // metri per pixel di movimento del mouse
const TOUCH_LIFT = 70;         // la racchetta sta 70 px sopra il dito

export class Input {
  constructor(el, renderer) {
    this.el = el;
    this.renderer = renderer;
    this.sens = 1;
    this.lx = 0; this.lz = 1.75;      // posizione nel riferimento del giocatore
    this.samples = [];                // { t, dx, dz } spostamenti grezzi (metri)
    this.serveReq = false;
    this.locked = false;
    this.mode = 'mouse';              // 'mouse' | 'touch'
    this.lastAbs = null;
    this.keys = {};
    this.onLockChange = null;
    this.enabled = false;
    // browser senza Pointer Lock: il mouse comanda in modo assoluto
    this.absMouse = !('requestPointerLock' in Element.prototype);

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
      if (this.locked) this.move(e.movementX * K_MOUSE * this.sens, e.movementY * K_MOUSE * this.sens);
      else if (this.absMouse) this.absolute(e.clientX, e.clientY, false);
    });
    el.addEventListener('mousedown', (e) => {
      if (!this.enabled) return;
      if ((this.locked || this.absMouse) && e.button === 0) this.serveReq = true;
    });

    el.addEventListener('touchstart', (e) => this.touch(e, true), { passive: false });
    el.addEventListener('touchmove', (e) => this.touch(e, false), { passive: false });
    el.addEventListener('touchend', (e) => {
      if (!this.enabled) return;
      e.preventDefault();
      if (this.tapStart && performance.now() - this.tapStart.t < 250 && this.tapStart.moved < 12) this.serveReq = true;
      this.lastAbs = null;
    }, { passive: false });

    window.addEventListener('keydown', (e) => {
      if (!this.enabled) return;
      if (e.code === 'Space' || e.code === 'Enter') { this.serveReq = true; e.preventDefault(); }
      this.keys[e.code] = true;
    });
    window.addEventListener('keyup', (e) => { this.keys[e.code] = false; });
  }

  lock() {
    if (this.mode !== 'mouse' || this.absMouse || !this.el.requestPointerLock) return;
    try {
      const r = this.el.requestPointerLock({ unadjustedMovement: false });
      if (r && r.catch) r.catch(() => { this.onLockChange && this.onLockChange(false, true); });
    } catch (e) { /* ignorato */ }
  }

  unlock() { if (document.pointerLockElement) document.exitPointerLock(); }

  reset(me) {
    this.me = me; this.lx = 0; this.lz = 1.75; this.samples = []; this.serveReq = false; this.lastAbs = null;
  }

  move(dx, dz) {
    this.samples.push({ t: performance.now(), dx, dz });
    this.lx = clamp(this.lx + dx, -ZONE.x, ZONE.x);
    this.lz = clamp(this.lz + dz, ZONE.zMin, ZONE.zMax);
  }

  touch(e, start) {
    if (!this.enabled) return;
    e.preventDefault();
    this.mode = 'touch';
    const t = e.touches[0];
    if (!t) return;
    if (start) this.tapStart = { t: performance.now(), x: t.clientX, y: t.clientY, moved: 0 };
    else if (this.tapStart) this.tapStart.moved = Math.max(this.tapStart.moved, Math.hypot(t.clientX - this.tapStart.x, t.clientY - this.tapStart.y));
    this.absolute(t.clientX, t.clientY - TOUCH_LIFT, start);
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
    if (dx || dz) this.move(dx, dz);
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

  takeServe() { const r = this.serveReq; this.serveReq = false; return r; }
}
