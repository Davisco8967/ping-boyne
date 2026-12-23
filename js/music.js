// Serpentara Smash — musica.
// Nessun file audio. Gli strumenti si preparano una volta sola in sottofondo
// (OfflineAudioContext) e poi si suonano come campioni: suono ricco, costo
// minimo durante la partita.
// Quattro atmosfere (menu e mappa, partita, tetto, finale) con lo stesso tema, più
// la colonna sonora del filmato d'apertura, scritta battuta per battuta (film.js).
// Gli strati entrano con l'intensità dello scambio; i cambi cadono a tempo.

const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const R = Math.random;

// ------------------------------------------------------------ strumenti
const noise = (c, sec) => { const n = Math.ceil(c.sampleRate * sec), b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = R() * 2 - 1; const s = c.createBufferSource(); s.buffer = b; return s; };
const G = (c, v, to) => { const g = c.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
const F = (c, type, f, q, to) => { const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; if (to) b.connect(to); return b; };
const P = (c, v, to) => { if (!c.createStereoPanner) return to; const p = c.createStereoPanner(); p.pan.value = v; p.connect(to); return p; };
const osc = (c, type, f, to, cents = 0) => { const o = c.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = cents; o.connect(to); o.start(0); return o; };
const env = (p, pts) => { p.setValueAtTime(pts[0][1], 0); for (let i = 1; i < pts.length; i++) p[pts[i][2] ? 'linearRampToValueAtTime' : 'exponentialRampToValueAtTime'](Math.max(1e-4, pts[i][1]), pts[i][0]); };
const drive = (c, k, to) => { const w = c.createWaveShaper(), n = 1024, a = new Float32Array(n); for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; a[i] = Math.tanh(x * k) / Math.tanh(k); } w.curve = a; w.connect(to); return w; };
// tante seghe leggermente stonate e sparse tra destra e sinistra
const stack = (c, f, n, cents, to, type = 'sawtooth') => { for (let i = 0; i < n; i++) { const k = n > 1 ? i / (n - 1) * 2 - 1 : 0; osc(c, type, f, P(c, k * 0.8 * (i % 2 ? 1 : -1), G(c, 1 / Math.sqrt(n), to)), k * cents); } };

const INST = {
  pad: { z: [50, 57, 64], sec: 5, ch: 2, sr: 32000, make: (c, f, o) => {
    const a = G(c, 0, o); env(a.gain, [[0, 0], [0.03, 0.34, 1], [4.6, 0.34, 1], [5, 0, 1]]);
    const l = F(c, 'lowpass', 900, 0.6, a); env(l.frequency, [[0, 1000], [2.2, 3000], [5, 1300]]); stack(c, f, 6, 13, l); osc(c, 'triangle', f / 2, G(c, 0.35, l)); } },
  glass: { z: [64, 76], sec: 3.6, ch: 2, sr: 44100, make: (c, f, o) => {
    for (const [r, pan, g] of [[1, -0.3, 0.5], [1.003, 0.3, 0.5]]) { const a = G(c, 0, P(c, pan, o)); env(a.gain, [[0, 1e-4], [0.012, g], [3.6, 1e-4]]); const s = osc(c, 'sine', f * r, a), m = G(c, 0, s.frequency); env(m.gain, [[0, f * 2.2], [0.5, f * 0.3], [3.6, 1]]); osc(c, 'sine', f * 3.01, m); } } },
  keys: { z: [50, 59, 68, 77], sec: 3, ch: 2, sr: 44100, make: (c, f, o) => {
    const l = F(c, 'lowpass', 3200, 0.4, o);
    for (const [d, pan] of [[-4, -0.35], [4, 0.35]]) { const a = G(c, 0, P(c, pan, l)); env(a.gain, [[0, 1e-4], [0.006, 0.42], [0.5, 0.2], [3, 1e-4]]); const s = osc(c, 'sine', f, a, d), m = G(c, 0, s.frequency); env(m.gain, [[0, f * 1.3], [0.35, f * 0.35], [3, 1]]); osc(c, 'sine', f, m); }
    const t = G(c, 0, l); env(t.gain, [[0, 0.09], [0.25, 1e-4]]); osc(c, 'sine', f * 13.98, t); } },
  pluck: { z: [57, 66, 75], sec: 0.8, ch: 2, sr: 44100, make: (c, f, o) => {
    const a = G(c, 0, o); env(a.gain, [[0, 1e-4], [0.004, 0.42], [0.8, 1e-4]]); const l = F(c, 'lowpass', 5200, 3, a); env(l.frequency, [[0, 6500], [0.28, 700], [0.8, 350]]); stack(c, f, 3, 11, l); osc(c, 'square', f * 2, G(c, 0.18, l)); } },
  lead: { z: [66, 75], sec: 2.4, ch: 2, sr: 44100, make: (c, f, o) => {
    const a = G(c, 0, o); env(a.gain, [[0, 1e-4], [0.015, 0.36], [2.3, 0.26], [2.4, 1e-4]]); const l = F(c, 'lowpass', 3000, 1.6, a); env(l.frequency, [[0, 5200], [0.3, 2600], [2.4, 1900]]);
    const v = G(c, 0); v.gain.setValueAtTime(0, 0.28); v.gain.linearRampToValueAtTime(11, 0.7); osc(c, 'sine', 5.4, v);
    for (const [t, r, d, g, pan] of [['sawtooth', 1, -7, 0.5, -0.4], ['sawtooth', 1, 7, 0.5, 0.4], ['square', 0.5, 0, 0.3, 0]]) { const s = osc(c, t, f * r, P(c, pan, G(c, g, l)), d); v.connect(s.detune); } } },
  bass: { z: [33, 41], sec: 0.7, ch: 1, sr: 44100, make: (c, f, o) => {
    const a = G(c, 0, o); env(a.gain, [[0, 1e-4], [0.004, 0.62], [0.34, 0.3], [0.7, 1e-4]]); const d = drive(c, 1.8, a), l = F(c, 'lowpass', 900, 3.5, d); env(l.frequency, [[0, 2600], [0.22, 620], [0.7, 260]]);
    osc(c, 'sawtooth', f, G(c, 0.5, l)); osc(c, 'square', f, G(c, 0.25, l), 6); osc(c, 'sine', f, G(c, 0.3, d)); } },
  reese: { z: [33, 41], sec: 1.1, ch: 1, sr: 44100, make: (c, f, o) => {
    const a = G(c, 0, o); env(a.gain, [[0, 1e-4], [0.008, 0.5], [0.8, 0.34], [1.1, 1e-4]]); const d = drive(c, 2.6, a), l = F(c, 'lowpass', 520, 2, d); env(l.frequency, [[0, 2400], [0.4, 850], [1.1, 420]]);
    for (const x of [-21, 0, 21]) osc(c, 'sawtooth', f, G(c, 0.34, l), x); osc(c, 'sine', f, G(c, 0.4, a)); } },
  sub: { z: [33, 41], sec: 3.2, ch: 1, sr: 22050, make: (c, f, o) => { const a = G(c, 0, o); env(a.gain, [[0, 1e-4], [0.03, 0.6], [2.6, 0.5], [3.2, 1e-4]]); osc(c, 'sine', f, a); osc(c, 'triangle', f, G(c, 0.3, a)); } },
  kick: { sec: 0.42, make: (c, f, o) => { const a = G(c, 0, o); env(a.gain, [[0, 0.95], [0.09, 0.7], [0.42, 1e-4]]); const s = osc(c, 'sine', 50, drive(c, 1.6, a)); env(s.frequency, [[0, 210], [0.05, 74], [0.42, 42]]); const n = noise(c, 0.02), g = G(c, 0, o); env(g.gain, [[0, 0.25], [0.014, 1e-4]]); n.connect(F(c, 'highpass', 2500, 0.5, g)); n.start(0); } },
  thump: { sec: 0.5, make: (c, f, o) => { const a = G(c, 0, o); env(a.gain, [[0, 1e-4], [0.006, 0.9], [0.5, 1e-4]]); const s = osc(c, 'sine', 50, a); env(s.frequency, [[0, 110], [0.08, 52], [0.5, 40]]); } },
  snare: { sec: 0.42, ch: 2, make: (c, f, o) => { const t = G(c, 0, o); env(t.gain, [[0, 0.5], [0.13, 1e-4]]); const s = osc(c, 'triangle', 190, t); env(s.frequency, [[0, 280], [0.05, 185], [0.42, 170]]);
    for (const pan of [-0.6, 0.6]) { const n = noise(c, 0.42), a = G(c, 0, P(c, pan, o)); env(a.gain, [[0, 0.42], [0.09, 0.2], [0.24, 0.13], [0.3, 1e-4]]); n.connect(F(c, 'highpass', 1300, 0.6, F(c, 'lowpass', 9000, 0.5, a))); n.start(0); } } },
  clap: { sec: 0.35, ch: 2, make: (c, f, o) => { for (const pan of [-0.5, 0.5]) { const n = noise(c, 0.35), a = G(c, 0, P(c, pan, o)); let t = 0; a.gain.setValueAtTime(0, 0); for (const x of [0, 0.011, 0.023]) { t = x + (pan > 0 ? 0.003 : 0); a.gain.setValueAtTime(0.55, t); a.gain.exponentialRampToValueAtTime(0.05, t + 0.009); } a.gain.setValueAtTime(0.5, t + 0.011); a.gain.exponentialRampToValueAtTime(1e-4, 0.34); n.connect(F(c, 'bandpass', 1500, 0.9, a)); n.start(0); } } },
  hat: { sec: 0.07, make: (c, f, o) => { const n = noise(c, 0.07), a = G(c, 0, o); env(a.gain, [[0, 0.4], [0.055, 1e-4]]); n.connect(F(c, 'highpass', 7800, 0.8, a)); n.start(0); } },
  ohat: { sec: 0.3, ch: 2, make: (c, f, o) => { for (const pan of [-0.4, 0.4]) { const n = noise(c, 0.3), a = G(c, 0, P(c, pan, o)); env(a.gain, [[0, 0.3], [0.28, 1e-4]]); n.connect(F(c, 'highpass', 7000, 0.8, a)); n.start(0); } } },
  shaker: { sec: 0.12, make: (c, f, o) => { const n = noise(c, 0.12), a = G(c, 0, o); env(a.gain, [[0, 1e-4], [0.035, 0.28], [0.12, 1e-4]]); n.connect(F(c, 'bandpass', 6200, 1.1, a)); n.start(0); } },
  rim: { sec: 0.12, make: (c, f, o) => { const a = G(c, 0, o); env(a.gain, [[0, 0.6], [0.08, 1e-4]]); osc(c, 'triangle', 820, a); osc(c, 'sine', 1720, G(c, 0.5, a)); } },
  tom: { sec: 0.4, make: (c, f, o) => { const a = G(c, 0, o); env(a.gain, [[0, 0.7], [0.4, 1e-4]]); const s = osc(c, 'sine', 120, drive(c, 1.4, a)); env(s.frequency, [[0, 190], [0.1, 118], [0.4, 95]]); } },
  crash: { sec: 2.2, ch: 2, make: (c, f, o) => { for (const pan of [-0.7, 0.7]) { const n = noise(c, 2.2), a = G(c, 0, P(c, pan, o)); env(a.gain, [[0, 0.32], [0.15, 0.17], [2.2, 1e-4]]); n.connect(F(c, 'highpass', 3800, 0.5, a)); n.start(0); } } },
  rise: { sec: 2.2, ch: 2, make: (c, f, o) => { for (const pan of [-0.6, 0.6]) { const n = noise(c, 2.2), a = G(c, 0, P(c, pan, o)), b = F(c, 'bandpass', 500, 1.6, a); env(a.gain, [[0, 1e-4], [2.1, 0.34], [2.2, 1e-4]]); env(b.frequency, [[0, 400], [2.2, 7500]]); n.connect(b); n.start(0); } } },
  boom: { sec: 2, make: (c, f, o) => { const a = G(c, 0, o); env(a.gain, [[0, 0.8], [2, 1e-4]]); const s = osc(c, 'sine', 40, drive(c, 1.5, a)); env(s.frequency, [[0, 95], [0.3, 46], [2, 32]]); } },
};
// bilanciamento tra gli strumenti (misurato sullo spettro della musica intera)
const MIX = { sub: 0.36, kick: 0.5, thump: 0.42, bass: 0.42, reese: 0.46, boom: 0.4, tom: 0.7, pad: 1.45, pluck: 1.75, glass: 1.5, keys: 1.25, lead: 1.35, hat: 1.7, ohat: 1.5, shaker: 1.6, snare: 0.85, clap: 1.05, rim: 1.1, crash: 0.8, rise: 0.8 };
const FIRST = ['pad', 'glass', 'keys', 'pluck', 'sub', 'thump', 'shaker', 'rim'];

// strumenti pronti: si preparano una volta sola, anche prima che l'audio sia permesso
const BANK = {}; let baking = null;
export function bakeAll() {
  return baking || (baking = (async () => { for (const n of [...FIRST, ...Object.keys(INST).filter((k) => !FIRST.includes(k))]) { const d = INST[n], z = []; for (const m of d.z || [0]) z.push([m, await bake(d, m)]); BANK[n] = z; } })().catch((e) => { baking = null; throw e; }));
}
function bake(def, m) {
  const OC = window.OfflineAudioContext || window.webkitOfflineAudioContext, sr = def.sr || 44100, c = new OC(def.ch || 1, Math.ceil(def.sec * sr), sr);
  def.make(c, m ? hz(m) : 0, c.destination);
  return new Promise((ok, no) => { c.oncomplete = (e) => ok(e.renderedBuffer); const p = c.startRendering(); if (p && p.catch) p.catch(no); });
}

// ------------------------------------------------------------ armonia e tema
// [basso, note dell'accordo]
const K = { Am: [33, [57, 60, 64, 71]], AmG: [31, [57, 60, 64, 67]], F: [29, [57, 60, 64, 65]], G: [31, [55, 59, 62, 69]], Dm: [38, [57, 60, 62, 65]], E: [28, [56, 59, 62, 64]], C: [36, [55, 60, 64, 67]], Bb: [34, [58, 62, 65, 69]],
  Dm9: [38, [57, 60, 64, 65]], G13: [31, [57, 59, 64, 65]], C9: [36, [55, 59, 62, 64]], Am9: [33, [55, 59, 60, 64]], Em7: [28, [55, 59, 62, 66]], A7: [33, [55, 58, 61, 64]] };
// tema: [battuta, sedicesimo, nota, durata in sedicesimi]
const THEME = [[0, 0, 69, 3], [0, 3, 72, 3], [0, 6, 76, 6], [0, 12, 74, 2], [0, 14, 72, 2], [1, 0, 76, 10], [1, 12, 79, 4], [2, 0, 77, 6], [2, 6, 76, 6], [2, 12, 72, 4], [3, 0, 74, 6], [3, 6, 71, 6], [3, 12, 67, 4],
  [4, 0, 77, 3], [4, 3, 76, 3], [4, 6, 74, 6], [4, 12, 69, 4], [5, 0, 72, 6], [5, 6, 74, 2], [5, 8, 76, 8], [6, 0, 81, 6], [6, 6, 79, 6], [6, 12, 76, 4], [7, 0, 80, 10], [7, 12, 76, 4]];
const DARK = [[0, 0, 69, 2], [0, 3, 76, 5], [0, 10, 77, 2], [0, 12, 76, 4], [1, 0, 72, 6], [1, 8, 71, 8], [2, 0, 74, 3], [2, 3, 77, 9], [2, 12, 74, 4], [3, 0, 76, 14],
  [4, 0, 77, 3], [4, 3, 74, 3], [4, 6, 81, 8], [5, 0, 77, 6], [5, 6, 74, 6], [5, 12, 70, 4], [6, 0, 71, 6], [6, 6, 74, 6], [6, 12, 76, 4], [7, 0, 80, 14]];
const AIR = [[0, 6, 76, 4], [0, 10, 77, 6], [1, 6, 76, 4], [1, 10, 74, 6], [2, 4, 71, 4], [2, 8, 74, 8], [3, 6, 72, 10], [4, 6, 81, 4], [4, 10, 77, 6], [5, 6, 76, 4], [5, 10, 71, 6], [6, 4, 74, 4], [6, 8, 78, 8], [7, 4, 76, 10]];
const MOODS = {
  menu: { bpm: 84, prog: ['Am', 'F', 'C', 'G', 'Dm', 'F', 'Am', 'E'], swing: 0.1 },
  match: { bpm: 114, prog: ['Am', 'AmG', 'F', 'G', 'Dm', 'F', 'Am', 'E'], swing: 0 },
  roof: { bpm: 93, prog: ['Dm9', 'G13', 'C9', 'Am9', 'Dm9', 'G13', 'Em7', 'A7'], swing: 0.22 },
  final: { bpm: 126, prog: ['Am', 'Am', 'Bb', 'Am', 'Dm', 'Bb', 'E', 'E'], swing: 0 },
  film: { bpm: 120, prog: ['Am', 'Am', 'Am', 'F', 'C', 'G', 'Dm', 'E'], swing: 0 },
};
const on = (p, s) => p.charCodeAt(s) === 120;        // 'x...x...' → colpo sul passo s

export class Music {
  constructor(ctx, dest, send) {
    const c = this.c = ctx; this.S = BANK; this.on = false; this.strips = new Map(); this.bars = []; this.fArp = 1;
    this.out = G(c, 0, dest); this.lp = F(c, 'lowpass', 18000, 0.3, this.out);
    if (send) G(c, 0.16, send); this.rev = G(c, 1, send || this.lp);
    this.duck = G(c, 1, this.lp); this.drums = G(c, 0.9, this.lp);
    this.arpF = F(c, 'lowpass', 1800, 0.8, this.duck); for (const f of [this.lp, this.arpF]) try { f.frequency.automationRate = 'k-rate'; } catch (e) { /* Safari vecchi */ }
    // eco a tempo, che rimbalza tra destra e sinistra
    this.dl = c.createDelay(1.5); this.dr = c.createDelay(1.5); const fb = G(c, 0.36, this.dl), wet = G(c, 0.34, this.duck), hp = F(c, 'highpass', 420, 0.5, this.dl);
    this.dl.connect(this.dr); this.dr.connect(fb); this.dl.connect(P(c, -0.6, wet)); this.dr.connect(P(c, 0.6, wet)); this.echo = hp;
    this.mood = 'menu'; this.want = null; this.I = 0; this.T = 0; this.tense = false; this.step = 0; this.next = 0; this.lead = 0; this.pass = 0; this.cue = null; this.rest = 0;
  }
  load() { return bakeAll(); }
  // filmato: parte da un punto qualsiasi (pos, in secondi) e dice a che punto è
  film(pos, t) {
    const g = this.out.gain; this.mood = 'film'; this.want = this.cue = null; this.rest = this.lead = this.pass = this.I = 0; this.tempo(t); this.step = Math.ceil(pos / this.d - 0.01); this.next = t + Math.max(0, this.step * this.d - pos); this.on = true;
    g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(1, t + 0.06);
  }
  filmAt(t) { return this.on && this.mood === 'film' ? this.step * this.d - (this.next - t) : null; }
  // e poi si torna alla musica del menu, con una dissolvenza
  filmEnd(t) { if (this.mood !== 'film') return; const g = this.out.gain; this.mood = 'menu'; this.want = null; this.lead = this.pass = this.I = 0; this.tempo(t); this.step = 0; this.next = t + 0.9; g.cancelScheduledValues(t); g.setTargetAtTime(0.0001, t, 0.16); g.setTargetAtTime(1, t + 0.9, 0.9); }
  start(t) { if (this.on) return; this.on = true; this.next = t; this.tempo(t); this.out.gain.cancelScheduledValues(t); this.out.gain.setTargetAtTime(1, t, 1.2); }
  stop(t) { this.on = false; this.out.gain.cancelScheduledValues(t); this.out.gain.setTargetAtTime(0, t, 0.4); }
  tempo(t) { this.d = 60 / MOODS[this.mood].bpm / 4; this.dl.delayTime.setValueAtTime(this.d * 3, t); this.dr.delayTime.setValueAtTime(this.d * 3, t); }
  set(mood) { if (MOODS[mood]) this.want = mood === this.mood ? null : mood; }
  // muffled = pausa: la musica resta, ma come se venisse da un'altra stanza
  muffle(v) { if (this.muf === v) return; this.muf = v; const t = this.c.currentTime; this.lp.frequency.cancelScheduledValues(t); this.lp.frequency.setTargetAtTime(v ? 420 : 18000, t, v ? 0.12 : 0.25); this.out.gain.setTargetAtTime(v ? 0.6 : 1, t, 0.15); }

  play(name, t, g, o = {}) {
    const z = this.S[name]; if (!z || g <= 0) return; g *= MIX[name] || 1;
    let b = z[0]; if (o.m) for (const q of z) if (Math.abs(q[0] - o.m) < Math.abs(b[0] - o.m)) b = q;
    const c = this.c, s = c.createBufferSource(), a = c.createGain(); s.buffer = b[1]; const r = (o.m ? Math.pow(2, (o.m - b[0]) / 12) : 1) * (o.rate || 1); s.playbackRate.value = r;
    let end = t + b[1].duration / r;
    if (o.dur) {                                              // nota tenuta: attacco e rilascio
      const A = o.a || 0.005, Z = o.r || 0.12, e = Math.min(end - 0.01, t + o.dur); a.gain.setValueAtTime(0.0001, t); a.gain.linearRampToValueAtTime(g, t + A);
      a.gain.setValueAtTime(g, Math.max(t + A, e)); a.gain.linearRampToValueAtTime(0.0001, e + Z); end = Math.min(end, e + Z + 0.02);
    } else a.gain.setValueAtTime(g, t);
    s.connect(a); a.connect(this.strip(o.to || this.duck, o.pan, o.rev, o.echo));
    s.onended = () => { s.disconnect(); a.disconnect(); };     // finita la nota non deve restare niente acceso
    s.start(t); s.stop(end);
  }
  // Posizione, riverbero ed eco non sono di ogni nota ma di un canale in comune, come
  // in un mixer: il telefono deve calcolare molte meno cose a ogni istante.
  strip(to, pan = 0, rev = 0, echo = 0) {
    pan = Math.round(pan * 4) / 4; rev = Math.round(rev * 5) / 5; echo = Math.round(echo * 5) / 5; if (!pan && !rev && !echo) return to;
    let m = this.strips.get(to); if (!m) this.strips.set(to, m = new Map()); const k = pan * 1e4 + rev * 1e2 + echo; let x = m.get(k); if (x) return x;
    const c = this.c; x = G(c, 1); x.connect(pan ? P(c, pan, to) : to); if (rev) x.connect(G(c, rev, this.rev)); if (echo) x.connect(G(c, echo, this.echo)); m.set(k, x); return x;
  }
  kick(t, g, name = 'kick', depth = 0.45) {
    this.play(name, t, g, { to: this.drums });
    const p = this.duck.gain; p.cancelScheduledValues(t); p.setValueAtTime(1 - depth, t); p.linearRampToValueAtTime(1, t + this.d * 3.2);
  }
  // nota intonata sull'accordo del momento: la usa ogni colpo dello scambio
  ping(n, side, g = 1) {
    if (!this.on || !this.S.pluck || this.rest) return; const ch = this.chord()[1], i = Math.min(11, n), m = ch[i % 4] + 12 + 12 * Math.floor(i / 4);
    this.play(this.mood === 'roof' ? 'glass' : 'pluck', this.c.currentTime + 0.005, 0.16 * g, { m: Math.min(m, 93), pan: side, echo: 0.5, rev: 0.25, to: this.lp });
  }
  // l'accordo che si sente adesso (le note si preparano con un po' di anticipo)
  chord() { const t = this.c.currentTime + 0.03; let c = null; for (const [at, k] of this.bars) if (at <= t || !c) c = k; return c || K[MOODS[this.mood].prog[0]]; }

  schedule(until) {
    if (!this.on) return;
    // se il gioco è rimasto occupato le note passate si saltano (tutte insieme sarebbero
    // un singhiozzo) e si riprende sulla stessa griglia: il tempo non si sposta mai
    const now = this.c.currentTime; if (this.next < now) { const k = Math.ceil((now + 0.02 - this.next) / this.d); this.next += k * this.d; this.step += k; this.lost = (this.lost || 0) + k; }
    while (this.next < until) {
      const s = this.step % 16, M = MOODS[this.mood];
      if (this.cue && s % 4 === 0) { this.finale(this.next, this.cue); this.cue = null; }
      else if (this.rest > 0) { if (--this.rest === 0) { this.step = -1; if (this.want) { this.mood = this.want; this.want = null; } this.tempo(this.next); this.lead = 0; this.pass = 0; } }
      else if (s === 0 && this.want) { this.mood = this.want; this.want = null; this.step = 0; this.pass = 0; this.lead = 0; this.tempo(this.next); this.play('crash', this.next, 0.22, { to: this.drums, rev: 0.3 }); continue; }
      else { if (s === 0) { this.bars.push([this.next, K[M.prog[Math.floor(this.step / 16) % 8]]]); if (this.bars.length > 4) this.bars.shift(); } this.beat(s, Math.floor(this.step / 16) % 8, this.next + (this.step % 2 ? M.swing * this.d : 0), M); }
      this.next += this.d; this.step++;
    }
  }
  beat(s, b, t, M) {
    // sale in fretta, scende con calma
    if (this.mood === 'film') { this.film_(s, t, this.d); return; }
    this.I += (this.T - this.I) * (this.T > this.I ? 0.14 : 0.05);
    if (s === 0 && b === 0) this.pass++;
    const f = 1300 + Math.pow(this.I, 1.3) * 9000; if (Math.abs(f / this.fArp - 1) > 0.04 || s === 0) { this.arpF.frequency.setTargetAtTime(f, t, 0.3); this.fArp = f; }
    this[this.mood](s, b, t, this.I, this.d, K[M.prog[b]]);
  }
  tune(T, s, b, t, d, fn) { for (const n of T) if (n[0] === b && n[1] === s) fn(n[2], n[3] * d); }
  pads(ch, t, d, g, a = 0.5) { ch[1].forEach((m, i) => this.play('pad', t, g, { m: m - (i === 3 ? 12 : 0), dur: 15.2 * d, a, r: 0.9, rev: 0.35 })); }

  // menu e mappa: notte tranquilla, il tema appena accennato
  menu(s, b, t, I, d, ch) {
    if (s === 0) { this.pads(ch, t, d, 0.15, 0.8); this.play('sub', t, 0.34, { m: ch[0], dur: 12 * d, a: 0.04, r: 0.4 }); }
    if (s % 2 === 0) { const k = [0, 2, 1, 3, 2, 1, 3, 2][s / 2]; this.play('pluck', t, 0.075 + 0.03 * R() + I * 0.06, { m: ch[1][k] + (b % 2 && s > 7 ? 12 : 0), pan: s % 4 ? 0.45 : -0.45, echo: 0.5, rev: 0.3, to: this.arpF }); }
    if (this.pass % 2 === 0) this.tune(THEME, s, b, t, d, (m, l) => { if (l > 2 * d) this.play('glass', t, 0.13, { m, dur: l + 1, r: 0.8, rev: 0.6, echo: 0.35 }); });
    else if (s === 0 || (s === 10 && b % 2)) this.play('keys', t, 0.13, { m: ch[1][s ? 3 : 2] + 12, rev: 0.5, echo: 0.3 });
    if (I > 0.1) {
      if (on('x.........x.....', s)) this.kick(t, 0.5, 'thump', 0.25);
      if (s === 8) this.play('rim', t, 0.16, { to: this.drums, rev: 0.6, pan: 0.2 });
      if (s % 2) this.play('shaker', t, 0.12 + 0.05 * R(), { to: this.drums, pan: -0.3 });
    }
  }
  // partita: tra un punto e l'altro si trattiene, con lo scambio si apre
  match(s, b, t, I, d, ch) {
    const go = I > 0.34, hard = this.tense, hot = I > 0.5;
    if (s === 0) { this.pads(ch, t, d, go ? 0.115 : 0.14, 0.12); if (!go) this.play('sub', t, 0.3, { m: ch[0], dur: 14 * d, a: 0.02, r: 0.3 }); }
    if (hard && !go) { if (on('x..x............', s)) this.kick(t, s ? 0.45 : 0.7, 'thump', 0.3); if (s % 4 === 2) this.play('hat', t, 0.12, { to: this.drums, pan: 0.2 }); if (s === 8 && b % 2) this.play('tom', t, 0.25, { to: this.drums, rev: 0.5 }); }
    else if (go) { if (s % 4 === 0) this.kick(t, 0.78); if (on('..xx..xx..xx..xx', s)) this.play('bass', t, 0.42 + I * 0.1, { m: ch[0] + (s === 15 || (s === 14 && b % 4 === 3) ? 12 : 0) }); }
    else { if (on('x.......x.......', s)) this.kick(t, 0.5, 'thump', 0.3); if (s % 4 === 2) this.play('hat', t, 0.13, { to: this.drums }); if (s % 4 === 0 && s) this.play('bass', t, 0.16, { m: ch[0] }); }
    if (go) { this.play('hat', t, (s % 2 ? 0.1 : 0.16) + 0.04 * R(), { to: this.drums, pan: s % 4 < 2 ? 0.25 : -0.2 }); if (I > 0.44 && s % 8 === 4) { this.play('snare', t, 0.42, { to: this.drums, rev: 0.35 }); if (hot) this.play('clap', t, 0.26, { to: this.drums, rev: 0.3 }); } if (hot && s % 4 === 2) this.play('ohat', t, 0.17, { to: this.drums }); }
    const A = [0, 2, 3, 1, 2, 3, 0, 2, 3, 2, 1, 3, 2, 0, 3, 2][s]; if (s % 2 === 0 || go) this.play('pluck', t, (s % 4 === 0 ? 0.19 : 0.13) * (go ? 1 : 0.75), { m: ch[1][A] + (s > 7 ? 12 : 0), pan: Math.sin(s * 1.3) * 0.5, echo: 0.3, to: this.arpF });
    this.solo(s, b, t, I, d, THEME, 'lead', 0.17);
    if (hot && b % 4 === 3 && s > 11) this.play('snare', t, 0.14 + (s - 11) * 0.06, { to: this.drums, rate: 1.1 });
  }
  // il tema entra solo all'inizio di una frase, annunciato da una battuta di salita
  solo(s, b, t, I, d, T, inst, g) {
    if (s === 0 && b % 4 === 3 && !this.lead && I > 0.56) this.play('rise', t, 0.3, { to: this.drums, rate: 2.2 / (16 * d), rev: 0.2 });
    if (s === 0 && b % 4 === 0) { const w = this.lead; this.lead = I > 0.6 ? 1 : 0; if (this.lead && !w) { this.play('crash', t, 0.34, { to: this.drums, rev: 0.3 }); this.play('boom', t, 0.3, { to: this.drums }); } }
    if (this.lead) this.tune(T, s, b, t, d, (m, l) => { this.play(inst, t, g, { m, dur: l * 0.92, a: 0.012, r: 0.14, rev: 0.3, echo: 0.4 }); if (I > 0.85) this.play(inst, t, g * 0.45, { m: m + 12, dur: l * 0.7, a: 0.02, r: 0.14, rev: 0.4, pan: 0.3 }); });
  }
  // sul tetto: accordi larghi, tempo morbido, aria
  roof(s, b, t, I, d, ch) {
    if (s === 0) { this.pads(ch, t, d, 0.075, 0.9); this.play('sub', t, 0.42, { m: ch[0], dur: 6 * d, a: 0.015, r: 0.2 }); }
    if (s === 10) this.play('sub', t, 0.32, { m: ch[0] + (b % 2 ? 7 : 0), dur: 4 * d, a: 0.015, r: 0.2 });
    if (on(b % 2 ? 'x.....x.........' : 'x......x........', s)) ch[1].forEach((m, i) => this.play('keys', t + i * 0.012, (s ? 0.12 : 0.17) * (1 - i * 0.08), { m, pan: (i - 1.5) * 0.25, rev: 0.4, echo: s ? 0.25 : 0 }));
    const go = I > 0.3;
    if (on(b % 2 ? 'x......x..x.....' : 'x.........x.....', s)) this.kick(t, go ? 0.72 : 0.5, 'thump', 0.35);
    if (s % 8 === 4) { this.play(go ? 'snare' : 'rim', t, go ? 0.2 : 0.17, { to: this.drums, rev: 0.6, rate: go ? 0.9 : 1 }); if (I > 0.5) this.play('clap', t, 0.12, { to: this.drums, rev: 0.4 }); }
    if (s % 2 === 0 || go) this.play(s % 4 === 2 ? 'shaker' : 'hat', t, (s % 2 ? 0.05 : 0.1) + 0.03 * R(), { to: this.drums, pan: 0.25 });
    if (I > 0.42 && s % 2 === 0) this.play('pluck', t, 0.09, { m: ch[1][[3, 1, 2, 0, 3, 2, 1, 2][s / 2]] + 12, pan: s % 4 ? -0.5 : 0.5, echo: 0.55, to: this.arpF });
    if (this.pass % 2 === 0 || I > 0.55) this.tune(AIR, s, b, t, d, (m, l) => this.play('glass', t, 0.12 + I * 0.06, { m, dur: l + 0.5, r: 0.7, rev: 0.6, echo: 0.45 }));
  }
  // finali e palazzi più duri: basso ruvido, armonia scura
  final(s, b, t, I, d, ch) {
    const go = I > 0.34;
    if (s === 0) this.pads(ch, t, d, 0.12, 0.05);
    if (go) {
      if (s % 4 === 0) this.kick(t, 0.8); if (on('x..x..x.x..x..x.', s)) this.play('reese', t, 0.36, { m: ch[0], dur: 2.4 * d, r: 0.05 }); if (s % 8 === 4) { this.play('snare', t, 0.46, { to: this.drums, rev: 0.35 }); if (I > 0.5) this.play('clap', t, 0.25, { to: this.drums }); }
      this.play('hat', t, s % 4 === 2 ? 0.2 : 0.11, { to: this.drums, pan: s % 2 ? 0.3 : -0.3 }); if (I > 0.5 && b % 2 && s > 9 && s % 2 === 0) this.play('tom', t, 0.3, { to: this.drums, rate: 1.5 - s * 0.05, pan: (s - 12) * 0.15 });
    } else { if (on('x..x......x.....', s)) this.kick(t, s ? 0.45 : 0.7, 'thump', 0.35); if (s % 4 === 0) this.play('reese', t, 0.13, { m: ch[0], dur: 1.5 * d, r: 0.05 }); if (s === 12) this.play('tom', t, 0.2, { to: this.drums, rev: 0.5 }); }
    if (s % 2 === 0 || I > 0.45) this.play('pluck', t, s % 6 === 0 ? 0.19 : 0.12, { m: ch[1][(s * 3 + b) % 4] + (s % 6 === 0 ? 12 : 0), pan: Math.sin(s) * 0.5, echo: 0.25, to: this.arpF });
    this.solo(s, b, t, I, d, DARK, 'lead', 0.18);
  }
  // Filmato d'apertura, 120 al minuto: una battuta = due secondi.
  // 0-1 palla nel buio · 2-5 il quartiere si accende · 6-7 i luoghi · 8-11 lo
  // scambio · 12-13 i palazzi · 14-15 gli oggetti · 16-17 gli amici · 18-21 il titolo
  film_(s, t, d) {
    const n = Math.floor(this.step / 16), CH = ['Am', 'Am', 'Am', 'F', 'C', 'G', 'Dm', 'E', 'Am', 'AmG', 'F', 'G', 'Dm', 'F', 'Am', 'E', 'F', 'G', 'C', 'F', 'C', 'C'][Math.min(21, n)], ch = K[CH], D = { to: this.drums };
    const arp = (g, up = 0) => this.play('pluck', t, g, { m: ch[1][[0, 2, 3, 1, 2, 3, 0, 2, 3, 2, 1, 3, 2, 0, 3, 2][s]] + (s > 7 ? 12 : 0) + up, pan: Math.sin(s * 1.3) * 0.85, echo: 0.4, rev: 0.2, to: this.arpF });
    // dinamica: piano, attesa, botta, respiro, gran finale
    if (s === 0 && (n === 8 || n === 18)) this.out.gain.setValueAtTime(1.2, Math.max(0, t - 0.004));
    else if (s === 0) this.out.gain.setTargetAtTime([1, 0.95, 0.72, 0.6, 0.64, 0.68, 0.74, 0.78, 1.18, 1.18, 1.18, 1.18, 1.24, 1.24, 1.24, 1.24, 0.72, 0.74, 1.25, 1.1, 1, 0.9][Math.min(21, n)], t, n === 3 ? 0.4 : 0.02);
    const theme = (inst, g, b, o = {}) => this.tune(THEME, s, b, t, d, (m, l) => this.play(inst, t, g, { m: m + (o.up || 0), dur: l * 0.94 + (o.tail || 0), a: 0.012, r: o.r || 0.16, rev: o.rev || 0.35, echo: 0.4, pan: o.pan }));
    const open = (hz) => this.arpF.frequency.setTargetAtTime(hz, t, 0.4), roll = (from) => { if (s >= from) this.play('snare', t, 0.1 + (s - from) / (16 - from) * 0.34, { to: this.drums, rate: 1 + (s - from) * 0.02 }); };
    if (n < 2) {                                              // solo un respiro sotto i rimbalzi
      if (s === 0) { this.play('sub', t, 0.3 + n * 0.12, { m: 33, dur: 15 * d, a: 0.5, r: 0.6 }); ch[1].forEach((m, i) => this.play('pad', t, 0.045 + n * 0.05, { m: m - 12, dur: 15 * d, a: 1.1, r: 1, rev: 0.6, pan: (i - 1.5) * 0.3 })); }
      if (s % 8 === 4 && (n || s > 8)) this.play('glass', t, 0.08, { m: n ? 88 : 81, dur: 1.4, r: 0.9, rev: 0.9, echo: 0.5, pan: s > 8 ? 0.4 : -0.4 });
      if (n === 1 && s === 0) this.play('rise', t, 0.2, { ...D, rate: 2.2 / (16 * d), rev: 0.4 });
    } else if (n < 6) {                                       // la luce si allarga
      if (s === 0) { this.pads(ch, t, d, 0.15, n === 2 ? 0.04 : 0.3); this.play('sub', t, 0.4, { m: ch[0], dur: 14 * d, a: 0.02, r: 0.4 }); }
      if (n === 2 && s === 0) { this.play('boom', t, 0.6, D); this.play('crash', t, 0.3, { ...D, rev: 0.6 }); }
      open(900 + (n - 2) * 1500 + s * 60); if (s % 2 === 0 || n > 3) arp(0.1 + (n - 2) * 0.02); theme('glass', 0.17, n - 2, { tail: 0.8, r: 0.8, rev: 0.6 });
      if (n > 3) { if (on('x.....x...x.....', s)) this.kick(t, 0.55, 'thump', 0.3); if (s % 2) this.play('shaker', t, 0.13, { ...D, pan: -0.3 }); if (s === 8) this.play('rim', t, 0.2, { ...D, rev: 0.6 }); }
      if (n === 5) roll(12);
    } else if (n < 8) {                                       // un luogo ogni due tempi, un colpo per ogni stacco
      if (s === 0) this.pads(ch, t, d, 0.13, 0.05); open(5200);
      if (s % 8 === 0) { this.play('boom', t, 0.32, D); this.play('clap', t, 0.4, { ...D, rev: 0.5 }); this.play('tom', t, 0.4, { ...D, rate: s ? 1.25 : 1, rev: 0.3 }); }
      if (s % 4 === 0 && !(n === 7 && s > 11)) this.kick(t, 0.72); if (s % 4 === 2) this.play('hat', t, 0.2, D); arp(0.15);
      if (!(n === 7 && s > 11) && on('..xx..xx..xx..xx', s)) this.play('bass', t, 0.38, { m: ch[0] });
      if (n === 7 && s === 0) this.play('rise', t, 0.42, { ...D, rate: 2.2 / (14 * d), rev: 0.3 }); if (n === 7 && s < 14) roll(8); if (n === 7 && s === 14) this.out.gain.setTargetAtTime(0.02, t, 0.012);      // silenzio, poi la botta
    } else if (n < 16) {                                      // tutto dentro, con il tema
      const b = n - 8, still = n === 11 && s > 7;              // la palla sale: la musica trattiene il fiato fino alla schiacciata
      if (s === 0) { this.pads(ch, t, d, 0.12, 0.03); if (n % 4 === 0) { this.play('crash', t, 0.42, { ...D, rev: 0.35 }); this.play('boom', t, n === 12 ? 0.75 : 0.5, D); } } open(9500);
      if (still) { if (s === 8) this.play('rise', t, 0.4, { ...D, rate: 2.2 / (8 * d), rev: 0.4 }); if (s === 14) this.play('snare', t, 0.5, { ...D, rev: 0.6 }); theme('glass', 0.2, b, { tail: 0.6, r: 0.6, up: 12 }); return; }
      if (s % 4 === 0) this.kick(t, 0.82); if (on('..xx..xx..xx..xx', s)) this.play('bass', t, 0.5, { m: ch[0] + (s === 15 ? 12 : 0) });
      this.play('hat', t, (s % 2 ? 0.11 : 0.18) + 0.04 * R(), { ...D, pan: s % 4 < 2 ? 0.55 : -0.5 }); if (s % 4 === 2) this.play('ohat', t, 0.18, { ...D, pan: -0.3 });
      if (s % 8 === 4) { this.play('snare', t, 0.44, { ...D, rev: 0.35 }); this.play('clap', t, 0.28, { ...D, rev: 0.3 }); }
      if (n > 13 && s % 8 === 0) this.play('tom', t, 0.5, { ...D, rate: 1 + (n - 14) * 0.2 + s * 0.02, rev: 0.4 });
      arp(0.17); theme('lead', 0.19, b, { pan: -0.25 }); theme('glass', 0.13, b, { up: 12, pan: 0.6, r: 0.4 }); if (n > 11) theme('lead', 0.09, b, { up: 12, pan: 0.35 }); if (n === 15) roll(10);
    } else if (n < 18) {                                      // respiro: botta e risposta tra destra e sinistra
      const L = n === 16 ? [81, 77, 76, 72] : [79, 74, 83, 79];
      if (s === 0) { this.pads(ch, t, d, 0.16, 0.25); this.play('sub', t, 0.42, { m: ch[0], dur: 12 * d, a: 0.02, r: 0.4 }); } open(4200);
      if (s % 4 === 0) this.play('glass', t, 0.2, { m: L[s / 4], dur: 0.9, r: 0.6, rev: 0.6, echo: 0.5, pan: s % 8 ? 0.7 : -0.7 }); if (s % 2 === 0) arp(0.09);
      if (on('x.....x.........', s)) this.kick(t, 0.6, 'thump', 0.3); if (s === 8) this.play('snare', t, 0.26, { ...D, rev: 0.7 }); if (s % 2) this.play('shaker', t, 0.13, D);
      if (n === 17 && s === 0) this.play('rise', t, 0.45, { ...D, rate: 2.2 / (16 * d), rev: 0.3 }); if (n === 17) roll(12);
    } else {                                                   // titolo
      if (n === 18 && s === 0) { this.play('crash', t, 0.55, { ...D, rev: 0.6 }); this.play('boom', t, 0.9, D); this.play('kick', t, 0.7, D); [48, 55, 60, 64, 67, 72].forEach((m, i) => this.play('pad', t, 0.16, { m, dur: 15 * d, a: 0.02, r: 0.9, rev: 0.6, pan: (i - 2.5) * 0.2 })); this.play('sub', t, 0.5, { m: 36, dur: 14 * d, r: 0.6 }); }
      else if (s === 0 && n < 21) { this.pads(ch, t, d, n === 20 ? 0.18 : 0.15, 0.1); this.play('sub', t, 0.44, { m: ch[0], dur: n === 20 ? 26 * d : 14 * d, a: 0.02, r: 1 }); }
      const T = { 18: [[0, 72, 3], [3, 76, 3], [6, 79, 6], [12, 81, 2], [14, 79, 2]], 19: [[0, 77, 4], [4, 81, 4], [8, 84, 6], [14, 83, 2]], 20: [[0, 84, 14]] }[n];
      if (T) for (const [k, m, l] of T) if (k === s) { this.play('lead', t, 0.2, { m, dur: l * d, r: 0.35, rev: 0.45, echo: 0.4 }); this.play('glass', t, 0.15, { m: m + 12, dur: l * d + 0.6, r: 0.6, rev: 0.6 }); }
      if (n < 20) { open(8000); arp(0.12); if (s % 8 === 0 && (n > 18 || s)) this.kick(t, 0.6); if (s % 8 === 4) this.play('clap', t, 0.24, { ...D, rev: 0.5 }); if (s % 4 === 2) this.play('hat', t, 0.15, D); } else if (s % 2 === 0) { open(5000 - (n - 20) * 2500); arp(0.09 - (n - 20) * 0.04); }
      if (n === 20 && s === 0) this.play('boom', t, 0.45, D);
    }
  }
  // fine partita: accordo aperto e tema in maggiore, oppure una chiusura sospesa
  finale(t, won) {
    this.rest = 34; this.lead = 0; const d = this.d, C = won > 0 ? [48, 55, 60, 64, 67] : [45, 52, 57, 60, 64]; const p = this.duck.gain; p.cancelScheduledValues(t); p.setValueAtTime(1, t);
    C.forEach((m, i) => this.play('pad', t, 0.17, { m, dur: 24 * d, a: won > 0 ? 0.02 : 0.3, r: 1.6, rev: 0.6, pan: (i - 2) * 0.2 })); this.play('sub', t, 0.5, { m: won > 0 ? 36 : 33, dur: 20 * d, r: 1 });
    if (won > 0) { this.play('crash', t, 0.4, { to: this.drums, rev: 0.5 }); this.play('boom', t, 0.4, { to: this.drums }); this.play('kick', t, 0.5, { to: this.drums });
      [[0, 72, 3], [3, 76, 3], [6, 79, 6], [12, 81, 2], [14, 79, 2], [16, 84, 14]].forEach(([k, m, l]) => { this.play('lead', t + k * d, 0.2, { m, dur: l * d, r: 0.3, rev: 0.45, echo: 0.4 }); this.play('glass', t + k * d, 0.16, { m: m + 12, dur: l * d + 0.6, r: 0.6, rev: 0.6 }); });
    } else [[0, 76, 6], [6, 74, 4], [10, 72, 4], [14, 69, 12]].forEach(([k, m, l]) => this.play('keys', t + k * d, 0.24, { m, dur: l * d + 0.6, r: 0.8, rev: 0.6, echo: 0.3 }));
  }
}
