// Ping Boyne — grafica 3D (Three.js).
// Scena semplice e pulita: palazzetto con pavimento sportivo, tavolo
// regolamentare, rete, pallina con ombra e scia, racchette.

import * as THREE from './vendor/three.module.min.js';
import { TABLE, R, clamp } from './physics.js';

const BALL_VIS = 0.028;     // raggio disegnato (un po' più grande del reale per vederla bene)
const PAD_SCALE = 1.45;
const COL = {
  top: new THREE.Color(0xff9f43), back: new THREE.Color(0x4cc9f0),
  side: new THREE.Color(0xc77dff), none: new THREE.Color(0xffffff),
};     // racchette un po' più grandi del reale

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.05;

    const scene = this.scene = new THREE.Scene();
    scene.background = new THREE.Color(0x1c2433);
    scene.fog = new THREE.Fog(0x1c2433, 16, 38);
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.1, 80);
    this.raycaster = new THREE.Raycaster();
    this.me = 0;
    this.camX = 0;
    this.idleT = 0;

    scene.add(new THREE.HemisphereLight(0xe6eeff, 0x3b2a24, 0.9));
    const key = new THREE.DirectionalLight(0xffffff, 2.0);
    key.position.set(1.5, 7, 2.5);
    scene.add(key);
    const fill = new THREE.DirectionalLight(0xcfe0ff, 0.6);
    fill.position.set(-3, 4, -5);
    scene.add(fill);

    this.buildArena();
    this.buildTable();
    this.buildBall();
    this.pads = [this.makePaddle(), this.makePaddle()];
    this.setView(0);
    this.pads.forEach((p) => scene.add(p.group));
    this.padShadows = [this.makeShadow(0.32), this.makeShadow(0.32)];
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  // ------------------------------------------------------------ scena
  buildArena() {
    const F = TABLE.FLOOR;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60),
      new THREE.MeshStandardMaterial({ color: 0x1b202a, roughness: 0.95 }));
    floor.rotation.x = -Math.PI / 2; floor.position.y = F;
    this.scene.add(floor);

    // campo di gara: pavimento sportivo rosso con bordo chiaro
    const court = new THREE.Mesh(new THREE.PlaneGeometry(7, 13),
      new THREE.MeshStandardMaterial({
        map: canvasTex(256, 476, (g, w, h) => {
          g.fillStyle = '#9a2f2a'; g.fillRect(0, 0, w, h);
          g.globalAlpha = 0.06;
          for (let i = 0; i < 1600; i++) { g.fillStyle = i % 2 ? '#000' : '#fff'; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
        }),
        roughness: 0.75, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
      }));
    court.rotation.x = -Math.PI / 2; court.position.y = F + 0.004;
    this.scene.add(court);

    // transenne basse attorno al campo
    const bMat = new THREE.MeshStandardMaterial({ color: 0x1f3d78, roughness: 0.6 });
    const tMat = new THREE.MeshStandardMaterial({ color: 0xdfe6f2, roughness: 0.5 });
    const addBar = (w, x, z, rot) => {
      const g = new THREE.Group();
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, 0.66, 0.04), bMat);
      b.position.y = F + 0.33;
      const t = new THREE.Mesh(new THREE.BoxGeometry(w, 0.05, 0.05), tMat);
      t.position.y = F + 0.68;
      g.add(b, t); g.position.set(x, 0, z); g.rotation.y = rot;
      this.scene.add(g);
    };
    addBar(7, 0, -6.5, 0); addBar(7, 0, 6.5, 0);
    addBar(13, -3.5, 0, Math.PI / 2); addBar(13, 3.5, 0, Math.PI / 2);

    // pareti lontane, leggermente illuminate
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x2c3a52, roughness: 1 });
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(40, 10), wallMat);
    wall.position.set(0, F + 5, -14); this.scene.add(wall);
    const wall2 = wall.clone(); wall2.position.z = 14; wall2.rotation.y = Math.PI; this.scene.add(wall2);
  }

  buildTable() {
    const { HL, HW, NET_H, NET_HW, FLOOR } = TABLE;
    const top = canvasTex(512, 920, (g, w, h) => {
      g.fillStyle = '#1d4f9a'; g.fillRect(0, 0, w, h);
      const lw = Math.round(w * 0.02 / (2 * HW));
      g.fillStyle = '#f4f6fa';
      g.fillRect(0, 0, w, lw); g.fillRect(0, h - lw, w, lw);
      g.fillRect(0, 0, lw, h); g.fillRect(w - lw, 0, lw, h);
      g.fillRect(w / 2 - 1, 0, 2, h);
    });
    top.anisotropy = this.r.capabilities.getMaxAnisotropy();
    const side = new THREE.MeshStandardMaterial({ color: 0x163e7c, roughness: 0.6 });
    const topMat = new THREE.MeshStandardMaterial({ map: top, roughness: 0.55, metalness: 0 });
    const t = new THREE.Mesh(new THREE.BoxGeometry(HW * 2, 0.03, HL * 2), [side, side, topMat, side, side, side]);
    t.position.y = -0.015;
    this.scene.add(t);

    const legMat = new THREE.MeshStandardMaterial({ color: 0x2a2e36, roughness: 0.5, metalness: 0.4 });
    const legH = -FLOOR - 0.03;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.05, legH, 0.05), legMat);
      leg.position.set(sx * (HW - 0.15), FLOOR + legH / 2, sz * (HL - 0.3));
      this.scene.add(leg);
    }
    const frame = new THREE.Mesh(new THREE.BoxGeometry(HW * 2 - 0.2, 0.05, HL * 2 - 0.2), legMat);
    frame.position.y = -0.06; this.scene.add(frame);
    // ombra morbida del tavolo sul pavimento
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(HW * 2 + 0.8, HL * 2 + 0.8), new THREE.MeshBasicMaterial({
      map: canvasTex(128, 128, (g, w, h) => {
        const gr = g.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, w / 2);
        gr.addColorStop(0, 'rgba(0,0,0,0.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = gr; g.fillRect(0, 0, w, h);
      }), transparent: true, depthWrite: false }));
    sh.rotation.x = -Math.PI / 2; sh.position.y = FLOOR + 0.008;
    this.scene.add(sh);

    // rete
    const netTex = canvasTex(512, 48, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      g.strokeStyle = 'rgba(20,24,32,0.9)'; g.lineWidth = 1;
      for (let x = 0; x <= w; x += 4) { g.beginPath(); g.moveTo(x + 0.5, 0); g.lineTo(x + 0.5, h); g.stroke(); }
      for (let y = 0; y <= h; y += 4) { g.beginPath(); g.moveTo(0, y + 0.5); g.lineTo(w, y + 0.5); g.stroke(); }
    });
    const net = new THREE.Mesh(new THREE.PlaneGeometry(NET_HW * 2, NET_H - 0.012),
      new THREE.MeshBasicMaterial({ map: netTex, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
    net.position.set(0, (NET_H - 0.012) / 2, 0);
    this.scene.add(net);
    const tape = new THREE.Mesh(new THREE.BoxGeometry(NET_HW * 2, 0.014, 0.005),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 }));
    tape.position.set(0, NET_H - 0.007, 0); this.scene.add(tape);
    const postMat = new THREE.MeshStandardMaterial({ color: 0x30343c, metalness: 0.5, roughness: 0.4 });
    for (const sx of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, NET_H + 0.01, 10), postMat);
      post.position.set(sx * NET_HW, (NET_H + 0.01) / 2, 0); this.scene.add(post);
      const clampM = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.03, 0.06), postMat);
      clampM.position.set(sx * (NET_HW - 0.02), 0.012, 0); this.scene.add(clampM);
    }
  }

  makeShadow(size) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
      map: this.blobTex || (this.blobTex = canvasTex(64, 64, (g, w, h) => {
        const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
        gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(0.5, 'rgba(0,0,0,0.6)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = gr; g.fillRect(0, 0, w, h);
      })), transparent: true, depthWrite: false, opacity: 0.5 }));
    m.rotation.x = -Math.PI / 2; m.scale.set(size, size, 1);
    m.renderOrder = 2;
    this.scene.add(m);
    return m;
  }

  buildBall() {
    const tex = canvasTex(128, 64, (g, w, h) => {
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#ff8a1f'; g.fillRect(0, h * 0.44, w, h * 0.12);
      g.fillStyle = '#d0d4da'; g.fillRect(w * 0.2, h * 0.2, w * 0.08, h * 0.1);
    });
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_VIS, 24, 16),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.35, emissive: 0x222222 }));
    this.scene.add(this.ball);
    this.ballShadow = this.makeShadow(0.08);
    this.trail = [];
    const tMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false });
    for (let i = 0; i < 10; i++) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(BALL_VIS * (0.85 - i * 0.06), 10, 8), tMat.clone());
      m.visible = false; this.scene.add(m); this.trail.push(m);
    }
    this.hist = [];
    this.spinColor = new THREE.Color(0xffffff);
  }

  makePaddle() {
    const group = new THREE.Group();
    const inner = new THREE.Group();
    group.add(inner);
    const s = PAD_SCALE;
    const wood = new THREE.MeshStandardMaterial({ color: 0xc89b62, roughness: 0.7 });
    const red = new THREE.MeshStandardMaterial({ color: 0xd3202a, roughness: 0.55 });
    const black = new THREE.MeshStandardMaterial({ color: 0x1a1a1c, roughness: 0.6 });
    const blade = new THREE.Mesh(new THREE.CylinderGeometry(0.076 * s, 0.076 * s, 0.006 * s, 40), wood);
    blade.rotation.x = Math.PI / 2; blade.scale.set(1, 1, 1.08);
    const front = new THREE.Mesh(new THREE.CylinderGeometry(0.074 * s, 0.074 * s, 0.003 * s, 40), red);
    front.rotation.x = Math.PI / 2; front.scale.set(1, 1, 1.08); front.position.z = -0.0045 * s;
    const back = new THREE.Mesh(new THREE.CylinderGeometry(0.074 * s, 0.074 * s, 0.003 * s, 40), black);
    back.rotation.x = Math.PI / 2; back.scale.set(1, 1, 1.08); back.position.z = 0.0045 * s;
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.028 * s, 0.1 * s, 0.024 * s), wood);
    handle.position.y = -0.125 * s;
    // il centro della racchetta è il punto di impatto
    inner.add(blade, front, back, handle);
    this.scene.add(group);
    return { group, inner, mats: [wood, red, black] };
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.r.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.portrait = w / h < 0.9;
    this.camera.fov = this.portrait ? 64 : 50;
    this.camera.updateProjectionMatrix();
  }

  setView(me) {
    this.me = me; this.camX = 0;
    // la propria racchetta è semitrasparente per non coprire la pallina
    this.pads.forEach((P, p) => P.mats.forEach((m) => {
      m.transparent = p === me; m.opacity = p === me ? 0.72 : 1; m.depthWrite = p !== me; m.needsUpdate = true;
    }));
  }

  // ------------------------------------------------------------ utilità
  // punto del piano y = 0.1 sotto il punto dello schermo (per il touch)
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

  // ------------------------------------------------------------ frame
  updateCamera(game, dt) {
    const cam = this.camera;
    if (!game) {
      // in attesa nel menu: giro lento attorno al tavolo
      this.idleT += dt * 0.12;
      const a = this.idleT;
      cam.position.set(Math.sin(a) * 4.2, 1.6, Math.cos(a) * 4.2);
      cam.lookAt(0, -0.1, 0);
      return;
    }
    const s = this.me === 0 ? 1 : -1;
    const pad = game.pads[this.me];
    const tx = clamp(pad.x * s, -1, 1) * 0.3;
    this.camX += (tx - this.camX) * (1 - Math.exp(-4 * dt));
    const y = this.portrait ? 1.7 : 1.28, z = this.portrait ? 3.95 : 3.5;
    cam.position.set(this.camX * s, y, z * s);
    cam.lookAt(this.camX * 0.4 * s, this.portrait ? -0.3 : -0.2, (this.portrait ? 0.15 : -0.3) * s);
  }

  render(game, dt) {
    this.updateCamera(game, dt);
    const b = game ? game.ball : { x: 0.3, y: R, z: 0.5, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0 };

    // pallina, rotazione visibile (rallentata) e ombra
    this.ball.position.set(b.x, b.y + BALL_VIS - R, b.z);
    const k = dt * 0.06;
    this.ball.rotation.x += b.wx * k; this.ball.rotation.y += b.wy * k; this.ball.rotation.z += b.wz * k;
    this.ball.visible = !!game;
    this.placeShadow(this.ballShadow, b.x, b.y, b.z, 0.07, !!game);

    // scia, colorata in base all'effetto: arancio = topspin, azzurro = taglio,
    // viola = effetto laterale, bianco = poco effetto
    const sp = Math.sqrt(b.vx * b.vx + b.vy * b.vy + b.vz * b.vz);
    const hs = Math.sqrt(b.vx * b.vx + b.vz * b.vz) || 1;
    const top = (b.wx * b.vz - b.wz * b.vx) / hs, sd = Math.abs(b.wy);
    const target = sd > 280 && sd > Math.abs(top) * 0.7 ? COL.side
      : top > 250 ? COL.top : top < -250 ? COL.back : COL.none;
    this.spinColor.lerp(target, 0.25);
    this.hist.unshift([b.x, b.y + BALL_VIS - R, b.z]);
    if (this.hist.length > 20) this.hist.pop();
    this.trail.forEach((m, i) => {
      const h = this.hist[(i + 1) * 2];
      m.visible = !!game && !!h && sp > 4;
      if (m.visible) { m.position.set(h[0], h[1], h[2]); m.material.opacity = 0.55 * (1 - i / 10); m.material.color.copy(this.spinColor); }
    });

    // racchette
    for (let p = 0; p < 2; p++) {
      const P = this.pads[p], pd = game ? game.pads[p] : { x: 0, y: 0.15, z: p === 0 ? 1.9 : -1.9, hitT: 9 };
      const dirz = p === 0 ? -1 : 1;
      P.group.visible = !!game;
      P.group.position.set(pd.x, pd.y, pd.z);
      P.group.rotation.set(0, p === 0 ? 0 : Math.PI, 0);
      // swing visivo dopo il colpo
      const t = pd.hitT;
      const sw = t < 0.22 ? Math.sin(Math.PI * t / 0.22) : 0;
      const side = game ? clamp((game.ball.x - pd.x) * -dirz * 3, -1, 1) : 0;
      P.inner.position.set(0, 0, -sw * 0.1);
      P.inner.rotation.set(-0.25 - sw * 0.5, 0, side * 0.5);
      this.placeShadow(this.padShadows[p], pd.x, pd.y, pd.z, 0.26, !!game);
    }

    this.r.render(this.scene, this.camera);
  }

  placeShadow(m, x, y, z, base, vis) {
    const onTable = Math.abs(x) <= TABLE.HW && Math.abs(z) <= TABLE.HL && y > -0.01;
    const sy = onTable ? 0.002 : TABLE.FLOOR + 0.01;
    const hgt = Math.max(0, y - sy);
    m.visible = vis;
    m.position.set(x, sy, z);
    const s = base * (1 + hgt * 1.2);
    m.scale.set(s, s, 1);
    m.material.opacity = 0.55 / (1 + hgt * 2.5);
  }
}
