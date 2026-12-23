// Serpentara Smash — modalità spettatore.
//
// Riceve la trasmissione di chi ospita la partita (colpi, punti, racchette,
// stato) e la ricostruisce: tra un colpo e l'altro la palla è simulata con la
// stessa fisica dei giocatori, quindi bastano pochi messaggi per vederla fluida.

import * as P from './physics.js';
import { Game, isOver, REASONS } from './game.js';
import { superOf } from './shots.js';

// Il canale degli spettatori è pubblico: si accettano solo dati sensati.
const fin = Number.isFinite;
const vec = (a, n) => Array.isArray(a) && a.length === n && a.every(fin);
const score = (s) => (Array.isArray(s) && s.length === 2 && s.every((v) => Number.isInteger(v) && v >= 0 && v < 1000) ? s.slice() : null);

export class Watch extends Game {
  constructor({ hooks = {}, win = 11 }) {
    super({ mode: 'watch', me: 0, hooks, win });
    this.cd = 0;
    this.names = ['Giocatore 1', 'Giocatore 2'];
    this.padTgt = [null, null];
    this.lastMsg = performance.now();
    this.synced = false;
  }

  isAuthority() { return false; }

  onStream(m) {
    if (!m || typeof m !== 'object') return;
    this.lastMsg = performance.now();
    switch (m.t) {
      case 'hit':
        if ((m.p !== 0 && m.p !== 1) || !vec(m.b, 9)) return;
        this.applyHit(m.p, P.unpackBall(m.b), typeof m.lb === 'string' ? m.lb.slice(0, 20) : '', !!m.s, superOf(m.sp) ? m.sp : '');
        return;
      case 'pt': {
        const sc = score(m.score);
        if (!sc || (m.w !== 0 && m.w !== 1)) return;
        if (this.phase === 'point' || this.phase === 'over') return;
        this.score = sc;
        if (this.rally) this.rally.over = true;
        this.hooks.fx && this.hooks.fx('point', { w: m.w });
        this.phase = 'point';
        this.timer = 1.6;
        this.hooks.point && this.hooks.point(m.w, Object.hasOwn(REASONS, m.r) ? REASONS[m.r] : '', this.score);
        return;
      }
      case 'emo': if (m.p === 0 || m.p === 1) this.hooks.emote && this.hooks.emote(m.p, m.k | 0); return;
      case 'pads':
        if (!vec(m.a, 3) || !vec(m.b, 3)) return;
        this.padTgt[0] = m.a; this.padTgt[1] = m.b;
        return;
      case 'st': {
        const sc = score(m.score);
        if (!sc) return;
        if (Array.isArray(m.names)) this.names = [0, 1].map((i) => String(m.names[i] ?? this.names[i]).slice(0, 14));
        this.arcade = !!m.arcade; if (Number.isInteger(m.win) && m.win > 0 && m.win < 22) this.win = m.win;
        if (m.c && this.onCourt) this.onCourt(m.c);
        this.first = m.first ? 1 : 0;
        const changed = sc[0] !== this.score[0] || sc[1] !== this.score[1];
        this.score = sc;
        if (!this.synced || (changed && this.phase === 'serve')) { this.synced = true; this.startServe(); }
        if (m.over && this.phase !== 'over') {
          this.phase = 'over';
          this.winner = this.score[0] > this.score[1] ? 0 : 1;
          this.hooks.over && this.hooks.over(this.winner, this.score);
        } else if (!m.over && this.phase === 'over') this.startServe();
        this.hooks.state && this.hooks.state(m);
        return;
      }
      default:
    }
  }

  update(dtReal) {
    const dt = Math.min(dtReal, 0.05);
    for (let p = 0; p < 2; p++) {
      const t = this.padTgt[p], pad = this.pads[p];
      pad.hitT += dt;
      if (!t) continue;
      const k = 1 - Math.exp(-12 * dt);
      pad.x += (t[0] - pad.x) * k; pad.y += (t[1] - pad.y) * k; pad.z += (t[2] - pad.z) * k;
    }
    if (this.ball.sp) this.ball.spT += dt;
    this.simAcc += dt * P.TIME_SCALE * P.ENV.ts;
    while (this.simAcc >= P.DT) {
      this.simAcc -= P.DT;
      const q = this.prevB || (this.prevB = {}), b0 = this.ball; q.x = b0.x; q.y = b0.y; q.z = b0.z;
      if (this.phase === 'serve') { this.serveT += P.DT / (P.TIME_SCALE * P.ENV.ts); this.placeHeldBall(); }
      else if (this.phase !== 'over') P.step(this.ball, P.DT, (t) => this.ballFx(t));
    }
    if (this.phase === 'point') {
      this.timer -= dt;
      if (this.timer <= 0) {
        if (isOver(this.score, this.win)) {
          this.phase = 'over';
          this.winner = this.score[0] > this.score[1] ? 0 : 1;
          this.hooks.over && this.hooks.over(this.winner, this.score);
        } else this.startServe();
      }
    }
  }
}
