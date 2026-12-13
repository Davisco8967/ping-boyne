// Ping Boyne — interfaccia: menu, HUD, pausa, replay, collegamento online.

import { Renderer } from './render.js';
import { Input } from './input.js';
import { Game } from './game.js';
import { Training } from './training.js';
import { humanServe, makeServe, tracePath, SUPER_LABELS } from './shots.js';
import { hostRoom, joinRoom, normCode, quickMatch } from './net.js';
import * as A from './audio.js';

const VERSION = '0.5';
const EMOTES = ['👍', '🔥', '😮', '🤝'];
const SPECIAL = new Set(['SMASH!', ...Object.values(SUPER_LABELS)]);
const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
// Safari: Esc fa uscire dallo schermo intero e dal blocco del mouse insieme,
// quindi lì il mouse "libero" è più comodo
const isSafari = /^((?!chrome|chromium|crios|fxios|android|edg).)*safari/i.test(navigator.userAgent);

const canvas = $('scene');
const settings = Object.assign({
  sens: 1, level: 'normale', muted: false, gfx: 'auto', aim: true, rules: 'classic', name: '',
  sfx: 0.9, music: 0.35, replay: true, shake: !reduceMotion, bestTrain: 0, mouse: isSafari ? 'free' : 'lock',
}, JSON.parse(localStorage.getItem('pingboyne2') || '{}'));
const save = () => localStorage.setItem('pingboyne2', JSON.stringify(settings));

const renderer = new Renderer(canvas, settings.gfx);
renderer.shakeOn = settings.shake;
const input = new Input(canvas, renderer);
const isTouch = matchMedia('(pointer: coarse)').matches && navigator.maxTouchPoints > 0;
if (isTouch) { input.mode = 'touch'; document.body.classList.add('touch'); }
input.aimZone = () => ($('aimPad').classList.contains('show') ? $('aimPad').querySelector('.pad').getBoundingClientRect() : null);

let game = null;
let link = null;
let hosting = null;
let quick = null;
let opName = 'Avversario';
let msgQueue = [];

const myName = () => (settings.name || '').trim() || 'Giocatore';
const opLabel = () => (game && game.mode === 'cpu' ? 'la CPU' : opName);

// ------------------------------------------------------------ audio
// il browser lo permette solo dopo il primo gesto dell'utente
function audioOn() {
  A.initAudio();
  A.setVolume('sfx', settings.sfx);
  A.setVolume('music', settings.music);
  A.setMuted(settings.muted);
  A.startMusic();
  A.setMusicIntensity(game ? 0.25 : 0.05);
}
window.addEventListener('pointerdown', audioOn, { once: true });
window.addEventListener('keydown', audioOn, { once: true });
// suoni dell'interfaccia
let hoverBtn = null;
document.addEventListener('mouseover', (e) => {
  const b = e.target.closest && e.target.closest('button');
  if (b && b !== hoverBtn && !document.body.classList.contains('playing')) A.play('uiHover');
  hoverBtn = b;
});
document.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('button')) A.play('ui'); });

// ------------------------------------------------------------ impostazioni
input.sens = settings.sens;
input.setMouseMode(settings.mouse);
$('sens').value = settings.sens;
$('sensOut').textContent = (+settings.sens).toFixed(1);
$('sens').addEventListener('input', (e) => {
  settings.sens = +e.target.value; input.sens = settings.sens;
input.setMouseMode(settings.mouse);
  $('sensOut').textContent = settings.sens.toFixed(1); save();
});
function bindVolume(kind, ids) {
  const show = () => {
    ids.forEach((id) => { $(id).value = settings[kind]; });
    const out = $(kind === 'sfx' ? 'sfxOut' : 'musicOut'); if (out) out.textContent = Math.round(settings[kind] * 100) + '%';
  };
  ids.forEach((id) => $(id).addEventListener('input', (e) => {
    settings[kind] = +e.target.value; A.setVolume(kind, settings[kind]); show(); save();
  }));
  show();
}
bindVolume('sfx', ['sfxVol', 'pSfx']);
bindVolume('music', ['musicVol', 'pMusic']);
const toggle = (id, key, fn) => {
  $(id).checked = settings[key];
  $(id).addEventListener('change', (e) => { settings[key] = e.target.checked; fn && fn(settings[key]); save(); });
};
toggle('mute', 'muted', (m) => A.setMuted(m));
toggle('aimOpt', 'aim');
toggle('replayOpt', 'replay');
toggle('shakeOpt', 'shake', (v) => { renderer.shakeOn = v; });
$('gfx').value = settings.gfx;
$('gfx').addEventListener('change', (e) => { settings.gfx = e.target.value; renderer.setQuality(settings.gfx); save(); });
$('nameInput').value = settings.name;
$('nameInput').addEventListener('input', (e) => { settings.name = e.target.value.slice(0, 14); save(); });

function segment(id, key, attr) {
  const btns = [...document.querySelectorAll(`#${id} button`)];
  const show = () => btns.forEach((b) => b.classList.toggle('on', b.dataset[attr] === settings[key]));
  btns.forEach((b) => b.addEventListener('click', () => { settings[key] = b.dataset[attr]; show(); save(); }));
  show();
}
segment('levels', 'level', 'l');
segment('rules', 'rules', 'r');
segment('mouseMode', 'mouse', 'm');
for (const b of document.querySelectorAll('#mouseMode button')) b.addEventListener('click', () => input.setMouseMode(settings.mouse));
if (!input.canLock) document.querySelector('#mouseMode').closest('.set').hidden = true;
$('version').textContent = 'v' + VERSION;
const showBest = () => { $('bestTrain').textContent = settings.bestTrain ? 'record ' + settings.bestTrain : ''; };
showBest();

// pagine del menu
function showMenuPage(id) {
  for (const el of document.querySelectorAll('#lobby .menu-panel')) el.hidden = el.id !== id;
}
$('btnSettings').addEventListener('click', () => showMenuPage('menuSettings'));
$('btnHelp').addEventListener('click', () => showMenuPage('menuHelp'));
$('btnInfo').addEventListener('click', () => showMenuPage('menuInfo'));
for (const b of document.querySelectorAll('[data-back]')) b.addEventListener('click', () => showMenuPage('menuMain'));

// ------------------------------------------------------------ HUD
let bannerT = 0, labelT = 0, lastLabel = null;
function banner(main, sub = '', time = 1.4, cls = '') {
  $('bannerMain').textContent = main;
  $('bannerSub').textContent = sub;
  $('banner').className = 'show ' + cls;
  bannerT = time;
}
function hint(text) { $('hint').textContent = text; }

// testo che sale e svanisce in un punto della scena (punti, reazioni)
function floatText(text, x, y, z, cls = '') {
  const p = renderer.project(x, y, z);
  const el = document.createElement('div');
  el.className = 'float ' + cls;
  el.textContent = text;
  el.style.left = Math.round(p.x) + 'px'; el.style.top = Math.round(p.y) + 'px';
  $('floats').appendChild(el);
  setTimeout(() => el.remove(), 1700);
}

function showEmote(p, k) {
  if (!game) return;
  const pd = game.pads[p];
  floatText(EMOTES[k] || '👍', pd.x, pd.y + 0.35, pd.z, 'emote ' + (p === game.me ? 'mine' : 'theirs'));
  A.play('emote');
}
let lastEmote = 0;
function sendEmote(k) {
  if (!game || game.mode === 'training' || performance.now() - lastEmote < 1000) return;
  lastEmote = performance.now();
  showEmote(game.me, k);
  if (link) link.send({ t: 'emo', k });
}
$('btnEmote').addEventListener('click', () => { $('emoteList').hidden = !$('emoteList').hidden; });
for (const b of document.querySelectorAll('#emoteList button')) b.addEventListener('click', () => { sendEmote(+b.dataset.e); $('emoteList').hidden = true; });
$('btnSuper').addEventListener('click', () => { input.superReq = true; });

function cpuReact(k, delay = 600) {
  if (!game || game.mode !== 'cpu' || Math.random() > 0.45) return;
  setTimeout(() => game && showEmote(game.other, k), delay);
}

const hooks = {
  sound: (t, v, d) => { A.play(t, v, d); rec.event(t, v, d); },
  fx: (t, d) => renderer.fx(t, d),
  label: (text, p) => {
    lastLabel = { text, p };
    const el = $('shotLabel');
    el.textContent = text;
    el.classList.toggle('big', SPECIAL.has(text));
    el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
    labelT = SPECIAL.has(text) ? 1.2 : 0.9;
  },
  rally: (n) => {
    $('rallyN').textContent = n;
    $('rally').classList.toggle('show', n >= 3 && game.mode !== 'training');
    renderer.heat = game.mode === 'training' ? 0 : clamp((n - 3) / 17, 0, 1);
    A.setMusicIntensity(0.25 + renderer.heat * 0.75);
    if (n >= 10 && n % 10 === 0 && game.mode !== 'training') { banner(`Scambio da ${n}!`, '', 1.1, 'gold'); A.play('milestone'); }
  },
  count: (n) => {
    if (n > 0) { banner(String(n), '', 0.8, 'count'); A.play('count'); } else { banner('Via!', '', 0.7, 'count'); A.play('go'); }
  },
  charged: (p) => {
    if (p !== game.me) return;
    A.play('charged');
    banner('SUPER carico!', input.mode === 'touch' ? 'Tocca SUPER per usarlo' : 'Premi E o il tasto destro', 1.3, 'gold');
  },
  armed: (p) => { if (p === game.me) { A.play('charged'); hint('SUPER armato: il prossimo colpo è speciale. Avanti, di lato o indietro?'); } },
  target: (d) => {
    renderer.fx('target', d);
    if (d.pts >= 100) { A.play('target'); floatText(`+${d.pts}${d.combo > 1 ? '  ×' + Math.min(d.combo, 5) : ''}`, d.x, 0.15, d.z, d.gold ? 'pts gold' : 'pts'); }
    else if (d.pts > 0) floatText('+10', d.x, 0.1, d.z, 'pts dim');
    else if (d.x !== undefined) floatText('Mancata', game.ball.x, 0.2, game.ball.z, 'pts miss');
  },
  point: (w, reason) => {
    const mine = w === game.me;
    banner(mine ? 'Punto per te!' : `Punto per ${opLabel()}`, reason);
    A.play(mine ? 'point' : 'lost');
    hint('');
    updateScore();
    // replay dei punti spettacolari (solo contro il computer)
    const special = lastLabel && SPECIAL.has(lastLabel.text) && lastLabel.p === w;
    if (game.mode === 'cpu' && settings.replay && (game.rallyHits >= 8 || special) && rec.t > 0.8) replayAt = 0.7;
    if (game.mode === 'cpu') {
      if (!mine && special) cpuReact(1);
      else if (mine && game.rallyHits >= 10) cpuReact(2);
    }
  },
  served: () => { hint(''); rec.start(); },
  serve: (server) => {
    updateScore();
    if (!game) return;
    rec.stop();
    $('rally').classList.remove('show');
    renderer.heat = 0;
    A.setMusicIntensity(0.25);
    if (game.mode === 'training') { hint('Rispondi e colpisci i bersagli!'); return; }
    if (server === game.me) hint(input.mode === 'touch' ? 'Tocca: servizio base · Levetta: con effetto'
      : 'Tieni premuto, trascina per l\'effetto, rilascia per servire');
    else hint(game.mode === 'cpu' ? 'Serve la CPU' : `Serve ${opName}`);
  },
  over: (w) => {
    hint('');
    input.unlock();
    document.body.classList.remove('playing');
    if (game.mode === 'training') return trainingOver();
    const mine = w === game.me;
    $('endTitle').textContent = mine ? 'Hai vinto!' : 'Hai perso';
    $('endText').textContent = `${game.score[game.me]} - ${game.score[1 - game.me]}`;
    $('endStats').innerHTML = statsHtml(game);
    $('endNote').textContent = '';
    $('btnAgain').textContent = 'Rivincita';
    $('btnAgain').hidden = false; $('btnAgain').disabled = false;
    $('end').hidden = false;
    A.play(mine ? 'win' : 'lose');
    cpuReact(3, 900);
  },
};

function statsHtml(g) {
  const me = g.me, op = 1 - me, a = g.stats[me], b = g.stats[op];
  const rows = [['Vincenti', 'winners'], ['Errori', 'errors'], ['Ace', 'aces'], ['Schiacciate', 'smashes']];
  if (g.arcade) rows.push(['Super colpi', 'supers']);
  rows.push(['Velocità max', 'top']);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const cell = (s, k) => (k === 'top' ? Math.round(s[k]) + '<small> km/h</small>' : s[k]);
  return `<table><tr><th></th><th>${esc(myName())}</th><th>${esc(g.mode === 'cpu' ? 'CPU' : opName)}</th></tr>` +
    rows.map(([t, k]) => `<tr><td>${t}</td><td>${cell(a, k)}</td><td>${cell(b, k)}</td></tr>`).join('') +
    `</table><p class="note">Scambio più lungo: <b>${g.longest}</b> colpi</p>`;
}

function trainingOver() {
  const tr = game.tr;
  const rec2 = tr.score > settings.bestTrain;
  if (rec2) { settings.bestTrain = tr.score; save(); showBest(); }
  $('endTitle').textContent = rec2 ? 'Nuovo record!' : 'Tempo scaduto';
  $('endText').textContent = String(tr.score);
  $('endStats').innerHTML = `<p class="note">Bersagli colpiti: <b>${tr.hits}</b> su ${tr.shots} palle · Record: <b>${settings.bestTrain}</b></p>`;
  $('endNote').textContent = '';
  $('btnAgain').textContent = 'Riprova';
  $('btnAgain').hidden = false; $('btnAgain').disabled = false;
  $('end').hidden = false;
  A.play(rec2 ? 'win' : 'point');
}

function updateScore() {
  if (!game) { renderer.setScore(null); return; }
  const me = game.me, op = 1 - me;
  if (game.mode === 'training') {
    $('name0').textContent = 'Punti'; $('name1').textContent = 'Tempo';
    $('srv0').classList.remove('on'); $('srv1').classList.remove('on');
    renderer.setScore({ names: ['Punti', 'Tempo'], score: [game.tr.score, Math.ceil(game.tr.time)], server: -1 });
    return;
  }
  $('pts0').textContent = game.score[me];
  $('pts1').textContent = game.score[op];
  const srv = game.phase === 'over' ? -1 : game.server;
  $('srv0').classList.toggle('on', srv === me);
  $('srv1').classList.toggle('on', srv === op);
  renderer.setScore({ names: [$('name0').textContent, $('name1').textContent], score: [game.score[me], game.score[op]],
    server: srv < 0 ? -1 : srv === me ? 0 : 1 });
}

// ------------------------------------------------------------ servizio: levetta e anteprima
const AIM_COL = { top: [1, 0.62, 0.26], back: [0.3, 0.79, 0.94], side: [0.78, 0.49, 1] };
let prevAim = null, prevT = 0, lastAimLabel = '';
function aimColor(st) {
  const fw = Math.max(0, st.y), bk = Math.max(0, -st.y), al = Math.abs(st.x), w = Math.max(0, 1 - fw - bk - al);
  const c = [0, 1, 2].map((i) => AIM_COL.top[i] * fw + AIM_COL.back[i] * bk + AIM_COL.side[i] * al + 0.9 * w);
  const m = Math.max(...c);
  return { r: c[0] / m, g: c[1] / m, b: c[2] / m };
}
function updateServeUi() {
  const mine = game && game.phase === 'serve' && game.server === game.me && !game.paused && game.cd <= 0 && game.mode !== 'training';
  $('aimPad').classList.toggle('show', !!mine);
  $('aimPad').classList.toggle('touch', input.mode === 'touch');
  if (!mine) { if (prevAim) { renderer.setPreview(null); prevAim = null; } $('aimPad').classList.remove('on'); return; }
  const st = input.aim ? { x: input.aim.x, y: input.aim.y } : { x: 0, y: 0 };
  $('aimPad').classList.toggle('on', !!input.aim);
  $('aimDot').style.transform = `translate(${st.x * 46}px, ${-st.y * 46}px)`;
  const pad = game.pads[game.me];
  const now = performance.now();
  const changed = !prevAim || Math.abs(prevAim.x - st.x) > 0.02 || Math.abs(prevAim.y - st.y) > 0.02 || Math.abs(prevAim.px - pad.x) > 0.01;
  if (changed && now - prevT > 70) {
    prevT = now;
    const sv = humanServe(pad, Math.hypot(st.x, st.y) < 0.12 ? null : st, game.me);
    const path = tracePath(makeServe(pad, game.me, sv.o), 2, 0.18);
    renderer.setPreview(path, aimColor(st));
    const label = sv.label || 'Servizio base';
    if (label !== lastAimLabel && input.aim) A.play('aim');
    lastAimLabel = label;
    $('aimLabel').textContent = label;
    prevAim = { x: st.x, y: st.y, px: pad.x };
  }
}

function updateSuperUi() {
  const show = game.arcade && game.mode !== 'training';
  $('superBar').hidden = !show;
  if (!show) { $('btnSuper').hidden = true; return; }
  const e = game.energy[game.me], armed = game.armed[game.me];
  $('superFill').style.transform = `scaleX(${e})`;
  $('superBar').classList.toggle('full', e >= 1 && !armed);
  $('superBar').classList.toggle('armed', armed);
  $('superTxt').textContent = armed ? 'SUPER ARMATO' : e >= 1 ? (input.mode === 'touch' ? 'SUPER pronto' : 'SUPER: E / tasto destro') : 'SUPER';
  $('btnSuper').hidden = !(input.mode === 'touch' && e >= 1 && !armed);
}

function updateHud(dt) {
  updateServeUi();
  updateSuperUi();
  // mirino: dove la racchetta incontrerà la palla e dove la manderebbe adesso
  renderer.setShotPreview(settings.aim && game.phase === 'rally' && !game.paused ? game.shotPreview(game.me, input.swing()) : null);
  if (game.mode === 'training') {
    $('pts0').textContent = game.tr.score;
    $('pts1').textContent = Math.ceil(game.tr.time);
    $('pts1').classList.toggle('low', game.tr.time < 10);
  }
  if (link) game.p2p = link.kind === 'p2p';
  if (bannerT > 0) { bannerT -= dt; if (bannerT <= 0) $('banner').className = ''; }
  if (labelT > 0) {
    labelT -= dt;
    const b = game.ball;
    const p = renderer.project(b.x, b.y + 0.12, b.z);
    const el = $('shotLabel');
    el.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px) translate(-50%, -100%)`;
    if (labelT <= 0) el.classList.remove('show');
  }
  const em = input.takeEmote();
  if (em !== undefined) sendEmote(em);
  if (game.mode === 'online' && link) {
    const silence = performance.now() - game.lastRecv;
    const ms = Math.round((game.rttShow || game.rtt) * 1000);
    if (silence > 2500) $('conn').innerHTML = '<i class="dot bad"></i>Connessione instabile…';
    else $('conn').innerHTML = `<i class="dot ${ms < 90 ? 'good' : ms < 170 ? 'ok' : 'bad'}"></i>${ms} ms · ${link.kind === 'p2p' ? 'diretto' : 'via server'}`;
    if (silence > 12000) opponentLeft();
  } else $('conn').textContent = '';
}

// ------------------------------------------------------------ replay
// Registra lo scambio (contro il computer) e, se è stato spettacolare, lo
// rivede al rallentatore da una telecamera laterale.
const rec = {
  frames: [], on: false, cur: null, t: 0,
  start() { this.frames = []; this.on = !!game && game.mode === 'cpu' && settings.replay; this.t = 0; },
  stop() { this.on = false; },
  frame(g, dt) {
    if (!this.on) return;
    this.t += dt;
    const b = g.ball;
    this.cur = {
      t: this.t,
      b: { x: b.x, y: b.y, z: b.z, vx: b.vx, vy: b.vy, vz: b.vz, wx: b.wx, wy: b.wy, wz: b.wz, sp: b.sp, spT: b.spT },
      pads: g.pads.map((p) => ({ x: p.x, y: p.y, z: p.z, hitT: p.hitT })),
      rally: g.rally ? { hitter: g.rally.hitter, over: g.rally.over, apex: -1, bounces: [0, 0] } : null,
      ev: [],
    };
    this.frames.push(this.cur);
    if (this.frames.length > 1200) this.frames.shift();
  },
  event(t, v, d) { if (this.on && this.cur) this.cur.ev.push([t, v, d]); },
};
let replay = null, replayAt = 0;
function startReplay() {
  const fr = rec.frames.slice(-480);
  rec.stop();
  if (fr.length < 4) return;
  const t0 = fr[0].t;
  replay = { frames: fr, i: 0, t: t0, end: fr[fr.length - 1].t };
  renderer.cine = true; renderer.hist.length = 0;
  $('replayTag').hidden = false;
  $('banner').className = ''; bannerT = 0;
}
function endReplay() {
  replay = null;
  renderer.cine = false; renderer.hist.length = 0;
  $('replayTag').hidden = true;
}
const skipReplay = () => { if (replay) endReplay(); };
window.addEventListener('mousedown', skipReplay);
window.addEventListener('touchstart', skipReplay);
window.addEventListener('keydown', (e) => { if (replay && (e.code === 'Space' || e.code === 'Enter' || e.code === 'Escape')) skipReplay(); });
function replayView(f) {
  return { ball: f.b, pads: f.pads, phase: 'rally', rally: f.rally, armed: [false, false], tr: null, mode: 'replay', smashReady: () => false };
}

// ------------------------------------------------------------ partita
function startGame(mode, opts = {}) {
  audioOn();
  const me = opts.me || 0;
  const arcade = mode === 'online' ? (opts.arcade ?? settings.rules === 'arcade') : settings.rules === 'arcade';
  const send = link ? (m) => link.send(m) : null;
  game = mode === 'training' ? new Training({ me, hooks }) : new Game({ mode, me, level: settings.level, send, hooks, arcade });
  input.reset(me);
  input.enabled = true;
  renderer.setView(me);
  $('name0').textContent = myName();
  $('name1').textContent = mode === 'cpu' ? 'CPU ' + settings.level : opName;
  prevAim = null; lastLabel = null; replay = null; replayAt = 0; readyMe = readyOp = -1;
  $('lobby').hidden = true; $('end').hidden = true; $('pause').hidden = true;
  $('hud').hidden = false;
  $('hud').classList.toggle('training', mode === 'training');
  $('emoteBar').hidden = mode === 'training';
  $('emoteList').hidden = true;
  $('pts1').classList.remove('low');
  document.body.classList.add('playing');
  A.setMusicIntensity(0.25);
  updateScore();
  hooks.serve(game.server);
  if (mode === 'online') {
    link.send({ t: 'hi', name: myName(), arcade: settings.rules === 'arcade', v: VERSION });
    const q = msgQueue; msgQueue = [];
    q.forEach(onLinkMessage);
  }
  if (input.mode === 'mouse' && !input.absMouse) {
    if (opts.gesture) input.lock();
    else showPause('Pronto?', 'Clicca su Riprendi per iniziare: il cursore verrà nascosto.');
  }
}

function leave() {
  if (link) { link.close(); link = null; }
  game = null;
  replay = null; renderer.cine = false; $('replayTag').hidden = true;
  input.enabled = false;
  input.unlock();
  renderer.setPreview(null); prevAim = null;
  renderer.heat = 0;
  $('aimPad').classList.remove('show');
  updateScore();
  document.body.classList.remove('playing');
  $('hud').hidden = true; $('pause').hidden = true; $('end').hidden = true;
  $('lobby').hidden = false; showMenuPage('menuMain');
  A.setMusicIntensity(0.05);
  resetOnlineUi();
}

function opponentLeft() {
  if (!game || game.mode !== 'online') return;
  if (link) { link.close(); link = null; }
  input.unlock();
  document.body.classList.remove('playing');
  $('endTitle').textContent = `${opName} si è disconnesso`;
  $('endText').textContent = `${game.score[game.me]} - ${game.score[1 - game.me]}`;
  $('endStats').innerHTML = '';
  $('endNote').textContent = '';
  $('btnAgain').hidden = true;
  $('end').hidden = false;
  game.paused = true;
  game.mode = 'ended';
}

function rematch(g) {
  game.gameNo = g;
  game.reset(g % 2);
  readyMe = readyOp = -1;
  $('end').hidden = true;
  document.body.classList.add('playing');
  updateScore();
  hooks.serve(game.server);
}

// ------------------------------------------------------------ pausa
const PAUSE_TXT = () => (input.mode === 'touch' ? 'Tocca Riprendi per continuare.' : 'Premi P o clicca su Riprendi per continuare.');
function showPause(title, text) {
  $('pauseTitle').textContent = title;
  $('pauseText').textContent = text || PAUSE_TXT();
  $('pause').hidden = false;
  if (game && game.mode !== 'online') game.paused = true;
}
function resume() {
  audioOn();
  if (input.mode === 'mouse' && !input.absMouse) input.lock();
  else { $('pause').hidden = true; if (game) game.paused = false; }
}
input.onLockChange = (locked, error) => {
  if (!game) return;
  if (locked) {
    $('pause').hidden = true;
    game.paused = false;
    document.body.classList.add('playing');
  } else if (error) {
    showPause('Pausa', 'Il browser non ha bloccato il mouse. Clicca di nuovo su Riprendi.');
  } else if (game.phase !== 'over' && $('end').hidden) {
    showPause('Pausa', game.mode === 'online' ? 'La partita online continua: torna presto!' : '');
  }
};
// tasto P (o Esc col mouse libero): apre e chiude la pausa senza toccare lo schermo intero
input.onPause = (code) => {
  if (!game || !$('end').hidden || replay) return;
  if ($('pause').hidden) { input.unlock(); showPause('Pausa', game.mode === 'online' ? 'La partita online continua: torna presto!' : ''); }
  else if (code === 'KeyP') resume();
};
$('btnResume').addEventListener('click', resume);
$('btnLeave').addEventListener('click', leave);
$('btnPause').addEventListener('click', () => { input.unlock(); showPause('Pausa'); });
$('btnFull').addEventListener('click', () => {
  if (document.fullscreenElement) { document.exitFullscreen(); return; }
  if (!document.documentElement.requestFullscreen) return;
  document.documentElement.requestFullscreen().then(() => {
    // Chrome ed Edge: a schermo intero Esc arriva al gioco (pausa) invece di
    // farti uscire; per uscire basta tenerlo premuto
    if (navigator.keyboard && navigator.keyboard.lock) navigator.keyboard.lock(['Escape']).catch(() => {});
  }).catch(() => {});
});
document.addEventListener('fullscreenchange', () => {
  if (!document.fullscreenElement && navigator.keyboard && navigator.keyboard.unlock) navigator.keyboard.unlock();
});
if (!document.documentElement.requestFullscreen) $('btnFull').hidden = true;
canvas.addEventListener('click', () => { if (game && input.mode === 'mouse' && !input.locked && $('pause').hidden && $('end').hidden) input.lock(); });
document.addEventListener('visibilitychange', () => {
  if (document.hidden && game && game.mode !== 'online' && game.phase !== 'over' && $('end').hidden) { input.unlock(); showPause('Pausa'); }
});

// ------------------------------------------------------------ menu
$('btnCpu').addEventListener('click', () => startGame('cpu', { gesture: true }));
$('btnTrain').addEventListener('click', () => startGame('training', { gesture: true }));
let readyMe = -1, readyOp = -1;
$('btnAgain').addEventListener('click', () => {
  if (!game) return;
  if (game.mode === 'online') {
    // rivincita: deve volerla anche l'altro
    const g = game.gameNo + 1;
    readyMe = g;
    link && link.send({ t: 'ready', g });
    if (readyOp === g) rematch(g);
    else { $('endNote').textContent = `In attesa di ${opName}…`; $('btnAgain').disabled = true; return; }
  } else rematch(game.gameNo + 1);
  if (input.mode === 'mouse') input.lock();
});
$('btnMenu').addEventListener('click', leave);

function status(text, err) {
  const el = $('lobbyStatus');
  el.textContent = text;
  el.classList.toggle('err', !!err);
}
function resetOnlineUi() {
  $('hostBox').hidden = true; $('quickBox').hidden = true; $('onlineBtns').hidden = false;
  status('');
}

function onLinkMessage(m) {
  if (!game) { msgQueue.push(m); return; }
  switch (m.t) {
    case 'bye': opponentLeft(); return;
    case 'hi':
      opName = String(m.name || 'Avversario').slice(0, 14);
      $('name1').textContent = opName;
      if (game.me === 1) game.arcade = !!m.arcade;     // vale la scelta di chi ha creato la partita
      updateScore();
      banner(`${opName} è in partita`, game.arcade ? 'Regole Arcade: super colpi attivi' : 'Regole classiche', 1.8);
      game.lastRecv = performance.now();
      return;
    case 'emo': game.lastRecv = performance.now(); showEmote(game.other, m.k | 0); return;
    case 'ready':
      readyOp = m.g;
      if (readyMe === m.g) { rematch(m.g); if (input.mode === 'mouse') input.lock(); }
      else if (!$('end').hidden) $('endNote').textContent = `${opName} vuole la rivincita!`;
      return;
    default: game.onMessage(m);
  }
}

function attachLink(l) {
  link = l;
  msgQueue = [];
  opName = 'Avversario';
  link.onmessage = onLinkMessage;
  link.onlost = () => opponentLeft();
}

$('btnHost').addEventListener('click', async () => {
  audioOn();
  $('onlineBtns').hidden = true;
  status('Connessione ai server…');
  try {
    const h = hosting = await hostRoom();
    $('roomCode').textContent = h.code;
    $('hostBox').hidden = false;
    status('In attesa dell\'avversario…');
    const l = await h.ready;
    if (hosting !== h) return;
    hosting = null;
    attachLink(l);
    startGame('online', { me: 0 });
    banner('Avversario collegato!', '', 1.6);
  } catch (e) {
    $('onlineBtns').hidden = false;
    status(e.message, true);
  }
});
$('btnCancel').addEventListener('click', () => {
  if (hosting) { hosting.link.close(); hosting = null; }
  resetOnlineUi();
});
$('btnCopy').addEventListener('click', async () => {
  if (!hosting) return;
  const u = new URL(location.href);
  u.search = '';
  u.searchParams.set('join', hosting.code);
  const b = new URLSearchParams(location.search).get('broker');
  if (b) u.searchParams.set('broker', b);
  const url = u.toString();
  // sul telefono si apre la condivisione (WhatsApp, Telegram...), altrimenti si copia
  if (navigator.share && isTouch) {
    try { await navigator.share({ title: 'Ping Boyne', text: `Sfidami a ping pong! Codice ${hosting.code}`, url }); return; } catch (e) { /* annullato */ }
  }
  try { await navigator.clipboard.writeText(url); status('Link copiato! Mandalo al tuo amico.'); }
  catch (e) { status(url); }
});

$('btnQuick').addEventListener('click', () => {
  audioOn();
  $('onlineBtns').hidden = true; $('quickBox').hidden = false;
  status('Connessione ai server…');
  const q = quick = quickMatch((t) => status(t));
  q.result.then((l) => {
    if (quick !== q) { l.close(); return; }
    quick = null;
    attachLink(l);
    startGame('online', { me: l.role === 'host' ? 0 : 1 });
    banner('Avversario trovato!', '', 1.6);
  }).catch((e) => {
    if (quick === q) quick = null;
    resetOnlineUi();
    if (e && e.message) status(e.message, true);
  });
});
$('btnQuickCancel').addEventListener('click', () => { if (quick) { const q = quick; quick = null; q.cancel(); } resetOnlineUi(); });

async function join(code) {
  code = normCode(code);
  if (code.length !== 5) { status('Il codice ha 5 caratteri.', true); return; }
  audioOn();
  $('onlineBtns').hidden = true;
  status('Ricerca della partita…');
  try {
    const l = await joinRoom(code);
    attachLink(l);
    startGame('online', { me: 1, gesture: true });
    banner('Collegato!', '', 1.6);
  } catch (e) {
    $('onlineBtns').hidden = false;
    status(e.message, true);
  }
}
$('btnJoin').addEventListener('click', () => join($('codeInput').value));
$('codeInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') join(e.target.value); });
$('codeInput').addEventListener('input', (e) => { e.target.value = normCode(e.target.value); });

const qJoin = new URLSearchParams(location.search).get('join');
if (qJoin) { $('codeInput').value = normCode(qJoin); join(qJoin); }

window.addEventListener('beforeunload', () => { if (link) link.close(); if (hosting) hosting.link.close(); if (quick) quick.cancel(); });

// app installabile e utilizzabile senza rete (contro il computer)
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

// ------------------------------------------------------------ ciclo
let last = performance.now(), firstFrame = true;
function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  if (replay) {
    // replay al rallentatore
    replay.t += dt * 0.45;
    const F = replay.frames;
    while (replay.i < F.length - 1 && F[replay.i + 1].t <= replay.t) {
      replay.i++;
      for (const [t, v, d] of F[replay.i].ev) A.play(t, v * 0.8, d);
    }
    renderer.render(replayView(F[replay.i]), dt);
    if (replay.t >= replay.end) endReplay();
  } else {
    if (game) {
      input.tick(dt);
      game.update(dt, input);
      rec.frame(game, dt);
      if (replayAt > 0) { replayAt -= dt; if (replayAt <= 0 && game.phase === 'point') startReplay(); }
      updateHud(dt);
    }
    renderer.render(game, dt);
  }
  if (firstFrame) { firstFrame = false; $('loading').classList.add('done'); setTimeout(() => $('loading').remove(), 700); }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// per i test automatici
window.PB = { get game() { return game; }, input, renderer, get link() { return link; }, rec, get replay() { return replay; }, get replayAt() { return replayAt; } };
