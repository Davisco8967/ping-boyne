// Serpentara Smash — super colpi: le tre caselle in partita e la pagina dove si
// sceglie quali portare (Partita veloce o stanza, regole Arcade).

import { SUPERS, superOf } from './shots.js';
import { CHARGES } from './rules.js';
import * as Pr from './progress.js';

const $ = (id) => document.getElementById(id), KEYS = ['Q', 'E', 'R'];
// colore di ognuno: lo stesso della scia in campo
export const SUP_COL = { bolt: '#9ff3ff', boom: '#ff5cf0', ghost: '#b8c8ff', zig: '#b8ff3c', stop: '#ff3b5c', turbo: '#ff9a2e', hook: '#c77dff', mir: '#2ef2ff', met: '#ff6a2e' };
const PATH = {
  bolt: 'M13 2L5 13h6l-1 9 9-12h-6z', boom: 'M4 19C5 8 13 3 18 7c5 5-1 11-7 9M15 20l-4-4 4-4', ghost: 'M6 20V10a6 6 0 0 1 12 0v10l-2-2-2 2-2-2-2 2-2-2zM10 10h.01M14 10h.01',
  zig: 'M12 22l6-5-12-5 12-5-6-5', stop: 'M8 3h8l5 5v8l-5 5H8l-5-5V8zM8 12h8', turbo: 'M3 6l6 6-6 6M9 6l6 6-6 6M15 6l6 6-6 6', hook: 'M5 21V9h13M14 5l4 4-4 4',
  mir: 'M9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0M2.5 12a2 2 0 1 0 4 0a2 2 0 1 0-4 0M17.5 12a2 2 0 1 0 4 0a2 2 0 1 0-4 0', met: 'M11 16a4.5 4.5 0 1 0 9 0a4.5 4.5 0 1 0-9 0M4 3l8 9M4 9l5 6M10 3l6 7',
};
export const icon = (id) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${PATH[id]}"/></svg>`;

// ------------------------------------------------------------ in partita
let shown = '', input = null;
export function initSuper(c) {
  input = c.input; input.superMap = (r) => { const S = Pr.superSet(), now = c.game() ? c.game().armed[c.game().me] : ''; if (r !== 'giro') return S[r] || ''; const i = S.indexOf(now); return i === S.length - 1 ? now : S[i + 1]; };
  const hit = (e) => { const b = e.target.closest('[data-n]'); if (!b) return; e.preventDefault(); e.stopPropagation(); input.superReq = +b.dataset.n; };
  $('superSlots').addEventListener('touchstart', hit, { passive: false }); $('superSlots').addEventListener('mousedown', hit);
  $('superBody').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return; if (b.id === 'superTry') { c.tryOut(); return; } const s = superOf(b.dataset.s); if (!s) return;
    if (!Pr.superPick(s.id)) c.toast(`${s.name} si sblocca al livello ${s.lv}`); renderSuper(); if (c.changed) c.changed();
  });
}
const cls = (el, k, on) => { if (el.classList.contains(k) !== on) el.classList.toggle(k, on); };
export function updateSuper(game) {
  const show = !!game && game.arcade && game.mode !== 'training' && game.mode !== 'watch' && game.phase !== 'over', box = $('superBar'); if (box.hidden === show) box.hidden = !show; if (!show) return;
  const S = Pr.superSet(), key = S.join() + input.mode, L = $('superSlots');
  if (key !== shown) { shown = key; L.innerHTML = S.map((id, i) => `<button data-n="${i}" style="--c:${SUP_COL[id]}" aria-label="${superOf(id).name}">${icon(id)}<b>${superOf(id).name}</b><kbd>${KEYS[i]}</kbd></button>`).join(''); }
  const e = game.energy[game.me], armed = game.armed[game.me], ready = e >= 1 || game.free;
  cls(box, 'ready', ready); cls(box, 'touch', input.mode === 'touch');
  for (let i = 0; i < S.length; i++) cls(L.children[i], 'on', armed === S[i]);
  for (let i = 0; i < CHARGES; i++) { const v = Math.max(0, Math.min(1, e - i)), el = $('superFill' + i), t = `scaleX(${v.toFixed(3)})`; if (el.dataset.t !== t) { el.dataset.t = t; el.style.transform = t; cls(el, 'full', v >= 1); } }
}

// ------------------------------------------------------------ la pagina
export function renderSuper() {
  const S = Pr.superSet(), l = Pr.level().l;
  $('superBody').innerHTML = `<p class="lead">Con le regole Arcade giocando bene ti carichi: schiacciate, effetti, scambi lunghi, ace. Ogni super costa una carica e ne puoi tenere da parte due. Scegline tre: valgono nello scambio e anche in battuta.</p>`
    + `<div class="supers">${SUPERS.map((s) => { const n = S.indexOf(s.id), ok = l >= s.lv; return `<button data-s="${s.id}" class="sup${n >= 0 ? ' on' : ''}${ok ? '' : ' no'}" style="--c:${SUP_COL[s.id]}" aria-pressed="${n >= 0}">${icon(s.id)}<span><b>${s.name}</b><small>${ok ? s.text : `Si sblocca al livello ${s.lv}`}</small></span>${n >= 0 ? `<kbd>${KEYS[n]}</kbd>` : ''}</button>`; }).join('')}</div>`
    + `<button id="superTry" class="primary wide mt">Provali in campo <small>con le cariche infinite</small></button><p class="small-t left">${matchMedia('(pointer: coarse)').matches ? 'In partita tocchi la casella e il super parte al colpo dopo.' : 'In partita premi Q, E o R (oppure il tasto destro per scorrerli) e il super parte al colpo dopo.'} Se cambi idea, premi di nuovo. Il gesto decide dove va; per il Gancio e il Boomerang anche da che parte gira.</p>`;
}
