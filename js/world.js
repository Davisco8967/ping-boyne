// Serpentara Smash — il quartiere in 3D, usato dalla mappa e dai campi.
// Dati: progetto Serpentara 3D, da OpenStreetMap (ODbL) e TINITALY/1.1 (INGV,
// CC BY 4.0); vedi map/CREDITI.txt. Coordinate: metri, x = est, y = quota, z = sud.
//
// Il .glb ha centinaia di pezzi: qui si ripuliscono e si uniscono per materiale
// (una ventina di comandi di disegno). Ogni vertice ricorda zona e complesso,
// così lo shader colora Serpentara 1 di magenta e Serpentara 2 di ciano.
// `cut()` ritaglia la parte attorno a un punto: è lo sfondo, in scala reale,
// dei campi da gioco.

import * as THREE from './vendor/three.module.min.js';
import { GLTFLoader } from './vendor/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from './vendor/addons/libs/meshopt_decoder.module.js';
import { screen } from './tone.js';

const BASE = 'map/';
export const ZONES = { S1: 0, S2: 1 };
export const ZCOL = ['#ff3dcb', '#2ef2ff', '#8a5cff'];

// Tinte del suolo, come si vedono sullo schermo. Le strade sono più chiare del
// terreno: così si leggono come strade e non come buchi nella mappa.
const FLAT = {
  strade_carreggiate: 0x46427a, strade_marciapiedi: 0x2f2a58, strade_parcheggi: 0x3a3569, strade_piazze: 0x4a3a7a,
  strade_scalinate: 0x5a4a94, strade_sentieri: 0x35506e, strade_ponti: 0x4d4885, ferrovia_massicciata: 0x373060,
  verde_parchi: 0x14493a, verde_campi: 0x1c6b41, verde_aree_gioco: 0x5a3488, acqua: 0x1766ad,
};
const LINES = {
  linee_cordoli: [0x8a5cff, 0.5], linee_scalinate: [0x8a5cff, 0.7], linee_ponti: [0x2ef2ff, 0.8],
  linee_campi: [0xb8ff3c, 0.9], ferrovia_binari: [0x2ef2ff, 0.55], acqua: [0x2ef2ff, 0.5],
};
// muri e tetti: Serpentara 1 (magenta), Serpentara 2 (ciano), il resto di Roma
const WALL = [0x43285f, 0x1f4166, 0x332c60], ROOF = [0x6a3f86, 0x2f6a92, 0x453c78];
export const FOG = 0x1b1344;
// Pulizia: quello che non serve al gioco non si carica.
const SKIP_MAT = new Set(['linee_segnaletica', 'linee_fondale', 'ferrovia_carri']);
const SKIP_BUILD = /orti|capann|casett|cabina|pensilin|manufatto|casotto|baracc|container/;
const WEST = -800;     // oltre c'è lo scalo merci: un groviglio di binari fuori zona
// ordine degli strati a terra (dal basso): ognuno vince su quello sotto, niente sfarfallio
const LAYER = { verde_parchi: 1, verde_campi: 2, verde_aree_gioco: 2, acqua: 2, strade_sentieri: 3, ferrovia_massicciata: 3,
  strade_carreggiate: 4, strade_parcheggi: 4, strade_piazze: 5, strade_marciapiedi: 6, strade_scalinate: 7 };
// La mappa si disegna a strati, dal basso verso l'alto, prima di tutto il resto
// della scena. Gli strati a terra non scrivono la profondità: fra loro vince
// sempre l'ultimo, su qualunque scheda video.
const ORDER = { terreno: -40, strade_ponti: -30, linee_ponti: -29, edifici_volumi: -28, fondale_edifici: -28, edifici_finestre: -27, edifici_linee: -26, alberi: -25 };
const SOLID = new Set(['terreno', 'strade_ponti', 'edifici_volumi', 'fondale_edifici', 'edifici_finestre', 'edifici_linee', 'linee_ponti']);
const SERVICE = /^(bordo|s1|s2)-altri/;
export const hash = (i) => { const x = Math.sin(i * 12.9898 + 78.233) * 43758.5453; return x - Math.floor(x); };

// ------------------------------------------------------------------ shader
// aData: zona, complesso, valore 0..1 (altezza, tipo di linea o finestra).
// `near` avvicina il punto alla camera lungo la linea di vista: sullo schermo
// non si sposta di un pixel, ma vince di sicuro su quello a cui è appoggiato.
// PAD: rettangolo del campo dove il quartiere non si disegna.
const COMMON = `uniform vec3 fogC; uniform float fogD, sel, time, lod, glow; uniform vec2 pad;
  vec3 fogMix(vec3 c, vec3 w){ float d = length(w - cameraPosition); return mix(c, fogC, 1.0 - exp(-fogD * fogD * d * d)); }
  vec3 tint(float z){ return z < 0.5 ? vec3(1.0, 0.24, 0.8) : (z < 1.5 ? vec3(0.18, 0.95, 1.0) : vec3(0.54, 0.36, 1.0)); }
  void cutPad(vec3 w){
    #ifdef PAD
      if (abs(w.x) < pad.x && abs(w.z) < pad.y) discard;
    #endif
  }`;
const VERT = `attribute vec4 aData; uniform float sel; uniform vec2 near;
  varying vec3 w; varying float vZone; varying float vSel; varying float vRnd;
  #ifdef NORMALS
    attribute vec3 aNor; varying vec3 vNor;
  #endif
  void main(){ vec4 p = modelMatrix * vec4(position, 1.0); w = p.xyz; vZone = aData.x; vRnd = aData.z / 255.0;
    vSel = (sel > 0.5 && abs(aData.y - sel) < 0.5) ? 1.0 : 0.0;
    #ifdef NORMALS
      vNor = mat3(modelMatrix) * aNor;
    #endif
    vec4 mv = viewMatrix * p; float d = max(length(mv.xyz), 0.001); mv.xyz *= 1.0 - min(near.x * d, near.y) / d;
    gl_Position = projectionMatrix * mv; }`;
const FRAG = {
  // volumi: facce piene con luce di luna, più chiare in alto; vRnd = altezza / 50 m
  build: `varying vec3 w; varying float vZone; varying float vSel; varying float vRnd; varying vec3 vNor;
    uniform vec3 wall[3]; uniform vec3 roof[3];
    void main(){ int z = int(vZone + 0.5); vec3 a = z == 0 ? wall[0] : (z == 1 ? wall[1] : wall[2]), b = z == 0 ? roof[0] : (z == 1 ? roof[1] : roof[2]);
      float l = max(dot(vNor, vec3(0.46, 0.76, 0.46)), 0.0), s = 0.5 + 0.5 * vNor.x;
      vec3 col = vNor.y > 0.6 ? b : a * (0.62 + 0.55 * l + 0.28 * s) * mix(0.8, 1.25, clamp(vRnd * 1.6, 0.0, 1.0));
      col += tint(vZone) * vSel * (0.14 + 0.06 * sin(time * 4.0));
      gl_FragColor = vec4(fogMix(col, w), 1.0); }`,
  // linee: vRnd = 1 bordi dei tetti e spigoli, 0 dettagli delle facciate, che
  // da lontano si spengono (altrimenti il palazzo diventa una macchia)
  line: `varying vec3 w; varying float vZone; varying float vSel; varying float vRnd; uniform vec3 wall[3];
    void main(){ int z = int(vZone + 0.5); vec3 t = tint(vZone), a = z == 0 ? wall[0] : (z == 1 ? wall[1] : wall[2]); float d = length(w - cameraPosition) * lod;
      float k = vRnd > 0.5 ? mix(0.95, 0.6, smoothstep(300.0, 1500.0, d)) : mix(0.42, 0.0, smoothstep(90.0, 480.0, d));
      vec3 col = mix(a, t * 0.95, k) * (1.0 + glow) + t * vSel * (vRnd > 0.5 ? 1.2 : 0.35);
      gl_FragColor = vec4(fogMix(col, w), 1.0); }`,
  // finestre: una su due accesa (calda, ciano o magenta), qualcuna cambia ogni tanto
  win: `varying vec3 w; varying float vZone; varying float vSel; varying float vRnd; uniform vec3 off;
    void main(){ float r = vRnd, on = step(0.52, fract(r * 7.31 + floor(time * 0.04 + r * 50.0) * 0.137)), c = fract(r * 3.7);
      vec3 lit = c < 0.68 ? vec3(1.0, 0.62, 0.3) : (c < 0.88 ? vec3(0.2, 0.9, 1.0) : vec3(1.0, 0.3, 0.8));
      vec3 col = mix(off, lit * (0.55 + 0.9 * fract(r * 13.1)) * (1.0 + glow * 0.8), on) + tint(vZone) * vSel * 0.2;
      gl_FragColor = vec4(fogMix(col, w), 1.0); }`,
  // terreno: luce radente che fa leggere la collina e una griglia di 50 m
  ground: `varying vec3 w; varying vec3 vNor; uniform vec3 base, grid;
    float ln(float v){ return 1.0 - min(abs(fract(v - 0.5) - 0.5) / max(fwidth(v), 0.0001), 1.0); }
    void main(){ cutPad(w); float d = length(w - cameraPosition), l = dot(vNor / max(length(vNor), 0.001), vec3(-0.58, 0.56, -0.58));
      vec3 col = base * clamp(0.62 + 0.75 * l, 0.55, 1.6);
      #ifndef PAD
        col = mix(col, grid, max(ln(w.x / 50.0), ln(w.z / 50.0)) * 0.5 * smoothstep(1500.0, 200.0, d));
      #endif
      gl_FragColor = vec4(fogMix(col, w), 1.0); }`,
  flat: `varying vec3 w; uniform vec3 color; void main(){ cutPad(w); gl_FragColor = vec4(fogMix(color, w), 1.0); }`,
};
// alberi: cartelli rivolti verso la camera con una chioma disegnata
const TREE_VERT = `attribute vec3 iPos; attribute vec3 iSize; varying vec2 u; varying vec3 w; varying float r;
  void main(){ vec4 c = modelMatrix * vec4(iPos + vec3(0.0, iSize.x * 0.5, 0.0), 1.0); w = c.xyz; u = uv; r = iSize.z;
    vec4 mv = viewMatrix * c; mv.xy += position.xy * vec2(iSize.z > 0.5 ? max(iSize.y * 2.4, iSize.x * 0.8) : max(iSize.y * 2.6, iSize.x * 0.95), iSize.x); gl_Position = projectionMatrix * mv; }`;
const TREE_FRAG = `uniform sampler2D map; uniform vec3 leafA, leafB; varying vec2 u; varying vec3 w; varying float r;
  void main(){ cutPad(w); vec4 t = texture2D(map, vec2(u.x * 0.5 + (r > 0.5 ? 0.5 : 0.0), u.y)); if (t.a < 0.5) discard;
    vec3 col = mix(leafA, leafB, r) * (0.55 + 1.5 * t.g) + vec3(0.12, 0.85, 0.55) * t.r * 0.16; gl_FragColor = vec4(fogMix(col, w), 1.0); }`;

export function glowTex() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.3, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

// Due alberi affiancati (chioma larga e chioma alta), fatti di tante piccole
// foglie: canale verde = volume, canale rosso = bordo luminoso.
function treeTex() {
  const N = 256, c = document.createElement('canvas'); c.width = N * 2; c.height = N;
  const g = c.getContext('2d');
  let k = 0; const rnd = () => hash(++k * 1.37);
  const draw = (ox, cx, cy, rx, ry) => {
    const leaves = [];
    for (let i = 0; i < 90; i++) { const a = rnd() * 6.283, q = Math.sqrt(rnd()); leaves.push([ox + cx + Math.cos(a) * rx * q * (0.86 + rnd() * 0.2), cy + Math.sin(a) * ry * q * (0.86 + rnd() * 0.2), 11 + rnd() * 13]); }
    g.fillStyle = 'rgb(0,70,0)'; g.fillRect(ox + cx - 4, cy + ry * 0.6, 8, N - cy - ry * 0.6);
    const disc = (r, col, dx = 0, dy = 0) => { g.fillStyle = col; for (const [x, y, q] of leaves) { g.beginPath(); g.arc(x + dx * q, y + dy * q, Math.max(1, q * r[0] + r[1]), 0, 7); g.fill(); } };
    disc([1, 1.8], 'rgb(255,70,0)'); disc([1, 0], 'rgb(0,52,0)');
    // foglie più chiare in alto a sinistra, più scure sotto
    for (let i = 0; i < 260; i++) {
      const a = rnd() * 6.283, q = Math.sqrt(rnd()) * 0.92, x = Math.cos(a) * q, y = Math.sin(a) * q, l = Math.max(0, 0.55 - 0.5 * y - 0.28 * x) * (0.5 + rnd() * 0.6);
      g.fillStyle = `rgb(${Math.round(l * 46)},${Math.round(45 + l * 170)},0)`; g.beginPath(); g.arc(ox + cx + x * rx, cy + y * ry, 2.5 + rnd() * 5.5, 0, 7); g.fill();
    }
  };
  draw(0, 128, 96, 88, 70); draw(N, 128, 104, 46, 88);
  const t = new THREE.CanvasTexture(c); t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4;
  return t;
}

const getJson = async (f) => {
  const r = await fetch(BASE + f);
  if (!r.ok) throw new Error(`${f}: ${r.status}`);
  return r.json();
};
const breathe = () => new Promise((r) => setTimeout(r, 0));   // lascia disegnare il menu tra un pezzo e l'altro

export class World {
  constructor() {
    this.ready = false;
    this.glow = glowTex();
    this.trees = treeTex();
    this.layers = [];
  }

  // uniformi condivise da tutti i materiali di una scena (mappa o campo)
  uniforms(fogD, lod) {
    return { fogC: { value: screen(FOG) }, fogD: { value: fogD }, sel: { value: 0 }, time: { value: 0 }, lod: { value: lod }, glow: { value: 0 },
      pad: { value: new THREE.Vector2(0, 0) }, wall: { value: WALL.map(screen) }, roof: { value: ROOF.map(screen) } };
  }

  async load(progress = () => {}) {
    const [gltf, zone, poi, strade, luci] = await Promise.all([
      new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(BASE + 'mappa_hub.glb', (e) => { if (e.total) progress(Math.min(1, e.loaded / e.total)); }),
      getJson('zone.json'), getJson('poi.json'), getJson('strade.json'), getJson('punti_luce.json'),
    ]);
    this.zones = zone.zone;
    this.complexes = zone.complessi.map((c, i) => ({ ...c, group: i + 1, real: !SERVICE.test(c.id) }));
    this.poi = new Map(poi.poi.map((p) => [p.id, p]));
    this.streets = strade.strade;
    this.lights = luci;
    await this.build(gltf.scene, new Map(this.complexes.map((c) => [c.id, c])));
    this.ready = true;
  }

  // ------------------------------------------------------------ modello
  async build(root, cIdx) {
    root.updateMatrixWorld(true);
    const parts = new Map();          // chiave: materiale + tipo di primitiva
    const groupName = (o) => { const m = /^(?:linee|finestre)_(.+)$/.exec(o.name) || /^(?:linee|finestre)_(.+)$/.exec(o.parent ? o.parent.name : ''); return m && cIdx.get(m[1]); };
    const zoneOf = (o) => {
      for (let p = o; p; p = p.parent) { const e = p.userData || {}; if (e.zona) return { zona: e.zona, c: cIdx.get(e.complesso) }; }
      const c = groupName(o);
      return c ? { zona: c.zona, c } : {};
    };
    this.stats = { skipped: 0 };
    root.traverse((o) => {
      if (!o.isMesh && !o.isLineSegments && !o.isLine) return;
      const name = (o.material && o.material.name) || 'altro';
      const skip = () => { this.stats.skipped++; };
      if (SKIP_MAT.has(name) || /carri/.test(o.name)) return skip();
      if (name === 'edifici_volumi') {
        const e = o.userData && Object.keys(o.userData).length ? o.userData : (o.parent && o.parent.userData) || {};
        const small = e.tipo === 'tettoia' || e.tipo === 'accessorio' || SKIP_BUILD.test(String(e.osm_id || '') + ' ' + o.name) || (e.altezza && e.altezza < 3.5);
        if (small && !e.poi_id) return skip();
      }
      // fascia di bordo e gruppi di servizio: solo volumi, senza linee né finestre
      if (name === 'edifici_linee' || name === 'edifici_finestre') { const c = groupName(o); if (!c || SERVICE.test(c.id)) return skip(); }
      const key = name + (o.isMesh ? '|m' : '|l');
      if (!parts.has(key)) parts.set(key, []);
      parts.get(key).push({ o, z: zoneOf(o) });
    });
    // prima il terreno (serve la quota), poi i volumi (servono i tetti), poi il resto
    const rank = (k) => (k.startsWith('terreno') ? 0 : k.startsWith('edifici_volumi') ? 1 : 2);
    for (const key of [...parts.keys()].sort((a, b) => rank(a) - rank(b))) {
      this.merge(key, parts.get(key));
      await breathe();
    }
    root.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
  }

  merge(key, list) {
    const [name, kind] = key.split('|');
    const v = new THREE.Vector3();
    let nv = 0, ni = 0;
    for (const { o } of list) { const g = o.geometry, c = g.attributes.position.count; nv += c; ni += g.index ? g.index.count : c; }
    let pos = new Float32Array(nv * 3), dat = new Uint8Array(nv * 4), nor = null, idx = new Uint32Array(ni);
    let ov = 0, oi = 0, win = 0;
    const lift = kind === 'l' && name !== 'edifici_linee' ? (name === 'linee_campi' ? 0.6 : 0.35) : 0;
    for (const { o, z } of list) {
      const g = o.geometry, P = g.attributes.position, n = P.count, zi = z.zona in ZONES ? ZONES[z.zona] : 2, gi = z.c ? z.c.group : 0;
      for (let i = 0; i < n; i++) {
        v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld);
        const k = ov + i;
        pos[k * 3] = v.x; pos[k * 3 + 1] = v.y + lift; pos[k * 3 + 2] = v.z;
        dat[k * 4] = zi; dat[k * 4 + 1] = gi;
        if (name === 'edifici_finestre') dat[k * 4 + 2] = Math.floor(hash(win + (i >> 2)) * 256);
      }
      if (name === 'edifici_finestre') win += n >> 2;
      if (g.index) { const I = g.index; for (let i = 0; i < I.count; i++) idx[oi + i] = I.getX(i) + ov; oi += I.count; }
      else { for (let i = 0; i < n; i++) idx[oi + i] = ov + i; oi += n; }
      ov += n;
    }
    if (name === 'terreno') { this.buildHeights(pos, nv); nor = this.smoothNormals(pos, idx); }
    if (name === 'edifici_volumi') this.tops = new Map();
    if (name === 'edifici_volumi' || name === 'fondale_edifici') {
      for (let i = 0; i < nv; i++) {
        const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2], k = this.topKey(x, z);
        if (name === 'edifici_volumi' && !(this.tops.get(k) >= y)) this.tops.set(k, y);
        dat[i * 4 + 2] = Math.max(0, Math.min(255, Math.round((y - this.heightAt(x, z)) / 50 * 255)));
      }
      ({ pos, dat, nor, idx } = this.facets(pos, dat, idx));
    }
    if (name.startsWith('ferrovia')) {       // via lo scalo merci
      const s = kind === 'l' ? 2 : 3, keep = [];
      for (let i = 0; i < idx.length; i += s) { let ok = true; for (let j = 0; j < s; j++) if (pos[idx[i + j] * 3] < WEST) ok = false; if (ok) for (let j = 0; j < s; j++) keep.push(idx[i + j]); }
      idx = new Uint32Array(keep);
    }
    if (name === 'edifici_linee') ({ pos, dat, idx } = this.gradeLines(pos, dat, idx));
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aData', new THREE.BufferAttribute(dat, 4));      // 4 byte per vertice: l'allineamento che vogliono i telefoni
    if (nor) geo.setAttribute('aNor', new THREE.BufferAttribute(nor, 4, true));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    this.layers.push({ name, kind, geo });
    this.stats[name + (kind === 'l' ? ':l' : '')] = idx.length / (kind === 'l' ? 2 : 3);
  }

  // Facce piatte: ogni triangolo ha i suoi vertici e la sua direzione. Prima la
  // direzione si calcolava nello shader dalle differenze fra pixel vicini, che
  // sui triangoli sottili dà valori non validi (puntini e quadrati neri).
  facets(pos, dat, idx) {
    const p = new Float32Array(idx.length * 3), d = new Uint8Array(idx.length * 4), n = new Int8Array(idx.length * 4);
    let o = 0;
    for (let i = 0; i < idx.length; i += 3) {
      const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3;
      const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z);
      if (l < 0.002) continue;               // triangolo senza area
      for (const q of [a, b, c]) {
        p[o * 3] = pos[q]; p[o * 3 + 1] = pos[q + 1]; p[o * 3 + 2] = pos[q + 2];
        for (let k = 0; k < 4; k++) d[o * 4 + k] = dat[q / 3 * 4 + k];
        n[o * 4] = Math.round(x / l * 127); n[o * 4 + 1] = Math.round(y / l * 127); n[o * 4 + 2] = Math.round(z / l * 127);
        o++;
      }
    }
    const id = new Uint32Array(o); for (let i = 0; i < o; i++) id[i] = i;
    return { pos: p.slice(0, o * 3), dat: d.slice(0, o * 4), nor: n.slice(0, o * 4), idx: id };
  }

  smoothNormals(pos, idx) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.computeVertexNormals();
    const a = g.attributes.normal.array, n = new Int8Array(a.length / 3 * 4);
    for (let i = 0; i < a.length / 3; i++) { const s = a[i * 3 + 1] < 0 ? -127 : 127; for (let k = 0; k < 3; k++) n[i * 4 + k] = Math.round((a[i * 3 + k] || 0) * s); }
    return n;
  }

  topKey(x, z) { return (Math.floor(x / 6) + 1000) * 4096 + Math.floor(z / 6) + 1000; }

  // Linee delle facciate: spigoli lunghi e bordi dei tetti sono "importanti"
  // (si vedono da lontano), marcapiani e balconi no. Vertici separati, così
  // ogni segmento ha il suo valore.
  gradeLines(pos, dat, idx) {
    const n = idx.length, p = new Float32Array(n * 3), q = new Uint8Array(n * 4), id = new Uint32Array(n);
    let head = 0, tail = n;
    for (let i = 0; i < n; i += 2) {
      const a = idx[i], b = idx[i + 1];
      const ay = pos[a * 3 + 1], by = pos[b * 3 + 1], dy = Math.abs(ay - by);
      const mx = (pos[a * 3] + pos[b * 3]) / 2, mz = (pos[a * 3 + 2] + pos[b * 3 + 2]) / 2;
      let major = dy > 8;
      if (!major && dy < 0.6) {
        let top = -1e9;
        for (let u = -6; u <= 6; u += 6) for (let w = -6; w <= 6; w += 6) { const t = this.tops && this.tops.get(this.topKey(mx + u, mz + w)); if (t > top) top = t; }
        major = Math.max(ay, by) > top - 4.6;
      }
      if (major) head += 2; else tail -= 2;
      const at = major ? head - 2 : tail;
      for (const [k, s] of [[at, a], [at + 1, b]]) {
        p[k * 3] = pos[s * 3]; p[k * 3 + 1] = pos[s * 3 + 1]; p[k * 3 + 2] = pos[s * 3 + 2];
        q[k * 4] = dat[s * 4]; q[k * 4 + 1] = dat[s * 4 + 1]; q[k * 4 + 2] = major ? 255 : 0; id[k] = k;
      }
    }
    this.majorLines = head;
    return { pos: p, dat: q, idx: id };
  }

  // quota del terreno: griglia di 10 m, interpolata
  buildHeights(pos, n) {
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (let i = 0; i < n; i++) { const x = Math.round(pos[i * 3] / 10), z = Math.round(pos[i * 3 + 2] / 10); if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
    const W = x1 - x0 + 1, H = z1 - z0 + 1, d = new Float32Array(W * H).fill(NaN);
    for (let i = 0; i < n; i++) d[(Math.round(pos[i * 3 + 2] / 10) - z0) * W + Math.round(pos[i * 3] / 10) - x0] = pos[i * 3 + 1];
    this.hg = { x0, z0, W, H, d };
  }
  heightAt(x, z) {
    const g = this.hg, fx = x / 10 - g.x0, fz = z / 10 - g.z0, i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j;
    const h = (a, b) => (a < 0 || b < 0 || a >= g.W || b >= g.H ? NaN : g.d[b * g.W + a]);
    const a = h(i, j), b = h(i + 1, j), c = h(i, j + 1), e = h(i + 1, j + 1);
    const m = (a * (1 - tx) + b * tx) * (1 - tz) + (c * (1 - tx) + e * tx) * tz;
    if (m === m) return m;
    for (const v of [a, b, c, e]) if (v === v) return v;
    return 50;
  }

  // ------------------------------------------------------------ materiali
  material(name, kind, U) {
    const map = !(U.pad.value.x > 0);       // la mappa dall'alto, oppure un campo visto da terra
    // quanto avvicinare alla camera (frazione della distanza, massimo in metri)
    const near = SOLID.has(name) ? (name === 'edifici_linee' || name === 'linee_ponti' ? [0.004, 6] : name === 'edifici_finestre' ? [0.002, 3] : [0, 0])
      : kind === 'l' ? (map ? [0.07, 9.5] : [0.27, 44]) : (map ? [0.06, 8] : [0.25, 40]);
    const defines = map ? {} : { PAD: 1 };
    const sh = (frag, more = {}, def = {}, extra = {}) => new THREE.ShaderMaterial({ uniforms: { ...U, near: { value: new THREE.Vector2(...near) }, ...more }, defines: { ...defines, ...def },
      vertexShader: VERT, fragmentShader: COMMON + frag, ...extra });
    if (name === 'edifici_linee') return sh(FRAG.line);
    if (kind === 'l') { const [c, k] = LINES[name] || [0x8a5cff, 0.5]; return sh(FRAG.flat, { color: { value: new THREE.Color(c).multiplyScalar(k) } }, {}, { depthWrite: SOLID.has(name) }); }
    if (name === 'edifici_volumi' || name === 'fondale_edifici') return sh(FRAG.build, {}, { NORMALS: 1 });
    if (name === 'edifici_finestre') return sh(FRAG.win, { off: { value: screen(0x1a2146) } });
    if (name === 'terreno') return sh(FRAG.ground, { base: { value: screen(0x29234f) }, grid: { value: screen(0x5a4c9c) } }, { NORMALS: 1 });
    return sh(FRAG.flat, { color: { value: screen(FLAT[name] !== undefined ? FLAT[name] : 0x332c60) } }, {}, { side: THREE.DoubleSide, depthWrite: SOLID.has(name) });
  }

  mesh(layer, geo, mat) {
    const o = layer.kind === 'l' ? new THREE.LineSegments(geo, mat) : new THREE.Mesh(geo, mat), n = layer.name;
    o.renderOrder = ORDER[n] !== undefined && !(layer.kind === 'l' && n === 'strade_ponti') ? ORDER[n] : layer.kind === 'l' ? -31 : -39 + (LAYER[n] || 0);
    o.frustumCulled = false; o.name = n;
    return o;
  }

  // tutto il quartiere, per la mappa
  full(U) {
    const g = new THREE.Group();
    for (const l of this.layers) {
      // le facciate hanno una geometria propria: da lontano se ne disegna solo l'inizio
      let geo = l.geo;
      if (l.name === 'edifici_linee') { geo = new THREE.BufferGeometry(); for (const k in l.geo.attributes) geo.setAttribute(k, l.geo.attributes[k]); geo.setIndex(l.geo.index); }
      g.add(this.mesh(l, geo, this.material(l.name, l.kind, U)));
    }
    g.add(this.treeMesh(this.lights.alberi, U));
    return g;
  }

  // Meno dettagli quando sarebbero più piccoli di un pixel (d = distanza della
  // camera): via finestre, cordoli e linee fitte delle facciate.
  detail(g, d, low) {
    const far = d > (low ? 620 : 980);
    if (g.userData.far === far) return;
    g.userData.far = far;
    for (const o of g.children) {
      if (o.name === 'edifici_finestre' || o.name === 'linee_cordoli' || o.name === 'linee_scalinate' || o.name === 'strade_scalinate') o.visible = !far;
      if (o.name === 'edifici_linee') o.geometry.setDrawRange(0, far ? this.majorLines : Infinity);
    }
  }

  treeMesh(list, U) {
    const n = list.length, q = new THREE.PlaneGeometry(1, 1), g = new THREE.InstancedBufferGeometry();
    g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('uv', q.attributes.uv);
    const p = new Float32Array(n * 3), s = new Float32Array(n * 3);
    list.forEach((t, i) => { p.set([t[0], t[1] - 0.2, t[2]], i * 3); s.set([Math.min(t[3] || 7, 18), Math.min(t[4] || 2.2, 6), hash(i) < 0.62 ? 0 : 1], i * 3); });
    g.setAttribute('iPos', new THREE.InstancedBufferAttribute(p, 3)); g.setAttribute('iSize', new THREE.InstancedBufferAttribute(s, 3));
    g.instanceCount = n;
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { ...U, map: { value: this.trees }, leafA: { value: screen(0x175c4a) }, leafB: { value: screen(0x1d6640) } },
      defines: U.pad.value.x > 0 ? { PAD: 1 } : {}, vertexShader: TREE_VERT, fragmentShader: COMMON + TREE_FRAG }));
    m.frustumCulled = false; m.name = 'alberi'; m.renderOrder = ORDER.alberi; m.userData.own = true;
    return m;
  }

  points(list, color, size, lift, opacity) {
    const p = new Float32Array(list.length * 3);
    list.forEach((q, i) => { p[i * 3] = q[0]; p[i * 3 + 1] = q[1] + lift; p[i * 3 + 2] = q[2]; });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    const m = new THREE.Points(g, new THREE.PointsMaterial({ size, map: this.glow, color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending }));
    m.frustumCulled = false; m.userData.own = true;
    return m;
  }

  // ------------------------------------------------------------ ritaglio per i campi
  // Gruppo con il quartiere attorno a (x, z), spostato e ruotato in modo che il
  // campo sia nell'origine e chi gioca guardi verso `yaw`. Le geometrie
  // condividono i vertici con la mappa: si crea solo l'elenco dei triangoli.
  cut(site, U, floorY) {
    const { x, z } = site, g = new THREE.Group();
    const R = { edifici_volumi: 420, fondale_edifici: 700, edifici_linee: 300, edifici_finestre: 300, terreno: 620 };
    for (const l of this.layers) {
      const r2 = (R[l.name] || 260) ** 2, s = l.kind === 'l' ? 2 : 3, I = l.geo.index.array, P = l.geo.attributes.position.array;
      const out = new Uint32Array(I.length); let n = 0;
      for (let i = 0; i < I.length; i += s) {
        const a = I[i] * 3, dx = P[a] - x, dz = P[a + 2] - z;
        if (dx * dx + dz * dz > r2) continue;
        for (let j = 0; j < s; j++) out[n++] = I[i + j];
      }
      if (!n) continue;
      const geo = new THREE.BufferGeometry();
      for (const k in l.geo.attributes) geo.setAttribute(k, l.geo.attributes[k]);
      geo.setIndex(new THREE.BufferAttribute(out.slice(0, n), 1));
      g.add(this.mesh(l, geo, this.material(l.name, l.kind, U)));
    }
    const near = (q, a, b) => { const d = Math.hypot(q[0] - x, q[2] - z); return d > a && d < b; };
    // alberi: niente nel campo e dietro (di lì passa la telecamera); davanti alla
    // vista se ne tiene uno su quattro, così si vedono i palazzi
    const cy = Math.cos(site.yaw), sy = Math.sin(site.yaw);
    g.add(this.treeMesh(this.lights.alberi.filter((q, i) => {
      if (!near(q, 16, 270)) return false;
      const dx = q[0] - x, dz = q[2] - z, u = dx * cy + dz * sy, v = -dx * sy + dz * cy;
      if (v > 4 && v < 48 && Math.abs(u) < 26) return false;
      return !(v < 0 && v > -75 && Math.abs(u) < 14 - v * 0.62 && hash(i * 2.7) > 0.25);
    }), U));
    const lamps = this.lights.lampioni.filter((q) => near(q, 13, 240));
    if (lamps.length) {
      g.add(this.points(lamps, 0xffc98a, 1.7, 6.3, 0.85));
      const p = []; lamps.forEach((q) => p.push(q[0], q[1], q[2], q[0], q[1] + 6.2, q[2]));
      const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
      const pl = new THREE.LineSegments(pg, new THREE.LineBasicMaterial({ color: 0x5a5290 })); pl.frustumCulled = false; pl.userData.own = true; pl.renderOrder = -24; g.add(pl);
    }
    const tr = new Traffic(this, { site, size: 2.2, lift: 0.9 });
    if (tr.cars.length) { g.add(tr.points); g.userData.traffic = tr; }
    // origine sul campo, rotazione attorno alla verticale
    const c = Math.cos(site.yaw), s = Math.sin(site.yaw);
    g.rotation.y = site.yaw;
    g.position.set(-(x * c + z * s), floorY - site.y, -(-x * s + z * c));
    return g;
  }

  // libera un ritaglio senza toccare i vertici condivisi con la mappa
  dispose(g) {
    g.traverse((o) => {
      if (!o.geometry) return;
      if (!o.userData.own) for (const k of Object.keys(o.geometry.attributes)) o.geometry.deleteAttribute(k);
      o.geometry.dispose(); o.material.dispose();
    });
  }
}

// ------------------------------------------------------------------ traffico
// Luci che scorrono sulle strade vere, e il treno sulla Firenze-Roma. Con
// `site` solo le strade attorno a un campo (mai quelle che ci passano sotto).
export class Traffic {
  constructor(world, { site = null, size = 5, lift = 1.8 } = {}) {
    const near = (P) => { if (!site) return true; let m = 1e9; for (const q of P) m = Math.min(m, Math.hypot(q[0] - site.x, q[2] - site.z)); return m > 17 && m < 240; };
    const path = (P) => { const L = [0]; for (let i = 1; i < P.length; i++) L.push(L[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][2] - P[i - 1][2])); return { P, L, len: L[L.length - 1] }; };
    const roads = world.streets.filter((s) => (s.tipo === 'principale' || s.tipo === 'secondaria') && s.punti.length > 1 && near(s.punti))
      .map((s) => ({ ...path(s.punti), one: s.senso_unico, main: s.tipo === 'principale' })).filter((r) => r.len > 30);
    const total = roads.reduce((a, r) => a + r.len * (r.main ? 2 : 1), 0), N = Math.min(320, Math.round(total / 45));
    this.cars = []; this.lift = lift;
    for (let i = 0; i < N; i++) {
      let t = hash(i * 3.1) * total, r = roads[0];
      for (const q of roads) { const w = q.len * (q.main ? 2 : 1); if (t < w) { r = q; break; } t -= w; }
      this.cars.push({ r, s: hash(i * 5.3) * r.len, v: (r.main ? 13 : 8) + hash(i) * 5, dir: r.one ? 1 : (hash(i * 7.7) < 0.5 ? 1 : -1) });
    }
    const rail = world.streets.filter((s) => s.nome === 'Ferrovia Firenze-Roma' && s.punti.length > 1).sort((a, b) => b.punti.length - a.punti.length)[0];
    if (rail && near(rail.punti)) { const r = path(rail.punti), step = site ? 3 : 6.5; for (let k = 0; k < (site ? 2 : 1); k++) for (let i = 0; i < (site ? 56 : 26); i++) this.cars.push({ r, s: (i * step + k * r.len / 2) % r.len, v: 24, dir: 1, train: true }); }
    const M = this.cars.length, col = new Float32Array(M * 3);
    this.cars.forEach((c, i) => { col.set(c.train ? [0.75, 1, 1] : c.dir > 0 ? [1, 0.95, 0.85] : [1, 0.18, 0.3], i * 3); });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(M * 3), 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.points = new THREE.Points(g, new THREE.PointsMaterial({ size, map: world.glow, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.points.frustumCulled = false; this.points.userData.own = true;
    this.move(0);
  }

  move(dt) {
    const a = this.points.geometry.attributes.position.array;
    for (let i = 0; i < this.cars.length; i++) {
      const c = this.cars[i], r = c.r;
      c.s += c.v * dt * c.dir;
      if (c.s > r.len) c.s -= r.len; else if (c.s < 0) c.s += r.len;
      let lo = 0, hi = r.L.length - 1;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (r.L[m] <= c.s) lo = m; else hi = m; }
      const k = (c.s - r.L[lo]) / ((r.L[hi] - r.L[lo]) || 1), A = r.P[lo], B = r.P[hi];
      a[i * 3] = A[0] + (B[0] - A[0]) * k; a[i * 3 + 1] = A[1] + (B[1] - A[1]) * k + this.lift + (c.train ? 1.4 : 0); a[i * 3 + 2] = A[2] + (B[2] - A[2]) * k;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
  }
}
