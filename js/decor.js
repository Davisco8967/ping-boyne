// Serpentara Smash — gli arredi del tetto di casa. Oggetti bassi e leggeri,
// messi fuori dalla zona di gioco e uguali sui due lati del tavolo: chi ospita e
// chi è ospite vedono la stessa cosa. Ogni arredo è fuso in pochi pezzi per
// materiale, quindi costa poco anche sui telefoni.

import * as THREE from './vendor/three.module.min.js';

import { DECOR, SLOTS } from './items.js';
export { DECOR, SLOTS };
export const decorById = (id) => DECOR.find((d) => d.id === id);
export const cleanDecor = (s) => one([...new Set(String(s || '').split(','))].filter((id) => decorById(id)));
// un pavimento, un colore delle luci e un cielo soltanto: vale l'ultimo
export const one = (L) => L.filter((id, i) => { const s = decorById(id).slot; return !s || !L.slice(i + 1).some((k) => decorById(k).slot === s); });
// che cosa cambia del campo: numero del pavimento e del cielo (vedi render.js), colori delle luci
export const FLOORS = ['', 'pavlegno', 'pavprato', 'pavscacchi', 'pavesagoni', 'pavacqua', 'pavstelle'], SKIES = ['', 'cielostelle', 'cieloluna', 'cieloaurora', 'cieloneve', 'cielofuochi'];
export const roofStyle = (L) => { const n = L.map(decorById).find((d) => d.slot === 'neon'); return { floor: Math.max(0, FLOORS.findIndex((k) => k && L.includes(k))), sky: Math.max(0, SKIES.findIndex((k) => k && L.includes(k))), col: n ? n.col : null, rainbow: !!(n && n.rainbow) }; };

const col = (c, k) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k) });
const std = (c, r = 0.7, m = 0.2) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
const lit = (c, e) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7, metalness: 0, emissive: c, emissiveIntensity: e });
let M = null;
const mats = () => M || (M = { metal: std(0x262340, 0.4, 0.8), dark: std(0x141128, 0.7, 0.2), wood: std(0x4a2f20, 0.85, 0), pot: std(0x7a3a24, 0.8, 0), leaf: std(0x2c7a4b, 0.8, 0), leaf2: std(0x3f8f5a, 0.8, 0), cloth: std(0x43306e, 0.9, 0), cloth2: std(0x1f5a72, 0.9, 0), warm: col(0xffc27a, 2.2), red: col(0xff3d3d, 2.4), cyan: col(0x2ef2ff, 1.7), mag: col(0xff3dcb, 1.7), lemon: col(0xffe14d, 0.9), rim: std(0xe8557a, 0.5, 0), fir: std(0x14603c, 0.85, 0), glass: new THREE.MeshStandardMaterial({ color: 0x8fb8ff, roughness: 0.1, metalness: 0.1, transparent: true, opacity: 0.16, depthWrite: false }), cat: lit(0x6a6290, 0.10), cat2: lit(0xd98a45, 0.14), box: lit(0x2c2466, 0.22), white: lit(0xdfe4f2, 0.05), felt: std(0x0f5a34, 0.9, 0), solar: std(0x0c1f4a, 0.25, 0.5), green: col(0x3dff8a, 1.6), gold: col(0xffc53d, 1.9) });

// raccoglie forme e le fonde per materiale
class Kit {
  constructor() { this.b = {}; }
  add(mat, geo, x, y, z, ry = 0, sx = 1, sy = 1, sz = 1, rx = 0, rz = 0) {
    const g = geo.index ? geo.toNonIndexed() : geo; g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz)));
    (this.b[mat] || (this.b[mat] = [])).push(g); return this;
  }
  box(mat, w, h, d, x, y, z, ry = 0, rx = 0, rz = 0) { return this.add(mat, new THREE.BoxGeometry(w, h, d), x, y, z, ry, 1, 1, 1, rx, rz); }
  cyl(mat, a, b, h, x, y, z, n = 10) { return this.add(mat, new THREE.CylinderGeometry(a, b, h, n), x, y, z); }
  build(group) {
    for (const [k, L] of Object.entries(this.b)) {
      const n = L.reduce((a, g) => a + g.attributes.position.count, 0), P = new Float32Array(n * 3), N = new Float32Array(n * 3); let o = 0;
      for (const g of L) { P.set(g.attributes.position.array, o); N.set(g.attributes.normal.array, o); o += g.attributes.position.count * 3; g.dispose(); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
      const m = new THREE.Mesh(g, mats()[k]); m.userData.noRefl = !['warm', 'cyan', 'mag', 'green', 'gold'].includes(k); if (k === 'glass') m.renderOrder = 6; group.add(m);
    }
  }
}

// F: altezza del pavimento. who: nome sull'insegna. pal: palazzo di casa.
export function buildDecor(list, { F, who = '', pal = null, zona = 'S2' }) {
  const g = new THREE.Group(), k = new Kit(), anim = [], has = new Set(list); g.userData.decor = true;
  const both = (f) => { f(1); f(-1); };                    // s = lato del tavolo
  if (has.has('luci')) {
    const pts = [], bulbs = [], wire = (a, b, sag, n) => { let p = null; for (let i = 0; i <= n; i++) { const t = i / n, q = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t]; if (p) pts.push(...p, ...q); if (i && i < n && i % 2) bulbs.push(q); p = q; } };
    both((s) => { for (const z of [10, 7.2, 4.4]) wire([-7.5, F + 5.6, s * z], [7.5, F + 5.6, s * z], 0.95, 26); });
    for (const x of [-7.5, 7.5]) wire([x, F + 5.6, -10], [x, F + 5.6, 10], 0.8, 30);
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); const l = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0x2a2440 })); l.userData.noRefl = true; g.add(l);
    const im = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.055, 1), mats().warm, bulbs.length), m4 = new THREE.Matrix4(); bulbs.forEach((q, i) => im.setMatrixAt(i, m4.makeTranslation(q[0], q[1] - 0.08, q[2]))); im.frustumCulled = false; g.add(im);
  }
  if (has.has('piante')) {
    const pot = (x, z, r) => { k.cyl('pot', r, r * 0.76, r * 1.5, x, F + r * 0.75, z, 12); return F + r * 1.5; };
    both((s) => { for (const x of [-7.35, 7.35]) {
      let y = pot(x, s * 8.4, 0.34); k.cyl('wood', 0.035, 0.045, 0.9, x, y + 0.4, s * 8.4, 6); for (const [dx, dy, dz, r] of [[0, 1.05, 0, 0.42], [0.2, 0.86, 0.14, 0.3], [-0.2, 0.9, -0.12, 0.31]]) k.add('leaf', new THREE.IcosahedronGeometry(r, 1), x + dx, y + dy, s * 8.4 + dz);
      for (let i = 0; i < 6; i++) k.add('lemon', new THREE.IcosahedronGeometry(0.05, 0), x + Math.cos(i * 1.05) * 0.4, y + 0.95 + Math.sin(i * 2.1) * 0.22, s * 8.4 + Math.sin(i * 1.05) * 0.4);
      y = pot(x, s * 6.9, 0.28); for (let i = 0; i < 9; i++) k.add('leaf2', new THREE.ConeGeometry(0.055, 0.75, 4), x + Math.cos(i * 0.7) * 0.15, y + 0.26, s * 6.9 + Math.sin(i * 0.7) * 0.15, 0, 1, 1, 1, Math.sin(i * 0.7) * 0.65, -Math.cos(i * 0.7) * 0.65);
      k.box('pot', 0.4, 0.32, 1.7, x, F + 0.16, s * 4.9); for (let i = 0; i < 7; i++) k.add(i % 2 ? 'leaf' : 'leaf2', new THREE.IcosahedronGeometry(0.17 + (i % 3) * 0.03, 0), x + (i % 2 ? 0.05 : -0.05), F + 0.42, s * 4.9 - 0.7 + i * 0.23);
    } });
  }
  if (has.has('salotto')) both((s) => {
    const z = s * 9.3; for (const x of [-4.4, 4.4]) {
      k.box('wood', 2, 0.22, 0.85, x, F + 0.13, z); k.box('wood', 2, 0.5, 0.12, x, F + 0.5, z + s * 0.42); for (const dx of [-0.5, 0.5]) { k.box('cloth', 0.94, 0.16, 0.8, x + dx, F + 0.32, z); k.box(dx > 0 ? 'cloth2' : 'cloth', 0.86, 0.36, 0.14, x + dx, F + 0.58, z + s * 0.3); }
    }
    const tz = s * 8.3; for (const x of [-4.4, 4.4]) { k.box('wood', 0.9, 0.06, 0.5, x, F + 0.36, tz); for (const dx of [-0.36, 0.36]) k.box('metal', 0.05, 0.34, 0.42, x + dx, F + 0.17, tz); k.cyl('warm', 0.07, 0.07, 0.16, x, F + 0.48, tz, 8); }
  });
  if (has.has('antenne')) both((s) => { for (const [x, z, h] of [[-7.8, 9.2, 5.4], [7.8, 7.8, 6.6]]) {
    k.cyl('metal', 0.035, 0.045, h, x, F + h / 2, s * z, 6); for (const [y, w] of [[h - 0.3, 1.1], [h - 0.55, 1.35], [h - 0.8, 1.6]]) k.box('metal', 0.03, 0.03, w, x, F + y, s * z); k.box('metal', 1.1, 0.03, 0.03, x, F + h - 0.55, s * z); k.cyl('red', 0.06, 0.06, 0.1, x, F + h + 0.05, s * z, 8);
    k.add('dark', new THREE.SphereGeometry(0.36, 14, 6, 0, 7, 0, 1), x - Math.sign(x) * 0.1, F + h * 0.62, s * z, 0, 1, 0.55, 1, 0.9 * s, 0.5);
  } });
  if (has.has('piscina')) both((s) => {
    const x = -s * 6.05, z = s * 6.4; for (let i = 0; i < 3; i++) k.add(i === 1 ? 'cloth2' : 'rim', new THREE.TorusGeometry(1.02, 0.12, 8, 28), x, F + 0.13 + i * 0.2, z, 0, 1, 1, 1, Math.PI / 2);
    const w = new THREE.Mesh(new THREE.CircleGeometry(1, 30), new THREE.ShaderMaterial({ uniforms: { t: { value: 0 } }, vertexShader: 'varying vec2 v; void main(){ v = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'precision highp float; uniform float t; varying vec2 v; void main(){ float a = sin(v.x * 7. + t * .9) + sin(v.y * 8. - t * .7) + sin((v.x + v.y) * 6. + t * .5); float k = smoothstep(1.1, 2.4, a); gl_FragColor = vec4(mix(vec3(.01, .10, .20), vec3(.10, .75, .95), k * .7 + .12), 1.); }' }));
    w.rotation.x = -Math.PI / 2; w.position.set(x, F + 0.48, z); w.userData.noRefl = true; g.add(w); anim.push((t) => { w.material.uniforms.t.value = t; });
  });
  if (has.has('impianto')) {
    const ring = new THREE.MeshBasicMaterial({ color: 0x8a5cff }), L = [];
    both((s) => { for (const x of [-3, 3]) { const z = s * 9.7; k.box('dark', 0.85, 1.9, 0.7, x, F + 0.95, z); for (const [y, r] of [[0.5, 0.31], [1.2, 0.25], [1.65, 0.12]]) { k.cyl('metal', r, r, 0.03, x, F + y, z - s * 0.36, 18); const q = new THREE.TorusGeometry(r, 0.02, 6, 26); q.translate(x, F + y, z - s * 0.385); L.push(q.toNonIndexed()); } } });
    // i dischi delle casse vanno in verticale: si disegnano come anelli luminosi
    const n = L.reduce((a, q) => a + q.attributes.position.count, 0), P = new Float32Array(n * 3); let o = 0; for (const q of L) { P.set(q.attributes.position.array, o); o += q.attributes.position.count * 3; }
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(P, 3)); const rm = new THREE.Mesh(rg, ring); g.add(rm); anim.push((t) => { ring.color.setRGB(0.54, 0.36, 1).multiplyScalar(1.5 + 0.5 * Math.sin(t * 2.4)); });
  }
  if (has.has('bandiere')) {
    const c = zona === 'S1' ? [[1, 0.24, 0.8], [0.54, 0.36, 1]] : [[0.18, 0.95, 1], [0.54, 0.36, 1]], mt = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { t: { value: 0 }, a: { value: new THREE.Vector3(...c[0]) }, b: { value: new THREE.Vector3(...c[1]) } },
      vertexShader: 'uniform float t; varying vec2 v; varying float s; void main(){ v = uv; vec3 p = position; float w = sin(uv.x * 7. - t * 2.6 + modelMatrix[3].z) * .13 * uv.x; p.z += w; s = cos(uv.x * 7. - t * 2.6 + modelMatrix[3].z); gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.); }',
      fragmentShader: 'precision highp float; uniform vec3 a, b; varying vec2 v; varying float s; void main(){ vec3 c = mix(a, b, smoothstep(.48, .52, v.y)); float e = step(.94, v.y) + step(v.y, .06); gl_FragColor = vec4(c * (.42 + .14 * s) + e * .25, 1.); }' });
    both((s) => { for (const x of [-7.85, 7.85]) { k.cyl('metal', 0.03, 0.04, 6.4, x, F + 3.2, s * 3.4, 6); const m = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.1, 14, 1).translate(0.95, 0, 0), mt); m.position.set(x, F + 5.7, s * 3.4); m.rotation.y = x < 0 ? -Math.PI / 2 : Math.PI / 2; m.rotation.y += 0.25 * s; m.userData.noRefl = true; g.add(m); } });
    anim.push((t) => { mt.uniforms.t.value = t; });
  }
  if (has.has('insegna') && who) {
    const c = document.createElement('canvas'); c.width = 1024; c.height = 176; const x = c.getContext('2d'), txt = ('CASA ' + who).toUpperCase(); let px = 118; x.textAlign = 'center'; x.textBaseline = 'middle'; const f = () => { x.font = `900 ${px}px Orbitron, 'Chakra Petch', system-ui, sans-serif`; }; f(); while (px > 30 && x.measureText(txt).width > 960) { px -= 3; f(); }
    const cl = zona === 'S1' ? '#ff3dcb' : '#2ef2ff'; x.shadowColor = cl; x.shadowBlur = 14; x.lineWidth = 5; x.lineJoin = 'round'; x.strokeStyle = cl; x.strokeText(txt, 512, 90); x.shadowBlur = 0; x.fillStyle = '#fff'; x.fillText(txt, 512, 90);
    const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; const mt = new THREE.MeshBasicMaterial({ map: tx, transparent: true, depthWrite: false, fog: false, color: new THREE.Color(0.6, 0.6, 0.6) });
    both((s) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(6.2, 1.066), mt); m.position.set(0, F + 3.95, -s * 10.4); if (s < 0) m.rotation.y = Math.PI; m.userData.noRefl = true; g.add(m); for (const dx of [-3.2, 3.2]) k.box('metal', 0.06, 1.5, 0.06, dx, F + 3.9, -s * 10.5); });
  }
  if (has.has('fari')) {
    const mt = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { c: { value: new THREE.Vector3(...(zona === 'S1' ? [1, 0.3, 0.8] : [0.25, 0.8, 1])) } }, vertexShader: 'varying float h; varying vec3 n, e; void main(){ h = uv.y; vec4 p = modelViewMatrix * vec4(position, 1.); n = normalize(normalMatrix * normal); e = normalize(-p.xyz); gl_Position = projectionMatrix * p; }',
      fragmentShader: 'precision highp float; uniform vec3 c; varying float h; varying vec3 n, e; void main(){ float f = abs(dot(normalize(n), normalize(e))); gl_FragColor = vec4(c * (1. - h) * f * f * .16, 1.); }' });
    both((s) => { for (const x of [-7.6, 7.6]) { const q = new THREE.CylinderGeometry(1.7, 0.16, 34, 20, 1, true); q.translate(0, 17, 0); const m = new THREE.Mesh(q, mt), z = s * 9.9; m.position.set(x, F + 0.35, z); m.userData.noRefl = true; m.frustumCulled = false; g.add(m); k.cyl('dark', 0.24, 0.3, 0.36, x, F + 0.18, z, 12); const ph = x + s * 2; anim.push((t) => { m.rotation.set(0.32 * Math.sin(t * 0.21 + ph) - s * 0.12, 0, 0.3 * Math.cos(t * 0.17 + ph)); }); } });
  }
  if (has.has('ologramma')) {
    const n = Math.max(3, Math.min(16, pal ? pal.piani : 8)), H = 0.4 + n * 0.115, P = []; const sq = (y, r) => { const c = [[-r, -r * 0.6], [r, -r * 0.6], [r, r * 0.6], [-r, r * 0.6]]; for (let i = 0; i < 4; i++) P.push(c[i][0], y, c[i][1], c[(i + 1) % 4][0], y, c[(i + 1) % 4][1]); return c; };
    for (let i = 0; i <= n; i++) sq(i / n * H, 0.42); for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) P.push(a * 0.42, 0, b * 0.252, a * 0.42, H, b * 0.252); for (let i = -2; i <= 2; i++) for (const b of [-1, 1]) P.push(i * 0.14, 0, b * 0.252, i * 0.14, H, b * 0.252);
    const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); const mt = new THREE.LineBasicMaterial({ color: new THREE.Color(zona === 'S1' ? 0xff3dcb : 0x2ef2ff).multiplyScalar(1.3), transparent: true, opacity: 0.85 });
    both((s) => { const x = s * 6.2, z = s * 6.6; k.cyl('dark', 0.55, 0.65, 0.35, x, F + 0.18, z, 18); k.cyl('cyan', 0.5, 0.5, 0.03, x, F + 0.37, z, 18); const m = new THREE.LineSegments(q, mt); m.position.set(x, F + 0.75, z); m.userData.noRefl = true; g.add(m); anim.push((t) => { m.rotation.y = t * 0.35 * s; m.position.y = F + 0.75 + 0.04 * Math.sin(t * 0.9); }); });
  }
  // ---- oggetti lungo i lati: [x, z] vale per chi gioca vicino, girato di 180 gradi per l'altro
  const side = (f) => both((s) => f((mat, geo, x, y, z, ry = 0, sx = 1, sy = 1, sz = 1, rx = 0, rz = 0) => {
    // si costruisce sempre dal lato +x e poi si gira tutto attorno al centro
    const q = geo.index ? geo.toNonIndexed() : geo; q.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, F + y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz))); if (s < 0) q.rotateY(Math.PI); (k.b[mat] || (k.b[mat] = [])).push(q);
  }, s));
  const Box = (w, h, d) => new THREE.BoxGeometry(w, h, d), Cyl = (a, b, h, n = 10) => new THREE.CylinderGeometry(a, b, h, n), Ico = (r, d = 1) => new THREE.IcosahedronGeometry(r, d);
  // pannello luminoso con il suo disegno: ry = verso dove guarda dal lato +x
  const face = (w, h, mt, x, y, z, ry, s) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mt); m.position.set(x * s, F + y, z * s); m.rotation.y = ry + (s < 0 ? Math.PI : 0); g.add(m); return m; };
  const screenMat = (frag, u = {}) => new THREE.ShaderMaterial({ uniforms: { t: { value: 0 }, ...u }, vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'precision highp float; uniform float t; varying vec2 v; float h1(float n){ return fract(sin(n) * 43758.5453); }' + frag });
  if (has.has('albero')) side((add) => {
    const x = 5.4, z = 4.6; add('pot', Cyl(0.26, 0.2, 0.36, 12), x, 0.18, z); add('wood', Cyl(0.06, 0.07, 0.3, 8), x, 0.48, z);
    for (let i = 0; i < 4; i++) { const r = 0.82 - i * 0.18; add('fir', new THREE.ConeGeometry(r, 0.86, 12, 1), x, 0.98 + i * 0.44, z); }
    for (let i = 0; i < 34; i++) { const u = i / 34, a = i * 2.4, r = 0.80 - u * 0.68; add(['cyan', 'mag', 'gold', 'green'][i % 4], Ico(0.042, 0), x + Math.cos(a) * r, 0.68 + u * 1.86, z + Math.sin(a) * r); }
    add('gold', new THREE.OctahedronGeometry(0.13, 0), x, 2.78, z, 0, 0.8, 1.2, 0.4);
  });
  if (has.has('pannelli')) side((add) => { for (const x of [-1.3, 0, 1.3]) { add('solar', Box(1.2, 0.05, 0.8), x, 0.46, 9.7, 0, 1, 1, 1, -0.5); add('metal', Box(0.05, 0.5, 0.05), x, 0.22, 10); add('metal', Box(0.05, 0.22, 0.05), x, 0.11, 9.42); for (let i = 0; i < 4; i++) add('cyan', Box(0.008, 0.012, 0.74), x - 0.45 + i * 0.3, 0.488, 9.69, 0, 1, 1, 1, -0.5); } });
  if (has.has('telescopio')) side((add) => {
    const x = 4.8, z = 6.5; for (let i = 0; i < 3; i++) { const a = i * 2.094 + 0.5; add('wood', Cyl(0.022, 0.028, 1.25, 6), x + Math.cos(a) * 0.24, 0.58, z + Math.sin(a) * 0.24, 0, 1, 1, 1, -Math.sin(a) * 0.38, Math.cos(a) * 0.38); }
    add('metal', Ico(0.075), x, 1.18, z); add('white', Cyl(0.105, 0.085, 1.05, 16), x - 0.1, 1.42, z + 0.05, 0.6, 1, 1, 1, 1.05); add('mag', Cyl(0.11, 0.11, 0.03, 16), x + 0.17, 1.66, z + 0.44, 0.6, 1, 1, 1, 1.05); add('dark', Cyl(0.04, 0.04, 0.2, 10), x - 0.38, 1.17, z - 0.36, 0.6, 1, 1, 1, 1.05);
  });
  if (has.has('sdraio')) side((add) => {
    const z0 = -8.45, x0 = 6.05; for (const dz of [-0.5, 0.5]) { const z = z0 + dz; add('white', Box(1.05, 0.05, 0.56), x0, 0.3, z); add('white', Box(0.62, 0.05, 0.56), x0 + 0.75, 0.48, z, 0, 1, 1, 1, 0, 0.62); add('cloth2', Box(1, 0.06, 0.5), x0, 0.35, z); add('cloth2', Box(0.6, 0.06, 0.5), x0 + 0.73, 0.53, z, 0, 1, 1, 1, 0, 0.62); for (const dx of [-0.42, 0.42]) add('metal', Box(0.04, 0.28, 0.5), x0 + dx, 0.14, z); }
    add('metal', Cyl(0.03, 0.03, 2.5, 8), x0 + 0.25, 1.25, z0); add('cloth', new THREE.ConeGeometry(1.25, 0.42, 8, 1), x0 + 0.25, 2.45, z0); add('rim', new THREE.TorusGeometry(1.2, 0.025, 6, 24), x0 + 0.25, 2.26, z0, 0, 1, 1, 1, Math.PI / 2); add('metal', Cyl(0.2, 0.24, 0.08, 14), x0 + 0.25, 0.04, z0);
  });
  if (has.has('braciere')) {
    const fire = screenMat(`float ns(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); float a = h1(dot(i, vec2(1., 57.))), b = h1(dot(i + vec2(1., 0.), vec2(1., 57.))), c = h1(dot(i + vec2(0., 1.), vec2(1., 57.))), d = h1(dot(i + 1., vec2(1., 57.))); return mix(mix(a, b, f.x), mix(c, d, f.x), f.y); }
      void main(){ vec2 p = vec2(v.x * 2. - 1., v.y); float n = ns(vec2(p.x * 2.6, p.y * 2.6 - t * 1.9)) * .65 + ns(vec2(p.x * 5.5, p.y * 5. - t * 3.1)) * .35; float w = (1. - p.y) * .72 + .02, f = clamp((w - abs(p.x + (n - .5) * .5 * p.y)) / .4, 0., 1.) * smoothstep(1., .15, p.y + (n - .5) * .7); f *= smoothstep(0., .06, p.y);
        vec3 c = mix(vec3(1.5, .22, .02), vec3(2.1, 1.2, .3), f) * f; vec2 g = vec2(p.x * 5., p.y * 5. - t * 1.3); float s = step(.93, h1(dot(floor(g), vec2(7., 131.)))) * smoothstep(.2, 0., length(fract(g) - .5)) * (1. - p.y); gl_FragColor = vec4(c + vec3(1.6, .7, .2) * s, 1.); }`);
    fire.transparent = true; fire.depthWrite = false; fire.blending = THREE.AdditiveBlending; fire.side = THREE.DoubleSide;
    side((add, s) => { const x = 5.6, z = 0; add('metal', Cyl(0.44, 0.3, 0.34, 16), x, 0.2, z); add('warm', Cyl(0.38, 0.38, 0.02, 16), x, 0.375, z); for (let i = 0; i < 5; i++) add('dark', Cyl(0.04, 0.04, 0.5, 6), x, 0.42, z, i * 1.256, 1, 1, 1, 0, 1.25);
      add('wood', Box(0.34, 0.08, 1.2), 7.2, 0.4, z); for (const dz of [-0.48, 0.48]) add('wood', Box(0.3, 0.38, 0.07), 7.2, 0.19, z + dz); for (const r of [0, Math.PI / 2]) face(0.85, 1.25, fire, x, 1.0, z, r + 0.4, s).renderOrder = 7; }); anim.push((t) => { fire.uniforms.t.value = t % 600; });
  }
  if (has.has('calcetto')) side((add) => {
    const x = 5.4, z = -4.3; add('wood', Box(0.78, 0.3, 1.36), x, 0.78, z); add('felt', Box(0.66, 0.02, 1.2), x, 0.94, z); for (const [a, b] of [[-0.31, -0.58], [0.31, -0.58], [-0.31, 0.58], [0.31, 0.58]]) add('metal', Box(0.07, 0.66, 0.07), x + a, 0.33, z + b);
    for (const dx of [-0.37, 0.37]) add('wood', Box(0.04, 0.1, 1.36), x + dx, 0.98, z); for (const dz of [-0.66, 0.66]) add('wood', Box(0.78, 0.1, 0.04), x, 0.98, z + dz); add('white', Box(0.64, 0.005, 0.02), x, 0.955, z);
    for (let i = 0; i < 6; i++) { const q = z - 0.5 + i * 0.2, m = i % 2 ? 'mag' : 'cyan'; add('metal', Cyl(0.011, 0.011, 1.3, 6), x + (i % 2 ? 0.14 : -0.14), 1.0, q, 0, 1, 1, 1, 0, Math.PI / 2); add('dark', Cyl(0.024, 0.024, 0.13, 8), x + (i % 2 ? 0.8 : -0.8), 1.0, q, 0, 1, 1, 1, 0, Math.PI / 2); for (const dx of [-0.18, 0, 0.18]) add(m, Box(0.045, 0.12, 0.03), x + dx, 0.985, q); }
  });
  if (has.has('distributore')) {
    const c = document.createElement('canvas'); c.width = 256; c.height = 448; const q = c.getContext('2d'); q.fillStyle = '#0b0a24'; q.fillRect(0, 0, 256, 448); const cl = zona === 'S1' ? '#ff3dcb' : '#2ef2ff'; q.fillStyle = cl; q.fillRect(0, 0, 256, 74); q.fillStyle = '#0a0620'; q.font = "900 27px Orbitron, 'Chakra Petch', system-ui, sans-serif"; q.textAlign = 'center'; q.textBaseline = 'middle'; q.fillText('SERPENTARA', 128, 28, 236); q.font = "700 20px 'Chakra Petch', system-ui, sans-serif"; q.fillText('BIBITE FREDDE', 128, 55, 230);
    const P = ['#ff3d5a', '#ffc53d', '#3dffa0', '#2ef2ff', '#b98aff', '#ff8a3d']; for (let r = 0; r < 4; r++) { q.fillStyle = '#1b1747'; q.fillRect(14, 160 + r * 72, 178, 5); for (let i = 0; i < 6; i++) { const x = 18 + i * 29, y = 106 + r * 72; q.fillStyle = P[(i + r * 2) % 6]; q.fillRect(x, y, 21, 52); q.fillStyle = 'rgba(255,255,255,.55)'; q.fillRect(x + 3, y, 4, 52); q.fillStyle = '#d8dcf0'; q.fillRect(x + 2, y - 4, 17, 4); } } q.fillStyle = '#15123a'; q.fillRect(202, 96, 44, 190); q.fillStyle = '#7dffb0'; q.fillRect(208, 104, 32, 18); q.fillStyle = '#4a4390'; for (let i = 0; i < 12; i++) q.fillRect(208 + (i % 3) * 11, 134 + (i >> 2) * 14, 8, 9); q.fillStyle = '#05040f'; q.fillRect(16, 400, 170, 34);
    const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; const mt = new THREE.MeshBasicMaterial({ map: tx, color: new THREE.Color(0.95, 0.95, 0.95) });
    side((add, s) => { add('box', Box(1, 1.86, 0.74), 6.35, 0.95, -9.86); add('metal', Box(1.04, 0.05, 0.78), 6.35, 1.9, -9.86); face(0.94, 1.65, mt, 6.35, 1.0, -9.484, 0, s); });
  }
  if (has.has('cabinato')) {
    // la demo che gira da sola: due racchette, una pallina e i punti
    const pong = screenMat(`float bx(vec2 p, vec2 c, vec2 s){ vec2 d = abs(p - c) - s; return step(max(d.x, d.y), 0.); } float tri(float x){ return abs(fract(x) * 2. - 1.); }
      void main(){ vec2 p = v; float b = .12 + .76 * tri(t * .23), y = .15 + .62 * tri(t * .37 + .3), c = bx(p, vec2(b, y), vec2(.022, .026)); c += bx(p, vec2(.07, clamp(mix(y, .5, smoothstep(.1, .8, b)), .18, .76)), vec2(.018, .1)) + bx(p, vec2(.93, clamp(mix(.5, y, smoothstep(.2, .9, b)), .18, .76)), vec2(.018, .1)); c += step(abs(p.x - .5), .006) * step(.5, fract(p.y * 9.)) * .5 + step(abs(p.y - .87), .006) * .6;
        vec3 k = mix(vec3(.18, .95, 1.), vec3(1., .24, .8), p.x); gl_FragColor = vec4(k * c * 1.5 + vec3(.015, .02, .07) + .02 * sin(p.y * 220.), 1.); }`);
    side((add, s) => { const x = 7.42, z = 3.66; add('box', Box(0.72, 0.95, 0.68), x, 0.48, z); add('box', Box(0.42, 0.95, 0.68), x + 0.15, 1.38, z); add('box', Box(0.62, 0.2, 0.68), x + 0.02, 1.9, z); add('mag', Box(0.012, 0.13, 0.6), x - 0.3, 1.9, z); add('metal', Box(0.34, 0.05, 0.68), x - 0.24, 0.98, z, 0, 1, 1, 1, 0, 0.2); for (const [dz, m] of [[-0.18, 'red'], [-0.08, 'cyan'], [0.2, 'gold']]) add(m, Cyl(0.026, 0.026, 0.03, 8), x - 0.28, 1.015, z + dz); add('red', Ico(0.035), x - 0.24, 1.12, z + 0.09); for (const dz of [-0.355, 0.355]) add('cyan', Box(0.5, 0.012, 0.012), x, 0.96, z + dz); face(0.56, 0.52, pong, x - 0.075, 1.42, z, -Math.PI / 2, s); }); anim.push((t) => { pong.uniforms.t.value = t % 600; });
  }
  if (has.has('gatti')) {
    const tail = new THREE.TorusGeometry(0.17, 0.022, 6, 12, 2.4), eyes = new THREE.MeshBasicMaterial({ color: 0xb8ff3c }), eg = new THREE.SphereGeometry(0.013, 6, 5); eyes.color.multiplyScalar(1.6);
    side((add, s) => {
      let x = 6.24, z = 2.95; const H = 0.485; const cat = add; add = (m, q, X, Y, Z, ...r) => cat(m, q, X, Y + H, Z, ...r);                                        // seduto, guarda il campo
      add('cat', Ico(0.15, 2), x, 0.16, z, 0, 0.95, 1, 1.05); add('cat', Ico(0.12, 2), x - 0.04, 0.32, z, 0, 0.9, 1.25, 0.9); add('cat', Ico(0.095, 2), x - 0.08, 0.5, z); for (const dz of [-0.05, 0.05]) { add('cat', new THREE.ConeGeometry(0.034, 0.08, 4), x - 0.08, 0.595, z + dz); add('cat', Cyl(0.024, 0.028, 0.24, 6), x - 0.12, 0.12, z + dz * 1.2); }
      for (const dz of [-0.036, 0.036]) { const e = new THREE.Mesh(eg, eyes); e.position.set(s * (x - 0.168), F + H + 0.52, s * (z + dz)); g.add(e); }
      const T = new THREE.Mesh(tail, mats().cat); T.position.set(s * (x + 0.12), F + H + 0.2, s * z); T.userData.noRefl = true; g.add(T); anim.push((t) => { T.rotation.set(0, (s < 0 ? Math.PI : 0) + 0.35 * Math.sin(t * 0.9 + s), 0.5 + 0.12 * Math.sin(t * 1.7 + s)); });
      x = 6.3; z = -1.6;                                          // acciambellato
      add('cat2', new THREE.TorusGeometry(0.14, 0.085, 10, 18), x, 0.09, z, 0, 1, 1, 1.1, Math.PI / 2); add('cat2', Ico(0.1, 2), x - 0.04, 0.11, z); add('cat2', Ico(0.075, 2), x - 0.15, 0.16, z + 0.07); for (const dz of [0.03, 0.11]) add('cat2', new THREE.ConeGeometry(0.026, 0.055, 4), x - 0.14, 0.235, z + dz);
    });
  }
  if (has.has('serra')) side((add) => {
    const x = 5.6, z = 8; add('dark', Box(1.75, 0.3, 0.9), x, 0.15, z); add('glass', Box(1.7, 1.15, 0.85), x, 0.88, z); add('glass', new THREE.CylinderGeometry(0.02, 0.6, 0.36, 4, 1), x, 1.63, z, Math.PI / 4, 2, 1, 1); for (const dx of [-0.85, 0.85]) for (const dz of [-0.42, 0.42]) add('metal', Box(0.035, 1.18, 0.035), x + dx, 0.88, z + dz); for (const dz of [-0.42, 0.42]) add('metal', Box(1.72, 0.035, 0.035), x, 1.46, z + dz); for (const dx of [-0.85, 0.85]) add('metal', Box(0.035, 0.035, 0.86), x + dx, 1.46, z);
    for (const dz of [-0.2, 0.2]) add('mag', Box(1.5, 0.025, 0.05), x, 1.38, z + dz); for (let i = 0; i < 18; i++) add(i % 3 ? 'leaf2' : 'leaf', Ico(0.1 + (i % 4) * 0.022, 0), x - 0.7 + (i % 9) * 0.175, 0.42 + (i % 3) * 0.05, z + (i < 9 ? -0.2 : 0.2), i, 1, 1.4, 1); for (let i = 0; i < 6; i++) add('red', Ico(0.034, 0), x - 0.6 + i * 0.24, 0.56, z + (i % 2 ? 0.12 : -0.12));
  });
  if (has.has('schermo')) {
    const bars = screenMat(`uniform vec3 a, b; float ns(float x){ float i = floor(x), f = fract(x); return mix(h1(i), h1(i + 1.), f * f * (3. - 2. * f)); }
      void main(){ float n = 28., i = floor(v.x * n), f = fract(v.x * n), h = .12 + .74 * ns(i * .33 + t * .55) * (.55 + .45 * ns(t * 1.3 + i * 1.7)), r = floor(v.y * 16.) / 16., on = step(r, h) * step(.14, f) * step(f, .86) * step(.18, fract(v.y * 16.)); vec3 c = mix(b, a, v.y) * on * (.35 + .55 * v.y); c += mix(a, b, v.x) * step(abs(r - h), .035) * step(.14, f) * step(f, .86) * .5; gl_FragColor = vec4(c + vec3(.008, .006, .03), 1.); }`, { a: { value: new THREE.Color(0xff3dcb) }, b: { value: new THREE.Color(0x2ef2ff) } });
    side((add, s) => { add('dark', Box(0.14, 1.9, 4.5), 8.08, 2.9, 0); for (const dz of [-1.9, 1.9]) add('metal', Cyl(0.06, 0.07, 2.1, 8), 8.08, 1.0, dz); face(4.3, 1.7, bars, 8.0, 2.9, 0, -Math.PI / 2, s); }); anim.push((t) => { bars.uniforms.t.value = t % 3000; });
  }
  if (has.has('droni')) {
    const body = new Kit(), D = new THREE.Group(); body.box('white', 0.24, 0.07, 0.24, 0, 0, 0); for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { body.box('metal', 0.03, 0.02, 0.3, x * 0.13, 0.01, z * 0.13, x * z * Math.PI / 4); body.add('cyan', new THREE.TorusGeometry(0.1, 0.011, 5, 16), x * 0.22, 0.04, z * 0.22, 0, 1, 1, 1, Math.PI / 2); } body.box('cyan', 0.05, 0.03, 0.02, 0, 0, -0.13); body.box('red', 0.04, 0.03, 0.02, 0, 0, 0.13); body.build(D); D.traverse((o) => { o.userData.noRefl = true; });
    for (let i = 0; i < 4; i++) { const m = i ? D.clone() : D; g.add(m); anim.push((t) => { const a = t * 0.16 + i * Math.PI / 2; m.position.set(Math.cos(a) * 7.6, F + 4.1 + 0.35 * Math.sin(t * 0.7 + i * 1.9), Math.sin(a) * 9.6); m.rotation.set(0.1, -a, 0.12 * Math.sin(t * 0.9 + i)); }); }
  }
  if (has.has('laser')) {
    // sei nastri sottili a ventaglio, incrociati: si vedono da ogni parte
    const V = [], U = []; for (let i = 0; i < 6; i++) { const a = (i / 5 - 0.5) * 1.1, ux = Math.sin(a) * 60, uy = Math.cos(a) * 60, w = 0.022; for (const [wx, wy, wz] of [[Math.cos(a) * w, -Math.sin(a) * w, 0], [0, 0, w]]) { const A = [-wx, -wy, -wz], B = [wx, wy, wz], C = [ux + wx, uy + wy, wz], D = [ux - wx, uy - wy, -wz]; V.push(...A, ...B, ...C, ...A, ...C, ...D); U.push(0, 0, 1, 0, 1, 1); } }
    const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(V, 3)); q.setAttribute('h', new THREE.Float32BufferAttribute(U, 1));
    const mt = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { c: { value: new THREE.Color(zona === 'S1' ? 0xff3dcb : 0x2ef2ff) } }, vertexShader: 'attribute float h; varying float k; void main(){ k = h; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'precision highp float; uniform vec3 c; varying float k; void main(){ gl_FragColor = vec4(c * .9 * (1. - k) * (1. - k), 1.); }' });
    both((s) => { for (const x of [-7.9, 7.9]) { const m = new THREE.Mesh(q, mt); m.position.set(x, F + 0.3, s * 10.3); m.frustumCulled = false; m.userData.noRefl = true; g.add(m); k.box('dark', 0.3, 0.26, 0.3, x, F + 0.13, s * 10.3); const w = Math.sign(x) * s; anim.push((t) => { m.rotation.set(-s * (0.35 + 0.18 * Math.sin(t * 0.33 + w)), 0, -Math.sign(x) * (0.25 + 0.3 * Math.sin(t * 0.24))); }); } });
  }
  if (has.has('cieloneve')) {
    // fiocchi tutto attorno, mai dentro il campo: non si confondono con la pallina
    const n = 520, P = new Float32Array(n * 3), R = new Float32Array(n); let e = 5; const rnd = () => (e = (e * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < n; i++) { let x, z; do { x = (rnd() - 0.5) * 44; z = (rnd() - 0.5) * 48; } while (Math.abs(x) < 4.6 && Math.abs(z) < 8); P.set([x, rnd() * 16, z], i * 3); R[i] = rnd(); }
    const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.BufferAttribute(P, 3)); q.setAttribute('r', new THREE.BufferAttribute(R, 1));
    const mt = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { t: { value: 0 }, px: { value: 1 } }, vertexShader: `attribute float r; uniform float t, px; varying float a; void main(){ vec3 p = position; float s = .55 + r * .5; p.y = mod(p.y - t * s, 16.); a = smoothstep(0., 1.2, p.y) * smoothstep(16., 13., p.y) * (.35 + .5 * r); p.x += sin(t * .5 + r * 40.) * .5; p.y += ${(F - 1).toFixed(2)}; vec4 q = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * q; gl_PointSize = clamp((34. + 34. * r) * px / max(-q.z, 2.), 1.6, 9. * px); }`, fragmentShader: 'precision highp float; varying float a; void main(){ float d = length(gl_PointCoord - .5); gl_FragColor = vec4(vec3(.72, .80, 1.) , a * smoothstep(.5, .12, d) * .8); }' });
    const m = new THREE.Points(q, mt); m.frustumCulled = false; m.userData.noRefl = true; m.renderOrder = 5; m.onBeforeRender = (r) => { mt.uniforms.px.value = r.getPixelRatio(); }; g.add(m); anim.push((t) => { mt.uniforms.t.value = t % 3000; });
  }
  k.build(g); g.userData.tick = (t) => { for (const f of anim) f(t); };
  g.userData.free = () => { g.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material && !Object.values(mats()).includes(o.material)) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); } if (o.isInstancedMesh) o.dispose(); }); };
  return g;
}
