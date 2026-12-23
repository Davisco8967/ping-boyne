// Serpentara Smash — i mini-giochi dei luoghi (e l'allenamento).
// Un lanciapalle dall'altra parte del tavolo manda palle sempre diverse; ogni
// gioco ha le sue regole. Le palle e i bersagli nascono da un "seme": con lo
// stesso seme tutti ricevono le stesse palle (sfida del giorno, sfide via link).

import * as P from './physics.js';
import { makeShot } from './shots.js';
import { Game } from './game.js';

const { HL, HW } = P.TABLE;

export function mulberry(a) {
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// time = secondi a disposizione, balls = palle, lives = errori concessi
export const GAMES = {
  allenamento: { time: 60 }, bersagli: { time: 45 }, angoli: { time: 45 }, corsie: { time: 45 }, banchi: { time: 75 }, arco: { time: 75 }, giro: { time: 60 },
  scuola: { steps: 7 },
  precisione: { balls: 15 }, smash: { balls: 12 }, muro: { lives: 3 }, treno: { lives: 3 },
};
export const COUNTER = { time: 'Tempo', balls: 'Palle', lives: 'Vite', steps: 'Passo' };
// Primi passi: un gesto alla volta, senza limiti di tempo. g = disegno del
// gesto, no = cosa dire se il colpo è un altro. Dopo 8 tentativi si va avanti.
export const STEPS = [
  { title: 'Rispondi', g: 'stay', text: 'Porta la racchetta davanti alla palla: la colpisce da sola. Non serve cliccare.', touch: 'Tieni il dito sullo schermo e porta la racchetta davanti alla palla: la colpisce da sola.', n: 3, ok: () => true, no: () => '' },
  { title: 'Mira', g: 'aim', aim: true, text: 'Il mirino sul tavolo mostra dove andrà. La palla va dalla parte del bordo che la tocca: con il sinistro va a sinistra, con il destro a destra. Prendi i due bersagli.', n: 2, ok: () => true, no: () => 'Fuori bersaglio: sposta di più la racchetta di lato e guarda il mirino.' },
  { title: 'Topspin', g: 'fwd', text: 'Mentre la palla arriva, spingi in avanti. Più spingi, più va veloce.', n: 2, ok: (l) => /opspin|SMASH|giro|PERFETTO/.test(l), no: (l) => (/Taglio|Smorzata/.test(l) ? 'Hai tirato indietro: qui si spinge in avanti.' : 'La racchetta era ferma: accompagna la palla in avanti.') },
  { title: 'Taglio', g: 'back', text: 'Mentre la palla arriva, tira indietro verso di te. La palla rallenta e resta bassa.', n: 2, ok: (l) => /Taglio|Smorzata/.test(l), no: (l) => (/opspin|SMASH|giro|PERFETTO/.test(l) ? 'Hai spinto in avanti: qui si tira indietro.' : 'La racchetta era ferma: tira indietro proprio mentre la palla arriva.') },
  { title: 'Effetto', g: 'side', text: 'Mentre colpisci, muovi deciso di lato: la palla curva in aria.', n: 2, ok: (l) => /laterale|giro/.test(l), no: () => 'Serve più movimento di lato, nel momento in cui la tocchi.' },
  { title: 'Schiacciata', g: 'smash', smash: true, text: 'Le palle alte diventano rosse. Quando è rossa, spingi forte in avanti.', n: 1, ok: (l) => /SMASH/.test(l), no: () => 'Quasi: aspetta che sia rossa e spingi più forte.' },
  { title: 'Servizio', g: 'serve', serve: true, text: 'Tieni premuto, trascina per scegliere l\'effetto e guarda l\'anteprima. Poi rilascia.', touch: 'Tieni premuta la levetta in basso, trascina per l\'effetto e rilascia. Con un tocco parte il servizio base.', n: 2, ok: () => true, no: () => '' },
];

export class Training extends Game {
  constructor({ game = 'allenamento', seed = (Math.random() * 4294967296) >>> 0, ...opts }) {
    // `type` e `seed` servono già dentro reset(), chiamato dal costruttore base
    super({ ...opts, mode: 'training', hooks: Object.assign(opts.hooks || {}, { trainInit: { type: GAMES[game] ? game : 'allenamento', seed } }) });
  }

  reset(first) {
    const ini = this.hooks.trainInit, R = GAMES[ini.type];
    this.type = ini.type; this.seed = ini.seed;
    this.noPerfect = ini.type === 'scuola';      // qui conta il tipo di colpo
    this.rand = mulberry(this.seed); this.rec = [];
    this.tr = { type: this.type, time: R.time || 0, left: R.balls || R.lives || 0, unit: R.time ? 'time' : R.balls ? 'balls' : R.steps ? 'steps' : 'lives', step: 0, done: 0,
      score: 0, combo: 0, hits: 0, shots: 0, good: 0, targets: [], tiles: [], feedT: 1.2, started: false, best: 0, level: 0 };
    super.reset(first);
    this.setup();
  }

  // I colpi si segnano arrotondati e si giocano arrotondati: chi li rifà dal
  // registro (replay.js) ottiene esattamente la stessa sfida.
  snap(sw) {
    const q = this.pads[this.me], r = (v) => Math.round(v * 1e4) / 1e4; q.x = r(q.x); q.y = r(q.y); q.z = r(q.z); q.hitOff = r(q.hitOff); sw = { fwd: r(sw.fwd), lat: r(sw.lat) };
    if (this.rec && this.rec.length < 800) this.rec.push([this.rallyId, this.k, q.x, q.y, q.z, q.hitOff, sw.fwd, sw.lat]); return sw;
  }
  // Tutto va a passi di fisica, anche il tempo e le attese: la sfida è la stessa
  // su un telefono lento e su un computer veloce, e si può rifare uguale.
  stepSim(dt, input) {
    if (this.phase === 'over') return;
    super.stepSim(dt, input); const r = this.rally, b = this.ball, tr = this.tr, s = dt / (P.TIME_SCALE * P.ENV.ts);
    // muro: rimanda appena la palla rimbalzata arriva in fondo al tavolo (o ricade)
    if (this.type === 'muro' && this.phase === 'rally' && r && r.hitter === this.me && r.landed && !r.over) { const far = b.z * P.dirOf(this.me); if (far > HL + 0.22 || (b.vy < 0 && b.y < 0.16 && far > 0.2)) this.wall(); }
    if (tr.started && tr.unit === 'time') { tr.time -= s; if (tr.time <= 0) { tr.time = 0; this.finish(); return; } }
    if (tr.unit === 'steps') { if (tr.step >= STEPS.length && this.phase !== 'rally') { this.finish(); return; } }
    else if (tr.unit !== 'time' && tr.left <= 0 && this.phase !== 'rally') { tr.left = 0; this.finish(); return; }
    if (this.type === 'giro' && tr.started) tr.targets.forEach((t, i) => { t.fill -= s / t.last; if (t.fill <= 0) { tr.targets[i] = this.newGlass(); tr.combo = 0; } });
    if (this.phase === 'point') { tr.wait -= s; if (tr.wait <= 0) this.startServe(); }
    else if (this.phase === 'serve' && this.server !== this.me) { tr.feedT -= s; if (tr.feedT <= 0) this.feed(); }
  }

  rnd(a, b) { return a + this.rand() * (b - a); }
  get server() { return this.lesson && this.lesson.serve ? this.me : 1 - this.me; }   // serve sempre il lanciapalle, tranne nella lezione sul servizio
  get lesson() { return this.type === 'scuola' && this.tr ? STEPS[this.tr.step] : null; }
  get counter() { return this.tr.unit === 'time' ? Math.ceil(this.tr.time) : this.tr.unit === 'steps' ? Math.min(this.tr.step + 1, STEPS.length) : this.tr.left; }

  setup() {
    const tr = this.tr, d = P.dirOf(this.me);
    if (['allenamento', 'bersagli', 'angoli'].includes(this.type)) { tr.targets = []; for (let i = 0; i < 3; i++) tr.targets.push(this.newTarget(i === 2)); }
    if (this.type === 'precisione') tr.targets = [this.newTarget(true)];
    if (this.type === 'banchi') {
      // otto banchi: la fila corta si prende col taglio, quella lunga col topspin
      const w = HW / 2;
      for (let r = 0; r < 2; r++) for (let c = 0; c < 4; c++) tr.tiles.push({ x: (c - 1.5) * w, z: d * (r ? 1.165 : 0.78), w: w - 0.05, d: r ? 0.34 : 0.38, on: false, hot: false });
    }
    if (this.type === 'corsie') {
      const w = HW * 2 / 3;
      for (let c = 0; c < 3; c++) tr.tiles.push({ x: (c - 1) * w, z: d * (HL / 2 + 0.03), w: w - 0.05, d: HL - 0.14, on: false, hot: false });
      this.callLane();
    }
    if (this.type === 'arco') this.newArc();
    if (this.type === 'giro') for (let i = 0; i < 3; i++) tr.targets.push(this.newGlass());
  }

  // un bicchiere sul bancone: fill va da 1 a 0 in `last` secondi. Più ne colpisci,
  // prima si svuotano; quelli dorati durano poco e valgono il doppio.
  newGlass() {
    const t = this.newTarget(this.rand() < 0.2), n = Math.min(1, this.tr.hits / 24); t.r = 0.2; t.fill = 1;
    t.last = (t.gold ? 5 : 8 + this.rand() * 2) * (1 - 0.35 * n); return t;
  }

  callLane() {
    const t = this.tr.tiles, was = t.findIndex((q) => q.hot);
    let k = Math.floor(this.rand() * 3); if (k === was) k = (k + 1 + Math.floor(this.rand() * 2)) % 3;
    t.forEach((q, i) => { q.hot = i === k; });
  }

  // cinque bersagli a semicerchio, come il palazzo di Via dei Colli della Serpentara
  newArc() {
    const d = P.dirOf(this.me), now = performance.now();
    this.tr.targets = [];
    for (let i = 0; i < 5; i++) {
      const a = Math.PI * (i / 4);
      this.tr.targets.push({ x: Math.cos(a) * 0.56, z: d * (0.8 + Math.sin(a) * 0.32), r: 0.175, gold: false, born: now + i * 60, on: false });
    }
  }

  // bersaglio sul campo avversario; i dorati valgono di più e sono più piccoli
  newTarget(gold = this.rand() < 0.18) {
    const d = P.dirOf(this.me), corner = this.type === 'angoli';
    let x, z, ok = false;
    for (let k = 0; k < 20 && !ok; k++) {
      if (corner) {
        const side = this.rand() < 0.5 ? -1 : 1;
        if (this.rand() < 0.6) { x = side * this.rnd(0.5, 0.62); z = d * this.rnd(0.74, 1.16); } else { x = this.rnd(-0.5, 0.5); z = d * this.rnd(1.08, 1.22); }
      } else { x = this.rnd(-0.55, 0.55); z = d * this.rnd(0.74, 1.18); }
      ok = this.tr.targets.every((t) => Math.hypot(t.x - x, t.z - z) > (k < 12 ? 0.42 : 0.32));
    }
    const r = this.type === 'precisione' ? 0.24 : corner ? (gold ? 0.12 : 0.155) : gold ? 0.13 : this.rnd(0.17, 0.22);
    return { x, z, r, gold: this.type === 'precisione' ? true : gold, born: performance.now() };
  }

  startServe() {
    this.phase = 'serve';
    this.rally = null;
    this.serveT = 0;
    this.ball = P.newBall();
    this.placeHeldBall();
    if (this.tr) {
      const fast = this.type === 'treno' ? Math.max(0.12, 0.6 - this.tr.good * 0.014) : 0.55;
      this.tr.feedT = this.tr.started ? fast : 1.2;
    }
  }

  // il lanciapalle tira una palla verso di me
  feed() {
    const m = 1 - this.me, d = P.dirOf(m), tr = this.tr, rnd = (a, b) => this.rnd(a, b);
    const b0 = { ...P.newBall(), x: rnd(-0.3, 0.3), y: 0.3, z: -d * (HL + 0.25) };
    const o = { tx: rnd(-0.5, 0.5), depth: rnd(0.75, 1.2), margin: 0.05, side: 0, cork: 0 };
    const k = this.rand();
    if (this.type === 'smash' || (this.lesson && this.lesson.smash)) Object.assign(o, { speed: rnd(5, 5.8), top: rnd(60, 160), margin: rnd(0.42, 0.55), depth: rnd(0.8, 1.05), tx: rnd(-0.35, 0.35) });
    else if (this.type === 'treno') { const l = Math.min(1.6, tr.good / 45); Object.assign(o, { speed: rnd(7, 8.5) + l * 8, top: rnd(200, 420) + l * 420, tx: rnd(-0.35, 0.35) - 0.2 * l * Math.sign(o.tx || 1) }); }
    else if (this.type === 'scuola') { b0.y = 0.2; Object.assign(o, { speed: rnd(5.8, 6.3), top: -rnd(150, 210), tx: rnd(-0.18, 0.18), depth: rnd(0.9, 1), margin: 0.02 }); }
    else if (this.type === 'muro' || this.type === 'precisione') Object.assign(o, { speed: rnd(6.5, 8), top: rnd(120, 280), tx: rnd(-0.3, 0.3) });
    else {
      const lvl = Math.min(1, tr.hits / 25);
      if (k < 0.45) Object.assign(o, { speed: rnd(7, 10 + lvl * 6), top: rnd(250, 600 + lvl * 400) });
      else if (k < 0.7) Object.assign(o, { speed: rnd(5, 7), top: -rnd(250, 600) });
      else { const sd = (this.rand() < 0.5 ? -1 : 1) * rnd(400, 800 + lvl * 300); Object.assign(o, { speed: rnd(6, 9), top: rnd(100, 300), side: sd, cork: -sd * 0.4 }); }
    }
    const nb = makeShot(b0, m, o, 0);
    this.pads[m].x = b0.x;
    this.applyHit(m, nb, null, false);
    tr.started = true;
  }

  // il muro rimanda la palla da dove l'ha presa, ogni volta un po' più forte
  wall() {
    const m = 1 - this.me, tr = this.tr, b = this.ball, l = Math.min(1.6, tr.good / 45);
    const vin = Math.hypot(b.vx, b.vy, b.vz);
    const b0 = { ...P.newBall(), x: P.clamp(b.x, -0.9, 0.9), y: P.clamp(b.y, 0.12, 0.7), z: b.z };
    const o = { tx: P.clamp(b.x * 0.55 + b.vx * 0.05 + this.rnd(-0.18, 0.18), -0.55, 0.55), depth: this.rnd(0.85, 1.15), margin: 0.05, side: 0, cork: 0,
      speed: P.clamp(vin * 0.62, 5.5, 8) + l * 7, top: 160 + l * 420 };
    this.pads[m].x = b0.x;
    this.applyHit(m, makeShot(b0, m, o, 0), null, false);
    this.hooks.fx && this.hooks.fx('wall', { x: b0.x, y: b0.y, z: b0.z });
  }

  score_(pts, d) { this.tr.score += pts; this.hooks.target && this.hooks.target({ pts, combo: this.tr.combo, ...d }); }

  // primi passi: avanti di uno, o un consiglio se il gesto non era quello
  nextStep(skip = false) {
    const tr = this.tr, d = P.dirOf(this.me), now = performance.now(); tr.step++; tr.done = 0; tr.fail = 0;
    tr.targets = STEPS[tr.step] && STEPS[tr.step].aim ? [-1, 1].map((s, i) => ({ x: s * 0.33, z: d * 0.92, r: 0.26, gold: false, born: now + i * 120 })) : [];
    this.hooks.step && this.hooks.step(tr.step, skip);
  }
  wrong(text) { const tr = this.tr; tr.fail = (tr.fail || 0) + 1; if (tr.fail >= 8) { this.nextStep(true); return; } this.hooks.wrong && this.hooks.wrong(text); }

  // regole dei mini-giochi al posto di quelle della partita
  rules(type, side) {
    const r = this.rally, me = this.me;
    if (this.phase !== 'rally' || !r || r.over) return;
    if (type === 'net') { r.net = true; return; }
    if (r.hitter !== me) {
      // palla del lanciapalle: se non la prendo è persa
      if (type === 'table' && side === me) { r.bounces[me]++; if (r.bounces[me] >= 2) this.endShot(false); }
      else if (type === 'floor' || type === 'dead' || (type === 'table' && side !== me)) this.endShot(false, r.bounces[me] === 0);
      return;
    }
    // il mio servizio rimbalza prima da me
    if (r.serve && type === 'table' && side === me && !r.bounces[me]) { r.bounces[me]++; return; }
    // il mio colpo: dove rimbalza?
    if (type === 'table' && side !== me) { if (r.landed) return; r.landed = true; this.landed(); }
    else if (type === 'table' && side === me) this.endShot(false);
    else if ((type === 'floor' || type === 'dead') && !r.landed) this.endShot(false);
  }

  landed() {
    const tr = this.tr, b = this.ball, at = { x: b.x, z: b.z };
    tr.good++;
    const dist = (t) => Math.hypot(b.x - t.x, b.z - t.z);
    const inTile = (t) => Math.abs(b.x - t.x) < t.w / 2 + 0.025 && Math.abs(b.z - t.z) < t.d / 2 + 0.025;
    switch (this.type) {
      case 'muro': tr.hits++; tr.combo = tr.good; this.score_(1, { ...at, small: true, quiet: true }); return;   // torna da sola (vedi update)
      case 'treno': tr.hits++; tr.combo = tr.good; this.score_(1, { ...at, small: true, quiet: true }); break;
      case 'scuola': {
        const S = STEPS[tr.step], l = this.lastLabel || '';
        const t = S && S.aim ? tr.targets.findIndex((q) => dist(q) < q.r) : 0;
        if (S && S.ok(l) && t >= 0) { tr.done++; tr.hits++; if (S.aim) tr.targets.splice(t, 1); this.score_(0, { ...at, school: true, n: S.n - tr.done }); if (tr.done >= S.n) this.nextStep(); }
        else if (S) this.wrong(S.no(l));
        break;
      }
      case 'smash': {
        const v = Math.hypot(b.vx, b.vy, b.vz) * 3.6 / 0.86, k = Math.round(Math.max(v, (this.lastTop || 0)));
        const pts = k >= 45 ? k : 0; if (pts) tr.hits++;
        tr.combo = 0; this.score_(pts, { ...at, gold: k >= 80, kmh: k, miss: !pts });
        break;
      }
      case 'precisione': {
        const t = tr.targets[0], q = dist(t);
        const pts = q < t.r ? Math.round(100 - q / t.r * 60) : 5;
        if (q < t.r) tr.hits++;
        this.score_(pts, { ...at, gold: pts >= 85, miss: pts === 5 });
        tr.targets = []; tr.targets = [this.newTarget(true)];
        break;
      }
      case 'banchi': case 'arco': {
        const L = this.type === 'arco' ? tr.targets : tr.tiles;
        const hit = this.type === 'arco' ? L.filter((t) => dist(t) < t.r).sort((a, c) => dist(a) - dist(c))[0] : L.find(inTile);
        if (hit && !hit.on) {
          hit.on = true; tr.hits++; tr.combo++;
          this.score_(100, { x: hit.x, z: hit.z });
          if (L.every((t) => t.on)) { this.score_(500, { x: 0, z: P.dirOf(this.me) * 0.7, gold: true, full: true }); tr.level++; if (this.type === 'arco') this.newArc(); else L.forEach((t) => { t.on = false; }); }
        } else { tr.combo = 0; this.score_(10, { ...at, miss: true }); }
        break;
      }
      case 'corsie': {
        const hot = tr.tiles.find((t) => t.hot);
        if (inTile(hot)) { tr.hits++; tr.combo++; this.score_(100 * Math.min(tr.combo, 5), { x: hot.x, z: b.z, gold: tr.combo >= 5 }); }
        else { tr.combo = 0; this.score_(10, { ...at, miss: true }); }
        this.callLane();
        break;
      }
      case 'giro': {
        let k = -1, q = 1e9; tr.targets.forEach((t, i) => { const d = dist(t); if (d < t.r && d < q) { q = d; k = i; } });
        if (k < 0) { tr.combo = 0; this.score_(10, { ...at, miss: true }); break; }
        const t = tr.targets[k]; tr.combo++; tr.hits++;
        this.score_(Math.round((50 + 100 * t.fill) * (t.gold ? 2 : 1) * Math.min(tr.combo, 5)), { x: t.x, z: t.z, gold: t.gold || t.fill > 0.8 });
        tr.targets[k] = this.newGlass(); break;
      }
      default: {
        let hit = -1, best = 1e9;
        tr.targets.forEach((t, i) => { const q = dist(t); if (q < t.r && q < best) { best = q; hit = i; } });
        if (hit >= 0) {
          const t = tr.targets[hit], centre = 1 - best / t.r;          // 1 = centro perfetto
          tr.combo++; tr.hits++;
          const pts = Math.round(((t.gold ? 250 : 100) + centre * 50) * Math.min(tr.combo, 5));
          this.score_(pts, { x: t.x, z: t.z, gold: t.gold });
          tr.targets[hit] = this.newTarget();
        } else { tr.combo = 0; this.score_(10, { ...at, miss: true }); }
      }
    }
    this.endShot(true);
  }

  // il mio colpo: la velocità della schiacciata si misura alla partenza
  applyHit(p, nb, label, ...rest) {
    super.applyHit(p, nb, label, ...rest);
    if (p === this.me) this.lastLabel = label || '';
    if (p === this.me) this.lastTop = Math.hypot(nb.vx, nb.vy, nb.vz) * 3.6;
  }

  endShot(ok, unfair) {
    const tr = this.tr;
    if (this.rally) this.rally.over = true;
    if (!ok && !unfair) {
      tr.combo = 0;
      this.hooks.target && this.hooks.target({ miss: true, pts: 0, combo: 0, life: tr.unit === 'lives' });
      if (tr.unit === 'lives') tr.left--;
      if (this.lesson) this.wrong(this.lesson.serve ? 'Non è entrata: trascina meno, o rilascia senza trascinare.' : this.rally && this.rally.hitter === this.me ? 'Fuori: spingi un po\' meno.' : 'Mancata: porta la racchetta dove cade la palla.');
    }
    if (tr.unit === 'balls' && !unfair) tr.left--;
    tr.shots++;
    this.phase = 'point';
    this.timer = Infinity; tr.wait = this.type === 'treno' && ok ? 0.12 : 0.35;
  }

  finish() {
    this.phase = 'over';
    if (this.rally) this.rally.over = true;
    this.hooks.over && this.hooks.over(this.me, this.score);
  }
}
