// Serpentara Smash — la sfida del giorno rigiocata dal server.
//
// Le palle della sfida nascono da un seme uguale per tutti. Il gioco segna ogni
// colpo del giocatore (a che passo della palla, dov'era la racchetta, il gesto);
// il server rifà la partita con le stesse regole e la stessa fisica e il
// punteggio lo calcola lui. Un numero scritto a mano non serve a niente.

import * as P from './physics.js';
import { Training } from './training.js';
import { PLACES, FIRST } from './places.js';
import { REACH } from './rules.js';
import { SWEEP, GESTURE } from './referee.js';

export function seedOf(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
// che cosa si gioca in un certo giorno ("2026-12-23")
// Il decimo luogo entra nel giro dal 28 dicembre 2026: fino ad allora gioco e
// server, anche se aggiornati in momenti diversi, scelgono la stessa sfida.
export function dailyOf(key) { const seed = seedOf('sfida ' + key), i = key < '2026-12-28' ? FIRST[seed % FIRST.length] : seed % PLACES.length; return { key, i, seed, place: PLACES[i] }; }
// il giorno cambia a mezzanotte a Roma, per tutti nello stesso momento
let fmt = null;
export const dayKey = (d = new Date()) => (fmt || (fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit' }))).format(d);

export const MAX_HITS = 800;                    // oltre, il gioco smette di segnare
const ok = (h) => Array.isArray(h) && h.length === 8 && h.every(Number.isFinite) && Number.isInteger(h[0]) && Number.isInteger(h[1]);

// colpo segnato: [numero del colpo nella sfida, passo, racchetta x y z, punto della racchetta, gesto avanti, gesto di lato]
class Judge extends Training {
  constructor(o, log) { super(o); this.log = log; this.at = 0; this.why = ''; this.st = { n: 0, perf: 0, off: 0, off2: 0, same: 0, sameMax: 0, last: '' }; }
  checkHit(p) {
    const h = this.log && this.log[this.at], r = this.rally, b = this.ball;
    if (!h || p !== this.me || h[0] !== this.rallyId || h[1] !== this.k) return false;
    this.at++; const back = -P.dirOf(p), [, , x, y, z, off, fwd, lat] = h, no = (w) => { this.why = w; return false; };
    if (this.phase !== 'rally' || !r || r.over || r.hitter === p || r.bounces[p] !== 1) return no('rimbalzo');
    if (Math.abs(x) > 2.2 || z * back < -0.4 || z * back > 4 || Math.abs(fwd) > GESTURE || Math.abs(lat) > GESTURE) return no('gesto');
    if (b.vz * P.dirOf(p) > 0.5 || b.y < P.TABLE.FLOOR + 0.119 || b.y > 1.301 || Math.abs(off) > REACH + 2e-4 || Math.abs(b.x - off - x) > SWEEP || Math.abs(b.z - z) > SWEEP) return no('fuori portata');
    Object.assign(this.pads[p], { x, y, z, hitOff: off }); return true;
  }
  snap() {
    const h = this.log[this.at - 1], q = this.st, key = h[6] + ' ' + h[7]; q.n++; q.off += h[5]; q.off2 += h[5] * h[5];
    q.same = key === q.last && Math.abs(h[6]) + Math.abs(h[7]) > 1 ? q.same + 1 : 0; q.sameMax = Math.max(q.sameMax, q.same); q.last = key; return { fwd: h[6], lat: h[7] };
  }
  applyHit(p, nb, label, ...rest) { super.applyHit(p, nb, label, ...rest); if (this.st && p === this.me && label === 'PERFETTO!') this.st.perf++; }
}

// Restituisce { score, hits, odd } oppure { why } se i colpi non tornano.
export function replay(key, log) {
  if (!Array.isArray(log) || !log.length || log.length > MAX_HITS || !log.every(ok)) return { why: 'dati' };
  const D = dailyOf(key); P.setEnv(null); const g = new Judge({ me: 0, hooks: {}, game: D.place.game.type, seed: D.seed }, log), still = { swing: () => null }; g.tr.feedT = 0;
  // stesse identiche istruzioni del gioco, un passo alla volta, fino alla fine
  for (let n = 0; g.phase !== 'over' && !g.why; n++) { if (n > 4e6) return { why: 'dati' }; g.stepSim(P.DT, still); }
  // qualche colpo può restare fuori solo se il registro è stato toccato
  if (g.why || g.at < log.length) return { why: g.why || 'colpi' };
  const q = g.st, odd = [];
  if (q.n >= 20 && q.perf / q.n > 0.9) odd.push('perfetti'); if (q.n >= 20 && Math.sqrt(Math.max(0, q.off2 / q.n - (q.off / q.n) ** 2)) < 0.004) odd.push('mira'); if (q.sameMax >= 6) odd.push('gesti');
  return { score: g.tr.score, hits: g.tr.hits, odd };
}
