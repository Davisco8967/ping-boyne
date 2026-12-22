// Serpentara Smash — pagine del menu: giocatore, missioni, album, negozio,
// torneo, scelta del campo, figurine e premi di fine partita.

import { PLACES } from './places.js';
import { CARDS, SERIES, seriesOf, cardPos } from './album.js';
import * as Pr from './progress.js';
import * as A from './audio.js';

const $ = (id) => document.getElementById(id);
export const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const stars = (n, m = 3) => `<span class="stars">${'★'.repeat(n)}<i>${'★'.repeat(Math.max(0, m - n))}</i></span>`;
const TOK = '<i class="coin"></i>';

let ctx = null, tab = 'luoghi', kind = 'skin', shown = null;
const photos = new Map();          // foto 3D delle figurine, fatte dalla mappa
let queue = [], busy = false;

export function initMenu(c) {
  ctx = c;
  $('btnProfile').addEventListener('click', () => c.showPage('menuProfile'));
  $('btnAlbum').addEventListener('click', () => c.showPage('menuAlbum'));
  $('btnShop').addEventListener('click', () => c.showPage('menuShop'));
  $('btnCup').addEventListener('click', () => c.showPage('menuCup'));
  $('btnPlay').addEventListener('click', () => c.showPage('menuPlay'));
  $('albumTabs').addEventListener('click', (e) => { const b = e.target.closest('[data-s]'); if (b) { tab = b.dataset.s; renderAlbum(); } });
  $('albumGrid').addEventListener('click', (e) => { const b = e.target.closest('[data-c]'); if (b) openCard(CARDS.find((k) => k.id === b.dataset.c)); });
  $('shopTabs').addEventListener('click', (e) => { const b = e.target.closest('[data-k]'); if (b) { kind = b.dataset.k; renderShop(); } });
  $('shopGrid').addEventListener('click', (e) => { const b = e.target.closest('[data-i]'); if (b) shopClick(b.dataset.i); });
  $('courts').addEventListener('click', (e) => { const b = e.target.closest('[data-p]'); if (b && !b.disabled) { Pr.state.court = b.dataset.p; Pr.save(); renderCourts(); } });
  $('cupBody').addEventListener('click', (e) => { const b = e.target.closest('[data-cup]'); if (!b) return; if (b.dataset.cup === 'start') { Pr.cupStart(); A.play('go'); renderCup(); } else c.start({ cup: true }); });
  $('figOk').addEventListener('click', closeCard);
  $('cardModal').addEventListener('click', (e) => { if (e.target.id === 'cardModal') closeCard(); });
  window.addEventListener('keydown', (e) => { if (!$('cardModal').hidden && (e.code === 'Escape' || e.code === 'Enter' || e.code === 'Space')) { e.preventDefault(); e.stopImmediatePropagation(); closeCard(); } }, true);
}

export function renderPage(id) {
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
  $('plTokens').innerHTML = TOK + Pr.state.tokens;
  $('playSub').textContent = `campo: ${PLACES[courtIndex()].name}`;
  $('dailySub').innerHTML = `${esc(d.place.game.name)} ${stars(d.stars)}`;
  const run = Pr.state.cup.run;
$('cupSub').textContent = !Pr.cupOpen() ? (n4() === 1 ? 'manca 1 campione' : `mancano ${n4()} campioni`) : run ? `in corso: ${Pr.ROUNDS[run.round].toLowerCase()}` : Pr.state.cup.won ? `coppe vinte: ${Pr.state.cup.won}` : 'otto giocatori, una coppa';
  $('albumSub').textContent = `${Pr.cardCount()} / ${CARDS.length} figurine${Pr.state.signals.length ? ` · ${Pr.state.signals.length} sulla mappa` : ''}`;
  const can = Pr.ITEMS.filter((i) => i.price && !Pr.has(i) && i.price <= Pr.state.tokens).length;
  $('shopSub').textContent = can ? `${can} ${can === 1 ? 'oggetto alla tua portata' : 'oggetti alla tua portata'}` : 'racchette, scie, tavoli';
  $('missions').innerHTML = missionsHtml();
}
const n4 = () => Math.max(0, Pr.CUP_NEED - PLACES.filter((p, i) => Pr.champStars(i) > 0).length);
const missionsHtml = () => '<div class="label">Missioni di oggi</div>' + Pr.missions().map((m) => `<div class="mis${m.done ? ' done' : ''}"><span>${esc(m.text)}</span><b>${m.done ? 'fatta' : m.n > 1 ? `${m.v}/${m.n}` : `+${Pr.MISSION_PRIZE}`}</b><i style="width:${Math.round((m.done ? 1 : m.v / m.n) * 100)}%"></i></div>`).join('');

export function courtIndex() {
  const i = PLACES.findIndex((p) => p.id === Pr.state.court);
  return i >= 0 && Pr.unlocked(i) ? i : Pr.nextPlace();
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
    + row('Stelle', `${Pr.totalStars()} / ${Pr.MAX_STARS}`) + row('Figurine', `${Pr.cardCount()} / ${CARDS.length}`) + row('Coppe', Pr.state.cup.won) + row('Partite', `${T.games} (${T.wins} vinte)`)
    + row('Schiacciate', T.smashes) + row('Colpi perfetti', T.perfects) + row('Ace', T.aces) + row('Scambio più lungo', T.longest) + row('Colpo più veloce', T.top ? T.top + ' km/h' : '–') + row('Sfide del giorno giocate', Pr.state.days) + '</table>';
}

// ------------------------------------------------------------ album
function renderAlbum() {
  $('albumCount').textContent = `${Pr.cardCount()} / ${CARDS.length}`;
  $('albumTabs').innerHTML = SERIES.map((s) => `<button data-s="${s.id}" class="${s.id === tab ? 'on' : ''}" style="--c:${s.col}">${s.name}<small>${Pr.seriesCount(s.id)}/${Pr.seriesTotal(s.id)}</small></button>`).join('');
  const s = SERIES.find((q) => q.id === tab), full = Pr.seriesCount(tab) === Pr.seriesTotal(tab);
  $('albumInfo').innerHTML = `${esc(s.sub)}. Serie completa: <b>${esc(s.prize.text)}</b>${full ? ' (tuo!)' : ''}.` + (Pr.state.signals.length ? ` <b class="v">${Pr.state.signals.length === 1 ? 'Un segnale ti aspetta' : Pr.state.signals.length + ' segnali ti aspettano'} sulla mappa.</b>` : ' Gioca per far comparire nuovi segnali sulla mappa.');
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
function closeCard() { $('cardModal').hidden = true; shown = null; ctx.hub.locked = false; renderMain(); }
const rewardLine = (r) => `<span>${r.xp ? `+${r.xp} esperienza` : ''}${r.tokens ? ` &nbsp;${TOK}+${r.tokens}` : ''}</span>` + (r.level ? `<b class="v">Livello ${r.level}!</b>` : '');

// ------------------------------------------------------------ negozio
function swatch(it) {
  const k = Pr.kindOf(it.id);
  if (k === 'skin') return `<i class="sw pad${it.v === 'rainbow' ? ' rb' : ''}" style="--c:${it.v === 'rainbow' ? '#fff' : it.v}"></i>`;
  if (k === 'ball') return `<i class="sw ball" style="--c:${it.v}"></i>`;
  if (k === 'table') return `<i class="sw tab t-${it.v || 'base'}"></i>`;
  if (k === 'trail') return `<svg class="sw" viewBox="0 0 60 40"><path d="${{ base: 'M4 32Q30 30 54 8', cometa: 'M4 34Q30 34 54 8', doppia: 'M4 28Q30 26 52 5M8 35Q34 33 56 12', scintille: 'M4 32Q30 30 54 8', serpente: 'M4 32q6-12 12-3t12-4 12-6 14-11' }[it.v]}" fill="none" stroke="#ff9f43" stroke-width="${it.v === 'cometa' ? 7 : 3}" stroke-linecap="round"/>${it.v === 'scintille' ? '<g fill="#ffd98a"><circle cx="16" cy="22" r="1.6"/><circle cx="28" cy="33" r="1.4"/><circle cx="37" cy="13" r="1.8"/><circle cx="44" cy="26" r="1.3"/></g>' : ''}<circle cx="54" cy="8" r="4.5" fill="#fff"/></svg>`;
  return `<i class="sw joy j-${it.v}"></i>`;
}
function renderShop() {
  $('shopTokens').innerHTML = TOK + Pr.state.tokens;
  $('shopTabs').innerHTML = Pr.KINDS.map((k) => `<button data-k="${k.id}" class="${k.id === kind ? 'on' : ''}">${k.name}</button>`).join('');
  const eq = Pr.equipped(kind).id;
  $('shopGrid').innerHTML = Pr.ITEMS.filter((i) => Pr.kindOf(i.id) === kind).map((i) => {
    const has = Pr.has(i), on = eq === i.id, buy = i.price && !has, can = buy && Pr.state.tokens >= i.price;
    return `<button data-i="${i.id}" class="item${on ? ' on' : ''}${has ? '' : ' no'}${can ? ' can' : ''}">${swatch(i)}<b>${esc(i.name)}</b><small>${on ? 'in uso' : has ? 'usa' : buy ? TOK + i.price : esc(Pr.howTo(i))}</small></button>`;
  }).join('');
}
function shopClick(id) {
  const it = Pr.itemById(id); if (!it) return;
  if (!Pr.has(it)) {
    if (!it.price) { ctx.toast(Pr.howTo(it)); return; }
    if (!Pr.buy(id)) { ctx.toast(`Ti mancano ${it.price - Pr.state.tokens} gettoni`); return; }
    A.play('milestone');
  }
  Pr.equip(id); ctx.look(); renderShop();
  if (Pr.kindOf(id) === 'skin') ctx.syncSkin(id.slice(5));
}

// ------------------------------------------------------------ torneo
function renderCup() {
  const B = $('cupBody'), run = Pr.state.cup.run, nm = (k) => (k === -1 ? esc(ctx.myName()) : esc(PLACES[k].champ.name));
  const cups = Pr.state.cup.won ? `<p class="lead">Coppe vinte: <b class="v">${Pr.state.cup.won}</b></p>` : '';
  if (!Pr.cupOpen()) { B.innerHTML = `<p class="lead">Otto giocatori della Serpentara, partite a eliminazione a 7 punti, finale al Semicerchio. Si apre dopo aver battuto <b>${Pr.CUP_NEED}</b> campioni sulla mappa: ${n4() === 1 ? 'ne manca 1' : `ne mancano ${n4()}`}.</p>`; return; }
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
    + (r.missions ? r.missions.map((m) => `<div class="rm">Missione compiuta: ${esc(m)}</div>`).join('') : '')
    + (r.signals && r.signals.length ? `<button id="goSignals" class="line sig"><i class="card-ico"></i>${r.signals.length === 1 ? 'Un nuovo segnale' : r.signals.length + ' nuovi segnali'} sulla mappa</button>` : '');
  el.hidden = false;
  const b = $('goSignals'); if (b) b.addEventListener('click', () => ctx.toSignals());
}
export { stars };
