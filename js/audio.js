// Ping Boyne — suoni sintetizzati (nessun file audio).

let ctx = null;
let muted = false;

export function initAudio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC) ctx = new AC();
  }
  if (ctx && ctx.state === 'suspended') ctx.resume();
}

export function setMuted(m) { muted = m; }
export function isMuted() { return muted; }

// breve "toc": rumore filtrato + tono smorzato
function click(freq, dur, vol, q) {
  if (!ctx || muted) return;
  const t = ctx.currentTime;
  const len = Math.floor(ctx.sampleRate * dur);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 4);
  const src = ctx.createBufferSource(); src.buffer = buf;
  const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
  const g = ctx.createGain(); g.gain.value = vol;
  src.connect(f); f.connect(g); g.connect(ctx.destination);
  src.start(t);
  const o = ctx.createOscillator(); o.frequency.value = freq * 0.5;
  const og = ctx.createGain();
  og.gain.setValueAtTime(vol * 0.35, t); og.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(og); og.connect(ctx.destination); o.start(t); o.stop(t + dur);
}

export function play(type, v = 1) {
  switch (type) {
    case 'hit': click(1700 + v * 600, 0.05, 0.5 + v * 0.5, 2.5); break;
    case 'table': click(2300, 0.04, 0.35 + v * 0.4, 3); break;
    case 'net': click(500, 0.08, 0.35, 1); break;
    case 'smash': {
      click(1300, 0.07, 1, 1.5);
      if (!ctx || muted) return;
      // "whoosh" profondo che accompagna la schiacciata
      const t = ctx.currentTime;
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sawtooth'; o.frequency.setValueAtTime(220, t); o.frequency.exponentialRampToValueAtTime(55, t + 0.25);
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 600;
      g.gain.setValueAtTime(0.18, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
      o.connect(f); f.connect(g); g.connect(ctx.destination); o.start(t); o.stop(t + 0.32);
      break;
    }
    case 'aim': click(3200, 0.02, 0.08, 4); break;
    case 'floor': click(1200, 0.05, 0.2, 2); break;
    case 'point': {
      if (!ctx || muted) return;
      const t = ctx.currentTime;
      [660, 880].forEach((fr, i) => {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'sine'; o.frequency.value = fr;
        g.gain.setValueAtTime(0.0001, t + i * 0.1);
        g.gain.exponentialRampToValueAtTime(0.12, t + i * 0.1 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.1 + 0.25);
        o.connect(g); g.connect(ctx.destination); o.start(t + i * 0.1); o.stop(t + i * 0.1 + 0.3);
      });
      break;
    }
    default:
  }
}
