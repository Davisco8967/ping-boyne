// Serpentara Smash — mappa 3D neon del quartiere (menu principale e carriera).
// Dati della mappa: progetto Serpentara 3D, da OpenStreetMap (ODbL) e TINITALY/1.1
// (INGV, CC BY 4.0); vedi map/CREDITI.txt. Coordinate del .glb: metri, x = est,
// y = quota, z = sud.
// Il .glb ha centinaia di pezzi: qui si uniscono per materiale (una ventina di
// comandi di disegno) e ogni vertice ricorda zona e complesso, così lo shader
// colora Serpentara 1 di magenta, Serpentara 2 di ciano e accende il complesso scelto.

import * as THREE from './vendor/three.module.min.js';
import { GLTFLoader } from './vendor/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from './vendor/addons/libs/meshopt_decoder.module.js';
import { LineSegments2 } from './vendor/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from './vendor/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from './vendor/addons/lines/LineMaterial.js';
import { TOUR } from './cpu.js';
import { profile } from './profile.js';

const BASE = 'map/';
const FOG = new THREE.Color(0x0c0726);
const ZONES = { S1: 0, S2: 1 };
const ZCOL = ['#ff3dcb', '#2ef2ff', '#8a5cff'];
const BOUNDS = { x0: -860, x1: 860, z0: -760, z1: 760 };
const FLAT = {
  strade_carreggiate: 0x0d0b22, strade_marciapiedi: 0x19163a, strade_parcheggi: 0x120f2a, strade_piazze: 0x1e1a40,
  strade_scalinate: 0x251f4a, strade_sentieri: 0x10202a, strade_ponti: 0x171433, ferrovia_massicciata: 0x141124,
  verde_parchi: 0x072a22, verde_campi: 0x0b3324, verde_aree_gioco: 0x221238, acqua: 0x07244a,
  ferrovia_carri: 0x161330, fondale_edifici: 0x0d0b22,
};
const LINES = {
  linee_cordoli: [0x8a5cff, 0.5], linee_segnaletica: [0xe6fbff, 0.75], linee_scalinate: [0x8a5cff, 0.7], linee_ponti: [0x2ef2ff, 0.9],
  linee_campi: [0xb8ff3c, 1.0], ferrovia_binari: [0x2ef2ff, 0.5], linee_fondale: [0x8a5cff, 0.32], acqua: [0x2ef2ff, 0.55],
};
// Pulizia: quello che non serve alla mappa del gioco non si carica.
const SKIP_MAT = new Set(['linee_segnaletica', 'linee_fondale', 'ferrovia_carri']);
const SKIP_BUILD = /orti|capann|casett|cabina|pensilin|manufatto|casotto|baracc|container/;
// ordine degli strati a terra (dal basso): ognuno vince su quello sotto, niente sfarfallio
const LAYER = { verde_parchi: 1, verde_campi: 2, verde_aree_gioco: 2, acqua: 2, strade_sentieri: 3, ferrovia_massicciata: 3,
  strade_carreggiate: 4, strade_parcheggi: 4, strade_piazze: 5, strade_marciapiedi: 6, strade_scalinate: 7 };
const hash = (i) => { const x = Math.sin(i * 12.9898 + 78.233) * 43758.5453; return x - Math.floor(x); };

const COMMON = `uniform vec3 fogC; uniform float fogD, sel, time;
  vec3 fogMix(vec3 c, vec3 w){ float d = length(w - cameraPosition); return mix(c, fogC, 1.0 - exp(-fogD * fogD * d * d)); }
  vec3 tint(float z){ return z < 0.5 ? vec3(1.0, 0.24, 0.8) : (z < 1.5 ? vec3(0.18, 0.95, 1.0) : vec3(0.54, 0.36, 1.0)); }`;
const VERT = `attribute float aZone; attribute float aGroup; attribute float aRnd; uniform float sel;
  varying vec3 w; varying float vZone; varying float vSel; varying float vRnd;
  void main(){ vec4 p = modelMatrix * vec4(position, 1.0); w = p.xyz; vZone = aZone; vRnd = aRnd;
    vSel = (sel > 0.5 && abs(aGroup - sel) < 0.5) ? 1.0 : 0.0; gl_Position = projectionMatrix * viewMatrix * p; }`;
const FRAG = {
  // volumi: scuri, tetti un po' più chiari, luce finta da nord-est, il complesso scelto si accende
  build: `varying vec3 w; varying float vZone; varying float vSel;
    void main(){ vec3 n = normalize(cross(dFdx(w), dFdy(w))); if (dot(n, cameraPosition - w) < 0.0) n = -n;
      vec3 t = tint(vZone); float up = abs(n.y);
      vec3 col = mix(vec3(0.016, 0.014, 0.038), vec3(0.032, 0.026, 0.07), step(0.7, up)) + t * 0.012;
      col *= 0.65 + 0.5 * max(dot(n, normalize(vec3(0.45, 0.75, 0.35))), 0.0);
      col += t * vSel * (0.2 + 0.08 * sin(time * 4.0));
      gl_FragColor = vec4(fogMix(col, w), 1.0); }`,
  line: `varying vec3 w; varying float vZone; varying float vSel;
    void main(){ vec3 col = tint(vZone) * (0.8 + vSel * 1.4); gl_FragColor = vec4(fogMix(col, w), 1.0); }`,
  // finestre: una su due accesa (calda, ciano o magenta), qualcuna cambia ogni tanto
  win: `varying vec3 w; varying float vZone; varying float vSel; varying float vRnd;
    void main(){ float r = vRnd, on = step(0.45, fract(r * 7.31 + floor(time * 0.04 + r * 50.0) * 0.137)), c = fract(r * 3.7);
      vec3 lit = c < 0.6 ? vec3(1.0, 0.62, 0.3) : (c < 0.85 ? vec3(0.2, 0.9, 1.0) : vec3(1.0, 0.3, 0.8));
      vec3 col = mix(vec3(0.03, 0.028, 0.07), lit * (0.75 + 0.9 * fract(r * 13.1)), on) + tint(vZone) * vSel * 0.25;
      gl_FragColor = vec4(fogMix(col, w), 1.0); }`,
  // terreno: curve di livello ogni 2 m (più chiare ogni 10 m) e griglia di 50 m
  ground: `varying vec3 w;
    float ln(float v, float k){ float d = abs(fract(v - 0.5) - 0.5) / max(fwidth(v), 1e-4); return 1.0 - min(d / k, 1.0); }
    void main(){ float d = length(w - cameraPosition), fade = smoothstep(1700.0, 250.0, d);
      float c = ln(w.y / 2.0, 1.0) * 0.18 + ln(w.y / 10.0, 1.2) * 0.32, g = max(ln(w.x / 50.0, 1.0), ln(w.z / 50.0, 1.0)) * 0.14;
      vec3 col = vec3(0.028, 0.024, 0.065) + (vec3(0.18, 0.95, 1.0) * c + vec3(0.54, 0.36, 1.0) * g) * fade;
      gl_FragColor = vec4(fogMix(col, w), 1.0); }`,
};

function glowTex() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.3, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

function inPoly(x, z, poly) {
  let ins = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) ins = !ins;
  }
  return ins;
}

export class Hub {
  // R: il Renderer del gioco (stesso WebGL, stesso compositore con il bloom)
  constructor(R, { onPlay, onBack } = {}) {
    this.R = R; this.onPlay = onPlay; this.onBack = onBack;
    this.ready = false; this.visible = false; this.active = false;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x05040f);
    this.scene.fog = new THREE.FogExp2(FOG, 0.00055);
    this.camera = new THREE.PerspectiveCamera(40, 1, 10, 8000);
    this.U = { fogC: { value: FOG }, fogD: { value: 0.00055 }, sel: { value: 0 }, time: { value: 0 } };
    this.cam = { tx: -40, tz: -120, ty: 55, dist: 1300, yaw: 0.6, pitch: 0.62, vx: 0, vz: 0 };
    this.glow = glowTex();
    this.ui = {};
  }

  shader(frag, extra = {}) {
    return new THREE.ShaderMaterial({ uniforms: this.U, vertexShader: VERT, fragmentShader: COMMON + frag, ...extra });
  }

  // Carica e prepara la mappa. progress(0..1) mentre scarica.
  async load(progress = () => {}) {
    const [gltf, zone, poi, strade, luci] = await Promise.all([
      new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(BASE + 'mappa_hub.glb', (e) => { if (e.total) progress(e.loaded / e.total); }),
      fetch(BASE + 'zone.json').then((r) => r.json()), fetch(BASE + 'poi.json').then((r) => r.json()),
      fetch(BASE + 'strade.json').then((r) => r.json()), fetch(BASE + 'punti_luce.json').then((r) => r.json()),
    ]);
    this.zones = zone.zone;
    this.complexes = zone.complessi.map((c, i) => ({ ...c, group: i + 1, real: !/^(bordo|s1|s2)-altri/.test(c.id) }));
    const cIdx = new Map(this.complexes.map((c) => [c.id, c]));
    this.poi = new Map(poi.poi.map((p) => [p.id, p]));
    this.buildModel(gltf.scene, cIdx);
    this.buildSky();
    this.buildLights(luci);
    this.buildTraffic(strade.strade);
    this.buildZones();
    this.buildPlaces();
    this.buildUI();
    this.ready = true;
  }

  // ------------------------------------------------------------ modello
  buildModel(root, cIdx) {
    root.updateMatrixWorld(true);
    const parts = new Map();          // chiave: materiale + tipo di primitiva
    const zoneOf = (o) => {
      for (let p = o; p; p = p.parent) {
        const e = p.userData || {};
        if (e.zona) return { zona: e.zona, complesso: e.complesso };
      }
      const m = /^(?:linee|finestre)_(.+)$/.exec(o.name) || /^(?:linee|finestre)_(.+)$/.exec(o.parent ? o.parent.name : '');
      const c = m && cIdx.get(m[1]);
      return c ? { zona: c.zona, complesso: c.id } : {};
    };
    this.stats = { skipped: 0 };
    root.traverse((o) => {
      if (!o.isMesh && !o.isLineSegments && !o.isLine) return;
      const name = (o.material && o.material.name) || 'altro';
      if (SKIP_MAT.has(name) || /carri/.test(o.name)) { this.stats.skipped++; return; }
      if (name === 'edifici_volumi') {
        const e = o.userData && Object.keys(o.userData).length ? o.userData : (o.parent && o.parent.userData) || {};
        const small = e.tipo === 'tettoia' || e.tipo === 'accessorio' || SKIP_BUILD.test(String(e.osm_id || '') + ' ' + o.name) || (e.altezza && e.altezza < 3.5);
        if (small && !e.poi_id) { this.stats.skipped++; return; }
      }
      // fascia di bordo e gruppi di servizio: solo volumi, senza linee né finestre
      if (name === 'edifici_linee' || name === 'edifici_finestre') {
        const m = /^(?:linee|finestre)_(.+)$/.exec(o.name) || /^(?:linee|finestre)_(.+)$/.exec(o.parent ? o.parent.name : '');
        const c = m && cIdx.get(m[1]);
        if (!c || /^(bordo|s1|s2)-altri/.test(c.id)) { this.stats.skipped++; return; }
      }
      const kind = o.isMesh ? 'm' : 'l';
      const key = name + '|' + kind;
      if (!parts.has(key)) parts.set(key, []);
      parts.get(key).push({ o, z: zoneOf(o) });
    });
    const v = new THREE.Vector3();
    this.hgt = new Map();
    for (const [key, list] of parts) {
      const [name, kind] = key.split('|');
      let nv = 0, ni = 0;
      for (const { o } of list) { const g = o.geometry; nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; }
      const pos = new Float32Array(nv * 3), zon = new Float32Array(nv), grp = new Float32Array(nv), rnd = new Float32Array(nv);
      const idx = new Uint32Array(ni);
      let ov = 0, oi = 0, win = 0;
      for (const { o, z } of list) {
        const g = o.geometry, P = g.attributes.position, n = P.count;
        const zi = z.zona in ZONES ? ZONES[z.zona] : 2, c = z.complesso && cIdx.get(z.complesso), gi = c ? c.group : 0;
        const lift = kind === 'l' && name !== 'edifici_linee' ? 0.35 : 0;
        for (let i = 0; i < n; i++) {
          v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld); v.y += lift;
          pos[(ov + i) * 3] = v.x; pos[(ov + i) * 3 + 1] = v.y; pos[(ov + i) * 3 + 2] = v.z;
          zon[ov + i] = zi; grp[ov + i] = gi;
          if (name === 'edifici_finestre') rnd[ov + i] = hash(win + (i >> 2));
          if (name === 'terreno') this.hgt.set(Math.round(v.x / 10) + ',' + Math.round(v.z / 10), v.y);
        }
        if (name === 'edifici_finestre') win += n >> 2;
        if (g.index) { const I = g.index; for (let i = 0; i < I.count; i++) idx[oi + i] = I.getX(i) + ov; oi += I.count; }
        else { for (let i = 0; i < n; i++) idx[oi + i] = ov + i; oi += n; }
        ov += n;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('aZone', new THREE.BufferAttribute(zon, 1));
      geo.setAttribute('aGroup', new THREE.BufferAttribute(grp, 1));
      geo.setAttribute('aRnd', new THREE.BufferAttribute(rnd, 1));
      let index = idx;
      if (name === 'ferrovia_binari') {
        const keep = [];
        for (let i = 0; i < idx.length; i += 2) if (pos[idx[i] * 3] > -790 && pos[idx[i + 1] * 3] > -790) keep.push(idx[i], idx[i + 1]);
        index = new Uint32Array(keep);
      }
      geo.setIndex(new THREE.BufferAttribute(index, 1));
      geo.computeBoundingSphere();
      let obj;
      if (kind === 'l') {
        let mat;
        if (name === 'edifici_linee') mat = this.shader(FRAG.line);
        else { const [c, k] = LINES[name] || [0x8a5cff, 0.5]; mat = new THREE.LineBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k) }); }
        obj = new THREE.LineSegments(geo, mat);
      } else {
        let mat;
        if (name === 'edifici_volumi') mat = this.shader(FRAG.build, { polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 });
        else if (name === 'edifici_finestre') mat = this.shader(FRAG.win);
        else if (name === 'terreno') mat = this.shader(FRAG.ground, { polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 4 });
        else {
          const k = LAYER[name] || 0;
          mat = new THREE.MeshBasicMaterial({ color: FLAT[name] !== undefined ? FLAT[name] : 0x0d0b22, side: THREE.DoubleSide,
            polygonOffset: k > 0, polygonOffsetFactor: -k * 0.5, polygonOffsetUnits: -k * 2 });
        }
        obj = new THREE.Mesh(geo, mat);
        obj.renderOrder = LAYER[name] || 0;
      }
      obj.frustumCulled = false;
      this.scene.add(obj);
      this.stats[name + (kind === 'l' ? ':l' : '')] = kind === 'l' ? index.length / 2 : index.length / 3;
    }
    root.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
  }

  // quota del terreno (griglia di 10 m, interpolata)
  heightAt(x, z) {
    const fx = x / 10, fz = z / 10, x0 = Math.floor(fx), z0 = Math.floor(fz), tx = fx - x0, tz = fz - z0;
    const h = (i, j) => this.hgt.get(i + ',' + j);
    const a = h(x0, z0), b = h(x0 + 1, z0), c = h(x0, z0 + 1), d = h(x0 + 1, z0 + 1);
    if (a === undefined || b === undefined || c === undefined || d === undefined) return a ?? b ?? c ?? d ?? 50;
    return (a * (1 - tx) + b * tx) * (1 - tz) + (c * (1 - tx) + d * tx) * tz;
  }

  buildSky() {
    const dome = new THREE.Mesh(new THREE.SphereGeometry(7000, 32, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color(0x020110) }, hor: { value: new THREE.Color(0x1d0b40) }, glow: { value: new THREE.Color(0x6a1f7a) } },
      vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform vec3 top, hor, glow; varying vec3 d;
        void main(){ float h = d.y; vec3 c = mix(hor, top, smoothstep(-0.05, 0.45, h)); c += glow * exp(-abs(h) * 14.0) * 0.45; gl_FragColor = vec4(c, 1.0); }`,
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

  // alberi, lampioni e fermate come punti di luce
  buildLights(luci) {
    const add = (list, color, size, lift, opacity) => {
      if (!list || !list.length) return;
      const p = new Float32Array(list.length * 3);
      list.forEach((q, i) => { p[i * 3] = q[0]; p[i * 3 + 1] = q[1] + (lift === 'tree' ? Math.min(q[3] || 6, 12) * 0.7 : lift); p[i * 3 + 2] = q[2]; });
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
      const m = new THREE.Points(g, new THREE.PointsMaterial({ size, map: this.glow, color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending }));
      m.frustumCulled = false; this.scene.add(m);
    };
    add(luci.alberi, 0x5fd16a, 3.2, 'tree', 0.5);
    add(luci.lampioni, 0xffc98a, 2.6, 6, 0.85);
    add(luci.fermate, 0x2ef2ff, 6, 4, 1);
  }

  // luci del traffico che scorrono sulle strade vere
  buildTraffic(strade) {
    const roads = strade.filter((s) => (s.tipo === 'principale' || s.tipo === 'secondaria') && s.punti.length > 1).map((s) => {
      const P = s.punti, L = [0];
      for (let i = 1; i < P.length; i++) L.push(L[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][2] - P[i - 1][2]));
      return { P, L, len: L[L.length - 1], one: s.senso_unico, main: s.tipo === 'principale' };
    }).filter((r) => r.len > 30);
    const total = roads.reduce((a, r) => a + r.len * (r.main ? 2 : 1), 0);
    const N = Math.min(320, Math.round(total / 45));
    this.cars = [];
    for (let i = 0; i < N; i++) {
      let t = hash(i * 3.1) * total, r = roads[0];
      for (const q of roads) { const w = q.len * (q.main ? 2 : 1); if (t < w) { r = q; break; } t -= w; }
      const dir = r.one ? 1 : (hash(i * 7.7) < 0.5 ? 1 : -1);
      this.cars.push({ r, s: hash(i * 5.3) * r.len, v: (r.main ? 13 : 8) + hash(i) * 5, dir });
    }
    const pos = new Float32Array(N * 3), col = new Float32Array(N * 3);
    this.cars.forEach((c, i) => { const k = c.dir > 0 ? [1, 0.95, 0.85] : [1, 0.18, 0.3]; col.set(k, i * 3); });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.traffic = new THREE.Points(g, new THREE.PointsMaterial({ size: 4.5, map: this.glow, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.traffic.frustumCulled = false;
    this.scene.add(this.traffic);
  }

  moveTraffic(dt) {
    const a = this.traffic.geometry.attributes.position.array;
    this.cars.forEach((c, i) => {
      const r = c.r;
      c.s += c.v * dt * c.dir;
      if (c.s > r.len) c.s -= r.len; else if (c.s < 0) c.s += r.len;
      let lo = 0, hi = r.L.length - 1;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (r.L[m] <= c.s) lo = m; else hi = m; }
      const k = (c.s - r.L[lo]) / ((r.L[hi] - r.L[lo]) || 1), A = r.P[lo], B = r.P[hi];
      a[i * 3] = A[0] + (B[0] - A[0]) * k; a[i * 3 + 1] = A[1] + (B[1] - A[1]) * k + 1.6; a[i * 3 + 2] = A[2] + (B[2] - A[2]) * k;
    });
    this.traffic.geometry.attributes.position.needsUpdate = true;
  }

  // confini di Serpentara 1 (magenta) e 2 (ciano), tratteggiati
  buildZones() {
    const pos = [], col = [];
    this.zones.forEach((z) => {
      const c = new THREE.Color(ZCOL[ZONES[z.id] ?? 2]).multiplyScalar(1.6), lift = z.id === 'S2' ? 4 : 3;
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
    this.zoneMat = new LineMaterial({ vertexColors: true, linewidth: 2.6, transparent: true, depthWrite: false });
    const l = new LineSegments2(g, this.zoneMat); l.frustumCulled = false; this.scene.add(l);
  }

  // ------------------------------------------------------------ luoghi
  buildPlaces() {
    this.places = TOUR.map((t, i) => {
      const p = this.poi.get(t.place);
      const P = p && p.posizione ? p.posizione : [0, 55, 0];
      return { i, t, x: P[0], y: P[1], z: P[2] };
    });
    const ringG = new THREE.RingGeometry(16, 20, 64), ring2G = new THREE.RingGeometry(32, 33.5, 64);
    const beamG = new THREE.CylinderGeometry(6, 6, 1, 24, 1, true), gemG = new THREE.OctahedronGeometry(8, 0);
    const beamMat = () => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { c: { value: new THREE.Color() } },
      vertexShader: 'varying float v; void main(){ v = uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform vec3 c; varying float v; void main(){ gl_FragColor = vec4(c * pow(1.0 - v, 2.0) * 0.9, 1.0); }' });
    for (const pl of this.places) {
      const g = new THREE.Group(); g.position.set(pl.x, pl.y, pl.z);
      const add = (geo, mat) => { const m = new THREE.Mesh(geo, mat); g.add(m); return m; };
      const basic = () => new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
      pl.ring = add(ringG, basic()); pl.ring.rotation.x = -Math.PI / 2; pl.ring.position.y = 1.5;
      pl.ring2 = add(ring2G, basic()); pl.ring2.rotation.x = -Math.PI / 2; pl.ring2.position.y = 1.5;
      pl.beam = add(beamG, beamMat());
      pl.gem = add(gemG, new THREE.MeshBasicMaterial({ color: 0xffffff }));
      this.scene.add(g); pl.g = g;
    }
    this.refresh();
  }

  // colori e altezze dei segnali secondo i progressi della carriera
  refresh() {
    if (!this.places) return;
    for (const pl of this.places) {
      const st = profile.tour[pl.t.id] || 0;
      const open = pl.i === 0 || (profile.tour[TOUR[pl.i - 1].id] || 0) > 0 || st > 0;
      pl.state = st > 0 ? 'won' : open ? 'open' : 'locked';
      const col = new THREE.Color(pl.state === 'won' ? 0xb8ff3c : pl.state === 'open' ? 0x2ef2ff : 0xff3dcb).multiplyScalar(pl.state === 'locked' ? 0.4 : 1.4);
      pl.ring.material.color.copy(col); pl.ring2.material.color.copy(col).multiplyScalar(0.6);
      pl.beam.material.uniforms.c.value.copy(col);
      pl.gem.material.color.copy(col).multiplyScalar(1.3);
      const h = pl.state === 'locked' ? 60 : pl.i === TOUR.length - 1 ? 220 : 150;
      pl.beam.scale.y = h; pl.beam.position.y = h / 2; pl.gem.position.y = h + 14; pl.top = h + 34;
    }
    if (this.ui.labels) this.renderLabels(true);
    if (this.sel) this.showCard(this.sel);
  }

  // ------------------------------------------------------------ interfaccia
  buildUI() {
    const $ = (id) => document.getElementById(id);
    this.ui = { root: $('hubUI'), labels: $('hubLabels'), card: $('hubCard') };
    const L = this.ui.labels; L.innerHTML = '';
    this.labelEls = [];
    for (const c of this.complexes.filter((q) => q.real)) {
      const el = document.createElement('div'); el.className = 'hlabel cx';
      el.textContent = c.nome_quartiere || c.nome.replace(/ \(.*\)$/, '').split(' di ').pop().split(' e Via ')[0];
      L.appendChild(el); this.labelEls.push({ el, x: c.baricentro[0], y: c.baricentro[1] + 40, z: c.baricentro[2], kind: 'cx', c });
    }
    for (const pl of this.places) {
      const el = document.createElement('div'); el.className = 'hlabel place';
      L.appendChild(el); this.labelEls.push({ el, kind: 'place', pl });
    }
    this.bindInput();
    $('hubBack').addEventListener('click', () => this.onBack && this.onBack());
    $('hubPlay').addEventListener('click', () => { if (this.sel && this.sel.pl && this.sel.pl.state !== 'locked' && this.onPlay) this.onPlay(this.sel.pl.i); });
    $('hubClose').addEventListener('click', () => this.select(null));
  }

  renderLabels(force) {
    const W = innerWidth, H = innerHeight, v = new THREE.Vector3(), d = this.cam.dist;
    for (const L of this.labelEls) {
      let show = this.active;
      if (L.kind === 'place') {
        const pl = L.pl; v.set(pl.x, pl.y + pl.top, pl.z);
        if (force || L.state !== pl.state) {
          L.state = pl.state; const st = profile.tour[pl.t.id] || 0;
          L.el.className = 'hlabel place ' + pl.state;
          L.el.innerHTML = `<b>${pl.t.where.toUpperCase()}</b><span>${pl.state === 'locked' ? 'BLOCCATO' : '★'.repeat(st) + '<i>' + '★'.repeat(3 - st) + '</i> · ' + pl.t.name.toUpperCase()}</span>`;
        }
        L.el.classList.toggle('sel', !!(this.sel && this.sel.pl === pl));
      } else {
        v.set(L.x, L.y, L.z);
        if (L.kind === 'zone') show = show && d > 1000;
        if (L.kind === 'cx') { show = show && d < (innerWidth < 700 ? 420 : 620); L.el.classList.toggle('sel', !!(this.sel && this.sel.c === L.c)); }
      }
      if (show) {
        v.project(this.camera);
        show = v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1;
        if (show) L.el.style.transform = `translate(${((v.x + 1) / 2 * W).toFixed(1)}px, ${((1 - v.y) / 2 * H).toFixed(1)}px)`;
      }
      if (L.shown !== show) { L.shown = show; L.el.style.display = show ? '' : 'none'; }
    }
  }

  select(s) {
    this.sel = s;
    this.U.sel.value = s && s.c ? s.c.group : 0;
    if (!s) { this.ui.card.hidden = true; return; }
    this.showCard(s);
    // la camera va verso il luogo scelto
    const p = s.pl || { x: s.c.baricentro[0], z: s.c.baricentro[2] };
    this.fly = { x: p.x, z: p.z, dist: Math.min(this.cam.dist, 520) };
  }

  showCard(s) {
    const $ = (id) => document.getElementById(id);
    const card = this.ui.card; card.hidden = false;
    if (s.pl) {
      const t = s.pl.t, st = profile.tour[t.id] || 0, locked = s.pl.state === 'locked';
      card.className = 'hcard ' + s.pl.state;
      $('hubKicker').textContent = `LUOGO ${s.pl.i + 1} / ${TOUR.length} · ${t.zona === 'S1' ? 'SERPENTARA 1' : t.zona === 'S2' ? 'SERPENTARA 2' : 'CONFINE'}`;
      $('hubTitle').textContent = t.where.toUpperCase();
      $('hubText').innerHTML = `<b>${t.name}</b> · ${t.title}. ${t.desc}` + (locked ? ` <em>Batti ${TOUR[s.pl.i - 1].name} per sbloccare questo luogo.</em>` : '');
      $('hubStars').innerHTML = '★'.repeat(st) + '<i>' + '★'.repeat(3 - st) + '</i>';
      $('hubPlay').hidden = locked; $('hubPlay').textContent = st ? 'RIGIOCA' : 'SFIDA';
    } else {
      const c = s.c;
      card.className = 'hcard cx';
      $('hubKicker').textContent = `COMPLESSO · ${c.zona === 'S1' ? 'SERPENTARA 1' : 'SERPENTARA 2'}`;
      $('hubTitle').textContent = (c.nome_quartiere || c.nome).toUpperCase();
      $('hubText').innerHTML = `${c.edifici} edifici, fino a ${c.piani_max} piani. ${c.descrizione && c.descrizione !== c.nome ? c.descrizione : ''} <em>La conquista dei palazzi arriva con l'online.</em>`;
      $('hubStars').innerHTML = ''; $('hubPlay').hidden = true;
    }
  }

  pick(px, py) {
    const W = innerWidth, H = innerHeight, v = new THREE.Vector3();
    let best = null, bd = 46;
    for (const pl of this.places) {
      for (const h of [pl.top, pl.top * 0.5, 4]) {
        v.set(pl.x, pl.y + h, pl.z).project(this.camera);
        if (v.z > 1) continue;
        const d = Math.hypot((v.x + 1) / 2 * W - px, (1 - v.y) / 2 * H - py);
        if (d < bd) { bd = d; best = pl; }
      }
    }
    if (best) { this.select({ pl: best }); return; }
    // complesso sotto il dito: punto del terreno e poligono del complesso
    const ray = new THREE.Raycaster(); ray.setFromCamera({ x: px / W * 2 - 1, y: -(py / H) * 2 + 1 }, this.camera);
    let y = 55; const hit = new THREE.Vector3();
    for (let k = 0; k < 3; k++) {
      if (!ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -y), hit)) { this.select(null); return; }
      y = this.heightAt(hit.x, hit.z) + 10;
    }
    const c = this.complexes.find((q) => q.real && inPoly(hit.x, hit.z, q.contorno));
    this.select(c ? { c } : null);
  }

  bindInput() {
    const el = this.R.canvas, C = this.cam, ptrs = new Map();
    let mode = null, start = null, last = 0, moved = 0;
    const scale = () => C.dist * 2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) / innerHeight;
    const pan = (dx, dy) => {
      const s = scale(), cy = Math.cos(C.yaw), sy = Math.sin(C.yaw), k = 1 / Math.max(0.5, Math.sin(C.pitch));
      const mx = -dx * s * cy - dy * s * k * sy, mz = dx * s * sy - dy * s * k * cy;
      C.tx += mx; C.tz += mz; return [mx, mz];
    };
    const two = () => { const [a, b] = [...ptrs.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y), a: Math.atan2(b.y - a.y, b.x - a.x), y: (a.y + b.y) / 2 }; };
    el.addEventListener('pointerdown', (e) => {
      if (!this.active) return;
      el.setPointerCapture(e.pointerId);
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.fly = null; C.vx = C.vz = 0;
      if (ptrs.size === 1) { mode = e.button === 2 || e.ctrlKey || e.shiftKey ? 'rot' : 'pan'; start = { x: e.clientX, y: e.clientY, t: performance.now() }; moved = 0; }
      else if (ptrs.size === 2) { mode = 'two'; start = { ...two(), dist: C.dist, yaw: C.yaw, pitch: C.pitch }; moved = 99; }
      last = performance.now();
    });
    el.addEventListener('pointermove', (e) => {
      if (!this.active || !ptrs.has(e.pointerId)) return;
      const p = ptrs.get(e.pointerId), dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX; p.y = e.clientY;
      moved += Math.abs(dx) + Math.abs(dy);
      const now = performance.now(), dt = Math.max(1, now - last) / 1000; last = now;
      if (mode === 'pan') { const [mx, mz] = pan(dx, dy); C.vx = mx / dt; C.vz = mz / dt; }
      else if (mode === 'rot') { C.yaw -= dx * 0.005; C.pitch = THREE.MathUtils.clamp(C.pitch + dy * 0.004, 0.35, 1.3); }
      else if (mode === 'two' && ptrs.size === 2) {
        const t = two();
        C.dist = THREE.MathUtils.clamp(start.dist * start.d / Math.max(20, t.d), 140, 1700);
        C.yaw = start.yaw - (t.a - start.a);
        C.pitch = THREE.MathUtils.clamp(start.pitch + (t.y - start.y) * 0.004, 0.35, 1.3);
      }
    });
    const up = (e) => {
      if (!ptrs.has(e.pointerId)) return;
      ptrs.delete(e.pointerId);
      if (mode === 'pan' && ptrs.size === 0 && moved < 8 && start && performance.now() - start.t < 450) { C.vx = C.vz = 0; this.pick(e.clientX, e.clientY); }
      if (performance.now() - last > 80) C.vx = C.vz = 0;
      if (ptrs.size === 0) mode = null;
      else if (ptrs.size === 1) { mode = 'pan'; moved = 99; }
    };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', (e) => {
      if (!this.active) return;
      e.preventDefault(); this.fly = null;
      C.dist = THREE.MathUtils.clamp(C.dist * Math.exp(e.deltaY * 0.0012), 140, 1700);
    }, { passive: false });
    el.addEventListener('contextmenu', (e) => { if (this.active) e.preventDefault(); });
    window.addEventListener('keydown', (e) => {
      if (!this.active) return;
      const k = e.key.toLowerCase(), s = 40;
      if (k === 'escape') { if (this.sel) this.select(null); else if (this.onBack) this.onBack(); }
      else if (k === 'arrowleft' || k === 'a') pan(s, 0); else if (k === 'arrowright' || k === 'd') pan(-s, 0);
      else if (k === 'arrowup' || k === 'w') pan(0, s); else if (k === 'arrowdown' || k === 's') pan(0, -s);
      else if (k === 'q') C.yaw += 0.15; else if (k === 'e') C.yaw -= 0.15;
      else if (k === '+' || k === '=') C.dist = Math.max(140, C.dist * 0.85); else if (k === '-') C.dist = Math.min(1700, C.dist * 1.18);
    });
  }

  // mappa navigabile (true) o solo sfondo che gira piano (false)
  setActive(on) {
    this.active = on;
    this.ui.root.hidden = !on;
    if (!on) this.select(null);
    else { this.refresh(); this.renderLabels(true); }
    document.body.classList.toggle('hub', on);
  }

  // ------------------------------------------------------------ fotogramma
  frame(dt) {
    const C = this.cam;
    this.U.time.value += dt;
    if (!this.active) { C.yaw += dt * 0.035; C.dist += (1250 - C.dist) * Math.min(1, dt); C.tx += (-40 - C.tx) * Math.min(1, dt * 0.5); C.tz += (-120 - C.tz) * Math.min(1, dt * 0.5); }
    else {
      if (this.fly) {
        const k = Math.min(1, dt * 3);
        C.tx += (this.fly.x - C.tx) * k; C.tz += (this.fly.z - C.tz) * k; C.dist += (this.fly.dist - C.dist) * k;
        if (Math.hypot(this.fly.x - C.tx, this.fly.z - C.tz) < 2) this.fly = null;
      }
      if (C.vx || C.vz) { C.tx += C.vx * dt; C.tz += C.vz * dt; const f = Math.exp(-dt * 4); C.vx *= f; C.vz *= f; if (Math.hypot(C.vx, C.vz) < 2) C.vx = C.vz = 0; }
    }
    C.tx = THREE.MathUtils.clamp(C.tx, BOUNDS.x0, BOUNDS.x1); C.tz = THREE.MathUtils.clamp(C.tz, BOUNDS.z0, BOUNDS.z1);
    C.ty += (this.heightAt(C.tx, C.tz) - C.ty) * Math.min(1, dt * 4);
    const cp = Math.cos(C.pitch);
    this.camera.position.set(C.tx + Math.sin(C.yaw) * cp * C.dist, C.ty + Math.sin(C.pitch) * C.dist, C.tz + Math.cos(C.yaw) * cp * C.dist);
    this.camera.lookAt(C.tx, C.ty, C.tz);
    this.camera.near = THREE.MathUtils.clamp(C.dist * 0.04, 4, 60); this.camera.far = C.dist * 4 + 3000;
    const size = this.R.r.getDrawingBufferSize(new THREE.Vector2());
    this.camera.aspect = size.x / size.y; this.camera.updateProjectionMatrix();
    this.zoneMat.resolution.set(size.x, size.y);
    this.moveTraffic(dt);
    const t = this.U.time.value;
    for (const pl of this.places) {
      pl.gem.rotation.y = t * 1.2 + pl.i;
      const seld = this.sel && this.sel.pl === pl;
      const s = (seld ? 1.35 : 1) * (1 + 0.06 * Math.sin(t * 3 + pl.i));
      pl.ring.scale.setScalar(s); pl.ring2.scale.setScalar(seld ? 1.2 + 0.15 * Math.sin(t * 4) : 1);
    }
    if (this.active) this.renderLabels(false);
    // si disegna con il compositore del gioco (stesso bloom), cambiando scena e camera
    const rp = this.R.composer.passes[0], sc = rp.scene, cam = rp.camera;
    rp.scene = this.scene; rp.camera = this.camera;
    this.R.composer.render();
    rp.scene = sc; rp.camera = cam;
  }
}
