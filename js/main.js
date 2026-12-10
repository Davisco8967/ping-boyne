// Ping Boyne — gioco, input, rete, CPU, grafica e suoni.
//
// Modello di rete: chi crea la partita ("host") è l'arbitro: tiene punteggio e
// regole. Ogni giocatore però colpisce la pallina sul proprio computer, così il
// colpo è immediato anche con un po' di ritardo: il computer che colpisce manda
// all'altro lo stato della pallina appena colpita, e tra un colpo e l'altro
// entrambi simulano la stessa traiettoria.
(function () {
  'use strict';
  const PB = window.PB;
  const C = PB.C, dir = PB.dir, clamp = PB.clamp;
  const $ = (id) => document.getElementById(id);

  const canvas = $('game');
  const ctx = canvas.getContext('2d');

  const COLORS = ['#ef476f', '#ffd166']; // racchetta giocatore 0 / giocatore 1
  const SPIN_COLORS = { top: '#ff6b35', cut: '#4cc9f0', side: '#b388ff', none: '#ffffff' };

  // ---------------------------------------------------------------- impostazioni
  const settings = { sens: 1, muted: false };
  try {
    const s = JSON.parse(localStorage.getItem('pingboyne') || '{}');
    if (s.sens) settings.sens = clamp(+s.sens, 0.6, 1.8);
    settings.muted = !!s.muted;
  } catch (e) {}
  const saveSettings = () => {
    try { localStorage.setItem('pingboyne', JSON.stringify(settings)); } catch (e) {}
  };

  // ---------------------------------------------------------------- suoni
  const Sound = {
    ac: null,
    init() {
      if (!this.ac) {
        try { this.ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; }
      }
      if (this.ac.state === 'suspended') this.ac.resume();
    },
    tone(freq, dur, type, vol, slide, delay) {
      if (settings.muted || !this.ac) return;
      const t = this.ac.currentTime + (delay || 0);
      const o = this.ac.createOscillator(), gn = this.ac.createGain();
      o.type = type || 'sine';
      o.frequency.setValueAtTime(freq, t);
      if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t + dur);
      gn.gain.setValueAtTime(vol || 0.2, t);
      gn.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(gn).connect(this.ac.destination);
      o.start(t);
      o.stop(t + dur + 0.02);
    },
    hit(speed) { this.tone(500 + clamp(speed, 400, 1200) * 0.35, 0.07, 'triangle', 0.28, -250); },
    bounce() { this.tone(330, 0.05, 'sine', 0.22, -60); },
    net() { this.tone(140, 0.12, 'sawtooth', 0.12, -40); },
    point(good) {
      if (good) { this.tone(523, 0.12, 'triangle', 0.2); this.tone(784, 0.18, 'triangle', 0.2, 0, 0.11); }
      else { this.tone(330, 0.14, 'triangle', 0.18); this.tone(220, 0.22, 'triangle', 0.18, 0, 0.13); }
    },
  };

  // ---------------------------------------------------------------- vista
  // Il proprio campo è sempre in basso: per il giocatore 1 la vista è ruotata di 180°.
  const view = { s: 1, cx: 0, cy: 0, f: 1, w: 0, h: 0, dpr: 1 };
  function resize() {
    view.dpr = Math.min(window.devicePixelRatio || 1, 2);
    view.w = window.innerWidth;
    view.h = window.innerHeight;
    canvas.width = Math.round(view.w * view.dpr);
    canvas.height = Math.round(view.h * view.dpr);
    view.s = Math.min(view.w / 620, view.h / 1040);
    view.cx = view.w / 2;
    view.cy = view.h / 2;
  }
  window.addEventListener('resize', resize);
  resize();
  const toWorld = (sx, sy) => ({
    x: C.W / 2 + (sx - view.cx) / (view.f * view.s),
    y: C.H / 2 + (sy - view.cy) / (view.f * view.s),
  });
  const toScreen = (wx, wy) => ({
    x: view.cx + view.f * (wx - C.W / 2) * view.s,
    y: view.cy + view.f * (wy - C.H / 2) * view.s,
  });

  // ---------------------------------------------------------------- input
  const input = { tx: C.W / 2, ty: C.H + 40, keys: {}, serve: false };
  const TOUCH_LIFT = 55; // col dito la racchetta sta un po' più avanti, per vederla

  function pointerTo(e) {
    if (!G) return;
    const w = toWorld(e.clientX, e.clientY);
    if (e.pointerType === 'touch') w.y += dir(G.me) * TOUCH_LIFT;
    PB.clampToZone(w, G.me);
    input.tx = w.x;
    input.ty = w.y;
  }
  canvas.addEventListener('pointermove', (e) => {
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : null;
    pointerTo(evs && evs.length ? evs[evs.length - 1] : e);
  });
  canvas.addEventListener('pointerdown', (e) => {
    Sound.init();
    pointerTo(e);
    input.serve = true;
    if (e.pointerType === 'touch') { try { canvas.setPointerCapture(e.pointerId); } catch (er) {} }
  });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  const KEYMAP = {
    ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r',
    ArrowUp: 'u', KeyW: 'u', ArrowDown: 'd', KeyS: 'd',
  };
  window.addEventListener('keydown', (e) => {
    if (e.target && e.target.tagName === 'INPUT') {
      if (e.key === 'Enter' && e.target.id === 'codeInput') $('btnJoin').click();
      return;
    }
    Sound.init();
    if (KEYMAP[e.code]) { input.keys[KEYMAP[e.code]] = true; e.preventDefault(); }
    if (e.code === 'Space' || e.code === 'Enter') { input.serve = true; e.preventDefault(); }
    if (e.code === 'KeyM') toggleMute();
  });
  window.addEventListener('keyup', (e) => { if (KEYMAP[e.code]) input.keys[KEYMAP[e.code]] = false; });
  window.addEventListener('blur', () => { input.keys = {}; });

  // ---------------------------------------------------------------- partita
  let G = null;

  function makeGame(mode, conn) {
    const me = mode === 'guest' ? 1 : 0;
    const g = {
      mode, conn, me,
      auth: mode !== 'guest', // decide punti e regole
      pads: [PB.newPaddle(0), PB.newPaddle(1)],
      hist: [], // posizioni recenti della mia racchetta, per misurare lo swing
      ball: PB.newBall(),
      score: [0, 0], firstServer: 0, server: 0,
      phase: mode === 'guest' ? 'wait' : 'serve',
      timer: 0, msg: null, pending: null,
      prevRel: [null, null],
      remote: null, rtt: 0.1, lastRecv: performance.now(), sendAcc: 0,
      time: 0, trail: [], labels: [], spinAngle: 0, banner: null,
      ai: { planSeq: -1, px: C.W / 2, err: 0, serveT: 1.1 },
      left: false,
    };
    const o = g.pads[1 - me];
    g.remote = { x: o.x, y: o.y };
    PB.holdBall(g.ball, g.pads[g.server], g.server);
    return g;
  }

  function startGame(mode, conn) {
    G = makeGame(mode, conn);
    view.f = G.me === 0 ? 1 : -1;
    const mine = G.pads[G.me];
    input.tx = mine.x;
    input.ty = mine.y;
    input.serve = false;
    $('lobby').hidden = true;
    $('endPanel').hidden = true;
    $('btnQuit').hidden = false;
    document.body.classList.add('playing');
    if (conn) {
      const g = G;
      conn.onMessage((m) => onMessage(g, m));
      conn.onClose(() => opponentLeft(g));
      g.pingTimer = setInterval(() => {
        conn.send({ t: 'ping', ts: performance.now() });
        if (performance.now() - g.lastRecv > 6000) opponentLeft(g);
      }, 1000);
    }
  }

  function endGame() {
    if (G) {
      clearInterval(G.pingTimer);
      if (G.conn) G.conn.close();
    }
    G = null;
    view.f = 1;
    $('endPanel').hidden = true;
    $('btnQuit').hidden = true;
    document.body.classList.remove('playing');
    showLobby();
  }

  // ---- racchetta del giocatore locale
  function updateMyPaddle(g, dt) {
    const k = input.keys;
    const kx = (k.r ? 1 : 0) - (k.l ? 1 : 0);
    const ky = (k.d ? 1 : 0) - (k.u ? 1 : 0);
    if (kx || ky) {
      input.tx += kx * view.f * 700 * dt;
      input.ty += ky * view.f * 700 * dt;
      const t = PB.clampToZone({ x: input.tx, y: input.ty }, g.me);
      input.tx = t.x;
      input.ty = t.y;
    }
    const pad = g.pads[g.me];
    const a = 1 - Math.exp(-45 * dt);
    pad.x += (input.tx - pad.x) * a;
    pad.y += (input.ty - pad.y) * a;
    // velocità dello swing: spostamento negli ultimi ~80 ms
    const h = g.hist;
    h.push({ t: g.time, x: pad.x, y: pad.y });
    while (h.length > 2 && g.time - h[1].t >= 0.08) h.shift();
    const o = h[0], span = g.time - o.t;
    if (span > 0) {
      pad.vx = (pad.x - o.x) / span;
      pad.vy = (pad.y - o.y) / span;
    }
  }

  // ---- racchetta avversaria (online): segue le posizioni ricevute
  function followRemote(g, dt) {
    const pad = g.pads[1 - g.me];
    const a = 1 - Math.exp(-30 * dt);
    pad.x += (g.remote.x - pad.x) * a;
    pad.y += (g.remote.y - pad.y) * a;
  }

  // ---- CPU (allenamento)
  function cpuPlan(g) {
    // dove sarà la pallina quando arriva dietro il fondo del campo della CPU?
    const b = g.ball, ai = g.ai;
    const t = JSON.parse(JSON.stringify(b));
    let x = t.x;
    for (let i = 0; i < 300 && t.live; i++) {
      PB.stepBall(t, C.DT, null);
      x = t.x;
      if (t.bounces[1] >= 1 && t.y < -25) break;
    }
    ai.planSeq = b.seq;
    ai.px = x;
    ai.err = (Math.random() - 0.5) * C.PAD_W * 0.7;
  }

  function updateCpu(g, dt) {
    const pad = g.pads[1], b = g.ball, ai = g.ai;
    let tx = C.W / 2, ty = -45;
    if (g.phase === 'serve' && g.server === 1) {
      tx = C.W / 2 + Math.sin(g.time * 1.4) * 70;
    } else if (b.live && b.lastHitter === 0 && !b.netted) {
      if (ai.planSeq !== b.seq) cpuPlan(g);
      if (b.bounces[1] >= 1) {
        tx = b.x + ai.err;
        ty = b.y - 8;
      } else {
        tx = ai.px + ai.err;
      }
    }
    const z = PB.clampToZone({ x: tx, y: ty }, 1);
    const dx = z.x - pad.x, dy = z.y - pad.y, dist = Math.hypot(dx, dy);
    const maxStep = 540 * dt, step = Math.min(dist, maxStep);
    const nx = dist ? (dx / dist) * step : 0, ny = dist ? (dy / dist) * step : 0;
    pad.x += nx;
    pad.y += ny;
    pad.vx = nx / dt;
    pad.vy = ny / dt;
  }

  // Che colpo fa la CPU: risponde all'effetto in arrivo come farebbe un giocatore.
  function cpuStroke(g, serve) {
    const b = g.ball, r = Math.random(), side = (Math.random() < 0.5 ? -1 : 1);
    if (serve) return { fwd: 100 + Math.random() * 400, lat: Math.random() < 0.4 ? side * (300 + Math.random() * 400) : 0 };
    if (b.z > 85 && r < 0.5) return { fwd: 1000, lat: 0 }; // palla alta: smash
    if (b.top < -0.4) return r < 0.65 ? { fwd: 650 + Math.random() * 200, lat: 0 } : { fwd: -220, lat: 0 };
    if (r < 0.35) return { fwd: 380, lat: 0 };
    if (r < 0.6) return { fwd: 750 + Math.random() * 150, lat: 0 };
    if (r < 0.75) return { fwd: -200, lat: 0 };
    return { fwd: 300, lat: side * (450 + Math.random() * 250) };
  }

  // ---- colpi
  function swingPad(g, p, serve) {
    const pad = g.pads[p];
    if (g.mode === 'cpu' && p === 1) {
      const s = cpuStroke(g, serve);
      return { x: pad.x, y: pad.y, vx: s.lat, vy: dir(1) * s.fwd };
    }
    return { x: pad.x, y: pad.y, vx: pad.vx * settings.sens, vy: pad.vy * settings.sens };
  }

  function doHit(g, p, serve) {
    PB.applyHit(g.ball, swingPad(g, p, serve), p, serve);
    g.prevRel = [null, null];
    g.phase = 'play';
    g.msg = null;
    onShot(g);
    if (g.mode === 'guest' && p === g.me) g.conn.send({ t: 'h', b: g.ball });
  }

  function onShot(g) {
    const b = g.ball;
    Sound.hit(Math.abs(b.vy));
    const name = PB.shotName(b);
    if (name) g.labels.push({ text: name, x: b.x, y: b.y, t: 0, color: spinColor(b) });
  }

  function tryLocalHit(g, p) {
    const b = g.ball, pad = g.pads[p], d = dir(p);
    const rel = b.y - pad.y, prev = g.prevRel[p];
    g.prevRel[p] = rel;
    if (!PB.canHit(b, p)) return;
    // finestra di colpo generosa: basta che la pallina tocchi la racchetta
    if (Math.abs(b.x - pad.x) > C.PAD_W / 2 + C.BALL_R + 6 || b.z > 115) return;
    const near = Math.abs(rel) <= C.PAD_H / 2 + C.BALL_R + 5;
    const crossed = prev !== null && prev * d > 0 && rel * d <= 0;
    if (near || crossed) doHit(g, p, false);
  }

  // ---- regole (solo chi fa da arbitro)
  function applyRules(g, ev) {
    if (g.phase !== 'play' || g.pending) return;
    const b = g.ball, hitter = b.lastHitter, recv = 1 - hitter;
    for (const e of ev) {
      if (e.type === 'bounce') {
        if (e.side === hitter) return point(g, recv, b.netted ? 'net' : 'own');
        if (b.bounces[recv] >= 2) return point(g, hitter, 'double');
      } else if (e.type === 'floor') {
        if (b.bounces[recv] >= 1) return point(g, hitter, 'miss');
        return point(g, recv, b.netted ? 'net' : 'out');
      }
    }
  }

  function point(g, w, reason) {
    // Online: se il punto va all'host perché l'ospite non ha risposto, aspetta un
    // attimo: il colpo dell'ospite potrebbe essere ancora in viaggio sulla rete.
    if (g.mode === 'host' && w === 0) {
      g.pending = { w, reason, at: g.time + clamp(g.rtt + 0.12, 0.15, 0.6) };
      return;
    }
    awardPoint(g, w, reason);
  }

  function awardPoint(g, w, reason) {
    g.score[w]++;
    g.ball.live = false;
    g.msg = { w, r: reason };
    g.phase = PB.isOver(g.score) ? 'over' : 'point';
    g.timer = 1.4;
    onPhase(g);
  }

  function nextServe(g) {
    const seq = g.ball.seq;
    g.server = PB.serverFor(g.score, g.firstServer);
    g.ball = PB.newBall();
    g.ball.seq = seq + 2; // +2: un colpo dell'ospite arrivato in ritardo resta "vecchio"
    PB.holdBall(g.ball, g.pads[g.server], g.server);
    g.prevRel = [null, null];
    g.phase = 'serve';
    g.msg = null;
    g.ai.serveT = 1.1;
    onPhase(g);
  }

  function restart(g) {
    g.score = [0, 0];
    g.firstServer = 1 - g.firstServer;
    nextServe(g);
  }

  // effetti visivi/sonori quando cambia la fase (sia arbitro che ospite)
  function onPhase(g) {
    if (g.phase === 'point' || g.phase === 'over') {
      const mine = g.msg.w === g.me;
      Sound.point(mine);
      g.banner = { text: mine ? 'Punto tuo!' : 'Punto ' + oppName(g, true), sub: reasonText(g, g.msg), t: 0, good: mine };
    }
    if (g.phase === 'over') showEnd(g);
    else $('endPanel').hidden = true;
  }

  // ---- rete
  function onMessage(g, m) {
    if (G !== g || !m) return;
    g.lastRecv = performance.now();
    switch (m.t) {
      case 'ping': g.conn.send({ t: 'pong', ts: m.ts }); break;
      case 'pong': g.rtt = g.rtt * 0.7 + ((performance.now() - m.ts) / 1000) * 0.3; break;
      case 'p': g.remote = { x: m.x, y: m.y }; break; // racchetta dell'ospite
      case 'h': if (g.auth) acceptRemoteHit(g, m.b); break;
      case 'r': if (g.auth && g.phase === 'over') restart(g); break;
      case 's': if (!g.auth) onHostState(g, m); break;
    }
  }

  const latency = (g) => clamp(g.rtt / 2, 0, 0.2);

  function acceptRemoteHit(g, nb) {
    const b = g.ball;
    if (!nb || nb.seq !== b.seq + 1 || nb.lastHitter !== 1) return;
    const ok = (g.phase === 'serve' && g.server === 1) || (g.phase === 'play' && b.lastHitter === 0);
    if (!ok) return;
    g.pending = null;
    g.ball = nb;
    g.prevRel = [null, null];
    g.phase = 'play';
    g.msg = null;
    PB.advanceBall(g.ball, latency(g));
    onShot(g);
  }

  function onHostState(g, s) {
    g.remote = { x: s.p[0], y: s.p[1] };
    if (s.b.seq < g.ball.seq) return; // stato vecchio: ho già colpito io
    const newer = s.b.seq > g.ball.seq;
    g.score = s.sc;
    g.server = s.sv;
    g.firstServer = s.fs;
    const changed = s.ph !== g.phase;
    g.phase = s.ph;
    g.msg = s.m;
    if (newer) {
      const fromOpponentHit = s.b.live && s.b.lastHitter === 1 - g.me;
      g.ball = s.b;
      g.prevRel = [null, null];
      if (g.ball.live) {
        PB.advanceBall(g.ball, latency(g));
        if (fromOpponentHit) onShot(g);
      }
    }
    if (changed) onPhase(g);
  }

  function netTick(g, dt) {
    if (!g.conn || g.left) return;
    g.sendAcc += dt;
    if (g.sendAcc < 1 / 60) return;
    g.sendAcc = 0;
    const p = g.pads[g.me];
    if (g.auth) {
      g.conn.send({
        t: 's', p: [p.x, p.y], b: g.ball, sc: g.score, sv: g.server,
        fs: g.firstServer, ph: g.phase, m: g.msg,
      });
    } else {
      g.conn.send({ t: 'p', x: p.x, y: p.y });
    }
  }

  function opponentLeft(g) {
    if (G !== g || g.left) return;
    g.left = true;
    clearInterval(g.pingTimer);
    $('endTitle').textContent = 'Partita interrotta';
    $('endText').textContent = "L'avversario ha lasciato la partita o la connessione si è persa.";
    $('btnRematch').hidden = true;
    $('endPanel').hidden = false;
    document.body.classList.remove('playing');
  }

  // ---- ciclo principale
  function update(g, dt) {
    g.time += dt;
    updateMyPaddle(g, dt);
    if (g.mode === 'cpu') updateCpu(g, dt);
    else followRemote(g, dt);

    const b = g.ball;
    if (g.phase === 'serve') {
      PB.holdBall(b, g.pads[g.server], g.server);
      if (input.serve && g.server === g.me) doHit(g, g.me, true);
      else if (g.mode === 'cpu' && g.server === 1 && (g.ai.serveT -= dt) <= 0) doHit(g, 1, true);
    } else if (b.live) {
      const ev = [];
      PB.stepBall(b, dt, ev);
      for (const e of ev) {
        if (e.type === 'bounce') Sound.bounce();
        else if (e.type === 'net') Sound.net();
      }
      if (g.auth) applyRules(g, ev);
      if (g.phase === 'play' && !g.pending) {
        tryLocalHit(g, g.me);
        if (g.mode === 'cpu') tryLocalHit(g, 1);
      }
    }
    input.serve = false;

    if (g.pending && g.time >= g.pending.at) {
      const p = g.pending;
      g.pending = null;
      awardPoint(g, p.w, p.reason);
    }
    if (g.auth && g.phase === 'point' && (g.timer -= dt) <= 0) nextServe(g);
  }

  let last = performance.now(), acc = 0;
  function frame(now) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const g = G;
    if (g && !g.left) {
      acc += dt;
      while (acc >= C.DT) {
        update(g, C.DT);
        acc -= C.DT;
      }
      netTick(g, dt);
    }
    render(g, dt);
    requestAnimationFrame(frame);
  }

  // ---------------------------------------------------------------- testi
  function oppName(g, short) {
    if (g.mode === 'cpu') return 'CPU';
    return short ? "dell'avversario" : 'Avversario';
  }
  function reasonText(g, m) {
    if (!m) return '';
    const mine = m.w === g.me;
    switch (m.r) {
      case 'out': return mine ? "L'avversario ha tirato fuori" : 'Palla fuori';
      case 'miss': return mine ? "L'avversario non l'ha presa" : 'Palla mancata';
      case 'double': return 'Doppio rimbalzo';
      case 'net': return mine ? "L'avversario ha preso la rete" : 'Palla in rete';
      case 'own': return 'Rimbalzo nel proprio campo';
    }
    return '';
  }
  const spinColor = (b) =>
    b.top > 0.4 ? SPIN_COLORS.top : b.top < -0.4 ? SPIN_COLORS.cut
      : Math.abs(b.curve) > 200 ? SPIN_COLORS.side : SPIN_COLORS.none;

  // ---------------------------------------------------------------- grafica
  function rr(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function worldTransform() {
    const s = view.s * view.dpr, f = view.f;
    ctx.setTransform(f * s, 0, 0, f * s, (view.cx - f * (C.W / 2) * view.s) * view.dpr, (view.cy - f * (C.H / 2) * view.s) * view.dpr);
  }
  const screenTransform = () => ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);

  function drawFloor() {
    screenTransform();
    const g = ctx.createRadialGradient(view.cx, view.cy, 50, view.cx, view.cy, Math.max(view.w, view.h) * 0.75);
    g.addColorStop(0, '#16324d');
    g.addColorStop(1, '#0b1622');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, view.w, view.h);
    ctx.strokeStyle = 'rgba(255,255,255,0.035)';
    ctx.lineWidth = 1;
    const step = 60 * view.s;
    for (let x = view.cx % step; x < view.w; x += step) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, view.h); ctx.stroke(); }
    for (let y = view.cy % step; y < view.h; y += step) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(view.w, y); ctx.stroke(); }
  }

  function drawTable() {
    worldTransform();
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = 40 * view.s * view.dpr;
    ctx.shadowOffsetY = 14 * view.s * view.dpr;
    const tg = ctx.createLinearGradient(0, 0, C.W, C.H);
    tg.addColorStop(0, '#1f5fae');
    tg.addColorStop(1, '#174a8a');
    ctx.fillStyle = tg;
    rr(-4, -4, C.W + 8, C.H + 8, 6);
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,255,255,0.92)';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, C.W - 4, C.H - 4);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(C.W / 2, 2);
    ctx.lineTo(C.W / 2, C.H - 2);
    ctx.stroke();
    // rete
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(-14, C.NET_Y + 2, C.W + 28, 8);
    ctx.fillStyle = 'rgba(20,24,30,0.75)';
    ctx.fillRect(-14, C.NET_Y - 3, C.W + 28, 6);
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(-14, C.NET_Y - 1.5, C.W + 28, 2.5);
    ctx.fillStyle = '#3a3f47';
    ctx.fillRect(-20, C.NET_Y - 5, 8, 10);
    ctx.fillRect(C.W + 12, C.NET_Y - 5, 8, 10);
  }

  function drawPaddle(pad, p) {
    const d = dir(p);
    ctx.fillStyle = '#9a6a3d'; // manico
    rr(pad.x - 6, d < 0 ? pad.y : pad.y - 24, 12, 24, 4);
    ctx.fill();
    ctx.save();
    ctx.shadowColor = COLORS[p];
    ctx.shadowBlur = 16 * view.s * view.dpr;
    ctx.fillStyle = '#1b1b1f';
    rr(pad.x - C.PAD_W / 2 - 2, pad.y - C.PAD_H / 2 - 2, C.PAD_W + 4, C.PAD_H + 4, 9);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = COLORS[p];
    rr(pad.x - C.PAD_W / 2, pad.y - C.PAD_H / 2, C.PAD_W, C.PAD_H, 7);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    rr(pad.x - C.PAD_W / 2 + 6, pad.y - C.PAD_H / 2 + 2, C.PAD_W - 12, 3, 2);
    ctx.fill();
  }

  function drawBall(g, dt) {
    const b = g.ball;
    const lift = view.f * 0.55; // l'altezza sposta la palla "verso l'alto" dello schermo
    const by = b.y - b.z * lift;
    const col = spinColor(b);
    // scia
    if (b.live) g.trail.push({ x: b.x, y: by, c: col });
    if (g.trail.length > 10 || (!b.live && g.trail.length)) g.trail.shift();
    for (let i = 0; i < g.trail.length; i++) {
      const t = g.trail[i];
      ctx.globalAlpha = (i / g.trail.length) * 0.35;
      ctx.fillStyle = t.c;
      ctx.beginPath();
      ctx.arc(t.x, t.y, C.BALL_R * (0.5 + (0.5 * i) / g.trail.length), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    // ombra
    const sh = clamp(1 - b.z / 260, 0.35, 1);
    ctx.fillStyle = 'rgba(0,0,0,' + 0.35 * sh + ')';
    ctx.beginPath();
    ctx.ellipse(b.x + 3, b.y + 3, C.BALL_R * 1.1, C.BALL_R * 0.8, 0, 0, Math.PI * 2);
    ctx.fill();
    // pallina
    const r = C.BALL_R * (1 + b.z / 300);
    ctx.globalAlpha = !b.live && !b.held ? 0.6 : 1;
    ctx.fillStyle = '#ff9f1c';
    ctx.beginPath();
    ctx.arc(b.x, by, r, 0, Math.PI * 2);
    ctx.fill();
    // segno che ruota: fa vedere l'effetto
    g.spinAngle += (Math.abs(b.top) * 22 + Math.abs(b.curve) / 18 + 2) * dt;
    ctx.strokeStyle = col === SPIN_COLORS.none ? 'rgba(255,255,255,0.7)' : col;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(b.x, by, r * 0.62, g.spinAngle, g.spinAngle + Math.PI * 0.9);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath();
    ctx.arc(b.x - r * 0.35 * view.f, by - r * 0.35 * view.f, r * 0.28, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  function text(str, x, y, size, color, weight, align) {
    ctx.font = (weight || 700) + ' ' + size + 'px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
    ctx.textAlign = align || 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    ctx.fillText(str, x, y);
  }

  function drawHud(g, dt) {
    screenTransform();
    const u = clamp(view.s, 0.55, 1.3);
    // tabellone
    const opp = 1 - g.me;
    const names = [];
    names[g.me] = 'TU';
    names[opp] = g.mode === 'cpu' ? 'CPU' : 'AVV.';
    const w = 260 * u, h = 46 * u, x = view.cx - w / 2, y = 12 * u;
    ctx.fillStyle = 'rgba(10,20,32,0.82)';
    rr(x, y, w, h, h / 2);
    ctx.fill();
    text(names[g.me], x + 22 * u, y + h / 2, 15 * u, COLORS[g.me], 700, 'left');
    text(names[opp], x + w - 22 * u, y + h / 2, 15 * u, COLORS[opp], 700, 'right');
    text(g.score[g.me] + '  –  ' + g.score[opp], view.cx, y + h / 2 + 1, 24 * u, '#fff', 800);
    if (g.phase !== 'wait') {
      const sx = g.server === g.me ? x + 12 * u : x + w - 12 * u;
      ctx.fillStyle = '#ff9f1c';
      ctx.beginPath();
      ctx.arc(sx, y + h / 2, 4 * u, 0, Math.PI * 2);
      ctx.fill();
    }
    if (g.mode !== 'cpu') text('ping ' + Math.round(g.rtt * 1000) + ' ms', view.w - 60, 64, 12, '#7f93a8', 500);

    // nomi dei colpi
    for (const l of g.labels) {
      l.t += dt;
      const p = toScreen(l.x, l.y);
      ctx.globalAlpha = clamp(1.4 - l.t * 1.4, 0, 1);
      text(l.text, p.x, p.y - 26 * u - l.t * 40 * u, 20 * u, l.color, 800);
    }
    ctx.globalAlpha = 1;
    g.labels = g.labels.filter((l) => l.t < 1);

    // messaggi
    if (g.banner) {
      g.banner.t += dt;
      if (g.banner.t > 1.6 || g.phase === 'serve' || g.phase === 'play') g.banner = null;
    }
    if (g.banner) {
      const a = clamp(Math.min(g.banner.t * 6, (1.6 - g.banner.t) * 3), 0, 1);
      ctx.globalAlpha = a;
      ctx.fillStyle = 'rgba(10,20,32,0.8)';
      rr(view.cx - 170 * u, view.cy - 44 * u, 340 * u, 88 * u, 16 * u);
      ctx.fill();
      text(g.banner.text, view.cx, view.cy - 12 * u, 30 * u, g.banner.good ? '#9be7a5' : '#ffb4a2', 800);
      text(g.banner.sub, view.cx, view.cy + 22 * u, 15 * u, '#c9d6e3', 500);
      ctx.globalAlpha = 1;
    }
    let hint = '';
    if (g.phase === 'wait') hint = 'Connessione alla partita…';
    else if (g.phase === 'serve') hint = g.server === g.me ? 'Servi tu: clic, tocco o Spazio (muoviti mentre servi per dare effetto)' : 'Serve ' + (g.mode === 'cpu' ? 'la CPU' : "l'avversario") + '…';
    if (hint) {
      ctx.globalAlpha = 0.9;
      text(hint, view.cx, view.h - 22 * u, 15 * u, '#e8eef5', 600);
      ctx.globalAlpha = 1;
    }
  }

  function render(g, dt) {
    drawFloor();
    drawTable();
    if (!g) return;
    worldTransform();
    const opp = 1 - g.me;
    // la racchetta più lontana va disegnata per prima
    drawPaddle(g.pads[opp], opp);
    drawBall(g, dt);
    drawPaddle(g.pads[g.me], g.me);
    drawHud(g, dt);
  }

  // ---------------------------------------------------------------- menu
  let pendingNet = null;
  const status = (msg, ok) => {
    $('lobbyStatus').textContent = msg || '';
    $('lobbyStatus').classList.toggle('ok', !!ok);
  };

  function showLobby() {
    $('lobby').hidden = false;
    $('menuMain').hidden = false;
    $('menuHost').hidden = true;
    status('');
  }

  function cancelPending() {
    if (pendingNet) pendingNet.cancel();
    pendingNet = null;
  }

  function inviteLink(code) {
    const u = new URL(location.href);
    u.search = '';
    u.hash = '';
    u.searchParams.set('join', code);
    if (PB.Net.local) u.searchParams.set('net', 'local');
    return u.toString();
  }

  $('btnHost').onclick = () => {
    Sound.init();
    cancelPending();
    $('menuMain').hidden = true;
    $('menuHost').hidden = false;
    $('roomCode').textContent = '· · · · ·';
    status('Creo la partita…');
    pendingNet = PB.Net.host({
      onCode(code) {
        $('roomCode').textContent = code;
        $('btnCopy').dataset.link = inviteLink(code);
        status('');
      },
      onConnect(conn) { pendingNet = null; startGame('host', conn); },
      onError(msg) { cancelPending(); showLobby(); status(msg); },
    });
  };

  $('btnCancel').onclick = () => { cancelPending(); showLobby(); };

  $('btnCopy').onclick = async () => {
    const link = $('btnCopy').dataset.link;
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      status('Link copiato!', true);
    } catch (e) {
      status(link, true);
    }
  };

  function join(code) {
    code = PB.normCode(code);
    if (code.length !== 5) { status('Il codice è di 5 caratteri.'); return; }
    Sound.init();
    cancelPending();
    $('btnJoin').disabled = true;
    status('Mi collego alla partita ' + code + '…', true);
    pendingNet = PB.Net.join(code, {
      onConnect(conn) { pendingNet = null; $('btnJoin').disabled = false; startGame('guest', conn); },
      onError(msg) { pendingNet = null; $('btnJoin').disabled = false; status(msg); },
    });
  }
  $('btnJoin').onclick = () => join($('codeInput').value);
  $('codeInput').addEventListener('input', (e) => { e.target.value = PB.normCode(e.target.value); });

  $('btnCpu').onclick = () => { Sound.init(); cancelPending(); startGame('cpu', null); };

  $('btnRematch').onclick = () => {
    if (!G) return;
    if (G.auth) restart(G);
    else {
      G.conn.send({ t: 'r' });
      $('btnRematch').disabled = true;
      $('endText').textContent = "In attesa dell'avversario…";
    }
  };
  $('btnMenu').onclick = endGame;
  $('btnQuit').onclick = endGame;

  function showEnd(g) {
    const won = g.score[g.me] > g.score[1 - g.me];
    $('endTitle').textContent = won ? 'Hai vinto! 🏓' : 'Hai perso';
    $('endText').textContent = g.score[g.me] + ' – ' + g.score[1 - g.me] + (g.mode === 'cpu' ? ' contro la CPU' : '');
    $('btnRematch').hidden = false;
    $('btnRematch').disabled = false;
    // lascia vedere il punto finale prima del pannello
    setTimeout(() => { if (G === g && g.phase === 'over' && !g.left) $('endPanel').hidden = false; }, 900);
  }

  function toggleMute() {
    settings.muted = !settings.muted;
    $('btnMute').textContent = settings.muted ? '🔇' : '🔊';
    saveSettings();
  }
  $('btnMute').onclick = () => { Sound.init(); toggleMute(); };
  $('btnMute').textContent = settings.muted ? '🔇' : '🔊';

  const sens = $('sens');
  sens.value = settings.sens;
  $('sensOut').textContent = (+settings.sens).toFixed(1) + '×';
  sens.oninput = () => {
    settings.sens = +sens.value;
    $('sensOut').textContent = settings.sens.toFixed(1) + '×';
    saveSettings();
  };

  // link d'invito: ?join=CODICE
  const joinCode = new URLSearchParams(location.search).get('join');
  if (joinCode) {
    $('codeInput').value = PB.normCode(joinCode);
    join(joinCode);
  }

  // per i test automatici
  window.PB.debug = { get game() { return G; }, input };

  requestAnimationFrame(frame);
})();
