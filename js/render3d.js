// Ping Boyne — grafica 3D con Three.js.
//
// La fisica lavora in "unità mondo" (tavolo 400 x 700, z = altezza): qui le
// convertiamo in unità di scena (x0.01). La telecamera sta sempre dietro il
// proprio campo: per il giocatore 1 la scena viene ruotata di 180°.
import * as THREE from './vendor/three.module.min.js';

const PB = window.PB, C = PB.C;
const K = 0.01;
const BALL_R = 0.075;
const TW = C.W * K, TL = C.H * K; // 4 x 7
const FLOOR_Y = -2.0; // il piano del tavolo è a y = 0
const SPIN_COLORS = { top: 0xff6b35, cut: 0x4cc9f0, side: 0xb388ff, none: 0xffffff };
const PADDLE_COLORS = [0xef476f, 0xffd166];

const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.25;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1b2a40);
scene.fog = new THREE.Fog(0x1b2a40, 18, 40);
const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 120);

// ------------------------------------------------------------------ luci
scene.add(new THREE.HemisphereLight(0xe8f1ff, 0x3a2c22, 1.5));
const key = new THREE.DirectionalLight(0xffffff, 2.4);
key.position.set(0.6, 14, 1.2); // quasi a picco: l'ombra della pallina dice dov'è
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
Object.assign(key.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 2, far: 30 });
key.shadow.bias = -0.0004;
key.shadow.normalBias = 0.02;
scene.add(key);
const rim = new THREE.DirectionalLight(0x7fb8ff, 0.6);
rim.position.set(-6, 5, -10);
scene.add(rim);
const warm = new THREE.PointLight(0xffd2a1, 30, 26, 1.4);
warm.position.set(0, 6, 6);
scene.add(warm);

// ------------------------------------------------------------------ palazzetto
const std = (color, opts) => new THREE.MeshStandardMaterial(Object.assign({ color }, opts || {}));

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const floor = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), std(0x26354a, { roughness: 0.95 }));
floor.rotation.x = -Math.PI / 2;
floor.position.y = FLOOR_Y;
floor.receiveShadow = true;
scene.add(floor);

// pavimento del campo, con righe chiare ai bordi
const courtTex = canvasTexture(512, 768, (g, w, h) => {
  g.fillStyle = '#3d5a8a';
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 2000; i++) { // grana leggera
    g.fillStyle = 'rgba(255,255,255,' + Math.random() * 0.025 + ')';
    g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
  }
  g.strokeStyle = 'rgba(255,255,255,0.55)';
  g.lineWidth = 6;
  g.strokeRect(10, 10, w - 20, h - 20);
});
const court = new THREE.Mesh(new THREE.PlaneGeometry(12, 18), std(0xffffff, { map: courtTex, roughness: 0.7 }));
court.rotation.x = -Math.PI / 2;
court.position.y = FLOOR_Y + 0.005;
court.receiveShadow = true;
scene.add(court);

// transenne basse intorno al campo
const boardMats = [0xef476f, 0x1f5fae, 0xffd166, 0x16324d].map((c) =>
  std(c, { roughness: 0.5, emissive: c, emissiveIntensity: 0.18 }));
function board(x, z, len, rotY, i) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(len, 0.75, 0.08), boardMats[i % boardMats.length]);
  m.position.set(x, FLOOR_Y + 0.375, z);
  m.rotation.y = rotY;
  m.castShadow = m.receiveShadow = true;
  scene.add(m);
}
for (let i = 0; i < 6; i++) {
  board(-5 + i * 2 + 0, -9, 1.96, 0, i);
  board(-5 + i * 2 + 0, 9, 1.96, 0, i + 2);
}
for (let i = 0; i < 9; i++) {
  board(-6, -8 + i * 2, 1.96, Math.PI / 2, i + 1);
  board(6, -8 + i * 2, 1.96, Math.PI / 2, i + 3);
}

// tribune in ombra con un po' di "pubblico" stilizzato
const standMat = std(0x2a3a52, { roughness: 1 });
const SHIRTS = [0xef476f, 0xffd166, 0x06d6a0, 0x118ab2, 0xf78c6b, 0xffffff, 0x8338ec, 0xff9f1c];
const SKINS = [0xf1c27d, 0xe0ac69, 0xc68642, 0x8d5524, 0xffdbac];
const seats = []; // [x, y, z] in coordinate del mondo
function stand(cx, cz, w, rotY) {
  const g = new THREE.Group();
  for (let r = 0; r < 5; r++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(w, 0.6, 1.1), standMat);
    step.position.set(0, FLOOR_Y + 0.3 + r * 0.6, r * 1.1);
    step.receiveShadow = true;
    g.add(step);
    for (let s = 0; s < w / 0.7; s++) {
      if (Math.random() < 0.18) continue;
      seats.push(new THREE.Vector3(-w / 2 + 0.35 + s * 0.7 + (Math.random() - 0.5) * 0.1, FLOOR_Y + 0.6 + r * 0.6, r * 1.1 - 0.15));
    }
  }
  g.position.set(cx, 0, cz);
  g.rotation.y = rotY;
  g.updateMatrixWorld();
  for (let i = seats.length - 1; i >= 0 && !seats[i].done; i--) { seats[i].applyMatrix4(g.matrixWorld); seats[i].done = true; }
  scene.add(g);
}
stand(0, -11.5, 16, Math.PI);
stand(-8.5, 0, 18, -Math.PI / 2);
stand(8.5, 0, 18, Math.PI / 2);

// pubblico: busto + testa, con InstancedMesh (poche chiamate di disegno anche su telefono)
const bodies = new THREE.InstancedMesh(new THREE.BoxGeometry(0.42, 0.5, 0.26), std(0xffffff, { roughness: 0.8 }), seats.length);
const heads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.15, 10, 8), std(0xffffff, { roughness: 0.7 }), seats.length);
const crowdBase = [];
{
  const m = new THREE.Matrix4(), c = new THREE.Color();
  seats.forEach((p, i) => {
    m.makeTranslation(p.x, p.y + 0.25, p.z);
    bodies.setMatrixAt(i, m);
    bodies.setColorAt(i, c.setHex(SHIRTS[(Math.random() * SHIRTS.length) | 0]));
    m.makeTranslation(p.x, p.y + 0.68, p.z);
    heads.setMatrixAt(i, m);
    heads.setColorAt(i, c.setHex(SKINS[(Math.random() * SKINS.length) | 0]));
    crowdBase.push({ p, ph: Math.random() * 6.28, sp: 2 + Math.random() * 2 });
  });
}
scene.add(bodies, heads);
let cheer = 0; // il pubblico salta dopo un punto
const cm = new THREE.Matrix4();
function animateCrowd(t, dt) {
  cheer = Math.max(0, cheer - dt * 0.6);
  crowdBase.forEach((s, i) => {
    const j = Math.max(0, Math.sin(t * s.sp * (1 + cheer * 2) + s.ph)) * (0.02 + cheer * 0.18);
    cm.makeTranslation(s.p.x, s.p.y + 0.25 + j, s.p.z);
    bodies.setMatrixAt(i, cm);
    cm.makeTranslation(s.p.x, s.p.y + 0.68 + j, s.p.z);
    heads.setMatrixAt(i, cm);
  });
  bodies.instanceMatrix.needsUpdate = heads.instanceMatrix.needsUpdate = true;
}

// ------------------------------------------------------------------ tavolo
const tableTex = canvasTexture(400, 700, (g, w, h) => {
  g.fillStyle = '#1d5aa6';
  g.fillRect(0, 0, w, h);
  g.strokeStyle = '#ffffff';
  g.lineWidth = 8;
  g.strokeRect(4, 4, w - 8, h - 8);
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(w / 2, 4);
  g.lineTo(w / 2, h - 4);
  g.stroke();
});
const tableTop = new THREE.Mesh(
  new THREE.BoxGeometry(TW, 0.06, TL),
  [std(0x174a8a), std(0x174a8a), std(0xffffff, { map: tableTex, roughness: 0.45 }), std(0x10243f), std(0x174a8a), std(0x174a8a)]
);
tableTop.position.y = -0.03;
tableTop.receiveShadow = true;
tableTop.castShadow = true;
scene.add(tableTop);
const metal = std(0x2a2f36, { metalness: 0.6, roughness: 0.4 });
const skirt = new THREE.Mesh(new THREE.BoxGeometry(TW - 0.3, 0.12, TL - 0.3), metal);
skirt.position.y = -0.12;
scene.add(skirt);
for (const sx of [-1, 1]) {
  for (const sz of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, -FLOOR_Y - 0.12, 0.1), metal);
    leg.position.set(sx * (TW / 2 - 0.35), (FLOOR_Y - 0.12) / 2, sz * (TL / 2 - 0.5));
    leg.castShadow = true;
    scene.add(leg);
  }
}

// rete
const netH = C.NET_H * K, netW = TW + 0.3;
const netTex = canvasTexture(256, 32, (g, w, h) => {
  g.clearRect(0, 0, w, h);
  g.strokeStyle = 'rgba(20,24,30,0.9)';
  g.lineWidth = 1;
  for (let x = 0; x <= w; x += 4) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
  for (let y = 0; y <= h; y += 4) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
});
netTex.wrapS = netTex.wrapT = THREE.RepeatWrapping;
netTex.repeat.set(4, 1);
const net = new THREE.Mesh(
  new THREE.PlaneGeometry(netW, netH),
  new THREE.MeshStandardMaterial({ map: netTex, transparent: true, side: THREE.DoubleSide, roughness: 1, alphaTest: 0.05 })
);
net.position.y = netH / 2;
net.castShadow = true;
scene.add(net);
const tape = new THREE.Mesh(new THREE.BoxGeometry(netW, 0.03, 0.012), std(0xf5f7fa));
tape.position.y = netH;
scene.add(tape);
for (const sx of [-1, 1]) {
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.05, netH + 0.06, 0.08), metal);
  post.position.set(sx * (netW / 2 + 0.02), netH / 2, 0);
  scene.add(post);
}

// ------------------------------------------------------------------ pallina
const ball = new THREE.Group();
const ballMesh = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 24, 16), std(0xff9a1f, { roughness: 0.35 }));
ballMesh.castShadow = true;
ball.add(ballMesh);
// anello che gira: rende visibile l'effetto
const ringMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
const ring = new THREE.Mesh(new THREE.TorusGeometry(BALL_R * 1.02, 0.009, 6, 24), ringMat);
ball.add(ring);
scene.add(ball);

const TRAIL = 12;
const trail = [];
for (let i = 0; i < TRAIL; i++) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(BALL_R * 0.8, 10, 8),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }));
  m.visible = false;
  scene.add(m);
  trail.push(m);
}
const trailPts = [];

// ------------------------------------------------------------------ racchette
function makePaddle(color) {
  const g = new THREE.Group(); // perno al centro della pala
  const tilt = new THREE.Group(); // inclinazione del colpo
  g.add(tilt);
  const R = 0.24;
  const wood = new THREE.Mesh(new THREE.CylinderGeometry(R, R, 0.02, 48), std(0xc99a62, { roughness: 0.6 }));
  wood.rotation.x = Math.PI / 2;
  const front = new THREE.Mesh(new THREE.CylinderGeometry(R - 0.01, R - 0.01, 0.014, 48), std(color, { roughness: 0.55 }));
  front.rotation.x = Math.PI / 2;
  front.position.z = -0.016;
  const back = new THREE.Mesh(new THREE.CylinderGeometry(R - 0.01, R - 0.01, 0.014, 48), std(new THREE.Color(color).multiplyScalar(0.7), { roughness: 0.6 }));
  back.rotation.x = Math.PI / 2;
  back.position.z = 0.016;
  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.28, 0.055), std(0x8a5a33, { roughness: 0.7 }));
  handle.position.y = -R - 0.12;
  for (const m of [wood, front, back, handle]) { m.castShadow = true; tilt.add(m); }
  // alone colorato per vedere bene la propria racchetta
  const glow = new THREE.Mesh(new THREE.RingGeometry(R + 0.015, R + 0.05, 48),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.35, side: THREE.DoubleSide }));
  glow.position.z = -0.03;
  tilt.add(glow);
  g.userData = { tilt, h: 0.4 };
  scene.add(g);
  return g;
}
const paddles = [makePaddle(PADDLE_COLORS[0]), makePaddle(PADDLE_COLORS[1])];

// ------------------------------------------------------------------ api
let side = 1; // 1: giocatore 0 in basso; -1: giocatore 1 in basso
let w = 1, h = 1, time = 0;
const tmp = new THREE.Vector3();

function toScene(x, y, z, out) {
  return (out || new THREE.Vector3()).set((x - C.W / 2) * K * side, z * K, (y - C.H / 2) * K * side);
}

function resize() {
  w = window.innerWidth;
  h = window.innerHeight;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(w, h, false);
  const aspect = w / h;
  camera.aspect = aspect;
  // in verticale (telefono) allarga il campo visivo perché il tavolo ci stia
  camera.fov = aspect >= 1 ? 42 : Math.min(78, 42 / Math.pow(aspect, 0.75));
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

const raycaster = new THREE.Raycaster();
const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const ndc = new THREE.Vector2();

const spinColor = (b) =>
  b.top > 0.4 ? SPIN_COLORS.top : b.top < -0.4 ? SPIN_COLORS.cut
    : Math.abs(b.curve) > 200 ? SPIN_COLORS.side : SPIN_COLORS.none;

function updatePaddle(g, p, dt) {
  const pad = g.pads[p], mesh = paddles[p], b = g.ball, ud = mesh.userData;
  // altezza automatica: la racchetta va incontro alla pallina
  let target = 0.42;
  const coming = (b.live && b.lastHitter === 1 - p) || (b.held && g.server === p);
  if (coming && Math.abs(b.y - pad.y) < 320) target = THREE.MathUtils.clamp(b.z * K + 0.02, 0.12, 1.25);
  ud.h += (target - ud.h) * (1 - Math.exp(-12 * dt));
  toScene(pad.x, pad.y, 0, mesh.position);
  mesh.position.y = ud.h + 0.06;
  // la pala guarda verso la rete
  const facesNet = PB.dir(p) * side; // direzione z (scena) verso l'avversario
  mesh.rotation.y = facesNet < 0 ? 0 : Math.PI;
  // inclinazione: in avanti chiude la pala (topspin), indietro la apre (taglio), di lato ruota
  const fwd = THREE.MathUtils.clamp((pad.vy || 0) * PB.dir(p) / 900, -1, 1);
  const lat = THREE.MathUtils.clamp((pad.vx || 0) / 900, -1, 1) * side * (facesNet < 0 ? 1 : -1);
  ud.tilt.rotation.x += (-fwd * 0.6 - ud.tilt.rotation.x) * (1 - Math.exp(-14 * dt));
  ud.tilt.rotation.z += (-lat * 0.5 + 0.35 - ud.tilt.rotation.z) * (1 - Math.exp(-14 * dt));
}

function updateBall(g, dt) {
  const b = g.ball;
  toScene(b.x, b.y, b.z, ball.position);
  ball.position.y += BALL_R;
  const col = spinColor(b);
  ringMat.color.setHex(col);
  // rotazione: topspin/taglio attorno all'asse x, laterale attorno all'asse y
  const travel = Math.sign(b.vy || 1) * side;
  ring.rotation.y = Math.PI / 2;
  ball.rotation.x += (b.top || 0) * travel * 26 * dt + 2 * dt;
  ball.rotation.y += ((b.curve || 0) / 20) * dt;
  ballMesh.material.opacity = 1;

  if (b.live) trailPts.push(ball.position.clone());
  if (trailPts.length > TRAIL || (!b.live && trailPts.length)) trailPts.shift();
  for (let i = 0; i < TRAIL; i++) {
    const m = trail[i], p = trailPts[i];
    m.visible = !!p;
    if (!p) continue;
    m.position.copy(p);
    const k = (i + 1) / trailPts.length;
    m.scale.setScalar(0.35 + 0.55 * k);
    m.material.opacity = 0.28 * k;
    m.material.color.setHex(col);
  }
}

function updateCamera(g, dt) {
  const aspect = w / h;
  let px = 0;
  if (g) px = toScene(g.pads[g.me].x, g.pads[g.me].y, 0, tmp).x;
  const back = aspect >= 1 ? 4.3 : 5.0;
  const up = aspect >= 1 ? 3.3 : 4.2;
  const tx = px * 0.25;
  camera.position.x += (tx - camera.position.x) * (1 - Math.exp(-3 * dt));
  camera.position.y = up;
  camera.position.z = TL / 2 + back;
  camera.lookAt(camera.position.x * 0.4, -0.35, -0.9);
}

let idleT = 0;
export const R3 = {
  setSide(f) { side = f; trailPts.length = 0; },

  // punto del mondo sotto il puntatore, sul piano a cui sta la racchetta
  pick(clientX, clientY, heightY) {
    ndc.set((clientX / w) * 2 - 1, -(clientY / h) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    plane.constant = -(heightY === undefined ? 0.4 : heightY);
    const hit = raycaster.ray.intersectPlane(plane, tmp);
    if (!hit) return null;
    return { x: hit.x / (K * side) + C.W / 2, y: hit.z / (K * side) + C.H / 2 };
  },

  // da coordinate mondo a pixel sullo schermo (per le scritte)
  project(x, y, z) {
    const v = toScene(x, y, z || 0).project(camera);
    return { x: (v.x + 1) / 2 * w, y: (1 - v.y) / 2 * h };
  },

  cheer() { cheer = 1; },

  render(g, dt) {
    time += dt;
    animateCrowd(time, dt);
    if (g) {
      updatePaddle(g, 0, dt);
      updatePaddle(g, 1, dt);
      updateBall(g, dt);
      ball.visible = true;
      updateCamera(g, dt);
    } else {
      // menu: la telecamera gira lentamente intorno al tavolo
      idleT += dt;
      const a = idleT * 0.12;
      camera.position.set(Math.sin(a) * 9, 4.6, Math.cos(a) * 9);
      camera.lookAt(0, -0.5, 0);
      ball.position.set(Math.sin(time * 1.7) * 1.2, BALL_R + Math.abs(Math.sin(time * 4)) * 0.8, Math.cos(time * 0.9) * 2.5);
      ball.visible = true;
      paddles[0].position.set(0.6, 0.4, TL / 2 + 0.5);
      paddles[0].rotation.y = 0;
      paddles[1].position.set(-0.6, 0.4, -TL / 2 - 0.5);
      paddles[1].rotation.y = Math.PI;
      for (const m of trail) m.visible = false;
      trailPts.length = 0;
    }
    renderer.render(scene, camera);
  },
};
