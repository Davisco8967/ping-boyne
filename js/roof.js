// Serpentara Smash — il tetto di casa: regola per gli ospiti, arredi e la
// serata sul tetto, dove gli ospiti salgono uno alla volta sempre più forti.

import { PLAY, LAWS, GRADES, CONSOLE, palazzoById } from './palazzi.js';
import { DECOR, SLOTS, decorById, one } from './decor.js';
import { esc, many } from './menu.js';
import * as Pr from './progress.js';
import * as A from './audio.js';

const $ = (id) => document.getElementById(id);
let ctx = null, trying = '', slot = '';
// l'arredo in prova: si vede sul tetto, ma non è ancora tuo
export const tryId = () => trying;
export const stopTry = () => { trying = ''; };
export const shown = () => (trying ? one([...Pr.decorOn(), trying]) : Pr.decorOn());

let moving = 0;
export function initRoof(c) {
  ctx = c;
  $('roofBody').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    if (b.id === 'moveAsk') { moving = moving ? 0 : 1; render(); return; } if (b.id === 'moveNo') { moving = 0; render(); return; } if (b.id === 'moveNew') { moving = 2; render(); return; }
    if (b.id === 'moveYes') { moving = 0; Pr.moveHouse(); A.play('win', 0.6); ctx.toast('Scegli la tua nuova casa: il primo palazzo è gratis'); c.changed(); c.map(); return; }
    if (b.id === 'roofCons') { moving = 0; c.map(CONSOLE); return; }
    if (b.id === 'roofNight') c.night();
    else if (b.id === 'roofInvite') c.invite();
    else if (b.id === 'roofMove' || b.id === 'roofFind') { moving = 0; c.map(); }
    else if (b.dataset.law !== undefined) { Pr.setRoofLaw(b.dataset.law); A.play('count', 0.5); render(); }
    else if (b.dataset.dec) {
      const d = decorById(b.dataset.dec), had = trying; trying = '';
      if (Pr.decorHas(d)) { Pr.decorToggle(d.id); c.look(Pr.state.decor.on.includes(d.id) ? d : null); }
      else if (had !== d.id) { trying = d.id; c.look(d); } else c.look(null);          // si prova sul tetto prima di comprarlo
      A.play('count', 0.6); render(); c.changed();
    } else if (b.dataset.none !== undefined) { trying = ''; Pr.decorClear(slot); A.play('count', 0.5); render(); c.changed(); }
    else if (b.dataset.slot !== undefined) { slot = b.dataset.slot; const was = trying; trying = ''; A.play('count', 0.4); render(); if (was) c.changed(); c.look(slot ? { slot } : null); }
    else if (b.id === 'tryBuy') { const d = decorById(trying); if (d && Pr.decorBuy(d)) { trying = ''; A.play('win', 0.5); ctx.toast('Comprato e montato: ' + d.name); render(); c.changed(); } }
    else if (b.id === 'tryOff') { trying = ''; A.play('count', 0.5); render(); c.changed(); c.look(slot ? { slot } : null); }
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
const needText = (d) => (d.need[0] === 'pal' ? `${d.need[1]} palazzi` : `${d.need[1]} ospiti in una serata`);
const decorHtml = () => {
  const S = SLOTS.find((x) => x.id === slot), L = DECOR.filter((d) => (d.slot || '') === slot), on = Pr.decorOn(), T = Pr.state.tokens;
  const tabs = `<div class="tabs">${SLOTS.map((x) => { const A = DECOR.filter((d) => (d.slot || '') === x.id); return `<button data-slot="${x.id}" class="${x.id === slot ? 'on' : ''}">${x.name} <small>${A.filter(Pr.decorHas).length}/${A.length}</small></button>`; }).join('')}</div>`;
  return tabs + `<div class="decor">${S.none ? `<button data-none class="${trying || L.some((d) => on.includes(d.id)) ? 'has' : 'on'}"><b>${S.none}</b><em>${trying || L.some((d) => on.includes(d.id)) ? 'Di serie' : 'In uso'}</em></button>` : ''}${L.map((d) => {
    const has = Pr.decorHas(d), up = has && on.includes(d.id) && !(trying && slot), tr = trying === d.id, v = Pr.decorNeed(d);
    const how = has ? (up ? (slot ? 'In uso' : 'Montato') : slot ? 'Tuo' : 'In cantina') : tr ? 'In prova' : d.price ? `${ctx.coin}${many(d.price)}` : `${v} / ${needText(d)}`;
    return `<button data-dec="${d.id}" class="${tr ? 'try' : up ? 'on' : has ? 'has' : 'no'}${!has && !tr && d.price && T < d.price ? ' poor' : ''}" aria-pressed="${up || tr}"><b>${d.col ? `<i class="neon${d.rainbow ? ' rb' : ''}" style="--a:${d.col[0]};--b:${d.col[1]}"></i>` : ''}${d.name}</b>${d.text ? `<small>${d.text}</small>` : ''}<em>${how}</em></button>`; }).join('')}</div>`;
};
const tryHtml = () => {
  const d = trying && decorById(trying); if (!d) return ''; const miss = d.price ? d.price - Pr.state.tokens : 0;
  return `<div class="trybar" role="status"><span><b>${d.name}</b><small>${!d.price ? `In prova. È tuo con ${needText(d)}` : miss > 0 ? `In prova. Ti mancano ${many(miss)} gettoni` : 'In prova sul tuo tetto'}</small></span><button id="tryOff" class="ghost">Togli</button>${d.price && miss <= 0 ? `<button id="tryBuy" class="primary">Compra ${ctx.coin}${many(d.price)}</button>` : ''}</div>`;
};
export function render() {
  if (trying && Pr.decorHas(decorById(trying))) trying = '';
  const p = palazzoById(Pr.state.base), el = $('roofBody'), box = $('menuRoof'), top = box.scrollTop; box.classList.toggle('trying', !!trying && !!p);
  if (!p) {
    el.innerHTML = '<p class="lead">Non hai ancora una casa. Apri la mappa, scegli un palazzo e diventa tuo: il primo è gratis. Il suo tetto sarà il tuo campo.</p><button id="roofFind" class="primary wide big">Scegli il tuo palazzo</button><button id="roofCons" class="wide line mt">Non abito alla Serpentara <small>c\'è posto al Consolato</small></button>';
    return;
  }
  const n = Object.keys(Pr.state.laws).length, all = Object.keys(LAWS).length, law = LAWS[Pr.state.roofLaw], best = Pr.state.dif.best;
  el.innerHTML = `<div class="roof-id"><div><b>${esc(p.name)}</b><small>${p.piani}° piano · ${p.zona === 'S1' ? 'Serpentara 1' : 'Serpentara 2'} · grado ${GRADES[p.grado]}</small></div><button id="moveAsk" class="line">Cambia casa</button></div>` + moveHtml()
    + `<button id="roofNight" class="primary wide big">Serata sul tetto <small>${best ? `record: ${best} ${best === 1 ? 'ospite battuto' : 'ospiti battuti'}` : 'ospiti sempre più forti, finché vinci'}</small></button>`
    + '<button id="roofInvite" class="wide line mt">Invita qualcuno a casa tua <small>apre una stanza sul tuo tetto</small></button>'
    + `<div class="label mt2">Regola della casa</div><div class="laws"><button data-law="" class="${law ? '' : 'on'}">Nessuna</button>${Object.values(LAWS).map((l) => (Pr.state.laws[l.id] ? `<button data-law="${l.id}" class="${law === l ? 'on' : ''}" style="--c:${l.col}">${esc(l.name)}</button>` : '')).join('')}</div>`
    + `<p class="small-t left">${law ? esc(law.text) + ' Vale anche per gli ospiti, e nelle serate i gettoni aumentano di un quarto.' : n ? 'Sul tuo tetto si gioca normale.' : 'Le regole si imparano vincendo sui tetti che le usano.'}${n < all ? ` Ne conosci ${n} su ${all}.` : ''}</p>`
    + `<div class="label mt2">Personalizza <span class="tok">${ctx.coin}${many(Pr.state.tokens)}</span></div>${decorHtml()}${tryHtml()}`;
  box.scrollTop = top;
}
