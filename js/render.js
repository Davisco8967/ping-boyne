// Serpentara Smash — grafica 3D (Three.js).
// Campo neon notturno nella Serpentara: pavimento a griglia che riflette, palazzi
// in wireframe con finestre accese, luci al neon, ombre vere,
// bagliore (bloom), scia luminosa della pallina colorata dall'effetto,
// scintille sui colpi, onde sul tavolo ai rimbalzi.
// Tre livelli di qualità (alta, media, bassa) con scelta automatica.

import * as THREE from './vendor/three.module.min.js';
import { EffectComposer } from './vendor/addons/postprocessing/EffectComposer.js';
import { RenderPass } from './vendor/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from './vendor/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from './vendor/addons/postprocessing/OutputPass.js';
import { Reflector } from './vendor/addons/objects/Reflector.js';
import { LineSegments2 } from './vendor/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from './vendor/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from './vendor/addons/lines/LineMaterial.js';
import { screen } from './tone.js';
import { TABLE, R, clamp } from './physics.js';
import { Paddle, Aura, BALLS, ballTex } from './look.js';
import { buildDecor, roofStyle } from './decor.js';

const BALL_VIS = 0.028;     // raggio disegnato (un po' più grande del reale per vederla bene)
const PAD_SCALE = 1.45;     // racchette un po' più grandi del reale (come in look.js)
const F = TABLE.FLOOR;
const ME_COL = new THREE.Color(0x2ef2ff);   // ciano: il mio lato
const OP_COL = new THREE.Color(0xff3dcb);   // magenta: l'avversario
const COL = {
  top: new THREE.Color(0xff9f43), back: new THREE.Color(0x4cc9f0),
  side: new THREE.Color(0xc77dff), none: new THREE.Color(0xdfe8ff), smash: new THREE.Color(0xff3b30),
  bolt: new THREE.Color(0x9ff3ff), boom: new THREE.Color(0xff5cf0), ghost: new THREE.Color(0xb8c8ff), zig: new THREE.Color(0xb8ff3c), stop: new THREE.Color(0xff3b5c), turbo: new THREE.Color(0xff9a2e), hook: new THREE.Color(0xc77dff), mir: new THREE.Color(0x2ef2ff), met: new THREE.Color(0xff5a14), gold: new THREE.Color(0xffc94d), lime: new THREE.Color(0xb8ff3c),
};

// px = massimo di pixel disegnati per fotogramma: su uno schermo Retina
// grande non si disegnano 5 milioni di pixel, che renderebbero il gioco lento.
export const QUALITY = {
  alta:  { dpr: 2,    px: 3.0e6, bloom: 0.75,  reflect: true,  shadow: 2048, dust: 200, msaa: 4 },
  media: { dpr: 2,    px: 1.7e6, bloom: 0.5,  reflect: false, shadow: 1024, dust: 80,  msaa: 4 },
  bassa: { dpr: 1.5,  px: 0.9e6, bloom: 0.4,  reflect: false, shadow: 0,    dust: 0,   msaa: 2 },
};
const ORDER = ['alta', 'media', 'bassa'];
const REFL = 1;   // layer degli oggetti che si riflettono nel pavimento
const P_DIR = (p) => (p === 0 ? -1 : 1);

function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function glowTex() {
  return canvasTex(64, 64, (g, w, h) => {
    const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.55)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  });
}

const emissive = (color, k = 1) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), toneMapped: true });

export class Renderer {
  constructor(canvas, quality = 'auto') {
    this.canvas = canvas;
    // L'antialiasing lo fa il compositore (render target con MSAA): quello
    // della tela sarebbe lavoro doppio.
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: false, stencil: false, powerPreference: 'high-performance' });
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.0;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;

    const scene = this.scene = new THREE.Scene();
    scene.background = new THREE.Color(0x05040f);
    scene.fog = new THREE.FogExp2(0x0c0726, 0.014);
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.08, 1000);
    this.raycaster = new THREE.Raycaster();
    this.me = 0;
    this.camX = 0;
    this.idleT = 0;
    this.time = 0;
    this.shakeA = 0;
    this.tmpCol = new THREE.Color();
    this.flash = 0;
    this.glow = glowTex();
    this.ledPulse = [0, 0];

    this.buildEnvironment();
    this.buildLights();
    const n0 = scene.children.length;
    this.buildArena();
    this.buildTable();
    scene.children.slice(n0).forEach((c) => c.traverse((o) => { o.userData.stat = true; }));
    this.buildBall();
    this.pads = [this.makePaddle(), this.makePaddle()];
    this.buildFx();
    this.buildPreview();
    this.buildAim();
    this.buildTraining();
    this.finishScene();

    // qualità: 'auto' parte alta su computer e media su telefono, poi si
    // abbassa da sola se il gioco non è fluido
    this.auto = quality === 'auto';
    this.scale = 1;          // risoluzione dinamica (0.6 – 1)
    this.perf = { t: 0, n: 0, skip: 2, ceil: 1, good: 0 };
    this.applyQuality(this.auto ? this.autoStart() : quality);

    this.setView(0);
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  // ------------------------------------------------------------ qualità
  autoStart() {
    const touch = matchMedia('(pointer: coarse)').matches;
    const cores = navigator.hardwareConcurrency || 4;
    // Safari su iPhone e iPad dichiara sempre pochi processori, qualunque sia il
    // modello: non dice niente sulla potenza. Si parte da media e, se serve,
    // scende da sola.
    const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (touch) return !apple && (cores <= 4 || (navigator.deviceMemory || 4) <= 2) ? 'bassa' : 'media';
    return cores <= 2 ? 'media' : 'alta';
  }

  setQuality(q) {
    this.auto = q === 'auto';
    this.pendingQ = null;
    this.scale = 1; Object.assign(this.perf, { ceil: 1, good: 0, locked: false, skip: 2 });
    this.applyQuality(this.auto ? this.autoStart() : q);
  }

  applyQuality(name) {
    const q = QUALITY[name] || QUALITY.alta;
    const first = !this.q;
    const shadowsChanged = first || (!!this.q.shadow !== !!q.shadow) || this.q.shadow !== q.shadow;
    this.qName = name; this.q = q;
    // ombre vere oppure macchie d'ombra semplici
    this.r.shadowMap.enabled = !!q.shadow;
    if (q.shadow) {
      this.key.shadow.mapSize.set(q.shadow, q.shadow);
      if (this.key.shadow.map) { this.key.shadow.map.dispose(); this.key.shadow.map = null; }
    }
    this.blobs.forEach((b) => { b.userData.enabled = !q.shadow; });
    if (shadowsChanged && !first) this.scene.traverse((o) => { if (o.material) [].concat(o.material).forEach((m) => { m.needsUpdate = true; }); });
    // pavimento a specchio
    this.mirror.visible = q.reflect;
    this.floorTop.material.transparent = q.reflect;
    this.floorU.alpha.value = q.reflect ? 0.8 : 1;
    this.floorTop.material.needsUpdate = true;
    this.dust.visible = q.dust > 0;
    this.dust.geometry.setDrawRange(0, q.dust);
    if (this.bloom) this.bloom.enabled = !!q.bloom;
    if (!first) this.resize(true);
  }

  // Risoluzione dinamica: se il gioco scende sotto ~46 fotogrammi al secondo
  // si disegnano meno pixel (fino al 60%); se non basta e la qualità è
  // automatica si passa al livello sotto. Quando torna fluido risale piano.
  // Se abbassare non serve a niente (schermo o risparmio energetico limitati
  // a 30 fps) smette di provarci.
  watchPerf(dt) {
    const P = this.perf;
    if (P.locked || dt > 0.25) return;
    if (P.skip > 0) { P.skip -= dt; return; }
    P.t += dt; P.n++;
    if (P.t < 1) return;
    let avg = P.t / P.n;
    P.t = 0; P.n = 0;
    // cambiare risoluzione si vede e costa un attimo: a palla in gioco o mentre si
    // trascina la mappa si aspetta, a meno che non sia davvero lento
    P.worst = Math.max(P.worst || 0, avg); if (this.busy && avg < 0.034) return; avg = P.worst; P.worst = 0;
    if (P.check) {                          // il passo precedente è servito?
      const c = P.check; P.check = null;
      if (avg > c.avg * 0.95 && c.kind === 'scale') { this.scale = c.from; P.locked = true; this.resize(true); return; }
    }
    if (avg > 0.0215) {
      P.good = 0;
      if (this.scale > 0.62) {
        P.check = { avg, from: this.scale, kind: 'scale' };
        P.ceil = Math.min(P.ceil, this.scale * 0.97);
        this.scale = Math.max(0.6, this.scale * 0.85);
        this.resize(true);
      } else if (this.auto) {
        // cambiare qualità può ricompilare gli shader (un attimo di blocco):
        // si fa a fine scambio, non mentre la palla è in gioco
        const i = ORDER.indexOf(this.qName);
        if (i < ORDER.length - 1) this.pendingQ = ORDER[i + 1];
      }
      P.skip = 0.5;
    } else if (avg < 0.0182 && ++P.good >= 4 && this.scale < P.ceil - 0.01) {
      P.good = 0;
      this.scale = Math.min(P.ceil, this.scale * 1.08);
      this.resize(true);
      P.skip = 0.5;
    }
  }

  // Dopo aver costruito la scena: sceglie cosa si riflette nel pavimento e
  // unisce gli oggetti fermi con lo stesso materiale in un'unica mesh, così la
  // scheda video riceve ~40 comandi di disegno invece di ~300.
  finishScene() {
    this.scene.traverse((o) => { if (!o.userData.noRefl) o.layers.enable(REFL); });
    this.mirror.camera.layers.set(REFL);
    this.mirror.layers.disable(REFL);
    const groups = new Map();
    const walk = (o) => {
      if (o.userData.keep) return;
      if (o.isMesh && !Array.isArray(o.material) && o.userData.stat) {
        const key = `${o.material.uuid}|${o.castShadow}|${o.receiveShadow}|${o.layers.mask}|${o.renderOrder}`;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(o);
      }
      for (const c of o.children) walk(c);
    };
    walk(this.scene);
    this.scene.updateMatrixWorld(true);
    for (const list of groups.values()) {
      if (list.length < 2) continue;
      const parts = list.map((m) => { const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone(); g.applyMatrix4(m.matrixWorld); return g; });
      const n = parts.reduce((a, g) => a + g.attributes.position.count, 0);
      const uvOk = parts.every((g) => g.attributes.uv);
      const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = uvOk ? new Float32Array(n * 2) : null;
      let o = 0;
      for (const g of parts) {
        pos.set(g.attributes.position.array, o * 3);
        nor.set(g.attributes.normal.array, o * 3);
        if (uv) uv.set(g.attributes.uv.array, o * 2);
        o += g.attributes.position.count; g.dispose();
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      if (uv) geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      geo.computeBoundingSphere();
      const first = list[0];
      const m = new THREE.Mesh(geo, first.material);
      m.castShadow = first.castShadow; m.receiveShadow = first.receiveShadow;
      m.layers.mask = first.layers.mask; m.renderOrder = first.renderOrder;
      this.scene.add(m);
      for (const x of list) x.removeFromParent();
    }
    // gruppi rimasti vuoti
    const empty = [];
    this.scene.traverse((o) => { if (o.isGroup && o.children.length === 0 && !o.userData.keep) empty.push(o); });
    empty.forEach((o) => o.removeFromParent());
  }

  // Compila tutti gli shader prima di iniziare (in parallelo dove il browser
  // lo permette): niente blocchi la prima volta che compare un effetto.
  warmup() {
    const hidden = [];
    this.scene.traverse((o) => { if (!o.visible) { hidden.push(o); o.visible = true; } });
    const restore = () => hidden.forEach((o) => { o.visible = false; });
    // Il gioco disegna la scena nel buffer del compositore (colori lineari,
    // senza tone mapping) e il riflesso nel suo buffer: gli shader vanno
    // preparati per quella destinazione, non per lo schermo, altrimenti
    // vengono ricompilati comunque durante la partita.
    let p;
    const prevRt = this.r.getRenderTarget();
    try {
      this.r.setRenderTarget(this.composer.readBuffer);
      const par = this.r.compileAsync && this.r.extensions.has('KHR_parallel_shader_compile');
      p = par ? this.r.compileAsync(this.scene, this.camera) : Promise.resolve(this.r.compile(this.scene, this.camera));
    }
    catch (e) { p = Promise.resolve(); }
    this.r.setRenderTarget(prevRt);
    const t = new Promise((res) => setTimeout(res, 6000));   // mai bloccare il caricamento
    return Promise.race([p, t]).catch(() => {}).then(restore);
  }

  // La grafica è tornata dopo che il telefono l'aveva tolta: Three.js ricarica forme e immagini,
  // i riflessi invece erano stati calcolati dalla scheda e vanno rifatti.
  restored() { this.buildEnvironment(); if (this.vetrina && this.vetrina.scene) this.vetrina.scene.environment = this.envTex; this.dirty = true; }

  // ------------------------------------------------------------ ambiente
  // Mappa d'ambiente per i riflessi: una stanza buia con pannelli luminosi.
  buildEnvironment() {
    const env = new THREE.Scene();
    const room = new THREE.Mesh(new THREE.BoxGeometry(30, 12, 30), new THREE.MeshBasicMaterial({ color: 0x07051a, side: THREE.BackSide }));
    room.position.y = 5; env.add(room);
    const panel = (w, h, d, color, k, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k) }));
      m.position.set(x, y, z); env.add(m);
    };
    // grande cornice di luce sopra il tavolo
    panel(4, 0.15, 0.3, 0xffffff, 4, 0, 4.2, -3);
    panel(4, 0.15, 0.3, 0xffffff, 4, 0, 4.2, 3);
    panel(0.3, 0.15, 6, 0xffffff, 4, -2, 4.2, 0);
    panel(0.3, 0.15, 6, 0xffffff, 4, 2, 4.2, 0);
    // strisce colorate sulle pareti
    for (let i = -3; i <= 3; i++) {
      panel(0.15, 5, 0.15, 0x2ef2ff, 5, i * 3.5, 2, -14.8);
      panel(0.15, 5, 0.15, 0xff3dcb, 5, i * 3.5, 2, 14.8);
    }
    panel(0.2, 0.2, 26, 0x2ef2ff, 4, -11.5, 0, 0);
    panel(0.2, 0.2, 26, 0x8a5cff, 4, 11.5, 0, 0);
    const pm = new THREE.PMREMGenerator(this.r);
    this.envTex = pm.fromScene(env, 0.035).texture;
    this.scene.environment = this.envTex;
    this.scene.environmentIntensity = 0.75;
    pm.dispose();
  }

  buildLights() {
    const s = this.scene;
    s.add(new THREE.HemisphereLight(0x9a8cff, 0x0b0a18, 0.45));
    // luce principale quasi dall'alto: ombre nette di pallina e racchette
    const key = this.key = new THREE.DirectionalLight(0xffffff, 1.9);
    key.position.set(0.5, 7, 1.0);
    key.target.position.set(0, 0, 0);
    key.castShadow = true;
    const sc = key.shadow.camera;
    sc.left = -1.9; sc.right = 1.9; sc.top = 3.0; sc.bottom = -3.0; sc.near = 2; sc.far = 12;
    key.shadow.bias = -0.0005; key.shadow.normalBias = 0.015;
    s.add(key, key.target);
    // seconda luce morbida dal fondo, senza ombre: dà volume a palla e
    // racchette. I riflessi colorati dei lati arrivano dalla mappa d'ambiente.
    const fill = new THREE.DirectionalLight(0xbfd4ff, 0.55);
    fill.position.set(-2, 3, -5);
    s.add(fill);
  }

  // ------------------------------------------------------------ arena
  // Campo all'aperto nella Serpentara di notte, in stile wireframe neon:
  // pavimento a griglia che riflette, transenne con la scritta che scorre e,
  // attorno, i palazzi disegnati con contorni di luce e finestre accese.
  // I palazzi per ora sono provvisori: arriveranno quelli veri della mappa.
  buildArena() {
    const s = this.scene;
    // specchio sotto, superficie lucida semitrasparente sopra
    this.mirror = new Reflector(new THREE.PlaneGeometry(60, 60), {
      textureWidth: 512, textureHeight: 512, color: 0x4a4466, clipBias: 0.003,
    });
    this.mirror.userData.keep = true;
    this.mirror.rotation.x = -Math.PI / 2; this.mirror.position.y = F - 0.002;
    s.add(this.mirror);
    const grid = (bg) => canvasTex(512, 512, (g, w, h) => {
      g.fillStyle = bg; g.fillRect(0, 0, w, h);
      if (bg !== '#000000') {          // grana dell'asfalto
        g.globalAlpha = 0.07;
        for (let i = 0; i < 6000; i++) { g.fillStyle = i % 2 ? '#000' : '#a9a3d6'; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
        g.globalAlpha = 1;
      }
      g.strokeStyle = 'rgba(138,92,255,0.22)'; g.lineWidth = 2;
      for (let x = 128; x < w; x += 128) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); g.beginPath(); g.moveTo(0, x); g.lineTo(w, x); g.stroke(); }
      g.strokeStyle = 'rgba(46,242,255,0.38)'; g.lineWidth = 3; g.strokeRect(1.5, 1.5, w - 3, h - 3);
    });
    // Pavimento: lastre scure e lucide con la griglia al neon. Riflessi delle
    // transenne, luce del tavolo e onda del punto sono calcolati nello shader:
    // costa meno di un materiale vero con le ombre, e copre mezzo schermo.
    this.floorU = { fogC: { value: new THREE.Color() }, fogD: { value: 0 }, base: { value: screen(0x0b0922) }, c0: { value: new THREE.Color(0x2ef2ff) }, c1: { value: new THREE.Color(0xff3dcb) }, wc: { value: new THREE.Color() },
      time: { value: 0 }, heat: { value: 0 }, wave: { value: 1 }, k: { value: 1 }, alpha: { value: 1 }, fk: { value: 0 } };
    this.floorTop = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.ShaderMaterial({ uniforms: this.floorU,
      vertexShader: 'varying vec3 w; void main(){ vec4 p = modelMatrix * vec4(position, 1.0); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
      fragmentShader: `uniform vec3 fogC, base, c0, c1, wc; uniform float fogD, time, heat, wave, k, alpha; uniform int fk; varying vec3 w;
        float rnd(vec2 p){ vec3 a = fract(vec3(p.xyx) * 0.1031); a += dot(a, a.yzx + 33.33); return fract((a.x + a.y) * a.z); }
        float lines(vec2 p, float s, float t){ vec2 g = abs(fract(p / s - 0.5) - 0.5) * s, a = fwidth(p) + 0.0001, l = 1.0 - smoothstep(vec2(t), t + a * 1.3, g); return max(l.x, l.y) * (1.0 - smoothstep(0.12, 0.5, max(a.x, a.y) / s)); }
        void main(){
          vec2 p = w.xz; vec3 V = normalize(w - cameraPosition); float gl = 1.0 + V.y, d = length(max(abs(p) - vec2(0.76, 1.37), 0.0)), near = smoothstep(-2.2, 2.2, p.y);
          vec3 neon = mix(c1, c0, near), col = base * (0.72 + 0.5 * rnd(floor(p) + 7.0)) * (1.0 - 0.72 * exp(-d * 2.6));
          float g1 = lines(p, 1.0, 0.004), g4 = lines(p - 2.0, 4.0, 0.012);
          if (fk == 0) col += (vec3(0.22, 0.10, 0.95) * 0.13 * g1 + mix(vec3(0.22, 0.10, 0.95), neon, 0.6) * 0.42 * g4) * (1.0 + heat * 1.6);
          else {                                                  // pavimenti del tetto di casa (decor.js): scuri, la pallina si vede sempre
            float sh = 1.0 - 0.72 * exp(-d * 2.6), px = max(fwidth(p.x), fwidth(p.y)); vec3 f;
            if (fk == 1) { float i = floor(p.x / 0.24), y = p.y / 2.6 + rnd(vec2(i, 3.0)) * 5.0, j = floor(y); vec2 e = vec2(abs(fract(p.x / 0.24) - 0.5) * 0.24, abs(fract(y) - 0.5) * 2.6); float gap = max(smoothstep(0.112 - px, 0.118, e.x), smoothstep(1.294 - px, 1.298, e.y)) * (1.0 - smoothstep(0.05, 0.16, px)); f = mix(vec3(0.030, 0.013, 0.008), vec3(0.062, 0.028, 0.014), rnd(vec2(i, j + 9.0))) * (0.92 + 0.16 * sin(p.y * 7.0 + 9.0 * rnd(vec2(i, j)) + 2.0 * sin(p.x * 40.0)) * (1.0 - smoothstep(0.01, 0.05, px))); f *= 1.0 - 0.8 * gap; }
            else if (fk == 2) { float st = clamp(sin(p.y * 3.14159 * 0.8) / max(fwidth(p.y) * 2.6, 0.02), -1.0, 1.0); f = vec3(0.006, 0.040, 0.016) * (1.0 + 0.24 * st) * (1.0 + (rnd(floor(p * 34.0)) - 0.5) * 0.8 * (1.0 - smoothstep(0.012, 0.05, px))); }
            else if (fk == 3) { vec2 s = clamp(sin(p * 3.14159) / max(fwidth(p) * 3.3, vec2(0.02)), -1.0, 1.0); f = mix(vec3(0.007, 0.006, 0.020), vec3(0.060, 0.052, 0.110), 0.5 + 0.5 * s.x * s.y) + vec3(0.09, 0.035, 0.26) * 0.25 * gl * gl; }
            else if (fk == 4) { vec2 q = p * 1.55, s = vec2(1.0, 1.7320508), a1 = mod(q, s) - s * 0.5, a2 = mod(q - s * 0.5, s) - s * 0.5, a = dot(a1, a1) < dot(a2, a2) ? a1 : a2, id = floor((q - a) * 2.0 + 0.5); a = abs(a); float b = 0.5 - max(a.x, dot(a, vec2(0.5, 0.8660254))), r1 = rnd(id + 5.0), on = smoothstep(0.80, 1.0, sin(time * 0.5 + r1 * 40.0) * 0.5 + 0.5) * step(0.35, r1); f = vec3(0.010, 0.008, 0.030) + neon * (0.30 * (1.0 - smoothstep(0.012, 0.012 + px * 2.4, b)) * (1.0 - smoothstep(0.10, 0.4, px)) + 0.085 * on * smoothstep(0.02, 0.16, b)) * (1.0 + heat); }
            else if (fk == 5) { vec2 q = p * 1.5; float t = time * 0.35; for (int i = 0; i < 3; i++) q += vec2(sin(q.y * 1.3 + t + float(i)), cos(q.x * 1.5 - t * 0.8 + float(i) * 2.0)) * 0.45; float c = pow(max(1.0 - abs(sin(q.x + q.y * 0.7)), 0.0), 5.0); f = vec3(0.003, 0.030, 0.052) + vec3(0.02, 0.30, 0.42) * c * 0.34 + vec3(0.05, 0.10, 0.18) * 0.5 * gl * gl + vec3(0.10, 0.25, 0.32) * 0.35 * lines(p, 2.0, 0.008); }
            else { vec2 q = p * 5.0, i = floor(q), e = fract(q) - 0.5; float s = rnd(i), o = rnd(i + 31.0); e -= (vec2(rnd(i + 3.0), rnd(i + 17.0)) - 0.5) * 0.6; float cl = 0.5 + 0.5 * sin(p.x * 0.55 + 1.6 * sin(p.y * 0.32) + 0.6 * sin(p.y * 1.1 + 2.0)); f = mix(vec3(0.004, 0.004, 0.018), vec3(0.050, 0.020, 0.095), cl * cl) + mix(vec3(0.7, 0.85, 1.0), vec3(1.0, 0.75, 0.55), o) * step(0.80, s) * (1.0 - smoothstep(0.03, 0.05 + px * 5.0, length(e))) * (0.30 + 0.20 * sin(time * (0.6 + o) + s * 60.0)) * (1.0 - smoothstep(0.05, 0.2, px)) + neon * 0.16 * g4; }
            col = f * sh;
          }
          col += neon * 0.10 * exp(-d * 1.25) * smoothstep(0.0, 0.25, d) + vec3(0.09, 0.035, 0.26) * 0.55 * gl * gl * gl;
          if (abs(p.x) < 4.0 && abs(p.y) < 7.0) {                // riflesso delle transenne luminose
            vec3 R = vec3(V.x, -V.y, V.z); float tz = (7.0 - (R.z < 0.0 ? -p.y : p.y)) / max(abs(R.z), 0.0005), tx = (4.0 - (R.x < 0.0 ? -p.x : p.x)) / max(abs(R.x), 0.0005), t = clamp(min(tz, tx), 0.0, 40.0), h = R.y * t;
            vec3 e = vec3(p.x, 0.0, p.y) + R * t; float u = tz < tx ? e.x : e.z, b = 0.03 + 0.035 * t, s = (h - 0.63) / b;
            col += mix(c1, c0, step(0.0, e.z)) * (0.55 * exp(-s * s) + 0.10 * smoothstep(0.08, 0.2, h) * (1.0 - smoothstep(0.42, 0.56, h)) * (0.4 + rnd(vec2(floor(u * 5.0 - time * 1.7), 3.0)))) * (0.22 + 0.78 * gl * gl) * exp(-t * 0.10);
          }
          // campo di gara: bordo luminoso e metà campo, disegnati qui per restare netti a ogni distanza
          vec2 q = abs(p) - vec2(3.88, 6.88), fw = fwidth(p) + 0.0005; float e0 = max(q.x, q.y), aw = q.x > q.y ? fw.x : fw.y;
          vec3 cc = p.y < 0.0 ? mix(vec3(0.25, 0.10, 1.0), c1, -p.y / 7.0) : mix(vec3(0.25, 0.10, 1.0), c0, p.y / 7.0);
          col += cc * (0.62 * (1.0 - smoothstep(0.03, 0.03 + aw * 1.4, abs(e0))) + 0.10 * exp(-abs(e0) * 7.0)) + step(e0, 0.0) * vec3(0.012, 0.004, 0.05);
          col += vec3(0.48, 1.0, 0.045) * 0.20 * step(q.x, 0.0) * (1.0 - smoothstep(0.012, 0.012 + fw.y * 1.4, abs(p.y)));
          float r = (length(p) - wave * 11.0) / 0.45; col += wc * exp(-r * r) * (1.0 - wave) * (0.25 + g1 + g4);
          float f = length(w - cameraPosition) * fogD; gl_FragColor = vec4(clamp(mix(fogC, col * k, exp(-f * f)), 0.0, 8.0), alpha); }` }));
    this.floorTop.rotation.x = -Math.PI / 2; this.floorTop.position.y = F;
    this.floorTop.userData.keep = this.floorTop.userData.noRefl = true;
    s.add(this.floorTop);
    // terreno oltre il campo, fino ai palazzi
    const farTex = grid('#05040f');
    farTex.wrapS = farTex.wrapT = THREE.RepeatWrapping; farTex.repeat.set(70, 70);
    const far = new THREE.Mesh(new THREE.RingGeometry(29, 280, 64, 1), new THREE.MeshBasicMaterial({ map: farTex, color: 0x3b3466 }));
    const fuv = far.geometry.attributes.uv, fp = far.geometry.attributes.position;
    for (let i = 0; i < fuv.count; i++) fuv.setXY(i, fp.getX(i) / 560 + 0.5, fp.getY(i) / 560 + 0.5);
    far.rotation.x = -Math.PI / 2; far.position.y = F - 0.004; far.userData.noRefl = far.userData.keep = true;
    s.add(far);
    this.generic = [far];      // fondale provvisorio, finché la mappa non è pronta

    // transenne con striscia LED e scritta che scorre
    this.leds = [[], []];
    const lc = document.createElement('canvas'); lc.width = 2048; lc.height = 64;
    const ledTex = new THREE.CanvasTexture(lc); ledTex.colorSpace = THREE.SRGBColorSpace;
    this.drawLed = () => {
      const g = lc.getContext('2d'), w = lc.width, h = lc.height;
      g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
      g.font = "900 34px Orbitron, 'Chakra Petch', system-ui, sans-serif"; g.textBaseline = 'middle'; g.fillStyle = '#fff';
      // le parole riempiono la striscia in un giro esatto: la giuntura non si vede
      const T = this.theme, all = T ? [T.sign, 'SERPENTARA SMASH', T.sign, 'ROMA · MUNICIPIO III'] : ['SERPENTARA SMASH', 'ROMA · MUNICIPIO III', 'SERPENTARA SMASH', 'S1 · S2'];
      const wid = (t) => g.measureText(t).width + 104, words = []; let W = 0;
      for (let i = 0; i < 12; i++) { const t = all[i % all.length]; if (i % 2 === 0 && W + wid(t) + wid(all[(i + 1) % all.length]) > w * 1.12 && i) break; words.push(t); W += wid(t); }
      g.save(); g.scale(w / W, 1); let x = 20;
      for (const t of words) { g.fillText(t, x, h / 2 + 2); x += wid(t) - 64; g.fillText('◆', x, h / 2); x += 64; }
      g.restore();
      ledTex.needsUpdate = true;
      for (const m of this.leds[1]) if (m.map) m.map.needsUpdate = true;
    };
    this.drawLed();
    ledTex.wrapS = THREE.RepeatWrapping;
    this.ledTex = ledTex;
    const panelMat = new THREE.MeshStandardMaterial({ color: 0x0a0820, roughness: 0.3, metalness: 0.6 });
    const sideMats = [0, 1].map((side) => {
      const map = side ? ledTex.clone() : ledTex;
      map.wrapS = THREE.RepeatWrapping; map.needsUpdate = true;
      const scr = new THREE.MeshBasicMaterial({ map, color: 0xffffff });
      const strip = emissive(0xffffff, 1);
      this.leds[side].push(strip, scr);
      return { scr, strip };
    });
    const addBar = (len, x, z, rot, side) => {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(len, 0.62, 0.06), panelMat);
      body.position.y = F + 0.31; g.add(body);
      const sg = new THREE.PlaneGeometry(len - 0.1, 0.32);
      const uv = sg.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * len / 7);
      const scr = new THREE.Mesh(sg, sideMats[side].scr);
      scr.position.set(0, F + 0.33, 0.032 * (z > 0 || x > 0 ? -1 : 1)); scr.rotation.y = (z > 0 || x > 0) ? Math.PI : 0;
      g.add(scr);
      const strip = new THREE.Mesh(new THREE.BoxGeometry(len, 0.025, 0.07), sideMats[side].strip);
      strip.position.y = F + 0.635; g.add(strip);
      g.position.set(x, 0, z); g.rotation.y = rot;
      s.add(g);
    };
    addBar(8, 0, -7, 0, 1); addBar(8, 0, 7, 0, 0);
    addBar(7, -4, -3.5, Math.PI / 2, 1); addBar(7, 4, -3.5, Math.PI / 2, 1);
    addBar(7, -4, 3.5, Math.PI / 2, 0); addBar(7, 4, 3.5, Math.PI / 2, 0);

    this.heat = 0;
    this.buildSky();
    this.buildSkyline();
    this.buildProps();
    this.buildPlatform();

    // anello olografico sospeso sopra il tavolo
    this.holoRing = new THREE.Group();
    const hr1 = new THREE.Mesh(new THREE.TorusGeometry(2.4, 0.012, 8, 160), emissive(0x2ef2ff, 2.2));
    const hr2 = new THREE.Mesh(new THREE.TorusGeometry(2.55, 0.006, 8, 160), emissive(0xff3dcb, 1.8));
    hr1.rotation.x = hr2.rotation.x = Math.PI / 2;
    this.holoRing.add(hr1, hr2);
    this.holoRing.position.y = 2.9;
    this.holoRing.userData.keep = true;
    s.add(this.holoRing);

    // cornice di luce sopra il tavolo e fasci luminosi
    const frameMat = emissive(0xcfe0ff, 1.5);
    const fr = new THREE.Group();
    const bar = (w, d, x, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.06, d), frameMat); m.position.set(x, 0, z); fr.add(m); };
    bar(3.6, 0.08, 0, -2.9); bar(3.6, 0.08, 0, 2.9); bar(0.08, 5.8, -1.8, 0); bar(0.08, 5.8, 1.8, 0);
    fr.position.y = 3.6; fr.userData.keep = true; s.add(fr); this.rig = fr;   // keep: fusa con il resto non si potrebbe più spegnere
    const beamTex = canvasTex(4, 128, (g, w, h) => {
      const gr = g.createLinearGradient(0, 0, 0, h);
      gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
    });
    const beamMat = new THREE.MeshBasicMaterial({ map: beamTex, color: 0xb9a8ff, transparent: true, opacity: 0.03,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
    for (const [x, z] of [[-1.8, -2.9], [1.8, -2.9], [-1.8, 2.9], [1.8, 2.9]]) {
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 1.1, 4.3, 24, 1, true), beamMat);
      beam.position.set(x * 0.85, 3.6 - 2.15, z * 0.85);
      beam.userData.keep = beam.userData.noRefl = true;
      s.add(beam); (this.beams || (this.beams = [])).push(beam);
    }

    // maxischermi olografici con il punteggio: una sola texture per tutti e due
    this.screens = []; const boards = this.boards = new THREE.Group(); boards.userData.keep = true; s.add(boards);
    const c = document.createElement('canvas'); c.width = 1024; c.height = 384;
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    for (const z of [-14.6, 14.6]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 2.4), new THREE.MeshBasicMaterial({ map: t, color: new THREE.Color(1.3, 1.3, 1.3), fog: false }));
      m.position.set(0, F + 6.9, z); m.rotation.y = z > 0 ? Math.PI : 0;
      boards.add(m);
      const edge = new THREE.Mesh(new THREE.BoxGeometry(6.6, 2.6, 0.05), new THREE.MeshStandardMaterial({ color: 0x0a0820, metalness: 0.7, roughness: 0.3 }));
      edge.position.set(0, F + 6.9, z + (z > 0 ? 0.04 : -0.04)); boards.add(edge);
      for (const sx of [-1, 1]) {
        const pole = new THREE.Mesh(new THREE.BoxGeometry(0.07, 5.6, 0.07), new THREE.MeshStandardMaterial({ color: 0x14102a, metalness: 0.6, roughness: 0.4 }));
        pole.position.set(sx * 3, F + 2.8, z + (z > 0 ? 0.06 : -0.06)); boards.add(pole);
      }
      this.screens.push({ c, t });
    }
    this.setScore(null);
    // i caratteri del gioco arrivano dopo: si ridisegnano scritte e tabellone
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { this.drawLed(); this.drawSign(); this.scoreKey = null; this.setScore(this.scoreInfo || null); });

    // particelle di luce nell'aria
    const N = QUALITY.alta.dust;
    const pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 7; pos[i * 3 + 1] = F + Math.random() * 4.5; pos[i * 3 + 2] = (Math.random() - 0.5) * 11;
    }
    const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.dust = new THREE.Points(dg, new THREE.PointsMaterial({ size: 0.018, map: this.glow, color: 0xa98bff, transparent: true,
      opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.dust.userData.keep = this.dust.userData.noRefl = true;
    s.add(this.dust);
  }

  // Il campetto: recinzione metallica con il corrimano al neon, insegna
  // SERPENTARA sulla rete di fondo, lampioni e panchine. Oggetti solidi con
  // dettagli luminosi, non solo linee.
  buildProps() {
    const s = this.scene;
    const metal = new THREE.MeshStandardMaterial({ color: 0x1a1830, roughness: 0.35, metalness: 0.85 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x0d0b1e, roughness: 0.6, metalness: 0.3 });
    const box = (w, h, d, mat, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); s.add(m); return m; };
    // rete a maglie romboidali
    const link = canvasTex(128, 128, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      g.strokeStyle = 'rgba(190,180,235,0.85)'; g.lineWidth = 3;
      g.beginPath(); g.moveTo(0, 0); g.lineTo(w, h); g.moveTo(w, 0); g.lineTo(0, h); g.stroke();
    });
    link.wrapS = link.wrapT = THREE.RepeatWrapping;
    this.rails = [];
    const FH = 3.2, FX = 8, FZ = 10.5;
    const fence = (len, x, z, rot, rail) => {
      const tex = link.clone(); tex.needsUpdate = true; tex.repeat.set(len / 0.12, FH / 0.12);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(len, FH), new THREE.MeshBasicMaterial({ map: tex, color: 0xa49ce0, transparent: true,
        depthWrite: false, side: THREE.DoubleSide }));
      m.position.set(x, F + FH / 2, z); m.rotation.y = rot; m.userData.noRefl = true; s.add(m);
      const railM = emissive(rail, 1.8); this.rails.push(railM);
      const tube = new THREE.Mesh(new THREE.BoxGeometry(len, 0.05, 0.05), railM);
      tube.position.set(x, F + FH, z); tube.rotation.y = rot; tube.userData.noRefl = true; s.add(tube);   // nel riflesso i pali lo spezzavano in tanti trattini
      const n = Math.round(len / 2.6);
      for (let i = 0; i <= n; i++) {
        const k = -len / 2 + (i / n) * len;
        box(0.07, FH + 0.1, 0.07, metal, x + Math.cos(rot) * k, F + (FH + 0.1) / 2, z - Math.sin(rot) * k);
      }
    };
    fence(FX * 2, 0, -FZ, 0, 0xff3dcb); fence(FX * 2, 0, FZ, 0, 0x2ef2ff);
    fence(FZ * 2, -FX, 0, Math.PI / 2, 0x8a5cff); fence(FZ * 2, FX, 0, Math.PI / 2, 0x8a5cff);
    // insegna al neon sulla rete di fondo (dalla parte dell'avversario)
    const sc = document.createElement('canvas'); sc.width = 1536; sc.height = 432;
    const st = new THREE.CanvasTexture(sc); st.colorSpace = THREE.SRGBColorSpace; st.anisotropy = 8;
    this.drawSign = () => {
      const g = sc.getContext('2d'), w = sc.width, h = sc.height;
      g.clearRect(0, 0, w, h); g.textAlign = 'center'; g.textBaseline = 'middle';
      const C0 = this.theme ? this.theme.col : ['#2ef2ff', '#ff3dcb'];
      g.fillStyle = 'rgba(8, 5, 26, .93)'; g.fillRect(8, 8, w - 16, h - 16); g.strokeStyle = C0[0]; g.lineWidth = 6; g.globalAlpha = 0.8; g.strokeRect(11, 11, w - 22, h - 22); g.globalAlpha = 1;
      const neon = (txt, font, y, col) => {
        g.font = font; g.lineJoin = 'round';
        g.shadowColor = col; g.shadowBlur = 22; g.globalAlpha = 0.45; g.fillStyle = col; g.fillText(txt, w / 2, y); g.shadowBlur = 0; g.globalAlpha = 1;
        g.strokeStyle = col; g.lineWidth = 9; g.strokeText(txt, w / 2, y); g.fillStyle = '#ffffff'; g.fillText(txt, w / 2, y);
      };
      const T = this.theme, big = T ? T.sign : 'SERPENTARA', D = "Orbitron, 'Chakra Petch', system-ui, sans-serif";
      let px = 190; g.font = `900 ${px}px ${D}`;
      while (px > 60 && g.measureText(big).width > w - 80) { px -= 4; g.font = `900 ${px}px ${D}`; }
      neon(big, `900 ${px}px ${D}`, h * 0.4, T ? T.col[1] : '#ff3dcb');
      neon(T ? 'SERPENTARA SMASH' : 'S  M  A  S  H', `900 ${T ? 60 : 84}px ${D}`, h * 0.83, T ? T.col[0] : '#2ef2ff');
      st.needsUpdate = true;
    };
    this.drawSign();
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 1.46), new THREE.MeshBasicMaterial({ map: st, color: new THREE.Color(0.62, 0.62, 0.62),
      transparent: true, depthWrite: false, fog: false }));
    sign.position.set(0, F + 1.65, -FZ + 0.06); sign.userData.noRefl = true; s.add(sign);
    // lampioni agli angoli: palo, braccio e testa luminosa con il cono di luce
    const coneTex = canvasTex(4, 128, (g, w, h) => {
      const gr = g.createLinearGradient(0, 0, 0, h);
      gr.addColorStop(0, 'rgba(255,255,255,0.8)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
    });
    const coneMat = new THREE.MeshBasicMaterial({ map: coneTex, color: 0xffd9b0, transparent: true, opacity: 0.05, blending: THREE.AdditiveBlending,
      depthWrite: false, side: THREE.DoubleSide, fog: false });
    const headMat = emissive(0xfff1dc, 3), ringMat = emissive(0x2ef2ff, 2);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const x = sx * (FX - 0.5), z = sz * (FZ - 0.5), H = 6.2;
      box(0.14, H, 0.14, metal, x, F + H / 2, z);
      box(0.22, 0.4, 0.22, dark, x, F + 0.2, z);
      box(0.18, 0.05, 0.18, ringMat, x, F + 2.4, z);
      const ax = -sx * 0.6;
      box(1.2, 0.08, 0.1, metal, x + ax, F + H - 0.05, z);
      box(0.5, 0.1, 0.28, dark, x + ax * 1.8, F + H - 0.1, z);
      box(0.44, 0.02, 0.22, headMat, x + ax * 1.8, F + H - 0.16, z);
      const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 2.2, H - 0.2, 20, 1, true), coneMat);
      cone.position.set(x + ax * 1.8, F + (H - 0.2) / 2, z); cone.userData.keep = cone.userData.noRefl = true; s.add(cone);
    }
    // panchine ai lati, con la luce sotto il sedile
    const glowMat = emissive(0x8a5cff, 1.6);
    for (const sx of [-1, 1]) for (const z of [-2.2, 2.2]) {
      const x = sx * 6.3;
      box(0.5, 0.07, 2.2, dark, x, F + 0.45, z);
      box(0.08, 0.45, 2.2, dark, x + sx * 0.25, F + 0.72, z);
      for (const dz of [-0.9, 0.9]) box(0.42, 0.42, 0.08, metal, x, F + 0.21, z + dz);
      box(0.04, 0.02, 2.1, glowMat, x - sx * 0.2, F + 0.4, z);
    }
  }

  // piattaforma del campo: fianchi scuri con una linea di luce sul bordo
  buildPlatform() {
    const g = this.platform = new THREE.Group(); g.userData.keep = true; g.visible = false;
    const side = new THREE.MeshStandardMaterial({ color: 0x100d24, roughness: 0.7, metalness: 0.3 });
    this.platEdge = emissive(0x2ef2ff, 1.6);
    for (const [w, d, x, z] of [[16.6, 0.12, 0, 10.8], [16.6, 0.12, 0, -10.8], [0.12, 21.6, 8.3, 0], [0.12, 21.6, -8.3, 0]]) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, 5, d), side); b.position.set(x, F - 2.51, z); b.userData.noRefl = true; g.add(b);
      const e = new THREE.Mesh(new THREE.BoxGeometry(w + 0.06, 0.05, d + 0.06), this.platEdge); e.position.set(x, F - 0.06, z); e.userData.noRefl = true; g.add(e);
    }
    this.platSides = g.children.filter((o) => o.geometry.parameters.height === 5);
    // sui tetti: quattro bracci e i propulsori che tengono sospesa la piattaforma
    const py = this.pylons = new THREE.Group(); py.visible = false; py.userData.keep = true;
    for (const x of [-7.4, 7.4]) for (const z of [-9.8, 9.8]) {
      const c = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.4, 0.9, 20), side); c.position.set(x * 1.13, F - 0.5, z * 1.1); c.userData.noRefl = true; py.add(c);
      const e = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.045, 8, 32), this.platEdge); e.rotation.x = Math.PI / 2; e.position.set(x * 1.13, F - 0.02, z * 1.1); e.userData.noRefl = true; py.add(e);
    }
    g.add(py);
    this.scene.add(g);
  }
  // regola "Blackout": si spengono le luci del campo, restano i neon e la palla
  setDark(on) {
    this.dark = on;
    this.scene.traverse((o) => { if (o.isLight) { if (o.userData.k0 === undefined) o.userData.k0 = o.intensity; o.intensity = o.userData.k0 * (on ? 0.28 : 1); } });
    if (this.scene.environmentIntensity !== undefined) this.scene.environmentIntensity = on ? 0.25 : 0.75;
  }

  // Cielo notturno: sfumatura viola verso l'orizzonte e stelle.
  buildSky() {
    const s = this.scene;
    const dome = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: this.skyU = { top: { value: new THREE.Color(0x020110) }, hor: { value: new THREE.Color(0x1d0b40) }, glow: { value: new THREE.Color(0x6a1f7a) }, sk: { value: 0 }, sd: { value: 1 }, t: { value: 0 } },
      vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform vec3 top, hor, glow; uniform int sk; uniform float t, sd; varying vec3 d;
        float h1(float n){ return fract(sin(n) * 43758.5453); }
        float ns(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); float n = i.x + i.y * 57.0; return mix(mix(h1(n), h1(n + 1.0), f.x), mix(h1(n + 57.0), h1(n + 58.0), f.x), f.y); }
        // cieli del tetto di casa (decor.js): si guarda verso -z
        vec3 extra(vec3 v){
          vec2 q = vec2(atan(v.x, -v.z), v.y); vec3 c = vec3(0.0);
          if (sk == 1) { for (int i = 0; i < 2; i++) { float f = float(i), T = t / (6.0 + f * 3.7) + f * 0.4, n = floor(T) + f * 71.0, u = fract(T) * 7.0; vec2 a = vec2((h1(n) - 0.5) * 2.4, 0.30 + 0.34 * h1(n + 5.0)), g = normalize(vec2(h1(n + 9.0) > 0.5 ? 1.0 : -1.0, -0.42)); vec2 p = q - a - g * u * 0.55; float s = dot(p, g), l = abs(p.x * g.y - p.y * g.x); c += vec3(0.75, 0.88, 1.0) * step(s, 0.0) * exp(s * 9.0) * exp(-l * l * 160000.0) * 1.5 * smoothstep(0.0, 0.15, u) * (1.0 - smoothstep(0.75, 1.15, u)); } }
          else if (sk == 2) { vec3 m = normalize(vec3(-0.42, 0.30, -1.0)), r = normalize(cross(m, vec3(0.0, 1.0, 0.0))), e = cross(r, m); vec2 p = vec2(dot(v, r), dot(v, e)) / 0.105; float l = length(p), f = step(0.0, dot(v, m)); float n = ns(p * 2.2 + 7.0) * 0.6 + ns(p * 5.0 + 3.0) * 0.4; vec3 b = mix(vec3(0.42, 0.44, 0.56), vec3(0.92, 0.90, 0.84), smoothstep(0.30, 0.62, n)) * (0.62 + 0.38 * smoothstep(-1.0, 0.8, p.x * 0.7 + p.y * 0.6)); c = f * (b * (1.0 - smoothstep(0.975, 1.0, l)) + vec3(0.30, 0.30, 0.52) * exp(-max(l - 1.0, 0.0) * 1.7) * 0.36 * smoothstep(0.98, 1.02, l)); }
          else if (sk == 3) { for (int i = 0; i < 3; i++) { float f = float(i), x = q.x * (1.5 + f * 0.4) + f * 2.1, y0 = 0.17 + f * 0.085 + 0.075 * sin(x * 1.7 + t * 0.10 + f) + 0.045 * sin(x * 3.9 - t * 0.14), y = q.y - y0, r = ns(vec2(x * 9.0 + t * 0.25, f * 7.0)) * 0.65 + ns(vec2(x * 23.0 - t * 0.35, f * 3.0)) * 0.35; float k = smoothstep(-0.012, 0.012, y) * exp(-max(y, 0.0) * (6.5 + 3.0 * r)) * (0.25 + 1.1 * r * r); c += mix(vec3(0.05, 0.95, 0.48), vec3(0.50, 0.14, 0.95), clamp(y * 4.5, 0.0, 1.0)) * k * (0.40 - f * 0.08); } }
          else if (sk == 4) { float n = ns(q * vec2(3.0, 7.0) + vec2(t * 0.02, 0.0)) * 0.6 + ns(q * vec2(7.0, 15.0) - vec2(t * 0.03, 0.0)) * 0.4; c = vec3(0.075, 0.060, 0.130) * n * smoothstep(-0.05, 0.25, q.y); }
          else if (sk == 5) { for (int i = 0; i < 3; i++) { float f = float(i), T = t / (4.6 + f * 1.3) + f * 0.37, n = floor(T) + f * 53.0, u = fract(T) * 1.25; vec2 p = q - vec2((h1(n) - 0.5) * 1.9, 0.20 + 0.16 * h1(n + 3.0)); float l = length(p), R = 0.17 * (1.0 - exp(-u * 4.0)) * (0.7 + 0.5 * h1(n + 7.0)), a = atan(p.y, p.x) / 6.2831853 * 28.0, w = abs(fract(a) - 0.5) / 14.0 * 3.14159 * max(l, 0.01); float s = exp(-w * w * 90000.0) * smoothstep(R * 0.35, R, l) * (1.0 - smoothstep(R, R + 0.006, l)) * (0.45 + 0.55 * sin(l * 260.0 - t * 9.0 + floor(a) * 2.4)); s = max(s, 0.0); vec3 k = h1(n + 11.0) < 0.33 ? vec3(1.0, 0.28, 0.72) : h1(n + 11.0) < 0.66 ? vec3(0.25, 0.85, 1.0) : vec3(1.0, 0.76, 0.30); c += k * s * (1.0 - smoothstep(0.35, 1.0, u)) * smoothstep(0.0, 0.1, u) * 1.25 + k * exp(-l * l * 140.0) * 0.10 * (1.0 - smoothstep(0.05, 0.6, u)); } }
          return c; }
        void main(){ float h = d.y; vec3 c = mix(hor, top, smoothstep(-0.02, 0.5, h)); c += glow * exp(-abs(h) * 16.0) * 0.45; if (sk > 0 && h > -0.02) c += extra(normalize(d * vec3(sd, 1.0, sd))); gl_FragColor = vec4(c, 1.0); }`,
    }));
    dome.userData.keep = dome.userData.noRefl = true;
    dome.renderOrder = -1;
    s.add(dome);
    const n = 900, p = new Float32Array(n * 3);
    let seed = 3; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < n; i++) {
      const a = rnd() * Math.PI * 2, y = 0.12 + rnd() * 0.85, r = Math.sqrt(1 - y * y);
      p.set([Math.cos(a) * r * 850, y * 850, Math.sin(a) * r * 850], i * 3);
    }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(p, 3));
    const stars = new THREE.Points(sg, new THREE.PointsMaterial({ size: 1.4, sizeAttenuation: false, color: 0x8f86c8, fog: false }));
    stars.userData.keep = stars.userData.noRefl = true;
    s.add(stars);
  }

  // Palazzi del quartiere in wireframe neon (provvisori): le torri con il
  // grande semicerchio davanti, palazzi in linea ai lati e alle spalle.
  // Più lo scambio è lungo, più i contorni si accendono (vedi animateArena).
  buildSkyline() {
    const s = this.scene;
    const A = [], Ac = [], B = [], Bc = [], fills = [];
    const C = { cyan: new THREE.Color(0x2ef2ff), mag: new THREE.Color(0xff3dcb), violet: new THREE.Color(0x8a5cff), warm: new THREE.Color(0xffb35c) };
    let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const push = (arr, carr, ax, ay, az, bx, by, bz, ca, cb) => { arr.push(ax, ay, az, bx, by, bz); carr.push(ca.r, ca.g, ca.b, cb.r, cb.g, cb.b); };
    const box = (x, z, w, d, h, rot, col, arr, carr) => {
      const c = Math.cos(rot), sn = Math.sin(rot);
      const P = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map(([lx, lz]) => [x + lx * c - lz * sn, z + lx * sn + lz * c]);
      const y0 = F, y1 = F + h;
      // più lontano = più tenue, così la profondità si legge anche senza nebbia sulle linee
      const fade = clamp(1.15 - Math.hypot(x, z) / 420, 0.55, 1);
      const lo = col.clone().multiplyScalar(0.5 * fade), mid = col.clone().multiplyScalar(0.5 * fade), hi = col.clone().multiplyScalar(1.25 * fade);
      fills.push({ x, y: (y0 + y1) / 2, z, w, h, d, rot });
      fills[fills.length - 1].col = col;
      for (let i = 0; i < 4; i++) {
        const [ax, az] = P[i], [bx, bz] = P[(i + 1) % 4];
        push(arr, carr, ax, y1, az, bx, y1, bz, hi, hi);
        if (h > 30) push(arr, carr, ax, y0, az, ax, y1, az, lo.clone().multiplyScalar(0.4), mid);
      }
    };
    // le torri, con il semicerchio che le abbraccia da dietro
    const T = [0, -150];
    [[-28, -138], [-10, -132], [10, -132], [28, -138], [-19, -158], [0, -152], [19, -158]].forEach(([x, z], i) =>
      box(x, z, 15, 15, 38 + (i % 3) * 6, 0, C.cyan, A, Ac, 0.4));
    for (let i = 0; i < 26; i++) {
      const a = Math.PI * (0.04 + i / 25 * 0.92), r = 54;
      box(T[0] + Math.cos(a) * r, T[1] - Math.sin(a) * r * 0.7, 12.5, 11, 21, Math.atan2(Math.cos(a) * 0.7, Math.sin(a)), C.mag, B, Bc, 0.38);
    }
    // palazzi in linea più vicini, davanti alle torri
    for (let k = 0; k < 7; k++) box(-105 + k * 35 + rnd() * 8, -95 - rnd() * 18, 26 + rnd() * 14, 11, 12 + Math.floor(rnd() * 3) * 3, 0.12 * (rnd() - 0.5), C.violet, A, Ac, 0.32);
    // palazzi in linea ai lati e alle spalle
    for (const sx of [-1, 1]) {
      for (let k = 0; k < 4; k++) box(sx * (44 + rnd() * 18), -40 + k * 34 + rnd() * 8, 11, 46 + rnd() * 24, 15 + Math.floor(rnd() * 4) * 3, 0.1 * (rnd() - 0.5), C.violet, A, Ac, 0.3);
      for (let k = 0; k < 5; k++) box(sx * (80 + rnd() * 30), -70 + k * 45 + rnd() * 10, 12 + rnd() * 10, 18 + rnd() * 30, 9 + Math.floor(rnd() * 5) * 3, rnd() * 3, C.violet, A, Ac, 0.25);
    }
    for (let k = 0; k < 6; k++) box(-60 + k * 24 + rnd() * 6, 58 + rnd() * 30, 30 + rnd() * 20, 11, 15 + Math.floor(rnd() * 4) * 3, 0.15 * (rnd() - 0.5), C.violet, B, Bc, 0.3);

    // facciate: muro scuro con marcapiani e finestre accese (calde, ciano o
    // magenta) calcolate nello shader, senza geometria in più
    const facade = new THREE.ShaderMaterial({
      polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
      uniforms: { fogC: { value: new THREE.Color(0x0c0726) }, fogD: { value: 0.0062 }, floorY: { value: F } },
      vertexShader: `varying vec3 w; varying vec3 n; varying vec3 tint;
        void main(){ vec4 p = modelMatrix * instanceMatrix * vec4(position, 1.0); w = p.xyz; tint = instanceColor;
          n = normalize(mat3(modelMatrix * instanceMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * p; }`,
      fragmentShader: `uniform vec3 fogC; uniform float fogD, floorY; varying vec3 w; varying vec3 n; varying vec3 tint;
        float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        void main(){
          vec3 col;
          float yb = w.y - floorY;
          if (n.y > 0.5) col = vec3(0.022, 0.02, 0.05) + tint * 0.02;
          else {
            vec2 t = normalize(vec2(-n.z, n.x));
            float u = dot(w.xz, t), side = dot(n.xz, vec2(3.1, 7.7));
            vec2 cell = vec2(floor(u / 3.3), floor(yb / 3.0)), f = vec2(fract(u / 3.3), fract(yb / 3.0));
            float win = step(0.2, f.x) * step(f.x, 0.8) * step(0.3, f.y) * step(f.y, 0.8) * step(1.0, cell.y);
            vec3 wall = mix(vec3(0.03, 0.026, 0.07), vec3(0.055, 0.045, 0.12), clamp(yb / 45.0, 0.0, 1.0));
            wall += tint * (1.0 - smoothstep(0.0, 0.05, f.y)) * 0.06;
            float r = h21(cell + side), on = step(0.5, h21(cell * 1.7 + side + 3.1));
            vec3 lit = r < 0.6 ? vec3(1.0, 0.62, 0.3) : (r < 0.84 ? vec3(0.2, 0.9, 1.0) : vec3(1.0, 0.28, 0.8));
            vec3 glass = vec3(0.02, 0.025, 0.06) + lit * on * (0.55 + 0.9 * h21(cell + side + 9.0));
            col = mix(wall, glass, win);
          }
          float dist = length(w - cameraPosition), fo = 1.0 - exp(-fogD * fogD * dist * dist);
          gl_FragColor = vec4(mix(col, fogC, fo * 0.85), 1.0);
        }`,
    });
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), facade, fills.length);
    const m4 = new THREE.Matrix4(), qt = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), sc = new THREE.Vector3();
    fills.forEach((f, i) => { qt.setFromAxisAngle(up, -f.rot); m4.compose(v.set(f.x, f.y, f.z), qt, sc.set(f.w, f.h, f.d)); im.setMatrixAt(i, m4); im.setColorAt(i, f.col); });
    im.userData.keep = im.userData.noRefl = true;
    s.add(im); this.generic.push(im);
    this.lineMats = [];
    this.tierLine = [[A, Ac], [B, Bc]].map(([arr, carr]) => {
      const g = new LineSegmentsGeometry(); g.setPositions(arr); g.setColors(carr);
      const mat = new LineMaterial({ vertexColors: true, linewidth: 1.6, transparent: true, depthWrite: false, fog: false });
      const l = new LineSegments2(g, mat); l.userData.keep = l.userData.noRefl = true; l.renderOrder = 1;
      s.add(l); this.lineMats.push(mat); this.generic.push(l);
      return mat;
    });
  }

  // Maxischermo: nomi e punteggio (null = titolo del gioco).
  setScore(info) {
    // ridisegnare e ricaricare la texture costa: solo se è cambiato qualcosa
    const key = JSON.stringify(info);
    if (key === this.scoreKey) return;
    this.scoreKey = key; this.scoreInfo = info;
    for (const sc of this.screens.slice(0, 1)) {
      const g = sc.c.getContext('2d'), w = sc.c.width, h = sc.c.height;
      const D = "Orbitron, 'Chakra Petch', system-ui, sans-serif", B = "'Chakra Petch', system-ui, sans-serif";
      g.fillStyle = '#05040f'; g.fillRect(0, 0, w, h);
      g.globalAlpha = 0.18; g.fillStyle = '#8a5cff';
      for (let y = 0; y < h; y += 6) g.fillRect(0, y, w, 1);   // righe da schermo
      g.globalAlpha = 1;
      const gr = g.createLinearGradient(0, 0, w, 0);
      gr.addColorStop(0, '#2ef2ff'); gr.addColorStop(1, '#ff3dcb');
      g.strokeStyle = gr; g.lineWidth = 8; g.strokeRect(10, 10, w - 20, h - 20);
      g.textAlign = 'center'; g.textBaseline = 'middle';
      if (!info) {
        g.fillStyle = '#ffffff'; g.font = `900 96px ${D}`;
        g.fillText('SERPENTARA', w / 2, h / 2 - 34);
        g.fillStyle = '#b8ff3c'; g.font = `900 74px ${D}`;
        g.fillText('S M A S H', w / 2, h / 2 + 66);
      } else {
        g.font = `700 44px ${B}`;
        g.fillStyle = '#9ff7ff'; g.fillText(info.names[0].toUpperCase(), w * 0.25, 80);
        g.fillStyle = '#ffb3ec'; g.fillText(info.names[1].toUpperCase(), w * 0.75, 80);
        g.font = `900 170px ${D}`;
        g.fillStyle = '#2ef2ff'; g.fillText(String(info.score[0]), w * 0.25, h / 2 + 50);
        g.fillStyle = '#ff3dcb'; g.fillText(String(info.score[1]), w * 0.75, h / 2 + 50);
        g.fillStyle = '#ffffff'; g.font = `900 100px ${D}`; g.fillText(':', w / 2, h / 2 + 40);
        if (info.server >= 0) {
          g.fillStyle = '#b8ff3c';
          g.beginPath(); g.arc(info.server === 0 ? w * 0.25 - 150 : w * 0.75 + 150, h / 2 + 50, 16, 0, Math.PI * 2); g.fill();
        }
      }
      sc.t.needsUpdate = true;
    }
  }

  // ------------------------------------------------------------ tavolo
  // piano: colore del luogo, oppure uno dei tavoli del negozio
  paintTable(g, w, h) {
    const kind = this.tableKind || '', base = { torneo: '#0d2f86', verde: '#0c4a3a', griglia: '#0a0820', cemento: '#33343f', circuito: '#04251c', derby: '#12092e', mappa: '#0d0a26', semi: '#140d2a' }[kind] || (this.theme ? this.theme.table : '#0f1745');
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    g.globalAlpha = kind === 'cemento' ? 0.22 : 0.05;       // grana della vernice (o del cemento)
    for (let i = 0; i < 9000; i++) { g.fillStyle = i % 2 ? '#000' : '#fff'; g.fillRect(Math.random() * w, Math.random() * h, 1.5, 1.5); }
    g.globalAlpha = 1;
    if (kind === 'derby') {
      // le due parti del quartiere, con il confine tratteggiato in mezzo
      const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#5a0f52'); gr.addColorStop(0.47, '#2a0c3a'); gr.addColorStop(0.53, '#0a2146'); gr.addColorStop(1, '#0b4a63'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
      g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = Math.max(2, w * 0.006); g.setLineDash([w * 0.04, w * 0.03]); g.beginPath(); g.moveTo(0, h / 2); g.lineTo(w, h / 2); g.stroke(); g.setLineDash([]);
    }
    if (kind === 'griglia') {
      g.strokeStyle = 'rgba(138,92,255,0.75)'; g.lineWidth = 1.5;
      for (let x = w / 12; x < w; x += w / 12) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
      for (let y = h / 22; y < h; y += h / 22) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    }
    if (kind === 'circuito') {
      // piste a 45 gradi, piazzole e un "chip" per metà campo
      let sd = 5; const rnd = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; }, u = w / 32;
      g.lineCap = 'round'; g.lineJoin = 'round';
      for (let i = 0; i < 120; i++) {
        let x = Math.round(rnd() * 32) * u, y = Math.round(rnd() * 58) * (h / 58); const c = i % 9 === 0 ? 'rgba(255,196,106,.75)' : 'rgba(61,255,160,.42)';
        g.strokeStyle = g.fillStyle = c; g.lineWidth = i % 9 === 0 ? 2.6 : 1.8; g.beginPath(); g.arc(x, y, 3.4, 0, 7); g.fill(); g.beginPath(); g.moveTo(x, y);
        for (let k = 0; k < 3; k++) { const d = Math.floor(rnd() * 8) * Math.PI / 4, l = (1 + Math.floor(rnd() * 5)) * u; x += Math.cos(d) * l; y += Math.sin(d) * l; g.lineTo(x, y); }
        g.stroke(); g.beginPath(); g.arc(x, y, 3.4, 0, 7); g.fill();
      }
      for (const y of [h * 0.25, h * 0.75]) { g.fillStyle = '#0a1512'; g.fillRect(w / 2 - 62, y - 46, 124, 92); g.strokeStyle = 'rgba(61,255,160,.9)'; g.lineWidth = 2; g.strokeRect(w / 2 - 62, y - 46, 124, 92); for (let i = 0; i < 9; i++) { g.fillStyle = 'rgba(255,214,140,.9)'; g.fillRect(w / 2 - 56 + i * 13.4, y - 55, 6, 9); g.fillRect(w / 2 - 56 + i * 13.4, y + 46, 6, 9); } g.save(); g.translate(w / 2, y); if (y > h / 2) g.rotate(0); else g.rotate(Math.PI); g.fillStyle = 'rgba(61,255,160,.95)'; g.font = '900 25px Orbitron, sans-serif'; g.textAlign = 'center'; g.fillText('SMASH', 0, 9); g.restore(); }
    }
    if (kind === 'mappa' && this.hub && this.hub.world.streets) {
      // le vie vere: 1,1 km di quartiere sul tavolo (nord in alto per chi gioca)
      const k = h / 1250, X = (x) => w / 2 + (x + 20) * k, Y = (z) => h / 2 + (z + 110) * k; g.lineCap = g.lineJoin = 'round';
      const path = (pts) => { g.beginPath(); pts.forEach((q, i) => (i ? g.lineTo(X(q[0]), Y(q[q.length - 1])) : g.moveTo(X(q[0]), Y(q[q.length - 1])))); };
      for (const z of this.hub.world.zones) { path(z.contorno); g.closePath(); g.fillStyle = z.id === 'S1' ? 'rgba(255,61,203,.13)' : 'rgba(46,242,255,.11)'; g.fill(); }
      for (const [l, a] of [[7, 0.12], [2.4, 0.85]]) for (const st of this.hub.world.streets) {
        const ty = st.tipo; if (ty === 'pedonale' && l > 3) continue; path(st.punti); g.lineWidth = ty === 'principale' ? l * 1.7 : ty === 'pedonale' ? 1 : l;
        g.strokeStyle = ty === 'ferrovia' ? `rgba(233,246,255,${a * 0.8})` : ty === 'principale' ? `rgba(255,179,92,${a})` : `rgba(138,110,255,${a * (ty === 'pedonale' ? 0.5 : 0.9)})`; g.stroke();
      }
      g.fillStyle = 'rgba(184,255,60,.9)'; for (const pl of this.hub.places || []) { g.beginPath(); g.arc(X(pl.x), Y(pl.z), 4.5, 0, 7); g.fill(); }
    }
    if (kind === 'semi') {                                   // il palazzo curvo a blocchi, con il parco dentro
      for (const [y, d] of [[h * 0.29, 1], [h * 0.71, -1]]) {
        g.save(); g.translate(w / 2, y); g.scale(1, d); g.shadowColor = '#ffb52e'; g.shadowBlur = 14; g.lineWidth = 3; g.strokeStyle = 'rgba(255,194,74,.95)'; g.fillStyle = 'rgba(255,181,46,.16)';
        for (let i = 0; i < 13; i++) { const a = -0.25 + i * (Math.PI + 0.5) / 13, b = a + (Math.PI + 0.5) / 13 - 0.035; g.beginPath(); g.arc(0, 0, 178, a, b); g.arc(0, 0, 134, b, a, true); g.closePath(); g.fill(); g.stroke(); }
        g.shadowBlur = 0; g.fillStyle = 'rgba(184,255,60,.5)'; for (let i = 0; i < 70; i++) { const r = 112 * Math.sqrt((i + 0.5) / 70), a = i * 2.39996; g.beginPath(); g.arc(Math.cos(a) * r, Math.sin(a) * r, 3 + (i % 3), 0, 7); g.fill(); }
        g.restore();
      }
    }
    if (kind === 'cemento') {                                // giunti e crepe con la luce che filtra
      g.strokeStyle = 'rgba(12,12,18,0.7)'; g.lineWidth = 3;
      for (const y of [0.25, 0.5, 0.75]) { g.beginPath(); g.moveTo(0, h * y); g.lineTo(w, h * y); g.stroke(); }
      const crack = (x, y, c) => { g.strokeStyle = c; g.lineWidth = 2; g.beginPath(); g.moveTo(x, y); for (let i = 0; i < 9; i++) { x += (Math.random() - 0.4) * 34; y += (Math.random() - 0.4) * 34; g.lineTo(x, y); } g.stroke(); };
      crack(60, 120, 'rgba(255,61,203,0.85)'); crack(300, 320, 'rgba(255,61,203,0.7)'); crack(120, 600, 'rgba(46,242,255,0.85)'); crack(340, 780, 'rgba(46,242,255,0.7)');
    }
  }
  drawTable() {
    const c = this.tableTex.image, g = c.getContext('2d'), w = c.width, h = c.height, lw = Math.round(w * 0.02 / (2 * TABLE.HW));
    this.paintTable(g, w, h);
    g.fillStyle = '#d9dee8';
    g.fillRect(0, 0, w, lw); g.fillRect(0, h - lw, w, lw); g.fillRect(0, 0, lw, h); g.fillRect(w - lw, 0, lw, h); g.fillRect(w / 2 - 1, 0, 2, h);
    this.tableTex.needsUpdate = true;
  }

  // ------------------------------------------------------------ campo del luogo
  // Mette attorno al tavolo il pezzo vero di quartiere, in scala 1:1, e veste il
  // campo con i colori e l'insegna del luogo. Senza mappa resta il fondale
  // provvisorio.
  setCourt(world, place) {
    const dark = !!(place && place.law && place.law.env.dark);
    if (dark !== !!this.dark) this.setDark(dark);
    if (this.courtId === (place && place.id) && !!this.city === !!(world && world.ready)) return;
    this.courtId = place && place.id;
    if (this.city) {
      // se i suoi shader si stanno ancora compilando si libera dopo
      const old = this.city, w = this.cityWorld, free = () => w.dispose(old);
      this.scene.remove(old); this.city = null;
      if (this.compiling) this.compiling.then(free); else free();
    }
    const on = !!(world && world.ready && place), T = this.theme = place ? { sign: place.sign, col: place.col, table: place.table } : null;
    if (on) {
      const U = this.cityU || (this.cityU = world.uniforms(0.0019, 1.6)), c = place.court;
      // il campo sta su una piattaforma alta quanto il punto più alto del terreno sotto
      let hi = -1e9; const cs = Math.cos(c.yaw), sn = Math.sin(c.yaw);
      for (let u = -8.3; u <= 8.4; u += 4.15) for (let v = -10.8; v <= 10.9; v += 3.6) hi = Math.max(hi, world.heightAt(c.x + u * cs - v * sn, c.z + u * sn + v * cs));
      U.pad.value.set(8.3, 10.8);
      this.city = world.cut({ x: c.x, z: c.z, y: c.y !== undefined ? c.y : hi + 0.18, yaw: c.yaw, roof: !!place.roof }, U, F);
      this.cityWorld = world;
      this.city.traverse((o) => { o.layers.set(0); });
      this.scene.add(this.city);
    }
    this.generic.forEach((o) => { o.visible = !on; });
    this.rig.visible = this.holoRing.visible = !on;   // nei campi veri la luce la fanno i lampioni
    this.platform.visible = on; this.pylons.visible = on && !!place.roof;
    for (const o of this.platSides) { const k = this.pylons.visible ? 0.1 : 1; o.scale.y = k; o.position.y = F - 2.5 * k - 0.01; }
    // pavimento: 60 x 60 m senza mappa, piattaforma di 16,6 x 21,6 m con la mappa
    const sx = on ? 16.6 : 60, sz = on ? 21.6 : 60;
    this.floorTop.scale.set(sx / 60, sz / 60, 1); this.mirror.scale.set(sx / 60, sz / 60, 1);
    this.scene.fog.density = on ? 0.0019 : 0.014;
    this.style = null; this.floorU.fk.value = this.skyU.sk.value = 0; if (T) this.paint(T.col);
    this.drawLed(); this.drawSign(); this.drawTable();
  }

  // luci del bordo campo: a = chi gioca vicino, b = l'altro
  paint([a, b]) { const R = this.rails; R[0].color.set(b).multiplyScalar(1.8); for (const [i, k] of [[1, 1.8], [2, 1.5], [3, 1.5]]) R[i].color.set(a).multiplyScalar(k); this.platEdge.color.set(a).multiplyScalar(1.6); }
  // arredi del tetto di casa (il mio, o quello di chi mi ospita)
  setDecor(spec) {
    const key = spec ? JSON.stringify([spec.list, spec.who, spec.pal && spec.pal.id]) : '';
    const st = spec ? roofStyle(spec.list) : null, sk = JSON.stringify([st, this.courtId]);
    if (sk !== this.styleKey || !this.style) { this.styleKey = sk; this.style = st || {}; this.floorU.fk.value = st ? st.floor : 0; this.skyU.sk.value = st ? st.sky : 0; const T = this.theme, c = st && st.col; if (T) { this.paint(c || T.col); const own = T.col; if (c) T.col = c; this.drawLed(); this.drawSign(); T.col = own; } }
    if (key === this.decorKey) return; this.decorKey = key;
    if (this.decor) { const o = this.decor, free = () => o.userData.free(); this.scene.remove(o); this.decor = null; if (this.compiling) this.compiling.then(free); else free(); }
    if (!spec || !spec.list.length) return;
    this.decor = buildDecor(spec.list, { F, who: spec.who, pal: spec.pal, zona: spec.pal ? spec.pal.zona : 'S2' });
    this.decor.traverse((o) => { if (!o.userData.noRefl) o.layers.enable(REFL); }); this.scene.add(this.decor);
  }
  // nel menu: il campo visto da fuori, che si gira con il dito
  // d = arredo da guardare da vicino, { slot } = pavimento, luci o cielo, niente = tutto il tetto
  lookCourt(d) {
    const S = this.show; if (!S) return; S.look = undefined; S.at = null; S.mode = '';
    if (d && d.slot) { S.mode = d.slot; if (d.slot === 'cielo') S.look = 0; } else if (d && d.at) { S.at = d.at; S.look = Math.atan2(-d.at[0], -d.at[1]) + 0.35; }
  }
  showCourt(on) { this.boards.visible = !on; this.show = on ? this.show || { a: 0.55, v: 0, still: 0 } : null; this.dirty = true; }

  // Prepara in anticipo il campo del prossimo luogo e i suoi shader, mentre si
  // è nel menu: la prima partita parte senza scatti.
  prepareCourt(world, place) {
    this.setCourt(world, place);
    const r = this.r, prev = r.getRenderTarget();
    try { r.setRenderTarget(this.composer.readBuffer); if (r.compileAsync) { const c = this.compiling = r.compileAsync(this.scene, this.camera).catch(() => {}).then(() => { if (this.compiling === c) this.compiling = null; }); } else r.compile(this.scene, this.camera); } catch (e) { /* si compila al primo uso */ }
    r.setRenderTarget(prev);
  }

  buildTable() {
    const { HL, HW, NET_H, NET_HW } = TABLE;
    const s = this.scene;
    const top = this.tableTex = canvasTex(512, 920, (g, w, h) => {
      this.paintTable(g, w, h);
      const lw = Math.round(w * 0.02 / (2 * HW));
      g.fillStyle = '#d9dee8';
      g.fillRect(0, 0, w, lw); g.fillRect(0, h - lw, w, lw);
      g.fillRect(0, 0, lw, h); g.fillRect(w - lw, 0, lw, h);
      g.fillRect(w / 2 - 1, 0, 2, h);
    });
    top.anisotropy = this.r.capabilities.getMaxAnisotropy();
    const side = new THREE.MeshStandardMaterial({ color: 0x0a0f2e, roughness: 0.4, metalness: 0.2 });
    const topMat = new THREE.MeshStandardMaterial({ map: top, roughness: 0.34, metalness: 0, envMapIntensity: 0.8 });
    const t = new THREE.Mesh(new THREE.BoxGeometry(HW * 2, 0.025, HL * 2), [side, side, topMat, side, side, side]);
    t.position.y = -0.0125; t.receiveShadow = true; t.castShadow = true;
    s.add(t);
    // bordo del tavolo luminoso: ciano dalla mia parte, magenta da quella dell'avversario
    for (const [half, col] of [[-P_DIR(0), ME_COL], [-P_DIR(1), OP_COL]]) {
      const mat = emissive(col, 1.7);
      for (const sx of [-1, 1]) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.012, HL - 0.004), mat);
        m.position.set(sx * (HW + 0.003), -0.0125, half * HL / 2); s.add(m);
      }
      const e = new THREE.Mesh(new THREE.BoxGeometry(HW * 2 + 0.012, 0.012, 0.006), mat);
      e.position.set(0, -0.0125, half * (HL + 0.003)); s.add(e);
    }
    // striscia LED sotto il bordo del tavolo e alone sul pavimento
    this.tableLed = emissive(0x2ef2ff, 2.2);
    const ledW = new THREE.Mesh(new THREE.BoxGeometry(HW * 2 - 0.06, 0.012, 0.012), this.tableLed);
    const ledL = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.012, HL * 2 - 0.06), this.tableLed);
    for (const z of [-1, 1]) { const m = ledW.clone(); m.position.set(0, -0.034, z * (HL - 0.03)); s.add(m); }
    for (const x of [-1, 1]) { const m = ledL.clone(); m.position.set(x * (HW - 0.03), -0.034, 0); s.add(m); }
    // gambe e telaio in metallo
    const metal = new THREE.MeshStandardMaterial({ color: 0x1c1a2e, roughness: 0.3, metalness: 0.85 });
    const legH = -F - 0.06;
    for (const sz of [-1, 1]) {
      const g = new THREE.Group();
      // due montanti, una traversa e il piede, come i tavoli da torneo
      for (const sx of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.07, legH, 0.07), metal);
        post.position.set(sx * HW * 0.62, F + legH / 2, 0); post.castShadow = true; g.add(post);
      }
      const cross = new THREE.Mesh(new THREE.BoxGeometry(HW * 1.3, 0.05, 0.05), metal);
      cross.position.y = F + legH * 0.55; g.add(cross);
      const line = new THREE.Mesh(new THREE.BoxGeometry(HW * 1.2, 0.01, 0.052), emissive(0x8a5cff, 1.8));
      line.position.y = F + legH * 0.55; g.add(line);
      const foot = new THREE.Mesh(new THREE.BoxGeometry(HW * 1.5, 0.04, 0.32), metal);
      foot.position.y = F + 0.02; foot.castShadow = true; g.add(foot);
      g.position.z = sz * (HL - 0.55);
      s.add(g);
    }
    const frame = new THREE.Mesh(new THREE.BoxGeometry(HW * 2 - 0.2, 0.04, HL * 2 - 0.2), metal);
    frame.position.y = -0.05; s.add(frame);

    // rete
    const netTex = canvasTex(512, 48, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      g.strokeStyle = 'rgba(200,190,255,0.55)'; g.lineWidth = 1;
      for (let x = 0; x <= w; x += 4) { g.beginPath(); g.moveTo(x + 0.5, 0); g.lineTo(x + 0.5, h); g.stroke(); }
      for (let y = 0; y <= h; y += 4) { g.beginPath(); g.moveTo(0, y + 0.5); g.lineTo(w, y + 0.5); g.stroke(); }
    });
    const net = new THREE.Mesh(new THREE.PlaneGeometry(NET_HW * 2, NET_H - 0.012),
      new THREE.MeshBasicMaterial({ map: netTex, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
    net.position.set(0, (NET_H - 0.012) / 2, 0);
    s.add(net);
    this.tapeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, emissive: 0xb8ff3c, emissiveIntensity: 0 });
    const tape = new THREE.Mesh(new THREE.BoxGeometry(NET_HW * 2, 0.014, 0.006), this.tapeMat);
    tape.position.set(0, NET_H - 0.007, 0); tape.castShadow = true; s.add(tape);
    const postMat = new THREE.MeshStandardMaterial({ color: 0xc8d0dc, metalness: 1, roughness: 0.2 });
    for (const sx of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, NET_H + 0.01, 12), postMat);
      post.position.set(sx * NET_HW, (NET_H + 0.01) / 2, 0); s.add(post);
      const clampM = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.03, 0.06), postMat);
      clampM.position.set(sx * (NET_HW - 0.02), 0.012, 0); s.add(clampM);
    }
  }

  // macchia d'ombra (usata solo in qualità bassa, senza ombre vere)
  makeBlob(size) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
      map: this.blobTex || (this.blobTex = canvasTex(64, 64, (g, w, h) => {
        const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
        gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(0.5, 'rgba(0,0,0,0.6)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = gr; g.fillRect(0, 0, w, h);
      })), transparent: true, depthWrite: false, opacity: 0.5 }));
    m.rotation.x = -Math.PI / 2; m.scale.set(size, size, 1);
    m.renderOrder = 2; m.userData.base = size; m.userData.noRefl = true;
    this.scene.add(m);
    (this.blobs || (this.blobs = [])).push(m);
    return m;
  }

  // ------------------------------------------------------------ pallina
  buildBall() {
    const tex = canvasTex(128, 64, (g, w, h) => {
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#ff8a1f'; g.fillRect(0, h * 0.44, w, h * 0.12);
      g.fillStyle = '#c9ced6'; g.fillRect(w * 0.2, h * 0.2, w * 0.08, h * 0.1);
    });
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_VIS, 32, 20),
      new THREE.MeshPhysicalMaterial({ map: tex, roughness: 0.32, clearcoat: 0.6, clearcoatRoughness: 0.2,
        emissive: 0xffffff, emissiveIntensity: 0.18, transparent: true }));
    this.ball.castShadow = true;
    this.scene.add(this.ball);
    this.decoys = [0, 1].map(() => { const m = new THREE.Mesh(this.ball.geometry, this.ball.material); m.visible = false; m.castShadow = false; this.scene.add(m); return m; });
    this.ballBlob = this.makeBlob(0.08);
    // alone luminoso attorno alla pallina
    this.halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glow, color: 0xffffff, transparent: true,
      blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.5 }));
    this.halo.scale.set(0.12, 0.12, 1);
    this.scene.add(this.halo);
    // anello olografico sotto la palla durante il servizio
    this.holo = new THREE.Mesh(new THREE.RingGeometry(0.045, 0.055, 40), new THREE.MeshBasicMaterial({
      color: new THREE.Color(0x7fe3ff).multiplyScalar(2), transparent: true, opacity: 0.8, side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending, depthWrite: false }));
    this.holo.rotation.x = -Math.PI / 2; this.scene.add(this.holo);

    // scia: nastro luminoso che segue la pallina e mostra la curva
    const N = this.trailN = 44;
    const g = new THREE.BufferGeometry();
    this.trailPos = new Float32Array(N * 2 * 3);
    this.trailCol = new Float32Array(N * 2 * 3);
    g.setAttribute('position', new THREE.BufferAttribute(this.trailPos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.trailCol, 3).setUsage(THREE.DynamicDrawUsage));
    const idx = [];
    for (let i = 0; i < N - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    g.setIndex(idx);
    this.trail = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    this.trail.frustumCulled = false;
    this.scene.add(this.trail);
    this.trail2 = new THREE.Mesh(g.clone(), this.trail.material); this.trail2.frustumCulled = false; this.trail2.visible = false;
    this.trail2.geometry.setAttribute('color', g.attributes.color);
    this.scene.add(this.trail2);
    this.hist = [];
    this.spinColor = new THREE.Color(0xffffff);
  }

  // oggetti del negozio: colore della pallina, scia, tavolo, esultanza
  setLook({ ball, trail, table, joy }) {
    if (ball && ball !== this.ballKind) {
      this.ballKind = ball; const B = BALLS[ball] || BALLS.base, m = this.ball.material, plain = B === BALLS.orange || B === BALLS.lime || B === BALLS.pink;
      if (m.map) m.map.dispose();
      m.map = ballTex(plain ? 'base' : ball); m.color.set(plain ? B.c : '#ffffff'); this.ballGlow = B.glow; this.ballCol = new THREE.Color(B.c); m.emissiveMap = plain || ball === 'base' ? null : m.map;
      m.needsUpdate = true;
    }
    if (trail !== undefined) this.trailKind = trail;
    if (joy) this.joyKind = joy;
    if (table !== undefined && table !== this.tableKind) { this.tableKind = table; this.drawTable(); }
  }
  makePaddle() {
    const P = new Paddle(), aura = new Aura(this.glow);
    P.inner.add(aura.g); P.aura = aura; P.blob = this.makeBlob(0.3); P.col.copy(ME_COL);
    this.scene.add(P.group);
    return P;
  }
  buildFx() {
    // scintille
    const N = this.sparkN = 420;
    this.sparks = [];
    const g = new THREE.BufferGeometry();
    this.sparkPos = new Float32Array(N * 3);
    this.sparkCol = new Float32Array(N * 3);
    g.setAttribute('position', new THREE.BufferAttribute(this.sparkPos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.sparkCol, 3).setUsage(THREE.DynamicDrawUsage));
    for (let i = 0; i < N; i++) { this.sparks.push({ life: 0 }); this.sparkPos[i * 3 + 1] = -99; }
    this.sparkPts = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.03, map: this.glow, vertexColors: true,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.sparkPts.frustumCulled = false;
    this.scene.add(this.sparkPts);
    this.sparkI = 0;
    // onde (rimbalzi sul tavolo, onda d'urto della schiacciata)
    this.rings = [];
    const rg = new THREE.RingGeometry(0.8, 1, 48);
    for (let i = 0; i < 10; i++) {
      const m = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      m.visible = false; this.scene.add(m);
      this.rings.push({ m, t: 1, dur: 0.4, size: 0.2, flat: true });
    }
    this.ringI = 0;
  }

  spark(x, y, z, vx, vy, vz, color, life) {
    const s = this.sparks[this.sparkI];
    this.sparkI = (this.sparkI + 1) % this.sparkN;
    Object.assign(s, { x, y, z, vx, vy, vz, life, max: life, r: color.r, g: color.g, b: color.b });
  }

  ring(x, y, z, color, size, dur, flat, k = 1) {
    const r = this.rings[this.ringI];
    this.ringI = (this.ringI + 1) % this.rings.length;
    r.t = 0; r.dur = dur; r.size = size; r.flat = flat; r.k = k;
    r.m.position.set(x, y, z);
    r.m.material.color.copy(color).multiplyScalar(1.6);
    r.m.visible = true;
    if (flat) r.m.rotation.set(-Math.PI / 2, 0, 0);
  }

  // Esultanza dopo un punto vinto, sopra la metà campo avversaria.
  joy(kind) {
    const z0 = P_DIR(this.me) * 1.1, rnd = (a, b) => a + Math.random() * (b - a), PAL = [ME_COL, OP_COL, COL.gold, new THREE.Color(0xb8ff3c)];
    if (kind === 'onda') { for (let i = 0; i < 3; i++) this.ring(0, 0.01, z0 * 0.6, this.pads[this.me].col, 0.7 + i * 0.5, 0.5 + i * 0.18, true, 0.3); return; }
    if (kind === 'fuochi' || kind === 'coppa') {
      for (let b = 0; b < 4; b++) {
        const x = rnd(-1.6, 1.6), y = rnd(0.9, 1.7), z = z0 + rnd(-0.8, 0.8) * 1.4, c = kind === 'coppa' ? COL.gold : PAL[b % 4];
        for (let i = 0; i < 60; i++) { const a = rnd(0, 6.28), u = rnd(-1, 1), k = Math.sqrt(1 - u * u), v = rnd(1.6, 2.3); this.spark(x, y, z, Math.cos(a) * k * v, u * v + 1, Math.sin(a) * k * v, c, rnd(0.6, 1.1)); }
      }
      if (kind === 'coppa') this.ring(0, 0.5, z0, COL.gold, 2.2, 0.7, false);
    } else if (kind === 'serpe') {
      for (let i = 0; i < 190; i++) { const t = i / 190, a = t * 18, r = 0.35 + t * 0.9; this.spark(Math.cos(a) * r, 0.05 + t * 1.5, z0 * 0.7 + Math.sin(a) * r, -Math.sin(a) * 1.3, 2.2, Math.cos(a) * 1.3, PAL[i % 2 ? 3 : 0], 0.45 + t * 0.7); }
    } else if (kind === 'acuto') {
      for (let i = 0; i < 6; i++) this.ring(0, 0.45, z0 * 0.8, PAL[i % 3], 0.5 + i * 0.55, 0.35 + i * 0.13, false);
      for (let i = 0; i < 60; i++) { const a = rnd(0, 6.28); this.spark(Math.cos(a) * 0.3, 0.45 + Math.sin(a) * 0.3, z0 * 0.8, Math.cos(a) * 3.4, Math.sin(a) * 3.4 + 1, 0, COL.gold, rnd(0.4, 0.7)); }
    } else if (kind === 'tuono') {
      this.flash = Math.max(this.flash, 0.7);
      for (let b = 0; b < 4; b++) { let x = rnd(-1.6, 1.6), z = z0 + rnd(-0.9, 0.9), y = 3.1; for (let i = 0; i < 34; i++) { const c = i % 3 ? COL.bolt : PAL[3]; this.spark(x, y, z, rnd(-0.15, 0.15), 0.2, rnd(-0.15, 0.15), c, 0.4 + rnd(0, 0.35)); this.spark(x + rnd(-0.02, 0.02), y - 0.05, z, 0, 0.1, 0, c, 0.4); x += rnd(-0.11, 0.11); z += rnd(-0.08, 0.08); y -= 0.1; } this.ring(x, 0.01, z, COL.bolt, 0.9, 0.5, true); }
    } else if (kind === 'eclissi') {
      this.eclipse = 1;
      for (let i = 0; i < 5; i++) this.ring(0, 0.75, z0, i % 2 ? COL.gold : new THREE.Color(0xffffff), 0.75 + i * 0.16, 0.9 + i * 0.22, false);
      for (let i = 0; i < 170; i++) { const a = i / 170 * 6.283, q = 0.62 + (i % 3) * 0.02; this.spark(Math.cos(a) * q, 0.75 + Math.sin(a) * q, z0, Math.cos(a) * rnd(0.2, 1.5), Math.sin(a) * rnd(0.2, 1.5) + 1.2, 0, i % 2 ? COL.gold : COL.none, rnd(0.8, 1.6)); }
    } else if (kind === 'sipario') {
      for (let i = 0; i < 240; i++) this.spark(rnd(-1.8, 1.8), rnd(1.3, 2.6), z0 + rnd(-0.9, 0.9), rnd(-0.3, 0.3), rnd(0.2, 1.6), rnd(-0.3, 0.3), PAL[i % 4], rnd(0.9, 1.5));
    }
  }

  // Eventi dal gioco: colpi, rimbalzi, rete, punti.
  fx(type, d) {
    if (type === 'hit') {
      const col = d.special ? COL[d.special] || COL.gold : d.smash ? COL.smash : this.pads[d.p].col;
      const n = d.smash || d.special ? 70 : d.serve ? 14 : Math.round(10 + d.sp * 1.2);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, u = Math.random() * 2 - 1, sp = (d.smash ? 3 : 1.4) * (0.4 + Math.random());
        const k = Math.sqrt(1 - u * u);
        this.spark(d.x, d.y, d.z, Math.cos(a) * k * sp, u * sp + 0.8, Math.sin(a) * k * sp, i % 3 ? col : COL.none, 0.25 + Math.random() * 0.35);
      }
      const P = this.pads[d.p];
      P.flash = 1;
      if (d.smash || d.special) {
        this.ring(d.x, d.y, d.z, d.special ? COL[d.special] || COL.gold : COL.smash, 0.9, 0.35, false);
        if (this.shakeOn !== false) { this.shakeA = d.special ? 0.034 : 0.026; this.shakeT = 0; this.flash = 1; }
      }
    } else if (type === 'bounce') {
      const v = clamp(d.v / 4, 0.2, 1);
      this.ring(d.x, 0.003, d.z, this.spinColor, 0.06 + v * 0.16, 0.35 + v * 0.15, true);
      for (let i = 0; i < 6 * v; i++) this.spark(d.x, 0.01, d.z, (Math.random() - 0.5) * 1.2, 0.6 + Math.random(), (Math.random() - 0.5) * 1.2, this.spinColor, 0.2 + Math.random() * 0.2);
    } else if (type === 'trick') {
      // il trucco di un super scatta sul tavolo
      const c = COL[d.sp] || COL.gold, big = d.sp === 'met';
      if (d.sp === 'bolt' || d.sp === 'boom' || d.sp === 'ghost' || d.sp === 'zig') return;
      this.ring(d.x, 0.004, d.z, c, big ? 0.62 : 0.34, big ? 0.55 : 0.36, true); if (big) this.ring(d.x, 0.004, d.z, COL.gold, 0.95, 0.7, true);
      for (let i = 0; i < (big ? 60 : 26); i++) { const a = Math.random() * 6.283, q = 0.6 + Math.random() * (big ? 2.4 : 1.4); this.spark(d.x, 0.02, d.z, Math.cos(a) * q, 0.4 + Math.random() * (big ? 2.6 : 1.3), Math.sin(a) * q, i % 3 ? c : COL.none, 0.25 + Math.random() * 0.35); }
      if (big && this.shakeOn !== false) { this.shakeA = 0.03; this.shakeT = 0; this.flash = Math.max(this.flash, 0.7); }
    } else if (type === 'perfect') {
      // colpo perfetto: anello dorato attorno alla racchetta e un lampo
      const g = this.pads[d.p].group.position;
      this.ring(g.x, g.y, g.z, COL.gold, 0.55, 0.32, false);
      for (let i = 0; i < 24; i++) {
        const a = Math.random() * Math.PI * 2;
        this.spark(g.x, g.y, g.z, Math.cos(a) * 1.6, 0.5 + Math.random() * 1.5, Math.sin(a) * 1.6, COL.gold, 0.3 + Math.random() * 0.2);
      }
      this.flash = Math.max(this.flash, 0.45);
    } else if (type === 'net') {
      this.netFlash = 1;
    } else if (type === 'point') {
      this.ledPulse[d.w] = 1; this.cityFlash = 1; this.floorU.wave.value = 0; this.floorU.wc.value.copy(this.sideCol ? this.sideCol[d.w] : ME_COL).multiplyScalar(0.9);
      if (d.w === this.me) this.joy(this.joyKind || 'onda');
    } else if (type === 'wall') {
      this.ring(d.x, d.y, d.z, COL.back, 0.5, 0.35, false); this.wallHit = { x: d.x, y: d.y, t: 1 };
    } else if (type === 'target' && d.x !== undefined && !d.quiet) {
      // bersaglio colpito: onda e scintille dorate o azzurre
      const c = d.miss ? COL.none : d.gold ? COL.gold : COL.back;
      this.ring(d.x, 0.006, d.z, c, d.miss ? 0.12 : 0.45, 0.5, true);
      if (!d.miss) for (let i = 0; i < 40; i++) {
        const a = Math.random() * Math.PI * 2, v = 0.6 + Math.random() * 1.6;
        this.spark(d.x, 0.02, d.z, Math.cos(a) * v, 1 + Math.random() * 2, Math.sin(a) * v, c, 0.4 + Math.random() * 0.4);
      }
    }
  }

  // ------------------------------------------------------------ anteprima servizio
  buildPreview() {
    const N = this.prevN = 160;
    const g = new THREE.BufferGeometry();
    this.prevPos = new Float32Array(N * 3);
    g.setAttribute('position', new THREE.BufferAttribute(this.prevPos, 3).setUsage(THREE.DynamicDrawUsage));
    this.prevPts = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.022, map: this.glow, color: 0xffffff,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.prevPts.frustumCulled = false; this.prevPts.visible = false;
    this.scene.add(this.prevPts);
    this.prevMarks = [0, 1, 2].map(() => {
      const m = new THREE.Mesh(new THREE.RingGeometry(0.035, 0.05, 32), new THREE.MeshBasicMaterial({ color: 0xffffff,
        transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      m.rotation.x = -Math.PI / 2; m.visible = false; this.scene.add(m);
      return m;
    });
    this.preview = null;
  }

  // path = { pts: [[x,y,z]...], bounces: [[x,z]...] } oppure null
  setPreview(path, color) {
    this.preview = path;
    if (!path) { this.prevPts.visible = false; this.prevMarks.forEach((m) => { m.visible = false; }); return; }
    this.prevColor = (this.prevColor || new THREE.Color()).copy(color);
  }

  drawPreview() {
    const P = this.preview;
    if (!P) return;
    // punti che scorrono lungo la traiettoria
    const pts = P.pts, n = pts.length, N = this.prevN, pos = this.prevPos;
    const phase = (this.time * 2.2) % 1;
    let k = 0;
    for (let i = 0; i < n - 1 && k < N; i++) {
      for (const f of [0, 0.5]) {
        if (k >= N) break;
        const u = f + phase * 0.5;
        const a = pts[i], b = pts[Math.min(i + 1, n - 1)];
        pos[k * 3] = a[0] + (b[0] - a[0]) * u; pos[k * 3 + 1] = a[1] + (b[1] - a[1]) * u + BALL_VIS - R; pos[k * 3 + 2] = a[2] + (b[2] - a[2]) * u;
        k++;
      }
    }
    this.prevPts.geometry.setDrawRange(0, k);
    this.prevPts.geometry.attributes.position.needsUpdate = true;
    this.prevPts.material.color.copy(this.prevColor).multiplyScalar(1.5);
    this.prevPts.visible = true;
    this.prevMarks.forEach((m, i) => {
      const b = P.bounces[i];
      m.visible = !!b;
      if (!b) return;
      m.position.set(b[0], 0.004, b[1]);
      const pulse = 1 + 0.25 * Math.sin(this.time * 8 + i);
      m.scale.set(pulse * (i ? 1.4 : 1), pulse * (i ? 1.4 : 1), 1);
      m.material.color.copy(this.prevColor).multiplyScalar(i === 1 ? 2.2 : 1.2);
    });
  }

  // ------------------------------------------------------------ allenamento
  buildTraining() {
    // bersagli sul tavolo
    this.targets = [];
    for (let i = 0; i < 5; i++) {
      const g = new THREE.Group();
      const mat = () => new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending,
        depthWrite: false, side: THREE.DoubleSide });
      const outer = new THREE.Mesh(new THREE.RingGeometry(0.92, 1, 64), mat());
      const mid = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.62, 64), mat());
      const core = new THREE.Mesh(new THREE.CircleGeometry(0.2, 32), mat());
      const fill = new THREE.Mesh(new THREE.CircleGeometry(1, 64), mat());
      fill.material.opacity = 0.12;
      g.add(fill, outer, mid, core);
      g.rotation.x = -Math.PI / 2; g.visible = false; g.renderOrder = 2;
      this.scene.add(g);
      this.targets.push(g);
    }
    // piastre (banchi e corsie): riquadro e bordo luminoso
    this.tiles = [];
    for (let i = 0; i < 8; i++) {
      const g = new THREE.Group(), mk = (geo, o) => { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); g.add(m); return m; };
      mk(new THREE.PlaneGeometry(1, 1), 0.2);
      const fr = [];
      for (const [x, y, w, h] of [[0, 0.5, 1, 0.03], [0, -0.5, 1, 0.03], [0.5, 0, 0.03, 1], [-0.5, 0, 0.03, 1]]) { const m = mk(new THREE.PlaneGeometry(w, h), 0.9); m.position.set(x, y, 0.001); fr.push(m); }
      g.rotation.x = -Math.PI / 2; g.visible = false; this.scene.add(g); this.tiles.push(g);
    }
    // muro di luce in fondo al tavolo
    this.wall = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.5), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { hit: { value: new THREE.Vector3() }, time: { value: 0 } },
      vertexShader: 'varying vec2 q; void main(){ q = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec2 q; uniform vec3 hit; uniform float time;
        void main(){ vec2 g = abs(fract(q * 6.5) - 0.5); float l = smoothstep(0.44, 0.5, max(g.x, g.y));
          float e = smoothstep(1.24, 1.3, abs(q.x)) + smoothstep(0.7, 0.75, abs(q.y));
          float d = length(q - hit.xy), w = hit.z * exp(-abs(d - (1.0 - hit.z) * 1.4) * 9.0);
          vec3 c = vec3(0.18, 0.95, 1.0) * (l * 0.22 + 0.05 + e * 1.4 + w * 2.2) + vec3(1.0, 0.24, 0.8) * w; gl_FragColor = vec4(c, 1.0); }` }));
    this.wall.visible = false; this.scene.add(this.wall);
    // lanciapalle: corpo scuro con la bocca luminosa
    const m = this.machine = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.34, 24),
      new THREE.MeshStandardMaterial({ color: 0x151b27, metalness: 0.7, roughness: 0.3 }));
    body.position.y = 0.1;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 24, 16),
      new THREE.MeshStandardMaterial({ color: 0x1b2433, metalness: 0.6, roughness: 0.25 }));
    head.position.y = 0.32;
    const mouth = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.012, 8, 32), emissive(0x7fe3ff, 2.5));
    mouth.position.set(0, 0.32, 0.14);
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.7, 12), new THREE.MeshStandardMaterial({ color: 0x2a2f3a, metalness: 0.8, roughness: 0.3 }));
    leg.position.y = -0.4;
    m.add(body, head, mouth, leg);
    m.visible = false;
    this.scene.add(m);
  }

  drawTraining(game) {
    const tr = game && game.tr;
    const wall = !!tr && tr.type === 'muro';
    this.machine.visible = !!tr && !wall; this.wall.visible = wall;
    this.targets.forEach((t) => { t.visible = false; }); this.tiles.forEach((t) => { t.visible = false; });
    if (!tr) return;
    if (wall) {
      const h = this.wallHit || (this.wallHit = { x: 0, y: 0, t: 0 }); h.t = Math.max(0, h.t - 0.028);
      this.wall.position.set(0, 0.55, P_DIR(this.me) * (TABLE.HL + 0.36)); this.wall.material.uniforms.hit.value.set(h.x, h.y - 0.55, h.t);
    }
    tr.tiles.forEach((q, i) => {
      const g = this.tiles[i]; if (!g) return;
      g.visible = true; g.position.set(q.x, 0.004, q.z); g.scale.set(q.w, q.d, 1);
      const c = q.on ? COL.lime : q.hot ? COL.gold : COL.back, k = q.on ? 0.42 : q.hot ? 0.3 + 0.14 * Math.sin(this.time * 9) : 0.05;
      g.children.forEach((ch, j) => { ch.material.color.copy(c).multiplyScalar(j ? (q.on || q.hot ? 1.7 : 0.7) : 1); ch.material.opacity = j ? 0.9 : k; });
    });
    const op = 1 - this.me, pd = game.pads[op];
    this.machine.position.set(pd.x, 0, P_DIR(this.me) * (TABLE.HL + 0.3));
    this.machine.rotation.y = this.me === 0 ? 0 : Math.PI;
    tr.targets.forEach((tg, i) => {
      const g = this.targets[i];
      if (!g) return;
      g.visible = true;
      const age = (performance.now() - tg.born) / 1000;
      const pop = Math.min(1, age * 4);
      const s = tg.r * (0.6 + 0.4 * pop) * (1 + 0.04 * Math.sin(this.time * 5 + i));
      g.position.set(tg.x, 0.004, tg.z);
      g.scale.set(s, s, s);
      // bicchieri: il cerchio pieno è quello che resta da bere
      const F = tg.fill, glass = F !== undefined, lq = glass ? Math.max(0.03, Math.sqrt(Math.max(0, F))) : 1;
      g.children[0].scale.setScalar(lq); g.children[0].material.opacity = glass ? 0.42 : 0.12; g.children[2].scale.setScalar(glass ? lq * 1.62 : 1); g.children[3].visible = !glass;
      const c = glass ? (F < 0.3 ? COL.stop : tg.gold ? COL.gold : COL.lime) : tg.on ? COL.lime : tg.gold ? COL.gold : COL.back;
      g.children.forEach((ch, k) => {
        ch.material.color.copy(c).multiplyScalar(k === 0 ? 1 : 1.8);
        if (k > 0) ch.material.opacity = 0.9 * pop;
      });
    });
  }

  // ------------------------------------------------------------ mirino del colpo
  // Un mirino sul tavolo avversario mostra dove andrebbe la palla con la
  // posizione e il gesto di adesso; un anello mostra dove la racchetta
  // incontrerà la palla.
  buildAim() {
    const mk = (geo) => new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    const g = this.aimMark = new THREE.Group();
    g.add(mk(new THREE.RingGeometry(0.085, 0.1, 48)), mk(new THREE.CircleGeometry(0.016, 16)));
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2, t = mk(new THREE.PlaneGeometry(0.045, 0.012));
      t.position.set(Math.cos(a) * 0.13, Math.sin(a) * 0.13, 0); t.rotation.z = a; g.add(t);
    }
    g.rotation.x = -Math.PI / 2; g.visible = false; g.renderOrder = 3;
    this.scene.add(g);
    this.aimMats = g.children.map((m) => m.material);
    this.contactMark = mk(new THREE.RingGeometry(0.03, 0.037, 40));
    this.contactMark.visible = false;
    this.scene.add(this.contactMark);
    this.aimCol = new THREE.Color();
    this.shotPv = null;
  }

  setShotPreview(pv) { this.shotPv = pv; }

  drawAim() {
    const pv = this.shotPv;
    this.aimMark.visible = this.contactMark.visible = !!pv;
    if (!pv) return;
    const col = this.aimCol.copy(pv.risk || pv.kind === 'smash' ? COL.smash : Math.abs(pv.side) > 300 ? COL.side
      : pv.top > 250 ? COL.top : pv.top < -200 ? COL.back : COL.none);
    const a = pv.reach ? 1 : 0.3;
    const pulse = 1 + 0.08 * Math.sin(this.time * 10);
    this.aimMark.position.set(pv.tx, 0.005, pv.z);
    this.aimMark.scale.setScalar((pv.kind === 'smash' ? 1.35 : 1) * pulse);
    this.aimMark.rotation.z = this.time * 0.9;
    for (const m of this.aimMats) { m.color.copy(col).multiplyScalar(1.5); m.opacity = 0.85 * a; }
    this.contactMark.position.set(pv.contact.x, pv.contact.y + BALL_VIS - R, pv.contact.z);
    this.contactMark.material.color.copy(col).multiplyScalar(pv.reach ? 2 : 0.7);
    this.contactMark.material.opacity = pv.reach ? 0.9 : 0.35;
  }

  // ------------------------------------------------------------ vista
  pixelRatio() {
    const w = window.innerWidth, h = window.innerHeight, q = this.q;
    const budget = Math.sqrt(q.px / Math.max(1, w * h));
    return Math.max(0.5, Math.min(window.devicePixelRatio || 1, q.dpr, budget) * this.scale);
  }

  resize(force) {
    const w = window.innerWidth, h = window.innerHeight;
    const pr = this.pixelRatio();
    if (!force && w === this.lastW && h === this.lastH && pr === this.lastPr) return;
    this.lastW = w; this.lastH = h; this.lastPr = pr; this.dirty = true;
    this.r.setPixelRatio(pr);
    this.r.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.portrait = w / h < 0.9;
    this.camera.fov = this.portrait ? 66 : 52;
    this.camera.updateProjectionMatrix();
    if (!this.composer || this.composerMsaa !== this.q.msaa) {
      if (this.composer) { this.composer.dispose(); this.bloom.dispose(); }
      const rt = new THREE.WebGLRenderTarget(w * pr, h * pr, { type: THREE.HalfFloatType, samples: this.q.msaa });
      this.composer = new EffectComposer(this.r, rt);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.5, 0.5, 1.0);
      // un solo pixel non valido, sfocato dal bagliore, diventa un quadrato nero: qui si ferma
      const hp = this.bloom.materialHighPassFilter;
      if (!/float tm =/.test(hp.fragmentShader)) { hp.fragmentShader = hp.fragmentShader.replace('vec4 texel = texture2D( tDiffuse, vUv );', 'vec4 texel = soft(); float tm = texel.r + texel.g + texel.b; if (!(tm >= 0.0 && tm < 90.0)) texel = vec4(0.0, 0.0, 0.0, 1.0); texel = clamp(texel, vec4(0.0), vec4(24.0));'); // quattro letture pesate: una riga larga un pixel dà sempre lo stesso bagliore, anche mentre si muove
        hp.fragmentShader = hp.fragmentShader.replace('void main() {', `vec3 tap(vec2 o, inout float n){ vec3 c = texture2D(tDiffuse, vUv + o).rgb; float s = c.r + c.g + c.b; if (!(s >= 0.0 && s < 90.0)) return vec3(0.0); float k = 1.0 / (1.0 + 0.35 * s); n += k; return c * k; }
          vec4 soft(){ vec2 e = vec2(dFdx(vUv.x), dFdy(vUv.y)) * 0.75; float n = 0.0; vec3 c = tap(vec2(-e.x, -e.y), n) + tap(vec2(e.x, -e.y), n) + tap(vec2(-e.x, e.y), n) + tap(e, n) + tap(vec2(0.0), n); return vec4(c / max(n, 0.001), 1.0); }
          void main() {`); hp.needsUpdate = true; }
      // il bagliore è sfocato per natura: si calcola a risoluzione ridotta (q.bloom)
      const full = this.bloom.setSize.bind(this.bloom); this.bloom.setSize = (a, c) => full(Math.max(64, a * (this.q.bloom || 0.5)), Math.max(64, c * (this.q.bloom || 0.5)));
      this.composer.addPass(this.bloom);
      this.composer.addPass(new OutputPass());
      this.composerMsaa = this.q.msaa;
    }
    this.bloom.enabled = !!this.q.bloom;
    if (this.lineMats) this.lineMats.forEach((m) => m.resolution.set(w * pr, h * pr));
    this.composer.setPixelRatio(pr);
    this.composer.setSize(w, h);
    // il riflesso a metà risoluzione basta: il pavimento è opaco e sfumato
    const mr = this.mirror.getRenderTarget();
    const ms = Math.min(768, Math.round(Math.max(w, h) * pr * 0.45));
    mr.setSize(ms, Math.round(ms * Math.min(w, h) / Math.max(w, h)));
  }

  // colore del bordo luminoso della racchetta (o 'rainbow' che cambia colore)
  // id = una racchetta di look.js o un colore; aura = '' oppure un'aura
  setSkin(p, id, aura = '', form = 3) {
    const P = this.pads[p]; P.set(id, form); P.aura.set(aura, P.skin.a, P.skin.c);
  }
  setView(me, spectator = false) {
    this.me = me; this.camX = 0;
    // la propria racchetta è semitrasparente per non coprire la pallina
    this.pads.forEach((P, p) => P.ghost(p === me && !spectator));
    // LED delle transenne: arancio dal mio lato, blu da quello avversario
    this.sideCol = [0, 1].map((p) => (p === me ? ME_COL : OP_COL));
  }

  pick(cx, cy) {
    const v = new THREE.Vector2((cx / window.innerWidth) * 2 - 1, -(cy / window.innerHeight) * 2 + 1);
    this.raycaster.setFromCamera(v, this.camera);
    const ray = this.raycaster.ray;
    if (Math.abs(ray.direction.y) < 1e-4) return null;
    const t = (0.1 - ray.origin.y) / ray.direction.y;
    if (t < 0) return null;
    return { x: ray.origin.x + ray.direction.x * t, z: ray.origin.z + ray.direction.z * t };
  }

  project(x, y, z) {
    const v = new THREE.Vector3(x, y, z).project(this.camera);
    return { x: (v.x + 1) / 2 * window.innerWidth, y: (1 - v.y) / 2 * window.innerHeight, vis: v.z < 1 };
  }

  startIntro(dur = 2.7) { this.intro = this.city ? { t: 0, dur, side: Math.random() < 0.5 ? -1 : 1 } : null; }

  updateCamera(game, dt) {
    const cam = this.camera;
    if (this.filmCam && game) { this.filmCam(cam, dt); return; }
    const w = window.innerWidth, h = window.innerHeight;
    if (!game && this.show) {
      const S = this.show; if (S.look !== undefined && !S.v) { const e = Math.atan2(Math.sin(S.look - S.a), Math.cos(S.look - S.a)); S.a += e * (1 - Math.exp(-3 * dt)); } else { S.v *= Math.exp(-3 * dt); if (Math.abs(S.v) < 0.01) S.v = 0; S.a += S.v * dt + dt * 0.07; } const tall = h > w, at = S.at, sky = S.mode === 'cielo';
      // da vicino sull'arredo in prova, dall'alto sul pavimento, verso l'orizzonte per il cielo
      const T = sky ? [0, tall ? 5.4 : 5, 0, tall ? 17 : 15, -2.6] : at ? [at[0], at[2] < 5 ? 0.6 : 1, at[1], (at[2] || 8.5) * (tall ? 1.3 : 1), (at[2] || 8.5) * (tall ? 0.55 : 0.42)] : S.mode === 'pav' ? [0, 0, 0, tall ? 20 : 13, tall ? 17 : 11] : [0, 0.2, 0, tall ? 27 : 18, tall ? 14 : 9.4];
      const q = S.c || (S.c = T.slice()), f = 1 - Math.exp(-3.4 * dt); for (let i = 0; i < 5; i++) q[i] += (T[i] - q[i]) * f;
      if (Math.abs(cam.fov - 46) > 0.05) { cam.fov = 46; cam.updateProjectionMatrix(); }
      cam.position.set(q[0] + Math.sin(S.a) * q[3], q[1] + q[4], q[2] + Math.cos(S.a) * q[3]); cam.lookAt(q[0], q[1], q[2]);
      if (w > 860 && w > h) cam.setViewOffset(w, h, -w * 0.17, 0, w, h); else if (h > w) cam.setViewOffset(w, h, 0, h * 0.25, w, h); else if (w > h) cam.setViewOffset(w, h, -w * 0.2, 0, w, h);
      return;
    }
    if (!game) {
      // in attesa nel menu: giro lento attorno al tavolo, spostato a destra
      // per lasciare spazio al pannello del menu
      this.idleT += dt * 0.08;
      const a = this.idleT;
      cam.position.set(Math.sin(a) * 4.6, 1.35 + Math.sin(a * 0.7) * 0.25, Math.cos(a) * 4.6);
      cam.lookAt(0, -0.1, 0);
      if (w > 860 && w > h) cam.setViewOffset(w, h, -w * 0.17, 0, w, h);
      else if (h > w) cam.setViewOffset(w, h, 0, h * 0.22, w, h);   // telefono: tavolo in alto, menu sotto
      else if (cam.view && cam.view.enabled) cam.clearViewOffset();
      return;
    }
    if (cam.view && cam.view.enabled) cam.clearViewOffset();
    if (this.cine) {
      // replay: telecamera di lato che segue la palla, come in TV
      const b = game.ball, s0 = this.me === 0 ? 1 : -1;
      const want = this.cineTmp || (this.cineTmp = { x: 0, y: 0, z: 0 });
      const tx = 3.1 * s0, ty = 0.8, tz = b.z * 0.5;
      const k = 1 - Math.exp(-3 * dt);
      want.x += (tx - want.x) * k; want.y += (ty - want.y) * k; want.z += (tz - want.z) * k;
      cam.position.set(want.x, want.y, want.z);
      cam.lookAt(b.x * 0.4, Math.max(0, b.y * 0.5), b.z * 0.85);
      return;
    }
    this.cineTmp = null;
    if (this.tv) {
      // spettatore: inquadratura televisiva dall'alto, di lato al tavolo
      const b = game.ball, k = 1 - Math.exp(-2 * dt);
      this.tvZ = (this.tvZ || 0) + (clamp(b.z, -1.6, 1.6) * 0.35 - (this.tvZ || 0)) * k;
      cam.position.set(3.25, 1.95, this.tvZ * 0.6);
      cam.lookAt(0, -0.2, this.tvZ);
      return;
    }
    const s = this.me === 0 ? 1 : -1;
    const pad = game.pads[this.me];
    const tx = clamp(pad.x * s, -1, 1) * 0.3;
    this.camX += (tx - this.camX) * (1 - Math.exp(-4 * dt));
    const H = this.heat || 0;
    const fov = (this.portrait ? 66 : 52) - H * 3.5;
    if (Math.abs(cam.fov - fov) > 0.05) { cam.fov += (fov - cam.fov) * (1 - Math.exp(-2 * dt)); cam.updateProjectionMatrix(); }
    const y = this.portrait ? 1.72 : 1.27, z = this.portrait ? 3.95 : 3.5, ly = this.portrait ? -0.12 : -0.03, lz = this.portrait ? 0 : -0.3;
    if (this.intro) {
      // volo di presentazione: dall'alto, con il luogo davanti, fino alla posizione di gioco
      const I = this.intro; I.t += dt / I.dur;
      if (I.t >= 1) this.intro = null;
      else {
        const e = I.t < 0.5 ? 4 * I.t ** 3 : 1 - (-2 * I.t + 2) ** 3 / 2, k = 1 - e, m = (a, b) => a * k + b * e;
        const a = 0.55 * k * I.side;
        const r = m(30, z), px = Math.sin(a) * r, pz = Math.cos(a) * r;
        cam.position.set(m(px, this.camX) * s, m(13, y), m(pz, z) * s);
        cam.lookAt(this.camX * 0.4 * s * e, m(4.5, ly), m(-46, lz) * s);
        return;
      }
    }
    cam.position.set(this.camX * s, y, z * s);
    cam.lookAt(this.camX * 0.4 * s, ly, lz * s);
    // scossone sulle schiacciate
    // (un colpo di molla che si smorza, non un tremolio a caso)
    if (this.shakeA > 0) {
      const t = this.shakeT += dt, e = this.shakeA * Math.exp(-8 * t);
      cam.position.y -= e * Math.sin(t * 34); cam.position.x += e * 0.5 * Math.sin(t * 27);
      if (t > 0.6) this.shakeA = 0;
    }
  }

  // ------------------------------------------------------------ fotogramma
  render(game, dt) {
    this.time += dt;
    // nel menu, con la mappa pronta, si disegna la mappa del quartiere
    // la vetrina della collezione copre tutto il resto
    if (this.vetrina && this.vetrina.on) { this.r.toneMappingExposure = 1; this.watchPerf(dt); this.dirty = false; this.vetrina.frame(dt); return; }
    const map = !game && this.hub && this.hub.visible && !this.show;
    this.busy = game ? game.phase === 'rally' : map && this.hub.active && this.hub.moving();
    if (map && !this.hub.active && !this.hub.film) {
      this.idleAcc = (this.idleAcc || 0) + dt;
      // se la tela è appena stata ridimensionata è vuota: va ridisegnata subito
      if (this.idleAcc < (this.qName === 'bassa' || this.scale < 0.95 ? 0.03 : 0.0145) && !this.dirty) return;
      dt = Math.min(0.1, this.idleAcc); this.idleAcc = 0;
    } else if (game || map) this.watchPerf(dt);
    if (this.pendingQ && (!game || game.phase !== 'rally') && !(this.hub && this.hub.film)) {
      const q = this.pendingQ; this.pendingQ = null;
      this.scale = 0.85; this.perf.ceil = 1; this.perf.skip = 1;
      this.applyQuality(q);
    }
    this.dirty = false;
    if (map) { this.r.toneMappingExposure = 1; this.hub.frame(dt); return; }
    this.updateCamera(game, dt);
    const on = !!game;
    this.beams.forEach((b) => { b.visible = !on && !this.show; });
    const b = game ? (game.viewBall ? game.viewBall() : game.ball) : { x: 0.3, y: R, z: 0.5, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0 };
    const by = b.y + BALL_VIS - R;

    // pallina
    this.ball.position.set(b.x, by, b.z);
    const k = dt * 0.06;
    this.ball.rotation.x += b.wx * k; this.ball.rotation.y += b.wy * k; this.ball.rotation.z += b.wz * k;
    this.ball.visible = on;

    // colore dell'effetto: arancio = topspin, azzurro = taglio, viola = laterale
    const sp = Math.sqrt(b.vx * b.vx + b.vy * b.vy + b.vz * b.vz);
    const hs = Math.sqrt(b.vx * b.vx + b.vz * b.vz) || 1;
    const top = (b.wx * b.vz - b.wz * b.vx) / hs, sd = Math.abs(b.wy);
    const fast = sp > 15;
    const special = on && game.phase !== 'serve' ? b.sp : '';
    let target = fast ? COL.smash : sd > 280 && sd > Math.abs(top) * 0.7 ? COL.side
      : top > 250 ? COL.top : top < -250 ? COL.back : COL.none;
    if (special && special !== 'boom') target = COL[special] || COL.gold;
    else if (special === 'boom') target = this.tmpCol.setHSL((this.time * 1.5) % 1, 1, 0.6);
    this.spinColor.lerp(target, special ? 0.5 : 0.2);
    // Fantasma: dopo la rete la palla diventa quasi invisibile per un attimo
    let alpha = 1;
    if (special === 'ghost' && game.rally) {
      const hit = game.rally.hitter, across = b.z * P_DIR(hit) > 0.15;
      if (across && b.spT < 0.75) alpha = 0.13;
    }
    this.ball.material.opacity = alpha;
    // Miraggio: due palle finte accanto a quella vera, uguali in tutto (niente
    // scia né ombra che la tradiscano) finché non rimbalza
    const mir = special === 'mir' && !b.trk && game.rally ? Math.min(1, Math.max(0, b.spT - 0.06) * 3.4) : 0;
    if (mir) { const k = game.rally.id % 3; [0, 1, 2].filter((j) => j !== k).forEach((j, i) => { const D = this.decoys[i]; D.visible = true; D.position.set(b.x + (j - k) * 0.34 * mir, by, b.z); D.rotation.copy(this.ball.rotation); }); } else this.decoys[0].visible = this.decoys[1].visible = false;
    // Meteora: scende in fiamme
    if (special === 'met' && !b.trk) for (let i = 0; i < 3; i++) this.spark(b.x, by, b.z, (Math.random() - 0.5) * 0.9, 0.6 + Math.random() * 1.6, (Math.random() - 0.5) * 0.9, i ? COL.met : COL.gold, 0.25 + Math.random() * 0.3);
    if ((special === 'turbo' || special === 'hook') && b.trk && sp > 4) for (let i = 0; i < 2; i++) this.spark(b.x, by, b.z, (Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 0.8, COL[special], 0.2);
    // Fulmine: scintille elettriche lungo la scia
    if (special === 'bolt' && sp > 5) {
      for (let i = 0; i < 3; i++) this.spark(b.x, b.y, b.z, (Math.random() - 0.5) * 1.5, (Math.random() - 0.5) * 1.5, (Math.random() - 0.5) * 1.5, COL.bolt, 0.15 + Math.random() * 0.15);
    }

    // alone: rosso pulsante se la palla è da schiacciare
    const smash = game && game.smashReady && game.smashReady(this.me);
    this.halo.visible = on && alpha > 0.5 && !mir;
    this.halo.position.copy(this.ball.position);
    if (smash) {
      const p = 0.5 + 0.5 * Math.sin(this.time * 18);
      this.halo.material.color.copy(COL.smash).multiplyScalar(1.5 + p);
      this.halo.scale.setScalar(0.16 + p * 0.06);
      this.ball.material.emissive.copy(COL.smash); this.ball.material.emissiveIntensity = 0.3 + p * 0.4;
    } else {
      this.halo.material.color.copy(this.spinColor).multiplyScalar(0.8);
      if (this.ballGlow > 0.3) this.halo.material.color.lerp(this.ballCol, 0.5);
      this.halo.scale.setScalar(this.dark ? 0.3 : 0.11 + Math.max(0, (this.ballGlow || 0) - 0.3) * 0.08);
      this.ball.material.emissive.setRGB(1, 1, 1); this.ball.material.emissiveIntensity = (this.ballGlow || 0.18) + (this.dark ? 3 : 0);
    }
    // anello olografico mentre si aspetta il servizio
    const serving = game && game.phase === 'serve';
    this.holo.visible = !!serving;
    if (serving) {
      this.holo.position.set(b.x, by - 0.07, b.z);
      this.holo.rotation.z = this.time * 2;
      const s = 1 + 0.1 * Math.sin(this.time * 5);
      this.holo.scale.set(s, s, 1);
    }

    this.mineShot = !!(game && game.rally && game.rally.hitter === this.me);
    this.updateTrail(on && game.phase !== 'serve' && alpha > 0.5 && !mir, b, sp);
    this.drawTraining(game);
    this.drawPreview();
    if (!on) this.shotPv = null;
    this.drawAim();

    // racchette
    for (let p = 0; p < 2; p++) {
      const P = this.pads[p], pd = game ? game.pads[p] : { x: 0, y: 0.15, z: p === 0 ? 1.9 : -1.9, hitT: 9 };
      const dirz = p === 0 ? -1 : 1;
      P.group.visible = on;
      // Sopra il tavolo la racchetta non può entrare nel piano: la paletta
      // resta sopra e il manico ruota di lato (come quando si gioca una palla
      // bassa vicino alla rete), così non passa mai sotto il tavolo.
      const over = Math.abs(pd.x) < TABLE.HW + 0.18 && Math.abs(pd.z) < TABLE.HL + 0.12;
      const yv = over ? Math.max(pd.y, 0.13) : Math.max(pd.y, F + 0.32);
      P.group.position.set(pd.x, yv, pd.z);
      P.group.rotation.set(0, p === 0 ? 0 : Math.PI, 0);
      const t = pd.hitT;
      const sw = t < 0.22 ? Math.sin(Math.PI * t / 0.22) : 0;
      const side = game ? clamp((game.ball.x - pd.x) * -dirz * 3, -1, 1) : 0;
      const pitch = -0.25 - sw * 0.5;
      const HANDLE = 0.185 * PAD_SCALE;
      const need = over ? Math.acos(clamp((yv - 0.015) / (HANDLE * Math.cos(pitch)), 0, 1)) : 0;
      // il manico va verso il centro del corpo del giocatore
      const lx = pd.x * -dirz;
      if (Math.abs(lx) > 0.08 || !P.sgn) P.sgn = lx > 0 ? -1 : 1;
      const sgn = P.sgn;
      const roll = sgn * Math.max(Math.abs(side) * 0.4, need);
      P.roll = P.roll === undefined ? roll : P.roll + (roll - P.roll) * (1 - Math.exp(-16 * dt));
      // mai meno del necessario, anche mentre ruota
      if (Math.abs(P.roll) < need) P.roll = Math.sign(P.roll || sgn) * need;
      P.inner.position.set(0, 0, -sw * 0.1);
      P.inner.rotation.set(pitch, 0, P.roll);
      // racchetta "armata" per il super colpo: bordo dorato pulsante e scintille
      const armed = game && game.armed && game.armed[p];
      if (armed) {
        const k = 0.5 + 0.5 * Math.sin(this.time * 14);
        P.tick(dt, this.tmpCol.copy(COL.gold).multiplyScalar(2.5 + k * 3));
        if (Math.random() < 0.5) this.spark(pd.x + (Math.random() - 0.5) * 0.25, yv + (Math.random() - 0.3) * 0.25, pd.z, 0, 0.6, 0, COL.gold, 0.3);
      } else {
        P.tick(dt);
      }
      P.aura.tick(dt, (p === this.me ? 0.62 : 0.8) + this.heat * 0.5 + P.flash * 0.8);
      // in allenamento l'avversario è il lanciapalle
      if (game && game.tr && p !== this.me) P.group.visible = false;
      this.placeBlob(P.blob, pd.x, pd.y, pd.z, on);
    }
    this.placeBlob(this.ballBlob, b.x, b.y, b.z, on && !mir);

    this.updateFx(dt);
    this.animateArena(dt);

    // esultanza Eclissi: per un attimo si spegne tutto
    this.eclipse = Math.max(0, (this.eclipse || 0) - dt * 0.55); this.r.toneMappingExposure = (this.dark ? 0.42 : 1) * (1 - 0.72 * Math.min(1, this.eclipse * 1.6));
    this.bloom.strength = 0.5 + this.flash * 0.45 + this.eclipse * 0.9;
    this.composer.render(dt);
    this.flash = Math.max(0, this.flash - dt * 3);
  }

  updateTrail(visible, b, sp) {
    const H = this.hist, N = this.trailN;
    const h0 = H.length >= N ? H.pop() : [0, 0, 0]; h0[0] = b.x; h0[1] = b.y + BALL_VIS - R; h0[2] = b.z; H.unshift(h0);
    const kind = this.mineShot ? this.trailKind || 'base' : 'base', M = kind === 'base' || kind === 'scintille' ? 30 : N, two = kind === 'doppia' || kind === 'elica';
    while (H.length > N) H.pop();
    this.trail2.visible = false;
    this.trail.visible = visible && sp > 2.5 && H.length > 3;
    if (!this.trail.visible) { if (!visible) H.length = 0; return; }
    const cam = this.camera.position, pos = this.trailPos, col = this.trailCol;
    const c = this.spinColor, tc = this.trailTmp || (this.trailTmp = new THREE.Color());
    const bright = clamp(sp / 12, 0.4, 1.3);
    for (let i = 0; i < N; i++) {
      const p = H[Math.min(i, H.length - 1)];
      const a = H[Math.max(0, Math.min(i - 1, H.length - 1))], q = H[Math.min(i + 1, H.length - 1)];
      let tx = a[0] - q[0], ty = a[1] - q[1], tz = a[2] - q[2];
      const vx = cam.x - p[0], vy = cam.y - p[1], vz = cam.z - p[2];
      // lato del nastro: perpendicolare alla direzione e alla vista
      let sx = ty * vz - tz * vy, sy = tz * vx - tx * vz, sz = tx * vy - ty * vx;
      const l = Math.sqrt(sx * sx + sy * sy + sz * sz) || 1;
      const f = Math.max(0, 1 - i / (M - 1));
      let w = BALL_VIS * 0.9 * f, off = 0;
      if (kind === 'cometa') w *= 1.25 + 0.9 * f;
      else if (kind === 'serpente') { off = Math.sin(i * 0.62 - this.time * 26) * 0.055 * Math.min(1, i / 9); w *= 1.1; }
      else if (kind === 'doppia') { off = 0.026 * Math.min(1, i / 4); w *= 0.55; }
      else if (kind === 'elica') { off = Math.sin(i * 0.55 - this.time * 22) * 0.05 * Math.min(1, i / 5); w *= 0.62 + 0.35 * f; }
      else if (kind === 'fulmine') { const q = Math.sin((i + Math.floor(this.time * 30) * 7.3) * 91.7) * 43758.5; off = (q - Math.floor(q) - 0.5) * 0.085 * Math.min(1, i / 3); w *= 0.45 + (i % 4 === 0 ? 0.5 : 0); }
      else if (kind === 'pixel') w *= i % 4 < 2 ? 1.7 : 0;
      else if (kind === 'treno') w *= i % 11 === 10 ? 0.12 : 1.25;
      else if (kind === 'spettro') w *= 1.35;
      const nx = sx / l, ny = sy / l, nz = sz / l;
      sx = nx * w; sy = ny * w; sz = nz * w;
      const j = i * 6;
      if (two) {
        const q2 = this.trail2.geometry.attributes.position.array, a0 = p[0] - nx * off, a1 = p[1] - ny * off, a2 = p[2] - nz * off;
        q2[j] = a0 + sx; q2[j + 1] = a1 + sy; q2[j + 2] = a2 + sz; q2[j + 3] = a0 - sx; q2[j + 4] = a1 - sy; q2[j + 5] = a2 - sz;
      }
      const ox = p[0] + nx * off, oy = p[1] + ny * off, oz = p[2] + nz * off;
      pos[j] = ox + sx; pos[j + 1] = oy + sy; pos[j + 2] = oz + sz;
      pos[j + 3] = ox - sx; pos[j + 4] = oy - sy; pos[j + 5] = oz - sz;
      const k = f * f * bright * (i >= H.length ? 0 : 1);
      if (kind === 'spettro') tc.setHSL((i / M * 0.85 + this.time * 0.5) % 1, 1, 0.55); else if (kind === 'treno') { if (i % 11 > 1 && i % 11 < 9 && i % 2) tc.setRGB(1.5, 1.05, 0.5); else tc.copy(c).multiplyScalar(0.45); }
      else if (kind === 'elica') tc.setRGB(0.12, 1, 0.42).lerp(c, 0.25); else if (kind === 'fulmine') tc.setRGB(1, 1, 1).lerp(c, 0.45); else tc.copy(c);
      col[j] = col[j + 3] = tc.r * k; col[j + 1] = col[j + 4] = tc.g * k; col[j + 2] = col[j + 5] = tc.b * k;
    }
    this.trail.geometry.attributes.position.needsUpdate = true;
    this.trail.geometry.attributes.color.needsUpdate = true;
    if (two) { this.trail2.visible = true; this.trail2.geometry.attributes.position.needsUpdate = true; }
    if (kind === 'elica' && Math.random() < 0.6) this.spark(b.x, b.y, b.z, (Math.random() - 0.5) * 0.4, 0.3, (Math.random() - 0.5) * 0.4, COL.lime, 0.35);
    if (kind === 'scintille') for (let i = 0; i < 2; i++) this.spark(b.x, b.y, b.z, (Math.random() - 0.5) * 0.7, Math.random() * 0.6, (Math.random() - 0.5) * 0.7, c, 0.25 + Math.random() * 0.3);
  }

  updateFx(dt) {
    const pos = this.sparkPos, col = this.sparkCol;
    for (let i = 0; i < this.sparkN; i++) {
      const s = this.sparks[i];
      if (s.life <= 0) { pos[i * 3 + 1] = -99; continue; }
      s.life -= dt;
      s.vy -= 6 * dt;
      s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
      if (s.y < 0.005 && Math.abs(s.x) < TABLE.HW && Math.abs(s.z) < TABLE.HL && s.vy < 0) { s.y = 0.005; s.vy *= -0.4; }
      const f = Math.max(0, s.life / s.max) * 2.2;
      pos[i * 3] = s.x; pos[i * 3 + 1] = s.y; pos[i * 3 + 2] = s.z;
      col[i * 3] = s.r * f; col[i * 3 + 1] = s.g * f; col[i * 3 + 2] = s.b * f;
    }
    this.sparkPts.geometry.attributes.position.needsUpdate = true;
    this.sparkPts.geometry.attributes.color.needsUpdate = true;
    for (const r of this.rings) {
      if (!r.m.visible) continue;
      r.t += dt / r.dur;
      if (r.t >= 1) { r.m.visible = false; continue; }
      const e = 1 - Math.pow(1 - r.t, 3);
      const sc = r.size * (0.2 + e);
      r.m.scale.set(sc, sc, sc);
      r.m.material.opacity = (1 - r.t) * 0.9 * r.k;
      if (!r.flat) r.m.quaternion.copy(this.camera.quaternion);
    }
  }

  animateArena(dt) {
    if (this.decor) this.decor.userData.tick(this.time); if (this.skyU.sk.value) { this.skyU.t.value = this.time % 3600; this.skyU.sd.value = !this.show && this.camera.position.z < 0 ? -1 : 1; }
    if (this.style && this.style.rainbow) { const h = this.time * 0.045, C = this.rails; C[0].color.setHSL(h % 1, 1, 0.55).multiplyScalar(1.7); C[1].color.setHSL((h + 0.5) % 1, 1, 0.55).multiplyScalar(1.7); C[2].color.setHSL((h + 0.25) % 1, 1, 0.55).multiplyScalar(1.4); C[3].color.setHSL((h + 0.75) % 1, 1, 0.55).multiplyScalar(1.4); this.platEdge.color.setHSL((h + 0.35) % 1, 1, 0.55).multiplyScalar(1.4); }
    // scritte LED che scorrono e lampeggiano col colore di chi fa punto
    for (let side = 0; side < 2; side++) {
      this.ledPulse[side] = Math.max(0, this.ledPulse[side] - dt * 1.2);
      const base = this.sideCol ? this.sideCol[side] : ME_COL;
      const k = 1.1 + this.ledPulse[side] * 2.2;
      for (const m of this.leds[side]) {
        m.color.copy(base).multiplyScalar(k);
        if (m.map) m.map.offset.x = (this.time * 0.05 * (side ? -1 : 1)) % 1;
      }
    }
    // più lo scambio è lungo, più l'arena si accende
    const H = this.heat, U = this.floorU; U.time.value = this.time; U.heat.value = H; U.k.value = this.dark ? 0.6 : 1; if (U.wave.value < 1) U.wave.value = Math.min(1, U.wave.value + dt * 1.1);
    U.fogC.value.copy(this.scene.fog.color); U.fogD.value = this.scene.fog.density; if (this.sideCol) { U.c0.value.copy(this.sideCol[0]); U.c1.value.copy(this.sideCol[1]); }
    this.tierLine[0].color.setRGB(1, 1, 1).lerp(this.tmpCol.setRGB(1, 0.8, 0.45), H * 0.6).multiplyScalar(1 + H * 1.4);
    this.tierLine[1].color.setRGB(1, 1, 1).lerp(this.tmpCol.setRGB(1, 0.7, 0.95), H * 0.6).multiplyScalar(1 + H * 1.4);
    if (this.city) {
      const cam = this.camera, free = this.intro || this.cine || this.tv || this.me === 1;
      this.hub.world.aim(this.city, free ? 0 : Math.atan(Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * cam.aspect) + 0.14);
      this.cityU.pxm.value = this.cityU.px.value = 2 * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) / (innerHeight * this.lastPr); this.cityU.time.value += dt; if (this.city.userData.traffic) this.city.userData.traffic.move(dt); this.cityU.glow.value = H * 0.9 + (this.cityFlash = Math.max(0, (this.cityFlash || 0) - dt * 1.4)) * 0.8; }
    this.holoRing.rotation.y += dt * (0.15 + H * 1.2);
    this.holoRing.position.y = 2.9 + Math.sin(this.time * 0.6) * 0.06;
    this.netFlash = Math.max(0, (this.netFlash || 0) - dt * 3);
    this.tapeMat.emissiveIntensity = this.netFlash * 3;
    this.tableLed.color.setRGB(0.18, 0.95, 1).multiplyScalar(1.25 + 0.15 * Math.sin(this.time * 1.5));
    // pulviscolo che fluttua
    if (this.dust.visible) {
      const p = this.dust.geometry.attributes.position, a = p.array, n = this.q.dust;
      for (let i = 0; i < n; i++) {
        a[i * 3 + 1] += dt * 0.04 * (1 + (i % 5) * 0.2);
        a[i * 3] += Math.sin(this.time * 0.3 + i) * dt * 0.02;
        if (a[i * 3 + 1] > F + 4.5) a[i * 3 + 1] = F;
      }
      p.needsUpdate = true;
    }
  }

  placeBlob(m, x, y, z, vis) {
    m.visible = vis && m.userData.enabled;
    if (!m.visible) return;
    const onTable = Math.abs(x) <= TABLE.HW && Math.abs(z) <= TABLE.HL && y > -0.01;
    const sy = onTable ? 0.002 : F + 0.01;
    const hgt = Math.max(0, y - sy);
    m.position.set(x, sy, z);
    const s = m.userData.base * (1 + hgt * 1.2);
    m.scale.set(s, s, 1);
    m.material.opacity = 0.55 / (1 + hgt * 2.5);
  }
}
