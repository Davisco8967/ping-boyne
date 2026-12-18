// Ping Boyne — modalità spettatore.
//
// Riceve la trasmissione di chi ospita la partita (colpi, punti, racchette,
// stato) e la ricostruisce: tra un colpo e l'altro la palla è simulata con la
// stessa fisica dei giocatori, quindi bastano pochi messaggi per vederla fluida.

import * as P from './physics.js';
import { Game, isOver } from './game.js';

export class Watch extends Game {
  constructor({ hooks = {} }) {
    super({ mode: 'watch', me: 0, hooks });
    this.cd = 0;
    this.names = ['Giocatore 1', 'Giocatore 2'];
    this.padTgt = [null, null];
    this.lastMsg = performance.now();
    this.synced = false;
  }

  isAuthority() { return false; }

  onStream(m) {
    this.lastMsg = performance.now();
    switch (m.t) {
      case 'hit':
        this.applyHit(m.p, P.unpackBall(m.b), m.lb, !!m.s, m.sp || '');
        return;
      case 'pt':
        if (this.phase === 'point' || this.phase === 'over') return;
        this.score = m.score.slice();
        if (this.rally) this.rally.over = true;
        this.hooks.fx && this.hooks.fx('point', { w: m.w });
        this.phase = 'point';
        this.timer = 1.6;
        this.hooks.point && this.hooks.point(m.w, m.r, this.score);
        return;
      case 'pads':
        this.padTgt[0] = m.a; this.padTgt[1] = m.b;
        return;
      case 'st': {
        this.names = m.names || this.names;
        this.arcade = !!m.arcade;
        this.first = m.first | 0;
        const changed = m.score[0] !== this.score[0] || m.score[1] !== this.score[1];
        this.score = m.score.slice();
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
    this.simAcc += dt * P.TIME_SCALE;
    while (this.simAcc >= P.DT) {
      this.simAcc -= P.DT;
      if (this.phase === 'serve') { this.serveT += P.DT / P.TIME_SCALE; this.placeHeldBall(); }
      else if (this.phase !== 'over') P.step(this.ball, P.DT, (t) => this.ballFx(t));
    }
    if (this.phase === 'point') {
      this.timer -= dt;
      if (this.timer <= 0) {
        if (isOver(this.score)) {
          this.phase = 'over';
          this.winner = this.score[0] > this.score[1] ? 0 : 1;
          this.hooks.over && this.hooks.over(this.winner, this.score);
        } else this.startServe();
      }
    }
  }
}
