// Serpentara Smash — il filmato d'apertura.
//
// Non è un video: lo gira il gioco dal vivo, con la mappa, i campi e gli oggetti
// veri, quindi è nitido su ogni schermo e non si scarica niente in più. La
// colonna sonora (music.js, "film") fa da orologio: ogni stacco e ogni colpo
// cadono a tempo. Una battuta = due secondi.

import * as THREE from './vendor/three.module.min.js';
import { LineSegments2 } from './vendor/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from './vendor/addons/lines/LineSegmentsGeometry.js';
import * as P from './physics.js';
import { PLACES, placeIndex } from './places.js';
import { ITEMS, RARITY } from './items.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), mix = (a, b, k) => a + (b - a) * k, smooth = (k) => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
const out = (k) => 1 - (1 - clamp(k, 0, 1)) ** 3, mix3 = (a, b, k) => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];
export const LEN = 43;

// ------------------------------------------------------------ lo scambio
// Colpi veri, calcolati con la fisica del gioco. e = quando si colpisce, in
// ottavi (un quarto di secondo) dall'inizio della scena; at = a che distanza dalla
// rete l'altro la prende.
const RALLY = [
  { e: 0, o: { speed: 10, top: 640, side: 0, tx: -0.42, depth: 1.12 }, at: 1.72, say: 'TOPSPIN', k: 'top' },
  { e: 3, o: { speed: 5.8, top: -470, side: 0, tx: 0.3, depth: 0.85 }, at: 1.62, say: 'TAGLIO', k: 'back' },
  { e: 8, o: { speed: 7.6, top: 260, side: 1000, tx: 0.38, depth: 1.05 }, at: 1.75, say: 'A GIRO', k: 'side' },
  { e: 11, o: { speed: 9.5, top: 520, side: -300, tx: -0.5, depth: 1.1 }, at: 1.7 },
  { e: 14, o: { speed: 12, top: 640, side: 0, tx: 0.5, depth: 1.12 }, at: 1.8 },
  { e: 16, o: { speed: 10.5, top: 560, side: 500, tx: 0.35, depth: 1.08 }, at: 1.75 },
  { e: 19, o: { speed: 12.5, top: 680, side: -400, tx: -0.52, depth: 1.15 }, at: 1.95 },
  { e: 22, o: { speed: 4.3, top: 120, side: 0, tx: 0.12, depth: 0.78, margin: 0.95 }, at: 1.28 },
  { e: 30, o: { speed: 21, top: 260, side: 0, tx: -0.3, depth: 1.0 }, at: 3.2, smash: true, say: 'SMASH', k: 'smash' },
];
export function buildRally() {
  let b = Object.assign(P.newBall(), { x: 0.34, y: 0.2, z: 1.72 }), t = 0; const F = [], E = [], H = [];
  RALLY.forEach((s, i) => {
    const p = i % 2, nb = P.solveShot(b, p, { margin: 0.05, cork: -s.o.side * 0.45, ...s.o }); let land = false; const t0 = t;
    H.push({ t, m: s.e * 0.25, p, x: b.x, y: b.y, z: b.z }); E.push({ t, type: 'hit', p, x: b.x, y: b.y, z: b.z, sp: Math.hypot(nb.vx, nb.vy, nb.vz), spin: Math.hypot(nb.wx, nb.wy, nb.wz), smash: !!s.smash, say: s.say, k: s.k });
    const ev = (type, side) => { if (type === 'table') { if (side !== p) land = true; E.push({ t, type: 'bounce', x: nb.x, z: nb.z, v: Math.abs(nb.vy) }); } };
    for (;;) { F.push([t, nb.x, nb.y, nb.z, nb.vx, nb.vy, nb.vz, nb.wx, nb.wy, nb.wz, p]); P.step(nb, P.DT, ev); P.step(nb, P.DT, ev); t += P.DT * 2; if ((land && Math.abs(nb.z) >= s.at) || t - t0 > 2.2) break; }
    b = nb;
  });
  H.push({ t, m: 32.6 * 0.25, p: 1, x: b.x, y: b.y, z: b.z }); return { F, E, H };
}
// tempo del filmato → tempo dello scambio: ogni colpo cade sul suo ottavo
function warp(R, m) {
  const H = R.H; let i = 0; while (i < H.length - 2 && m >= H[i + 1].m) i++; const a = H[i], b = H[i + 1]; let k = clamp((m - a.m) / (b.m - a.m), 0, 1);
  if (i === 7) k = 1 - (1 - k) ** 1.7;                                       // il pallonetto resta sospeso
  if (i === 8) k = k < 0.6 ? k * 0.5 : 0.3 + (k - 0.6) * 1.75;               // la schiacciata: prima al rallentatore, poi via
  return { t: mix(a.t, b.t, k), i, k };
}

export class Film {
  get len() { return LEN; }
  // on: { start, end, sound } richiamati da main.js; audio = audio.js
  constructor({ renderer, hub, vetrina, audio, look, el, on }) {
    Object.assign(this, { R: renderer, hub, V: vetrina, A: audio, look, el, on }); this.running = false; this.t = 0;
    this.scenes = [
      [0, 'palla'], [4, 'onda'], [8, 'volo'], [12, 'luogo', 'santugo'], [13, 'luogo', 'mercato'], [14, 'luogo', 'ferrovia'], [15, 'luogo', 'labia'],
      [16, 'scambio'], [24, 'palazzi'], [28, 'oggetto', 'skin:steel'], [29, 'oggetto', 'skin:prism', 'aura:fulmini'], [30, 'oggetto', 'trail:spettro'], [31, 'oggetto', 'skin:zero'], [32, 'amici'], [36, 'titolo'],
    ];
    this.cues = [
      [0.5, () => this.say('Davisco8095', 'presenta', 'sign', 3.1)], [4.4, () => this.say('Questa è la Serpentara', 'Roma, Municipio III')], [8.2, () => this.say('Le vie sono quelle vere', 'i palazzi anche')],
      ...['santugo', 'mercato', 'ferrovia', 'labia'].map((id, i) => [12 + i, () => { const p = PLACES[placeIndex(id)]; this.say(p.name, `in campo: ${p.champ.name}`, true); }]),
      [16.1, () => this.say('L\'effetto lo dai tu', '', false, 1.85)], [24.1, () => this.say('Conquista i palazzi', 'uno per uno, casa tua compresa', false, 3.9)],
      [28.05, () => this.say('Vinci racchette, scie e aure', 'più è difficile, più si vedono', false, 3.9)], [32.1, () => this.say('Sfida i tuoi amici', 'online, fino a otto in una stanza', false, 3.7)],
      [35.6, () => this.say('')], [36, () => this.title()], [LEN - 1.6, () => this.el.root.classList.add('out')],
    ];
  }

  // ---------------------------------------------------------- preparazione
  // Si fa tutto prima di partire (shader compresi), dietro lo schermo nero.
  prepare() {
    if (this.ready) return; const { R, hub, V } = this; this.ready = true;
    this.rally = buildRally(); this.place = PLACES[placeIndex('semicerchio')]; this.landscape = innerWidth > innerHeight;
    R.prepareCourt(hub.world, this.place); R.setView(0, true); R.setSkin(0, 'prism', 'orbita', 3); R.setSkin(1, 'gold', '', 3); R.setLook({ ball: 'base', trail: 'cometa', table: 'base', joy: 'onda' });
    V.build(); this.buildArcs(); this.spread(); if (hub.zoneLine) hub.zoneLine.visible = true;
    this.vis = [...hub.signals.values()].map((s) => [s.g, s.g.visible]); this.vis.forEach(([g]) => { g.visible = false; });
    hub.film = () => {}; hub.camera.up.set(0, 1, 0);
  }
  // un fotogramma di ogni scena e di ogni inquadratura, così la prima volta che compare non scatta
  *warm() {
    this.quiet = true; const keep = this.t; for (const t of [...this.scenes.map((s) => s[0]), 3.6, 9.5, 11, 18.2, 20.3, 21.7, 23.6, 27, 34]) { this.t = t + 0.02; this.scene = null; this.enter(this.sceneAt(this.t), true); this.draw(0.001); yield; }
    this.t = keep; this.scene = null; this.R.hist.length = 0; this.quiet = false; for (const r of this.R.rings) r.m.visible = false;
  }
  // archi tra i tetti: ogni partita online è una palla che va da un palazzo all'altro
  buildArcs() {
    const pal = [...this.hub.pal.values()].filter((q) => q.p.play), near = (x, z) => pal.reduce((a, q) => (Math.hypot(q.b.x - x, q.b.z - z) < Math.hypot(a.b.x - x, a.b.z - z) ? q : a)).b;
    const L = [[[90, -330], [420, -110]], [[420, -110], [560, 40]], [[-250, 60], [250, -200]], [[250, -200], [600, -60]], [[60, 60], [420, -110]], [[90, -330], [-250, 60]], [[560, 40], [200, 90]], [[330, -330], [560, -210]]], pos = [], col = []; this.arcs = [];
    L.forEach(([p, q], i) => {
      const a = near(...p), b = near(...q), d = Math.hypot(a.x - b.x, a.z - b.z); if (d < 40) return; const h = 40 + d * 0.32, c = new THREE.Color(['#2ef2ff', '#ff3dcb', '#b8ff3c', '#ffc53d'][i % 4]), at = (k) => [mix(a.x, b.x, k), mix(a.top, b.top, k) + 4 + h * 4 * k * (1 - k), mix(a.z, b.z, k)];
      const n0 = pos.length / 6; for (let k = 0; k < 28; k++) { pos.push(...at(k / 28), ...at((k + 1) / 28)); for (let j = 0; j < 2; j++) col.push(c.r * 0.8, c.g * 0.8, c.b * 0.8); } this.arcs.push({ at, c, i, n0, t0: 32 + i * 0.25, a, b });
    });
    const g = new LineSegmentsGeometry(); g.setPositions(pos); g.setColors(col); const m = this.arcMat = this.hub.zoneMat.clone(); m.linewidth = 2.6; m.blending = THREE.AdditiveBlending; this.arcLine = new LineSegments2(g, m); this.arcLine.frustumCulled = false; this.arcLine.visible = false; this.hub.scene.add(this.arcLine);
    const N = this.arcs.length * 6, bg = new THREE.BufferGeometry(); this.ap = new Float32Array(N * 3); this.ac = new Float32Array(N * 3); bg.setAttribute('position', new THREE.BufferAttribute(this.ap, 3)); bg.setAttribute('color', new THREE.BufferAttribute(this.ac, 3));
    this.arcPts = new THREE.Points(bg, new THREE.PointsMaterial({ size: 26, map: this.R.glow, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); this.arcPts.frustumCulled = false; this.arcPts.visible = false; this.hub.scene.add(this.arcPts);
  }
  // i palazzi si prendono dal più vicino al più lontano
  spread() { const c = { x: 470, z: -30 }; this.queue = [...this.hub.pal.values()].filter((q) => q.p.play).map((q) => ({ q, d: Math.hypot(q.b.x - c.x, q.b.z - c.z) })).sort((a, b) => a.d - b.d).map((x) => x.q.b); }

  // ---------------------------------------------------------- avvio e fine
  start(sound) {
    this.prepare(); this.running = true; this.t = 0; this.ci = 0; this.scene = null; this.ei = 0; this.sound = false; this.had = 0; this.el.word.textContent = ''; this.el.root.className = 'on'; this.el.skip.hidden = false; this.el.logo.hidden = true; this.say('');
    if (sound) this.listen(); this.el.sound.hidden = this.sound; if (this.on.start) this.on.start();
  }
  // l'audio può arrivare anche a filmato già partito: la musica entra al punto giusto
  listen() { if (!this.running || this.sound || !this.A.audible()) return false; this.A.filmMusic(this.t); this.sound = true; this.el.sound.hidden = true; return true; }
  stop() {
    if (!this.running) return; this.running = false; const { R, hub, V } = this; hub.film = null; hub.camera.fov = 40; hub.camera.up.set(0, 1, 0); hub.U.wake.value.set(0, 0, 1e6); R.filmCam = null; if (R.dark) R.setDark(false); V.on = false; hub.world.mark(0, []);
    for (const o of [this.arcLine, this.arcPts]) { hub.scene.remove(o); o.geometry.dispose(); o.material.dispose(); } this.vis.forEach(([g, v]) => { g.visible = v; }); this.ready = false; R.hist.length = 0; R.flash = 0; R.dirty = true;
    // la mappa del menu riparte da dove guardava l'ultima inquadratura
    if (this.last) { Object.assign(hub.cam, this.last); hub.cam.vx = hub.cam.vz = 0; }
    hub.refresh(); this.A.filmEnd(); this.el.root.classList.remove('on'); this.el.root.classList.add('out'); this.on.end();
  }

  // ---------------------------------------------------------- scritte
  say(big, small = '', name = false, hold = 0) {
    const el = this.el.cap; const sign = name === 'sign'; if (sign) name = false; el.className = sign ? 'fcap sign' : name ? 'fcap name' : 'fcap'; el.querySelector('b').textContent = big; el.querySelector('small').textContent = small; if (!big || !el.animate) return;
    el.getAnimations().forEach((a) => a.cancel()); const d = (hold || (name ? 1 : 3.4)) * 1000, f = 220 / d;
    el.animate([{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none', offset: f }, { opacity: 1, transform: 'none', offset: name ? 1 : 1 - 260 / d }, { opacity: name ? 1 : 0, transform: 'none' }], { duration: d, easing: 'cubic-bezier(.2,.7,.2,1)', fill: 'forwards' });
  }
  word(text, k) {
    const el = this.el.word; el.textContent = text; el.className = 'fword c-' + k; if (!el.animate) return; el.getAnimations().forEach((a) => a.cancel());
    el.animate([{ opacity: 0, transform: 'translate(-50%,-50%) scale(1.5)' }, { opacity: 1, transform: 'translate(-50%,-50%) scale(1)', offset: 0.14 }, { opacity: 1, transform: 'translate(-50%,-50%) scale(.98)', offset: 0.74 }, { opacity: 0, transform: 'translate(-50%,-50%) scale(.95)' }], { duration: k === 'smash' ? 1000 : 820, easing: 'cubic-bezier(.2,.7,.2,1)', fill: 'forwards' });
  }
  flash(v = 0.9, ms = 380) { const el = this.el.flash; if (el.animate) { el.getAnimations().forEach((a) => a.cancel()); el.animate([{ opacity: v }, { opacity: 0 }], { duration: ms, easing: 'ease-out', fill: 'forwards' }); } }
  title() {
    this.flash(1, 700); const l = this.el.logo; l.hidden = false; if (!l.animate) return; const E = 'cubic-bezier(.16,.9,.2,1)';
    l.querySelector('.w1').animate([{ opacity: 0, transform: 'scale(1.7)', letterSpacing: '.6em' }, { opacity: 1, transform: 'none' }], { duration: 620, easing: E, fill: 'backwards' });
    l.querySelector('.w2').animate([{ opacity: 0, transform: 'skewX(-12deg) translateX(-60%)' }, { opacity: 1, transform: 'skewX(-12deg)' }], { duration: 460, delay: 500, easing: E, fill: 'backwards' });
    l.querySelector('small').animate([{ opacity: 0 }, { opacity: 1 }], { duration: 700, delay: 1500, fill: 'backwards' });
  }

  // ---------------------------------------------------------- fotogramma
  sceneAt(t) { let s = this.scenes[0]; for (const q of this.scenes) if (t >= q[0]) s = q; return s; }
  step(dt) {
    // l'orologio è la musica; senza audio si va avanti con quello dello schermo
    const a = this.sound ? this.A.filmTime() : null; this.t += dt; if (a !== null) { const e = a - this.t; this.t += Math.abs(e) > 0.2 ? e : e * 0.1; }
    if (this.t >= LEN) { this.stop(); return; }
    while (this.ci < this.cues.length && this.t >= this.cues[this.ci][0]) this.cues[this.ci++][1]();
    const s = this.sceneAt(this.t); if (s !== this.scene) this.enter(s); this.draw(dt);
  }
  enter(s, quiet) {
    const { R, hub, V, landscape: L } = this, kind = s[1], old = this.scene; this.scene = s; this.kind = kind; this.t0 = s[0]; const next = this.scenes[this.scenes.indexOf(s) + 1]; this.dur = (next ? next[0] : LEN) - s[0];
    const court = kind === 'palla' || kind === 'scambio', dark = kind === 'palla'; if (dark !== !!R.dark) R.setDark(dark); V.on = kind === 'oggetto'; R.filmCam = court ? (cam, dt) => this.court(cam, dt) : null; R.hist.length = 0; R.shakeA = 0;
    if (kind === 'scambio') this.ei = 0; if (kind === 'palla') { this.bn = -1; this.veil = 1; } this.el.veil.style.opacity = kind === 'palla' ? 1 : 0; if (kind === 'palazzi') this.took = -1;
    this.arcLine.visible = this.arcPts.visible = kind === 'amici'; if (kind !== 'palazzi') hub.world.mark(0, []); if (kind !== 'onda') hub.U.wake.value.z = 1e6;
    if (kind === 'oggetto') {
      const it = ITEMS.find((i) => i.id === s[2]), k = s[2].split(':')[0], look = { skin: 'prism', ball: 'base', aura: s[3] ? s[3].split(':')[1] : '', trail: 'base', table: 'base', form: 3 };
      V.box = L ? { x: 0.5, y: 0.42, w: 0.9, h: 0.72 } : { x: 0.5, y: 0.42, w: 0.92, h: 0.5 }; V.show({ id: it.id + (s[3] || ''), kind: s[3] ? 'aura' : k, v: s[3] ? look.aura : it.v, form: 3 }, RARITY[it.r].col, s[3] ? { ...look, skin: it.v } : look, 1.5); V.pop = 0.25; V.t = 7.3; V.spin = V.drag = 0;       // entra girando e si ferma di fronte
    }
    if (quiet) return; if (old && !['palla', 'volo'].includes(kind)) this.flash(kind === 'scambio' || kind === 'palazzi' ? 0.95 : 0.4, kind === 'luogo' || kind === 'oggetto' ? 220 : 420);
  }
  draw(dt) {
    const { R, hub } = this, u = (this.t - this.t0) / this.dur; this.landscape = innerWidth > innerHeight;
    if (this.kind === 'palla') { R.render(this.dropView(dt), dt); return; } if (this.kind === 'scambio') { R.render(this.rallyView(), dt); return; }
    if (this.kind !== 'oggetto') { hub.film = () => this.map(u); if (this.kind === 'palazzi') this.conquer(); if (this.kind === 'amici') this.play(); } R.render(null, dt);
  }

  // ---------------------------------------------------------- scene in campo
  // una palla accesa che rimbalza al buio, una volta al secondo
  dropView(dt) {
    const T = this.t, n = Math.floor(T), k = T - n, up = T > 3.05, h = up ? 4 * 1.05 * k * (1 - k) + smooth((T - 3.05) / 0.95) * 1.6 : 4 * 0.62 * k * (1 - k), x = 0.02 * Math.sin(T), y = P.R + h;
    if (n !== this.bn && n < 4 && !this.quiet) { this.bn = n; this.A.play('table', 0.9, { x: 0, z: 0.4 }); this.R.fx('bounce', { x, z: 0.55, v: 5 }); this.R.ring(x, 0.004, 0.55, this.cy || (this.cy = new THREE.Color('#2ef2ff')), 0.26 + n * 0.1, 0.8, true); }
    // buio attorno alla palla: ogni rimbalzo fa vedere un po' di più
    const dark = [1, 0.82, 0.5, 0.16][n] ?? 0; this.veil += (dark - this.veil) * (1 - Math.exp(-9 * dt)); this.el.veil.style.opacity = this.veil.toFixed(3); this.by = y;
    return this.view({ x, y, z: 0.55, vx: 0, vy: (1 - 2 * k) * 2.4, vz: 0, wx: 0, wy: 0, wz: 0, sp: '' }, [{ x: 9, y: -9, z: 9, hitT: 9 }, { x: 9, y: -9, z: -9, hitT: 9 }], 0);
  }
  view(ball, pads, hitter) { return { ball, pads, phase: 'rally', rally: { hitter, over: false, apex: -1, bounces: [0, 0] }, armed: [false, false], tr: null, mode: 'replay', smashReady: () => false }; }
  rallyView() {
    const Q = this.rally, m = this.t - this.t0, w = warp(Q, m), F = Q.F; let i = clamp(Math.round(w.t / (P.DT * 2)), 0, F.length - 1); while (i < F.length - 1 && F[i][0] < w.t) i++; while (i > 0 && F[i][0] > w.t) i--; const f = F[i];
    const ball = { x: f[1], y: f[2], z: f[3], vx: f[4], vy: f[5], vz: f[6], wx: f[7], wy: f[8], wz: f[9], sp: '' }; this.b = ball;
    // racchette: ognuna arriva sul suo prossimo colpo un attimo prima, poi torna verso il centro
    const pads = [0, 1].map((p) => {
      const mine = Q.H.filter((h) => h.p === p), s = p ? -1 : 1, prev = mine.filter((h) => h.m <= m).pop(), next = mine.find((h) => h.m > m) || prev, home = { x: 0.1 * s, y: 0.2, z: 1.95 * s }; if (!prev) return { x: next.x, y: next.y, z: next.z + 0.02 * s, hitT: 9 };
      const span = next.m - prev.m || 1, k = clamp((m - prev.m) / span, 0, 1), a = smooth(k / 0.45), c = smooth((k - 0.4) / 0.5), at = (q) => mix(mix(prev[q], home[q], a), next[q], next === prev ? 0 : c), big = next.m > 7 && p === 0 ? smooth((k - 0.35) / 0.45) * (1 - smooth((k - 0.9) / 0.1)) : 0;
      return { x: at('x') + 0.12 * big, y: Math.max(0.12, at('y')) + 0.22 * big, z: at('z') + (0.03 + 0.28 * big) * s, hitT: m - prev.m };
    });
    while (!this.quiet && this.ei < Q.E.length && Q.E[this.ei].t <= w.t + 1e-6) {
      const e = Q.E[this.ei++]; if (e.type === 'hit') { this.R.fx('hit', e); this.A.play(e.smash ? 'smash' : 'hit', Math.min(1, e.sp / 20), e); if (e.say) this.word(e.say, e.k); } else { this.R.fx('bounce', e); this.A.play('table', clamp(e.v / 5, 0.2, 1), e); if (e.t > Q.H[8].t) { this.flash(0.9, 500); this.R.flash = 1.2; } }
    }
    return this.view(ball, pads, f[10]);
  }
  // telecamere del campo
  court(cam, dt) {
    const L = this.landscape, m = this.t - this.t0, C = this.cc || (this.cc = { x: 0, y: 0, z: 0 }), k = 1 - Math.exp(-6 * dt), set = (p, l, fov) => { cam.position.set(...p); cam.up.set(0, 1, 0); cam.lookAt(...l); fov = L ? fov : fov * 1.32; if (Math.abs(cam.fov - fov) > 0.01) { cam.fov = fov; cam.updateProjectionMatrix(); } };
    if (cam.view && cam.view.enabled) cam.clearViewOffset();
    if (this.kind === 'palla') { const a = 0.5 + m * 0.1, r = mix(1.6, 1.2, smooth(m / 3)), y = mix(0.3, 0.2, smooth(m / 3)), up = smooth((m - 3.05) / 0.5); set([Math.sin(a) * r, y + up * 0.12, 0.55 + Math.cos(a) * r], [0, mix(0.27, (this.by || 0.3) * 0.94, up), 0.55], 44); return; }
    const b = this.b || { x: 0, y: 0.2, z: 0 }; C.x += (b.x - C.x) * k; C.y += (b.y - C.y) * k; C.z += (b.z - C.z) * k; const v = L ? 1 : 1.28;
    if (m < 2 && !L) set([1.05 - m * 0.2, 1.05, 3.6], [0.05, 0.12, 0], 40);                                                           // in verticale di lato non ci sta: tre quarti
    else if (m < 2) set([2.75 * v, mix(0.42, 0.62, m / 2), mix(0.75, 0.2, m / 2)], [0, 0.14, C.z * 0.1], 50);                       // di lato, a pelo del tavolo
    else if (m < 4) set([0.62 + (m - 2) * 0.1, 0.72, 3.05 * (L ? 1 : 1.12)], [C.x * 0.35, 0.08, -0.7], 44);                             // dietro la racchetta: si vede la curva
    else if (m < 5.5) { const a = (L ? -2.3 : -2.95) + (m - 4) * (L ? 0.34 : 0.24); set([Math.sin(a) * 2.9 * v, 1.55, Math.cos(a) * 2.9 * v], [C.x * 0.2, 0, C.z * 0.2], 46); }   // giro dall'alto
    else if (m < 7.5) set([mix(-1.75, -1.5, (m - 5.5) / 2) * v, 0.2, mix(-0.35, 0, (m - 5.5) / 2)], [C.x * 0.4 + 0.05, mix(0.4, 0.56, smooth((m - 5.5) / 1.5)), 1.35], 44);   // dal basso: la palla sospesa e la racchetta che carica
    else set([-0.95 * v, 0.3, -2.35], [0.02, 0.12, 0.7], 48);                                                                                 // e arriva addosso
  }

  // ---------------------------------------------------------- scene sulla mappa
  orb(x, z, dist, yaw, pitch, fov = 40, y = null) { const g = y === null ? this.hub.heightAt(x, z) : y, c = Math.cos(pitch); if (!this.landscape) dist *= 1.12; this.hub.shoot([x + Math.sin(yaw) * c * dist, g + Math.sin(pitch) * dist, z + Math.cos(yaw) * c * dist], [x, g, z], this.landscape ? fov : fov * 1.3); }
  map(u) {
    const hub = this.hub, k = this.kind, m = this.t - this.t0, s = smooth(u);
    if (k === 'onda') { hub.U.wake.value.set(400, -104, m < 0.05 ? 0 : 40 + 30 * m + 105 * m * m); this.orb(mix(330, 210, s), mix(-60, -110, s), mix(620, 1050, out(u)), 0.35 + u * 0.35, mix(0.42, 0.55, s)); }
    else if (k === 'volo') { const p = [[-330, 128, 330], [-60, 98, 150], [190, 92, 60], [395, 104, 62]], q = [[-60, 40, 60], [180, 45, -40], [390, 52, -100], [440, 60, -180]], c = u * 3, i = Math.min(2, Math.floor(c)), cr = (A, j) => { const P0 = A[Math.max(0, i - 1)][j], P1 = A[i][j], P2 = A[i + 1][j], P3 = A[Math.min(3, i + 2)][j], w = c - i; return 0.5 * (2 * P1 + (P2 - P0) * w + (2 * P0 - 5 * P1 + 4 * P2 - P3) * w * w + (3 * P1 - P0 - 3 * P2 + P3) * w ** 3); }; hub.shoot([cr(p, 0), cr(p, 1), cr(p, 2)], [cr(q, 0), cr(q, 1), cr(q, 2)], this.landscape ? 48 : 62); }
    else if (k === 'luogo') { const pl = hub.places[placeIndex(this.scene[2])], a = { santugo: 0.5, mercato: 2.4, ferrovia: 4.2, labia: 2.5 }[this.scene[2]]; this.orb(pl.x, pl.z, mix(250, 205, out(u)), a + u * 0.22, 0.44, 40, pl.y + 14); }
    else if (k === 'palazzi') this.orb(mix(470, 330, s), mix(-30, -90, s), mix(330, 760, s), -0.35 - u * 0.4, mix(0.62, 0.72, s));
    else if (k === 'amici') this.orb(mix(330, 270, s), -110, mix(640, 720, s), 0.15 + u * 0.35, 0.5, 40, 70);
    else if (k === 'titolo') { const q = smooth(m / (LEN - 36)), y = 0.45 + m * 0.035; this.last = { tx: mix(180, 60, q), tz: mix(-110, -130, q), dist: mix(700, 1080, out(m / 6)), yaw: y, pitch: 0.5 + 0.1 * q }; const C = this.last; this.orb(C.tx, C.tz, C.dist / (this.landscape ? 1 : 1.12), C.yaw, C.pitch, 40); }
  }
  // un palazzo a ogni ottavo, poi sempre di più
  conquer() {
    const e = Math.floor((this.t - this.t0) / 0.25); if (e === this.took) return; this.took = e; const n = Math.min(this.queue.length, Math.round(1 + e * 0.8 + e * e * 0.62)), had = this.had || 0; this.hub.world.mark(0, this.queue.slice(0, n).map((b) => b.n)); for (const b of this.queue.slice(e ? had : 0, n).slice(0, 3)) this.hub.burst(b.x, b.top + 6, b.z); this.had = n; this.A.play('aim');
  }
  // le palle che vanno avanti e indietro tra i tetti
  play() {
    const m = this.t; let j = 0; this.arcMat.resolution.set(this.hub.size.x, this.hub.size.y); const on = this.arcs.filter((a) => m >= a.t0).length; this.arcLine.geometry.instanceCount = Math.max(1, on * 28); this.arcLine.visible = on > 0;
    for (const a of this.arcs) { const q = (m - a.t0) / 1; for (let k = 0; k < 6; k++, j++) { const r = q - k * 0.035, live = r > 0, f = Math.abs(((r + 1) % 2 + 2) % 2 - 1), p = a.at(f), b = live ? 1.6 * (1 - k / 6) ** 2 : 0; this.ap.set(p, j * 3); this.ac.set([mix(a.c.r, 1, 0.5) * b, mix(a.c.g, 1, 0.5) * b, mix(a.c.b, 1, 0.5) * b], j * 3); } }
    this.arcPts.geometry.attributes.position.needsUpdate = this.arcPts.geometry.attributes.color.needsUpdate = true;
  }
}
