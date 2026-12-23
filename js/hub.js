// Serpentara Smash — mappa 3D neon del quartiere: menu, carriera e album.
// Il modello lo prepara world.js; qui ci sono camera, comandi, luoghi, segnali
// da raccogliere (le figurine dell'album) ed etichette.

import * as THREE from './vendor/three.module.min.js';
import { LineSegments2 } from './vendor/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from './vendor/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from './vendor/addons/lines/LineMaterial.js';
import { World, Traffic, ZONES, ZCOL, FOG, hash } from './world.js';
import { screen, toScreen } from './tone.js';
import { PLACES } from './places.js';
import { cardById, cardPos } from './album.js';
import { PLAY, PALAZZI, GRADES, palazzoById, onStreet, GEM, CONSOLE } from './palazzi.js';
import * as Pr from './progress.js';

const BOUNDS = { x0: -760, x1: 860, z0: -760, z1: 760 };
const DMIN = 90, PMIN = 0.32, PMAX = 1.35, FOG_D = 0.0005;
const dmax = () => (innerWidth < innerHeight ? 1500 : 1150);
const clamp = THREE.MathUtils.clamp;
const ZNAME = { S1: 'SERPENTARA 1', S2: 'SERPENTARA 2' };
const $ = (id) => document.getElementById(id);
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export class Hub {
  // R: il Renderer del gioco (stesso WebGL, stesso compositore con il bloom)
  constructor(R, on = {}) {
    this.R = R; this.on = on;
    this.ready = false; this.visible = false; this.active = false;
    this.world = new World();
    this.scene = new THREE.Scene();
    this.scene.background = screen(FOG);
    this.scene.fog = new THREE.FogExp2(0x0c0726, FOG_D); this.scene.fog.color.copy(screen(FOG));
    this.camera = new THREE.PerspectiveCamera(40, 1, 10, 8000);
    this.U = this.world.uniforms(FOG_D, 1);
    this.cam = { tx: -40, tz: -120, ty: 55, dist: 1300, yaw: 0.6, pitch: 0.62, vx: 0, vz: 0 };
    this.keys = new Set();
    this.tmp = new THREE.Vector3(); this.size = new THREE.Vector2();
  }

  // Carica e prepara la mappa. progress(0..1) mentre scarica.
  async load(progress) {
    // i campi vicini al confine restano dentro la zona illuminata
    this.world.extra = PLACES.map((p) => [p.court.x, p.court.z, 90]);
    await this.world.load(progress);
    this.zones = this.world.zones; this.complexes = this.world.complexes;
    this.model = this.world.full(this.U);
    this.scene.add(this.model);
    this.scene.add(this.world.points(this.world.lights.lampioni.filter((q) => this.world.inside(q[0], q[2]) > 0.3), 0xffb46a, 2.6, 6, 0.8));
    this.scene.add(this.world.points(this.world.lights.fermate, 0x2ef2ff, 6, 4, 1));
    this.buildSky();
    this.traffic = new Traffic(this.world, { inside: true }); this.scene.add(this.traffic.points);
    this.buildSkyway();
    this.buildZones();
    this.buildPlaces();
    this.buildPalazzi();
    this.buildSignals();
    this.buildUI();
    this.place(0);
    // shader pronti prima di mostrarla: niente scatto quando compare
    const r = this.R.r, prev = r.getRenderTarget();
    try { r.setRenderTarget(this.R.composer.readBuffer); if (r.compileAsync) await Promise.race([r.compileAsync(this.scene, this.camera), new Promise((s) => setTimeout(s, 4000))]); } catch (e) { /* si compila al primo uso */ }
    r.setRenderTarget(prev);
    this.ready = true;
  }

  heightAt(x, z) { return this.world.heightAt(x, z); }

  buildSky() {
    const dome = new THREE.Mesh(new THREE.SphereGeometry(7000, 32, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: screen(0x05030f) }, hor: { value: screen(FOG) }, glow: { value: screen(0x5a1f86) } },
      vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform vec3 top, hor, glow; varying vec3 d;
        void main(){ float h = d.y; vec3 c = mix(hor, top, smoothstep(0.0, 0.5, h)); c += glow * smoothstep(-0.02, 0.05, h) * exp(-max(h, 0.0) * 9.0) * 0.8; gl_FragColor = vec4(c, 1.0); }`,
    }));
    dome.renderOrder = -1; this.scene.add(dome);
    const n = 1200, p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const a = hash(i) * Math.PI * 2, y = 0.1 + hash(i + 999) * 0.85, r = Math.sqrt(1 - y * y);
      p.set([Math.cos(a) * r * 6500, y * 6500, Math.sin(a) * r * 6500], i * 3);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    this.scene.add(new THREE.Points(g, new THREE.PointsMaterial({ size: 1.4, sizeAttenuation: false, color: 0x8f86c8, fog: false })));
  }

  // Sopra i tetti: corsie di aeromobili, fari che spazzano il cielo e insegne
  // olografiche. Tutto il movimento è negli shader: per il processore è gratis.
  buildSkyway() {
    const N = 90, pos = new Float32Array(N * 6), a = new Float32Array(N * 8); let y0 = 0;
    const LANES = [[-640, -520, 620, 120, 96], [-560, 210, 640, -560, 118], [-120, -690, 60, 330, 104], [420, -690, 300, 250, 128]];
    for (let i = 0; i < N; i++) {
      const L = LANES[i % 4], back = hash(i * 9.1) < 0.5, len = Math.hypot(L[2] - L[0], L[3] - L[1]), side = back ? 9 : -9, nx = -(L[3] - L[1]) / len * side, nz = (L[2] - L[0]) / len * side;
      const A = back ? [L[2] + nx, L[3] + nz] : [L[0] + nx, L[1] + nz], B = back ? [L[0] + nx, L[1] + nz] : [L[2] + nx, L[3] + nz]; y0 = L[4] + (back ? 7 : 0) + hash(i * 3.3) * 5;
      for (let e = 0; e < 2; e++) { const k = i * 2 + e; pos.set([A[0], y0, A[1]], k * 3); a.set([B[0], B[1], hash(i * 1.9), e], k * 4); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('a', new THREE.BufferAttribute(a, 4));
    const m = new THREE.LineSegments(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { time: this.U.time },
      vertexShader: `attribute vec4 a; uniform float time; varying float e; varying vec3 c; void main(){ e = a.w; vec2 d = a.xy - position.xz; float len = length(d), s = fract(a.z + time * (0.018 + 0.010 * fract(a.z * 7.0)));
        vec2 p = position.xz + d * s - d / len * a.w * 11.0; float k = smoothstep(0.0, 0.08, s) * (1.0 - smoothstep(0.92, 1.0, s)); float h = fract(a.z * 13.0); c = (h < 0.4 ? vec3(0.2, 0.95, 1.0) : (h < 0.75 ? vec3(1.0, 0.25, 0.8) : vec3(1.0, 0.75, 0.35))) * k * 1.8;
        gl_Position = projectionMatrix * viewMatrix * vec4(p.x, position.y + sin(time * 0.7 + a.z * 40.0) * 1.2, p.y, 1.0); }`,
      fragmentShader: 'varying float e; varying vec3 c; void main(){ gl_FragColor = vec4(c * pow(1.0 - e, 1.6), 1.0); }' }));
    m.frustumCulled = false; this.scene.add(m);
    // fari
    const cone = new THREE.CylinderGeometry(26, 1.2, 520, 14, 1, true); cone.translate(0, 260, 0);
    this.beams = [[560, -330, 0xff3dcb], [-420, -250, 0x8a5cff], [90, -420, 0x2ef2ff]].map(([x, z, c], i) => {
      const o = new THREE.Mesh(cone, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { c: { value: new THREE.Color(c) } },
        vertexShader: 'varying float v; varying vec3 n, e; void main(){ v = uv.y; vec4 m = modelViewMatrix * vec4(position, 1.0); n = normalMatrix * normal; e = m.xyz; gl_Position = projectionMatrix * m; }',
        fragmentShader: 'uniform vec3 c; varying float v; varying vec3 n, e; void main(){ float f = abs(dot(normalize(n), normalize(e))); gl_FragColor = vec4(c * f * f * pow(1.0 - v, 1.8) * 0.16, 1.0); }' }));
      o.position.set(x, this.heightAt(x, z), z); o.userData.k = i; o.frustumCulled = false; this.scene.add(o); return o;
    });
  }

  // confini di Serpentara 1 (magenta) e 2 (ciano), tratteggiati
  buildZones() {
    const pos = [], col = [];
    this.zones.forEach((z) => {
      const c = new THREE.Color(ZCOL[ZONES[z.id] ?? 2]).multiplyScalar(1.3), lift = z.id === 'S1' ? 3 : 4;
      const P = z.contorno, pts = [];
      for (let i = 0; i < P.length; i++) {
        const [ax, az] = P[i], [bx, bz] = P[(i + 1) % P.length], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 12));
        for (let k = 0; k < n; k++) { const x = ax + (bx - ax) * k / n, zz = az + (bz - az) * k / n; pts.push([x, this.heightAt(x, zz) + lift, zz]); }
      }
      for (let i = 0; i < pts.length; i += 2) {
        const a = pts[i], b = pts[(i + 1) % pts.length];
        pos.push(...a, ...b); col.push(c.r, c.g, c.b, c.r, c.g, c.b);
      }
    });
    const g = new LineSegmentsGeometry(); g.setPositions(pos); g.setColors(col);
    this.zoneMat = new LineMaterial({ vertexColors: true, linewidth: 2.4, transparent: true, depthWrite: false });
    const l = new LineSegments2(g, this.zoneMat); l.frustumCulled = false; this.scene.add(l);
  }

  beamMat() {
    return new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { c: { value: new THREE.Color() } },
      vertexShader: 'varying float v; varying vec3 n, e; void main(){ v = uv.y; vec4 m = modelViewMatrix * vec4(position, 1.0); n = normalMatrix * normal; e = m.xyz; gl_Position = projectionMatrix * m; }',
      // luce piena al centro, che sfuma verso i bordi: un fascio, non un tubo
      fragmentShader: 'uniform vec3 c; varying float v; varying vec3 n, e; void main(){ float f = abs(dot(normalize(n), normalize(e))); f *= f; gl_FragColor = vec4(c * pow(clamp(1.0 - v, 0.0, 1.0), 1.8) * f * (0.5 + 0.7 * f), 1.0); }' });
  }

  // ------------------------------------------------------------ luoghi
  buildPlaces() {
    // il faro sta sul luogo vero (p.at), non sul campo da gioco che gli sta accanto
    this.places = PLACES.map((p, i) => { const { x, z, b } = p.at, e = b && this.world.byId(b); return { i, p, x, z, b: e || null, y: e ? (e.roof || e.top) + 0.6 : this.heightAt(x, z) }; });
    const ringG = new THREE.RingGeometry(13, 14.6, 72), ring2G = new THREE.RingGeometry(21, 21.7, 72);
    const beamG = new THREE.CylinderGeometry(3.6, 3.6, 1, 32, 1, true), gemG = new THREE.OctahedronGeometry(8, 0);
    for (const pl of this.places) {
      const g = new THREE.Group(); g.position.set(pl.x, pl.y, pl.z);
      const add = (geo, mat) => { const m = new THREE.Mesh(geo, mat); g.add(m); return m; };
      const basic = () => new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
      pl.ring = add(ringG, basic()); pl.ring.rotation.x = -Math.PI / 2; pl.ring.position.y = 2;
      pl.ring2 = add(ring2G, basic()); pl.ring2.rotation.x = -Math.PI / 2; pl.ring2.position.y = 2;
      pl.beam = add(beamG, this.beamMat());
      pl.gem = add(gemG, new THREE.MeshBasicMaterial({ color: 0xffffff }));
      this.scene.add(g); pl.g = g;
    }
  }

  // ------------------------------------------------------------ palazzi
  // this.pal: codice → { p: scheda (palazzi.js), b: edificio nel modello }
  buildPalazzi() {
    this.pal = new Map();
    for (const p of PALAZZI) { const b = this.world.byId(p.id); if (b) this.pal.set(p.id, { p, b }); }
    // frecce sui palazzi che si possono attaccare e corona su casa tua
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(PLAY.length * 3), 3)); g.setDrawRange(0, 0);
    const tex = (draw) => { const c = document.createElement('canvas'); c.width = c.height = 64; draw(c.getContext('2d')); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };
    const arrow = tex((q) => { q.lineJoin = 'round'; q.beginPath(); q.moveTo(32, 54); q.lineTo(10, 26); q.lineTo(22, 26); q.lineTo(22, 8); q.lineTo(42, 8); q.lineTo(42, 26); q.lineTo(54, 26); q.closePath(); q.fillStyle = '#ffb35c'; q.fill(); q.strokeStyle = '#2a1204'; q.lineWidth = 4; q.stroke(); });
    this.arrows = new THREE.Points(g, new THREE.PointsMaterial({ size: 22, sizeAttenuation: false, map: arrow, transparent: true, depthWrite: false, depthTest: false, fog: false, alphaTest: 0.05 }));
    this.arrows.frustumCulled = false; this.arrows.renderOrder = 5; this.scene.add(this.arrows);
    const house = tex((q) => { q.lineJoin = 'round'; q.beginPath(); q.moveTo(32, 6); q.lineTo(58, 30); q.lineTo(50, 30); q.lineTo(50, 56); q.lineTo(14, 56); q.lineTo(14, 30); q.lineTo(6, 30); q.closePath(); q.fillStyle = '#b8ff3c'; q.fill(); q.strokeStyle = '#12200a'; q.lineWidth = 4; q.stroke(); q.fillStyle = '#12200a'; q.fillRect(26, 38, 12, 18); });
    this.house = new THREE.Sprite(new THREE.SpriteMaterial({ map: house, transparent: true, depthTest: false, depthWrite: false, fog: false, sizeAttenuation: false }));
    this.house.scale.setScalar(0.045); this.house.renderOrder = 6; this.house.visible = false; this.scene.add(this.house);
    this.buildGem(); this.buildFlag();
  }
  // il palazzo speciale: una corona di luce e due fari che girano dal tetto
  buildGem() {
    const q = this.pal.get(GEM); if (!q) return; const { x, z, top } = q.b, g = this.crown = new THREE.Group(); g.position.set(x, top, z);
    const col = new THREE.Color(0xffb52e), mat = (c, k = 1) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
    const beam = (r0, r1, h) => { const c = new THREE.CylinderGeometry(r1, r0, h, 20, 1, true); c.translate(0, h / 2, 0); const m = new THREE.Mesh(c, this.beamMat()); m.material.uniforms.c.value.copy(col); return m; };
    const up = beam(9, 9, 170); up.material.uniforms.c.value.multiplyScalar(0.55); g.add(up);
    this.crownB = [0, 1].map((k) => { const o = beam(1.4, 15, 210); o.material.uniforms.c.value.multiplyScalar(0.75); o.userData.k = k; g.add(o); return o; });
    // corona: un anello con otto punte, sospeso sopra il tetto
    const c = this.crownR = new THREE.Group(); c.position.y = 24; g.add(c); const ring = new THREE.Mesh(new THREE.TorusGeometry(17, 0.55, 8, 72), mat(0xffc53d, 1.5)); ring.rotation.x = Math.PI / 2; c.add(ring);
    const spike = new THREE.ConeGeometry(1.3, 8, 4), pts = new THREE.InstancedMesh(spike, mat(0xffd98a, 1.4), 12), M = new THREE.Matrix4();
    for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; M.makeTranslation(Math.cos(a) * 17, i % 2 ? 3 : 4.4, Math.sin(a) * 17); M.scale(new THREE.Vector3(1, i % 2 ? 0.7 : 1.1, 1)); pts.setMatrixAt(i, M); } pts.frustumCulled = false; c.add(pts);
    this.scene.add(g);
  }
  // il Consolato si riconosce dalla bandiera, che si mostra sempre di fronte
  buildFlag() {
    const q = this.pal.get(CONSOLE); if (!q) return; const g = this.flag = new THREE.Group(); g.position.set(q.b.x, q.b.top, q.b.z);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.5, 36, 8), new THREE.MeshBasicMaterial({ color: 0xc9d4ff, fog: false })); pole.position.y = 18;
    const tip = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), new THREE.MeshBasicMaterial({ color: 0xb8ff3c, fog: false })); tip.position.y = 36.6;
    const cloth = new THREE.PlaneGeometry(27, 16, 20, 6); cloth.translate(13.8, 27.4, 0);
    const m = new THREE.Mesh(cloth, new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { time: { value: 0 } },
      vertexShader: 'uniform float time; varying vec2 v; varying float s; void main(){ v = uv; vec3 p = position; float a = uv.x * 7.5 - time * 3.0; p.z += sin(a) * 2.1 * uv.x; p.y += sin(a * 0.7 + 1.0) * 0.8 * uv.x; s = 0.82 + 0.18 * cos(a); gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }',
      // tre bande e, al centro, una racchetta con la pallina
      fragmentShader: `varying vec2 v; varying float s; float disc(vec2 p, float r){ return 1.0 - smoothstep(r - 0.012, r + 0.012, length(p)); }
        void main(){ vec3 c = v.x < 0.333 ? vec3(0.05, 0.62, 0.78) : v.x < 0.667 ? vec3(0.86, 0.88, 0.96) : vec3(0.42, 0.72, 0.08); vec2 p = (v - 0.5) * vec2(1.69, 1.0), q = mat2(0.766, 0.643, -0.643, 0.766) * p;
          vec3 ink = vec3(0.09, 0.04, 0.24); c = mix(c, ink, disc(q - vec2(0.0, 0.06), 0.19)); float h = step(abs(q.x), 0.034) * step(-0.3, q.y) * step(q.y, -0.05); c = mix(c, ink, h); c = mix(c, vec3(0.95, 0.24, 0.72), disc(p - vec2(0.17, 0.27), 0.055)); gl_FragColor = vec4(c * s, 1.0); }` }));
    m.frustumCulled = false; this.flagM = m.material; g.add(pole, tip, m); this.scene.add(g);
  }
  syncPalazzi() {
    if (!this.pal) return;
    const n = []; for (const id of Object.keys(Pr.state.pal)) { const q = this.pal.get(id); if (q) n.push(q.b.n); }
    this.world.mark(0, n);
    const open = Pr.palOpen(), a = this.arrows.geometry.attributes.position; this.open = [];
    for (const p of open) { const q = this.pal.get(p.id); if (q) { a.setXYZ(this.open.length, q.b.x, q.b.top + (p.gem ? 40 : 12), q.b.z); this.open.push(q); } }
    a.needsUpdate = true; this.arrows.geometry.setDrawRange(0, this.open.length);
    const h = this.pal.get(Pr.state.base); this.house.visible = !!h; if (h) this.house.position.set(h.b.x, h.b.top + (h.p.gem ? 44 : 16), h.b.z);
    const N = Pr.palCount(), el = $('hubPal');
    el.innerHTML = N ? `<b>${N}</b><i>/${PLAY.length}</i> palazzi <em>${Pr.palFloors()} piani</em>` : '<b>Scegli casa tua</b>';
    el.classList.toggle('start', !N); $('hubCons').hidden = !!N;
  }
  // il palazzo attaccabile più vicino al centro della vista (o casa tua)
  nextPalazzo() {
    let best = null, bd = 1e9; if (!Pr.palCount()) { this.on.toast && this.on.toast('Tocca il palazzo da cui vuoi cominciare, magari quello dove abiti'); this.fly = { x: -60, z: -150, dist: Math.min(this.cam.dist, 620) }; return; }
    for (const q of this.open || []) { const d = Math.hypot(q.b.x - this.cam.tx, q.b.z - this.cam.tz) + (q.p.id === this.lastPal ? 1e4 : 0) + q.p.grado * 60; if (d < bd) { bd = d; best = q; } }
    if (best) { this.lastPal = best.p.id; this.select({ b: best }); }
    else this.on.toast && this.on.toast('Hai conquistato tutta la Serpentara');
  }
  // il palazzo in cui si trova un luogo, se ci si può abitare (il Bar ABC, per esempio)
  homeOf(pl) { const q = pl && pl.p.at.b && this.pal.get(pl.p.at.b); return q && q.p.casa ? q : null; }
  takeHome(q) { if (!Pr.setHome(q.p.id)) return; this.burst(q.b.x, q.b.top + 6, q.b.z); this.on.home && this.on.home(q.p); this.refresh(); }
  focusPalazzo(id) { const q = this.pal && this.pal.get(id); if (q) { this.cam.dist = Math.min(this.cam.dist, 420); this.select({ b: q }); } }

  // colori e altezze dei segnali secondo i progressi
  refresh() {
    if (!this.places) return;
    this.syncPalazzi();
    for (const pl of this.places) {
      pl.state = Pr.placeState(pl.i);
      const col = new THREE.Color(pl.state === 'won' ? 0xb8ff3c : pl.state === 'open' ? 0x2ef2ff : 0xff3dcb).multiplyScalar(pl.state === 'locked' ? 0.4 : 1.2);
      pl.ring.material.color.copy(col); pl.ring2.material.color.copy(col).multiplyScalar(0.6);
      pl.beam.material.uniforms.c.value.copy(col);
      pl.gem.material.color.copy(col).multiplyScalar(1.3);
      const h = pl.state === 'locked' ? 55 : 110;
      pl.beam.scale.y = h; pl.beam.position.y = h / 2; pl.gem.position.y = h + 12; pl.top = h + 30;
    }
    this.syncSignals();
    if (this.sel && !this.ui.card.hidden) this.showCard(this.sel);
  }

  // ------------------------------------------------------------ segnali (figurine)
  buildSignals() {
    this.signals = new Map();
    const c = document.createElement('canvas'); c.width = 96; c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = '#0b0726'; g.fillRect(4, 4, 88, 120);
    g.strokeStyle = '#ffffff'; g.lineWidth = 5; g.strokeRect(5, 5, 86, 118);
    g.strokeStyle = '#ffd98a'; g.lineWidth = 7; g.lineCap = 'round';
    g.beginPath(); g.moveTo(26, 96); g.bezierCurveTo(74, 96, 76, 70, 48, 66); g.bezierCurveTo(20, 62, 24, 34, 66, 34); g.stroke();
    g.fillStyle = '#ffffff'; g.beginPath(); g.arc(68, 34, 8, 0, 7); g.fill();
    this.cardTex = new THREE.CanvasTexture(c); this.cardTex.colorSpace = THREE.SRGBColorSpace;
    this.bursts = [];
  }

  syncSignals() {
    const want = new Set(Pr.state.signals);
    for (const [id, s] of this.signals) if (!want.has(id)) { this.scene.remove(s.g); this.signals.delete(id); }
    for (const id of want) {
      if (this.signals.has(id)) continue;
      const card = cardById(id), pos = card && cardPos(card, this.world);
      if (!pos) continue;
      const g = new THREE.Group(); g.position.set(pos[0], pos[1], pos[2]);
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.cardTex, color: 0xffffff, transparent: true, fog: false }));
      sp.scale.set(13.5, 18, 1); g.add(sp);
      const gl = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.world.glow, color: new THREE.Color(0xffc46a).multiplyScalar(0.42), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      gl.scale.set(46, 46, 1); g.add(gl);
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 1, 10, 1, true), this.beamMat());
      beam.material.uniforms.c.value.set(0xffc46a); g.add(beam);
      this.scene.add(g);
      this.signals.set(id, { id, card, g, sp, gl, beam, x: pos[0], y: pos[1], z: pos[2], lift: pos[3] || 34 });
    }
    if (this.ui) { const n = this.signals.size; $('hubRadar').hidden = !n; $('hubRadarN').textContent = n; }
  }

  collect(s) {
    this.burst(s.x, s.y + s.lift, s.z);
    this.scene.remove(s.g); this.signals.delete(s.id);
    const res = Pr.collectCard(s.id);
    this.syncSignals();
    if (this.on.card) this.on.card(s.card, res);
  }

  burst(x, y, z) {
    const N = 70, p = new Float32Array(N * 3), v = [];
    for (let i = 0; i < N; i++) { p.set([x, y, z], i * 3); const a = Math.random() * 6.28, u = Math.random() * 2 - 1, k = Math.sqrt(1 - u * u), s = 14 + Math.random() * 26; v.push([Math.cos(a) * k * s, u * s + 10, Math.sin(a) * k * s]); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    const m = new THREE.Points(g, new THREE.PointsMaterial({ size: 6, map: this.world.glow, color: 0xffd08a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    m.frustumCulled = false; this.scene.add(m);
    this.bursts.push({ m, v, t: 0 });
  }

  // vola al segnale più vicino al centro della vista
  radar() {
    let best = null, bd = 1e9;
    for (const s of this.signals.values()) { const d = Math.hypot(s.x - this.cam.tx, s.z - this.cam.tz) + (s.id === this.lastRadar ? 5000 : 0); if (d < bd) { bd = d; best = s; } }
    if (!best) return;
    this.lastRadar = best.id;
    this.select(null);
    this.fly = { x: best.x, z: best.z, dist: 260 };
  }

  // ------------------------------------------------------------ interfaccia
  buildUI() {
    this.ui = { root: $('hubUI'), labels: $('hubLabels'), card: $('hubCard'), needle: $('hubNeedle') };
    const L = this.ui.labels; L.innerHTML = '';
    this.labels = [];
    for (const pl of this.places) {
      const el = document.createElement('div'); el.className = 'hlabel place'; L.appendChild(el);
      this.labels.push({ el, kind: 'place', pl, pr: 0 });
    }
    for (const q of this.pal.values()) if (q.p.play) {
      const el = document.createElement('div'); el.className = 'hlabel cx' + (q.p.gem ? ' gem' : q.p.cons ? ' cons' : ''); el.style.display = 'none'; el.innerHTML = q.p.cons ? '<b>CONSOLATO</b>' : q.p.gem ? `<b>${esc(q.p.name.toUpperCase())}</b>` : esc(q.p.short);
      L.appendChild(el);
      this.labels.push({ el, kind: 'cx', q, x: q.b.x, y: q.b.top + (q.p.gem ? 34 : q.p.cons ? 2 : 6), z: q.b.z, pr: q.p.gem ? 0.5 : q.p.cons ? 0.6 : 1, w: 0, shown: false });
    }
    // nomi veri di vie, piazze e parchi: si leggono da vicino
    const seen = new Set();
    for (const s of this.world.streets.slice().sort((a, b) => b.punti.length - a.punti.length)) {
      if (!s.nome || seen.has(s.nome) || /Ferrovia/.test(s.nome) || s.tipo === 'ferrovia') continue;
      seen.add(s.nome); const q = s.punti[s.punti.length >> 1];
      if (q[0] < BOUNDS.x0 || q[0] > BOUNDS.x1 || Math.abs(q[2]) > BOUNDS.z1) continue;
      this.addName(s.nome, q[0], q[1] + 4, q[2], 'st');
    }
    for (const p of this.world.poi.values()) if (['parco', 'scuola', 'chiesa', 'mercato', 'biblioteca', 'capolinea_bus'].includes(p.tipo) && p.posizione && !/senza nome|^Scuola$/.test(p.nome) && !this.ownName(p.posizione[0], p.posizione[2])) this.addName(p.nome.replace(/ \(.*\)$/, '').replace(/^Mercato Serpentara$/, 'Mercato Serpentara II'), p.posizione[0], p.posizione[1] + 12, p.posizione[2], 'poi');
    this.bindInput();
    $('hubBack').addEventListener('click', () => this.on.back && this.on.back());
    $('hubPal').addEventListener('click', () => this.nextPalazzo());
    $('hubPlay').addEventListener('click', () => {
      const b = this.sel && this.sel.b; if (!b) return; const st = Pr.palState(b.p);
      if (st === 'home') this.takeHome(b); else if ((st === 'open' || st === 'mine') && this.on.palazzo) this.on.palazzo(b.p.id);
    });
    $('hubMini').addEventListener('click', () => { const b = this.sel && this.sel.b; if (b && Pr.setHome(b.p.id)) { this.on.toast && this.on.toast('Casa tua adesso è qui'); this.refresh(); } });
    $('hubPlay').addEventListener('click', () => { const pl = this.sel && this.sel.pl; if (pl && pl.state !== 'locked' && this.on.play) this.on.play(pl.i); });
    $('hubMini').addEventListener('click', () => { const pl = this.sel && this.sel.pl; if (pl && pl.state !== 'locked' && this.on.challenge) this.on.challenge(pl.i); });
    $('hubHome').addEventListener('click', () => {
      const q = this.homeOf(this.sel && this.sel.pl); if (!q) return; const st = Pr.palState(q.p);
      if (st === 'home') this.takeHome(q); else if (st === 'mine' && Pr.state.base !== q.p.id) { Pr.setHome(q.p.id); this.on.toast && this.on.toast('Casa tua adesso è qui'); this.refresh(); } else this.select({ b: q });
    });
    $('hubCons').addEventListener('click', () => this.focusPalazzo(CONSOLE));
    $('hubClose').addEventListener('click', () => this.select(null));
    $('hubRadar').addEventListener('click', () => this.radar());
  }

  // istruzioni la prima volta che si apre la mappa
  hint(done) {
    const h = $('hubHint'); if (done) { h.hidden = true; try { localStorage.setItem('ss_hubhint', '1'); } catch (e) { /* */ } return; }
    try { if (localStorage.getItem('ss_hubhint')) { h.hidden = true; return; } } catch (e) { /* */ }
    h.hidden = false; h.textContent = matchMedia('(pointer: coarse)').matches ? 'Un dito sposta la mappa, il pizzico avvicina. Per girarla premi GIRA e trascina.' : 'Trascina per spostarti, rotella per avvicinarti, tasto destro (o GIRA) per ruotare.';
  }

  addName(text, x, y, z, cls) {
    const el = document.createElement('div'); el.className = 'hlabel ' + cls; el.textContent = text; el.style.display = 'none';
    this.ui.labels.appendChild(el);
    this.labels.push({ el, kind: 'name', cls, x, y, z, pr: cls === 'poi' ? 2 : 3, w: 0, shown: false });
  }

  labelHtml(pl) {
    const st = Pr.placeStars(pl.i);
    return `<b>${esc(pl.p.name.toUpperCase())}</b><span>${pl.state === 'locked' ? 'BLOCCATO' : '★'.repeat(st) + '<i>' + '★'.repeat(6 - st) + '</i>'}</span>`;
  }

  // Etichette: prima i luoghi (dal più vicino), poi i complessi. Un luogo che ne
  // copre un altro sale di una riga; un complesso coperto si nasconde.
  renderLabels() {
    const W = innerWidth, H = innerHeight, v = this.tmp, d = this.cam.dist;
    // zone già occupate: titolo e legenda, pulsante dei segnali
    const used = [{ x: 165, y: W < 700 ? 88 : 125, w: 330, h: 130 }, { x: W - 90, y: 62, w: 180, h: 70 }, this.navBox || (this.navBox = (() => { const r = $('hubNav').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.bottom, w: r.width, h: r.height }; })())];
    const cxOn = d < (W < 700 ? 470 : 560);
    for (const L of this.labels) {
      L.show = this.active && !(L.kind === 'cx' && !cxOn && !L.q.p.gem && !L.q.p.cons) && !(L.kind === 'name' && !(d < (L.cls === 'poi' ? 430 : 330)));
      if (L.kind === 'place') {
        const key = L.pl.state + Pr.placeStars(L.pl.i);
        if (L.key !== key) { L.key = key; L.el.className = 'hlabel place ' + L.pl.state; L.el.innerHTML = this.labelHtml(L.pl); L.w = 0; }
        v.set(L.pl.x, L.pl.y + L.pl.top, L.pl.z);
      } else v.set(L.x, L.y, L.z);
      if (!L.show) continue;
      v.project(this.camera);
      L.show = v.z < 1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05;
      L.sx = (v.x + 1) / 2 * W; L.sy = (1 - v.y) / 2 * H; L.sz = v.z;
    }
    const order = this.labels.filter((L) => L.show).sort((a, b) => a.pr - b.pr || (a.kind === 'place' ? a.sz - b.sz : Math.hypot(a.sx - W / 2, a.sy - H * 0.55) - Math.hypot(b.sx - W / 2, b.sy - H * 0.55)));
    const max = { cx: W < 700 ? 7 : 15, name: W < 700 ? 4 : 8 };
    for (const L of order) {
      if (L.kind !== 'place' && max[L.kind] <= 0 && !(this.sel && this.sel.b === L.q)) { L.show = false; continue; }
      if (!L.w) { L.el.style.display = ''; L.shown = true; L.w = L.el.offsetWidth || 120; L.h = L.el.offsetHeight || 20; }
      const hit = (y) => used.find((u) => Math.abs(u.x - L.sx) < (u.w + L.w) / 2 + 4 && y - L.h < u.y && y > u.y - u.h);
      // mai tagliate dal bordo dello schermo
      const half = L.w / 2 + 6; if (L.sx < half || L.sx > W - half) { if (L.kind !== 'place' && (L.sx < 0 || L.sx > W)) { L.show = false; continue; } L.sx = Math.max(half, Math.min(W - half, L.sx)); }
      let y = L.sy, u;
      if (L.kind === 'place') { for (let k = 0; k < 4 && (u = hit(y)); k++) y = u.y - u.h - 5; if (y - L.h < 0) { L.show = false; continue; } }
      else if (hit(y)) { L.show = false; continue; }
      used.push({ x: L.sx, y, w: L.w, h: L.h }); if (L.kind !== 'place') max[L.kind]--;
      L.el.style.transform = `translate(${L.sx.toFixed(1)}px, ${y.toFixed(1)}px)`;
      if (L.kind !== 'name') L.el.classList.toggle('sel', !!this.sel && (L.kind === 'place' ? this.sel.pl === L.pl : this.sel.b === L.q));
    }
    for (const L of this.labels) if (L.shown !== L.show) { L.shown = L.show; L.el.style.display = L.show ? '' : 'none'; }
  }

  select(s) {
    this.sel = s;
    this.world.mark(1, s && s.b ? [s.b.b.n] : s && s.pl && s.pl.b ? [s.pl.b.n] : []);
    if (!s) { this.ui.card.hidden = true; return; }
    this.showCard(s); $('hubHint').hidden = true;   // l'aiuto non copre la scheda
    // la camera va verso il luogo scelto
    const p = s.pl || s.b.b;
    this.fly = { x: p.x, z: p.z, dist: Math.min(this.cam.dist, s.b ? 330 : 420) };
  }

  // sul palazzo c'è già il suo nome (il Pacinotti): niente scritta doppia
  ownName(x, z) { const b = this.world.palazzoAt(x, z, 3), p = b && palazzoById(this.world.palazzi[b - 1].id); return !!(p && p.play && p.nome); }
  showCard(s) {
    const card = this.ui.card; card.hidden = false;
    if (s.pl) {
      const p = s.pl.p, t = p.champ, st = Pr.champStars(s.pl.i), ch = Pr.challengeStars(s.pl.i), locked = s.pl.state === 'locked', best = Pr.challengeBest(s.pl.i);
      const home = this.homeOf(s.pl), hs = home && Pr.palState(home.p), hb = $('hubHome');
      hb.hidden = !home; hb.className = hs === 'home' ? 'primary' : 'line'; hb.textContent = hs === 'home' ? 'È casa mia' : hs === 'mine' && Pr.state.base !== home.p.id ? 'Fai qui casa tua' : 'Vedi il palazzo';
      const row = (n) => '★'.repeat(n) + '<i>' + '★'.repeat(3 - n) + '</i>';
      card.className = 'hcard ' + s.pl.state;
      $('hubKicker').textContent = `LUOGO ${s.pl.i + 1} / ${PLACES.length} · ${ZNAME[p.zona] || 'CONFINE OVEST'}`;
      $('hubTitle').textContent = p.name.toUpperCase();
      $('hubText').innerHTML = `<span class="fact">${esc(p.fact)}</span>`
        + `<span class="duo"><span><b>${esc(t.name)}</b> · ${esc(t.title)}<small>${esc(t.desc)}</small><em class="stars">${row(st)}</em></span>`
        + `<span><b>${esc(p.game.name)}</b><small>${esc(p.game.desc)}${best ? ` Record: ${best}.` : ''}</small><em class="stars">${row(ch)}</em></span></span>`
        + (locked ? `<em class="lock">${esc(Pr.lockText(s.pl.i))}.</em>` : '')
        + (hs === 'home' ? '<em class="lock ok">In questo palazzo ci si può abitare: il primo è gratis.</em>' : home && Pr.state.base === home.p.id ? '<em class="lock ok">Casa tua è qui.</em>' : '');
      $('hubPlay').hidden = $('hubMini').hidden = locked;
      $('hubPlay').textContent = st ? 'Rigioca' : 'Sfida ' + t.name; $('hubMini').textContent = 'Mini-gioco';
    } else this.cardPalazzo(card, s.b.p);
  }

  cardPalazzo(card, p) {
    const st = Pr.palState(p), n = p.play ? onStreet(p.via).length : 0, r = p.piani === 1 ? '1 piano' : p.piani + ' piani', stars = Pr.palStars(p.id);
    card.className = 'hcard pal ' + st + (p.gem ? ' gem' : p.cons ? ' cons' : ''); $('hubHome').hidden = true;
    $('hubKicker').textContent = `${ZNAME[p.zona] || 'FUORI DAL QUARTIERE'} · ${r}${p.gem ? ' · IL PALAZZO D\'ORO' : p.grado ? ' · GRADO ' + GRADES[p.grado] : ''}`;
    $('hubTitle').textContent = p.nome ? p.nome : p.via;
    const sub = p.nome ? `${p.via} ${p.civ}`.trim() : p.civ ? (p.civ.includes('-') ? `Civici dal ${p.civ.replace('-', ' al ')}` : `Civico ${p.civ}`) : p.num ? `Palazzo ${p.num} di ${n}` : p.play ? (n > 1 ? `Uno dei ${n} palazzi della via` : "L'unico palazzo della via") : '';
    let h = `<span class="addr">${esc(sub)}${st === 'mine' ? `<em class="stars">${'★'.repeat(stars)}<i>${'★'.repeat(3 - stars)}</i></em>` : ''}</span>`;
    if (p.cons) h += '<span class="fact">È la casa di chi non abita alla Serpentara. Chi parte da qui è ospite d\'onore del quartiere.</span>';
    if (p.play) {
      h += `<span class="duo"><span><b>${esc(p.cpu.name)}${p.gem ? '' : ' ' + GRADES[p.grado]}</b><small>${esc(p.cpu.desc)}${p.gem ? '' : ` Si vince a ${p.cpu.win}.`}</small></span>`
        + (p.gem ? `<span style="--lc:#ffc53d"><b class="law">In palio</b><small>Tre stelle qui valgono la racchetta Ultimo piano. La prima vittoria vale ${Pr.palPrize(p)} gettoni.</small></span>` : p.law ? `<span style="--lc:${p.law.col}"><b class="law">${esc(p.law.name)}</b><small>${esc(p.law.text)}</small></span>` : '<span><b>Nessuna regola</b><small>Si gioca come sempre, solo più in alto.</small></span>') + '</span>';
      if (n > 1) h += `<span class="via"><i style="width:${Math.round(Pr.streetCount(p.via) / n * 100)}%"></i><small>${esc(p.via)}: ${Pr.streetCount(p.via)} su ${n}${Pr.streetCount(p.via) === n ? ', via completata' : ` · completa la via: +${20 + n * 10} gettoni`}</small></span>`;
      if (st === 'far') h += `<em class="lock">${Pr.palCount() ? 'Ancora lontano: conquista prima un palazzo qui vicino.' : 'Da qui non si comincia: scegli un palazzo dove si abita.'}</em>`;
      if (st === 'home') h += p.cons ? '<em class="lock ok">Il primo palazzo è gratis: da qui cominci la conquista del quartiere.</em>' : '<em class="lock ok">Il primo palazzo è gratis: scegli da dove comincia la tua Serpentara.</em>';
    } else h += `<span class="fact">${st === 'off' && p.zona === 'bordo' ? 'È fuori dalla Serpentara: qui non si gioca.' : 'È un luogo pubblico: non si conquista.'}</span>`;
    $('hubText').innerHTML = h;
    const go = $('hubPlay'), mini = $('hubMini');
    go.hidden = !(st === 'open' || st === 'mine' || st === 'home'); mini.hidden = !(st === 'mine' && Pr.state.base !== p.id);
    go.textContent = st === 'home' ? (p.cons ? 'Prendo casa qui' : 'È casa mia') : st === 'mine' ? (stars === 3 ? 'Rigioca' : stars ? 'Rigioca per 3 stelle' : 'Gioca sul tuo tetto') : 'Conquista';
    mini.textContent = 'Fai qui casa tua';
  }

  ground(px, py) {
    const ray = this.ray || (this.ray = new THREE.Raycaster());
    ray.setFromCamera({ x: px / innerWidth * 2 - 1, y: -(py / innerHeight) * 2 + 1 }, this.camera);
    let y = 55; const hit = new THREE.Vector3(), pl = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    for (let k = 0; k < 3; k++) { pl.constant = -y; if (!ray.ray.intersectPlane(pl, hit)) return null; y = this.heightAt(hit.x, hit.z) + 8; }
    return hit;
  }

  // punto della mappa preso col dito: finché non lo si lascia resta lì sotto
  hold(px, py) { const g = this.ground(px, py); return g && Math.hypot(g.x - this.cam.tx, g.z - this.cam.tz) < this.cam.dist * 2.6 ? { x: g.x, y: this.heightAt(g.x, g.z) + 8, z: g.z, px, py } : null; }
  drag(dt) {
    const g = this.grab, C = this.cam; if (!g) return;
    const ray = this.ray, pl = this.gplane || (this.gplane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0));
    // due passi: dopo lo zoom la vista è cambiata e serve un secondo aggiustamento
    let sx = 0, sz = 0;
    for (let k = 0; k < 2; k++) {
      ray.setFromCamera({ x: g.px / innerWidth * 2 - 1, y: -(g.py / innerHeight) * 2 + 1 }, this.camera); pl.constant = -g.y;
      if (!ray.ray.intersectPlane(pl, this.tmp)) break;
      const mx = g.x - this.tmp.x, mz = g.z - this.tmp.z, l = Math.hypot(mx, mz), q = Math.min(1, C.dist * 0.5 / (l || 1));
      C.tx += mx * q; C.tz += mz * q; sx += mx * q; sz += mz * q; this.place(0, true);
    }
    const f = Math.min(1, dt * 16), q = C.dist * 3; C.vx += (clamp(sx / dt, -q, q) - C.vx) * f; C.vz += (clamp(sz / dt, -q, q) - C.vz) * f;
  }

  palazzoUnder(px, py) {
    const ray = this.ray || (this.ray = new THREE.Raycaster());
    ray.setFromCamera({ x: px / innerWidth * 2 - 1, y: -(py / innerHeight) * 2 + 1 }, this.camera);
    return this.world.palazzoRay(ray.ray.origin, ray.ray.direction);
  }

  pick(px, py) {
    const v = this.tmp;
    const near = (x, y, z) => { v.set(x, y, z).project(this.camera); return v.z > 1 ? 1e9 : Math.hypot((v.x + 1) / 2 * innerWidth - px, (1 - v.y) / 2 * innerHeight - py); };
    // segnali prima di tutto: si raccolgono con un tocco
    let sig = null, sd = 44;
    for (const s of this.signals.values()) { const d = Math.min(near(s.x, s.y + s.lift, s.z), near(s.x, s.y + s.lift * 0.5, s.z) + 8); if (d < sd) { sd = d; sig = s; } }
    let best = null, bd = 44;
    for (const pl of this.places) for (const h of [pl.top + 10, pl.top - 18, pl.top * 0.45, 4]) { const d = near(pl.x, pl.y + h, pl.z); if (d < bd) { bd = d; best = pl; } }
    if (sig && sd <= bd + 6) { this.collect(sig); return; }
    if (best) { this.select({ pl: best }); return; }
    // frecce e casa, poi il palazzo sotto il dito
    let ar = null, ad = 24;
    for (const q of this.open || []) { const d = near(q.b.x, q.b.top + 12, q.b.z); if (d < ad) { ad = d; ar = q; } }
    if (!ar) { const n = this.palazzoUnder(px, py); ar = n ? this.pal.get(this.world.palazzi[n - 1].id) : null; }
    this.select(ar ? { b: ar } : null);
  }

  // Comandi. Un dito (o il mouse): la mappa segue il punto toccato. Due dita:
  // pizzico per lo zoom, spostamento insieme; la rotazione parte solo se si
  // ruotano davvero. Girare e inclinare con un dito solo: la manopola a destra.
  bindInput() {
    const el = this.R.canvas, C = this.cam, ptrs = new Map();
    let mode = null, start = null, last = 0, moved = 0, tap = { t: 0, x: 0, y: 0 };
    const pan = (dx, dy) => {
      const s = C.dist * 2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) / innerHeight;
      const cy = Math.cos(C.yaw), sy = Math.sin(C.yaw), k = 1 / Math.max(0.5, Math.sin(C.pitch));
      const mx = -dx * s * cy - dy * s * k * sy, mz = dx * s * sy - dy * s * k * cy;
      C.tx += mx; C.tz += mz; return [mx, mz];
    };
    this.pan = pan;
    const two = () => { const [a, b] = [...ptrs.values()]; return { d: Math.max(24, Math.hypot(a.x - b.x, a.y - b.y)), a: Math.atan2(b.y - a.y, b.x - a.x), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
    // zoom verso il punto sotto il puntatore
    const zoom = (k, px, py) => {
      const d0 = C.dist, g = px === undefined ? null : this.ground(px, py);
      C.dist = clamp(d0 * k, DMIN, dmax());
      if (g) { const f = 1 - C.dist / d0; C.tx += (g.x - C.tx) * f; C.tz += (g.z - C.tz) * f; }
    };
    this.zoom = zoom;
    const turn = (dx, dy) => { C.yaw -= dx; C.pitch = clamp(C.pitch + dy, PMIN, PMAX); };
    el.addEventListener('pointerdown', (e) => {
      if (!this.active) return;
      try { el.setPointerCapture(e.pointerId); } catch (err) { /* puntatore già rilasciato */ }
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.fly = null; C.vx = C.vz = 0;
      if (ptrs.size === 1) { mode = e.button === 2 || e.ctrlKey || e.shiftKey ? 'rot' : 'pan'; start = { t: e.timeStamp }; moved = 0; this.grab = null; }
      else if (ptrs.size === 2) { mode = 'two'; start = { ...two(), rot: false }; start.px = start.x; start.py = start.y; start.pd = start.d; start.pa = start.a; moved = 99; this.grab = this.hold(start.x, start.y); }
      last = performance.now();
    });
    el.addEventListener('pointermove', (e) => {
      if (!this.active || !ptrs.has(e.pointerId)) return;
      const p = ptrs.get(e.pointerId), dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX; p.y = e.clientY;
      moved += Math.abs(dx) + Math.abs(dy);
      last = performance.now();
      if (mode === 'pan') { if (moved >= 7 && !this.grab) this.grab = this.hold(p.x, p.y); if (this.grab) { this.grab.px = p.x; this.grab.py = p.y; } }
      else if (mode === 'rot') turn(dx * 0.005, dy * 0.004);
      else if (mode === 'two' && ptrs.size === 2) {
        const t = two(); let da = t.a - start.pa; if (da > Math.PI) da -= 2 * Math.PI; else if (da < -Math.PI) da += 2 * Math.PI;
        C.dist = clamp(C.dist * start.pd / t.d, DMIN, dmax()); if (this.grab) { this.grab.px = t.x; this.grab.py = t.y; }
        let tot = t.a - start.a; if (tot > Math.PI) tot -= 2 * Math.PI; else if (tot < -Math.PI) tot += 2 * Math.PI;
        if (!start.rot && Math.abs(tot) > 0.3) start.rot = true; else if (start.rot) C.yaw -= da;
        start.px = t.x; start.py = t.y; start.pd = t.d; start.pa = t.a;
      }
    });
    const up = (e, cancel) => {
      if (!ptrs.has(e.pointerId)) return;
      ptrs.delete(e.pointerId);
      const now = e.timeStamp;
      this.grab = null;
      if (!cancel && this.active && mode === 'pan' && !ptrs.size && moved < 9 && now - start.t < 450) {
        C.vx = C.vz = 0;
        // due tocchi veloci nello stesso punto: avvicina
        if (now - tap.t < 340 && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 30) { const g = this.ground(e.clientX, e.clientY); if (g) { this.select(null); this.fly = { x: g.x, z: g.z, dist: Math.max(DMIN, C.dist * 0.5) }; } tap.t = 0; }
        else { tap = { t: now, x: e.clientX, y: e.clientY }; this.pick(e.clientX, e.clientY); }
      }
      if (performance.now() - last > 80) C.vx = C.vz = 0;
      if (!ptrs.size) mode = null; else if (ptrs.size === 1) { mode = 'pan'; moved = 99; C.vx = C.vz = 0; }
    };
    el.addEventListener('pointerup', (e) => up(e)); el.addEventListener('pointercancel', (e) => up(e, true));
    this.dropPointers = () => { ptrs.clear(); mode = null; this.grab = null; orb = null; $('hubOrbit').classList.remove('on'); };
    // manopola: si preme e si trascina ovunque, a destra e sinistra gira, su e giù inclina
    let orb = null; const knob = $('hubOrbit');
    knob.addEventListener('pointerdown', (e) => { if (!this.active) return; e.preventDefault(); try { knob.setPointerCapture(e.pointerId); } catch (err) { /* */ } orb = { id: e.pointerId, x: e.clientX, y: e.clientY }; this.fly = null; C.vx = C.vz = 0; knob.classList.add('on'); this.hint(true); });
    knob.addEventListener('pointermove', (e) => { if (!orb || orb.id !== e.pointerId) return; turn((e.clientX - orb.x) * 0.011, (e.clientY - orb.y) * 0.007); orb.x = e.clientX; orb.y = e.clientY; });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) knob.addEventListener(n, () => { orb = null; knob.classList.remove('on'); });
    const step = (k) => { this.zoomTo = clamp((this.zoomTo || C.dist) * k, DMIN, dmax()); this.fly = null; };
    $('hubIn').addEventListener('click', () => step(0.62)); $('hubOut').addEventListener('click', () => step(1.6));
    $('hubNorth').addEventListener('click', () => { this.turnTo = { yaw: Math.round(C.yaw / (2 * Math.PI)) * 2 * Math.PI, pitch: 0.75 }; });
    for (const n of ['pointerdown', 'wheel']) el.addEventListener(n, () => { this.zoomTo = 0; this.turnTo = null; }, { passive: true });
    el.addEventListener('wheel', (e) => {
      if (!this.active) return;
      e.preventDefault(); this.fly = null;
      zoom(Math.exp(clamp(e.deltaY * (e.deltaMode === 1 ? 24 : 1), -240, 240) * (e.ctrlKey ? 0.008 : 0.0012)), e.clientX, e.clientY);
    }, { passive: false });
    el.addEventListener('contextmenu', (e) => { if (this.active) e.preventDefault(); });
    const MOVE = { ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', ArrowUp: 'u', KeyW: 'u', ArrowDown: 'd', KeyS: 'd', KeyQ: 'q', KeyE: 'e', Equal: '+', NumpadAdd: '+', BracketRight: '+', Minus: '-', NumpadSubtract: '-', Slash: '-' };
    window.addEventListener('keydown', (e) => {
      if (!this.active || this.locked || e.metaKey || e.ctrlKey) return;
      if (e.code === 'Escape') { if (this.sel) this.select(null); else if (this.on.back) this.on.back(); return; }
      if (e.code === 'KeyR' && !e.repeat) { this.radar(); return; }
      if (e.code === 'KeyC' && !e.repeat) { this.nextPalazzo(); return; }
      const k = MOVE[e.code]; if (k) { this.keys.add(k); this.fly = null; if (e.code.startsWith('Arrow')) e.preventDefault(); }
    });
    window.addEventListener('keyup', (e) => { const k = MOVE[e.code]; if (k) this.keys.delete(k); });
    window.addEventListener('blur', () => { this.keys.clear(); this.dropPointers(); });
  }

  // mappa navigabile (true) o solo sfondo che gira piano (false)
  setActive(on) {
    this.active = on;
    this.ui.root.hidden = !on;
    this.keys.clear(); this.dropPointers(); this.fly = null; this.cam.vx = this.cam.vz = 0;
    if (!on) this.select(null);
    else { this.refresh(); this.hint(); for (const L of this.labels) L.w = 0; }
    document.body.classList.toggle('hub', on);
  }

  // inquadra un luogo della carriera (dopo una partita, o il prossimo da battere)
  focus(i, card = true) {
    const pl = this.places[i]; if (!pl) return;
    this.cam.dist = Math.min(this.cam.dist, 700);
    if (card) this.select({ pl }); else this.fly = { x: pl.x, z: pl.z, dist: 520 };
  }

  // camera dallo stato (tx, tz, dist, yaw, pitch); non entra mai nel terreno
  // la mappa si sta muovendo? (serve a non cambiare risoluzione proprio adesso)
  moving() { return !!(this.grab || this.fly || this.zoomTo || this.turnTo || this.cam.vx || this.cam.vz || this.keys.size); }
  place(dt, hold = false) {
    const C = this.cam, cam = this.camera;
    C.tx = clamp(C.tx, BOUNDS.x0, BOUNDS.x1); C.tz = clamp(C.tz, BOUNDS.z0, BOUNDS.z1); C.dist = clamp(C.dist, DMIN, dmax());
    // non si esce dalla Serpentara: al confine si scivola lungo il bordo
    for (let k = 0; k < 24; k++) {
      const m = this.world.inside(C.tx, C.tz); if (m >= 0.6) break;
      let gx = this.world.inside(C.tx + 14, C.tz) - this.world.inside(C.tx - 14, C.tz), gz = this.world.inside(C.tx, C.tz + 14) - this.world.inside(C.tx, C.tz - 14), l = Math.hypot(gx, gz);
      if (l < 0.004) { gx = 20 - C.tx; gz = -190 - C.tz; l = Math.hypot(gx, gz) || 1; }
      const s = m < 0.05 ? 12 : 3 + (0.6 - m) * 10; C.tx += gx / l * s; C.tz += gz / l * s; C.vx *= 0.7; C.vz *= 0.7;
    }
    const g = this.heightAt(C.tx, C.tz); C.ty += (g - C.ty) * (hold ? 0 : dt ? Math.min(1, dt * 4) : 1);
    const cp = Math.cos(C.pitch), x = C.tx + Math.sin(C.yaw) * cp * C.dist, z = C.tz + Math.cos(C.yaw) * cp * C.dist;
    const y = Math.max(C.ty + Math.sin(C.pitch) * C.dist, this.heightAt(clamp(x, -1000, 1000), clamp(z, -900, 900)) + 12);
    cam.position.set(x, y, z); cam.lookAt(C.tx, C.ty, C.tz);
    cam.near = clamp(C.dist * 0.04, 3, 60); cam.far = C.dist * 4 + 7500;
    this.R.r.getDrawingBufferSize(this.size);
    cam.aspect = this.size.x / this.size.y; this.U.pxm.value = this.U.px.value = 2 * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) / this.size.y;
    // con la scheda aperta il luogo scelto resta nella parte libera dello schermo
    const open = this.active && this.sel, side = innerHeight <= 480 && innerWidth >= 560, k = hold ? 0 : dt ? 1 - Math.exp(-dt * 6) : 1, o = this.off || (this.off = { x: 0, y: 0 });
    o.x += ((open && side ? 0.2 : 0) - o.x) * k; o.y += ((open && !side ? 0.15 : 0) - o.y) * k;
    if (Math.abs(o.x) + Math.abs(o.y) > 0.002) cam.setViewOffset(innerWidth, innerHeight, o.x * innerWidth, o.y * innerHeight, innerWidth, innerHeight);
    else { if (cam.view && cam.view.enabled) cam.clearViewOffset(); cam.updateProjectionMatrix(); }
    cam.updateMatrixWorld();
  }

  // telecamera libera, per il filmato d'apertura
  shoot([x, y, z], [a, b, c], fov) {
    const cam = this.camera; cam.position.set(x, Math.max(y, this.heightAt(clamp(x, -1000, 1000), clamp(z, -900, 900)) + 6), z); if (cam.view && cam.view.enabled) cam.clearViewOffset(); cam.lookAt(a, b, c);
    const d = Math.hypot(x - a, y - b, z - c); cam.fov = fov; cam.near = clamp(d * 0.03, 2, 60); cam.far = d * 4 + 7500; this.R.r.getDrawingBufferSize(this.size); cam.aspect = this.size.x / this.size.y;
    this.U.pxm.value = this.U.px.value = 2 * Math.tan(THREE.MathUtils.degToRad(fov / 2)) / this.size.y; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  }

  // Foto 3D di un punto del quartiere, per le figurine dell'album.
  photo([x, y, z, lift], card) {
    const W = 300, H = 190, r = this.R.r, rt = this.photoRT || (this.photoRT = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: 4 }));
    const cam = this.photoCam || (this.photoCam = new THREE.PerspectiveCamera(42, W / H, 4, 6000));
    let h = 0; for (const ch of card.id) h = (h * 31 + ch.charCodeAt(0)) % 997;
    const big = !!card.cx || card.id === 'l-labia', d = big ? 210 : 125, a = h / 997 * Math.PI * 2, up = big ? 95 : 62;
    const cx = x + Math.sin(a) * d, cz = z + Math.cos(a) * d;
    cam.position.set(cx, Math.max(y + up, this.heightAt(clamp(cx, -1000, 1000), clamp(cz, -900, 900)) + 45), cz); cam.lookAt(x, y + Math.min(12, lift * 0.3), z);
    const hide = [...this.places.map((p) => p.g), ...[...this.signals.values()].map((q) => q.g)], vis = hide.map((o) => o.visible);
    hide.forEach((o) => { o.visible = false; });
    this.world.detail(this.model, this.camera.position, false);
    const sel = [...this.world.own.image.data]; this.world.own.image.data.fill(0); this.world.mark(1, card.cx ? this.world.palazzi.filter((q) => q.cx === card.cx).map((q) => q.n) : []); this.arrows.visible = false; const hv = this.house.visible; this.house.visible = false;
    this.zoneMat.resolution.set(W, H);
    const prev = r.getRenderTarget(); r.setRenderTarget(rt); r.clear(); r.render(this.scene, cam);
    const px = new Uint16Array(W * H * 4); r.readRenderTargetPixels(rt, 0, 0, W, H, px); r.setRenderTarget(prev);
    hide.forEach((o, i) => { o.visible = vis[i]; }); this.world.own.image.data.set(sel); this.world.own.needsUpdate = true; this.arrows.visible = true; this.house.visible = hv;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d'), im = g.createImageData(W, H), f = THREE.DataUtils.fromHalfFloat;
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const s = ((H - 1 - j) * W + i) * 4, q = (j * W + i) * 4;
      const c3 = toScreen(f(px[s]), f(px[s + 1]), f(px[s + 2])); for (let k = 0; k < 3; k++) im.data[q + k] = c3[k];
      im.data[q + 3] = 255;
    }
    g.putImageData(im, 0, 0);
    return c.toDataURL('image/jpeg', 0.85);
  }

  // ------------------------------------------------------------ fotogramma
  frame(dt) {
    const C = this.cam, K = this.keys;
    this.U.time.value += dt;
    if (this.film) this.film(dt);
    else if (!this.active) {
      C.yaw += dt * 0.035; const k = Math.min(1, dt);
      C.dist += (Math.min(1080, dmax()) - C.dist) * k; C.pitch += (0.62 - C.pitch) * k; C.tx += (-40 - C.tx) * k * 0.5; C.tz += (-120 - C.tz) * k * 0.5;
    } else {
      if (this.fly) {
        const k = 1 - Math.exp(-dt * 3.2), f = this.fly;
        C.tx += (f.x - C.tx) * k; C.tz += (f.z - C.tz) * k; C.dist += (f.dist - C.dist) * k;
        if (Math.hypot(f.x - C.tx, f.z - C.tz) < 1.5 && Math.abs(f.dist - C.dist) < 3) this.fly = null;
      }
      if (!this.grab && (C.vx || C.vz)) { C.tx += C.vx * dt; C.tz += C.vz * dt; const f = Math.exp(-dt * 4.5); C.vx *= f; C.vz *= f; if (Math.hypot(C.vx, C.vz) < 2) C.vx = C.vz = 0; }
      if (this.zoomTo) { C.dist += (this.zoomTo - C.dist) * (1 - Math.exp(-dt * 7)); if (Math.abs(this.zoomTo - C.dist) < 1) this.zoomTo = 0; }
      if (this.turnTo) { const k = 1 - Math.exp(-dt * 6); C.yaw += (this.turnTo.yaw - C.yaw) * k; C.pitch += (this.turnTo.pitch - C.pitch) * k; if (Math.abs(this.turnTo.yaw - C.yaw) < 0.004) this.turnTo = null; }
      const ny = (C.yaw * 57.29578).toFixed(1); if (ny !== this.needle) { this.needle = ny; this.ui.needle.style.transform = `rotate(${ny}deg)`; }
      if (K.size) {
        const s = 620 * dt;
        this.pan((K.has('l') ? s : 0) - (K.has('r') ? s : 0), (K.has('u') ? s : 0) - (K.has('d') ? s : 0));
        if (K.has('q')) C.yaw += dt * 1.4; if (K.has('e')) C.yaw -= dt * 1.4;
        if (K.has('+')) this.zoom(Math.exp(-dt * 1.6)); if (K.has('-')) this.zoom(Math.exp(dt * 1.6));
      }
    }
    if (!this.film) { this.place(dt); if (this.grab && dt > 0) this.drag(dt); }
    this.zoneMat.resolution.set(this.size.x, this.size.y);
    this.world.detail(this.model, this.camera.position, this.R.qName === 'bassa');
    for (const b of this.beams) { const u = this.U.time.value * 0.16 + b.userData.k * 2.1; b.rotation.set(Math.sin(u) * 0.34, 0, Math.cos(u * 0.8) * 0.34); }
    this.traffic.move(dt);
    const t = this.U.time.value;
    for (const pl of this.places) {
      pl.gem.rotation.y = t * 1.2 + pl.i; pl.gem.scale.setScalar(clamp(C.dist / 700, 0.35, 1.2) * clamp((this.camera.position.distanceTo(this.tmp.set(pl.x, pl.y + pl.gem.position.y, pl.z)) - 40) / 120, 0, 1));
      const seld = this.sel && this.sel.pl === pl;
      const near = clamp(C.dist / 480, 0.5, 1.5); pl.beam.scale.x = pl.beam.scale.z = near;
      pl.ring.scale.setScalar(near * (seld ? 1.3 : 1) * (1 + 0.05 * Math.sin(t * 3 + pl.i)));
      pl.ring2.scale.setScalar(near * (seld ? 1.2 + 0.15 * Math.sin(t * 4) : 1));
    }
    // i segnali mantengono una dimensione leggibile anche da lontano
    const k = clamp(C.dist / 420, 0.55, 2.6);
    for (const s of this.signals.values()) {
      const y = s.lift + Math.sin(t * 2 + s.x) * 2;
      s.sp.position.y = s.gl.position.y = y; s.sp.scale.set(13.5 * k * Math.max(0.15, Math.abs(Math.cos(t * 1.1 + s.z))), 18 * k, 1);
      s.gl.scale.setScalar(38 * k * (1 + 0.1 * Math.sin(t * 5))); s.beam.scale.set(k, y, k); s.beam.position.y = y / 2;
    }
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const b = this.bursts[i], a = b.m.geometry.attributes.position.array; b.t += dt;
      b.v.forEach((q, j) => { q[1] -= 30 * dt; a[j * 3] += q[0] * dt; a[j * 3 + 1] += q[1] * dt; a[j * 3 + 2] += q[2] * dt; });
      b.m.geometry.attributes.position.needsUpdate = true; b.m.material.opacity = Math.max(0, 1 - b.t / 1.4);
      if (b.t > 1.4) { this.scene.remove(b.m); b.m.geometry.dispose(); b.m.material.dispose(); this.bursts.splice(i, 1); }
    }
    if (this.crown) { const s = clamp(C.dist / 420, 0.75, 1.7); this.crownR.rotation.y = t * 0.35; this.crownR.position.y = 24 * s + Math.sin(t * 1.1) * 1.5; this.crownR.scale.setScalar(s); for (const o of this.crownB) o.rotation.set(0.42 * Math.cos(t * 0.45 + o.userData.k * Math.PI), 0, 0.42 * Math.sin(t * 0.45 + o.userData.k * Math.PI)); }
    if (this.flag) { this.flagM.uniforms.time.value = t; this.flag.rotation.y = C.yaw; const s = clamp(C.dist / 420, 0.8, 1.9); this.flag.scale.setScalar(s); if (Pr.state.base === CONSOLE) this.house.position.y = this.flag.position.y + 47 * s; }
    this.arrows.visible = this.active; this.house.visible = this.active && !!Pr.state.base;
    this.arrows.material.size = clamp(15000 / C.dist, 12, 30) * (1 + 0.08 * Math.sin(t * 5));
    if (this.active) this.renderLabels();
    // si disegna con il compositore del gioco (stesso bloom), cambiando scena e camera
    const rp = this.R.composer.passes[0], sc = rp.scene, cam = rp.camera;
    rp.scene = this.scene; rp.camera = this.camera;
    this.R.bloom.strength = 0.62;
    this.R.composer.render();
    rp.scene = sc; rp.camera = cam;
  }
}
