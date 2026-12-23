// Serpentara Smash — il tetto di casa: regola per gli ospiti, arredi e la
// serata sul tetto, dove gli ospiti salgono uno alla volta sempre più forti.

import { PLAY, LAWS, GRADES, palazzoById } from './palazzi.js';
import { DECOR, decorById } from './decor.js';
import { esc, many } from './menu.js';
import * as Pr from './progress.js';
import * as A from './audio.js';

const $ = (id) => document.getElementById(id);
let ctx = null, armed = '';

let moving = 0;
export function initRoof(c) {
  ctx = c;
  $('roofBody').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    if (b.id === 'moveAsk') { moving = moving ? 0 : 1; render(); return; } if (b.id === 'moveNo') { moving = 0; render(); return; } if (b.id === 'moveNew') { moving = 2; render(); return; }
    if (b.id === 'moveYes') { moving = 0; Pr.moveHouse(); A.play('win', 0.6); ctx.toast('Scegli la tua nuova casa: il primo palazzo è gratis'); c.changed(); c.map(); return; }
    if (b.id === 'roofNight') c.night();
    else if (b.id === 'roofInvite') c.invite();
    else if (b.id === 'roofMove' || b.id === 'roofFind') { moving = 0; c.map(); }
    else if (b.dataset.law !== undefined) { Pr.setRoofLaw(b.dataset.law); A.play('count', 0.5); render(); }
    else if (b.dataset.dec) {
      const d = decorById(b.dataset.dec);
      if (Pr.decorHas(d)) { Pr.decorToggle(d.id); A.play('count', 0.6); }
      else if (d.price && armed !== d.id) { armed = d.id; render(); return; }        // il primo tocco chiede conferma
      else if (Pr.decorBuy(d)) { A.play('win', 0.5); ctx.toast(d.name + ': montato'); }
      armed = ''; render(); c.changed();
    }
  });
}

export const guestAt = (k, used = []) => {
  const g = Math.min(5, 1 + Math.floor(k / 2)), L = PLAY.filter((p) => p.grado === g && p.id !== Pr.state.base && !used.includes(p.id)), p = L[Math.floor(Math.random() * L.length)] || PLAY[0];
  // dal decimo ospite in poi sono tutti di grado V, ogni volta un po' più precisi
  const x = Math.max(0, k - 9), s = p.cpu.style;
  return { p, base: p.cpu.base, style: x ? { ...s, err: (s.err || 0) - Math.min(0.012, x * 0.002), power: (s.power || 1) * Math.min(1.12, 1 + x * 0.015) } : s };
};

// cambiare casa: tra i palazzi che hai già, oppure da capo in un altro punto
const moveHtml = () => { const n = Pr.palCount(); return !moving ? '' : `<div class="moving">${moving === 1 ? `${n > 1 ? `<b>Vai in un palazzo che hai già</b><p>Tutto resta com'è: scegli sulla mappa uno dei tuoi ${n} palazzi.</p><button id="roofMove" class="primary wide">Scegli sulla mappa</button>` : ''}
  <b>Ricomincia da un'altra parte</b><p>Scegli una nuova casa dove vuoi e la conquista dei palazzi riparte da lì, da zero.</p><button id="moveNew" class="line wide">Ricomincia la conquista</button><button id="moveNo" class="ghost wide">Resto qui</button>`
    : `<b>${n === 1 ? 'Lasci il tuo palazzo' : `Lasci tutti i tuoi ${n} palazzi`}, stelle comprese. Sicuro?</b><p><b class="v">Restano tuoi</b> gettoni, livello, oggetti, imprese, medaglie, arredi, regole e campioni battuti. I palazzi che riprendi danno metà dei gettoni.</p><button id="moveYes" class="primary wide">Sì, ricomincio</button><button id="moveNo" class="ghost wide">Resto qui</button>`}</div>`; };
export function render() {
  armed = Pr.state.tokens >= (decorById(armed) || { price: 1e9 }).price ? armed : '';
  const p = palazzoById(Pr.state.base), el = $('roofBody'), top = el.scrollTop;
  if (!p) {
    el.innerHTML = '<p class="lead">Non hai ancora una casa. Apri la mappa, scegli un palazzo e diventa tuo: il primo è gratis. Il suo tetto sarà il tuo campo.</p><button id="roofFind" class="primary wide big">Scegli il tuo palazzo</button>';
    return;
  }
  const n = Object.keys(Pr.state.laws).length, all = Object.keys(LAWS).length, law = LAWS[Pr.state.roofLaw], best = Pr.state.dif.best;
  el.innerHTML = `<div class="roof-id"><div><b>${esc(p.name)}</b><small>${p.piani}° piano · ${p.zona === 'S1' ? 'Serpentara 1' : 'Serpentara 2'} · grado ${GRADES[p.grado]}</small></div><button id="moveAsk" class="line">Cambia casa</button></div>` + moveHtml()
    + `<button id="roofNight" class="primary wide big">Serata sul tetto <small>${best ? `record: ${best} ${best === 1 ? 'ospite battuto' : 'ospiti battuti'}` : 'ospiti sempre più forti, finché vinci'}</small></button>`
    + '<button id="roofInvite" class="wide line mt">Invita qualcuno a casa tua <small>apre una stanza sul tuo tetto</small></button>'
    + `<div class="label mt2">Regola della casa</div><div class="laws"><button data-law="" class="${law ? '' : 'on'}">Nessuna</button>${Object.values(LAWS).map((l) => (Pr.state.laws[l.id] ? `<button data-law="${l.id}" class="${law === l ? 'on' : ''}" style="--c:${l.col}">${esc(l.name)}</button>` : '')).join('')}</div>`
    + `<p class="small-t left">${law ? esc(law.text) + ' Vale anche per gli ospiti, e nelle serate i gettoni aumentano di un quarto.' : n ? 'Sul tuo tetto si gioca normale.' : 'Le regole si imparano vincendo sui tetti che le usano.'}${n < all ? ` Ne conosci ${n} su ${all}.` : ''}</p>`
    + `<div class="label mt2">Arredi <span class="tok">${ctx.coin}${many(Pr.state.tokens)}</span></div><div class="decor">${DECOR.map((d) => {
      const has = Pr.decorHas(d), on = has && Pr.state.decor.on.includes(d.id), v = Pr.decorNeed(d), poor = d.price && Pr.state.tokens < d.price;
      const how = has ? (on ? 'Montato' : 'In cantina') : d.price ? (armed === d.id ? `Compra per ${d.price}?` : `${ctx.coin}${d.price}`) : d.need[0] === 'pal' ? `${v} / ${d.need[1]} palazzi` : `${v} / ${d.need[1]} ospiti in una serata`;
      return `<button data-dec="${d.id}" class="${on ? 'on' : has ? 'has' : armed === d.id ? 'ask' : 'no'}" ${!has && (poor || !d.price) ? 'disabled' : ''} aria-pressed="${on}"><b>${d.name}</b><small>${d.text}</small><em>${how}</em></button>`; }).join('')}</div>`;
  el.scrollTop = top;
}
