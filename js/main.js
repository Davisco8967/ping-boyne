// Serpentara Smash — interfaccia: menu, HUD, pausa, replay, collegamento online.

import { gameUrl } from './site.js';          // per primo: può mandare all'indirizzo giusto
import { nameTag, isCreator } from './names.js';
import { Renderer } from './render.js';
import { Input } from './input.js';
import { Game } from './game.js';
import { Training } from './training.js';
import { humanServe, superServe, superOf, makeServe, tracePath, SUPER_LABELS } from './shots.js';
import * as App from './app.js';
import { initSuper, updateSuper, renderSuper } from './superui.js';
import * as Dev from './dev.js';
import * as Net from './net.js';
import * as On from './online.js';
import * as Acc from './account.js';
import * as AccUi from './accountui.js';
import { Film } from './film.js';
import { Room } from './room.js';
import * as Ro from './roomui.js';
import * as Roof from './roof.js';
import * as Guide from './guide.js';
import { cleanDecor } from './decor.js';
import * as Day from './giorno.js';
import { Watch } from './watch.js';
import { profile, save as saveProfile, tierOf, startRanked, finishRanked, settlePending, noteOpponent, board, tourWin } from './profile.js';
import { TOUR } from './cpu.js';
import { Hub } from './hub.js';
import { PLAY, GRADES, LAWS, palazzoById, roofPlace, hashId } from './palazzi.js';
import { setEnv } from './physics.js';
import { Vetrina } from './vetrina.js';
import { SKINS } from './look.js';
import { PLACES } from './places.js';
import { COUNTER, STEPS } from './training.js';
import * as Pr from './progress.js';
import { initMenu, renderPage, renderMain, courtIndex, openCard, showRewards, stars, esc, showUnlocks } from './menu.js';
import * as A from './audio.js';

const VERSION = '2.6';
// con il server del gioco (server.js) o senza: stesse funzioni, si sceglie qui
const SRV = Acc.on, { hostRoom, joinRoom, quickMatch, watchLobby, watchRoom } = SRV ? On : Net, { normCode } = Net;
const EMOTES = ['👍', '🔥', '😮', '🤝'];
const SPECIAL = new Set(['SMASH!', 'PERFETTO!', ...Object.values(SUPER_LABELS)]);
const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
// Safari: Esc fa uscire dallo schermo intero e dal blocco del mouse insieme,
// quindi lì il mouse "libero" è più comodo
const isSafari = /^((?!chrome|chromium|crios|fxios|android|edg).)*safari/i.test(navigator.userAgent);

const canvas = $('scene');
// Impostazioni salvate: se sono rovinate (o il browser non le permette) si
// riparte da quelle di serie invece di non avviare il gioco.
const DEFAULTS = {
  sens: 1, level: 'normale', muted: false, gfx: 'auto', aim: true, rules: 'classic', name: '',
  sfx: 0.9, music: 0.35, direct: true, replay: true, shake: !reduceMotion, bestTrain: 0, mouse: isSafari ? 'free' : 'lock',
};
function loadSettings() {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem('pingboyne2') || '{}') || {}; } catch (e) { saved = {}; }
  const out = { ...DEFAULTS };
  for (const k of Object.keys(DEFAULTS)) if (typeof saved[k] === typeof DEFAULTS[k]) out[k] = saved[k];
  out.sens = clamp(+out.sens || 1, 0.3, 3); out.sfx = clamp(+out.sfx, 0, 1); out.music = clamp(+out.music, 0, 1);
  if (!['facile', 'normale', 'difficile'].includes(out.level)) out.level = 'normale';
  if (!['auto', 'alta', 'media', 'bassa'].includes(out.gfx)) out.gfx = 'auto';
  if (!['classic', 'arcade'].includes(out.rules)) out.rules = 'classic';
  if (!['lock', 'free'].includes(out.mouse)) out.mouse = DEFAULTS.mouse;
  out.name = out.name.slice(0, 14);
  return out;
}
const settings = loadSettings();
const save = () => { try { localStorage.setItem('pingboyne2', JSON.stringify(settings)); } catch (e) { /* spazio pieno o modalità privata */ } };

const renderer = new Renderer(canvas, settings.gfx);
// shader compilati prima del primo fotogramma (dietro la schermata di caricamento)
let ready = false;
renderer.warmup().then(() => { ready = true; loadMap(); });

// ------------------------------------------------------------ mappa del quartiere
// Si scarica dopo il gioco, in sottofondo: finché non è pronta il menu mostra il
// campo e "Mappa · Carriera" apre l'elenco dei campioni.
let fromMap = -1;              // luogo da cui si è partiti (-1 = dal menu)
const hub = new Hub(renderer, {
  play: (i) => { fromMap = i; hub.setActive(false); startGame('cpu', { gesture: true, tour: i }); },
  challenge: (i) => { fromMap = i; hub.setActive(false); startGame('training', { gesture: true, challenge: i }); },
  card: (c, res) => { openCard(c, res); },
  back: () => closeMap(),
  toast: (t) => toast(t),
  palazzo: (id) => { fromMap = -1; fromPal = id; hub.setActive(false); startGame('cpu', { gesture: true, palazzo: id }); },
  home: (p) => { A.play('win'); toast(p.cons ? 'Il Consolato ti accoglie: da oggi alla Serpentara hai una casa' : 'Casa tua! Le frecce arancioni sono i palazzi vicini da conquistare'); presentNew(); },
});
let fromPal = '';              // palazzo da cui si è partiti
const vetrina = new Vetrina(renderer); renderer.vetrina = vetrina;
// oggetti appena ottenuti: si presentano uno alla volta
function presentNew(then) { if (AccUi.gifting()) { if (then) then(); return; } const n = Pr.takeNew(); if (!n.length) { if (then) then(); return; } hub.locked = true; showUnlocks(n, () => { hub.locked = false; if (then) then(); }); }
renderer.hub = hub;
function loadMap(again) {
  const prog = $('tourProg');
  hub.load((k) => { if (!hub.ready) prog.textContent = `${Math.round(k * 100)}%`; })
    .then(() => { hub.visible = true; showTourProg(); hub.refresh(); if (game) dressCourt(); else if (filmWait) return filmReady(); else renderer.prepareCourt(hub.world, PLACES[courtIndex()]); })
    .catch((e) => {
      console.error('Mappa non caricata', e); showTourProg();
      // rete instabile: un secondo tentativo, poi resta l'elenco dei campioni
      if (again && filmWait) filmOver();
      if (!again) setTimeout(() => { hub.world.layers.length = 0; loadMap(true); }, 4000);
    });
}
function openMap(focus) {
  if (!hub.ready) { renderTour(); showMenuPage('menuTour'); return; }
  showRoof(false); $('lobby').hidden = true; hub.setActive(true);
  if (typeof focus === 'number' && focus >= 0) hub.focus(focus);
}
function closeMap() { hub.setActive(false); $('lobby').hidden = false; showMenuPage('menuMain'); }
// ------------------------------------------------------------ filmato d'apertura
// Parte da solo la prima volta. Non per chi sta entrando in una stanza (qualcuno
// aspetta) o rientrando in una partita, né per chi ha chiesto meno movimento.
const film = new Film({ renderer, hub, vetrina, audio: A, el: { root: $('film'), cap: $('filmCap'), word: $('filmWord'), flash: $('filmFlash'), veil: $('filmVeil'), logo: $('filmLogo'), skip: $('filmSkip'), sound: $('filmSound') },
  on: { start: () => { Pr.state.seen.film = 1; Pr.save(); A.setVolume('music', settings.music === DEFAULTS.music ? 0.6 : settings.music); }, end: () => filmOver() } });
let filmWait = false, warming = null, filmT = 0; const afterFilm = [];
function filmGate() {                                            // schermo nero finché tutto è pronto
  filmWait = true; A.holdMusic(true); document.body.classList.add('intro'); $('film').hidden = false; $('film').className = 'gate'; $('filmGo').hidden = $('filmFull').hidden = $('filmTip').hidden = true; $('filmLoad').textContent = 'Accendo il quartiere';
  clearTimeout(filmT); filmT = setTimeout(() => { if (filmWait && !warming) filmOver(); }, 30000);      // rete troppo lenta: si gioca, il filmato la prossima volta
}
async function filmReady() {
  if (!filmWait) return; const wait = (p, ms) => Promise.race([p, new Promise((r) => setTimeout(r, ms))]);
  try { film.prepare(); } catch (e) { console.error('Filmato non disponibile', e); reportError(e); filmOver(); return; }
  await Promise.all([wait(A.prepareMusic().catch(() => {}), 9000), wait(renderer.compiling || 0, 6000), wait(document.fonts ? document.fonts.ready : 0, 3000)]); if (filmWait) warming = film.warm();
}
function filmOpen() {                                            // tutto pronto: serve un tocco, se no il browser non fa sentire niente
  clearTimeout(filmT); if (A.audible()) { filmGo(); return; }
  $('filmLoad').textContent = ''; const big = App.touch && App.canFull && !App.isFull() && !App.installed(); $('filmGo').hidden = $('filmTip').hidden = false; $('filmFull').hidden = !big; $('filmGo').className = big ? 'line' : 'primary big'; $('filmGo').textContent = big ? 'Inizia così' : 'Inizia'; $(big ? 'filmFull' : 'filmGo').focus({ preventScroll: true }); filmT = setTimeout(filmGo, big ? 9000 : 4500);
}
async function filmGo() {
  if (!filmWait) return; filmWait = false; clearTimeout(filmT); for (let i = 0; i < 30 && !A.audible() && A.begun(); i++) await new Promise((r) => setTimeout(r, 20));
  film.start(A.audible());
}
function filmOver() {
  if (film.t >= film.len - 1.5 && !Pr.state.tot.film) { Pr.state.tot.film = 1; Pr.checkFeats(); Pr.save(); }
  const was = filmWait; filmWait = false; warming = null; clearTimeout(filmT); if (was && film.ready) { film.running = true; film.last = null; film.stop(); return; }
  $('film').classList.add('out'); document.body.classList.remove('intro'); A.holdMusic(false); A.filmEnd(); if (A.begun()) A.setVolume('music', settings.music); setTimeout(() => { if (!film.running && !filmWait) $('film').hidden = true; }, 950);
  applyLook(); if (hub.ready) renderer.prepareCourt(hub.world, PLACES[courtIndex()]); afterFilm.splice(0).forEach((f) => setTimeout(f, 500));
}
function playFilm() { if (game || !hub.ready) { toast('La mappa non è ancora pronta: riprova tra un momento'); return; } audioOn(); filmGate(); filmReady(); }
{ const q = new URLSearchParams(location.search); if (!Pr.state.seen.film && !reduceMotion && !['stanza', 'join', 'watch'].some((k) => q.has(k)) && !/[#&]entra=/.test(location.hash) && !Ro.returning() && !localStorage.getItem('pingboyne-resume')) filmGate(); }
$('filmGate').addEventListener('click', (e) => { if ($('filmGo').hidden) return; if (e.target.id === 'filmFull') App.goFull(); audioOn(); filmGo(); });      // va bene un tocco ovunque
$('btnFilm').addEventListener('click', () => playFilm());
$('filmSkip').addEventListener('click', () => { Pr.state.seen.film = 1; Pr.save(); if (film.running) film.stop(); else filmOver(); });
$('film').addEventListener('pointerup', (e) => { if (!film.running || film.sound || e.target.closest('#filmSkip')) return; audioOn(); let n = 0; const go = () => { if (!film.listen() && ++n < 40) setTimeout(go, 25); }; go(); });
window.addEventListener('keydown', (e) => { if (!film.running && !filmWait) return; if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); $('filmSkip').click(); } }, true);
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
// i nomi sul tabellone; quello del creatore del gioco è in oro
function setNames(a, b = opName) { if (a !== undefined) $('name0').textContent = a; $('name1').textContent = b; for (const id of ['name0', 'name1']) $(id).classList.toggle('gold', isCreator($(id).textContent)); }
let msgQueue = [];

const myName = () => (Acc.account() || {}).name || (settings.name || '').trim() || 'Giocatore';
let opInfo = { name: 'Avversario', pid: '', rating: 1000 };
let watching = null, lobbyW = null, netTimer = null, waitingPeer = false, online0 = false;   // online0: si torna alla pagina Online
if (!SRV) settlePending();
Acc.pauseWhen(() => !!game);
// chi c'è dall'altra parte nelle partite veloci: un nome vero, ogni volta diverso
const SPARRING = { facile: ['Marta', 'Pietro', 'Chiara', 'Ivan'], normale: ['Giulia', 'Fabio', 'Lorenzo', 'Arianna'], difficile: ['Irene', 'Valerio', 'Simone', 'Beatrice'] };
let sparT = {};
const sparring = (l) => { const L = SPARRING[l] || SPARRING.normale; sparT[l] = sparT[l] === undefined ? Math.floor(Math.random() * L.length) : (sparT[l] + 1) % L.length; return L[sparT[l]]; };
const opLabel = () => (game && game.mode === 'cpu' ? (game.night ? 'l\'ospite' : game.pal ? 'chi difende' : $('name1').textContent) : opName);

// ------------------------------------------------------------ audio
// il browser lo permette solo dopo il primo gesto dell'utente
function audioOn() {
  A.initAudio();
  A.setVolume('sfx', settings.sfx);
  A.setVolume('music', settings.music);
  A.setMuted(settings.muted);
  A.startMusic();
}
window.addEventListener('pointerdown', audioOn, { once: true });
window.addEventListener('keydown', audioOn, { once: true });
// iPhone: dopo una chiamata o tornando nell'app l'audio resta sospeso finché
// non lo si riattiva con un tocco
const audioWake = () => A.resumeAudio();
window.addEventListener('pointerdown', audioWake);
window.addEventListener('keydown', audioWake);
document.addEventListener('visibilitychange', () => { if (!document.hidden) audioWake(); else if ((!game || game.mode !== 'online') && !Ro.active()) A.sleepAudio(); });
// atmosfera della musica: menu e mappa, partita, tetto, finale
function moodNow() {
  if (!game) return 'menu';
  if (game.opts && game.opts.school) return 'menu';
  if (game.pal) return game.pal.grado === 5 ? 'final' : 'roof';
  if (game.tour === TOUR.length - 1 || (game.cup && Pr.state.cup.run && Pr.state.cup.run.round === 2)) return 'final';
  return 'match';
}
const matchPoint = (g) => g.score && [0, 1].some((p) => g.score[p] >= g.win - 1 && g.score[p] > g.score[1 - p]);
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
toggle('replayOpt', 'replay'); toggle('directOpt', 'direct');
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
segment('rules', 'rules', 'r'); $('rules').addEventListener('click', () => playPage());
segment('mouseMode', 'mouse', 'm');
for (const b of document.querySelectorAll('#mouseMode button')) b.addEventListener('click', () => input.setMouseMode(settings.mouse));
if (!input.canLock) document.querySelector('#mouseMode').closest('.set').hidden = true;
$('version').textContent = 'v' + VERSION;
const showBest = () => { $('bestTrain').textContent = settings.bestTrain ? 'bersagli · record ' + settings.bestTrain : 'bersagli, 60 secondi'; };
showBest();

// pagine del menu
function showMenuPage(id) {
  for (const el of document.querySelectorAll('#lobby .menu-panel')) el.hidden = el.id !== id;
  AccUi.page(id);
  if (id === 'menuOnline') { if (!lobbyW) lobbyW = watchLobby(renderRooms); }
  else if (lobbyW) { lobbyW.stop(); lobbyW = null; }
  if (id !== 'menuRoof') Roof.stopTry();
  showRoof(id === 'menuRoof'); if (id === 'menuRoof') Roof.render();
  if (id === 'menuRank') renderRank();
  if (id === 'menuTour') renderTour(); if (id === 'menuDay') Day.renderDay();
  if (id === 'menuMain') { showRank(); showTourProg(); }
  if (id === 'menuHelp') Guide.renderHelp(); if (id === 'menuSuper') renderSuper(); if (id === 'menuApp') App.renderApp(); if (id === 'menuDev') Dev.renderDev(); if (id === 'menuPlay') playPage();
  renderPage(id); if (id === 'menuMain') Guide.renderPath();
}
const tierHtml = (r) => `<i class="tier ${tierOf(r).cls}"></i>`;
function showRank() { $('rankChip').innerHTML = `${tierHtml(profile.rating)}${profile.rating}`; }
function renderRank() {
  const t = tierOf(profile.rating);
  $('rankMe').innerHTML = `${tierHtml(profile.rating)}<div><div class="big">${profile.rating}</div><small>${t.name} · ${profile.w} vinte, ${profile.l} perse · record ${profile.best || profile.rating}</small></div>`;
  if (SRV) { AccUi.renderLadder(tierHtml); return; }
  const rows = board(myName());
  $('rankList').innerHTML = rows.map((r, i) => `<div class="rank-row${r.me ? ' me' : ''}"><span class="n">${i + 1}</span><span>${tierHtml(r.rating)} ${esc(r.name)}${r.me ? ' (tu)' : ''}</span><span class="wl">${r.me ? '' : `${r.w}-${r.l} con te`}</span><span class="r">${r.rating}</span></div>`).join('')
    || '<p class="empty">Gioca una partita online per entrare in classifica.</p>';
  $('histList').innerHTML = profile.hist.slice(0, 10).map((h) => `<div class="rank-row"><span class="n">${h.won ? 'V' : 'P'}</span><span>${esc(h.op)}${h.s ? ` · ${h.s[0]}-${h.s[1]}` : ' · abbandonata'}</span><span></span><span class="r ${h.d >= 0 ? 'up' : 'down'}">${h.d >= 0 ? '+' : ''}${h.d}</span></div>`).join('')
    || '<p class="empty">Nessuna partita classificata.</p>';
}
function renderRooms({ open, live }) {
  $('openList').innerHTML = open.length ? open.map((r) => `<div class="room"><span class="who">${tierHtml(r.r | 0)} ${nameTag(String(r.name || '').slice(0, 14))}<small>${r.r | 0} · ${r.arcade ? 'Arcade' : 'Classica'}</small></span><button class="line" data-join="${esc(r.code)}">Gioca</button></div>`).join('')
    : '<p class="empty">Nessuna partita in attesa: creane una!</p>';
  live = live.filter((r) => r.names && r.names[0] && r.names[1] && r.names[1] !== '…');   // la partita sta ancora cominciando
  $('liveList').innerHTML = live.length ? live.map((r) => { const n = (r.names || []).map((x) => nameTag(String(x).slice(0, 14))); const sc = r.score || [0, 0];
    return `<div class="room"><span class="who">${n[0] || '?'} <b>${sc[0] | 0}-${sc[1] | 0}</b> ${n[1] || '?'}<small>${r.w ? '👁 ' + (r.w | 0) : ''}</small></span><button class="line" data-watch="${esc(r.code)}">Guarda</button></div>`; }).join('')
    : '<p class="empty">Nessuna partita in corso.</p>';
}
$('openList').addEventListener('click', (e) => { const b = e.target.closest('[data-join]'); if (b) join(b.dataset.join); });
$('liveList').addEventListener('click', (e) => { const b = e.target.closest('[data-watch]'); if (b) startWatch(b.dataset.watch); });
$('btnOnline').addEventListener('click', () => showMenuPage('menuOnline'));
$('btnTour').addEventListener('click', () => openMap(Pr.nextPlace()));

// ------------------------------------------------------------ carriera
const TOUR_COL = ['#9fb8ff', '#3dffa0', '#b8ff3c', '#b46bff', '#ff6a3d', '#2ef2ff', '#ff4fd8', '#8a5cff', '#ffc94d'];
function renderTour() {
  $('tourList').innerHTML = TOUR.map((t, i) => {
    const st = profile.tour[t.id] || 0, ok = Pr.unlocked(i), it = Pr.ITEMS.find((k) => k.champ === t.id);
    return `<button class="opp" data-opp="${i}" ${ok ? '' : 'disabled'}><span class="av" style="background:${TOUR_COL[i]}">${ok ? t.name[0] : '🔒'}</span>`
      + `<span><span class="nm">${t.name}<small>${t.title} · ${esc(PLACES[i].name)}</small></span><span class="ds">${ok ? t.desc : Pr.lockText(i) + '.'}${it && !st ? ' Premio: racchetta ' + it.name + '.' : ''}</span></span>`
      + `<span class="st">${'★'.repeat(st)}<i>${'★'.repeat(3 - st)}</i></span></button>`;
  }).join('');
}
function showTourProg() { $('tourProg').textContent = `${Pr.totalStars()} / ${Pr.MAX_STARS} stelle`; }
$('tourList').addEventListener('click', (e) => {
  const b = e.target.closest('[data-opp]');
  if (!b || b.disabled) return;
  startGame('cpu', { gesture: true, tour: +b.dataset.opp });
});

// ------------------------------------------------------------ super colpi, installazione, prove
function playPage() { const on = settings.rules === 'arcade'; $('btnSupers').hidden = !on; $('supersSub').textContent = Pr.superSet().map((k) => superOf(k).name).join(', '); App.checkMore(); }
initSuper({ input, game: () => game, toast: (t) => toast(t), tryOut: () => startGame('cpu', { gesture: true, tryOut: true }) });
App.initApp({ toast: (t) => toast(t), showPage: (id) => showMenuPage(id) });
Dev.initDev({ game: () => game, showPage: (id) => showMenuPage(id), film: () => playFilm(), errors: () => errs.join('\n'), resume: () => resume(), changed: () => { applyLook(); hub.refresh(); renderPage('menuMain'); } });
$('btnSupers').addEventListener('click', () => showMenuPage('menuSuper')); $('btnCredits').addEventListener('click', () => showMenuPage('menuInfo')); $('btnAccMain').addEventListener('click', () => showMenuPage('menuAccount'));

// ------------------------------------------------------------ aspetto (negozio)
const mySkin = () => Pr.equipped('skin').v;
const myAura = () => { const v = Pr.equipped('aura').v; return v === 'base' ? '' : v; };
// racchetta con cui gioca ogni campione: è quella che si vince battendolo
const champSkin = (id) => { const it = Pr.ITEMS.find((k) => k.champ === id); return it ? it.v : 'base'; };
const champAura = (i) => ['', '', '', '', 'anello', 'anello', 'scintille', 'orbita', 'serpi'][i] || '';
function applyLook() {
  renderer.setSkin(game ? game.me : 0, mySkin(), myAura(), Pr.formOf(Pr.equipped('skin').id));
  renderer.setLook({ ball: Pr.equipped('ball').v, trail: Pr.equipped('trail').v, table: Pr.equipped('table').v, joy: Pr.equipped('joy').v });
}
function toast(text) {
  const el = $('toast'); el.textContent = text; el.classList.add('show');
  clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('show'), 2600);
}
initMenu({
  hub, vetrina, showPage: (id) => showMenuPage(id), start: (o) => startGame('cpu', { gesture: true, ...o }), look: applyLook, toast, myName: () => myName(),
  syncSkin: (id) => { profile.skin = id; saveProfile(); },
  gift: (id) => AccUi.donate('', '', id), canGift: () => AccUi.canDonate(),
  toSignals: () => { leave(); if (!hub.active) openMap(); hub.select(null); hub.radar(); },
});
// campo del luogo e quartiere attorno (se la mappa è pronta)
const courtPlace = () => (game.pal ? game.roof && (game.roof.court.y !== undefined || !hub.ready) ? game.roof : (game.roof = { ...roofPlace(hub.world, game.pal), law: game.law }) : PLACES[game.court]);
// campo di una partita online: { p: luogo } o { b: palazzo, law }. Se non è
// indicato si ricava dal codice della partita, uguale per tutti.
function okCourt(c, code = '') {
  const pal = c && typeof c.b === 'string' ? palazzoById(c.b) : null;
  if (pal && pal.play) return { b: pal.id, law: c.law, dec: cleanDecor(c.dec).join(','), own: String(c.own || '').slice(0, 14), rule: c.law === '*' ? pal.law : Object.hasOwn(LAWS, c.law) ? LAWS[c.law] : null };
  if (c && Number.isInteger(c.p) && PLACES[c.p]) return { p: c.p };
  return { p: hashId(code) % PLACES.length };
}
const courtRef = (a) => (!a ? null : a.b ? { b: a.b, law: a.law || '', ...(a.dec ? { dec: a.dec, own: a.own } : {}) } : { p: a.p });
const AURAS = new Set(Pr.ITEMS.filter((i) => i.id.startsWith('aura:') && i.v !== 'base').map((i) => i.v));
// arredi: i miei se si gioca a casa mia, quelli di chi ospita se sono a casa sua
const myRoof = (live) => ({ list: live ? Roof.shown() : Pr.decorOn(), who: myName(), pal: palazzoById(Pr.state.base) });
function roofDecor() { const a = game.arena; if (a && a.dec) return { list: cleanDecor(a.dec), who: a.own, pal: palazzoById(a.b) }; return game.mode === 'cpu' && game.pal && game.pal.id === Pr.state.base ? myRoof() : null; }
function dressCourt() { renderer.setCourt(hub.world, courtPlace()); renderer.setDecor(roofDecor()); }
// pagina del tetto: dietro si vede il campo di casa, che si gira col dito
function showRoof(on) {
  const p = palazzoById(Pr.state.base), live = on && !!p && hub.ready;
  document.body.classList.toggle('roofing', live);
  if (live) { const q = roofPlace(hub.world, p); renderer.setCourt(hub.world, { ...q, law: null }); renderer.setDecor(myRoof(true)); renderer.setView(0, true); if (!renderer.show) wipe(); }
  renderer.showCourt(live);
}
Roof.initRoof({ toast: (t) => toast(t), coin: '<i class="coin"></i>', changed: () => showRoof(true), look: (d) => renderer.lookCourt(d), map: (id) => { openMap(); if (hub.active) { hub.select(null); if (id || Pr.state.base) hub.focusPalazzo(id || Pr.state.base); else hub.nextPalazzo(); } },
  night: () => startGame('cpu', { gesture: true, night: 0 }), invite: () => { audioOn(); online0 = true; Ro.openRoom('', { court: 'tetto' }); } });
{
  let gx = null; const L = $('lobby');
  L.addEventListener('pointerdown', (e) => { if (renderer.show && !e.target.closest('.menu-panel')) gx = e.clientX; });
  window.addEventListener('pointermove', (e) => { if (gx !== null && renderer.show) { const d = (e.clientX - gx) / innerWidth; renderer.show.look = undefined; renderer.show.a -= d * 3.2; renderer.show.v = -d * 40; gx = e.clientX; } });
  for (const t of ['pointerup', 'pointercancel']) window.addEventListener(t, () => { gx = null; });
}
$('btnRoof').addEventListener('click', () => showMenuPage('menuRoof'));
$('btnPal').addEventListener('click', () => { openMap(); if (hub.active) { hub.select(null); hub.nextPalazzo(); } });

$('rankChip').addEventListener('click', (e) => { e.preventDefault(); showMenuPage('menuRank'); });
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
  A.play('emote'); if (game.streamOut) game.streamOut({ t: 'emo', p, k });   // la vede anche chi guarda
}
let lastEmote = 0;
function sendEmote(k) {
  if (game && game.mode === 'watch') { if (game.room) Ro.cheer(k); return; }
  if (!game || game.mode === 'training' || performance.now() - lastEmote < 1000) return;
  lastEmote = performance.now();
  showEmote(game.me, k);
  if (link) link.send({ t: 'emo', k });
}
$('btnEmote').addEventListener('click', () => { $('emoteList').hidden = !$('emoteList').hidden; });
for (const b of document.querySelectorAll('#emoteList button')) b.addEventListener('click', () => { sendEmote(+b.dataset.e); $('emoteList').hidden = true; });

function cpuReact(k, delay = 600) {
  if (!game || game.mode !== 'cpu' || Math.random() > 0.45) return;
  setTimeout(() => game && showEmote(game.other, k), delay);
}

const TRAIN_HINT = { allenamento: 'Rispondi e colpisci i bersagli', bersagli: 'Colpisci i bersagli: quelli di fila valgono di più', angoli: 'Bersagli piccoli, vicino ai bordi', corsie: 'Manda la palla nella corsia accesa',
  banchi: 'Accendi tutti i banchi: taglio per i vicini, topspin per i lontani', arco: 'Accendi tutto il semicerchio', precisione: 'Più vicino al centro, più punti', smash: 'Palla alta: spingi forte in avanti', muro: 'La palla torna sempre: tienila in gioco', treno: 'Ogni palla arriva un po\' prima', giro: 'Colpisci i bicchieri finché sono pieni' };
const hooks = {
  step: (k, skip) => { A.play('milestone'); if (STEPS[k]) banner(skip ? 'Ci torni dopo' : 'Ottimo', STEPS[k].title, 1.6); Guide.coach(game); },
  wrong: (t) => Guide.coach(game, t), emote: (p, k) => showEmote(p, k),
  state: () => { if (game && game.mode === 'watch') { setNames(game.names[0], game.names[1]); updateScore(); } },
  sound: (t, v, d) => { A.play(t, v, d); rec.event(t, v, d); },
  fx: (t, d) => {
    // per le imprese: colpo più veloce senza SUPER e colpi perfetti di fila
    if (t === 'hit' && game && d.p === game.me && !d.serve) { if (!d.special) game.kmh = Math.max(game.kmh || 0, d.sp * 3.6); game.perfNow = false; setTimeout((g) => { if (g !== game) return; g.perfRow = g.perfNow ? g.perfRow + 1 : 0; g.perfBest = Math.max(g.perfBest, g.perfRow); }, 0, game); }
    renderer.fx(t, d);
  },
  label: (text, p) => {
    lastLabel = { text, p };
    if (game && p === game.me && text === 'PERFETTO!') game.perfNow = true;
    if (game && p === game.me && (text === 'Tiro a giro' || text === 'Effetto laterale' || text === 'Taglio laterale')) game.spins = (game.spins || 0) + 1;
    if (text === 'PERFETTO!' && game && p === game.me) { A.play('target', 0.7); renderer.fx('perfect', { p }); }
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
    A.setMusicIntensity(game.mode === 'training' ? 0.38 + clamp(n, 0, 12) / 12 * 0.4 : 0.42 + clamp((n - 2) / 12, 0, 1) * 0.58);
    if (n > 1) A.rallyNote(n - 2, game.ball.x, 1);
    if (n >= 10 && n % 10 === 0 && game.mode !== 'training') { banner(`Scambio da ${n}!`, '', 1.1, 'gold'); A.play('milestone'); }
  },
  count: (n) => {
    if (n > 0) { banner(String(n), '', 0.8, 'count'); A.play('count'); } else { banner('Via!', '', 0.7, 'count'); A.play('go'); }
  },
  charged: (p) => {
    if (p !== game.me) return;
    A.play('charged');
    if (game.energy[p] >= 2) hint('Hai due cariche: usane una'); else banner('SUPER carico!', input.mode === 'touch' ? 'Tocca una delle tre caselle' : 'Premi Q, E o R', 1.3, 'gold');
  },
  armed: (p, k) => { if (p === game.me) { A.play(k ? 'charged' : 'aim'); hint(k ? `${superOf(k) ? superOf(k).name : 'Super'}: parte ${game.phase === 'serve' && game.server === p ? 'con questa battuta' : 'al prossimo colpo'}` : ''); prevAim = null; } },
  target: (d) => {
    renderer.fx('target', d);
    if (d.school) { Guide.coach(game); A.play('target', 0.7); floatText(d.n > 0 ? `Bene! Ancora ${d.n}` : 'Perfetto', d.x, 0.15, d.z, 'pts'); return; }
    if (d.quiet) { if (d.combo % 5 === 0) { A.play('milestone'); floatText(String(d.combo), d.x, 0.2, d.z, 'pts gold'); } return; }
    if (d.life) { A.play('lost'); banner(game.tr.left > 1 ? `${game.tr.left - 1} ${game.tr.left === 2 ? 'vita' : 'vite'}` : 'Ultimo errore', '', 0.8); return; }
    if (d.full) { A.play('milestone'); banner('Tutti accesi!', '+500', 1.1, 'gold'); return; }
    if (d.kmh !== undefined) { floatText(d.pts ? `${d.kmh} km/h` : 'Troppo piano', d.x, 0.15, d.z, d.gold ? 'pts gold' : d.pts ? 'pts' : 'pts miss'); if (d.pts) A.play('target'); return; }
    if (d.pts >= 100) { A.play('target'); floatText(`+${d.pts}${d.combo > 1 ? '  ×' + Math.min(d.combo, 5) : ''}`, d.x, 0.15, d.z, d.gold ? 'pts gold' : 'pts'); }
    else if (d.pts > 10) { A.play('target', 0.6); floatText('+' + d.pts, d.x, 0.1, d.z, 'pts'); }
    else if (d.pts > 0) floatText('+' + d.pts, d.x, 0.1, d.z, 'pts dim');
    else if (d.x !== undefined) floatText('Mancata', game.ball.x, 0.2, game.ball.z, 'pts miss');
  },
  point: (w, reason) => {
    if (game.mode === 'watch') { banner(`Punto per ${game.names[w]}`, reason); A.play('point'); updateScore(); return; }
    const mine = w === game.me;
    if (game.mode === 'online' && !game.ref && game.ranked && game.rankStarted && begun()) startRanked(opInfo);   // da qui in poi andarsene vale una sconfitta
    game.low = Math.max(game.low || 0, game.score[1 - game.me] - game.score[game.me]);
    banner(mine ? 'Punto per te!' : `Punto per ${opLabel()}`, reason);
    A.play(mine ? 'point' : 'lost');
    saveResume();
    hint('');
    updateScore();
    if (!mine && game.mode === 'cpu') Guide.tip(reason);
    // replay dei punti spettacolari (solo contro il computer)
    const special = lastLabel && SPECIAL.has(lastLabel.text) && lastLabel.p === w;
    if (game.mode === 'cpu' && settings.replay && (game.rallyHits >= 8 || special) && rec.t > 0.8) replayAt = 0.7;
    if (game.mode === 'cpu') {
      if (!mine && special) cpuReact(1);
      else if (mine && game.rallyHits >= 10) cpuReact(2);
    }
  },
  served: () => { hint(''); rec.start(); A.setMusicIntensity(matchPoint(game) ? 0.58 : 0.42); },
  serve: (server) => {
    updateScore();
    if (!game) return;
    rec.stop();
    $('rally').classList.remove('show');
    renderer.heat = 0;
    A.setMusicIntensity(game.mode === 'training' ? 0.4 : 0.22); A.setTense(game.mode !== 'training' && matchPoint(game));
    if (game.mode === 'training') { hint(TRAIN_HINT[game.type] || ''); Guide.coach(game, $('coach').className === 'note' ? $('coachP').textContent : ''); return; }
    if (game.mode === 'watch') hint(`Serve ${game.names[server]}`);
    else if (server === game.me) hint(input.mode === 'touch' ? 'Tocca: servizio base · Levetta: con effetto'
      : 'Tieni premuto, trascina per l\'effetto, rilascia per servire');
    else hint('');                                        // chi serve si vede già dal segno accanto al nome
  },
  over: (w) => {
    hint('');
    A.setMusicIntensity(0.12); A.setTense(false);
    input.unlock();
    document.body.classList.remove('playing');
    if (game.mode === 'training') return trainingOver();
    if (game.room) { roomOver(w); return; }
    if (game.mode === 'watch') {
      $('endTitle').textContent = `Vince ${game.names[w]}`;
      $('endText').textContent = `${game.score[0]} - ${game.score[1]}`;
      setStats(''); $('endNote').textContent = 'Se giocano la rivincita la vedrai qui.';
      $('btnAgain').hidden = true; $('end').hidden = false;
      return;
    }
    const mine = w === game.me;
    $('endTitle').textContent = mine ? 'Hai vinto!' : 'Hai perso';
    $('endText').textContent = `${game.score[game.me]} - ${game.score[1 - game.me]}`;
    setStats(statsHtml(game));
    $('endNote').innerHTML = game.mode === 'online' && game.ranked ? rankNote(rankResult(mine)) : '';
    $('btnShare').hidden = true; showRewards(null); whoButton();
    $('btnAgain').textContent = 'Rivincita'; $('btnAgain').hidden = false; $('btnAgain').disabled = false;
    if (game.mode === 'cpu') {
      const st = game.stats[game.me], base = { won: mine, lvl: game.lvl, stats: st, longest: game.longest, spins: game.spins || 0,
        back: game.low || 0, perfRow: game.perfBest || 0, kmh: game.kmh || 0, opp: game.score[1 - game.me], win: game.win, arcade: game.arcade };
      if (game.night) nightOver(mine, base);
      else if (game.pal) palOver(mine, base);
      else if (game.cup) cupOver(mine, base);
      else if (game.tour >= 0) {
        const t = TOUR[game.tour], was = profile.tour[t.id] || 0;
        if (mine) {
          const r = tourWin(t.id, game.score[1 - game.me]);
          const it = Pr.ITEMS.find((k) => k.champ === t.id), nx = PLACES[game.tour + 1];
          $('endNote').innerHTML = `<div class="end-rank">${stars(r.stars)}<span>${r.first && it ? 'Racchetta vinta: ' + it.name : r.stars < 3 ? 'Per 3 stelle: al massimo 5 punti subiti' : 'Vittoria perfetta'}</span></div>`
            + (r.first && nx ? `<div class="end-rank">Sbloccato: <b>${esc(nx.name)}</b></div>` : r.first ? '<div class="end-rank"><b>Hai battuto tutti i campioni della Serpentara.</b></div>' : '');
          showRewards(Pr.matchDone({ ...base, champ: t.id, starGain: Math.max(0, r.stars - was), firstWin: r.first }));
          fromMap = r.first && nx ? game.tour + 1 : game.tour;
        } else { $('endNote').textContent = `${t.name} ha vinto questa. Puoi riprovare subito.`; showRewards(Pr.matchDone(base)); }
        showTourProg();
      } else showRewards(Pr.matchDone(base));
    }
    if (game.mode === 'online') { clearResume(); showRewards(onlineRewards(mine, 'rank')); }
    App.endTip(Pr.state.tot.games);
    $('end').hidden = false;
    A.play(mine ? 'win' : 'lose');
    presentLater();
    cpuReact(3, 900);
  },
};

// gli sblocchi arrivano un attimo dopo il risultato
// dopo una partita con qualcuno: amicizia, blocco, segnalazione
function whoButton() { const b = $('btnWho'), on = !!game && !!game.ref && !game.room && !!opInfo.pid; b.hidden = !on; if (on) { b.textContent = `${opName} ⋯`; b.setAttribute('aria-label', `Amicizia, blocco e segnalazione: ${opName}`); b.onclick = () => AccUi.person(opInfo.pid, opName); } }
function presentLater() { const g = game; setTimeout(() => { if (game === g && !$('end').hidden) presentNew(); }, 1300); }
function setStats(html) { $('endStats').innerHTML = html; $('endMore').hidden = !html; $('endMore').open = innerHeight > 760 && !!html; }
function statsHtml(g) {
  const me = g.me, op = 1 - me, a = g.stats[me], b = g.stats[op];
  const rows = [['Vincenti', 'winners'], ['Errori', 'errors'], ['Ace', 'aces'], ['Schiacciate', 'smashes'], ['Colpi perfetti', 'perfects']];
  if (g.arcade) rows.push(['Super colpi', 'supers']);
  rows.push(['Velocità max', 'top']);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const cell = (s, k) => (k === 'top' ? Math.round(s[k]) + '<small> km/h</small>' : s[k]);
  return `<table><tr><th></th><th>${esc(myName())}</th><th>${esc(g.mode === 'cpu' ? ($('name1').textContent || 'Avversario') : opName)}</th></tr>` +
    rows.map(([t, k]) => `<tr><td>${t}</td><td>${cell(a, k)}</td><td>${cell(b, k)}</td></tr>`).join('') +
    `</table><p class="note">Scambio più lungo: <b>${g.longest}</b> colpi</p>`;
}

// serata sul tetto: chi vince resta e aspetta il prossimo ospite
function nightOver(mine, base) {
  const N = game.night, r = {}, d = Pr.nightDone(N.k, mine, r), m = Pr.matchDone({ ...base, short: true });
  mergeRewards(r, m);
  $('endTitle').textContent = mine ? 'Avanti il prossimo' : d.n ? 'Serata finita' : 'Per stavolta niente';
  $('endNote').innerHTML = mine ? `${d.n === 1 ? 'Un ospite battuto' : d.n + ' ospiti battuti'}.${d.record && d.n > 1 ? ' <b class="v">È il tuo record.</b>' : ''}` : `${d.n === 0 ? 'Il primo ospite ha vinto lui.' : d.n === 1 ? 'Hai battuto un ospite.' : `Hai battuto ${d.n} ospiti di fila.`} Record: <b>${Pr.state.dif.best}</b>.`;
  $('btnAgain').textContent = mine ? `Ospite ${d.n + 1}` : 'Un\'altra serata'; game.toNight = mine ? { night: d.n, met: N.met } : { night: 0 };
  if (mine && d.record && d.n % 5 === 0) renderer.joy('coppa');
  showRewards(r);
}
function mergeRewards(r, m) {
  for (const k of ['xp', 'tokens']) r[k] = (r[k] || 0) + (m[k] || 0);
  r.level = m.level || r.level; r.opens = m.opens || r.opens; r.form = m.form; r.signals = m.signals; r.feats = [...(r.feats || []), ...(m.feats || [])]; r.missions = [...(r.missions || []), ...(m.missions || [])];
  r.meds = [...(r.meds || []), ...(m.meds || [])]; if (!r.meds.length) delete r.meds; if (!r.feats.length) delete r.feats; if (!r.missions.length) delete r.missions;
}

// partita sul tetto di un palazzo
function palOver(mine, base) {
  const p = game.pal, r = {}, d = Pr.palDone(p.id, mine, base.opp, r), m = Pr.matchDone({ ...base, short: true });
  mergeRewards(r, m);
  $('endTitle').textContent = !mine ? 'Per stavolta niente' : d.first ? 'Palazzo conquistato!' : 'Hai vinto!';
  const next = Pr.palOpen().length;
  $('endNote').innerHTML = mine ? `<div class="end-rank">${stars(d.stars)}<span>${esc(p.name)}</span></div>${d.street ? `<div class="end-rank"><b class="v">${esc(d.street)} è tutta tua: +${d.streetTok} gettoni</b></div>` : ''}<div class="small-t">${Pr.palCount()} palazzi su ${PLAY.length}${next ? ` · ${next} attaccabili` : ''}</div>`
    : `${esc(p.name)}. ${p.law ? 'Occhio alla regola: ' + esc(p.law.name.toLowerCase()) + '.' : 'Riprova quando vuoi.'}`;
  if (mine && d.first) renderer.joy('coppa');
  $('btnAgain').textContent = mine ? 'Torna alla mappa' : 'Riprova'; game.toPal = mine;
  showRewards(r);
}

// turno di torneo finito: vinto si va avanti, perso si esce
function cupOver(mine, base) {
  const run = Pr.state.cup.run, name = run ? Pr.ROUNDS[run.round] : '';
  const c = Pr.cupDone(mine, base.opp), r = Pr.matchDone({ ...base, short: true });
  r.xp += c.xp || 0; r.tokens += c.tokens || 0; r.level = r.level || c.level; if (c.feats) r.feats = [...(r.feats || []), ...c.feats];
  $('endTitle').textContent = c.cup ? 'La coppa è tua!' : mine ? `${name} vinti!`.replace('Semifinale vinti', 'Semifinale vinta') : 'Fuori dal torneo';
  $('endNote').textContent = c.cup ? 'Hai vinto il Torneo del quartiere, al Semicerchio.' : mine ? `Prossimo turno: ${Pr.ROUNDS[Pr.state.cup.run.round].toLowerCase()}.` : `Ti sei fermato ${name === 'Quarti' ? 'ai quarti' : 'in ' + name.toLowerCase()}. Puoi iscriverti di nuovo quando vuoi.`;
  if (c.cup) renderer.joy('coppa');
  $('btnAgain').textContent = 'Tabellone';
  game.toCup = true;
  showRewards(r);
}

// allenamento, sfida di un luogo, sfida del giorno o sfida via link
function trainingOver() {
  if (game.room) { raceOver(); return; }
  const tr = game.tr, c = game.challenge, duel = game.duel;
  $('btnShare').hidden = c < 0; setStats(''); $('endNote').innerHTML = ''; showRewards(null);
  $('btnAgain').textContent = 'Riprova'; $('btnAgain').hidden = false; $('btnAgain').disabled = false;
  $('endText').textContent = String(tr.score);
  if (game.type === 'scuola') {
    const first = !Pr.state.seen.school, r = {};
    if (first) { Pr.state.seen.school = 1; Pr.reward(r, 40, 30, 1); }
    $('endTitle').textContent = 'Sei pronto!'; $('endText').textContent = 'I colpi li sai';
    Guide.coach(null); $('endNote').textContent = Pr.palCount() ? `Adesso ${TOUR[0].name} ti aspetta al campo di Sant'Ugo.` : 'Adesso scegli casa tua: il primo palazzo è gratis.';
    $('btnAgain').textContent = 'Vai alla mappa'; game.toMap = true;
    showRewards(first ? r : null); $('end').hidden = false; A.play('win'); return;
  }
  let good;
  if (c < 0) {
    good = tr.score > settings.bestTrain;
    if (good) { settings.bestTrain = tr.score; save(); showBest(); }
    $('endTitle').textContent = good ? 'Nuovo record!' : 'Tempo scaduto';
    $('endNote').innerHTML = `Bersagli colpiti: <b>${tr.hits}</b> su ${tr.shots} palle<br>Record: <b>${settings.bestTrain}</b>`;
    const r = Pr.bump('target', tr.hits, {}); Pr.save(); if (r.missions) showRewards(r);
  } else {
    const P = PLACES[c], r = game.daily ? Pr.dailyDone(tr.score, tr.hits, game.daily) : Pr.challengeDone(c, tr.score, tr.hits), th = P.game.stars.find((s) => tr.score < s);
    good = r.record;
    $('endTitle').textContent = duel ? (tr.score > duel.score ? `Hai battuto ${duel.name}!` : tr.score === duel.score ? 'Pareggio!' : `Vince ${duel.name}`) : r.record && r.stars ? 'Nuovo record!' : r.stars ? 'Ben fatto' : P.game.name;
    if (duel) good = tr.score > duel.score;
    $('endNote').innerHTML = `${esc(P.game.name)} · ${esc(game.daily ? 'sfida del giorno' : P.name)}${duel ? `<br>${esc(duel.name)}: <b>${duel.score}</b>` : ''}`
      + `<div class="end-rank">${stars(r.stars)}<span>${th ? `Prossima stella a ${th}` : 'Tre stelle!'}</span></div>`;
    if (game.daily) { const l = document.createElement('div'); l.className = 'dayline'; $('endNote').append(l); Day.finished(game, game.daily, l); }
    showRewards(r);
    showTourProg();
  }
  $('end').hidden = false;
  A.play(good ? 'win' : 'point');
  presentLater();
}

function updateScore() {
  if (!game) { renderer.setScore(null); return; }
  const me = game.me, op = 1 - me;
  if (game.mode === 'training') {
    const unit = COUNTER[game.tr.unit];
    $('name0').textContent = 'Punti'; $('name1').textContent = unit;
    $('srv0').classList.remove('on'); $('srv1').classList.remove('on');
    renderer.setScore({ names: ['Punti', unit], score: [game.tr.score, game.counter], server: -1 });
    return;
  }
  setHtml('pts0', String(game.score[me]));
  setHtml('pts1', String(game.score[op]));
  const srv = game.phase === 'over' ? -1 : game.server;
  setNames(undefined, $('name1').textContent);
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
  const mine = game && game.phase === 'serve' && game.server === game.me && !game.paused && game.cd <= 0 && game.mode !== 'watch';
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
    const s0 = Math.hypot(st.x, st.y) < 0.12 ? null : st, k = game.armed[game.me], sv = k ? superServe(pad, s0, game.me, k) : humanServe(pad, s0, game.me);
    const path = tracePath(makeServe(pad, game.me, sv.o), 2, 0.18);
    renderer.setPreview(path, aimColor(st));
    const label = sv.label || 'Servizio base';
    if (label !== lastAimLabel && input.aim) A.play('aim');
    lastAimLabel = label;
    setHtml('aimLabel', label);
    prevAim = { x: st.x, y: st.y, px: pad.x };
  }
}

function updateHud(dt) {
  updateServeUi();
  updateSuper(game);
  // mirino: dove la racchetta incontrerà la palla e dove la manderebbe adesso
  renderer.setShotPreview(settings.aim && game.mode !== 'watch' && game.phase === 'rally' && !game.paused ? game.shotPreview(game.me, input.swing()) : null);
  if (game.mode === 'training') {
    setHtml('pts0', String(game.tr.score));
    setHtml('pts1', String(game.counter));
    $('pts1').classList.toggle('low', game.tr.unit === 'time' ? game.tr.time < 10 : game.tr.unit !== 'steps' && game.tr.left <= 1);
  }
  if (link) game.p2p = link.kind === 'p2p';
  if (game.ref) { if (game.hold && !game.rdyMe && link && link.connected && $('pause').hidden) { game.rdyMe = true; link.send({ t: 'rdy' }); } if (game.hold) hint(game.rdyMe ? `Aspetto che ${opName} sia pronto` : ''); } else
  // si comincia quando sono pronti tutti e due (chi usa il mouse deve cliccare)
  if (game.hold) {
    if (!game.rdyMe && link && $('pause').hidden) { game.rdyMe = true; link.send({ t: 'rdy' }); }
    if ((game.rdyMe && game.rdyOp) || performance.now() - game.holdT > 20000) { game.hold = false; hint(''); hooks.serve(game.server); }
    else if (game.rdyMe) hint(`Aspetto che ${opName} sia pronto`);
  }
  if (game.until && game.phase !== 'over') { const s = Math.ceil((game.until - performance.now()) / 1000); if (s <= 0) { game.finish(); return; } if (s <= 15) hint(`Si chiude tra ${s}`); }
  if (game.room && game.mode === 'training' && Ro.current()) Ro.current().progress(game.room, game.tr.score, false);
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
    setHtml('conn', silence > 2500 ? '<i class="dot bad"></i>Connessione instabile…'
      : `<i class="dot ${ms < 90 ? 'good' : ms < 170 ? 'ok' : 'bad'}"></i>${ms} ms · ${link.kind === 'p2p' ? 'diretto' : 'via server'}`);
    if (game.ref) {
      // chi manca lo dice il server; se manca il server, il problema è la mia rete
      const now = performance.now(); if (link.connected) game.downT = 0; else if (!game.downT) game.downT = now;
      const mine = game.downT && now - game.downT > 1500, off = !mine && game.goneT; setHidden('netWait', !(mine || off));
      if (mine) setHtml('netWaitText', 'Connessione persa: mi ricollego…'); else if (off) setHtml('netWaitText', `Aspetto che ${esc(opName)} rientri… ${Math.max(0, Math.ceil((game.goneT - now) / 1000))} s`);
      const slow = 30 - (game.quietT || 0); if (game.phase === 'serve' && !game.hold && !game.goneT && slow < 10 && slow > 0 && game.cd <= 0) hint(game.server === game.me ? `Servi entro ${Math.ceil(slow)} secondi` : ''); else if (game.slowOn) hint('');
      game.slowOn = game.phase === 'serve' && slow < 10;
    } else
    // nessun messaggio da 3 secondi: l'avversario ha perso la rete o ha
    // ricaricato la pagina. Lo si aspetta fino a un minuto.
    if (silence > 3000) {
      if (!waitingPeer) { waitingPeer = true; link.seekHost(); }
      setHidden('netWait', false);
      const left = Math.max(0, Math.ceil(60 - silence / 1000));
      // senza nessuna connessione il problema è la mia rete, non l'avversario
      setHtml('netWaitText', link.connected ? `Attendo che ${esc(opName)} rientri… ${left} s` : `Connessione persa: mi ricollego… ${left} s`);
    } else if (waitingPeer) { waitingPeer = false; setHidden('netWait', true); }
    if (!game.ref && silence > 60000 && !game.room) { if (link.connected) opponentLeft(); else connectionLost(); }
  } else setHtml('conn', '');
}
const htmlCache = {};
function setHtml(id, h) { if (htmlCache[id] !== h) { htmlCache[id] = h; $(id).innerHTML = h; } }
function setHidden(id, v) { const el = $(id); if (el.hidden !== v) el.hidden = v; }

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
  $('replayTag').hidden = false; $('superBar').hidden = true;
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
// Il primo fotogramma di un campo prepara grafica e shader e può durare un
// attimo: si copre con una dissolvenza e intanto il tempo di gioco sta fermo.
let hold = 0;
function wipe() { A.prefill(); $('wipe').className = 'on'; hold = 4; }
function startGame(mode, opts = {}) {
  audioOn(); if (mode !== 'online') stopSeek();
  if (!opts.again) wipe();
  stopWatching();
  const me = opts.me || 0;
  const arcade = mode === 'online' ? (opts.arcade ?? settings.rules === 'arcade') : settings.rules === 'arcade' || !!opts.tryOut;
  const send = link ? (m) => link.send(m) : null;
  const cup = !!opts.cup && Pr.state.cup.run, tour = cup ? Pr.cupOpponent() : opts.tour;
  // online il campo è deciso prima: un luogo, oppure un tetto con la sua regola
  const on = mode === 'online' ? okCourt(opts.court, link ? link.code : '') : null;
  const night = mode === 'cpu' && opts.night >= 0, guest = night ? Roof.guestAt(opts.night, opts.met) : null; if (night) opts = { ...opts, palazzo: Pr.state.base };
  const pal = opts.palazzo ? palazzoById(opts.palazzo) : on && on.b ? palazzoById(on.b) : null, law = on ? on.rule : night ? LAWS[Pr.state.roofLaw] || null : pal ? pal.law : null, foe = guest ? { ...guest.p, cpu: { ...guest.p.cpu, base: guest.base, style: guest.style, win: 3 } } : pal;
  setEnv(law ? law.env : null);
  const opp = tour !== undefined ? TOUR[tour] : null;
  const day = opts.daily ? Pr.daily() : null, duel = opts.duel || null, ch = day ? day.i : duel ? duel.i : opts.challenge ?? -1;
  game = mode === 'training' ? new Training({ me, hooks, game: opts.school ? 'scuola' : ch >= 0 ? PLACES[ch].game.type : 'allenamento', seed: day ? day.seed : duel ? duel.seed : opts.seed })
    : new Game({ mode, me, level: foe ? foe.cpu.base : opp ? opp.base : opts.tryOut ? 'facile' : settings.level, style: foe ? foe.cpu.style : opp ? opp.style : null, send, hooks, arcade: arcade && !cup && (!pal || !!on), win: opts.win || (on ? 11 : foe ? foe.cpu.win : cup ? 7 : 11) });
  game.night = night ? { k: opts.night, p: guest.p, met: [...(opts.met || []), guest.p.id] } : null; if (night && opts.night % 2) game.reset(1);
  // nella rivincita serve per primo l'altro
  if (opts.again && mode === 'cpu' && !night) { opts.turn = opts.turn ? 0 : 1; if (opts.turn) game.reset(1); }
  game.lvl = foe ? foe.cpu.base : opp ? opp.base : settings.level; game.pal = pal; game.law = law; game.room = opts.room || 0; game.arena = on;
  if (game.room && mode === 'training') game.until = performance.now() + 100000;   // in gara nessuno deve aspettare troppo
  if (opts.s0) game.score = opts.s0.slice();
  if (mode === 'online') Pr.state.seen.online = 1;
  if (mode === 'online') { game.ref = !!link.srv; if (!opts.room) On.hub.busy('partita'); game.hold = !opts.resume; game.holdT = performance.now(); game.rdyMe = game.rdyOp = false; }
  game.low = 0; game.perfRow = game.perfBest = 0; game.kmh = 0;
  game.tour = opp && !cup ? tour : -1; game.cup = !!cup;
  if (opts.tryOut) { game.tryOut = game.free = true; game.energy[me] = 2; } Dev.apply(game);
  game.challenge = ch; game.daily = day ? day.key : ''; game.duel = duel; game.opts = opts;
  game.court = on ? (on.p === undefined ? 0 : on.p) : opts.school ? 0 : cup ? Pr.cupCourt() : opp ? tour : ch >= 0 ? ch : courtIndex();
  showRoof(false); dressCourt();
  if (!reduceMotion && !opts.again) { renderer.startIntro(); if (game.tr && renderer.intro) game.tr.feedT = 3; }
  game.ranked = !!opts.ranked; game.code = link ? link.code : '';
  waitingPeer = false; setHidden('netWait', true); setHidden('watchers', true);
  if (opts.resume) {
    // rientro: si riparte dal punteggio salvato (l'altro poi conferma con "sync")
    const r = opts.resume;
    game.score = r.score.slice(); game.first = r.first | 0; game.gameNo = r.gameNo | 0;
    game.cd = 0; game.resumed = true; game.rankStarted = true;
    game.startServe();
  }
  if (mode === 'online' && link && link.role === 'host') game.streamOut = (o) => link && link.stream(o);
  input.reset(me);
  input.enabled = true;
  renderer.tv = false;
  document.body.classList.remove('watching');
  renderer.setView(me);
  applyLook();
  if (foe && mode === 'cpu') renderer.setSkin(1 - me, foe.zona === 'S1' ? 's1' : 's2', foe.grado === 5 ? 'fiamme' : foe.grado === 4 ? 'scintille' : foe.grado === 3 ? 'anello' : '', Math.min(3, Math.ceil(foe.grado / 2)));
  else renderer.setSkin(1 - me, mode === 'cpu' && opp ? champSkin(opp.id) : '#ff3dcb', mode === 'cpu' && opp ? champAura(tour) : '', mode === 'cpu' && opp ? (tour < 2 ? 1 : tour < 5 ? 2 : 3) : 2);
  $('name0').textContent = myName();
  $('name1').textContent = mode === 'cpu' ? (night ? `Ospite ${opts.night + 1}` : pal ? pal.cpu.name + (pal.gem ? '' : ' ' + GRADES[pal.grado]) : opp ? opp.name : sparring(settings.level)) : mode === 'training' ? COUNTER[game.tr.unit] : opName;
  const pl = courtPlace();
  setHtml('placeTag', `<b>${esc(pl.name)}</b><small>${pal ? `sul tetto, ${pal.piani}° piano${law ? ' · ' + esc(law.name) : ''}` : cup ? 'Torneo · ' + Pr.ROUNDS[Pr.state.cup.run.round] : opts.school ? 'Primi passi' : ch >= 0 ? esc(pl.game.name) + (day ? ' · sfida del giorno' : '') : pl.zona === 'S1' ? 'Serpentara 1' : pl.zona === 'S2' ? 'Serpentara 2' : 'Confine ovest'}</small>`);
  $('placeTag').classList.remove('show'); void $('placeTag').offsetWidth; $('placeTag').classList.add('show');
  if (on) { if (law) banner(law.name, law.text, 2.8); }
  else if (night) banner(`Ospite ${opts.night + 1}`, `${foe.cpu.name}, sale da ${foe.name}. Si vince a 3.${law ? ' ' + law.name + '.' : ''}`, 2.8);
  else if (pal) banner(pal.law ? pal.law.name : `Grado ${GRADES[pal.grado]}`, pal.law ? pal.law.text : pal.cpu.desc, 2.8);
  else if (opp) banner(`${opp.name} · ${opp.title}`, opp.desc, 2.6);
  prevAim = null; lastLabel = null; replay = null; replayAt = 0; readyMe = readyOp = -1;
  $('lobby').hidden = true; $('end').hidden = true; $('pause').hidden = true;
  $('hud').hidden = false;
  $('hud').classList.toggle('training', mode === 'training');
  $('emoteBar').hidden = mode !== 'online';
  $('emoteList').hidden = true; Guide.coach(game);
  $('pts1').classList.remove('low');
  document.body.classList.add('playing');
  A.setMood(moodNow()); A.setMusicIntensity(0.22);
  updateScore();
  hooks.serve(game.server);
  if (mode === 'online') {
    link.send({ t: 'hi', name: myName(), arcade: game.arcade, v: VERSION, pid: profile.pid, r: profile.rating, ranked: game.ranked, resume: !!opts.resume, skin: mySkin(), aura: myAura(), form: Pr.formOf(Pr.equipped('skin').id) });
    saveResume();
    const q = msgQueue; msgQueue = [];
    q.forEach(([m, s]) => onLinkMessage(m, s)); if (link && link.srv) link.start();
  }
  if (opts.gesture) lockOrAsk();
  else if (input.mode === 'mouse' && !input.absMouse) showPause('Pronto?', 'Clicca su Riprendi per iniziare: il cursore verrà nascosto.');
}

// Il blocco del mouse richiede un clic appena fatto: dopo l'attesa della
// connessione online (o la rivincita accettata dall'altro) non c'è più,
// quindi si chiede di cliccare "Riprendi" invece di mostrare un errore.
function lockOrAsk() {
  if (input.mode !== 'mouse' || input.absMouse) return;
  if (!navigator.userActivation || navigator.userActivation.isActive) input.lock();
  else showPause('Pronto?', 'Clicca su Riprendi per iniziare: il cursore verrà nascosto.');
}

// Abbandona solo la partita in corso (la stanza resta aperta)
function dropMatch() {
  roomTok = null; if (hosting) { hosting.link.close(); hosting = null; }
  if (game && game.room) leave(true);
}

function leave(toRoom) {
  // chi esce da una partita della stanza esce dalla stanza; chi guardava torna alla stanza
  if (toRoom !== true && game && game.room) { if (game.mode === 'watch') toRoom = true; else { Ro.leaveRoom(); return; } }
  // uscire da una classificata a metà vale come sconfitta
  if (game && game.mode === 'online' && !game.ref && game.ranked && game.rankStarted && game.phase !== 'over' && begun()) rankResult(false);
  clearResume();
  stopWatching();
  clearInterval(netTimer); netTimer = null;
  setHidden('netWait', true); setHidden('watchers', true);
  if (link) { link.close(); link = null; }
  const was = game; game = null; if (!Ro.active()) On.hub.busy(''); if (was && was.ref) { Acc.refresh().catch(() => {}); Acc.later(1500); } AccUi.free();
  replay = null; renderer.cine = false; $('replayTag').hidden = true;
  input.enabled = false;
  input.unlock();
  renderer.setPreview(null); prevAim = null;
  renderer.heat = 0;
  $('aimPad').classList.remove('show');
  updateScore();
  document.body.classList.remove('playing');
  $('hud').hidden = true; $('pause').hidden = true; $('end').hidden = true; Guide.coach(null);
  const wasOnline = online0; online0 = false; const roof = !!was && !!was.night; $('raceBoard').hidden = true;
  $('lobby').hidden = false; showMenuPage(toRoom === true ? 'menuRoom' : wasOnline ? 'menuOnline' : roof ? 'menuRoof' : 'menuMain');
  A.setMood('menu'); A.setTense(false);
  resetOnlineUi();
  setEnv(null); if (toRoom === true) return;
  // dopo una sfida della mappa si torna sulla mappa
  presentNew();
  const pb = fromPal; fromPal = ''; if (pb && hub.ready) { openMap(); hub.focusPalazzo(pb); return; }
  const back = fromMap; fromMap = -1;
  if (back >= 0 && hub.ready) openMap(back);
}

function opponentLeft() {
  if (!game || game.mode !== 'online') return;
  if (game.phase === 'over' && !game.room) { awayNote(''); $('btnAgain').hidden = true; $('endNote').insertAdjacentHTML('beforeend', `<div class="end-rank">${esc(opName)} è uscito.</div>`); clearResume(); if (link) { link.close(); link = null; } return; }
  if (game.room) { if (game.phase !== 'over') { Ro.current().report(game.room, Ro.current().id, game.score); banner(`${opName} è uscito`, 'La partita va a te', 1.6); } return; }
  const ranked = !game.ref && game.ranked && game.rankStarted && game.phase !== 'over' && begun();
  clearResume();
  clearInterval(netTimer); netTimer = null;
  setHidden('netWait', true);
  if (link) { link.close(); link = null; }
  input.unlock();
  document.body.classList.remove('playing');
  $('endTitle').textContent = `${opName} si è disconnesso`;
  $('endText').textContent = `${game.score[game.me]} - ${game.score[1 - game.me]}`;
  setStats('');
  $('endNote').innerHTML = ranked ? rankNote(rankResult(true)) : '';
  $('btnAgain').hidden = true;
  $('end').hidden = false;
  game.paused = true;
  game.mode = 'ended';
}

// La mia rete non è tornata entro un minuto: la partita finisce (senza
// vittoria: in classificata resta la sconfitta prenotata).
function connectionLost() {
  if (!game || game.mode !== 'online') return;
  if (game.room) { dropMatch(); return; }
  clearResume();
  clearInterval(netTimer); netTimer = null;
  setHidden('netWait', true);
  if (link) { link.close(true); link = null; }
  input.unlock();
  document.body.classList.remove('playing');
  $('endTitle').textContent = 'Connessione persa';
  $('endText').textContent = `${game.score[game.me]} - ${game.score[1 - game.me]}`;
  setStats('');
  $('endNote').textContent = 'Controlla la connessione a internet e riprova.';
  $('btnAgain').hidden = true;
  $('end').hidden = false;
  game.paused = true;
  game.mode = 'ended';
}

function rematch(g) {
  game.gameNo = g;
  game.reset(g % 2);
  if (game.mode === 'online' && game.ranked) game.rankStarted = true;
  game.final = null; game.fair = false;
  saveResume();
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
  $('pause').hidden = false; Dev.renderMatch(game);
  $('btnLeave').textContent = game && game.room ? (game.mode === 'watch' ? 'Torna alla stanza' : 'Esci dalla stanza') : 'Torna al menu';
  if (game && game.mode !== 'online' && !(game.room && game.mode === 'training')) game.paused = true;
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
$('btnFull').addEventListener('click', App.toggleFull); $('btnFull').hidden = !App.canFull || App.installed();
canvas.addEventListener('click', () => { if (game && game.mode !== 'watch' && input.mode === 'mouse' && !input.locked && $('pause').hidden && $('end').hidden) input.lock(); });
// Un telefono con poca memoria può togliere la grafica al gioco, di solito mentre è in secondo piano.
let gpuT = 0;
$('scene').addEventListener('webglcontextlost', (e) => {
  e.preventDefault(); if (game && game.mode !== 'online' && game.phase !== 'over' && $('end').hidden) { input.unlock(); showPause('Pausa'); }
  $('gpuText').textContent = 'Un attimo, riaccendo le luci…'; $('gpuReload').hidden = true; $('gpuLost').hidden = false; clearTimeout(gpuT);
  gpuT = setTimeout(() => { $('gpuText').textContent = 'La grafica non riparte da sola. Ricarica la pagina: i tuoi progressi sono salvati.'; $('gpuReload').hidden = false; }, 6000);
});
$('scene').addEventListener('webglcontextrestored', () => { clearTimeout(gpuT); $('gpuLost').hidden = true; renderer.restored(); });
$('gpuReload').addEventListener('click', () => location.reload());
document.addEventListener('visibilitychange', () => {
  if (document.hidden && game && game.mode !== 'online' && game.phase !== 'over' && $('end').hidden) { input.unlock(); showPause('Pausa'); }
});

// ------------------------------------------------------------ menu
$('btnCpu').addEventListener('click', () => startGame('cpu', { gesture: true }));
$('btnTrain').addEventListener('click', () => startGame('training', { gesture: true }));
$('btnDaily').addEventListener('click', () => showMenuPage('menuDay'));
Day.initDay({ stars, play: () => startGame('training', { gesture: true, daily: true }), board: () => { if (game) leave(); showMenuPage('menuDay'); } });
$('btnShare').addEventListener('click', async () => {
  if (!game || game.challenge < 0) return;
  const P = PLACES[game.challenge], url = Pr.duelLink(game.challenge, game.seed, game.tr.score, myName());
  const text = `Ho fatto ${game.tr.score} a "${P.game.name}" (${P.name}). Riesci a battermi?`;
  try { if (navigator.share) { await navigator.share({ title: 'Serpentara Smash', text, url }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(`${text} ${url}`); toast('Link copiato: incollalo in chat'); } catch (e) { toast('Non riesco a copiare il link'); }
});
// sfida ricevuta con un link
const duelIn = Pr.parseDuel(new URLSearchParams(location.search).get('sfida'));
if (duelIn) {
  const P = PLACES[duelIn.i];
  $('duelText').innerHTML = `<b>${esc(duelIn.name)}</b> ha fatto <b>${duelIn.score}</b> a ${esc(P.game.name)} (${esc(P.name)}). Le tue palle saranno le stesse.`;
  $('duelBox').hidden = false;
  const done = () => { $('duelBox').hidden = true; try { history.replaceState(null, '', location.pathname); } catch (e) { /* pagina aperta da file */ } };
  $('btnDuel').addEventListener('click', () => { done(); startGame('training', { gesture: true, duel: duelIn }); });
  $('btnDuelNo').addEventListener('click', done);
}
// ------------------------------------------------------------ tornare indietro
// Il tasto Indietro di Android ed Esc fanno quello che fa la freccia: una pagina
// alla volta, mai fuori dal gioco per sbaglio in mezzo a una partita.
const shown = (id) => !$(id).hidden;
function goBack() {
  if (shown('sheet')) { $('sheet').click(); return true; }
  if (shown('gift')) { $('giftOk').click(); return true; }
  if (game || !shown('lobby')) return false;
  const p = [...document.querySelectorAll('#lobby .menu-panel')].find((x) => !x.hidden); if (!p || p.id === 'menuMain') return false;
  const b = p.querySelector('[data-back]'); if (b) b.click(); else toast('Per uscire dalla stanza tocca la freccia in alto'); return true;
}
window.addEventListener('keydown', (e) => { if (e.code === 'Escape' && !e.repeat && !e.defaultPrevented && !hub.active && goBack()) e.preventDefault(); });
if (/Android/.test(navigator.userAgent)) {
  let armed = '';
  const home = () => !game && !hub.active && shown('lobby') && shown('menuMain') && !['sheet', 'gift', 'unlock', 'cardModal', 'film', 'end'].some(shown);
  const arm = () => { if (armed || home()) return; try { history.pushState({ ss: 1 }, ''); armed = location.href; } catch (e) { /* pagina aperta da file */ } };
  document.addEventListener('click', () => setTimeout(arm, 60)); document.addEventListener('pointerup', () => setTimeout(arm, 60));
  window.addEventListener('popstate', (e) => {
    if (!armed || (e.state && e.state.ss) || location.href !== armed) return; armed = '';
    if (home()) { toast('Premi ancora Indietro per uscire'); return; }
    if (['unlock', 'cardModal'].some(shown) || film.running || filmWait || replay) document.body.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', key: 'Escape', bubbles: true, cancelable: true }));
    else if (goBack()) { /* fatto */ } else if (hub.active && !game) { if (hub.sel) hub.select(null); else closeMap(); } else if (shown('end')) $('btnMenu').click(); else if (game) { if (shown('pause')) resume(); else $('btnPause').click(); }
    arm();
  });
}
const school = () => startGame('training', { gesture: true, school: true });
// i pulsanti del percorso e della guida portano dritti al punto
function goTo(k) {
  const pal = () => { openMap(); if (hub.active) { hub.select(null); hub.nextPalazzo(); } };
  ({ school, casa: pal, vicino: pal, palazzi: pal, leo: () => openMap(0), mappa: () => openMap(Pr.nextPlace()), segnale: () => { openMap(); if (hub.active) { hub.select(null); hub.radar(); } }, serata: () => showMenuPage('menuRoof'), tetto: () => showMenuPage('menuRoof'),
    amici: () => showMenuPage('menuOnline'), online: () => showMenuPage('menuOnline'), album: () => showMenuPage('menuAlbum'), veloce: () => showMenuPage('menuPlay'), giorno: () => $('btnDaily').click(), torneo: () => showMenuPage('menuCup'), allena: () => $('btnTrain').click(), imprese: () => showMenuPage('menuFeats') })[k]();
}
Guide.initGuide({ go: goTo, toast, touch: isTouch, refresh: () => renderMain() });
renderMain(); Guide.renderPath(); showTourProg();
let readyMe = -1, readyOp = -1;
$('btnAgain').addEventListener('click', () => {
  if (!game) return;
  if (game.mode === 'online') {
    // rivincita: deve volerla anche l'altro
    const g = game.gameNo + 1;
    readyMe = g;
    link && link.send({ t: 'ready', g });
    if (readyOp === g && !game.ref) rematch(g);
    else { $('endNote').textContent = `In attesa di ${opName}…`; $('btnAgain').disabled = true; return; }
  } else if (game.toNight) { startGame('cpu', { ...game.toNight, gesture: true, again: true, turn: 0 }); return; }
  else if (game.toPal) { leave(); return; }
  else if (game.toCup) { leave(); showMenuPage('menuCup'); return; }
  else if (game.toMap) { leave(); goTo(Pr.palCount() ? 'mappa' : 'casa'); return; }
  else { startGame(game.mode, { ...game.opts, again: true, gesture: true }); return; }
  lockOrAsk();
});
$('btnMenu').addEventListener('click', leave);

// Una ricerca lasciata aperta non deve interrompere quello che si è cominciato dopo
function stopSeek() { if (!quick && !hosting) return; if (quick) { const q = quick; quick = null; q.cancel(); } if (hosting) { const h = hosting; hosting = null; h.link.close(); } resetOnlineUi(); }
function status(text, err) {
  const el = $('lobbyStatus');
  el.textContent = text;
  el.classList.toggle('err', !!err);
}
function resetOnlineUi() {
  $('hostBox').hidden = true; $('quickBox').hidden = true; $('onlineBtns').hidden = false;
  status('');
}

function onLinkMessage(m, srv = false) {
  if (!game) { msgQueue.push([m, srv]); return; }
  if (srv && game.ref && fromServer(m)) return;
  switch (m.t) {
    case 'bye': opponentLeft(); return;
    case 'hi':
      opName = String(m.name || 'Avversario').slice(0, 14);
      opInfo = { name: opName, pid: typeof m.pid === 'string' ? m.pid : '', rating: Number.isFinite(+m.r) ? +m.r : 1000 };
      if (typeof m.skin === 'string' && (SKINS[m.skin] || /^#[0-9a-f]{6}$/i.test(m.skin))) renderer.setSkin(game.other, m.skin, AURAS.has(m.aura) ? m.aura : '', clamp(m.form | 0, 1, 3));
      noteOpponent(opInfo);
      setNames();
      if (game.me === 1 || game.ref) { game.arcade = !!m.arcade; game.ranked = !!m.ranked; }   // vale la scelta di chi ha creato la partita
      if (game.ranked && !game.rankStarted) game.rankStarted = true;
      if (game.ref && m.on) game.goneT = 0; if (game.ref && game.hold && game.rdyMe) link.send({ t: 'rdy' });   // dopo una caduta il "pronto" potrebbe essersi perso
      if (game.ref && game.met) return; game.met = true;      // rientro: lo dice già "assente" e "qui"
      updateScore();
      if (m.resume && !game.resumed) sendSync();
      else if (isCreator(opName)) { banner(opName, 'Giochi contro il creatore di Serpentara Smash', 2.8); A.play('go'); }
      else banner(`${opName} è in partita`, `${game.ranked ? 'Classificata · ' + Math.round(opInfo.rating) + ' punti · ' : ''}${game.arcade ? 'regole Arcade' : 'regole classiche'}`, 1.8);
      if (!srv && m.v && m.v !== VERSION) hint(`${opName} usa un'altra versione del gioco (v${String(m.v).slice(0, 8)}): se qualcosa non va, ricaricate la pagina.`);
      game.lastRecv = performance.now();
      saveResume();
      return;
    case 'sync':
      // stato della partita da chi non ha mai perso il collegamento
      if (!Array.isArray(m.score) || m.score.length !== 2) return;
      game.applySync(m);
      $('end').hidden = true;
      document.body.classList.add('playing');
      updateScore();
      banner('Partita ripresa', `${game.score[game.me]} - ${game.score[game.other]}`, 1.6);
      saveResume();
      return;
    case 'aud': game.lastRecv = performance.now(); showWatchers(m.n | 0); return;
    case 'emo': game.lastRecv = performance.now(); showEmote(game.other, m.k | 0); return;
    case 'rdy': game.lastRecv = performance.now(); game.rdyOp = true; return;
    case 'ready':
      if (!Number.isInteger(m.g)) return;
      readyOp = m.g;
      if (readyMe === m.g && !game.ref) { rematch(m.g); lockOrAsk(); }
      else if (!$('end').hidden) $('endNote').textContent = `${opName} vuole la rivincita!`;
      return;
    default: game.onMessage(m, srv);
  }
}
// quello che decide il server (tavolo.js): true = già sistemato qui
function fromServer(m) {
  switch (m.t) {
    case 'via': game.hold = false; game.goneT = 0; if (m.back) game.cd = 0; else { hint(''); hooks.serve(game.server); } return true;
    case 'sync':
      if (!Array.isArray(m.score) || m.score.length !== 2) return true;
      game.applyRef(m); updateScore(); if (!m.over) { $('end').hidden = true; document.body.classList.add('playing'); }
      if (m.why === 'nullo') banner('Colpo nullo', 'Si rigioca il punto', 1.4); else if (m.why === 'fallo') banner('Colpo non valido', '', 1.4);
      saveResume(); return true;
    case 'assente': if (game.phase === 'over') awayNote(`${opName} non è collegato: magari torna.`); else game.goneT = performance.now() + (m.ms | 0); return true;
    case 'qui': game.goneT = 0; if (game.phase === 'over') { awayNote(`${opName} è tornato.`); return true; } banner(`${opName} è rientrato`, '', 1.4); return true;
    case 'rivincita': rematch(m.g | 0); game.epoch = m.ep | 0; lockOrAsk(); return true;
    case 'fine': serverEnd(m); return true;
    case 'chiuso': tableClosed(m.why); return true;
    default: return false;
  }
}
function awayNote(t) { let el = $('endAway'); if (!t) { if (el) el.remove(); return; } if (!el) { el = document.createElement('div'); el.id = 'endAway'; el.className = 'end-rank'; $('endNote').append(el); } el.textContent = t; }
// risultato registrato dal server, con i punti veri
function serverEnd(m) {
  const g = game, q = m.rank && m.rank[g.me]; g.final = m; g.goneT = 0; clearResume();
  if (q && m.ranked) { profile.rating = q.rating; profile.best = Math.max(profile.best || 1000, q.rating); saveProfile(); showRank(); }
  if (!m.off) { if (g.phase === 'over' && !g.room) { $('endNote').innerHTML = rankNote(rankResult(m.w === g.me)); if (q) Acc.counts(q.online); } return; }
  if (g.room) { if (m.w === g.me) banner(`${opName} è uscito`, 'La partita va a te', 1.8); else banner('Partita persa', 'Sei rimasto fuori troppo a lungo', 1.8); return; }
  overlayEnd(m.w === g.me ? `${opName} ha lasciato la partita` : 'Partita persa', m.w === g.me ? '' : 'Sei rimasto scollegato troppo a lungo.'); $('endNote').innerHTML = rankNote(rankResult(m.w === g.me));
}
function tableClosed(why) {
  if (!game || game.mode !== 'online') return; if (game.room) { dropMatch(); return; }
  if (game.phase === 'over') { opponentLeft(); return; }
  overlayEnd('Partita chiusa', why === 'finita' ? 'La partita non c\'è più.' : On.SAY[why] || '');
}
function overlayEnd(title, note) {
  clearResume(); clearInterval(netTimer); netTimer = null; setHidden('netWait', true); if (link) { link.close(true); link = null; }
  input.unlock(); document.body.classList.remove('playing'); $('endTitle').textContent = title; $('endText').textContent = `${game.score[game.me]} - ${game.score[1 - game.me]}`;
  setStats(''); showRewards(null); whoButton(); $('endNote').textContent = note; $('btnAgain').hidden = true; $('btnShare').hidden = true; $('end').hidden = false; $('pause').hidden = true; game.paused = true; game.mode = 'ended';
}

function attachLink(l) {
  link = l;
  msgQueue = [];
  opName = 'Avversario';
  link.onmessage = onLinkMessage;
  // l'avversario è rientrato: chi ospita rimanda lo stato della partita
  link.onrejoin = () => { if (game && game.mode === 'online' && link.role === 'host' && !game.resumed) sendSync(); };
  clearInterval(netTimer);
  let lastAud = -1;
  netTimer = setInterval(() => {
    if (!game || game.mode !== 'online' || !link) return;
    saveResume();
    if (link.role !== 'host') return;
    const names = [myName(), opName];
    if (link.info) link.info = { k: 'live', names, score: game.score.slice(), arcade: game.arcade, name: myName() };
    link.stream({ t: 'st', names, score: game.score.slice(), first: game.first, arcade: game.arcade, win: game.win, c: courtRef(game.arena), over: game.phase === 'over' });
    const n = link.watchers.size;
    showWatchers(n);
    if (n !== lastAud) { lastAud = n; link.send({ t: 'aud', n }); }
  }, 2000);
}

function sendSync() {
  if (!game || !link || game.mode !== 'online') return;
  link.send(game.syncState());
  $('end').hidden = true;
  document.body.classList.add('playing');
  game.startServe();
  updateScore();
  banner(`${opName} è rientrato`, 'La partita riprende', 1.6);
}

function showWatchers(n) {
  setHidden('watchers', !(n > 0));
  if (n > 0) setHtml('watchers', `👁 ${n} ${n === 1 ? 'spettatore' : 'spettatori'}`);
}

// ------------------------------------------------------------ rientro in partita
const RESUME_KEY = 'pingboyne-resume';
function saveResume() {
  if (!game || game.mode !== 'online' || !link || game.phase === 'over') return;
  if (game.room) { try { sessionStorage.setItem('ss-match', JSON.stringify({ n: game.room, code: Ro.active() ? Ro.current().code : '', score: game.score, first: game.first })); } catch (e) { /* */ } return; }
  try {
    if (link.srv) { localStorage.setItem(RESUME_KEY, JSON.stringify({ ...link.resume, srv: 1, role: link.role, score: game.score, opName, ts: Date.now() })); return; }
    localStorage.setItem(RESUME_KEY, JSON.stringify({ code: link.code, role: link.role, score: game.score, first: game.first, gameNo: game.gameNo,
      arcade: game.arcade, ranked: !!game.ranked, opName, pub: !!link.info, ts: Date.now() }));
  } catch (e) { /* */ }
}
function clearResume() { localStorage.removeItem(RESUME_KEY); }
function offerResume() {
  let r = null;
  try { r = JSON.parse(localStorage.getItem(RESUME_KEY) || 'null'); } catch (e) { /* */ }
  if (!r || !r.code || !!r.srv !== SRV || (SRV && !Acc.account()) || Date.now() - r.ts > (SRV ? 50000 : 90000)) { if (r) clearResume(); return; }
  $('resumeText').textContent = `Partita in corso con ${r.opName}: ${r.score[r.role === 'host' ? 0 : 1]} - ${r.score[r.role === 'host' ? 1 : 0]}`;
  $('resumeBox').hidden = false;
  $('btnResumeMatch').onclick = () => { $('resumeBox').hidden = true; resumeMatch(r); };
  $('btnDropMatch').onclick = () => { $('resumeBox').hidden = true; clearResume(); if (r.srv) { const l = new On.TableLink(r); l.onmessage = () => l.close(); } else { settlePending(0); showRank(); } };
}
async function resumeMatch(r) {
  audioOn();
  showMenuPage('menuOnline'); $('onlineBtns').hidden = true;
  status('Rientro nella partita…');
  if (r.srv) {
    const l = new On.TableLink(r), hi = await new Promise((ok) => { l.onmessage = (m, s) => { l.early.push([m, s]); if (m.t === 'hi' || m.t === 'chiuso' || m.t === 'fine') ok(m); }; setTimeout(() => ok(null), 9000); });
    resetOnlineUi(); if (!hi || hi.t !== 'hi') { l.close(true); clearResume(); showMenuPage('menuMain'); toast(hi ? 'La partita è già finita.' : 'Non riesco a rientrare: controlla la connessione.'); if (!hi) offerResume(); Acc.refresh().catch(() => {}); return; }
    attachLink(l); startGame('online', { me: r.seat, gesture: true }); return;
  }
  try {
    let l;
    if (r.role === 'host') {
      const h = hosting = await hostRoom(r.code, { pid: profile.pid, info: r.pub ? { k: 'live', names: [myName(), r.opName], score: r.score, arcade: r.arcade } : null });
      status(`Attendo ${r.opName}…`);
      $('roomCode').textContent = h.code; $('hostBox').hidden = false;
      l = await h.ready;
      if (hosting !== h) return;
      hosting = null;
    } else l = await joinRoom(r.code, { pid: profile.pid });
    attachLink(l);
    startGame('online', { me: r.role === 'host' ? 0 : 1, gesture: true, arcade: r.arcade, ranked: r.ranked, resume: r });
    opName = r.opName; setNames();
  } catch (e) {
    resetOnlineUi();
    if (link) { link.close(); link = null; }
    showMenuPage('menuMain'); toast('Non sono riuscito a rientrare. Riprova subito.'); offerResume();   // finché c'è tempo si può riprovare
  }
}

// ------------------------------------------------------------ classificata
const begun = () => game.score[0] + game.score[1] > 0;   // sullo 0 a 0 si può uscire senza conseguenze
function rankResult(won) {
  if (!game || !game.rankStarted) return null;
  game.rankStarted = false;
  if (game.ref) {
    const q = game.final && game.final.rank && game.final.rank[game.me]; if (!q) { game.rankStarted = true; return null; }
    const now = tierOf(q.rating), was = tierOf(q.rating - q.d); return { d: q.d, rating: q.rating, tier: now, up: now.min > was.min, down: now.min < was.min, review: q.review };
  }
  const res = finishRanked(opInfo, won, [game.score[game.me], game.score[game.other]]);
  showRank();
  return res;
}
function rankNote(res) {
  if (!res) return game && game.ref && game.ranked ? '<div class="end-rank">Registro il risultato…</div>' : '';
  const t = res.tier;
  return `<div class="end-rank"><span class="${res.d >= 0 ? 'up' : 'down'}">${res.d >= 0 ? '+' : ''}${res.d} punti</span>`
    + `<span>${tierHtml(res.rating)} ${res.rating} · ${t.name}${res.up ? ', promosso!' : ''}</span></div>${res.review ? '<div class="end-rank">Il tuo punteggio è in verifica: per ora non cambia.</div>' : ''}`;
}

// ------------------------------------------------------------ spettatore
function startWatch(code, o = {}) {
  audioOn(); stopSeek(); wipe();
  if (link) { link.close(); link = null; }
  stopWatching(); if (!o.room) online0 = true;
  const w = new Watch({ hooks, win: o.win || 11 });
  game = w; game.room = o.room || 0; if (o.names) w.names = o.names;
  const seat = (c) => { const k = okCourt(c, code); if (w.arena && JSON.stringify(courtRef(w.arena)) === JSON.stringify(courtRef(k))) return; w.arena = k; w.pal = k.b ? palazzoById(k.b) : null; w.roof = null; w.law = k.rule; w.court = k.p || 0; setEnv(k.rule ? k.rule.env : null); dressCourt(); };
  seat(o.court); w.onCourt = (c) => { if (!o.room) seat(c); };
  input.enabled = false; input.unlock();
  renderer.setView(0, true);
  renderer.tv = true;
  (o.looks || [{ skin: 's2' }, { skin: 's1' }]).forEach((p, i) => renderer.setSkin(i, SKINS[p.skin] ? p.skin : 'base', AURAS.has(p.aura) ? p.aura : '', p.form || 1));
  setNames(w.names[0], w.names[1]);
  $('lobby').hidden = true; $('end').hidden = true; $('pause').hidden = true;
  $('hud').hidden = false; $('hud').classList.remove('training'); hint('');
  $('emoteBar').hidden = !o.room; $('emoteList').hidden = true;
  document.body.classList.add('watching');
  A.setMood(moodNow()); updateScore();
  banner(o.room ? `${w.names[0]} contro ${w.names[1]}` : 'Spettatore', o.room ? 'Sei in tribuna: fatti sentire' : 'Aspetto la trasmissione…', 2.5);
  watching = watchRoom(code, (m) => { if (game !== w) return; if (m.t === 'st' && Array.isArray(m.looks)) m.looks.forEach((p, i) => { if (p && i < 2 && SKINS[p.skin]) renderer.setSkin(i, p.skin, AURAS.has(p.aura) ? p.aura : '', clamp(p.form | 0, 1, 3)); }); w.onStream(m); if (m.t === 'st') { setNames(w.names[0], w.names[1]); } },
    () => { if (game === w && !o.room && w.phase !== 'over') banner('Partita finita', 'Torna alla pagina Online per vederne un\'altra.', 3); });
  const t0 = performance.now();
  w.watchTimer = setInterval(() => {
    if (game !== w) return;
    if (!w.synced && !o.room && performance.now() - t0 > 12000) { banner('Nessuna trasmissione', 'La partita è finita o il codice è sbagliato.', 3); }
  }, 4000);
}
function stopWatching() {
  if (watching) { watching.close(); watching = null; }
  if (game && game.watchTimer) clearInterval(game.watchTimer);
  document.body.classList.remove('watching');
  renderer.tv = false;
}

async function hostGame(pub) {
  if (AccUi.need(() => hostGame(pub))) return;
  audioOn(); online0 = true;
  $('onlineBtns').hidden = true;
  status('Connessione ai server…');
  try {
    const info = pub ? { k: 'room', name: myName(), r: profile.rating, arcade: settings.rules === 'arcade', v: VERSION } : null;
    const h = hosting = await hostRoom(null, { pid: profile.pid, info, arcade: settings.rules === 'arcade' }); h.oncode = (c) => { $('roomCode').textContent = c; };
    $('roomCode').textContent = h.code;
    $('hostBox').hidden = false;
    status('In attesa dell\'avversario…');
    const l = await h.ready;
    if (hosting !== h) return;
    hosting = null;
    attachLink(l);
    startGame('online', { me: l.role === 'host' ? 0 : 1, ranked: !!h.link.info });
  } catch (e) {
    if (hosting === null && !e.message) return;
    hosting = null; resetOnlineUi(); if (e.message) status(e.message, true);
  }
}
$('btnHostPublic').addEventListener('click', () => hostGame(true));
$('btnCancel').addEventListener('click', () => {
  if (hosting) { hosting.link.close(); hosting = null; }
  resetOnlineUi();
});
$('btnCopy').addEventListener('click', async () => {
  if (!hosting) return;
  const u = gameUrl();
  u.searchParams.set('join', hosting.code);
  const b = new URLSearchParams(location.search).get('broker');
  if (b) u.searchParams.set('broker', b);
  const url = u.toString();
  // sul telefono si apre la condivisione (WhatsApp, Telegram...), altrimenti si copia
  if (navigator.share && isTouch) {
    try { await navigator.share({ title: 'Serpentara Smash', text: `Sfidami a ping pong! Codice ${hosting.code}`, url }); return; } catch (e) { /* annullato */ }
  }
  try { await navigator.clipboard.writeText(url); status('Link copiato! Mandalo al tuo amico.'); }
  catch (e) { status(url); }
});

$('btnQuick').addEventListener('click', function find() {
  if (AccUi.need(find)) return;
  audioOn(); online0 = true;
  $('onlineBtns').hidden = true; $('quickBox').hidden = false;
  status('Connessione ai server…');
  const q = quick = quickMatch((t) => status(t), { arcade: settings.rules === 'arcade', v: Math.round(parseFloat(VERSION) * 10), pid: profile.pid, info: { k: 'live', names: [myName(), '…'], score: [0, 0], arcade: settings.rules === 'arcade' } });
  q.result.then((l) => {
    if (quick !== q) { l.close(); return; }
    quick = null;
    attachLink(l);
    startGame('online', { me: l.role === 'host' ? 0 : 1, ranked: true });
  }).catch((e) => {
    if (quick !== q) return;                     // annullata: l'ha già sistemato chi l'ha chiusa
    quick = null; resetOnlineUi();
    if (e && e.message) status(e.message, true);
  });
});
$('btnQuickCancel').addEventListener('click', () => { if (quick) { const q = quick; quick = null; q.cancel(); } resetOnlineUi(); });

async function join(code) {
  code = normCode(code);
  if (code.length !== 5) { status('Il codice ha 5 caratteri.', true); return; }
  if (AccUi.need(() => join(code))) return;
  stopSeek(); audioOn(); online0 = true;
  $('onlineBtns').hidden = true; $('hostBox').hidden = $('quickBox').hidden = true;
  status('Ricerca della partita…');
  try {
    const l = await joinRoom(code, { pid: profile.pid });
    attachLink(l);
    startGame('online', { me: l.role === 'host' ? 0 : 1, ranked: SRV, gesture: true });
  } catch (e) {
    $('onlineBtns').hidden = false;
    status(e.message, true);
  }
}
// ------------------------------------------------------------ stanza di amici
// La scheda ha un codice suo: due schede dello stesso dispositivo sono due persone.
const tabId = (() => { let t = ''; try { t = sessionStorage.getItem('ss-tab') || ''; if (!t) { t = Math.random().toString(36).slice(2, 6); sessionStorage.setItem('ss-tab', t); } } catch (e) { t = Math.random().toString(36).slice(2, 6); } return `${profile.pid}-${t}`; })();
let roomTok = null;
const roomId = tabId;
AccUi.init({ dev: () => Dev.refreshDev(), toast, showPage: showMenuPage, hub: On.hub, SAY: On.SAY, name: () => (settings.name || '').trim(), setName: (n) => { settings.name = n; save(); }, busy: () => !!game, covered: () => document.body.classList.contains('unlocking') || document.body.classList.contains('intro'), whenReady: (f) => { if (filmWait || film.running) afterFilm.push(f); else f(); }, tier: tierHtml, rank: () => showRank(), enterRoom: (c) => { if (Ro.active()) Ro.leaveRoom(); enterRoom(c); }, room: () => Ro.current(), openRoom: () => { online0 = true; audioOn(); if (!Ro.active()) Ro.openRoom(); }, touch: isTouch, sound: (n) => A.play(n),
  refresh: () => { renderMain(); showRank(); showTourProg(); applyLook(); if (hub.ready) hub.refresh(); presentNew(); } });
On.cfg.look = () => ({ skin: mySkin(), aura: myAura(), form: Pr.formOf(Pr.equipped('skin').id), direct: settings.direct });
Ro.initRoom({
  touch: isTouch, make: (o) => { stopSeek(); return SRV ? new On.RemoteRoom(o) : new Room(o); }, linger: roomLinger, busy: (on) => On.hub.busy(on ? 'stanza' : ''), invites: () => (SRV ? AccUi.inviteList() : ''), person: (id, name) => AccUi.person(id, name), invite: (id, code) => AccUi.invite(id, code), id: () => roomId, toast, show: (p) => showMenuPage(p), status: (t, e) => { resetOnlineUi(); status(t, e); }, done: () => { online0 = false; presentNew(); },
  me: () => { const b = Pr.state.base ? palazzoById(Pr.state.base) : null, l = Pr.level(); return { name: myName(), skin: mySkin(), aura: myAura(), form: Pr.formOf(Pr.equipped('skin').id), lv: l.l, title: Pr.equipped('title').v || l.title, zona: b && !b.cons ? b.zona : '', base: b ? b.id : '', law: Pr.state.roofLaw || '', dec: Pr.decorOn().join(',') }; },
  play: roomPlay, watch: roomWatch, race: (m) => startGame('training', { challenge: m.i, seed: m.seed, room: m.n }), stop: dropMatch, racing: () => !!game && game.mode === 'training' && !!game.room,
  finished: (mode, won, n) => { if (SRV) setTimeout(() => Acc.refresh().catch(() => {}), 2500); const r = Pr.partyDone(mode, won, n); Ro.note(prizeText(r)); if (won) renderer.joy('coppa'); },
});
// tocca a me: collegamento diretto con l'altro, con il codice di questa partita
async function roomPlay(m, side, opp) {
  dropMatch();
  if (SRV) {
    const R = Ro.current(); if (!R || !R.seat) return; attachLink(new On.TableLink(R.seat)); opName = opp.name;
    startGame('online', { me: side, court: m.court, win: m.win, arcade: m.arcade, s0: m.s0, room: m.n });
    if (link) { renderer.setSkin(1 - side, SKINS[opp.skin] ? opp.skin : 'base', AURAS.has(opp.aura) ? opp.aura : '', opp.form); setNames(); } return;
  }
  const tok = roomTok = {}, saved = roomSaved(m.n);
  while (roomTok === tok) {
    try {
      let l;
      if (side === 0) { const h = hosting = await hostRoom(m.code, { pid: roomId }); if (roomTok !== tok) { h.link.close(); return; } l = await h.ready; if (hosting === h) hosting = null; } else l = await joinRoom(m.code, { pid: roomId });
      if (roomTok !== tok) { l.close(true); return; }
      attachLink(l); opName = opp.name;
      startGame('online', { me: side, court: m.court, win: m.win, arcade: m.arcade, s0: m.s0, room: m.n, resume: saved });
      renderer.setSkin(1 - side, SKINS[opp.skin] ? opp.skin : 'base', AURAS.has(opp.aura) ? opp.aura : '', opp.form); setNames();
      return;
    } catch (e) { await new Promise((r) => setTimeout(r, 1200)); }
  }
}
function roomWatch(m, who) { dropMatch(); startWatch(m.code, { room: m.n, court: m.court, win: m.win, names: who.map((p) => p.name), looks: who }); }
// punteggio della partita in corso: se la pagina si ricarica si riprende da qui
function roomSaved(n) { try { const r = JSON.parse(sessionStorage.getItem('ss-match') || 'null'); return r && r.n === n && r.code === Ro.current().code && Array.isArray(r.score) ? { score: r.score.map((v) => v | 0), first: r.first | 0, gameNo: 0 } : null; } catch (e) { return null; } }
function roomOver(w) {
  const g = game, R = Ro.current(); input.unlock();
  if (g.mode === 'watch') { banner(`Vince ${g.names[w]}`, `${g.score[0]} - ${g.score[1]}`, 3); A.play('point'); return; }
  const mine = w === g.me; try { sessionStorage.removeItem('ss-match'); } catch (e) { /* */ }
  banner(mine ? 'Hai vinto!' : 'Hai perso', `${g.score[g.me]} - ${g.score[1 - g.me]}`, 3, mine ? 'gold' : ''); A.play(mine ? 'win' : 'lose'); if (mine) renderer.joy(Pr.equipped('joy').v);
  Ro.note(prizeText(onlineRewards(mine, 'room')));
  // un attimo per godersela, poi si torna tutti nella stanza
  setTimeout(() => { if (R && Ro.current() === R) { const m = R.match; if (m && m.n === g.room) R.report(g.room, mine ? R.id : m.a === R.id ? m.b : m.a, g.score.slice()); } }, 2600);
}
// Il server passa subito alla prossima: qui si finisce di vedere il punto.
// Restituisce quanti millisecondi mancano prima di tornare alla stanza.
function roomLinger() {
  if (!SRV || !game || !game.room) return 0; const t = performance.now(); if (!game.lingerT) game.lingerT = t + 5500;
  if (game.final && game.final.off) return Math.max(0, game.lingerT - 3700 - t);
  if (game.phase === 'over' && !game.overT) game.overT = t + (game.mode === 'watch' ? 2000 : 2500);
  return Math.max(0, Math.min(game.lingerT, game.overT || game.lingerT) - t);
}
function raceOver() {
  const g = game, R = Ro.current(), v = g.tr.score; banner('Finito!', String(v), 2.4, 'gold'); A.play('point');
  if (R) R.progress(g.room, v, true);
  const r = Pr.unlocked(g.challenge) ? Pr.challengeDone(g.challenge, v, g.tr.hits) : {}; Ro.note(r.xp ? prizeText(r) : '');
  setTimeout(() => { if (game === g && Ro.active()) dropMatch(); }, 2400);
}
const prizeText = (r) => (!r ? '' : [r.xp ? `+${Math.round(r.xp)} esperienza` : '', r.tokens ? `+${Math.round(r.tokens)} gettoni` : '', r.level ? `Livello ${r.level}!` : ''].filter(Boolean).join(' · '));
function onlineRewards(mine, kind) {
  const g = game, base = { won: mine, stats: g.stats[g.me], longest: g.longest, spins: g.spins || 0, perfRow: g.perfBest || 0, kmh: g.kmh || 0, opp: g.score[1 - g.me], win: g.win, short: g.win < 11 };
  const r = Pr.onlineDone(mine, kind, base), q = g.final && g.final.rank && g.final.rank[g.me]; if (q) Acc.counts(q.online); return r;
}
$('btnRoom').addEventListener('click', function make() { if (AccUi.need(make)) return; audioOn(); online0 = true; Ro.openRoom(); });
function enterRoom(code) { code = normCode(code); if (code.length !== 5) { status('Il codice ha 5 caratteri.', true); return; } if (AccUi.need(() => enterRoom(code), 'Scegli il tuo nome per entrare nella stanza')) return; audioOn(); online0 = true; Ro.openRoom(code); }
$('btnJoin').addEventListener('click', () => enterRoom($('codeInput').value));
$('codeInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') enterRoom(e.target.value); });
$('codeInput').addEventListener('input', (e) => { e.target.value = normCode(e.target.value); });

// ------------------------------------------------------------ link ricevuti e rientro
const query = new URLSearchParams(location.search), qRoom = normCode(query.get('stanza') || Ro.returning() || '');
if (query.has('stanza') || query.has('join') || query.has('watch')) { const u = new URL(location.href); for (const k of ['stanza', 'join', 'watch']) u.searchParams.delete(k); try { history.replaceState(null, '', u); } catch (e) { /* pagina aperta da file */ } }
if (qRoom.length === 5) enterRoom(qRoom);
else if (query.get('join')) { showMenuPage('menuOnline'); join(query.get('join')); }
else if (query.get('watch')) startWatch(normCode(query.get('watch')));
else offerResume();
// chiudendo o ricaricando la pagina non si saluta: gli altri aspettano il rientro
window.addEventListener('pagehide', () => { if (link) link.close(true); if (hosting) hosting.link.close(true); if (quick) quick.cancel(); stopWatching(); Ro.closeRoom(true); });
window.addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); });

// app installabile e utilizzabile senza rete (contro il computer)
// Le versioni nuove si scaricano in sottofondo: quando una è pronta compare
// un avviso (mai durante una partita) e si ricarica con un tocco.
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('sw.js').then((reg) => {
    const offer = (w) => {
      if (!w || !navigator.serviceWorker.controller) return;
      const show = () => {
        if (game) { setTimeout(show, 3000); return; }
        $('update').querySelector('span').textContent = 'Nuova versione disponibile';
        $('btnUpdate').textContent = 'Aggiorna';
        $('btnUpdate').onclick = () => { $('btnUpdate').disabled = true; w.postMessage('skipWaiting'); };
        $('update').hidden = false;
      };
      show();
    };
    if (reg.waiting) offer(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w && w.addEventListener('statechange', () => { if (w.state === 'installed') offer(w); });
    });
    setInterval(() => reg.update().catch(() => {}), 30 * 60 * 1000);
  }).catch(() => {});
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!reloaded && !$('update').hidden) { reloaded = true; location.reload(); } });
}

// ------------------------------------------------------------ ciclo
let last = performance.now(), firstFrame = true, frameErrors = 0;
function frame(now) {
  // il prossimo fotogramma è già prenotato: un errore imprevisto non deve
  // congelare il gioco
  requestAnimationFrame(frame); Dev.frame(now);
  if (!ready) { last = now; return; }
  try { step(now); } catch (e) {
    frameErrors++;
    if (frameErrors <= 3) console.error('Errore nel fotogramma', e);
    if (frameErrors === 1) reportError(e);
    if (replay) try { endReplay(); } catch (e2) { replay = null; }
    if (film.running || filmWait) try { if (film.running) film.stop(); else filmOver(); } catch (e2) { film.running = filmWait = false; warming = null; document.body.classList.remove('intro'); $('film').hidden = true; }   // il filmato non deve mai impedire di giocare
  }
  if (firstFrame) { firstFrame = false; $('loading').classList.add('done'); setTimeout(() => $('loading').remove(), 700); }
}
// Il browser consegna i fotogrammi con orari un po' ballerini (Safari li arrotonda
// al millisecondo): si riconosce il ritmo dello schermo e si usa quello, così
// tutto scorre uniforme. La differenza si recupera un briciolo alla volta.
const pace = { T: 0, off: 0, drift: 0 };
function evenDt(raw) {
  if (raw <= 0.002 || raw > 0.05) return raw;
  if (!pace.T) pace.T = raw;
  const n = Math.max(1, Math.round(raw / pace.T)), e = raw / n;
  if (Math.abs(e - pace.T) < pace.T * 0.18) { pace.T += (e - pace.T) * 0.04; pace.off = 0; } else if (++pace.off > 12) { pace.T = raw; pace.off = 0; pace.drift = 0; }
  const out = n * pace.T; pace.drift += raw - out; const c = clamp(pace.drift, -0.0006, 0.0006); pace.drift -= c;
  return out + c;
}
function step(now) {
  const dt = Math.min(evenDt((now - last) / 1000), 0.1);
  last = now;
  if (film.running) { film.step(dt); return; }
  if (warming) { if (warming.next().done) { warming = null; filmOpen(); } return; }
  if (filmWait) return;
  if (hold > 0) {
    // 4-3: si vede la copertura · 2: primo fotogramma del campo · 1: via
    hold--; if (hold === 1) renderer.render(game, 0); if (hold === 0) $('wipe').className = ''; return;
  }
  A.setMuffled(!!game && !$('pause').hidden);
  if (!game) A.setMusicIntensity(hub.active ? 0.3 : 0.05);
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
      game.update(dt * (game.slow || 1), Dev.drive(game, input));
      rec.frame(game, dt);
      if (replayAt > 0) { replayAt -= dt; if (replayAt <= 0 && game.phase === 'point') startReplay(); }
      updateHud(dt);
    }
    renderer.render(game, dt);
  }
}
requestAnimationFrame(frame);

const errs = []; for (const [t, f] of [['error', (e) => e.message + ' ' + String(e.filename || '').split('/').pop() + ':' + e.lineno], ['unhandledrejection', (e) => String((e.reason && e.reason.message) || e.reason)]]) window.addEventListener(t, (e) => { errs.push(new Date().toLocaleTimeString('it-IT') + '  ' + f(e)); if (errs.length > 20) errs.shift(); });
// Un errore inatteso: si mostra un avviso discreto (una volta) invece di
// lasciare il gioco bloccato senza spiegazioni.
let errShown = false;
function reportError(e) {
  if (errShown) return;
  errShown = true;
  const el = $('update');
  if (!el || !el.hidden) return;
  el.querySelector('span').textContent = 'Qualcosa è andato storto. Se il gioco non risponde, ricarica la pagina.';
  $('btnUpdate').textContent = 'Ricarica';
  $('btnUpdate').onclick = () => location.reload();
  el.hidden = false;
  setTimeout(() => { if (!game) return; el.hidden = true; }, 8000);
}


// per i test automatici
if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) window.PB = { film, playFilm, page: showMenuPage, Pr, startGame, get room() { return Ro.current(); }, get game() { return game; }, input, renderer, get link() { return link; }, rec, get replay() { return replay; }, get replayAt() { return replayAt; } };
