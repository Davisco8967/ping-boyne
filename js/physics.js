// Serpentara Smash — fisica della pallina in unità reali (metri, secondi, rad/s).
//
// Sistema di riferimento: x = laterale, y = altezza (0 = piano del tavolo),
// z = lungo il tavolo. Il giocatore 0 sta dal lato z > 0, il giocatore 1 dal
// lato z < 0. La rete è in z = 0.

export const TABLE = {
  HL: 1.37,       // metà lunghezza (2,74 m)
  HW: 0.7625,     // metà larghezza (1,525 m)
  NET_H: 0.1525,  // altezza rete
  NET_HW: 0.915,  // la rete sporge 15,25 cm per lato
  FLOOR: -0.76,   // pavimento (il tavolo è alto 76 cm)
};
export const R = 0.02;            // raggio pallina (40 mm)
export const GRAV = 9.81;
export const KD = 0.13;           // resistenza dell'aria: a = -KD |v| v
export const KM = 0.0026;           // effetto Magnus:      a = KM (ω × v) / (1 + S / S_SAT)
export const S_SAT = 5;           // con tanto effetto e poca velocità la portanza si satura
export const E_TABLE = 0.89;      // coefficiente di restituzione sul tavolo
export const MU_TABLE = 0.25;     // attrito pallina-tavolo
export const DT = 1 / 240;        // passo fisso di simulazione
export const TIME_SCALE = 0.72;   // il gioco scorre un po' più lento del reale

// Regole della casa (i tetti da conquistare): moltiplicatori letti da ogni
// calcolo, quindi anche dalla mira, dal servizio e dal computer. Normalmente
// tutto vale 1 e il vento 0.
export const ENV = { g: 1, wind: 0, e: 1, mu: 1, ts: 1, dark: 0 };
export function setEnv(o) { Object.assign(ENV, { g: 1, wind: 0, e: 1, mu: 1, ts: 1, dark: 0 }, o || {}); }

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const dirOf = (p) => (p === 0 ? -1 : 1);   // verso in cui tira il giocatore p
export const sideOfZ = (z) => (z >= 0 ? 0 : 1);    // metà campo di chi

export function newBall() {
  return { x: 0, y: 0.3, z: 1.6, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0,
           roll: false, rollY: 0, still: 0, floorHit: false };
}

export function copyBall(b) { return Object.assign({}, b); }

const KEYS = ['x', 'y', 'z', 'vx', 'vy', 'vz', 'wx', 'wy', 'wz'];
export function packBall(b) { return KEYS.map((k) => b[k]); }
export function unpackBall(a) {
  const b = newBall();
  KEYS.forEach((k, i) => { b[k] = a[i]; });
  return b;
}

// Rimbalzo su una superficie orizzontale: restituzione sulla normale e attrito
// che accoppia velocità e rotazione (sfera cava, I = 2/3 m r²). Il topspin fa
// "scappare" la palla in avanti, il taglio la frena.
export function bounce(b, e, mu) {
  const vin = -b.vy;
  b.vy = vin * e;
  const ux = b.vx + b.wz * R;      // velocità del punto di contatto
  const uz = b.vz - b.wx * R;
  const u = Math.sqrt(ux * ux + uz * uz);
  if (u > 1e-6) {
    const dv = Math.min(mu * (1 + e) * vin, 0.4 * u); // 0.4 u = rotolamento puro
    const dx = -dv * ux / u, dz = -dv * uz / u;
    b.vx += dx; b.vz += dz;
    b.wx += -1.5 * dz / R;
    b.wz += 1.5 * dx / R;
  }
  if (b.vy < 0.35) { b.vy = 0; b.roll = true; b.rollY = b.y; }
}

// Super colpi (Arcade): b.sp dice quale, b.trk se il trucco è già scattato, b.z0 da
// dove è partito. Fanno
// parte della fisica, così gioco, avversario, spettatori e arbitro vedono la
// stessa palla. In volo agiscono "zig" e "met", gli altri al primo rimbalzo di là.
const ZIG = 4;                    // curvatura delle virate (1/m), alternata ogni mezzo metro
function trick(b) {
  b.trk = 1;
  const d = b.vz < 0 ? -1 : 1;
  if (b.sp === 'stop') { b.vx *= 0.12; b.vz *= 0.12; b.vy = 2.4; b.wx *= 0.1; b.wy *= 0.1; b.wz *= 0.1; }
  else if (b.sp === 'turbo') { b.vz = d * Math.min(15, Math.abs(b.vz) * 2.3); b.vx *= 1.4; b.vy = 1.9; }
  else if (b.sp === 'hook') { b.vx += (b.wy < 0 ? -d : d) * 4.2; b.vy = 2.1; b.wy = 0; }
  else if (b.sp === 'met') { b.vy = 5.2; b.vz = d * 2.3; b.vx *= 0.5; b.wx *= 0.1; b.wy *= 0.1; b.wz *= 0.1; }
}

// Accelerazione e integrazione in volo libero (Eulero semi-implicito).
function integrate(b, dt) {
  const vx = b.vx, vy = b.vy, vz = b.vz;
  const sp = Math.sqrt(vx * vx + vy * vy + vz * vz);
  // parametro di rotazione S = r|ω|/|v|: oltre un certo punto la portanza
  // della pallina smette di crescere (come misurato in galleria del vento)
  const w = Math.sqrt(b.wx * b.wx + b.wy * b.wy + b.wz * b.wz);
  const km = KM / (1 + (R * w) / ((sp + 0.5) * S_SAT));
  let ax = ENV.wind - KD * sp * vx + km * (b.wy * vz - b.wz * vy);
  let ay = -GRAV * ENV.g - KD * sp * vy + km * (b.wz * vx - b.wx * vz);
  if (b.sp && !b.trk) {
    if (b.sp === 'zig') ax += ((Math.floor(Math.abs(b.z - b.z0) * 2 + 0.5) & 1) === (b.wy < 0 ? 1 : 0) ? ZIG : -ZIG) * vz * vz;
    else if (b.sp === 'met' && vy < 0) ay -= GRAV * 1.8;
  }
  const az = -KD * sp * vz + km * (b.wx * vy - b.wy * vx);
  b.vx += ax * dt; b.vy += ay * dt; b.vz += az * dt;
  b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
  const decay = 1 - 0.08 * dt;
  b.wx *= decay; b.wy *= decay; b.wz *= decay;
}

// Un passo di fisica con collisioni. ev(tipo, lato) riceve gli eventi:
// 'table' (rimbalzo sul tavolo, lato), 'net', 'floor', 'dead'.
export function step(b, dt, ev) {
  const { HL, HW, NET_H, NET_HW, FLOOR } = TABLE;
  if (b.roll) {
    const f = 1 - 0.9 * dt;
    b.vx *= f; b.vz *= f;
    const pz = b.z;
    b.x += b.vx * dt; b.z += b.vz * dt;
    b.y = b.rollY;
    // rotola contro la rete
    if (b.rollY > 0 && (pz >= 0) !== (b.z >= 0) && Math.abs(b.x) < NET_HW) {
      b.z = pz >= 0 ? R : -R; b.vz *= -0.2;
      ev && ev('net');
    }
    // cade giù dal tavolo
    if (b.rollY > 0 && (Math.abs(b.x) > HW || Math.abs(b.z) > HL)) b.roll = false;
    if (b.vx * b.vx + b.vz * b.vz < 0.0025) {
      b.still += dt;
      if (b.still > 0.4 && !b.dead) { b.dead = true; ev && ev('dead'); }
    }
    return;
  }
  const py = b.y, pz = b.z;
  integrate(b, dt);

  // Rete: la pallina attraversa il piano z = 0 sotto il bordo superiore
  if ((pz >= 0) !== (b.z >= 0) && Math.abs(b.x) < NET_HW && b.y < NET_H + R && b.y > -0.02) {
    if (b.y < NET_H - R * 0.4) {
      // colpisce la rete: rimbalza indietro quasi senza energia
      b.z = pz >= 0 ? R : -R;
      b.vz *= -0.12; b.vx *= 0.4; b.vy *= 0.3;
      b.wx *= 0.3; b.wy *= 0.3; b.wz *= 0.3;
    } else {
      // tocca il nastro: perde velocità e salta un po'
      b.vz *= 0.45; b.vx *= 0.7;
      b.vy = Math.abs(b.vy) * 0.4 + 0.5;
      b.wx *= 0.5; b.wy *= 0.5; b.wz *= 0.5;
    }
    ev && ev('net');
    return;
  }

  // Tavolo
  if (b.vy < 0 && b.y < R && py >= R - 0.012 &&
      Math.abs(b.x) <= HW + R * 0.5 && Math.abs(b.z) <= HL + R * 0.5) {
    const across = b.z * b.vz > 0;
    b.y = R;
    bounce(b, E_TABLE * ENV.e, MU_TABLE * ENV.mu);
    if (b.sp && !b.trk && across) trick(b);
    ev && ev('table', sideOfZ(b.z));
    return;
  }
  // Pavimento
  if (b.vy < 0 && b.y < FLOOR + R) {
    b.y = FLOOR + R;
    bounce(b, 0.7, 0.4);
    if (!b.floorHit) { b.floorHit = true; ev && ev('floor'); }
    return;
  }
  // transenne attorno al campo (solo per la pallina ormai fuori gioco)
  if (b.y < FLOOR + 0.66) {
    if (Math.abs(b.z) > 6.45 && b.z * b.vz > 0) b.vz *= -0.4;
    if (Math.abs(b.x) > 3.45 && b.x * b.vx > 0) b.vx *= -0.4;
  }
  // Fuori area di gioco
  if (!b.dead && (Math.abs(b.z) > 9 || Math.abs(b.x) > 7)) { b.dead = true; ev && ev('dead'); }
}

// Fa avanzare la pallina di t secondi (tempo di simulazione).
export function advance(b, t, ev) {
  const n = Math.max(0, Math.round(t / DT));
  for (let i = 0; i < n; i++) step(b, DT, ev);
}

// ---------------------------------------------------------------------------
// Risolutore dei colpi: trova la velocità iniziale che porta la pallina, con
// la fisica completa (gravità, aria, Magnus), nel punto voluto del tavolo.

// Volo senza collisioni fino al piano del tavolo. Restituisce l'altezza sulla
// rete (clear, rispetto al bordo + raggio) e il punto di atterraggio.
function flight(s, maxT) {
  let crossed = false, clear = -1;
  const z0 = s.z;
  for (let t = 0; t < maxT; t += DT) {
    const pz = s.z, py = s.y;
    integrate(s, DT);
    if (!crossed && (pz >= 0) !== (s.z >= 0)) {
      crossed = true;
      const f = pz / (pz - s.z);
      clear = py + (s.y - py) * f - (TABLE.NET_H + R);
    }
    if (s.vy < 0 && s.y <= R) {
      if (!crossed) return { own: true, clear: -1, x: s.x, z: s.z, dist: (s.z - z0) };
      return { land: true, clear, x: s.x, z: s.z };
    }
    if (s.y < TABLE.FLOOR) break;
  }
  return { land: false, clear };
}

function makeShot(b0, d, aimX, depth, h, vy, top, side, cork = 0, sp = '') {
  const s = copyBall(b0);
  s.sp = sp; s.trk = 0; s.z0 = s.z; s.roll = false; s.dead = false; s.still = 0; s.floorHit = false;
  let dx = aimX - b0.x, dz = d * depth - b0.z;
  const n = Math.sqrt(dx * dx + dz * dz) || 1;
  dx /= n; dz /= n;
  s.vx = dx * h; s.vy = vy; s.vz = dz * h;
  // asse del topspin = su × direzione orizzontale
  // + effetto "a cavatappi" attorno alla direzione di volo: devia al rimbalzo
  s.wx = top * dz + cork * dx; s.wy = side; s.wz = -top * dx + cork * dz;
  return s;
}

function landDepth(r, d) { return r.land ? r.z * d : r.own ? -10 : 99; }

function solveVy(b0, d, aimX, depth, h, top, side, margin, cork, sp) {
  const clearAt = (vy) => flight(makeShot(b0, d, aimX, depth, h, vy, top, side, cork, sp), 2.5).clear;
  let lo = -14, hi = 9;
  if (clearAt(hi) < margin) return { tooSlow: true };
  for (let i = 0; i < 22; i++) {
    const mid = (lo + hi) / 2;
    if (clearAt(mid) >= margin) hi = mid; else lo = mid;
  }
  const vyC = hi;
  const r0 = flight(makeShot(b0, d, aimX, depth, h, vyC, top, side, cork, sp), 2.5);
  if (landDepth(r0, d) > depth) return { tooFast: true, vy: vyC, r: r0 };
  // Con tanto effetto la lunghezza non cresce sempre con vy (il taglio su una
  // palla che sale la riporta indietro): si cerca a passi il primo vy che
  // arriva oltre il bersaglio, poi si affina.
  let r = r0;
  lo = vyC; hi = null;
  for (let v = vyC + 0.3; v <= vyC + 7; v += 0.3) {
    const rv = flight(makeShot(b0, d, aimX, depth, h, v, top, side, cork, sp), 3);
    if (landDepth(rv, d) > depth) { hi = v; break; }
    lo = v; r = rv;
  }
  if (hi === null) return { tooSlow: true };
  for (let i = 0; i < 20; i++) {
    const mid = (lo + hi) / 2;
    const rm = flight(makeShot(b0, d, aimX, depth, h, mid, top, side, cork, sp), 3);
    if (landDepth(rm, d) > depth) hi = mid; else { lo = mid; r = rm; }
  }
  return { ok: true, vy: lo, r };
}

// o = { tx, depth, speed, top, side, margin }
//  tx: x di atterraggio; depth: distanza dalla rete nel campo avversario;
//  speed: velocità orizzontale desiderata; top: rad/s (+ topspin, - taglio);
//  side: rad/s attorno all'asse verticale; margin: altezza minima sulla rete.
export function solveShot(b0, p, o, tries = 0) {
  const d = dirOf(p);
  let aimX = o.tx, h = o.speed, res = null;
  for (let iter = 0; iter < 5; iter++) {
    // velocità orizzontale: se troppo veloce/lenta si restringe l'intervallo
    let hLo = 0, hHi = Infinity;
    h = o.speed;
    for (let k = 0; k < 16; k++) {
      res = solveVy(b0, d, aimX, o.depth, h, o.top, o.side, o.margin, o.cork || 0, o.sp);
      if (res.ok) break;
      if (res.tooFast) { hHi = h; h = hLo > 0 ? (hLo + h) / 2 : h * 0.86; }
      else { hLo = h; h = hHi < Infinity ? (h + hHi) / 2 : Math.min(h * 1.15, 30); }
    }
    if (!res.ok || !res.r || !res.r.land) break;
    const err = o.tx - res.r.x;
    if (Math.abs(err) < 0.01) break;
    aimX = clamp(aimX + err, -3, 3);
  }
  // colpo impossibile con tutto quell'effetto (succede solo in casi estremi):
  // si riprova con un po' meno rotazione
  if ((!res || !res.ok) && tries < 2) {
    return solveShot(b0, p, { ...o, top: o.top * 0.65, side: o.side * 0.65, cork: (o.cork || 0) * 0.65 }, tries + 1);
  }
  const vy = res && res.vy !== undefined ? res.vy : 2.5;
  const s = makeShot(b0, d, aimX, o.depth, h, vy, o.top, o.side, o.cork || 0, o.sp);
  return s;
}

// Servizio: la pallina deve rimbalzare prima nel proprio campo e poi in quello
// avversario. o = { tx, depth, top, side, own } (own = distanza dalla rete del
// primo rimbalzo nel proprio campo).
function serveFlight(s) {
  let first = null, second = null, clear = -1, crossed = false;
  const ev = (type, side) => {
    if (type !== 'table') return;
    if (!first) first = { z: s.z, x: s.x, side };
    else if (!second) second = { z: s.z, x: s.x, side };
  };
  for (let t = 0; t < 3 && !second; t += DT) {
    const pz = s.z, py = s.y;
    // senza rete: misuriamo solo l'altezza al passaggio
    const { HL, HW } = TABLE;
    integrate(s, DT);
    if (!crossed && first && (pz >= 0) !== (s.z >= 0)) {
      crossed = true;
      const f = pz / (pz - s.z);
      clear = py + (s.y - py) * f - (TABLE.NET_H + R);
    }
    if (s.vy < 0 && s.y < R && Math.abs(s.x) <= HW + 3 && Math.abs(s.z) <= HL + 0.5) {
      s.y = R; bounce(s, E_TABLE * ENV.e, MU_TABLE * ENV.mu); s.roll = false;
      ev('table', sideOfZ(s.z));
    }
    if (s.y < TABLE.FLOOR) break;
  }
  return { first, second, clear };
}

export function solveServe(b0, p, o) {
  const d = dirOf(p);
  const z1 = -d * o.own;         // primo rimbalzo nel proprio campo
  // direzione verso il bersaglio finale
  let aimX = o.tx;
  const aimMake = (h, vy) => {
    const s = copyBall(b0);
    let dx = aimX - b0.x, dz = d * o.depth - b0.z;
    const n = Math.sqrt(dx * dx + dz * dz); dx /= n; dz /= n;
    s.sp = o.sp || ''; s.trk = 0; s.z0 = s.z;
    s.vx = dx * h; s.vy = vy; s.vz = dz * h;
    const ck = o.cork || 0;
    s.wx = o.top * dz + ck * dx; s.wy = o.side; s.wz = -o.top * dx + ck * dz;
    s.roll = false;
    return s;
  };
  const firstFor = (h) => {
    // vy tale che il primo contatto sia in z1
    let lo = -7, hi = 3;
    for (let i = 0; i < 20; i++) {
      const mid = (lo + hi) / 2;
      const r = flight(aimMake(h, mid), 2);
      const zz = r.own ? r.z : r.land ? r.z : b0.z + d * 99;
      if ((zz - z1) * d > 0) hi = mid; else lo = mid;
    }
    return lo;
  };
  let best = null;
  for (let iter = 0; iter < 5; iter++) {
    let lo = 1.5, hi = 14;
    for (let i = 0; i < 18; i++) {
      const h = (lo + hi) / 2;
      const vy = firstFor(h);
      const r = serveFlight(aimMake(h, vy));
      const dep = r.second ? r.second.z * d : 99;
      best = { h, vy, r };
      if (dep > o.depth) hi = h; else lo = h;
    }
    // altezza sulla rete minima garantita
    let h = best.h;
    for (let k = 0; k < 12 && best.r.clear < 0.02; k++) {
      h *= 1.04;
      const vy = firstFor(h);
      best = { h, vy, r: serveFlight(aimMake(h, vy)) };
    }
    if (!best.r.second) break;
    const err = o.tx - best.r.second.x;
    if (Math.abs(err) < 0.01) break;
    aimX = clamp(aimX + err, -3, 3);
  }
  return aimMake(best.h, best.vy);
}

// Altezza massima che la pallina raggiungerà dopo il prossimo rimbalzo nel
// campo `side` (-1 se non ci rimbalza): serve a capire in anticipo se sarà
// una palla da schiacciare.
export function apexAfterBounce(b, side, maxT = 2) {
  const s = copyBall(b);
  let bounced = false, apex = -1, done = false;
  for (let t = 0; t < maxT && !done; t += DT) {
    step(s, DT, (ty, sd) => {
      if (ty === 'table') { if (bounced || sd !== side) done = true; else { bounced = true; apex = s.y; } }
      else if (ty !== 'net') done = true;
    });
    if (bounced) {
      if (s.y > apex) apex = s.y;
      if (s.vy <= 0 && s.y < apex) done = true;
    }
  }
  return bounced ? apex : -1;
}

// Componente di topspin (+) o taglio (-) di una pallina rispetto a chi la
// riceve: positivo = topspin in arrivo.
export function incomingTop(b) {
  const h = Math.sqrt(b.vx * b.vx + b.vz * b.vz) || 1;
  const dx = b.vx / h, dz = b.vz / h;
  return b.wx * dz - b.wz * dx;
}

// Effetto laterale in arrivo: positivo = la palla curva verso la destra di chi
// la riceve (wy < 0 la fa curvare a destra rispetto al verso di volo, che per
// chi la riceve è la sinistra).
export function incomingSide(b) { return b.wy; }
