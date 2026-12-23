// Serpentara Smash — la pagina della sfida del giorno: che cosa si gioca oggi e
// la classifica, che vedono tutti. Il punteggio lo calcola il server rigiocando i
// colpi (replay.js): qui si mandano solo quelli.

import { nameTag, setCreator } from './names.js';
import * as Acc from './account.js';
import * as AccUi from './accountui.js';
import * as Pr from './progress.js';
import { esc } from './menu.js';

const $ = (id) => document.getElementById(id), KEY = 'serpentara-sfida', N = (n) => n.toLocaleString('it-IT');
let ctx = null, tab = 'oggi', turn = 0;

// Una sfida finita che non è ancora in classifica: senza account o senza
// connessione aspetta qui, una sola, la migliore di oggi.
const held = () => { try { const h = JSON.parse(localStorage.getItem(KEY) || 'null'); return h && Array.isArray(h.log) && (h.day === Pr.dayKey() || Date.now() - h.at < 8e5) ? h : null; } catch (e) { return null; } };
const hold = (h) => { try { if (h) localStorage.setItem(KEY, JSON.stringify(h)); else localStorage.removeItem(KEY); } catch (e) { /* spazio pieno o modalità privata */ } };

export function initDay(c) {
  ctx = c;
  $('dayPlay').addEventListener('click', () => c.play());
  $('dayTabs').addEventListener('click', (e) => { const b = e.target.closest('[data-d]'); if (b) { tab = b.dataset.d; list(); } });
  $('dayList').addEventListener('click', (e) => { const b = e.target.closest('[data-who]'); if (b) AccUi.person(b.dataset.who, b.dataset.name); });
  $('menuDay').addEventListener('click', (e) => { if (e.target.closest('[data-join]')) join(); });
  $('endNote').addEventListener('click', (e) => { if (e.target.closest('[data-board]')) c.board(); else if (e.target.closest('[data-join]')) { c.board(); join(); } });
  if (!Acc.on) return;
  Acc.onChange((w) => { if (w === 'entrato' || w === 'fuori') { tab = 'oggi'; if (w === 'entrato') flush().catch(() => {}); if (!$('menuDay').hidden) renderDay(); } });
  const late = () => flush().catch(() => {}); addEventListener('online', late); setTimeout(late, 4000);
}
const join = () => AccUi.need(() => ctx.board(), 'Con un nome entri nella classifica di oggi.');

export function renderDay() {
  const d = Pr.daily(), G = d.place.game, th = G.stars.find((s) => d.best < s);
  $('dayCard').innerHTML = `<small>${new Date(d.key + 'T12:00:00Z').toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Rome' })}, ${esc(d.place.name)}</small><h3>${esc(G.name)}</h3><p>${esc(G.desc)}</p><div class="end-rank">${ctx.stars(d.stars)}<span>${d.best ? `Il tuo migliore: <b>${N(d.best)}</b>` : `Prima stella a ${N(G.stars[0])}`}${d.best && th ? `, prossima stella a ${N(th)}` : ''}</span></div>`;
  $('dayPlay').firstChild.textContent = d.best ? 'Riprova ' : 'Gioca ';
  $('dayBoard').hidden = !Acc.on; if (Acc.on) list();
}
async function list() {
  const a = Acc.account(), me = ++turn, L = $('dayList'); for (const b of $('dayTabs').children) { b.classList.toggle('on', b.dataset.d === tab); if (b.dataset.d === 'amici') b.hidden = !a; }
  const h = held(); $('dayNote').innerHTML = !a ? `<button class="line wide" data-join>${h ? `Hai fatto ${N(h.score)}: scegli un nome per entrare in classifica` : 'Scegli un nome per entrare in classifica'}</button>` : '';
  if (!L.children.length) L.innerHTML = '<p class="empty">Un momento…</p>';
  try {
    if (a && h) await flush().catch(() => {});
    const r = await Acc.api('giorno', { ieri: tab === 'ieri' ? 1 : 0, amici: tab === 'amici' ? 1 : 0 }); if (me !== turn) return; if (r.crea !== undefined) setCreator(r.crea);
    const row = (q) => `<div class="rank-row${q.me ? ' me' : ''}"><span class="n">${q.pos}</span><span>${q.me ? `${nameTag(q.name)} (tu)` : q.uid ? `<button class="name" data-who="${esc(q.uid)}" data-name="${esc(q.name)}">${nameTag(q.name)}</button>` : nameTag(q.name)}</span><span></span><span class="r">${N(q.score)}</span></div>`;
    const m = r.mine, far = m && m.pos > r.top.length && tab !== 'amici' ? row({ pos: m.pos, me: true, name: a.name, score: m.score }) : '';
    L.innerHTML = r.top.length ? r.top.map(row).join('') + far : `<p class="empty">${tab === 'ieri' ? 'Ieri non ha giocato nessuno.' : tab === 'amici' ? 'Nessuno dei tuoi amici ha ancora giocato oggi.' : 'Oggi non ha ancora giocato nessuno: il primo posto è libero.'}</p>`;
    $('dayPrev').textContent = tab === 'oggi' && r.prev && r.prev.length ? `Ieri ha vinto ${r.prev[0].name} con ${N(r.prev[0].score)} punti.` : '';
  } catch (e) { if (me === turn) { L.innerHTML = `<p class="empty">${esc(e.message)}</p>`; $('dayPrev').textContent = ''; } }
}

// posto in classifica dopo una sfida, in parole
const says = (r) => { const m = r.mine; if (!m) return ''; const up = m.up ? m.up.score - m.score : 0; return `<b>${m.pos}º</b> su ${N(r.n)} oggi${m.pos === 1 ? (r.n > 1 ? ': in testa!' : '') : up > 0 ? `, ${up === 1 ? 'ti manca 1 punto' : `ti mancano ${N(up)} punti`} per superare ${esc(m.up.name)}` : `, a pari punti con ${esc(m.up.name)}`}`; };
let sending = null;
async function flush() {
  if (sending) return sending; const h = held(); if (!h || !Acc.account()) { if (!h) hold(null); return null; }
  sending = (async () => { try { const r = await Acc.api('sfida', { day: h.day, log: h.log }); const n = held(); if (n && n.id === h.id) hold(null); return r; } catch (e) { if (!e.net && e.status !== 429 && e.status !== 401 && !(e.status >= 500)) { const n = held(); if (n && n.id === h.id) hold(null); } throw e; } finally { sending = null; } })();
  return sending;
}
// sfida finita: g = la partita, day = il giorno in cui è cominciata
export async function finished(g, day, line) {
  if (!Acc.on || g.tr.score <= 0 || Pr.testing()) return;
  const h = held(); if (!h || g.tr.score > h.score) { if (sending) await sending.catch(() => {}); hold({ id: Date.now() + '.' + Math.random(), at: Date.now(), day, score: g.tr.score, log: g.rec }); }
  const put = (x) => { if (line.isConnected) line.innerHTML = x; };
  if (!Acc.account()) { put('<button class="line" data-join>Scegli un nome per entrare in classifica</button>'); return; }
  put('<span class="dim">Controllo il tuo posto in classifica…</span>');
  try { const r = await flush(); put(r && r.mine ? `<span>${says(r)}</span><button class="link" data-board>Classifica</button>` : '<button class="link" data-board>Vedi la classifica di oggi</button>'); }
  catch (e) { put(`<span class="dim">${esc(e.net ? 'Sei senza connessione: il punteggio entra in classifica appena torna.' : e.message)}</span>`); }
}
