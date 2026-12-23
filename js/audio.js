// Serpentara Smash — audio.
// Nessun file audio: tutti i suoni sono sintetizzati all'avvio.
// - Colpi, rimbalzi, rete: sintesi "modale" (le frequenze di risonanza della
//   pallina, della gomma, del legno e del tavolo) con più varianti per non
//   sentire sempre lo stesso suono.
// - Posizione: il suono arriva da destra o da sinistra e da vicino o lontano,
//   con il riverbero del palazzetto.
// - Interfaccia e jingle dei punti; la musica è in music.js.

import { Music, bakeAll } from './music.js';

let ctx = null;
let master, sfxBus, musicBus, uiBus, revIn, comp;
let muted = false;
const vol = { sfx: 0.9, music: 0.35 };
const banks = {};
let listener = { me: 0 };

const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export function initAudio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    // un margine appena più largo del minimo: con quello minimo basta che il telefono
    // sia impegnato con la grafica un attimo e l'audio gracchia
    const phone = matchMedia('(pointer: coarse)').matches; ctx = new AC({ latencyHint: phone ? 0.04 : 0.022 });
    comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.knee.value = 10; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.2;
    master = ctx.createGain(); master.gain.value = muted ? 0 : 1;
    master.connect(comp); comp.connect(ctx.destination);
    sfxBus = ctx.createGain(); sfxBus.gain.value = vol.sfx; sfxBus.connect(master);
    uiBus = ctx.createGain(); uiBus.gain.value = vol.sfx * 0.7; uiBus.connect(master);
    musicBus = ctx.createGain(); musicBus.gain.value = vol.music * 1.5; musicBus.connect(master);
    // riverbero del palazzetto: risposta all'impulso sintetica (rumore che si spegne)
    const rev = ctx.createConvolver();
    rev.buffer = phone ? impulse(1.0, 2.2) : impulse(1.5, 2.4);      // il riverbero è la parte che pesa di più
    revIn = ctx.createGain(); revIn.gain.value = 0.9;
    const revOut = ctx.createGain(); revOut.gain.value = 0.55;
    const revLp = ctx.createBiquadFilter(); revLp.type = 'lowpass'; revLp.frequency.value = 5200;
    revIn.connect(rev); rev.connect(revLp); revLp.connect(revOut); revOut.connect(master);
    buildBanks();
  }
  resumeAudio();
}

// Safari sospende l'audio ("interrupted") dopo una chiamata o tornando
// nell'app: si riattiva al primo tocco o tasto.
export function resumeAudio() {
  if (ctx && ctx.state !== 'running' && ctx.state !== 'closed') { try { ctx.resume().catch(() => {}); } catch (e) { /* */ } }
}

// scheda nascosta: silenzio e niente lavoro in sottofondo
export function sleepAudio() { if (ctx && ctx.state === 'running') { try { ctx.suspend().catch(() => {}); } catch (e) { /* */ } } }

export function setMuted(m) { muted = m; if (master) master.gain.setTargetAtTime(m ? 0 : 1, ctx.currentTime, 0.02); }
export function isMuted() { return muted; }
export function setVolume(kind, v) {
  vol[kind] = v;
  if (!ctx) return;
  if (kind === 'sfx') { sfxBus.gain.setTargetAtTime(v, ctx.currentTime, 0.02); uiBus.gain.setTargetAtTime(v * 0.7, ctx.currentTime, 0.02); }
  if (kind === 'music') musicBus.gain.setTargetAtTime(v * 1.5, ctx.currentTime, 0.05);
}
// da quale lato del tavolo sta chi ascolta (per destra/sinistra e vicino/lontano)
export function setListener(me) { listener.me = me; }

// ------------------------------------------------------------ sintesi
function impulse(sec, decay) {
  const sr = ctx.sampleRate, n = Math.floor(sr * sec);
  const b = ctx.createBuffer(2, n, sr);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    for (let i = 0; i < n; i++) {
      const t = i / n;
      // prime riflessioni più fitte, poi coda morbida
      d[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, decay) * (i < sr * 0.012 ? 0.3 : 1);
    }
  }
  return b;
}

// Somma di modi smorzati: [frequenza Hz, ampiezza, tempo di decadimento s]
// più un piccolo "clic" di rumore filtrato all'inizio.
function modal(dur, modes, click = 0.3, clickHz = 4000, attack = 0.0006) {
  const sr = ctx.sampleRate, n = Math.floor(sr * dur);
  const b = ctx.createBuffer(1, n, sr), d = b.getChannelData(0);
  const ph = modes.map(() => Math.random() * Math.PI * 2);
  // rumore filtrato (passa-banda semplice a un polo) per il clic
  let lp = 0, hp = 0;
  const a = Math.exp(-2 * Math.PI * clickHz / sr);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    let v = 0;
    for (let k = 0; k < modes.length; k++) {
      const [f, amp, tau] = modes[k];
      v += amp * Math.exp(-t / tau) * Math.sin(2 * Math.PI * f * t + ph[k]);
    }
    const w = Math.random() * 2 - 1;
    lp = lp * a + w * (1 - a);
    hp = w - lp;
    v += click * hp * Math.exp(-t / 0.0015);
    const env = t < attack ? t / attack : 1;
    d[i] = v * env;
  }
  normalize(d, 0.9);
  return b;
}

// rumore che scorre in frequenza: il "fruscio" di un colpo con tanto effetto
function sweep(dur, f0, f1, q = 2, shape = 1.5) {
  const sr = ctx.sampleRate, n = Math.floor(sr * dur);
  const b = ctx.createBuffer(1, n, sr), d = b.getChannelData(0);
  let y1 = 0, y2 = 0;
  for (let i = 0; i < n; i++) {
    const t = i / n;
    const f = f0 * Math.pow(f1 / f0, t);
    // passa-banda biquad ricalcolato al volo
    const w0 = 2 * Math.PI * f / sr, al = Math.sin(w0) / (2 * q);
    const b0 = al, a0 = 1 + al, a1 = -2 * Math.cos(w0), a2 = 1 - al;
    const x = Math.random() * 2 - 1;
    const y = (b0 * x - a1 * y1 - a2 * y2) / a0;
    y2 = y1; y1 = y;
    d[i] = y * Math.sin(Math.PI * Math.pow(t, 0.35)) * Math.pow(1 - t, shape);
  }
  normalize(d, 0.8);
  return b;
}

function normalize(d, peak) {
  let m = 0;
  for (let i = 0; i < d.length; i++) m = Math.max(m, Math.abs(d[i]));
  if (m > 0) for (let i = 0; i < d.length; i++) d[i] *= peak / m;
}

// I suoni si preparano un po' alla volta, per non bloccare il gioco.
function buildBanks() {
  const jobs = bankJobs();
  const next = () => { const j = jobs.shift(); if (!j) return; j(); setTimeout(next, 0); };
  next();
}

function bankJobs() {
  const v = (f) => f * rnd(0.94, 1.06);
  const J = [];
  // colpo di racchetta: guscio della pallina (acuto, brevissimo) + gomma e
  // legno della racchetta (più bassi e morbidi)
  J.push(() => {
    banks.hit = Array.from({ length: 6 }, () => modal(0.16, [
      [v(780), 0.5, 0.022], [v(1350), 0.45, 0.016], [v(2250), 0.3, 0.011],
      [v(3600), 0.35, 0.005], [v(5200), 0.18, 0.003],
    ], 0.45, 3500));
  });
  // rimbalzo sul tavolo: "tic" secco con il corpo del tavolo sotto
  J.push(() => {
    banks.table = Array.from({ length: 6 }, () => modal(0.2, [
      [v(190), 0.25, 0.05], [v(330), 0.15, 0.035],
      [v(3100), 0.6, 0.006], [v(4700), 0.4, 0.004], [v(6800), 0.25, 0.0025],
    ], 0.55, 6000));
  });
  J.push(() => {
    banks.net = Array.from({ length: 3 }, () => modal(0.22, [
      [v(140), 0.6, 0.05], [v(310), 0.4, 0.03], [v(900), 0.2, 0.015],
    ], 0.4, 900, 0.004));
  });
  J.push(() => {
    banks.floor = Array.from({ length: 4 }, () => modal(0.18, [
      [v(120), 0.4, 0.04], [v(1900), 0.5, 0.007], [v(2900), 0.35, 0.005],
    ], 0.35, 3000));
  });
  J.push(() => {
    banks.edge = Array.from({ length: 3 }, () => modal(0.15, [
      [v(520), 0.5, 0.03], [v(1150), 0.4, 0.018], [v(3300), 0.3, 0.006],
    ], 0.6, 2500));
  });
  J.push(() => {
    banks.boom = [modal(0.6, [[55, 1, 0.16], [82, 0.6, 0.11], [140, 0.3, 0.06]], 0.2, 400, 0.004)];
  });
  J.push(() => {
    banks.swish = Array.from({ length: 4 }, () => sweep(0.16, v(700), v(3200), 1.8, 1.2));
  });
  J.push(() => {
    banks.brush = Array.from({ length: 4 }, () => sweep(0.07, v(4500), v(8000), 3, 2));
  });
  J.push(() => {
    banks.zap = [sweep(0.4, 300, 6000, 6, 0.8)];
  });
  return J;
}

// ------------------------------------------------------------ riproduzione
// Suono posizionato: x, z in metri (coordinate del tavolo). Più lontano dal
// proprio lato = più piano e con più riverbero.
function playBuf(buf, { gain = 1, rate = 1, x = 0, z = null, rev = 0.25, bus = sfxBus, when = 0 } = {}) {
  if (!ctx || !buf) return;
  const t = ctx.currentTime + when;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.playbackRate.value = rate;
  const g = ctx.createGain();
  let dist = 0, pan = 0;
  if (z !== null) {
    const s = listener.me === 0 ? 1 : -1;
    pan = clamp(x * s / 1.6, -0.85, 0.85);
    dist = clamp((1.8 - z * s) / 3.6, 0, 1);          // 0 = vicino a me, 1 = lato avversario
  }
  g.gain.value = gain * (1 - dist * 0.45);
  src.connect(g);
  let out = g;
  if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; g.connect(p); out = p; }
  out.connect(bus);
  const send = ctx.createGain(); send.gain.value = rev + dist * 0.35;
  out.connect(send); send.connect(revIn);
  src.onended = () => { src.disconnect(); g.disconnect(); if (out !== g) out.disconnect(); send.disconnect(); };
  src.start(t);
}

const pick = (name) => { const b = banks[name]; return b ? b[(Math.random() * b.length) | 0] : null; };

// Suoni di gioco. d = { x, z, spin, sp } facoltativo.
// super colpi: altezza della scarica e del colpo basso, uno diverso per ognuno
const SUP = { bolt: [1, 1.4], boom: [0.72, 1.1], ghost: [1.8, 1.7], zig: [1.45, 1.2], stop: [0.62, 0.9], turbo: [1.2, 1.6], hook: [0.9, 1.25], mir: [2.1, 1.5], met: [0.5, 0.7] };
export function play(type, v = 1, d = {}) {
  if (!ctx || muted) return;
  const pos = { x: d.x || 0, z: d.z !== undefined ? d.z : null };
  switch (type) {
    case 'hit': {
      const sp = d.sp || 10;
      playBuf(pick('hit'), { ...pos, gain: 0.45 + v * 0.55, rate: rnd(0.96, 1.06) * (0.92 + v * 0.16) });
      // fruscio della gomma che "spazzola" la palla con tanto effetto
      if ((d.spin || 0) > 450) playBuf(pick('brush'), { ...pos, gain: clamp((d.spin - 450) / 600, 0, 1) * 0.35, rev: 0.1 });
      if (sp > 13) playBuf(pick('swish'), { ...pos, gain: clamp((sp - 13) / 10, 0, 0.6), rev: 0.15 });
      break;
    }
    case 'smash':
      playBuf(pick('hit'), { ...pos, gain: 1, rate: 0.85 });
      playBuf(pick('boom'), { ...pos, gain: 0.9, rev: 0.5 });
      playBuf(pick('swish'), { ...pos, gain: 0.7, rate: 0.8, rev: 0.3 });
      break;
    case 'super':
      playBuf(pick('hit'), { ...pos, gain: 1, rate: 0.9 });
      playBuf(pick('zap'), { ...pos, gain: 0.55, rev: 0.4, rate: (SUP[d.kind] || SUP.bolt)[0] });
      playBuf(pick('boom'), { ...pos, gain: 0.6, rate: (SUP[d.kind] || SUP.bolt)[1], rev: 0.4 });
      if (d.kind === 'boom' || d.kind === 'zig') playBuf(pick('swish'), { ...pos, gain: 0.5, rate: 0.75, rev: 0.3 });
      break;
    // il trucco che scatta al rimbalzo
    case 'trick':
      if (d.kind === 'met') playBuf(pick('boom'), { ...pos, gain: 1, rate: 0.8, rev: 0.5 });
      else if (d.kind === 'stop') playBuf(pick('edge'), { ...pos, gain: 0.8, rate: 0.6, rev: 0.4 });
      else if (d.kind === 'mir') playBuf(pick('zap'), { ...pos, gain: 0.35, rate: 2.2, rev: 0.6 });
      else { playBuf(pick('swish'), { ...pos, gain: 0.8, rate: 1.25, rev: 0.25 }); playBuf(pick('zap'), { ...pos, gain: 0.3, rate: 1.7 }); }
      break;
    case 'table': playBuf(pick('table'), { ...pos, gain: 0.3 + v * 0.65, rate: rnd(0.97, 1.04) }); break;
    case 'net': playBuf(pick('net'), { ...pos, gain: 0.7, rev: 0.2 }); break;
    case 'floor': playBuf(pick('floor'), { ...pos, gain: 0.35 * v + 0.15, rev: 0.6 }); break;
    case 'edge': playBuf(pick('edge'), { ...pos, gain: 0.8 }); break;
    // tutto intonato con la musica (la minore, do maggiore per le vittorie)
    case 'point': jingle([7, 12, 15, 19], 0.07, 0.16); break;
    case 'lost': jingle([7, 3, 0], 0.09, 0.12); break;
    case 'win': if (music && music.S.lead && vol.music > 0.02) music.cue = 1; else jingle([3, 7, 10, 15, 19, 22, 27], 0.09, 0.2, 0.9); break;
    case 'lose': if (music && music.S.keys && vol.music > 0.02) music.cue = -1; else jingle([12, 10, 7, 3, 0], 0.14, 0.16, 0.9); break;
    case 'milestone': jingle([0, 7, 12, 19], 0.05, 0.12); break;
    case 'charged': jingle([0, 12, 24], 0.06, 0.13); playBuf(pick('zap'), { gain: 0.25, rate: 1.6, bus: uiBus }); break;
    case 'count': blip(880, 0.12, 0.18); break;
    case 'go': blip(1320, 0.25, 0.22); blip(1760, 0.25, 0.12, 0.02); break;
    case 'target': jingle([3, 10, 15], 0.04, 0.14); break;
    case 'aim': blip(2600, 0.03, 0.06); break;
    case 'ui': blip(1900, 0.04, 0.08); break;
    case 'uiHover': blip(2600, 0.02, 0.03); break;
    case 'emote': blip(1500, 0.06, 0.1); blip(2250, 0.08, 0.08, 0.05); break;
    case 'toss': playBuf(pick('swish'), { gain: 0.12, rate: 1.8, rev: 0.05 }); break;
    default:
  }
}

// piccola nota d'interfaccia
function blip(freq, dur, gain, when = 0) {
  const t = ctx.currentTime + when;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = 'sine'; o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(uiBus); o.onended = () => { o.disconnect(); g.disconnect(); }; o.start(t); o.stop(t + dur + 0.02);
}

// jingle con un suono di campana FM (semitoni sopra il la 440)
function jingle(steps, gap, dur, gain = 0.6) {
  steps.forEach((k, i) => bell(440 * Math.pow(2, k / 12), ctx.currentTime + i * gap, dur * 3, gain * 0.25));
}

function bell(freq, t, dur, gain) {
  const car = ctx.createOscillator(), mod = ctx.createOscillator(), mg = ctx.createGain(), g = ctx.createGain();
  car.frequency.value = freq; mod.frequency.value = freq * 2.01;
  mg.gain.setValueAtTime(freq * 1.6, t); mg.gain.exponentialRampToValueAtTime(freq * 0.05, t + dur);
  mod.connect(mg); mg.connect(car.frequency);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  car.connect(g); g.connect(uiBus);
  const s = ctx.createGain(); s.gain.value = 0.25; g.connect(s); s.connect(revIn);
  car.onended = () => { for (const n of [car, mod, mg, g, s]) n.disconnect(); };
  car.start(t); mod.start(t); car.stop(t + dur + 0.05); mod.stop(t + dur + 0.05);
}

// ------------------------------------------------------------ musica
// Le atmosfere e gli strumenti stanno in music.js; qui solo l'orologio.
let music = null, mood = 'menu', beatTimer = 0;
export function startMusic() {
  if (!ctx || music) return;
  music = new Music(ctx, musicBus, revIn);
  music.mood = mood;
  // prima bastano gli strumenti del menu, gli altri arrivano mentre si gioca
  const m = music; m.load().catch((e) => console.warn('Musica non disponibile', e));
  if (!filming) m.start(ctx.currentTime + 0.6);
  beatTimer = setInterval(() => { if (ctx.state === 'running' && (m.mood === 'film' || !(muted || vol.music < 0.01))) m.schedule(ctx.currentTime + ahead()); }, 40);      // senza musica non si calcola niente
}
// Quanto prima si preparano le note: in partita poco, perché la musica segue lo
// scambio; nei menu di più, così un caricamento non la interrompe.
const ahead = () => (mood === 'menu' ? 1 : music.mood === 'film' ? 0.6 : 0.4);
// prima di un lavoro lungo (montare un campo, caricare) si mette via un po' di musica
export function prefill(s = 1.6) { if (music && ctx && ctx.state === 'running' && !filming) music.schedule(ctx.currentTime + s); }
// Filmato d'apertura: la musica è scritta apposta e fa da orologio alle immagini.
let filming = false;
export const prepareMusic = () => bakeAll();
export function holdMusic(v) { filming = v; }
export const begun = () => !!ctx;
export const audible = () => !!ctx && ctx.state === 'running';
export function filmMusic(pos) { if (music && audible()) music.film(pos, ctx.currentTime + 0.05); }
// a che punto è quello che si sente adesso (null = la musica non va)
export function filmTime() { if (!music || !audible()) return null; const p = music.filmAt(ctx.currentTime); return p === null ? null : p - Math.min(0.25, ctx.outputLatency || ctx.baseLatency || 0); }
export function filmEnd() { filming = false; if (!music) return; if (music.mood === 'film') music.filmEnd(ctx.currentTime); else if (!music.on) music.start(ctx.currentTime + 0.3); }
export function setMood(v) { mood = v; if (music) music.set(v); }
export function setMusicIntensity(v) { if (music) music.T = clamp(v, 0, 1); }
export function setTense(v) { if (music) music.tense = v; }
export function setMuffled(v) { if (music) music.muffle(v); }
// un colpo dello scambio aggiunge una nota: più lo scambio è lungo, più sale
export function rallyNote(n, x, v) { if (music && !muted) music.ping(n, clamp((x || 0) * (listener.me === 0 ? 1 : -1) / 1.4, -0.7, 0.7), v); }
export const musicInfo = () => (music ? { mood: music.mood, I: music.I, bar: Math.floor(music.step / 16), lead: music.lead, lost: music.lost || 0, strips: [...music.strips.values()].reduce((n, x) => n + x.size, 0), base: ctx.baseLatency, out: ctx.outputLatency, loaded: Object.keys(music.S).length } : null);
