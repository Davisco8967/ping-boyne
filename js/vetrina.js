// Serpentara Smash — la vetrina: l'oggetto scelto nella collezione (o appena
// sbloccato) in 3D, con luci e fondo del colore della sua rarità. Si disegna
// nella stessa tela del gioco, al posto della mappa, dietro alla pagina.

import * as THREE from './vendor/three.module.min.js';
import { Paddle, Aura, BALLS, ballTex, skinOf } from './look.js';
import { screen } from './tone.js';

const lerp = (a, b, k) => a + (b - a) * k;

export class Vetrina {
  constructor(R) {
    this.R = R; this.on = false; this.t = 0; this.box = { x: 0.5, y: 0.5 }; this.item = null; this.spin = 0; this.drag = 0;
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.05, 60);
  }
  // si costruisce la prima volta che serve
  build() {
    if (this.scene) return;
    const s = this.scene = new THREE.Scene(); s.environment = this.R.scene.environment; s.environmentIntensity = 0.9;
    s.add(new THREE.HemisphereLight(0xb8aaff, 0x0b0a18, 0.7));
    const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(1.5, 2.5, 3); s.add(key);
    this.back = new THREE.PointLight(0xffffff, 6, 6); this.back.position.set(-0.8, 0.5, -1.2); s.add(this.back);
    // fondo: raggi di luce e pulviscolo del colore della rarità
    this.bg = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ depthWrite: false, depthTest: false,
      uniforms: { c: { value: new THREE.Color() }, lo: { value: screen(0x0b0722) }, t: { value: 0 }, o: { value: new THREE.Vector2(0, 0) }, asp: { value: 1 }, pow: { value: 1 } },
      vertexShader: 'varying vec2 u; void main(){ u = position.xy; gl_Position = vec4(position.xy, 0.999, 1.0); }',
      fragmentShader: `varying vec2 u; uniform vec3 c, lo; uniform float t, asp, pow; uniform vec2 o;
        float h(float n){ return fract(sin(n) * 43758.5453); }
        void main(){ vec2 p = (u - o) * vec2(asp, 1.0); float r = length(p), a = atan(p.y, p.x);
          float ray = 0.0; for (int i = 0; i < 3; i++) { float f = float(i); ray += smoothstep(0.55, 1.0, sin(a * (5.0 + f * 4.0) + t * (0.12 - 0.09 * f) + f * 2.0)); }
          vec3 col = lo * (1.0 - 0.35 * r) + c * (0.30 * exp(-r * 2.3) + 0.042 * ray * pow * exp(-r * 1.1));
          float ring = abs(r - 0.62); col += c * 0.10 * exp(-ring * 60.0) * step(0.35, fract(a * 9.549 + t * 0.1));
          col += c * 0.07 * exp(-abs(r - 0.70) * 90.0);
          gl_FragColor = vec4(max(col, 0.0), 1.0); }` }));
    this.bg.frustumCulled = false; this.bg.renderOrder = -10; s.add(this.bg);
    this.stand = new THREE.Group(); s.add(this.stand);
    // racchetta con aura
    this.pad = new Paddle(); this.aura = new Aura(this.R.glow); this.pad.inner.add(this.aura.g); this.stand.add(this.pad.group);
    // pallina
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), new THREE.MeshPhysicalMaterial({ roughness: 0.3, clearcoat: 0.7, clearcoatRoughness: 0.2, emissive: 0xffffff, emissiveIntensity: 0.18 })); this.stand.add(this.ball);
    this.halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.R.glow, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); this.stand.add(this.halo);
    // tavolo (la stessa pittura del campo)
    const c = document.createElement('canvas'); c.width = 512; c.height = 920; this.tabTex = new THREE.CanvasTexture(c); this.tabTex.colorSpace = THREE.SRGBColorSpace; this.tabTex.anisotropy = 8;
    this.table = new THREE.Group(); const top = new THREE.Mesh(new THREE.BoxGeometry(1.525, 0.03, 2.74), [0, 1, 2, 3, 4, 5].map((i) => new THREE.MeshPhysicalMaterial(i === 2 ? { map: this.tabTex, roughness: 0.4, clearcoat: 0.5, clearcoatRoughness: 0.3 } : { color: 0x15122c, roughness: 0.5 }))); this.table.add(top);
    const net = new THREE.Mesh(new THREE.PlaneGeometry(1.83, 0.15), new THREE.MeshBasicMaterial({ color: 0xdfe8ff, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false })); net.position.y = 0.09; this.table.add(net);
    const tape = new THREE.Mesh(new THREE.BoxGeometry(1.83, 0.012, 0.006), new THREE.MeshBasicMaterial({ color: 0xffffff })); tape.position.y = 0.17; this.table.add(tape); this.stand.add(this.table);
    // scia ed esultanza: linee e punti animati
    const N = this.N = 64, g = new THREE.BufferGeometry(); this.tp = new Float32Array(N * 12); this.tc = new Float32Array(N * 12); g.setAttribute('position', new THREE.BufferAttribute(this.tp, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('color', new THREE.BufferAttribute(this.tc, 3).setUsage(THREE.DynamicDrawUsage));
    const idx = []; for (const q of [0, N * 2]) for (let i = 0; i < N - 1; i++) { const a = q + i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } g.setIndex(idx);
    this.trail = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); this.trail.frustumCulled = false; this.stand.add(this.trail);
    const M = this.M = 260, pg = new THREE.BufferGeometry(); this.pp = new Float32Array(M * 3); this.pc = new Float32Array(M * 3); this.pv = Array.from({ length: M }, () => ({ l: 0, m: 1, x: 0, y: -99, z: 0, vx: 0, vy: 0, vz: 0, c: new THREE.Color() })); this.pi = 0;
    pg.setAttribute('position', new THREE.BufferAttribute(this.pp, 3).setUsage(THREE.DynamicDrawUsage)); pg.setAttribute('color', new THREE.BufferAttribute(this.pc, 3).setUsage(THREE.DynamicDrawUsage));
    this.pts = new THREE.Points(pg, new THREE.PointsMaterial({ size: 0.03, map: this.R.glow, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); this.pts.frustumCulled = false; this.stand.add(this.pts);
    this.rings = [0, 1, 2, 3].map(() => { const m = new THREE.Mesh(new THREE.TorusGeometry(1, 0.012, 8, 80), new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); m.visible = false; this.stand.add(m); return m; });
    this.tmp = new THREE.Color();
    // shader pronti prima di mostrarla
    const r = this.R.r, prev = r.getRenderTarget();
    try { r.setRenderTarget(this.R.composer.readBuffer); if (r.compileAsync) r.compileAsync(s, this.camera).catch(() => {}); } catch (e) { /* si compila al primo uso */ }
    r.setRenderTarget(prev);
  }
  // mostra un oggetto. it = { kind, v }, col = colore della rarità, look = quello che stai usando
  show(it, col, look, pow = 1) {
    this.build();
    const same = this.item && this.item.id === it.id && this.item.form === it.form; this.item = it; this.look = look; if (!same) { this.pop = 0; this.acc = 9; }
    const K = it.kind, B = this.bg.material.uniforms; B.c.value.set(col); B.pow.value = pow; this.back.color.set(col);
    const skin = K === 'skin' ? it.v : look.skin, aura = K === 'aura' ? it.v : K === 'skin' ? '' : look.aura;
    this.pad.set(skin, it.form || look.form || 3); const s = skinOf(skin); this.aura.set(aura === 'base' ? '' : aura, s.a, s.c);
    this.pad.group.visible = K === 'skin' || K === 'aura' || K === 'title';
    this.ball.visible = this.halo.visible = K === 'ball' || K === 'trail';
    this.table.visible = K === 'table'; this.trail.visible = K === 'trail';
    const bid = K === 'ball' ? it.v : look.ball; if (this.ball.visible && this.ballId !== bid) {
      this.ballId = bid; const q = BALLS[bid] || BALLS.base, plain = ['base', 'orange', 'lime', 'pink'].includes(bid), m = this.ball.material; if (m.map) m.map.dispose();
      m.map = ballTex(plain ? 'base' : bid); m.emissiveMap = plain ? null : m.map; m.color.set(plain ? q.c : '#ffffff'); m.emissiveIntensity = q.glow * 0.8; m.needsUpdate = true; this.halo.material.color.set(q.c).multiplyScalar(0.25 + q.glow * 0.7);
    }
    if (K === 'table') { const c = this.tabTex.image, g = c.getContext('2d'), old = this.R.tableKind; this.R.tableKind = it.v === 'base' ? '' : it.v; this.R.paintTable(g, c.width, c.height); this.R.tableKind = old; g.fillStyle = '#d9dee8'; g.fillRect(0, 0, 512, 7); g.fillRect(0, 913, 512, 7); g.fillRect(0, 0, 7, 920); g.fillRect(505, 0, 7, 920); g.fillRect(255, 0, 2, 920); this.tabTex.needsUpdate = true; }
    if (K !== 'joy') { this.rings.forEach((m) => { m.visible = false; }); }
  }
  spark(x, y, z, vx, vy, vz, c, l) { const q = this.pv[this.pi = (this.pi + 1) % this.M]; q.l = q.m = l; q.x = x; q.y = y; q.z = z; q.vx = vx; q.vy = vy; q.vz = vz; q.c.copy(c); }
  ring(i, x, y, z, c, size, dur, flat) { const m = this.rings[i % 4]; m.visible = true; m.position.set(x, y, z); m.rotation.x = flat ? Math.PI / 2 : 0; m.material.color.copy(c); m.userData = { t: 0, dur, size }; }

  frame(dt) {
    this.t += dt; const t = this.t, K = this.item.kind, st = this.stand, R = this.R, cam = this.camera;
    this.pop = Math.min(1, (this.pop || 0) + dt * 1.6); const e = 1 - (1 - this.pop) ** 3, back = 1 + 1.4 * (e - 1) ** 3 + 0.4 * (e - 1) ** 2;
    R.r.getDrawingBufferSize(this.size || (this.size = new THREE.Vector2())); const asp = this.size.x / this.size.y;
    // l'oggetto sta nel punto `box` dello schermo, grande quanto lo spazio libero
    const bw = this.box.w || 0.5, bh = this.box.h || 0.5; cam.aspect = asp;
    const need = K === 'table' ? [3.1, 2.5] : K === 'trail' ? [1.5, 0.8] : K === 'joy' ? [1.6, 1.3] : K === 'ball' ? [0.5, 0.5] : [0.44, 0.5];
    const tan = Math.tan(THREE.MathUtils.degToRad(15)), d = Math.max(need[1] / (2 * tan * bh), need[0] / (2 * tan * asp * bw));
    cam.position.set(0, 0, d); cam.lookAt(0, 0, 0); cam.setViewOffset(1000 * asp, 1000, (0.5 - this.box.x) * 1000 * asp, (0.5 - this.box.y) * 1000, 1000 * asp, 1000); cam.updateMatrixWorld();
    const U = this.bg.material.uniforms; U.t.value = t; U.asp.value = asp; U.o.value.set(this.box.x * 2 - 1, 1 - this.box.y * 2);
    this.spin += this.drag; this.drag *= Math.exp(-dt * 4);
    st.scale.setScalar(Math.max(0.01, back)); st.rotation.set(0, 0, 0);
    if (this.pad.group.visible) {
      const g = this.pad.group; g.position.set(0, 0.055 + Math.sin(t * 1.4) * 0.006, 0);
      // si gira a destra e a sinistra e ogni tanto fa un giro completo
      const turn = (t * 0.16) % 1, full = turn > 0.86 ? THREE.MathUtils.smootherstep((turn - 0.86) / 0.14, 0, 1) * Math.PI * 2 : 0;
      g.rotation.set(-0.06, Math.sin(t * 0.8) * 0.5 + full + this.spin + (1 - e) * 5, -0.13);
      this.pad.tick(dt); this.aura.tick(dt, 1.1);
    }
    if (this.ball.visible) {
      const r = K === 'ball' ? 0.13 : 0.035; this.ball.scale.setScalar(r); this.halo.scale.setScalar(r * 5.2);
      const a = t * 2.4, x = K === 'trail' ? Math.cos(a) * 0.52 : 0, y = K === 'trail' ? Math.sin(a * 2) * 0.17 : Math.sin(t * 1.4) * 0.008, z = K === 'trail' ? Math.sin(a) * 0.3 : 0;
      this.ball.position.set(x, y, z); this.halo.position.set(x, y, z); this.ball.rotation.y = t * 0.7 + this.spin; this.ball.rotation.x = 0.35 + (K === 'trail' ? t * 6 : 0);
      if (K === 'trail') this.drawTrail(a);
    }
    if (this.table.visible) { this.table.position.set(0, 0, 0); this.table.rotation.set(0.62, t * 0.25 + this.spin, 0, 'XYZ'); }
    if (K === 'joy') { this.acc = (this.acc || 0) + dt; if (this.acc > 2.6) { this.acc = 0; this.joy(this.item.v); } }
    // scintille e onde
    const P = this.pp, C = this.pc; this.pv.forEach((q, i) => { if (q.l <= 0) { P[i * 3 + 1] = -99; return; } q.l -= dt; q.vy -= 1.6 * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; const f = Math.max(0, q.l / q.m) * 1.8; P.set([q.x, q.y, q.z], i * 3); C.set([q.c.r * f, q.c.g * f, q.c.b * f], i * 3); });
    this.pts.geometry.attributes.position.needsUpdate = this.pts.geometry.attributes.color.needsUpdate = true;
    for (const m of this.rings) if (m.visible) { const q = m.userData; q.t += dt / q.dur; if (q.t >= 1) m.visible = false; else { m.scale.setScalar(q.size * (0.2 + 1 - (1 - q.t) ** 3)); m.material.opacity = (1 - q.t) * 0.9; } }
    const rp = R.composer.passes[0], sc = rp.scene, cm = rp.camera; rp.scene = this.scene; rp.camera = cam; R.bloom.strength = 0.42; R.composer.render(); rp.scene = sc; rp.camera = cm;
  }
  drawTrail(a) {
    const N = this.N, k = this.item.v, P = this.tp, C = this.tc, c = this.tmp, at = (q) => [Math.cos(q) * 0.52, Math.sin(q * 2) * 0.17, Math.sin(q) * 0.3], t = this.t; C.fill(0);
    for (let i = 0; i < N; i++) {
      const f = 1 - i / (N - 1), p = at(a - i * 0.034), q = at(a - i * 0.034 - 0.03); let dx = p[0] - q[0], dy = p[1] - q[1]; const l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
      let w = 0.03 * f, off = 0; c.setRGB(1, 0.62, 0.26);
      if (k === 'cometa') w *= 1.25 + 0.9 * f; else if (k === 'serpente') off = Math.sin(i * 0.5 - t * 18) * 0.05 * Math.min(1, i / 9); else if (k === 'doppia') { off = 0.028; w *= 0.55; }
      else if (k === 'elica') { off = Math.sin(i * 0.45 - t * 16) * 0.055 * Math.min(1, i / 5); w *= 0.75; c.setRGB(0.15, 1, 0.42); } else if (k === 'fulmine') { const h = Math.sin((i + Math.floor(t * 24) * 7.3) * 91.7) * 43758.5; off = (h - Math.floor(h) - 0.5) * 0.09 * Math.min(1, i / 3); w *= 0.5; c.setRGB(0.75, 0.95, 1); }
      else if (k === 'pixel') w *= i % 4 < 2 ? 1.7 : 0; else if (k === 'treno') { w *= i % 13 === 12 ? 0.12 : 1.3; if (i % 13 > 1 && i % 13 < 11 && i % 2) c.setRGB(1.5, 1.05, 0.5); else c.setRGB(0.3, 0.34, 0.5); } else if (k === 'spettro') { w *= 1.35; c.setHSL((i / N * 0.85 + t * 0.5) % 1, 1, 0.55); }
      const b = f * f * 1.1; for (let s = 0; s < 2; s++) { if (s && k !== 'doppia' && k !== 'elica') break; const o = s ? -off : off, j = (s * N + i) * 6; P.set([p[0] + nx * (o + w), p[1] + ny * (o + w), p[2], p[0] + nx * (o - w), p[1] + ny * (o - w), p[2]], j); C.set([c.r * b, c.g * b, c.b * b, c.r * b, c.g * b, c.b * b], j); }
    }
    this.trail.geometry.attributes.position.needsUpdate = this.trail.geometry.attributes.color.needsUpdate = true;
    if (k === 'scintille' || k === 'elica') { const p = at(a); this.spark(p[0], p[1], p[2], (Math.random() - 0.5) * 0.4, Math.random() * 0.4, (Math.random() - 0.5) * 0.4, c, 0.5); }
  }
  joy(k) {
    const C = (h) => new THREE.Color(h), PAL = [C(0x2ef2ff), C(0xff3dcb), C(0xffc94d), C(0xb8ff3c)], rnd = (a, b) => lerp(a, b, Math.random()), S = (...a) => this.spark(...a);
    if (k === 'onda') for (let i = 0; i < 3; i++) this.ring(i, 0, -0.1, 0, PAL[0], 0.3 + i * 0.2, 0.9 + i * 0.3, true);
    else if (k === 'fuochi' || k === 'coppa') for (let b = 0; b < 4; b++) { const x = rnd(-0.5, 0.5), y = rnd(-0.1, 0.4), c = k === 'coppa' ? PAL[2] : PAL[b]; for (let i = 0; i < 55; i++) { const a = rnd(0, 6.28), v = rnd(0.35, 0.6); S(x, y, 0, Math.cos(a) * v, Math.sin(a) * v + 0.3, rnd(-0.3, 0.3), c, rnd(0.7, 1.3)); } }
    else if (k === 'serpe') for (let i = 0; i < 180; i++) { const q = i / 180, a = q * 18, r = 0.1 + q * 0.38; S(Math.cos(a) * r, -0.45 + q * 0.7, Math.sin(a) * r, -Math.sin(a) * 0.4, 0.8, Math.cos(a) * 0.4, PAL[i % 2 ? 3 : 0], 0.6 + q); }
    else if (k === 'acuto') for (let i = 0; i < 4; i++) this.ring(i, 0, 0, 0, PAL[i % 3], 0.2 + i * 0.17, 0.7 + i * 0.25, false);
    else if (k === 'sipario') for (let i = 0; i < 240; i++) S(rnd(-0.75, 0.75), rnd(0.35, 0.75), rnd(-0.2, 0.2), rnd(-0.06, 0.06), rnd(0, 0.35), 0, PAL[i % 4], rnd(1, 1.8));
    else if (k === 'tuono') for (let b = 0; b < 4; b++) { let x = rnd(-0.55, 0.55), y = 0.6; for (let i = 0; i < 40; i++) { S(x, y, 0, 0, 0.05, 0, i % 3 ? C(0xc8f6ff) : PAL[3], rnd(0.4, 0.8)); x += rnd(-0.05, 0.05); y -= 0.027; } }
    else if (k === 'eclissi') { for (let i = 0; i < 3; i++) this.ring(i, 0, 0, 0, i % 2 ? PAL[2] : C(0xffffff), 0.34 + i * 0.05, 1.8 + i * 0.3, false); for (let i = 0; i < 200; i++) { const a = i / 200 * 6.283; S(Math.cos(a) * 0.35, Math.sin(a) * 0.35, 0, Math.cos(a) * rnd(0.05, 0.45), Math.sin(a) * rnd(0.05, 0.45) + 0.2, 0, i % 2 ? PAL[2] : C(0xffffff), rnd(0.9, 1.9)); } }
  }
}
