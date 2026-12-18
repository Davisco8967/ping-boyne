// Ping Boyne — grafica 3D (Three.js).
// Arena futuristica: pavimento lucido che riflette, luci al neon, ombre vere,
// bagliore (bloom), scia luminosa della pallina colorata dall'effetto,
// scintille sui colpi, onde sul tavolo ai rimbalzi.
// Tre livelli di qualità (alta, media, bassa) con scelta automatica.

import * as THREE from './vendor/three.module.min.js';
import { EffectComposer } from './vendor/addons/postprocessing/EffectComposer.js';
import { RenderPass } from './vendor/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from './vendor/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from './vendor/addons/postprocessing/OutputPass.js';
import { Reflector } from './vendor/addons/objects/Reflector.js';
import { TABLE, R, clamp } from './physics.js';

const BALL_VIS = 0.028;     // raggio disegnato (un po' più grande del reale per vederla bene)
const PAD_SCALE = 1.45;     // racchette un po' più grandi del reale
const F = TABLE.FLOOR;
const ME_COL = new THREE.Color(0xff6a3d);   // arancio: il mio lato
const OP_COL = new THREE.Color(0x3d9bff);   // blu: l'avversario
const COL = {
  top: new THREE.Color(0xff9f43), back: new THREE.Color(0x4cc9f0),
  side: new THREE.Color(0xc77dff), none: new THREE.Color(0xdfe8ff), smash: new THREE.Color(0xff3b30),
  bolt: new THREE.Color(0x9ff3ff), boom: new THREE.Color(0xff5cf0), ghost: new THREE.Color(0xb8c8ff), gold: new THREE.Color(0xffc94d),
};

// px = massimo di pixel disegnati per fotogramma: su uno schermo Retina
// grande non si disegnano 5 milioni di pixel, che renderebbero il gioco lento.
export const QUALITY = {
  alta:  { dpr: 2,    px: 3.2e6, bloom: true,  reflect: true,  shadow: 2048, dust: 200, msaa: 4 },
  media: { dpr: 1.5,  px: 1.9e6, bloom: true,  reflect: false, shadow: 1024, dust: 80,  msaa: 4 },
  bassa: { dpr: 1.25, px: 1.1e6, bloom: false, reflect: false, shadow: 0,    dust: 0,   msaa: 2 },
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
    scene.background = new THREE.Color(0x05070c);
    scene.fog = new THREE.FogExp2(0x05070c, 0.035);
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.05, 90);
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
    return touch ? (cores <= 4 ? 'bassa' : 'media') : (cores <= 2 ? 'media' : 'alta');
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
    this.floorTop.material.opacity = q.reflect ? 0.84 : 1;
    this.floorTop.material.needsUpdate = true;
    this.dust.visible = q.dust > 0;
    this.dust.geometry.setDrawRange(0, q.dust);
    if (this.bloom) this.bloom.enabled = q.bloom;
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
    const avg = P.t / P.n;
    P.t = 0; P.n = 0;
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

  // ------------------------------------------------------------ ambiente
  // Mappa d'ambiente per i riflessi: una stanza buia con pannelli luminosi.
  buildEnvironment() {
    const env = new THREE.Scene();
    const room = new THREE.Mesh(new THREE.BoxGeometry(30, 12, 30), new THREE.MeshBasicMaterial({ color: 0x06080d, side: THREE.BackSide }));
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
      panel(0.15, 5, 0.15, 0x29d3ff, 5, i * 3.5, 2, -14.8);
      panel(0.15, 5, 0.15, 0xff4fd8, 5, i * 3.5, 2, 14.8);
    }
    panel(0.2, 0.2, 26, 0x29d3ff, 4, -11.5, 0, 0);
    panel(0.2, 0.2, 26, 0xff6a3d, 4, 11.5, 0, 0);
    const pm = new THREE.PMREMGenerator(this.r);
    this.envTex = pm.fromScene(env, 0.035).texture;
    this.scene.environment = this.envTex;
    this.scene.environmentIntensity = 0.75;
    pm.dispose();
  }

  buildLights() {
    const s = this.scene;
    s.add(new THREE.HemisphereLight(0x8fa8ff, 0x0b0d12, 0.45));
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
  buildArena() {
    const s = this.scene;
    // specchio sotto, superficie lucida semitrasparente sopra
    this.mirror = new Reflector(new THREE.PlaneGeometry(60, 60), {
      textureWidth: 512, textureHeight: 512, color: 0x55606e, clipBias: 0.003,
    });
    this.mirror.userData.keep = true;
    this.mirror.rotation.x = -Math.PI / 2; this.mirror.position.y = F - 0.002;
    s.add(this.mirror);
    const floorTex = canvasTex(512, 512, (g, w, h) => {
      g.fillStyle = '#0c1018'; g.fillRect(0, 0, w, h);
      g.globalAlpha = 0.05;
      for (let i = 0; i < 4000; i++) { g.fillStyle = i % 2 ? '#000' : '#9ab'; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
      g.globalAlpha = 0.18; g.strokeStyle = '#26324a'; g.lineWidth = 2;
      for (let x = 0; x <= w; x += 64) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
      for (let y = 0; y <= h; y += 64) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    });
    floorTex.wrapS = floorTex.wrapT = THREE.RepeatWrapping; floorTex.repeat.set(15, 15);
    this.floorTop = new THREE.Mesh(new THREE.PlaneGeometry(60, 60),
      new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.42, metalness: 0.3, envMapIntensity: 0.6 }));
    this.floorTop.rotation.x = -Math.PI / 2; this.floorTop.position.y = F;
    this.floorTop.receiveShadow = true;
    this.floorTop.userData.keep = this.floorTop.userData.noRefl = true;
    s.add(this.floorTop);

    // campo di gara: bordo luminoso e linee sottili
    const court = new THREE.Mesh(new THREE.PlaneGeometry(8, 14), new THREE.MeshBasicMaterial({
      map: canvasTex(400, 700, (g, w, h) => {
        g.clearRect(0, 0, w, h);
        g.fillStyle = 'rgba(40,70,140,0.10)'; g.fillRect(0, 0, w, h);
        g.strokeStyle = 'rgba(120,200,255,0.95)'; g.lineWidth = 5; g.strokeRect(6, 6, w - 12, h - 12);
        g.strokeStyle = 'rgba(120,200,255,0.35)'; g.lineWidth = 2;
        g.beginPath(); g.moveTo(6, h / 2); g.lineTo(w - 6, h / 2); g.stroke();
      }), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.7,
    }));
    court.rotation.x = -Math.PI / 2; court.position.y = F + 0.003;
    court.userData.noRefl = true;
    s.add(court);

    // transenne con striscia LED e scritta che scorre
    this.leds = [[], []];
    const ledTex = canvasTex(2048, 64, (g, w, h) => {
      g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
      g.font = 'bold 40px system-ui, sans-serif'; g.textBaseline = 'middle'; g.fillStyle = '#fff';
      let x = 20;
      while (x < w) { g.fillText('PING BOYNE', x, h / 2 + 2); x += g.measureText('PING BOYNE').width + 40; g.fillText('◆', x, h / 2); x += 70; }
    });
    ledTex.wrapS = THREE.RepeatWrapping;
    this.ledTex = ledTex;
    const panelMat = new THREE.MeshStandardMaterial({ color: 0x0b0f17, roughness: 0.3, metalness: 0.6 });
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

    // gradinate vuote attorno al campo, con una linea di luce su ogni gradino
    const tierMat = new THREE.MeshStandardMaterial({ color: 0x0b1019, roughness: 0.55, metalness: 0.35 });
    const tierLine = this.tierLine = [emissive(0x2fc6ff, 1.25), emissive(0x7d6bff, 1.1)];
    this.heat = 0;
    for (let i = 0; i < 7; i++) {
      const hgt = 0.5 + i * 0.55, d = 0.85, y = F + hgt / 2;
      const lineM = tierLine[i % 2];
      for (const sx of [-1, 1]) {           // lati lunghi
        const x = sx * (5.1 + i * d), len = 15 + i * 2 * d;
        const t = new THREE.Mesh(new THREE.BoxGeometry(d, hgt, len), tierMat);
        t.position.set(x, y, 0); t.userData.noRefl = true; s.add(t);
        const l = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.02, len), lineM);
        l.position.set(x - sx * d / 2, F + hgt + 0.005, 0); s.add(l);
      }
      for (const sz of [-1, 1]) {           // fondi
        const z = sz * (8.1 + i * d), len = 10.2 + i * 2 * d;
        const t = new THREE.Mesh(new THREE.BoxGeometry(len, hgt, d), tierMat);
        t.position.set(0, y, z); t.userData.noRefl = true; s.add(t);
        const l = new THREE.Mesh(new THREE.BoxGeometry(len, 0.02, 0.03), lineM);
        l.position.set(0, F + hgt + 0.005, z - sz * d / 2); s.add(l);
      }
    }
    // anello olografico sospeso sopra il tavolo
    this.holoRing = new THREE.Group();
    const hr1 = new THREE.Mesh(new THREE.TorusGeometry(2.4, 0.012, 8, 160), emissive(0x7fe3ff, 2.2));
    const hr2 = new THREE.Mesh(new THREE.TorusGeometry(2.55, 0.006, 8, 160), emissive(0xff6ad5, 1.8));
    hr1.rotation.x = hr2.rotation.x = Math.PI / 2;
    this.holoRing.add(hr1, hr2);
    this.holoRing.position.y = 2.9;
    this.holoRing.userData.keep = true;
    s.add(this.holoRing);

    // pareti buie con colonne di luce
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x0a0d15, roughness: 0.85, metalness: 0.2 });
    const colMat = [emissive(0x29d3ff, 2.2), emissive(0xff4fd8, 2.2)];
    for (const z of [-15, 15]) {
      const wall = new THREE.Mesh(new THREE.PlaneGeometry(30, 12), wallMat);
      wall.position.set(0, F + 6, z); wall.rotation.y = z > 0 ? Math.PI : 0; wall.userData.noRefl = true; s.add(wall);
      for (let i = -3; i <= 3; i++) {
        const c = new THREE.Mesh(new THREE.BoxGeometry(0.08, 5, 0.08), colMat[z < 0 ? 0 : 1]);
        c.position.set(i * 3.6, F + 3, z * 0.99); s.add(c);
      }
    }
    for (const x of [-12, 12]) {
      const wall = new THREE.Mesh(new THREE.PlaneGeometry(30, 12), wallMat);
      wall.position.set(x, F + 6, 0); wall.rotation.y = x > 0 ? -Math.PI / 2 : Math.PI / 2; wall.userData.noRefl = true; s.add(wall);
      const line = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 28), emissive(0x29d3ff, 1.6));
      line.position.set(x * 0.99, F + 1.2, 0); s.add(line);
      const line2 = line.clone(); line2.position.y = F + 4.2; s.add(line2);
    }

    // cornice di luce sopra il tavolo e fasci luminosi
    const frameMat = emissive(0xe8f2ff, 2.6);
    const fr = new THREE.Group();
    const bar = (w, d, x, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.06, d), frameMat); m.position.set(x, 0, z); fr.add(m); };
    bar(3.6, 0.08, 0, -2.9); bar(3.6, 0.08, 0, 2.9); bar(0.08, 5.8, -1.8, 0); bar(0.08, 5.8, 1.8, 0);
    fr.position.y = 3.6; s.add(fr);
    const beamTex = canvasTex(4, 128, (g, w, h) => {
      const gr = g.createLinearGradient(0, 0, 0, h);
      gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
    });
    const beamMat = new THREE.MeshBasicMaterial({ map: beamTex, color: 0x9fc4ff, transparent: true, opacity: 0.028,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
    for (const [x, z] of [[-1.8, -2.9], [1.8, -2.9], [-1.8, 2.9], [1.8, 2.9]]) {
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 1.1, 4.3, 24, 1, true), beamMat);
      beam.position.set(x * 0.85, 3.6 - 2.15, z * 0.85);
      beam.userData.keep = beam.userData.noRefl = true;
      s.add(beam); (this.beams || (this.beams = [])).push(beam);
    }

    // maxischermi con il punteggio
    // i due maxischermi mostrano la stessa immagine: una sola texture
    this.screens = [];
    const c = document.createElement('canvas'); c.width = 1024; c.height = 384;
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    for (const z of [-14.6, 14.6]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 2.4), new THREE.MeshBasicMaterial({ map: t, color: new THREE.Color(1.3, 1.3, 1.3) }));
      m.position.set(0, F + 5.6, z); m.rotation.y = z > 0 ? Math.PI : 0;
      s.add(m);
      const edge = new THREE.Mesh(new THREE.BoxGeometry(6.6, 2.6, 0.05), new THREE.MeshStandardMaterial({ color: 0x111620, metalness: 0.7, roughness: 0.3 }));
      edge.position.set(0, F + 5.6, z + (z > 0 ? 0.04 : -0.04)); s.add(edge);
      this.screens.push({ c, t });
    }
    this.setScore(null);

    // pulviscolo nella luce
    const N = QUALITY.alta.dust;
    const pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 7; pos[i * 3 + 1] = F + Math.random() * 4.5; pos[i * 3 + 2] = (Math.random() - 0.5) * 11;
    }
    const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.dust = new THREE.Points(dg, new THREE.PointsMaterial({ size: 0.018, map: this.glow, color: 0x9fb8ff, transparent: true,
      opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.dust.userData.keep = this.dust.userData.noRefl = true;
    s.add(this.dust);
  }

  // Maxischermo: nomi e punteggio (null = titolo del gioco).
  setScore(info) {
    // ridisegnare e ricaricare la texture costa: solo se è cambiato qualcosa
    const key = JSON.stringify(info);
    if (key === this.scoreKey) return;
    this.scoreKey = key;
    for (const sc of this.screens.slice(0, 1)) {
      const g = sc.c.getContext('2d'), w = sc.c.width, h = sc.c.height;
      g.fillStyle = '#04070d'; g.fillRect(0, 0, w, h);
      const gr = g.createLinearGradient(0, 0, w, 0);
      gr.addColorStop(0, '#ff6a3d'); gr.addColorStop(1, '#3d9bff');
      g.strokeStyle = gr; g.lineWidth = 8; g.strokeRect(10, 10, w - 20, h - 20);
      g.textAlign = 'center'; g.textBaseline = 'middle';
      if (!info) {
        g.fillStyle = '#ffffff'; g.font = '800 120px system-ui, sans-serif';
        g.fillText('PING BOYNE', w / 2, h / 2 - 20);
        g.fillStyle = '#7fd8ff'; g.font = '600 40px system-ui, sans-serif';
        g.fillText('PING PONG 3D', w / 2, h / 2 + 80);
      } else {
        g.font = '600 46px system-ui, sans-serif';
        g.fillStyle = '#ff9a7a'; g.fillText(info.names[0].toUpperCase(), w * 0.25, 80);
        g.fillStyle = '#8fc2ff'; g.fillText(info.names[1].toUpperCase(), w * 0.75, 80);
        g.font = '800 190px system-ui, sans-serif';
        g.fillStyle = '#ff6a3d'; g.fillText(String(info.score[0]), w * 0.25, h / 2 + 50);
        g.fillStyle = '#3d9bff'; g.fillText(String(info.score[1]), w * 0.75, h / 2 + 50);
        g.fillStyle = '#ffffff'; g.font = '700 110px system-ui, sans-serif'; g.fillText(':', w / 2, h / 2 + 40);
        if (info.server >= 0) {
          g.fillStyle = '#ffd166';
          g.beginPath(); g.arc(info.server === 0 ? w * 0.25 - 150 : w * 0.75 + 150, h / 2 + 50, 16, 0, Math.PI * 2); g.fill();
        }
      }
      sc.t.needsUpdate = true;
    }
  }

  // ------------------------------------------------------------ tavolo
  buildTable() {
    const { HL, HW, NET_H, NET_HW } = TABLE;
    const s = this.scene;
    const top = canvasTex(512, 920, (g, w, h) => {
      g.fillStyle = '#14438c'; g.fillRect(0, 0, w, h);
      // leggera grana della vernice
      g.globalAlpha = 0.05;
      for (let i = 0; i < 9000; i++) { g.fillStyle = i % 2 ? '#000' : '#fff'; g.fillRect(Math.random() * w, Math.random() * h, 1.5, 1.5); }
      g.globalAlpha = 1;
      const lw = Math.round(w * 0.02 / (2 * HW));
      g.fillStyle = '#d9dee8';
      g.fillRect(0, 0, w, lw); g.fillRect(0, h - lw, w, lw);
      g.fillRect(0, 0, lw, h); g.fillRect(w - lw, 0, lw, h);
      g.fillRect(w / 2 - 1, 0, 2, h);
    });
    top.anisotropy = this.r.capabilities.getMaxAnisotropy();
    const side = new THREE.MeshStandardMaterial({ color: 0x0f2d5c, roughness: 0.4, metalness: 0.2 });
    const topMat = new THREE.MeshStandardMaterial({ map: top, roughness: 0.34, metalness: 0, envMapIntensity: 0.8 });
    const t = new THREE.Mesh(new THREE.BoxGeometry(HW * 2, 0.025, HL * 2), [side, side, topMat, side, side, side]);
    t.position.y = -0.0125; t.receiveShadow = true; t.castShadow = true;
    s.add(t);
    // striscia LED sotto il bordo del tavolo e alone sul pavimento
    this.tableLed = emissive(0x38d9ff, 2.2);
    const ledW = new THREE.Mesh(new THREE.BoxGeometry(HW * 2 - 0.06, 0.012, 0.012), this.tableLed);
    const ledL = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.012, HL * 2 - 0.06), this.tableLed);
    for (const z of [-1, 1]) { const m = ledW.clone(); m.position.set(0, -0.034, z * (HL - 0.03)); s.add(m); }
    for (const x of [-1, 1]) { const m = ledL.clone(); m.position.set(x * (HW - 0.03), -0.034, 0); s.add(m); }
    const halo = new THREE.Mesh(new THREE.PlaneGeometry(HW * 2 + 1.6, HL * 2 + 1.6), new THREE.MeshBasicMaterial({
      map: canvasTex(128, 200, (g, w, h) => {
        g.clearRect(0, 0, w, h);
        g.filter = 'blur(14px)';
        g.fillStyle = 'rgba(56,217,255,0.55)';
        g.fillRect(w * 0.22, h * 0.17, w * 0.56, h * 0.66);
        g.filter = 'none';
      }), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.6 }));
    halo.rotation.x = -Math.PI / 2; halo.position.y = F + 0.006; halo.userData.noRefl = true; s.add(halo);
    // ombra d'ambiente sotto il tavolo: lo "appoggia" sul pavimento
    const ao = new THREE.Mesh(new THREE.PlaneGeometry(HW * 2 + 0.9, HL * 2 + 0.9), new THREE.MeshBasicMaterial({
      map: canvasTex(128, 200, (g, w, h) => {
        g.clearRect(0, 0, w, h);
        g.filter = 'blur(10px)';
        g.fillStyle = 'rgba(0,0,0,0.85)';
        g.fillRect(w * 0.16, h * 0.12, w * 0.68, h * 0.76);
        g.filter = 'none';
      }), transparent: true, depthWrite: false, opacity: 0.75 }));
    ao.rotation.x = -Math.PI / 2; ao.position.y = F + 0.004; ao.renderOrder = 1; ao.userData.noRefl = true; s.add(ao);
    // pozza di luce calda attorno al campo: l'area di gioco risalta sul buio
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(10, 14), new THREE.MeshBasicMaterial({
      map: canvasTex(128, 180, (g, w, h) => {
        const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w * 0.62);
        gr.addColorStop(0, 'rgba(255,244,230,0.9)'); gr.addColorStop(0.55, 'rgba(200,220,255,0.35)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = gr; g.fillRect(0, 0, w, h);
      }), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.055, fog: false }));
    pool.rotation.x = -Math.PI / 2; pool.position.y = F + 0.002; pool.userData.noRefl = true; s.add(pool);

    // gambe e telaio in metallo
    const metal = new THREE.MeshStandardMaterial({ color: 0x2a2f3a, roughness: 0.3, metalness: 0.85 });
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
      const line = new THREE.Mesh(new THREE.BoxGeometry(HW * 1.2, 0.01, 0.052), emissive(0x38d9ff, 1.6));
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
      g.strokeStyle = 'rgba(15,18,26,0.95)'; g.lineWidth = 1;
      for (let x = 0; x <= w; x += 4) { g.beginPath(); g.moveTo(x + 0.5, 0); g.lineTo(x + 0.5, h); g.stroke(); }
      for (let y = 0; y <= h; y += 4) { g.beginPath(); g.moveTo(0, y + 0.5); g.lineTo(w, y + 0.5); g.stroke(); }
    });
    const net = new THREE.Mesh(new THREE.PlaneGeometry(NET_HW * 2, NET_H - 0.012),
      new THREE.MeshBasicMaterial({ map: netTex, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
    net.position.set(0, (NET_H - 0.012) / 2, 0);
    s.add(net);
    this.tapeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, emissive: 0x38d9ff, emissiveIntensity: 0 });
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
    const N = this.trailN = 30;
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
    this.hist = [];
    this.spinColor = new THREE.Color(0xffffff);
  }

  // ------------------------------------------------------------ racchette
  makePaddle() {
    const group = new THREE.Group();
    const inner = new THREE.Group();
    group.add(inner);
    const s = PAD_SCALE;
    // sempre "trasparenti" (con opacità 1 sembrano piene): passare dalla
    // racchetta semitrasparente a quella piena non ricompila gli shader
    const wood = new THREE.MeshStandardMaterial({ color: 0xc89b62, roughness: 0.6, transparent: true });
    const red = new THREE.MeshPhysicalMaterial({ color: 0xc8161f, roughness: 0.55, sheen: 0.4, sheenColor: 0xff8080, transparent: true });
    const black = new THREE.MeshPhysicalMaterial({ color: 0x15161a, roughness: 0.6, sheen: 0.3, sheenColor: 0x8090a0, transparent: true });
    const rim = new THREE.MeshBasicMaterial({ color: ME_COL.clone().multiplyScalar(2) });
    const ell = (r, h, mat, z) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r * s, r * s, h * s, 48), mat);
      m.rotation.x = Math.PI / 2; m.scale.set(1, 1, 1.08); m.position.z = z * s; m.castShadow = true;
      return m;
    };
    const blade = ell(0.076, 0.006, wood, 0);
    const front = ell(0.074, 0.003, red, -0.0045);
    const back = ell(0.074, 0.003, black, 0.0045);
    // bordo luminoso del colore del giocatore
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.0765 * s, 0.0022 * s, 8, 64), rim);
    ring.scale.set(1, 1.08, 1);
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.014 * s, 0.017 * s, 0.1 * s, 16), wood);
    handle.position.y = -0.125 * s; handle.castShadow = true;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.0175 * s, 0.0175 * s, 0.012 * s, 16), rim);
    cap.position.y = -0.175 * s;
    inner.add(blade, front, back, ring, handle, cap);
    this.scene.add(group);
    const blob = this.makeBlob(0.3);
    return { group, inner, mats: [wood, red, black], rim, blob, flash: 0, col: ME_COL.clone() };
  }

  // ------------------------------------------------------------ effetti
  buildFx() {
    // scintille
    const N = this.sparkN = 220;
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

  ring(x, y, z, color, size, dur, flat) {
    const r = this.rings[this.ringI];
    this.ringI = (this.ringI + 1) % this.rings.length;
    r.t = 0; r.dur = dur; r.size = size; r.flat = flat;
    r.m.position.set(x, y, z);
    r.m.material.color.copy(color).multiplyScalar(1.6);
    r.m.visible = true;
    if (flat) r.m.rotation.set(-Math.PI / 2, 0, 0);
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
        if (this.shakeOn !== false) { this.shakeA = Math.max(this.shakeA, d.special ? 0.06 : 0.05); this.flash = 1; }
      }
    } else if (type === 'bounce') {
      const v = clamp(d.v / 4, 0.2, 1);
      this.ring(d.x, 0.003, d.z, this.spinColor, 0.06 + v * 0.16, 0.35 + v * 0.15, true);
      for (let i = 0; i < 6 * v; i++) this.spark(d.x, 0.01, d.z, (Math.random() - 0.5) * 1.2, 0.6 + Math.random(), (Math.random() - 0.5) * 1.2, this.spinColor, 0.2 + Math.random() * 0.2);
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
      this.ledPulse[d.w] = 1;
    } else if (type === 'target' && d.x !== undefined) {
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
    for (let i = 0; i < 4; i++) {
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
    this.machine.visible = !!tr;
    this.targets.forEach((t) => { t.visible = false; });
    if (!tr) return;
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
      const c = tg.gold ? COL.gold : COL.back;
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
    this.lastW = w; this.lastH = h; this.lastPr = pr;
    this.r.setPixelRatio(pr);
    this.r.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.portrait = w / h < 0.9;
    this.camera.fov = this.portrait ? 64 : 50;
    this.camera.updateProjectionMatrix();
    if (!this.composer || this.composerMsaa !== this.q.msaa) {
      if (this.composer) { this.composer.dispose(); this.bloom.dispose(); }
      const rt = new THREE.WebGLRenderTarget(w * pr, h * pr, { type: THREE.HalfFloatType, samples: this.q.msaa });
      this.composer = new EffectComposer(this.r, rt);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.5, 0.5, 1.0);
      this.composer.addPass(this.bloom);
      this.composer.addPass(new OutputPass());
      this.composerMsaa = this.q.msaa;
    }
    this.bloom.enabled = this.q.bloom;
    this.composer.setPixelRatio(pr);
    this.composer.setSize(w, h);
    // il riflesso a metà risoluzione basta: il pavimento è opaco e sfumato
    const mr = this.mirror.getRenderTarget();
    const ms = Math.min(768, Math.round(Math.max(w, h) * pr * 0.45));
    mr.setSize(ms, Math.round(ms * Math.min(w, h) / Math.max(w, h)));
  }

  // colore del bordo luminoso della racchetta (o 'rainbow' che cambia colore)
  setSkin(p, color) {
    const P = this.pads[p];
    P.rainbow = color === 'rainbow';
    if (!P.rainbow) P.col.set(color);
  }

  setView(me, spectator = false) {
    this.me = me; this.camX = 0;
    // la propria racchetta è semitrasparente per non coprire la pallina
    this.pads.forEach((P, p) => {
      P.mats.forEach((m, i) => {
        const ghost = p === me && !spectator;
        m.opacity = ghost ? [0.18, 0.3, 0.5][i] : 1; m.depthWrite = !ghost;
      });
      P.col.copy(p === me ? ME_COL : OP_COL);
    });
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

  updateCamera(game, dt) {
    const cam = this.camera;
    const w = window.innerWidth, h = window.innerHeight;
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
    const fov = (this.portrait ? 64 : 50) - H * 3.5;
    if (Math.abs(cam.fov - fov) > 0.05) { cam.fov += (fov - cam.fov) * (1 - Math.exp(-2 * dt)); cam.updateProjectionMatrix(); }
    const y = this.portrait ? 1.7 : 1.28, z = this.portrait ? 3.95 : 3.5;
    cam.position.set(this.camX * s, y, z * s);
    cam.lookAt(this.camX * 0.4 * s, this.portrait ? -0.3 : -0.2, (this.portrait ? 0.15 : -0.3) * s);
    // scossone sulle schiacciate
    if (this.shakeA > 0.0005) {
      cam.position.x += (Math.random() - 0.5) * this.shakeA;
      cam.position.y += (Math.random() - 0.5) * this.shakeA;
      this.shakeA *= Math.exp(-10 * dt);
    }
  }

  // ------------------------------------------------------------ fotogramma
  render(game, dt) {
    this.time += dt;
    if (game) this.watchPerf(dt);
    if (this.pendingQ && (!game || game.phase !== 'rally')) {
      const q = this.pendingQ; this.pendingQ = null;
      this.scale = 0.85; this.perf.ceil = 1; this.perf.skip = 1;
      this.applyQuality(q);
    }
    this.updateCamera(game, dt);
    const on = !!game;
    this.beams.forEach((b) => { b.visible = !on; });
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
    if (special === 'bolt') target = COL.bolt;
    else if (special === 'ghost') target = COL.ghost;
    else if (special === 'boom') target = this.tmpCol.setHSL((this.time * 1.5) % 1, 1, 0.6);
    this.spinColor.lerp(target, special ? 0.5 : 0.2);
    // Fantasma: dopo la rete la palla diventa quasi invisibile per un attimo
    let alpha = 1;
    if (special === 'ghost' && game.rally) {
      const hit = game.rally.hitter, across = b.z * P_DIR(hit) > 0.15;
      if (across && b.spT < 0.75) alpha = 0.1 + 0.08 * Math.sin(this.time * 40);
    }
    this.ball.material.opacity = alpha;
    // Fulmine: scintille elettriche lungo la scia
    if (special === 'bolt' && sp > 5) {
      for (let i = 0; i < 3; i++) this.spark(b.x, b.y, b.z, (Math.random() - 0.5) * 1.5, (Math.random() - 0.5) * 1.5, (Math.random() - 0.5) * 1.5, COL.bolt, 0.15 + Math.random() * 0.15);
    }

    // alone: rosso pulsante se la palla è da schiacciare
    const smash = game && game.smashReady && game.smashReady(this.me);
    this.halo.visible = on && alpha > 0.5;
    this.halo.position.copy(this.ball.position);
    if (smash) {
      const p = 0.5 + 0.5 * Math.sin(this.time * 18);
      this.halo.material.color.copy(COL.smash).multiplyScalar(1.5 + p);
      this.halo.scale.setScalar(0.16 + p * 0.06);
      this.ball.material.emissive.copy(COL.smash); this.ball.material.emissiveIntensity = 0.3 + p * 0.4;
    } else {
      this.halo.material.color.copy(this.spinColor).multiplyScalar(0.8);
      this.halo.scale.setScalar(0.11);
      this.ball.material.emissive.setRGB(1, 1, 1); this.ball.material.emissiveIntensity = 0.18;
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

    this.updateTrail(on && game.phase !== 'serve' && alpha > 0.5, b, sp);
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
      P.flash = Math.max(0, P.flash - dt * 4);
      // racchetta "armata" per il super colpo: bordo dorato pulsante e scintille
      const armed = game && game.armed && game.armed[p];
      if (armed) {
        const k = 0.5 + 0.5 * Math.sin(this.time * 14);
        P.rim.color.copy(COL.gold).multiplyScalar(2.5 + k * 3);
        if (Math.random() < 0.5) this.spark(pd.x + (Math.random() - 0.5) * 0.25, yv + (Math.random() - 0.3) * 0.25, pd.z, 0, 0.6, 0, COL.gold, 0.3);
      } else {
        if (P.rainbow) P.col.setHSL((this.time * 0.22 + p * 0.5) % 1, 1, 0.55);
        P.rim.color.copy(P.col).multiplyScalar(1.6 + P.flash * 4);
      }
      // in allenamento l'avversario è il lanciapalle
      if (game && game.tr && p !== this.me) P.group.visible = false;
      this.placeBlob(P.blob, pd.x, pd.y, pd.z, on);
    }
    this.placeBlob(this.ballBlob, b.x, b.y, b.z, on);

    this.updateFx(dt);
    this.animateArena(dt);

    this.bloom.strength = 0.5 + this.flash * 0.7;
    this.composer.render(dt);
    this.flash = Math.max(0, this.flash - dt * 3);
  }

  updateTrail(visible, b, sp) {
    const H = this.hist, N = this.trailN;
    H.unshift([b.x, b.y + BALL_VIS - R, b.z]);
    if (H.length > N) H.pop();
    this.trail.visible = visible && sp > 2.5 && H.length > 3;
    if (!this.trail.visible) { if (!visible) H.length = 0; return; }
    const cam = this.camera.position, pos = this.trailPos, col = this.trailCol;
    const c = this.spinColor;
    const bright = clamp(sp / 12, 0.4, 1.3);
    for (let i = 0; i < N; i++) {
      const p = H[Math.min(i, H.length - 1)];
      const a = H[Math.max(0, Math.min(i - 1, H.length - 1))], q = H[Math.min(i + 1, H.length - 1)];
      let tx = a[0] - q[0], ty = a[1] - q[1], tz = a[2] - q[2];
      const vx = cam.x - p[0], vy = cam.y - p[1], vz = cam.z - p[2];
      // lato del nastro: perpendicolare alla direzione e alla vista
      let sx = ty * vz - tz * vy, sy = tz * vx - tx * vz, sz = tx * vy - ty * vx;
      const l = Math.sqrt(sx * sx + sy * sy + sz * sz) || 1;
      const f = 1 - i / (N - 1);
      const w = BALL_VIS * 0.9 * f;
      sx = sx / l * w; sy = sy / l * w; sz = sz / l * w;
      const j = i * 6;
      pos[j] = p[0] + sx; pos[j + 1] = p[1] + sy; pos[j + 2] = p[2] + sz;
      pos[j + 3] = p[0] - sx; pos[j + 4] = p[1] - sy; pos[j + 5] = p[2] - sz;
      const k = f * f * bright * (i >= H.length ? 0 : 1);
      col[j] = col[j + 3] = c.r * k; col[j + 1] = col[j + 4] = c.g * k; col[j + 2] = col[j + 5] = c.b * k;
    }
    this.trail.geometry.attributes.position.needsUpdate = true;
    this.trail.geometry.attributes.color.needsUpdate = true;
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
      r.m.material.opacity = (1 - r.t) * 0.9;
      if (!r.flat) r.m.quaternion.copy(this.camera.quaternion);
    }
  }

  animateArena(dt) {
    // scritte LED che scorrono e lampeggiano col colore di chi fa punto
    for (let side = 0; side < 2; side++) {
      this.ledPulse[side] = Math.max(0, this.ledPulse[side] - dt * 1.2);
      const base = this.sideCol ? this.sideCol[side] : ME_COL;
      const k = 1.1 + this.ledPulse[side] * 2.5 * (0.6 + 0.4 * Math.sin(this.time * 30));
      for (const m of this.leds[side]) {
        m.color.copy(base).multiplyScalar(k);
        if (m.map) m.map.offset.x = (this.time * 0.05 * (side ? -1 : 1)) % 1;
      }
    }
    // più lo scambio è lungo, più l'arena si accende
    const H = this.heat;
    this.tierLine[0].color.setRGB(0.18, 0.78, 1).lerp(this.tmpCol.setRGB(1, 0.45, 0.2), H).multiplyScalar(1.25 + H * 1.8);
    this.tierLine[1].color.setRGB(0.49, 0.42, 1).lerp(this.tmpCol.setRGB(1, 0.25, 0.6), H).multiplyScalar(1.1 + H * 1.8);
    this.holoRing.rotation.y += dt * (0.15 + H * 1.2);
    this.holoRing.position.y = 2.9 + Math.sin(this.time * 0.6) * 0.06;
    this.netFlash = Math.max(0, (this.netFlash || 0) - dt * 3);
    this.tapeMat.emissiveIntensity = this.netFlash * 3;
    this.tableLed.color.setRGB(0.22, 0.85, 1).multiplyScalar(1.25 + 0.15 * Math.sin(this.time * 1.5));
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
