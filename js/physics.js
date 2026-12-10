// Ping Boyne — fisica della pallina e regole di base.
//
// Coordinate "mondo": il tavolo va da (0,0) a (W,H) visto dall'alto.
// Giocatore 0 (chi crea la partita) sta in basso (y grande),
// giocatore 1 (chi entra / CPU) sta in alto (y piccola).
// z è l'altezza della pallina sopra il piano del tavolo.
//
// Effetti della pallina:
//   top   : rotazione in avanti (+1 topspin) o all'indietro (-1 taglio/backspin).
//           Il topspin fa scendere la palla in volo (effetto Magnus) e la fa
//           scappare via dopo il rimbalzo; il taglio la fa "galleggiare" e frenare.
//   curve : effetto laterale, accelerazione sull'asse x (la palla curva in volo).
(function () {
  'use strict';
  const PB = (window.PB = window.PB || {});

  const C = (PB.C = {
    W: 400,
    H: 700,
    NET_Y: 350,
    NET_H: 34,
    G: 1500, // gravità
    MAGNUS: 650, // accelerazione verticale extra con top = ±1
    DRAG: 0.12, // attrito dell'aria (per secondo)
    PAD_W: 76,
    PAD_H: 14,
    BALL_R: 7,
    DT: 1 / 120, // passo fisso della simulazione
    WIN: 11,
  });

  const clamp = (PB.clamp = (v, a, b) => (v < a ? a : v > b ? b : v));

  // Direzione verso l'avversario sull'asse y.
  const dir = (PB.dir = (p) => (p === 0 ? -1 : 1));

  // Zona in cui può muoversi la racchetta del giocatore p.
  PB.zone = function (p) {
    const x0 = -90, x1 = C.W + 90;
    return p === 0
      ? { x0, x1, y0: C.NET_Y + 60, y1: C.H + 140 }
      : { x0, x1, y0: -140, y1: C.NET_Y - 60 };
  };

  PB.clampToZone = function (pt, p) {
    const z = PB.zone(p);
    pt.x = clamp(pt.x, z.x0, z.x1);
    pt.y = clamp(pt.y, z.y0, z.y1);
    return pt;
  };

  PB.newPaddle = function (p) {
    return { x: C.W / 2, y: p === 0 ? C.H + 40 : -40, vx: 0, vy: 0 };
  };

  PB.newBall = function () {
    return {
      x: C.W / 2, y: C.H / 2, z: 30,
      vx: 0, vy: 0, vz: 0,
      top: 0, curve: 0,
      lastHitter: -1,
      bounces: [0, 0], // rimbalzi su ciascun lato dall'ultimo colpo
      netted: false,
      live: false,
      held: true,
      seq: 0, // cresce a ogni colpo/servizio: serve a sincronizzare i due PC
    };
  };

  // La pallina "in mano" a chi serve, davanti alla racchetta.
  PB.holdBall = function (b, pad, p) {
    b.held = true;
    b.live = false;
    b.x = pad.x;
    b.y = pad.y + dir(p) * (C.PAD_H / 2 + C.BALL_R + 6);
    b.z = 30;
    b.vx = b.vy = b.vz = 0;
    b.top = b.curve = 0;
    b.lastHitter = -1;
    b.bounces = [0, 0];
    b.netted = false;
    b.rolling = false;
  };

  const onTable = (b) => b.x >= 0 && b.x <= C.W && b.y >= 0 && b.y <= C.H;

  // Avanza la pallina di dt secondi. Gli eventi (rimbalzo, rete, a terra) finiscono in ev.
  // noNet: usato solo quando si calcola una traiettoria di prova.
  PB.stepBall = function (b, dt, ev, noNet) {
    if (!b.live) return;
    if (b.rolling) { // palla che rotola sul tavolo (dopo la rete)
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (!onTable(b)) {
        b.live = false;
        if (ev) ev.push({ type: 'floor', side: b.y > C.NET_Y ? 0 : 1 });
      }
      return;
    }
    const drag = 1 - C.DRAG * dt;
    b.vx *= drag;
    b.vy *= drag;
    b.vx += b.curve * dt;
    b.vz += (-C.G - b.top * C.MAGNUS) * dt;
    b.top *= 1 - 0.25 * dt;
    b.curve *= 1 - 0.35 * dt;

    const py = b.y;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.z += b.vz * dt;

    // Rete
    if (!noNet && !b.netted && (py - C.NET_Y) * (b.y - C.NET_Y) <= 0 && py !== b.y &&
        b.z < C.NET_H && b.x > -12 && b.x < C.W + 12) {
      b.netted = true;
      b.y = py;
      b.vy *= -0.15;
      b.vx *= 0.3;
      b.vz = Math.max(b.vz, 0) * 0.3;
      b.top = b.curve = 0;
      if (ev) ev.push({ type: 'net' });
    }

    if (b.z <= 0 && b.vz < 0) {
      b.z = 0;
      const side = b.y > C.NET_Y ? 0 : 1;
      if (onTable(b)) {
        const s = b.vy >= 0 ? 1 : -1;
        b.vz = -b.vz * (0.86 - 0.06 * b.top); // il topspin rimbalza più basso e radente
        b.vy += s * b.top * 170; // topspin accelera, taglio frena
        if (b.vy * s < 120) b.vy = s * 120;
        b.vx = b.vx * 0.97 + b.curve * 0.06;
        b.top *= 0.6;
        b.curve *= 0.6;
        if (b.vz < 60) { b.vz = 0; b.rolling = true; }
        b.bounces[side]++;
        if (ev) ev.push({ type: 'bounce', side });
      } else {
        b.live = false;
        if (ev) ev.push({ type: 'floor', side });
      }
    }
  };

  // Avanza senza eventi (per recuperare la latenza di rete).
  PB.advanceBall = function (b, t) {
    for (let i = 0; i < 60 && t > 1e-6; i++) {
      const dt = Math.min(C.DT, t);
      PB.stepBall(b, dt, null);
      t -= dt;
    }
  };

  // Il giocatore p può colpire solo dopo un rimbalzo nel suo campo.
  PB.canHit = function (b, p) {
    return b.live && !b.held && !b.netted && b.lastHitter === 1 - p &&
      b.bounces[p] === 1 && b.vy * dir(p) < 0;
  };

  // Simula una traiettoria di prova: distanza percorsa (verso l'avversario)
  // al primo contatto col piano del tavolo e altezza al passaggio sulla rete.
  function probe(b, vz, d) {
    const t = {
      x: b.x, y: b.y, z: b.z, vx: b.vx, vy: b.vy, vz,
      top: b.top, curve: b.curve, live: true, netted: true, bounces: [0, 0],
    };
    let netZ = null;
    for (let i = 0; i < 400; i++) {
      const py = t.y;
      PB.stepBall(t, C.DT, null, true);
      if (netZ === null && (py - C.NET_Y) * (t.y - C.NET_Y) <= 0) netZ = t.z;
      if (t.bounces[0] + t.bounces[1] > 0 || !t.live) break;
    }
    return { dist: (t.y - b.y) * d, netZ: netZ === null ? 999 : netZ };
  }

  function solve(lo, hi, f) {
    for (let i = 0; i < 22; i++) {
      const m = (lo + hi) / 2;
      if (f(m)) hi = m; else lo = m;
    }
    return hi;
  }

  // Colpo della racchetta pad (pad.vx, pad.vy = velocità dello swing) del giocatore p.
  //  - swing in avanti veloce  -> topspin, colpo potente e profondo
  //  - racchetta ferma         -> palla bloccata, leggero taglio
  //  - swing all'indietro      -> taglio (backspin): palla lenta e bassa che frena
  //  - swing laterale          -> effetto laterale: la palla parte da un lato e curva
  //  - colpire col bordo       -> palla angolata
  // Restituisce una descrizione del colpo.
  PB.applyHit = function (b, pad, p, serve) {
    const d = dir(p);
    const inTop = b.held ? 0 : b.top; // effetto della palla in arrivo
    let fwd = pad.vy * d;
    if (serve) fwd = clamp(fwd, -300, 600);
    const lat = clamp(pad.vx, -900, 900);

    let top = fwd >= 150 ? Math.min(1, (fwd - 150) / 650) : Math.max(-1, (fwd - 150) / 400);
    if (serve) top *= 0.7;
    const power = clamp(fwd, 0, 1400);
    const speed = 640 + Math.min(power, 1100) * 0.55 + Math.max(0, top) * 60 - Math.max(0, -top) * 150;
    const off = clamp((b.x - pad.x) / (C.PAD_W / 2), -1, 1);

    b.vx = off * 150 + lat * 0.22;
    b.vy = d * speed;
    b.top = top;
    b.curve = -lat * 0.5; // spazzolata a destra: parte a destra e curva a sinistra
    b.y = pad.y + d * (C.PAD_H / 2 + C.BALL_R + 1);
    b.z = Math.max(b.z, 10);

    // Profondità voluta oltre la rete: più forte = più lunga, il taglio resta corto.
    // Uno swing esagerato (oltre ~1200) manda la palla lunga, fuori.
    const depth = (serve ? 70 : 90) + Math.min(power, 1000) * 0.21 - Math.max(0, -top) * 30 +
      Math.max(0, power - 1100) * 0.6;
    const target = (C.NET_Y - b.y) * d + depth;
    let vz = solve(-400, 1600, (v) => probe(b, v, d).dist >= target);

    // Deve passare sopra la rete: se serve alzarla, la palla va più lunga
    // (colpire forte una palla bassa porta fuori; il topspin aiuta a tenerla dentro).
    const need = C.NET_H + 6;
    if (probe(b, vz, d).netZ < need) vz = solve(vz, 1600, (v) => probe(b, v, d).netZ >= need);

    // L'effetto in arrivo devia la palla se si gioca "piatti" (blocco):
    // il taglio avversario la tira giù (in rete), il topspin la alza (lunga).
    // Un colpo con molto effetto proprio (topspin deciso o taglio) lo annulla.
    if (!serve) {
      const passive = 1 - clamp(Math.abs(top) * 1.2, 0, 0.85);
      vz += inTop * 210 * passive;
    }
    b.vz = vz;

    b.lastHitter = p;
    b.bounces = [0, 0];
    b.netted = false;
    b.rolling = false;
    b.live = true;
    b.held = false;
    b.seq++;
  };

  // Nome del colpo, ricavato dallo stato della palla appena colpita.
  PB.shotName = function (b) {
    const sp = Math.abs(b.vy);
    if (sp > 1200 && b.top > 0.5) return 'SMASH!';
    if (b.top > 0.55) return 'Topspin';
    if (b.top < -0.55) return 'Taglio';
    if (Math.abs(b.curve) > 230) return 'Effetto';
    return null;
  };

  // Chi serve: si alterna ogni 2 punti, ogni punto dal 10-10.
  PB.serverFor = function (score, first) {
    const total = score[0] + score[1];
    const s = total < 2 * (C.WIN - 1) ? Math.floor(total / 2) % 2 : total % 2;
    return s === 0 ? first : 1 - first;
  };

  PB.isOver = function (score) {
    return Math.max(score[0], score[1]) >= C.WIN && Math.abs(score[0] - score[1]) >= 2;
  };
})();
