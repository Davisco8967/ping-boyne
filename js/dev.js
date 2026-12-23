// Serpentara Smash — strumenti per le prove. La pagina compare solo agli account
// che chi gestisce il gioco ha segnato come sviluppatori (pannello /admin).
//
// "Prova" mette i progressi veri in cassaforte (progress.js, sandbox): quello
// che si fa qui non arriva sull'account. Online resta tutto regolare: i colpi li
// controlla il server, e le partite di questi account non contano per nessuno.

import * as Pr from './progress.js';
import * as Acc from './account.js';
import { CHARGES } from './rules.js';

const $ = (id) => document.getElementById(id);
let ctx = null; const S = { auto: false, free: false, slow: 1, fps: false };
export const allowed = () => Pr.testing() || !!(Acc.account() && Acc.info() && Acc.info().dev);

export function initDev(c) {
  ctx = c; $('btnDev').addEventListener('click', () => c.showPage('menuDev'));
  $('devBody').addEventListener('click', (e) => { const b = e.target.closest('[data-v]'); if (b) act(b.dataset.v); });
  $('devMatch').addEventListener('click', (e) => { const b = e.target.closest('[data-v]'); if (b) act(b.dataset.v); });
}
export function refreshDev() { const on = allowed(); $('btnDev').hidden = !on; const t = $('testTag'); t.hidden = !Pr.testing(); if (!on) { S.auto = S.free = S.fps = false; S.slow = 1; } fps(); }

const row = (l) => `<div class="devrow">${l.map(([v, t, on]) => `<button data-v="${v}" class="${on ? 'primary' : 'line'}">${t}</button>`).join('')}</div>`;
export function renderDev() {
  const T = Pr.testing(), l = Pr.level();
  $('devBody').innerHTML = `<p class="lead">${T ? 'Sei in <b class="v">modalità prova</b>: i tuoi progressi veri sono al sicuro e tornano quando esci.' : 'Entra in modalità prova per avere tutto sbloccato. I tuoi progressi veri restano da parte.'}</p>`
    + row([['prova', T ? 'Esci dalla prova' : 'Entra in modalità prova', !T]])
    + (T ? `<div class="label mt2">Progressi di prova</div><p class="small-t left">Livello ${l.l} · ${Pr.state.tokens} gettoni · ${Pr.palCount()} palazzi</p>${row([['tutto', 'Sblocca tutto'], ['zero', 'Come nuovo'], ['palazzi', 'Tutti i palazzi'], ['gettoni', '+ 10.000 gettoni'], ['segnali', 'Segnali sulla mappa']])}${row([1, 6, 14, 24, 35, 60, 99].map((n) => ['lv' + n, 'Livello ' + n, l.l === n]))}` : '')
    + `<div class="label mt2">In partita</div><p class="small-t left">Contro il computer li trovi anche nella pausa. Con le altre persone valgono le regole di tutti.</p>${row(match())}`
    + `<div class="label mt2">Altro</div>${row([['film', 'Rivedi il filmato'], ['fps', 'Fotogrammi al secondo', S.fps], ['errori', 'Ultimi errori']])}<pre id="devErr" hidden></pre>`;
}
const match = () => [['free', 'Super infiniti', S.free], ['auto', 'Gioca da solo', S.auto], ['slow', S.slow === 1 ? 'Rallenta' : `Velocità ${S.slow}×`, S.slow !== 1]];
export function renderMatch(game) {
  const el = $('devMatch'), on = allowed() && game && (game.mode === 'cpu' || game.mode === 'training'); el.hidden = !on; if (!on) return;
  el.innerHTML = '<div class="label">Prova</div>' + row([...(game.mode === 'cpu' ? [['punto', 'Vinci il punto'], ['perdi', 'Perdi il punto'], ['vinci', 'Vinci la partita'], ['persa', 'Perdi la partita']] : []), ...match()]);
}
function act(v) {
  const g = ctx.game(); if (!allowed()) return;
  if (v === 'prova') { Pr.sandbox(!Pr.testing()); if (!Pr.testing()) Acc.later(500); }
  else if (v === 'tutto') Pr.openAll(); else if (v === 'zero') Pr.startOver(); else if (v === 'palazzi') Pr.takeAll(1); else if (v === 'gettoni') Pr.addTokens(10000);
  else if (v === 'segnali') { if (Pr.testing()) { Pr.state.cards = {}; Pr.addSignals(6); Pr.save(); } } else if (/^lv\d+$/.test(v)) Pr.setLevel(+v.slice(2));
  else if (v === 'film') { ctx.film(); return; } else if (v === 'fps') { S.fps = !S.fps; fps(); }
  else if (v === 'errori') { const p = $('devErr'); p.hidden = !p.hidden; p.textContent = ctx.errors() || 'Nessun errore da quando hai aperto il gioco.'; return; }
  else if (v === 'free') S.free = !S.free; else if (v === 'auto') S.auto = !S.auto; else if (v === 'slow') S.slow = S.slow === 1 ? 0.5 : S.slow === 0.5 ? 0.2 : 1;
  else if (g && g.mode === 'cpu' && (g.phase === 'serve' || g.phase === 'rally')) {
    const me = g.me, w = v === 'punto' || v === 'vinci' ? me : 1 - me; if (v === 'vinci' || v === 'persa') { g.score[w] = Math.max(g.score[w], g.win - 1); if (g.score[1 - w] >= g.win - 1) g.score[1 - w] = g.win - 2; }
    g.awardPoint(w, 'miss'); ctx.resume(); return;
  }
  apply(g); refreshDev(); ctx.changed(); if (!$('menuDev').hidden) renderDev(); if (!$('pause').hidden) renderMatch(g);
}
// a ogni partita nuova: gli aiuti accesi valgono solo contro il computer
export function apply(g) {
  if (!g || (g.mode !== 'cpu' && g.mode !== 'training')) return; g.slow = S.slow; if (S.free && !g.free) { g.free = true; g.energy[g.me] = CHARGES; } else if (!S.free && g.free && !g.tryOut) g.free = false;
}
// Pilota automatico: segue la palla e fa ogni volta un gesto diverso
let plan = null;
export function drive(g, input) {
  if (!S.auto || !g || g.mode === 'online' || g.mode === 'watch') return input;
  const me = g.me, b = g.ball, r = g.rally, back = me === 0 ? 1 : -1, R = Math.random;
  if (!plan || plan.id !== g.rallyId || plan.ph !== g.phase) plan = { id: g.rallyId, ph: g.phase, t: performance.now(), sw: { fwd: R() < 0.2 ? -6 - R() * 4 : 5 + R() * 14, lat: (R() - 0.5) * 16 }, st: { x: R() * 2 - 1, y: R() * 2 - 1 }, x: R() - 0.5 };
  const near = r && r.hitter !== me && r.bounces && r.bounces[me] === 1 && b.z * back > 1.25;
  return { target: () => (g.phase === 'serve' ? { x: plan.x, z: back * 1.7 } : { x: b.x, z: back * (near ? 1.4 : 1.95) }), swing: () => plan.sw, takeServe: () => (g.phase === 'serve' && g.server === me && performance.now() - plan.t > 900 ? plan.st : null), takeSuper: () => (R() < 0.01 ? Pr.superSet()[Math.floor(R() * 3)] : ''), set serveMode(v) { /* */ } };
}
let ft = 0, fn = 0;
function fps() { const el = $('fps'); el.hidden = !S.fps; }
export function frame(now) { if (!S.fps) return; fn++; if (now - ft >= 500) { $('fps').textContent = `${Math.round(fn * 1000 / (now - ft))} fps`; ft = now; fn = 0; } }
