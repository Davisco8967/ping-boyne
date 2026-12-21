// Serpentara Smash — allenamento "Bersagli".
// Un lanciapalle dall'altra parte del tavolo manda palle sempre diverse
// (topspin, taglio, effetto laterale, sempre più veloci). Sul tavolo
// avversario compaiono dei bersagli: centrali per fare punti, la serie di
// bersagli consecutivi moltiplica il punteggio. 60 secondi.

import * as P from './physics.js';
import { makeShot } from './shots.js';
import { Game } from './game.js';

export const TRAIN_TIME = 60;

const rnd = (a, b) => a + Math.random() * (b - a);

export class Training extends Game {
  constructor(opts) {
    super({ ...opts, mode: 'training' });
  }

  reset(first) {
    this.tr = { time: TRAIN_TIME, score: 0, combo: 0, hits: 0, shots: 0, targets: [], feedT: 1.2, started: false, best: 0 };
    super.reset(first);
    this.tr.targets = [this.newTarget(), this.newTarget(), this.newTarget(true)];
  }

  get server() { return 1 - this.me; }   // il lanciapalle "serve" sempre

  // bersaglio sul campo avversario; i dorati valgono di più e sono più piccoli
  newTarget(gold = Math.random() < 0.18) {
    const d = P.dirOf(this.me);
    let x, z, ok = false;
    for (let k = 0; k < 20 && !ok; k++) {
      x = rnd(-0.55, 0.55); z = d * rnd(0.35, 1.2);
      ok = this.tr.targets.every((t) => Math.hypot(t.x - x, t.z - z) > 0.42);
    }
    return { x, z, r: gold ? 0.13 : rnd(0.17, 0.22), gold, born: performance.now() };
  }

  startServe() {
    this.phase = 'serve';
    this.rally = null;
    this.serveT = 0;
    this.ball = P.newBall();
    this.placeHeldBall();
    if (this.tr) this.tr.feedT = this.tr.started ? 0.55 : 1.2;
  }

  // il lanciapalle tira una palla verso di me
  feed() {
    const m = 1 - this.me, d = P.dirOf(m), tr = this.tr;
    const lvl = Math.min(1, tr.hits / 25);
    const b0 = { ...P.newBall(), x: rnd(-0.3, 0.3), y: 0.3, z: -d * (P.TABLE.HL + 0.25) };
    const k = Math.random();
    const o = { tx: rnd(-0.5, 0.5), depth: rnd(0.75, 1.2), margin: 0.05, side: 0, cork: 0 };
    if (k < 0.45) Object.assign(o, { speed: rnd(7, 10 + lvl * 6), top: rnd(250, 600 + lvl * 400) });
    else if (k < 0.7) Object.assign(o, { speed: rnd(5, 7), top: -rnd(250, 600) });
    else { const sd = (Math.random() < 0.5 ? -1 : 1) * rnd(400, 800 + lvl * 300); Object.assign(o, { speed: rnd(6, 9), top: rnd(100, 300), side: sd, cork: -sd * 0.4 }); }
    const nb = makeShot(b0, m, o, 0);
    this.pads[m].x = b0.x;
    this.applyHit(m, nb, null, false);
    tr.started = true;
  }

  // regole dell'allenamento al posto di quelle della partita
  rules(type, side) {
    const r = this.rally, tr = this.tr, me = this.me;
    if (this.phase !== 'rally' || !r || r.over) return;
    if (type === 'net') { r.net = true; return; }
    if (r.hitter !== me) {
      // palla del lanciapalle: se non la prendo è persa
      if (type === 'table' && side === me) { r.bounces[me]++; if (r.bounces[me] >= 2) this.endShot(false); }
      else if (type === 'floor' || type === 'dead' || (type === 'table' && side !== me)) this.endShot(false, r.bounces[me] === 0);
      return;
    }
    // il mio colpo: dove rimbalza?
    if (type === 'table' && side !== me) {
      const b = this.ball;
      let hit = -1, best = 1e9;
      tr.targets.forEach((t, i) => { const dd = Math.hypot(b.x - t.x, b.z - t.z); if (dd < t.r && dd < best) { best = dd; hit = i; } });
      if (hit >= 0) {
        const t = tr.targets[hit];
        tr.combo++;
        const centre = 1 - best / t.r;                         // 1 = centro perfetto
        const pts = Math.round(((t.gold ? 250 : 100) + centre * 50) * Math.min(tr.combo, 5));
        tr.score += pts;
        tr.hits++;
        this.hooks.target && this.hooks.target({ x: t.x, z: t.z, pts, combo: tr.combo, gold: t.gold });
        tr.targets[hit] = this.newTarget();
      } else {
        tr.score += 10; tr.combo = 0;
        this.hooks.target && this.hooks.target({ x: b.x, z: b.z, pts: 10, combo: 0, miss: true });
      }
      this.endShot(true);
    } else if (type === 'table' && side === me) this.endShot(false);
    else if (type === 'floor' || type === 'dead') this.endShot(false);
  }

  endShot(ok, unfair) {
    const tr = this.tr;
    if (this.rally) this.rally.over = true;
    if (!ok && !unfair) { tr.combo = 0; this.hooks.target && this.hooks.target({ miss: true, pts: 0, combo: 0 }); }
    tr.shots++;
    this.phase = 'point';
    this.timer = 0.35;
  }

  update(dtReal, input) {
    const dt = Math.min(dtReal, 0.05);
    super.update(dtReal, input);
    if (this.paused || this.phase === 'over') return;
    const tr = this.tr;
    if (tr.started) {
      tr.time -= dt;
      if (tr.time <= 0) {
        tr.time = 0;
        this.phase = 'over';
        if (this.rally) this.rally.over = true;
        this.hooks.over && this.hooks.over(this.me, this.score);
        return;
      }
    }
    if (this.phase === 'serve') {
      tr.feedT -= dt;
      if (tr.feedT <= 0) this.feed();
    }
  }
}
