// Ping Boyne — interfaccia: menu, HUD, pausa, collegamento online.

import { Renderer } from './render.js';
import { Input } from './input.js';
import { Game } from './game.js';
import { humanServe, makeServe, tracePath } from './shots.js';
import { hostRoom, joinRoom, normCode } from './net.js';
import { initAudio, play, setMuted } from './audio.js';

const $ = (id) => document.getElementById(id);
const canvas = $('scene');
const settings = Object.assign({ sens: 1, level: 'normale', muted: false, gfx: 'auto', aim: true },
  JSON.parse(localStorage.getItem('pingboyne2') || '{}'));
const renderer = new Renderer(canvas, settings.gfx);
const input = new Input(canvas, renderer);
const isTouch = matchMedia('(pointer: coarse)').matches && navigator.maxTouchPoints > 0;
if (isTouch) input.mode = 'touch';
input.aimZone = () => ($('aimPad').classList.contains('show') ? $('aimPad').querySelector('.pad').getBoundingClientRect() : null);

let game = null;
let link = null;
let hosting = null;

// ------------------------------------------------------------ impostazioni
const save = () => localStorage.setItem('pingboyne2', JSON.stringify(settings));
input.sens = settings.sens;
setMuted(settings.muted);
$('sens').value = settings.sens;
$('sensOut').textContent = (+settings.sens).toFixed(1);
$('mute').checked = settings.muted;
$('sens').addEventListener('input', (e) => {
  settings.sens = +e.target.value; input.sens = settings.sens;
  $('sensOut').textContent = settings.sens.toFixed(1); save();
});
$('mute').addEventListener('change', (e) => { settings.muted = e.target.checked; setMuted(settings.muted); save(); });
const levelBtns = [...document.querySelectorAll('#levels button')];
const showLevel = () => levelBtns.forEach((b) => b.classList.toggle('on', b.dataset.l === settings.level));
levelBtns.forEach((b) => b.addEventListener('click', () => { settings.level = b.dataset.l; showLevel(); save(); }));
showLevel();
$('gfx').value = settings.gfx;
$('aimOpt').checked = settings.aim;
$('aimOpt').addEventListener('change', (e) => { settings.aim = e.target.checked; save(); });
// pagine del menu: principale, impostazioni, come si gioca
function showMenuPage(id) {
  for (const el of document.querySelectorAll('#lobby .menu-panel')) el.hidden = el.id !== id;
}
$('btnSettings').addEventListener('click', () => showMenuPage('menuSettings'));
$('btnHelp').addEventListener('click', () => showMenuPage('menuHelp'));
for (const b of document.querySelectorAll('[data-back]')) b.addEventListener('click', () => showMenuPage('menuMain'));
$('gfx').addEventListener('change', (e) => { settings.gfx = e.target.value; renderer.setQuality(settings.gfx); save(); });

// ------------------------------------------------------------ HUD
let bannerT = 0, labelT = 0;
function banner(main, sub = '', time = 1.4) {
  $('bannerMain').textContent = main;
  $('bannerSub').textContent = sub;
  $('banner').classList.add('show');
  bannerT = time;
}
function hint(text) { $('hint').textContent = text; }

const hooks = {
  sound: (t, v) => play(t, v),
  fx: (t, d) => renderer.fx(t, d),
  label: (text) => {
    const el = $('shotLabel');
    el.textContent = text;
    el.classList.toggle('big', text === 'SMASH!');
    el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
    labelT = text === 'SMASH!' ? 1.2 : 0.9;
  },
  point: (w, reason) => {
    const mine = w === game.me;
    banner(mine ? 'Punto per te!' : (game.mode === 'cpu' ? 'Punto per la CPU' : 'Punto per l\'avversario'), reason);
    if (mine) play('point');
    hint('');
    updateScore();
  },
  served: () => hint(''),
  serve: (server) => {
    updateScore();
    if (!game) return;
    if (server === game.me) hint(input.mode === 'touch' ? 'Tocca per il servizio base, o trascina la levetta per l\'effetto e rilascia'
      : 'Tieni premuto, trascina per l\'effetto, rilascia per servire');
    else hint(game.mode === 'cpu' ? 'Serve la CPU' : 'Serve l\'avversario');
  },
  over: (w, score) => {
    const mine = w === game.me;
    $('endTitle').textContent = mine ? 'Hai vinto!' : 'Hai perso';
    $('endText').textContent = `${score[game.me]} - ${score[1 - game.me]}`;
    $('end').hidden = false;
    $('btnAgain').hidden = false;
    hint('');
    input.unlock();
    document.body.classList.remove('playing');
  },
};

function updateScore() {
  if (!game) { renderer.setScore(null); return; }
  const me = game.me, op = 1 - me;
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
  const mine = game && game.phase === 'serve' && game.server === game.me && !game.paused;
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
    if (label !== lastAimLabel && input.aim) play('aim');
    lastAimLabel = label;
    $('aimLabel').textContent = label;
    prevAim = { x: st.x, y: st.y, px: pad.x };
  }
}

function updateHud(dt) {
  updateServeUi();
  // mirino: dove la racchetta incontrerà la palla e dove la manderebbe adesso
  renderer.setShotPreview(settings.aim && game.phase === 'rally' && !game.paused ? game.shotPreview(game.me, input.swing()) : null);
  if (link) game.p2p = link.kind === 'p2p';
  if (bannerT > 0) { bannerT -= dt; if (bannerT <= 0) $('banner').classList.remove('show'); }
  if (labelT > 0) {
    labelT -= dt;
    const b = game.ball;
    const p = renderer.project(b.x, b.y + 0.12, b.z);
    const el = $('shotLabel');
    el.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px) translate(-50%, -100%)`;
    if (labelT <= 0) el.classList.remove('show');
  }
  if (game.mode === 'online' && link) {
    const ms = Math.round((game.rttShow || game.rtt) * 1000);
    $('conn').textContent = `${ms} ms · ${link.kind === 'p2p' ? 'diretto' : 'via server'}`;
    if (performance.now() - game.lastRecv > 8000) opponentLeft();
  } else $('conn').textContent = '';
}

// ------------------------------------------------------------ partita
function startGame(mode, opts = {}) {
  initAudio();
  const me = opts.me || 0;
  game = new Game({ mode, me, level: settings.level, send: link ? (m) => link.send(m) : null, hooks });
  input.reset(me);
  input.enabled = true;
  renderer.setView(me);
  $('name0').textContent = 'Tu';
  $('name1').textContent = mode === 'cpu' ? 'CPU ' + settings.level : 'Avversario';
  prevAim = null;
  $('lobby').hidden = true; $('end').hidden = true; $('pause').hidden = true;
  $('hud').hidden = false;
  document.body.classList.add('playing');
  updateScore();
  hooks.serve(game.server);
  if (input.mode === 'mouse' && !input.absMouse) {
    if (opts.gesture) input.lock();
    else showPause('Pronto?', 'Clicca su Riprendi per iniziare: il cursore verrà nascosto.');
  }
}

function leave() {
  if (link) { link.close(); link = null; }
  game = null;
  input.enabled = false;
  input.unlock();
  renderer.setPreview(null); prevAim = null;
  $('aimPad').classList.remove('show');
  updateScore();
  document.body.classList.remove('playing');
  $('hud').hidden = true; $('pause').hidden = true; $('end').hidden = true;
  $('lobby').hidden = false; showMenuPage('menuMain');
  resetOnlineUi();
}

function opponentLeft() {
  if (!game || game.mode !== 'online') return;
  if (link) { link.close(); link = null; }
  input.unlock();
  document.body.classList.remove('playing');
  $('endTitle').textContent = 'L\'avversario si è disconnesso';
  $('endText').textContent = `${game.score[game.me]} - ${game.score[1 - game.me]}`;
  $('btnAgain').hidden = true;
  $('end').hidden = false;
  game.paused = true;
  game.mode = 'ended';
}

function rematch(g) {
  game.gameNo = g;
  game.reset(g % 2);
  $('end').hidden = true;
  document.body.classList.add('playing');
  updateScore();
  hooks.serve(game.server);
}

// ------------------------------------------------------------ pausa
function showPause(title, text) {
  $('pauseTitle').textContent = title;
  $('pauseText').textContent = text;
  $('pause').hidden = false;
  if (game && game.mode === 'cpu') game.paused = true;
}
function resume() {
  initAudio();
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
    showPause('Pausa', game.mode === 'online' ? 'La partita online continua: torna presto!' : 'Clicca su Riprendi per continuare.');
  }
};
$('btnResume').addEventListener('click', resume);
$('btnLeave').addEventListener('click', leave);
$('btnPause').addEventListener('click', () => { input.unlock(); showPause('Pausa', 'Clicca su Riprendi per continuare.'); });
canvas.addEventListener('click', () => { if (game && input.mode === 'mouse' && !input.locked && $('pause').hidden && $('end').hidden) input.lock(); });

// ------------------------------------------------------------ menu
$('btnCpu').addEventListener('click', () => startGame('cpu', { gesture: true }));
$('btnAgain').addEventListener('click', () => {
  if (!game) return;
  if (game.mode === 'online') {
    const g = game.gameNo + 1;
    link && link.send({ t: 'again', g });
    rematch(g);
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
  $('hostBox').hidden = true; $('onlineBtns').hidden = false;
  status('');
}

function attachLink(l) {
  link = l;
  link.onmessage = (m) => {
    if (!game) return;
    if (m.t === 'bye') { opponentLeft(); return; }
    if (m.t === 'again') { if (m.g > game.gameNo) rematch(m.g); return; }
    game.onMessage(m);
  };
  link.onlost = () => opponentLeft();
}

$('btnHost').addEventListener('click', async () => {
  initAudio();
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
  try { await navigator.clipboard.writeText(u.toString()); status('Link copiato! Mandalo al tuo amico.'); }
  catch (e) { status(u.toString()); }
});

async function join(code) {
  code = normCode(code);
  if (code.length !== 5) { status('Il codice ha 5 caratteri.', true); return; }
  initAudio();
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

window.addEventListener('beforeunload', () => { if (link) link.close(); if (hosting) hosting.link.close(); });

// ------------------------------------------------------------ ciclo
let last = performance.now();
function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  if (game) {
    input.tick(dt);
    game.update(dt, input);
    updateHud(dt);
  }
  renderer.render(game, dt);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// per i test automatici
window.PB = { get game() { return game; }, input, renderer, get link() { return link; } };
