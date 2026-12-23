// Serpentara Smash — gli arredi del tetto di casa. Oggetti bassi e leggeri,
// messi fuori dalla zona di gioco e uguali sui due lati del tavolo: chi ospita e
// chi è ospite vedono la stessa cosa. Ogni arredo è fuso in pochi pezzi per
// materiale, quindi costa poco anche sui telefoni.

import * as THREE from './vendor/three.module.min.js';

export const DECOR = [
  { id: 'luci', name: 'Fili di luci', text: 'Lampadine calde tese sopra il campo.', free: true },
  { id: 'piante', name: 'Vasi e piante', text: 'Limoni, agavi e vasi lungo la rete.', price: 120 },
  { id: 'bandiere', name: 'Bandiere', text: 'I colori della tua parte di Serpentara.', price: 180 },
  { id: 'antenne', name: 'Antenne', text: 'Come sui tetti veri, con la lucina rossa in cima.', price: 240 },
  { id: 'salotto', name: 'Salottino', text: 'Divani di pallet, un tavolino e una lampada.', price: 380 },
  { id: 'insegna', name: 'La tua insegna', text: 'Il tuo nome al neon sopra la rete di fondo.', need: ['pal', 5] },
  { id: 'piscina', name: 'Piscinetta', text: 'Gonfiabile, tonda, con l\'acqua che si illumina.', price: 560 },
  { id: 'impianto', name: 'Impianto', text: 'Due colonne di casse con gli anelli che respirano.', price: 950 },
  { id: 'fari', name: 'Fari da concerto', text: 'Quattro fasci di luce che girano piano nel cielo.', need: ['pal', 25] },
  { id: 'ologramma', name: 'Ologramma', text: 'Il tuo palazzo in miniatura, sospeso accanto al campo.', need: ['dif', 10] },
];
export const decorById = (id) => DECOR.find((d) => d.id === id);
export const cleanDecor = (s) => [...new Set(String(s || '').split(','))].filter((id) => decorById(id));

const col = (c, k) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k) });
const std = (c, r = 0.7, m = 0.2) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
let M = null;
const mats = () => M || (M = { metal: std(0x262340, 0.4, 0.8), dark: std(0x141128, 0.7, 0.2), wood: std(0x4a2f20, 0.85, 0), pot: std(0x7a3a24, 0.8, 0), leaf: std(0x2c7a4b, 0.8, 0), leaf2: std(0x3f8f5a, 0.8, 0), cloth: std(0x43306e, 0.9, 0), cloth2: std(0x1f5a72, 0.9, 0), warm: col(0xffc27a, 2.2), red: col(0xff3d3d, 2.4), cyan: col(0x2ef2ff, 1.7), mag: col(0xff3dcb, 1.7), lemon: col(0xffe14d, 0.9), rim: std(0xe8557a, 0.5, 0) });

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
      const m = new THREE.Mesh(g, mats()[k]); m.userData.noRefl = k !== 'warm' && k !== 'cyan' && k !== 'mag'; group.add(m);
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
    const z = s * 9.3; for (const x of [-4.6, 4.6]) {
      k.box('wood', 2, 0.22, 0.85, x, F + 0.13, z); k.box('wood', 2, 0.5, 0.12, x, F + 0.5, z + s * 0.42); for (const dx of [-0.5, 0.5]) { k.box('cloth', 0.94, 0.16, 0.8, x + dx, F + 0.32, z); k.box(dx > 0 ? 'cloth2' : 'cloth', 0.86, 0.36, 0.14, x + dx, F + 0.58, z + s * 0.3); }
    }
    k.box('wood', 0.9, 0.06, 0.55, 2.7, F + 0.36, z); for (const dx of [-0.36, 0.36]) k.box('metal', 0.05, 0.34, 0.45, 2.7 + dx, F + 0.17, z); k.cyl('warm', 0.07, 0.07, 0.16, 2.7, F + 0.48, z, 8);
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
  k.build(g); g.userData.tick = (t) => { for (const f of anim) f(t); };
  g.userData.free = () => { g.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material && !Object.values(mats()).includes(o.material)) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); } if (o.isInstancedMesh) o.dispose(); }); };
  return g;
}
