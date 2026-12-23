// Serpentara Smash — avversario controllato dal computer.
// Usa la stessa fisica e le stesse regole del giocatore: si sposta con una
// velocità limitata, reagisce con un certo ritardo e a volte sbaglia.

import { TABLE, DT, clamp, copyBall, dirOf, step, incomingTop, incomingSide } from './physics.js';
import { humanServe, SUPERS, SURPRISE } from './shots.js';

export const LEVELS = {
  facile:    { name: 'Facile',    move: 1.6, react: 0.26, posErr: 0.08, err: 0.12, power: 0.78, spin: 0.4, aim: 0.35, pop: 0.3 },
  normale:   { name: 'Normale',   move: 2.4, react: 0.19, posErr: 0.05, err: 0.06, power: 0.92, spin: 0.75, aim: 0.58, pop: 0.2 },
  difficile: { name: 'Difficile', move: 3.4, react: 0.13, posErr: 0.025, err: 0.015, power: 1.05, spin: 1, aim: 0.74, pop: 0.12 },
};

// Carriera: dieci campioni, uno per ogni luogo della Serpentara (place = id nel
// registro dei punti di interesse della mappa, zona = S1, S2 o bordo).
// base = livello di partenza; style = come cambia le sue scelte.
export const TOUR = [
  { id: 'leo', name: 'Matteo Coluzzi', title: 'Tiene la racchetta nelle mani di Dio', base: 'facile', style: {}, place: 'chiesa-sant-ugo', where: "Parrocchia Sant'Ugo", zona: 'S1',
    desc: `Gioca letteralmente le partite in casa: mettersi contro di lui equivale a sfidare Dio!` },
  { id: 'greta', name: 'Natalia', title: 'Eccezionale campionessa della migliore scuola di Roma', base: 'facile', style: { mix: 0.6, block: 0.55, move: 0.3, err: -0.03 }, place: 'pacinotti-archimede', where: 'Pacinotti', zona: 'S1',
    desc: `Nei pochi giorni in cui la sua scuola è aperta, riesce pure a essere la campionessa di ping pong.` },
  { id: 'sara', name: 'Sara', title: 'Gioca sugli angoli', base: 'normale', style: { ease: 0.35, aim: 0.8, side: 0.45, err: 0.01 }, place: 'parco-betulle', where: 'Parco delle Betulle', zona: 'S1',
    desc: 'Ti sposta da un lato all\'altro. Torna al centro dopo ogni colpo.' },
  { id: 'kenji', name: 'Elia', title: 'Specialista degli effetti', base: 'normale', style: { spin: 1.3, side: 0.8, chop: 0.3 }, place: 'mercato-serpentara', where: 'Mercato Serpentara II', zona: 'S2',
    desc: `Mette effetto su ogni palla: guarda il colore della scia prima di rispondere.` },
  { id: 'bruno', name: 'Bruno', title: 'Tira forte', base: 'normale', style: { power: 1.14, smash: 1, err: 0.03 }, place: 'heaven', where: 'Heaven Bar', zona: 'S2',
    desc: 'Schiaccia appena può. Quando esagera, sbaglia.' },
  { id: 'flavia', name: 'Flavia', title: 'Mescola gli effetti', base: 'normale', style: { mix: 0.2, spin: 1.1, side: 0.5, chop: 0.35, drop: 0.1 }, place: 'abc', where: 'Bar ABC', zona: 'S2',
    desc: `Taglio, curva e smorzata, sempre in un ordine diverso: guarda la scia per capire che cosa ti ha servito.` },
  { id: 'nico', name: 'Nico', title: 'Ritmo altissimo', base: 'difficile', style: { ease: 0.6, power: 1.08, move: 0.3, spin: 0.9, err: 0.01 }, place: 'scarpata-ferrovia', where: 'Ferrovia', zona: 'bordo',
    desc: `Si è allenato sul dirupo della ferrovia, con i treni che gli passavano accanto. Non ti lascia tempo tra un colpo e l'altro: prova a rallentare con il taglio.` },
  { id: 'mira', name: 'Gabriele', title: 'Cambia sempre ritmo', base: 'difficile', style: { ease: 0.7, drop: 0.3, side: 0.6, aim: 0.86 }, place: 'parco-largo-labia', where: 'Largo Labia', zona: 'S2',
    desc: `Smorzate, angoli stretti e palle che curvano: mai due colpi uguali di fila.` },
  { id: 'dario', name: 'Dario', title: 'Gioca di rimessa', base: 'difficile', style: { ease: 0.35, block: 0.35, power: 1.1, chop: 0.25, err: 0.005 }, place: 'ma-supermercati', where: 'MA Supermercati', zona: 'S2',
    desc: `Ti lascia attaccare e riparte forte quando sbagli, sempre sotto effetto di energy drink. Cambia spesso colpo.` },
  { id: 'viktor', name: 'David', title: 'Teletrasporto', base: 'difficile', style: { ease: 0.38, power: 1.06, spin: 1.12, move: 0.35, err: -0.004, smash: 0.6 }, place: 'semicerchio-musco', where: 'Il Semicerchio', zona: 'S2',
    desc: `Riesce a trovarsi in tutti i punti del campo e non ti lascia mai prendere fiato. Se ti fermi, arriva anche nel campo tuo.` },
];

const rnd = (a, b) => a + Math.random() * (b - a);
const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) / 0.5;

export class Cpu {
  constructor(p, level, style = null) {
    this.p = p; this.level = level;
    const L = { ...(LEVELS[level] || LEVELS.normale) };
    const S = this.S = style || {};
    // mix ed ease: a metà strada (0-1) verso il livello sopra o sotto, per una scala graduale
    if (S.mix) { const up = level === 'facile' ? LEVELS.normale : LEVELS.difficile; for (const k in L) if (typeof L[k] === 'number') L[k] += (up[k] - L[k]) * S.mix; }
    if (S.ease) { const dn = level === 'difficile' ? LEVELS.normale : LEVELS.facile; for (const k in L) if (typeof L[k] === 'number') L[k] += (dn[k] - L[k]) * S.ease; }
    if (S.move) L.move += S.move;
    if (S.err) L.err = Math.max(0.003, L.err + S.err);
    if (S.power) L.power *= S.power;
    if (S.spin) L.spin *= S.spin;
    if (S.aim) L.aim = S.aim;
    this.L = L;
    this.plan = null;        // { x, z } dove colpire
    this.planFor = -1;       // id del colpo per cui è stato fatto il piano
    this.wait = 0;           // ritardo di reazione residuo
    this.serveWait = 0;
  }

  // quale super colpo usa: il principiante solo i tre di base
  pickSuper() { const n = { facile: 3, normale: 6 }[this.level] || SUPERS.length; return SUPERS[Math.floor(Math.random() * n)].id; }

  // Prevede dove intercettare la pallina dopo il rimbalzo nel proprio campo.
  predict(ball) {
    const s = copyBall(ball);
    if (s.sp && !s.trk && SURPRISE.has(s.sp)) s.sp = '';      // ci casca, come chiunque
    const p = this.p;
    let bounced = 0, best = null, apex = null;
    const ev = (type, side) => { if (type === 'table' && side === p) bounced++; };
    for (let t = 0; t < 2.5; t += DT) {
      const vyPrev = s.vy;
      step(s, DT, ev);
      if (bounced === 1) {
        const dist = s.z * -dirOf(p);  // distanza dalla rete nel mio campo
        if (vyPrev > 0 && s.vy <= 0) apex = { x: s.x, z: s.z };
        if ((s.vy < 0 && s.y < 0.3 && dist > 1.0) || dist > 1.9) { best = { x: s.x, z: s.z }; break; }
      }
      if (bounced >= 2 || s.floorHit) { best = apex; break; }
    }
    return best || apex;
  }

  update(game, dt) {
    const p = this.p, pad = game.pads[p], b = game.ball, r = game.rally;
    const back = -dirOf(p);
    let tx = 0, tz = back * 1.75;

    if (game.phase === 'rally' && r && r.hitter !== p && !r.over) {
      if (this.planFor !== r.id) {
        this.planFor = r.id; this.plan = null; this.wait = this.L.react * rnd(0.8, 1.25); this.again = !!b.sp;
      }
      // il trucco è scattato: corregge, con il suo tempo di reazione
      if (this.again && b.trk) { this.again = false; if (SURPRISE.has(b.sp) && b.sp !== 'mir') this.wait = this.L.react * rnd(0.5, 0.9); }
      if (this.wait > 0) {
        this.wait -= dt;
        if (this.wait <= 0) {
          const pr = this.predict(b);
          if (pr) {
            // con Fantasma e Miraggio può sbagliare palla
            const fool = (b.sp === 'mir' || b.sp === 'ghost') && Math.random() < this.L.err * 5 + 0.12 ? (Math.random() < 0.5 ? -0.36 : 0.36) : 0;
            const off = gauss() * this.L.posErr + fool;
            this.plan = { x: pr.x + off, z: clamp(pr.z * back, 0.45, 2.6) * back };
          }
        }
      }
      if (this.plan) { tx = this.plan.x; tz = this.plan.z; }
      else { tx = pad.x; tz = pad.z; }
    } else if (game.phase === 'serve' && game.server === p) {
      // sceglie da dove servire
      const k = game.score[0] + game.score[1];
      if (this.serveFor !== k) { this.serveFor = k; this.serveX = rnd(-0.55, 0.55); }
      tx = this.serveX; tz = back * (TABLE.HL + 0.25);
    }

    // movimento con velocità massima
    const dx = tx - pad.x, dz = tz - pad.z;
    const dist = Math.sqrt(dx * dx + dz * dz);
    const maxStep = this.L.move * dt;
    if (dist > maxStep) { pad.x += dx / dist * maxStep; pad.z += dz / dist * maxStep; }
    else { pad.x = tx; pad.z = tz; }
  }

  // Sceglie il colpo quando la pallina arriva alla racchetta.
  shot(ball) {
    const L = this.L, p = this.p, rs = p === 0 ? 1 : -1;
    // la Meteora si può solo tirare su
    if (ball.sp === 'met') return { o: { tx: rnd(-0.35, 0.35), depth: 0.85, speed: 5.4, top: 120, side: 0, cork: 0, margin: 0.42 }, dvy: 0, label: 'Palla pesante' };
    const vin = Math.sqrt(ball.vx * ball.vx + ball.vy * ball.vy + ball.vz * ball.vz);
    const topIn = incomingTop(ball);
    const r = Math.random();
    let o;
    if (ball.y > 0.24 && r < 0.6 * L.spin + 0.2) {
      o = { speed: rnd(17, 24) * L.power, top: 250, depth: rnd(1.0, 1.2) };
    } else if (topIn < -350 && r < 0.5) {
      o = { speed: rnd(5, 6.5), top: -rnd(200, 420) * L.spin, depth: rnd(0.65, 0.9) };
    } else if (r < 0.25 * L.spin) {
      o = { speed: rnd(5.5, 7), top: -rnd(250, 500) * L.spin, depth: rnd(0.65, 1.0) };
    } else if (r < 0.65) {
      o = { speed: rnd(8, 12) * L.power, top: rnd(200, 450) * (0.5 + L.spin / 2), depth: rnd(0.9, 1.15) };
    } else {
      o = { speed: rnd(11, 16) * L.power, top: rnd(450, 750) * L.spin, depth: rnd(1.0, 1.2) };
    }
    // stile dell'avversario (carriera)
    const S = this.S;
    if (S.smash && ball.y > 0.22 && Math.random() < S.smash) o = { speed: rnd(19, 25) * L.power, top: 260, depth: rnd(1.05, 1.2) };
    else if (S.drop && Math.abs(ball.z) < 1.05 && vin < 11 && Math.random() < S.drop) o = { speed: rnd(3.3, 4), top: -rnd(300, 450), depth: rnd(0.3, 0.42) };
    else if (S.chop && Math.random() < S.chop) o = { speed: rnd(5, 6.8), top: -rnd(380, 620), depth: rnd(0.7, 1.0) };
    else if (S.block && Math.random() < S.block) o = { speed: rnd(6.5, 9), top: rnd(150, 320), depth: rnd(0.98, 1.14) };
    o.tx = clamp(gauss() * L.aim * 0.6 + rnd(-L.aim, L.aim) * 0.5, -0.62, 0.62) * rs;
    // a volte un colpo con effetto laterale (curva in aria e scarto al rimbalzo)
    const sideP = 0.35 * L.spin * (1 + (S.side || 0) * 1.6);
    o.side = Math.random() < sideP ? rnd(-1000, 1000) * Math.min(1.25, L.spin) * clamp(o.speed / 10, 0.6, 1) : 0;
    o.cork = -o.side * 0.45;
    o.margin = 0.04;
    // sotto pressione (palla veloce, tanto effetto, angolata) a volte si
    // difende alzando la palla: occasione per la schiacciata
    const pressure = (vin > 11 ? 1 : 0) + (Math.abs(topIn) > 600 ? 1 : 0) + (Math.abs(ball.x) > 0.55 ? 1 : 0) + (Math.abs(incomingSide(ball)) > 600 ? 1 : 0);
    let popped = false;
    if (Math.random() < 0.04 + L.pop * pressure * 0.5) {
      o = { speed: rnd(5, 6.5), top: rnd(80, 250), depth: rnd(0.85, 1.15), margin: rnd(0.3, 0.5), side: 0, cork: 0, tx: o.tx * 0.6 };
      popped = true;
    }

    // Probabilità di errore: base + difficoltà del colpo ricevuto
    let pErr = popped ? 0 : L.err;
    if (vin > 13) pErr += (vin - 13) * 0.02;
    if (Math.abs(topIn) > 700) pErr += 0.03;
    if (Math.abs(ball.x) > 0.65) pErr += 0.03;
    if (Math.abs(incomingSide(ball)) > 650) pErr += 0.04;
    let dvy = 0, label = null;
    if (!popped && Math.random() < pErr) {
      const k = Math.random();
      if (k < 0.45) dvy = -rnd(0.7, 1.3);                 // in rete
      else if (k < 0.8) o.depth = rnd(1.5, 1.8);          // lunga
      else o.tx = (Math.random() < 0.5 ? -1 : 1) * rnd(0.85, 1.0); // larga
    }
    if (o.depth < 0.45 && o.top < 0) label = 'Smorzata';
    else if (o.top < -380) label = 'Taglio';
    else if (o.speed > 16.5) label = 'SMASH!';
    else if (Math.abs(o.side) > 500) label = 'Tiro a giro';
    else if (o.top > 600) label = 'Topspin';
    return { o, dvy, label };
  }

  // Anche la CPU serve con la levetta: più è forte, più osa con l'effetto.
  serve(pad) {
    const L = this.L;
    const a = Math.random() * Math.PI * 2, m = Math.sqrt(Math.random()) * (0.35 + 0.65 * L.spin);
    const stick = Math.random() < 0.15 ? null : { x: Math.cos(a) * m, y: Math.sin(a) * m };
    return humanServe(pad, stick, this.p);
  }
}
