// Serpentara Smash — pagine del menu: giocatore, missioni, album, negozio,
// torneo, scelta del campo, figurine e premi di fine partita.

import { PLACES } from './places.js';
import { CARDS, SERIES, seriesOf, cardPos } from './album.js';
import { PLAY } from './palazzi.js';
import { skinOf, BALLS } from './look.js';
import { MEDALS, MED_LV, MED_COL, MED_TOK } from './medals.js';
import * as Pr from './progress.js';
import * as A from './audio.js';

const $ = (id) => document.getElementById(id);
export const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const stars = (n, m = 3) => `<span class="stars">${'★'.repeat(n)}<i>${'★'.repeat(Math.max(0, m - n))}</i></span>`;
const TOK = '<i class="coin"></i>';

let ctx = null, tab = 'luoghi', kind = 'skin', shown = null, pickId = '', showForm = 0;
const photos = new Map();          // foto 3D delle figurine, fatte dalla mappa
let queue = [], busy = false;

export function initMenu(c) {
  ctx = c;
  $('btnProfile').addEventListener('click', () => c.showPage('menuProfile'));
  $('btnAlbum').addEventListener('click', () => c.showPage('menuAlbum'));
  $('btnShop').addEventListener('click', () => c.showPage('menuShop'));
  $('btnCup').addEventListener('click', () => c.showPage('menuCup'));
  $('btnFeats').addEventListener('click', () => c.showPage('menuFeats'));
  $('btnPlay').addEventListener('click', () => c.showPage('menuPlay'));
  $('albumTabs').addEventListener('click', (e) => { const b = e.target.closest('[data-s]'); if (b) { tab = b.dataset.s; renderAlbum(); } });
  $('albumGrid').addEventListener('click', (e) => { const b = e.target.closest('[data-c]'); if (b) openCard(CARDS.find((k) => k.id === b.dataset.c)); });
  $('shopTabs').addEventListener('click', (e) => { const b = e.target.closest('[data-k]'); if (b) { kind = b.dataset.k; pickId = ''; renderShop(); } });
  $('shopGrid').addEventListener('click', (e) => { const b = e.target.closest('[data-i]'); if (b) { pickId = b.dataset.i; showForm = 0; A.play('count', 0.5); renderShop(); } });
  $('collInfo').addEventListener('click', (e) => { const f = e.target.closest('[data-f]'); if (f) { showForm = +f.dataset.f; A.play('count', 0.6); renderShop(); return; } if (e.target.closest('[data-gift]')) { c.gift(pickId); return; } if (e.target.closest('[data-go]')) shopClick(pickId); });
  $('featTabs').addEventListener('click', (e) => { const b = e.target.closest('[data-g]'); if (b) { fTab = b.dataset.g; renderFeats(); } });
  $('featList').addEventListener('click', (e) => { const b = e.target.closest('[data-show]'); if (b) { pickId = b.dataset.show; kind = Pr.kindOf(pickId); c.showPage('menuShop'); } });
  // appena apparso ignora i tocchi: erano per la schermata che c'era sotto
  $('unlock').addEventListener('click', (e) => { if (performance.now() - unlockAt < 400) e.stopPropagation(); }, true);
  setTimeout(() => { if (!$('menuMain').hidden) renderMain(); }, 0);   // dopo il controllo delle imprese già compiute
  $('unlockOk').addEventListener('click', () => nextUnlock()); $('unlockUse').addEventListener('click', () => { const it = unlocks[0] && unlocks[0].it; if (it) { Pr.equip(it.id); ctx.look(); if (Pr.kindOf(it.id) === 'skin') ctx.syncSkin(it.v); } nextUnlock(); });
  // la vetrina si gira col dito o col mouse
  let grab = null; const st = $('collStage');
  for (const el of [st, $('unlock')]) {
    el.addEventListener('pointerdown', (e) => { if (!e.target.closest('button')) grab = e.clientX; });
    window.addEventListener('pointermove', (e) => { if (grab !== null) { ctx.vetrina.spin += (e.clientX - grab) * 0.006; ctx.vetrina.drag = (e.clientX - grab) * 0.003; grab = e.clientX; } });
    window.addEventListener('pointerup', () => { grab = null; }); window.addEventListener('pointercancel', () => { grab = null; });
  }
  window.addEventListener('resize', () => placeStage());
  $('courts').addEventListener('click', (e) => { const b = e.target.closest('[data-p]'); if (b && !b.disabled) { Pr.state.court = b.dataset.p; Pr.save(); renderCourts(); } });
  $('cupBody').addEventListener('click', (e) => { const b = e.target.closest('[data-cup]'); if (!b) return; if (b.dataset.cup === 'start') { Pr.cupStart(); A.play('go'); renderCup(); } else c.start({ cup: true }); });
  $('figOk').addEventListener('click', closeCard);
  $('cardModal').addEventListener('click', (e) => { if (e.target.id === 'cardModal') closeCard(); });
  window.addEventListener('keydown', (e) => { if (!$('unlock').hidden && (e.code === 'Escape' || e.code === 'Enter' || e.code === 'Space')) { e.preventDefault(); e.stopImmediatePropagation(); nextUnlock(); } }, true);
  window.addEventListener('keydown', (e) => { if (!$('cardModal').hidden && (e.code === 'Escape' || e.code === 'Enter' || e.code === 'Space')) { e.preventDefault(); e.stopImmediatePropagation(); closeCard(); } }, true);
}

export function renderPage(id) {
  if (id !== 'menuShop') stage(null);
  if (id === 'menuFeats') renderFeats();
  if (id === 'menuMain') renderMain();
  else if (id === 'menuAlbum') renderAlbum();
  else if (id === 'menuShop') renderShop();
  else if (id === 'menuCup') renderCup();
  else if (id === 'menuPlay') renderCourts();
  else if (id === 'menuProfile') renderProfile();
}

// ------------------------------------------------------------ menu principale
export function renderMain() {
  const l = Pr.level(), d = Pr.daily();
  $('plLevel').textContent = l.l; $('plTitle').textContent = l.title; $('plXp').style.width = Math.round(l.xp / l.need * 100) + '%';
  $('plTokens').innerHTML = TOK + many(Pr.state.tokens);
  $('playSub').textContent = `campo: ${PLACES[courtIndex()].name}`;
  $('dailySub').innerHTML = `${esc(d.place.game.name)} ${stars(d.stars)}`;
  const run = Pr.state.cup.run;
$('cupSub').textContent = !Pr.cupOpen() ? (n4() === 1 ? 'manca 1 campione' : `mancano ${n4()} campioni`) : run ? `in corso: ${Pr.ROUNDS[run.round].toLowerCase()}` : Pr.state.cup.won ? `coppe vinte: ${Pr.state.cup.won}` : 'otto giocatori, una coppa';
  $('albumSub').textContent = `${Pr.cardCount()} / ${CARDS.length} figurine${Pr.state.signals.length ? ` · ${Pr.state.signals.length} sulla mappa` : ''}`;
  const can = Pr.ITEMS.filter((i) => i.price && !Pr.has(i) && i.price <= Pr.state.tokens).length;
  $('goalBox').innerHTML = goalLine();
  $('palSub').textContent = Pr.palCount() ? `${Pr.palCount()} su ${PLAY.length} conquistati` : 'scegli casa tua e conquista';
  $('roofSub').textContent = !Pr.state.base ? 'scegli casa tua sulla mappa' : Pr.state.dif.best ? `serata record: ${Pr.state.dif.best} ospiti` : 'arredalo e invita gli amici';
  $('featSub').textContent = `${Object.keys(Pr.state.feats).length} su ${Pr.FEATS.length}, ${Pr.medalSum()} medaglie`;
  const T = Pr.equipped('title'); if (T.v) $('plTitle').textContent = T.v;
  $('shopSub').textContent = can ? `${can} ${can === 1 ? 'oggetto alla tua portata' : 'oggetti alla tua portata'}` : 'racchette, aure, scie';
  $('missions').innerHTML = missionsHtml();
}
const n4 = () => Math.max(0, Pr.CUP_NEED - PLACES.filter((p, i) => Pr.champStars(i) > 0).length);
const missionsHtml = () => '<div class="label">Missioni di oggi</div>' + Pr.missions().map((m) => `<div class="mis${m.done ? ' done' : ''}"><span>${esc(m.text)}</span><b>${m.done ? 'fatta' : m.n > 1 ? `${m.v}/${m.n}` : `+${Pr.MISSION_PRIZE}`}</b><i style="width:${Math.round((m.done ? 1 : m.v / m.n) * 100)}%"></i></div>`).join('');

export function courtIndex() {
  const i = PLACES.findIndex((p) => p.id === Pr.state.court);
  if (i >= 0 && Pr.unlocked(i)) return i;
  const n = Pr.nextPlace(); return Pr.unlocked(n) ? n : n - 1;
}
function renderCourts() {
  const c = courtIndex();
  $('courts').innerHTML = PLACES.map((p, i) => { const ok = Pr.unlocked(i);
    return `<button data-p="${p.id}" class="${i === c ? 'on' : ''}" ${ok ? '' : 'disabled'} style="--c:${p.col[0]};--d:${p.col[1]}">${esc(p.name)}<small>${ok ? (p.zona === 'S1' ? 'Serpentara 1' : p.zona === 'S2' ? 'Serpentara 2' : 'confine ovest') : 'bloccato'}</small></button>`; }).join('');
}

function renderProfile() {
  const l = Pr.level(), T = Pr.state.tot;
  const row = (a, b) => `<tr><td>${a}</td><td>${b}</td></tr>`;
  $('profileBody').innerHTML = `<div class="lvbig"><span class="lv">${l.l}</span><div><b>${l.title}</b><i class="xp"><i style="width:${Math.round(l.xp / l.need * 100)}%"></i></i><small>${l.xp} / ${l.need} punti esperienza</small></div></div>`
    + missionsHtml()
    + '<div class="label mt2">Numeri</div><table class="tot">'
    + row('Aura', `<b class="au">${Pr.auraPoints().toLocaleString('it-IT')}</b>`) + row('Palazzi', `${Pr.palCount()} / ${PLAY.length} (${Pr.palFloors()} piani)`) + row('Imprese', `${Object.keys(Pr.state.feats).length} / ${Pr.FEATS.length}`)
    + row('Stelle', `${Pr.totalStars()} / ${Pr.MAX_STARS}`) + row('Figurine', `${Pr.cardCount()} / ${CARDS.length}`) + row('Coppe', Pr.state.cup.won) + row('Partite', `${T.games} (${T.wins} vinte)`)
    + row('Schiacciate', T.smashes) + row('Colpi perfetti', T.perfects) + row('Ace', T.aces) + row('Scambio più lungo', T.longest) + row('Colpo più veloce', T.top ? T.top + ' km/h' : '–') + row('Sfide del giorno giocate', Pr.state.days) + '</table>';
}

// ------------------------------------------------------------ album
function renderAlbum() {
  $('albumCount').textContent = `${Pr.cardCount()} / ${CARDS.length}`;
  $('albumTabs').innerHTML = SERIES.map((s) => `<button data-s="${s.id}" class="${s.id === tab ? 'on' : ''}" style="--c:${s.col}">${s.name}<small>${Pr.seriesCount(s.id)}/${Pr.seriesTotal(s.id)}</small></button>`).join('');
  const s = SERIES.find((q) => q.id === tab), full = Pr.seriesCount(tab) === Pr.seriesTotal(tab);
  $('albumInfo').innerHTML = `${esc(s.sub)}. Serie completa: <b>${esc(s.prize.text)}</b>${full ? ' (tuo!)' : ''}.` + (Pr.state.signals.length ? ` <b class="v">${Pr.state.signals.length === 1 ? 'Un segnale ti aspetta' : Pr.state.signals.length + ' segnali ti aspettano'} sulla mappa.</b>` : ' Dopo ogni partita ne compaiono altri sulla mappa.');
  queue = [];
  $('albumGrid').innerHTML = CARDS.filter((c) => c.s === tab).map((c, i) => (Pr.state.cards[c.id] ? `<button class="mini${c.rare ? ' rare' : ''}" data-c="${c.id}" style="--c:${s.col}"><img data-ph="${c.id}" alt=""><span>${esc(c.name)}</span></button>`
    : `<div class="mini no"><em>${i + 1}</em><span>?</span></div>`)).join('');
  for (const im of $('albumGrid').querySelectorAll('[data-ph]')) photo(im.dataset.ph, (u) => { im.src = u; });
}

// foto 3D del posto: una alla volta, per non bloccare il menu
function photo(id, cb) {
  if (photos.has(id)) { cb(photos.get(id)); return; }
  queue.push([id, cb]);
  if (!busy) { busy = true; requestAnimationFrame(next); }
}
function next() {
  const q = queue.shift();
  if (!q) { busy = false; return; }
  const [id, cb] = q;
  if (!photos.has(id) && ctx.hub.ready) {
    const c = CARDS.find((k) => k.id === id), p = cardPos(c, ctx.hub.world);
    if (p) try { photos.set(id, ctx.hub.photo(p, c)); } catch (e) { console.error(e); }
  }
  if (photos.has(id)) cb(photos.get(id));
  setTimeout(() => requestAnimationFrame(next), 10);
}

function figHtml(c) {
  const s = seriesOf(c), n = CARDS.filter((k) => k.s === c.s).indexOf(c) + 1;
  return `<div class="ph"><img id="figImg" alt=""></div><div class="fk">${s.name} · ${n}/${Pr.seriesTotal(c.s)}${c.rare ? ' · RARA' : ''}</div><h3>${esc(c.name)}</h3>`
    + (c.years ? `<div class="fy">${esc(c.years)}</div>` : '') + `<p>${esc(c.text)}</p>` + (c.street ? `<div class="fs">${esc(c.street)}</div>` : '');
}
export function openCard(c, res) {
  shown = c;
  const s = seriesOf(c), f = $('fig');
  f.className = 'fig' + (c.rare ? ' rare' : '') + (res ? ' new' : ''); f.style.setProperty('--c', s.col);
  f.innerHTML = figHtml(c);
  photo(c.id, (u) => { const im = $('figImg'); if (im && shown === c) im.src = u; });
  $('figPrize').innerHTML = res ? rewardLine(res) + (res.series ? `<b class="v">Serie ${esc(res.series.name)} completa! Hai sbloccato: ${esc(res.series.prize.text)}.</b>` : '') + (res.missions ? `<span>Missione: ${res.missions.map(esc).join(', ')}</span>` : '') : '';
  $('figOk').textContent = res ? 'Metti nell\'album' : 'Chiudi';
  ctx.hub.locked = true;
  $('cardModal').hidden = false;
  if (res) A.play(res.series ? 'win' : c.rare ? 'milestone' : 'target');
}
function closeCard() { $('cardModal').hidden = true; shown = null; ctx.hub.locked = false; renderMain(); const n = Pr.takeNew(); if (n.length) { ctx.hub.locked = true; showUnlocks(n, () => { ctx.hub.locked = false; }); } }
const rewardLine = (r) => `<span>${r.xp ? `+${r.xp} esperienza` : ''}${r.tokens ? ` &nbsp;${TOK}+${r.tokens}` : ''}</span>` + (r.level ? `<b class="v">Livello ${r.level}!</b>` : '');

// ------------------------------------------------------------ collezione
// disegno piccolo di un oggetto per l'elenco (quello vero è nella vetrina 3D)
export function swatch(it) {
  const k = Pr.kindOf(it.id);
  if (k === 'skin') { const q = skinOf(it.v); return `<i class="sw pad p${q.k}" style="--a:${q.a};--b:${q.b};--c:${q.c}"></i>`; }
  if (k === 'aura') return `<i class="sw au-${it.v}"></i>`;
  if (k === 'title') return `<i class="sw ti">T</i>`;
  if (k === 'ball') return `<i class="sw ball b-${it.v}" style="--c:${(BALLS[it.v] || BALLS.base).c}"></i>`;
  if (k === 'table') return `<i class="sw tab t-${it.v || 'base'}"></i>`;
  if (k === 'trail') {
    const D = { cometa: 'M4 34Q30 34 54 8', doppia: 'M4 28Q30 26 52 5M8 35Q34 33 56 12', serpente: 'M4 32q6-12 12-3t12-4 12-6 14-11', elica: 'M4 34C14 14 20 40 30 22S46 24 54 8M4 24C14 40 22 14 32 28S46 8 54 8', fulmine: 'M4 34l12-9 3 6 12-12 4 6 9-12 4 3 6-8' };
    const col = { spettro: 'url(#rb)', elica: '#37ff8b', fulmine: '#c8f6ff' }[it.v] || '#ff9f43', dash = { pixel: '5 5', treno: '9 2' }[it.v];
    return `<svg class="sw" viewBox="0 0 60 40"><defs><linearGradient id="rb"><stop stop-color="#b46bff"/><stop offset=".35" stop-color="#2ef2ff"/><stop offset=".65" stop-color="#b8ff3c"/><stop offset="1" stop-color="#ff4d6d"/></linearGradient></defs><path d="${D[it.v] || 'M4 32Q30 30 54 8'}" fill="none" stroke="${col}" stroke-width="${{ cometa: 7, pixel: 6, treno: 6, spettro: 6 }[it.v] || 3}"${dash ? ` stroke-dasharray="${dash}"` : ''} stroke-linecap="${dash ? 'butt' : 'round'}"/>${it.v === 'scintille' ? '<g fill="#ffd98a"><circle cx="16" cy="22" r="1.6"/><circle cx="28" cy="33" r="1.4"/><circle cx="37" cy="13" r="1.8"/><circle cx="44" cy="26" r="1.3"/></g>' : ''}<circle cx="54" cy="8" r="4.5" fill="#fff"/></svg>`;
  }
  return `<i class="sw joy j-${it.v}"></i>`;
}
const looks = () => ({ skin: Pr.equipped('skin').v, aura: Pr.equipped('aura').v, ball: Pr.equipped('ball').v, form: Pr.formOf(Pr.equipped('skin').id) });
const POW = { comune: 0.4, rara: 0.8, epica: 1.2, leggendaria: 1.8, mitica: 2.4 };
// accende (o spegne) la vetrina 3D dietro alla pagina
function stage(it, box, form) {
  const V = ctx.vetrina; if (!it) { V.on = false; document.body.classList.remove('stage'); return; }
  const R = Pr.RARITY[it.r]; if (box) V.box = box;
  V.show({ id: it.id, kind: Pr.kindOf(it.id), v: it.v || 'base', form: Pr.kindOf(it.id) === 'skin' ? form || Pr.formOf(it.id) : 0 }, R.col, looks(), POW[it.r]); V.on = true; document.body.classList.add('stage');
}
function placeStage() {
  if ($('menuShop').hidden || !ctx.vetrina.on) return;
  const r = $('collStage').getBoundingClientRect(); if (r.width) ctx.vetrina.box = { x: (r.left + r.width / 2) / innerWidth, y: (r.top + r.height / 2) / innerHeight, w: r.width / innerWidth * 0.92, h: r.height / innerHeight * 0.9 };
}
function renderShop() {
  $('shopTokens').innerHTML = TOK + many(Pr.state.tokens);
  const all = Pr.ITEMS.filter((i) => Pr.kindOf(i.id) === kind).sort((a, b) => !!a.gift - !!b.gift), eq = Pr.equipped(kind).id;
  if (!all.some((i) => i.id === pickId)) pickId = eq;
  $('shopTabs').innerHTML = Pr.KINDS.map((k) => { const l = Pr.ITEMS.filter((i) => Pr.kindOf(i.id) === k.id); return `<button data-k="${k.id}" class="${k.id === kind ? 'on' : ''}">${k.name}<small>${l.filter(Pr.has).length}/${l.length}</small></button>`; }).join('');
  $('shopGrid').innerHTML = all.map((i) => {
    const has = Pr.has(i), on = eq === i.id, gate = !has && Pr.gated(i), buy = i.price && !has && !gate, can = buy && Pr.state.tokens >= i.price;
    return `<button data-i="${i.id}" style="--r:${Pr.RARITY[i.r].col}" class="item r-${i.r}${on ? ' on' : ''}${i.id === pickId ? ' sel' : ''}${has ? '' : ' no'}${can ? ' can' : ''}">${swatch(i)}<b>${esc(i.name)}</b><small>${on ? 'in uso' : has ? Pr.RARITY[i.r].name : buy ? TOK + i.price : '<i class="lk"></i>' + (gate ? 'livello ' + Pr.gateOf(i) : Pr.RARITY[i.r].name)}</small></button>`;
  }).join('');
  const it = Pr.itemById(pickId), has = Pr.has(it), R = Pr.RARITY[it.r], f = it.feat && Pr.featById(it.feat), on = eq === it.id, gate = !has && Pr.gated(it), sk = kind === 'skin', fm = sk ? Pr.formOf(it.id) : 0, view = showForm || (has ? fm : 3);
  $('collInfo').style.setProperty('--r', R.col);
  $('collInfo').innerHTML = `<div class="rar">${R.name}${it.free ? '' : `<span>+${R.aura} Aura</span>`}</div><h3>${esc(it.name)}</h3>${it.text ? `<p>${esc(it.text)}</p>` : ''}`
    + (sk ? formPips(it, has ? fm : 0, view) : '')
    + (gate ? `<div class="gate"><i class="lk"></i>Gli oggetti di rarità ${R.name.toLowerCase()} si aprono al livello ${Pr.gateOf(it)}. Sei al ${Pr.level().l}.</div>` : '')
    + (has ? '' : f ? `<div class="how"><b>Impresa: ${esc(f.name)}</b><small>${esc(f.text)}</small>${bar(f)}</div>` : it.price ? '' : `<div class="how"><small>${esc(Pr.howTo(it))}</small></div>`)
    + (on ? '<span class="inuse">In uso</span>' : has ? '<button data-go class="primary">Usa</button>' : it.price && !gate ? `<button data-go class="${Pr.state.tokens >= it.price ? 'primary' : 'line'}">${Pr.state.tokens >= it.price ? 'Prendi' : 'Ti mancano ' + (it.price - Pr.state.tokens)} ${Pr.state.tokens >= it.price ? `<span class="tok">${TOK}${it.price}</span>` : TOK}</button>` : '') + (it.price && !gate && ctx.canGift && ctx.canGift() ? '<button data-gift class="ghost">Regalalo a un amico</button>' : '');
  stage(it, null, view); placeStage();
}
// le tre forme di una racchetta: si toccano per vederle in anteprima
function formPips(it, fm, view) {
  const F = Pr.RARITY[it.r].forms, w = Pr.formWins(it.id), nx = fm === 1 ? F[0] : fm === 2 ? F[1] : 0;
  return `<div class="forms">${['I', 'II', 'III'].map((n, i) => `<button data-f="${i + 1}" class="${i < fm ? 'got' : ''}${view === i + 1 ? ' on' : ''}">Forma ${n}<small>${i ? F[i - 1] + (F[i - 1] === 1 ? ' vittoria' : ' vittorie') : 'spenta'}</small></button>`).join('')}</div>`
    + (nx ? `<div class="how"><small>Vinci con questa racchetta per ${fm === 1 ? 'accenderla' : 'completarla'}</small><span class="fb"><i style="width:${Math.round(w / nx * 100)}%"></i></span><em>${w} / ${nx}</em></div>` : '');
}
function shopClick(id) {
  const it = Pr.itemById(id); if (!it) return;
  if (!Pr.has(it)) {
    if (!it.price || Pr.gated(it)) { ctx.toast(Pr.howTo(it)); return; }
    if (!Pr.buy(id)) { ctx.toast(`Ti mancano ${it.price - Pr.state.tokens} gettoni`); return; }
    A.play('milestone'); ctx.vetrina.pop = 0;
  }
  Pr.equip(id); showForm = 0; ctx.look(); renderShop();
  if (Pr.kindOf(id) === 'skin') ctx.syncSkin(it.v);
}

// il prossimo traguardo, nel menu e a fine partita
export function goalLine() {
  const g = Pr.nextGoal(); if (!g) return ''; const col = g.it ? Pr.RARITY[g.it.r].col : g.col;
  return `<div class="goal" style="--r:${col}">${g.it ? swatch(g.it) : `<i class="sw ti">${g.n}</i>`}<span><small>Prossimo traguardo</small><b>${esc(g.text)}</b><span class="fb"><i style="width:${Math.round(Math.min(1, g.v / g.n) * 100)}%"></i></span><small>${esc(g.sub)}</small></span><u>${esc(g.prize)}${g.n > 1 ? `<small>${g.v} / ${g.n}</small>` : ''}</u></div>`;
}

// ------------------------------------------------------------ imprese
let fTab = 'Gioco';
const LOCK = '<i class="sw ti lkd">?</i>';
const medal = (l) => `<svg class="md" viewBox="0 0 40 46" style="--m:${l ? MED_COL[l - 1] : '#4a4570'}" aria-hidden="true"><path class="rb" d="M12 2h16l-4 16h-8z"/><path class="di" d="M20 14l12 7v14l-12 7-12-7V21z"/><text x="20" y="33">${l || ''}</text></svg>`;
function medalsHtml() {
  return '<p class="small-t left">Contano tutto quello che fai, da sempre. Ognuna ha cinque gradi, dal bronzo al diamante.</p><div class="feats meds">' + MEDALS.map((m) => {
    const v = Pr.medalVal(m), l = Pr.medalOf(m), n = m.n[l], a = l ? m.n[l - 1] : 0;
    return `<div class="feat med${l >= 5 ? ' done' : ''}" style="--r:${l ? MED_COL[l - 1] : '#6b6596'}">${medal(l)}<span class="ft"><b>${m.name}</b><small>${esc(m.one)}</small><span class="fb"><i style="width:${n ? Math.round(Math.max(0, Math.min(1, (v - a) / (n - a))) * 100) : 100}%"></i></span><em>${v.toLocaleString('it-IT')}${n ? ' / ' + n.toLocaleString('it-IT') : ''}${m.unit ? ' ' + m.unit : ''}</em></span><span class="fp"><u>${l ? MED_LV[l - 1] : 'Da iniziare'}</u>${n ? `<small>${MED_LV[l]}</small><small>${TOK}${MED_TOK[l]}</small>` : '<small>al massimo</small>'}</span></div>`;
  }).join('') + '</div>';
}
const bar = (f) => { const v = Math.min(f.n, f.v()); return `<span class="fb"><i style="width:${Math.round(v / f.n * 100)}%"></i></span><em>${f.n > 1 ? `${v} / ${f.n}${f.unit ? ' ' + f.unit : ''}` : Pr.featDone(f.id) ? 'fatta' : 'da fare'}</em>`; };
function renderFeats() {
  const done = Object.keys(Pr.state.feats).length, ms = Pr.medalSum(), mt = MEDALS.length * 5, G = ['Medaglie', ...new Set(Pr.FEATS.map((f) => f.g))], cnt = (g) => (g === 'Medaglie' ? [ms, mt] : [Pr.FEATS.filter((f) => f.g === g && Pr.featDone(f.id)).length, Pr.FEATS.filter((f) => f.g === g).length]);
  if (!G.includes(fTab)) fTab = G[0];
  $('featCount').textContent = `${done} / ${Pr.FEATS.length}`; const all = Math.floor((done + ms) / (Pr.FEATS.length + mt) * 100);
  $('featHead').innerHTML = `<div class="fhead"><b>${all}%</b><span><span class="fb"><i style="width:${all}%"></i></span><small>${done} imprese su ${Pr.FEATS.length}, ${ms} gradi di medaglia su ${mt}</small></span></div>`;
  $('featTabs').innerHTML = G.map((g) => { const [a, b] = cnt(g); return `<button data-g="${g}" class="${g === fTab ? 'on' : ''}${a === b ? ' full' : ''}">${g}<small>${a}/${b}</small></button>`; }).join('');
  if (fTab === 'Medaglie') { $('featList').innerHTML = medalsHtml(); return; }
  const L = Pr.FEATS.filter((f) => f.g === fTab).sort((a, b) => Pr.featDone(a.id) - Pr.featDone(b.id) || Pr.RARITY[a.r].aura - Pr.RARITY[b.r].aura || b.v() / b.n - a.v() / a.n);
  $('featList').innerHTML = `<p class="small-t left">${fTab === 'Segrete' ? 'Cosa chiedono lo scopri solo quando le hai fatte. C\'è un indizio.' : 'Ognuna sblocca un oggetto che non si può comprare. Se il livello non basta ancora, l\'oggetto ti aspetta.'}</p>` + [fTab].map(() => '<div class="feats">' + L.map((f) => {
    if (f.hid && !Pr.featDone(f.id)) return `<div class="feat r-${f.r}" style="--r:${Pr.RARITY[f.r].col}">${LOCK}<span class="ft"><b>Impresa segreta</b><small>${esc(f.hid)}</small></span><span class="fp"><u>${Pr.RARITY[f.r].name}</u><small>${TOK}${f.tok}</small></span></div>`;
    const it = Pr.featItem(f), d = Pr.featDone(f.id), R = Pr.RARITY[f.r];
    return `<button class="feat r-${f.r}${d ? ' done' : ''}" data-show="${it.id}" style="--r:${R.col}">${swatch(it)}<span class="ft"><b>${esc(f.name)}</b><small>${esc(f.text)}</small>${bar(f)}</span><span class="fp"><u>${R.name}</u>${esc(it.name)}<small>${TOK}${f.tok}</small>${Pr.gated(it) ? `<small class="lvg"><i class="lk"></i>livello ${Pr.gateOf(it)}</small>` : ''}</span></button>`;
  }).join('') + '</div>').join('');
}

// ------------------------------------------------------------ presentazione degli sblocchi
// Uno alla volta, a tutto schermo, con l'oggetto vero in 3D.
// numeri grandi: 12.500 fino a un milione, poi 2,5 mln
export const many = (n) => (n < 1e6 ? Math.floor(n).toLocaleString('it-IT', { useGrouping: 'always' }) : `${(Math.floor(n / 1e5) / 10).toLocaleString('it-IT')} mln`);
const SHOW = 6;                                    // quanti sblocchi uno per uno: con un regalo enorme si vedono i più rari
let unlocks = [], unlockDone = null, unlockAt = 0, unlockMore = 0;
export function showUnlocks(list, done) {
  unlocks = list.map((q) => (q.it ? q : { it: q })).sort((a, b) => Pr.RARITY[a.it.r].aura - Pr.RARITY[b.it.r].aura); unlockDone = done; unlockMore = Math.max(0, unlocks.length - SHOW); unlocks = unlocks.slice(-SHOW);
  if (!unlocks.length) { if (done) done(); return; }
  drawUnlock();
}
export const unlocking = () => !$('unlock').hidden;
function drawUnlock() {
  unlockAt = performance.now(); const { it, form } = unlocks[0], R = Pr.RARITY[it.r], skin = Pr.kindOf(it.id) === 'skin', K = Pr.KINDS.find((k) => k.id === Pr.kindOf(it.id));
  const el = $('unlock'); el.style.setProperty('--r', R.col); el.className = 'overlay r-' + it.r; el.hidden = false; void el.offsetWidth; el.classList.add('go');
  $('unlockRar').textContent = form ? `Forma ${form === 3 ? 'III' : 'II'}` : `${K.one} ${R.name}`; $('unlockName').textContent = it.name;
  $('unlockText').textContent = form === 3 ? 'Adesso è al massimo.' : form === 2 ? `Si è accesa. Con ${R.forms[1]} vittorie arriva al massimo.` : skin ? `${it.text} Per ora è spenta: si accende dopo ${R.forms[0]} vittorie.` : it.text || '';
  $('unlockAura').textContent = `+${form ? Math.round(R.aura / 2) : R.aura} Aura`; $('unlockUse').hidden = !!form || Pr.equipped(Pr.kindOf(it.id)).id === it.id;
  $('unlockOk').textContent = unlocks.length > 1 ? `Avanti (${unlocks.length - 1})` : 'Chiudi';
  stage(it, { x: 0.5, y: innerHeight > innerWidth ? 0.36 : 0.38, w: 0.86, h: 0.52 }, form || (skin ? Pr.formOf(it.id) : 0));
  A.play(R.aura >= 250 ? 'win' : 'milestone'); document.body.classList.add('unlocking');
}
function nextUnlock() {
  unlocks.shift(); if (unlocks.length) { drawUnlock(); return; }
  $('unlock').hidden = true; document.body.classList.remove('unlocking'); stage(null); if (!$('menuShop').hidden && !$('lobby').hidden) renderShop(); if (unlockMore) ctx.toast(`E altri ${unlockMore} oggetti: li trovi nella Collezione`); unlockMore = 0; const d = unlockDone; unlockDone = null; if (d) d();
}

// ------------------------------------------------------------ torneo
function renderCup() {
  const B = $('cupBody'), run = Pr.state.cup.run, nm = (k) => (k === -1 ? esc(ctx.myName()) : esc(PLACES[k].champ.name));
  const cups = Pr.state.cup.won ? `<p class="lead">Coppe vinte: <b class="v">${Pr.state.cup.won}</b></p>` : '';
  if (!Pr.cupOpen()) { B.innerHTML = `<p class="lead">Otto giocatori, eliminazione diretta a 7 punti e finale al Semicerchio. Per iscriverti devi aver battuto <b>${Pr.CUP_NEED}</b> campioni sulla mappa: ${n4() === 1 ? 'ne manca 1' : `ne mancano ${n4()}`}.</p>`; return; }
  if (!run) { B.innerHTML = `${cups}<p class="lead">Otto giocatori, tre turni, partite a 7 punti. La finale è al Semicerchio. In palio 150 gettoni e, la prima volta, l'esultanza Coppa.</p><button class="primary wide" data-cup="start">Sorteggia il tabellone</button>`; return; }
  const cols = [];
  for (let r = 0; r <= 2; r++) {
    const list = r <= run.round ? Pr.cupAlive(r) : null, won = r < run.round ? Pr.cupAlive(r + 1) : null, m = [];
    for (let k = 0; k < 4 >> r; k++) {
      const pair = list ? [list[k * 2], list[k * 2 + 1]] : [null, null];
      m.push(`<div class="mt${r === run.round && pair.includes(-1) ? ' now' : ''}">${pair.map((q) => `<span class="${q === -1 ? 'me' : ''}${won && !won.includes(q) ? ' out' : ''}">${q === null ? '…' : nm(q)}</span>`).join('')}</div>`);
    }
    cols.push(`<div class="col"><h4>${Pr.ROUNDS[r]}</h4>${m.join('')}</div>`);
  }
  const o = PLACES[Pr.cupOpponent()];
  B.innerHTML = `<div class="bracket">${cols.join('')}</div><p class="lead"><b>${Pr.ROUNDS[run.round]}</b> contro <b>${esc(o.champ.name)}</b>, ${esc(o.champ.title)}. Campo: ${esc(PLACES[Pr.cupCourt()].name)}.</p><button class="primary wide" data-cup="play">Gioca</button>`;
}

// ------------------------------------------------------------ premi di fine partita
export function showRewards(r) {
  const el = $('endRewards');
  if (!r) { el.hidden = true; return; }
  const l = Pr.level();
  el.innerHTML = `<div class="rw">${rewardLine(r)}</div><i class="xp"><i style="width:${Math.round(l.xp / l.need * 100)}%"></i></i>`
    + (r.feats ? r.feats.map((f) => { const F = Pr.featById(f), R = Pr.RARITY[F.r]; return `<div class="rm feat-ok" style="--r:${R.col}">Impresa ${R.name.toLowerCase()}: <b>${esc(F.name)}</b></div>`; }).join('') : '')
    + (r.opens ? `<div class="rm feat-ok" style="--r:${Pr.RARITY[r.opens].col}">Si aprono gli oggetti di rarità <b>${Pr.RARITY[r.opens].name.toLowerCase()}</b></div>` : '')
    + (r.meds ? r.meds.slice(-4).map((q) => { const m = MEDALS.find((x) => x.id === q.id); return `<div class="rm feat-ok medl" style="--r:${MED_COL[q.lv - 1]}">${medal(q.lv)}Medaglia ${m.name}: <b>${MED_LV[q.lv - 1]}</b></div>`; }).join('') + (r.meds.length > 4 ? `<div class="rm">e altri ${r.meds.length - 4} gradi di medaglia</div>` : '') : '')
    + (r.missions ? r.missions.map((m) => `<div class="rm">Missione compiuta: ${esc(m)}</div>`).join('') : '')
    + (r.signals && r.signals.length ? `<button id="goSignals" class="line sig"><i class="card-ico"></i>${r.signals.length === 1 ? 'Un nuovo segnale' : r.signals.length + ' nuovi segnali'} sulla mappa</button>` : '');
  el.innerHTML += goalLine();
  el.hidden = false;
  const b = $('goSignals'); if (b) b.addEventListener('click', () => ctx.toSignals());
}
export { stars };
