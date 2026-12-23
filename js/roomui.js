// Serpentara Smash — schermata della Stanza: chi c'è, che cosa si gioca,
// tabellone, classifica, conto alla rovescia. Le partite vere le fa partire
// main.js con le funzioni che passa qui (ctx).

import { gameUrl } from './site.js';
import { nameTag, isCreator, CREA } from './names.js';
import { MODES, KING_GOAL, RACES } from './party.js';
import { PLACES } from './places.js';
import { palazzoById, LAWS } from './palazzi.js';
import { skinOf } from './look.js';
import { esc } from './menu.js';
import * as A from './audio.js';

const $ = (id) => document.getElementById(id), KEY = 'ss-room';
const EMO = ['👍', '🔥', '😮', '🤝', '👏'];
let ctx = null, room = null, cur = 0, seenEnd = 0, prize = '', html = {};
const put = (id, h) => { if (html[id] !== h) { html[id] = h; $(id).innerHTML = h; } };
const nm = (id) => (id === room.id ? 'tu' : esc(room.who(id).name)), Nm = (id) => (id === room.id ? 'Tu' : esc(room.who(id).name));
const dot = (id) => { const p = room.who(id), c = String(skinOf(p.skin).a || ''); return `<i class="pd" style="--c:${/^#[0-9a-f]{6}$/i.test(c) ? c : '#ff6a3d'}"></i>`; };
const list = (ids) => ids.map(Nm).join(' e ');

export const active = () => !!room;
export const current = () => room;
export function initRoom(c) {
  ctx = c;
  $('roomLeave').addEventListener('click', () => leaveRoom());
  $('roomInvite').addEventListener('click', invite);
  $('roomModes').addEventListener('click', (e) => { const b = e.target.closest('[data-mode]'); if (b && room && room.boss) { room.setup(b.dataset.mode, { win: 0 }); A.play('count', 0.5); } });
  $('roomOpts').addEventListener('click', (e) => { const b = e.target.closest('[data-o]'); if (!b || !room || !room.boss) return; const [k, v] = b.dataset.o.split(':'); room.setup(room.S.mode, { [k]: k === 'court' ? (/^\d+$/.test(v) ? +v : v) : k === 'arcade' ? v === '1' : +v }); A.play('count', 0.5); });
  $('roomOpts').addEventListener('change', (e) => { if (e.target.id === 'roomCourt' && room && room.boss) { const v = e.target.value; room.setup(room.S.mode, { court: /^\d+$/.test(v) ? +v : v }); } });
  $('roomStart').addEventListener('click', () => { if (!room || !room.boss) return; if (room.S.phase === 'end') { room.start(); return; } if (!room.start()) ctx.toast(`Servono almeno ${MODES[room.S.mode].min} persone collegate`); });
  $('roomStage').addEventListener('click', (e) => { const b = e.target.closest('[data-a]'); if (!b || !room) return; if (b.dataset.a === 'skip') room.skip(); if (b.dataset.a === 'stop') room.toLobby(); if (b.dataset.a === 'watch' || b.dataset.a === 'back') { cur = 0; sync(); } });
  $('roomPeople').addEventListener('click', (e) => { const b = e.target.closest('[data-who]'), i = e.target.closest('[data-inv]'); if (b && room) ctx.person(b.dataset.who, room.who(b.dataset.who).name); if (i && room) ctx.invite(i.dataset.inv, room.code); });
  $('roomEmo').innerHTML = EMO.map((x, i) => `<button data-e="${i}" aria-label="Reazione">${x}</button>`).join('');
  $('roomEmo').addEventListener('click', (e) => { const b = e.target.closest('[data-e]'); if (b && room) cheer(+b.dataset.e); });
}
export function cheer(i) { if (!room || performance.now() - (cheer.t || 0) < 700) return; cheer.t = performance.now(); room.emo(i); showCheer(room.id, i); }
function showCheer(id, i) {
  const el = document.createElement('div'); el.className = 'cheer'; el.innerHTML = `<b>${EMO[i] || EMO[0]}</b><span>${Nm(id)}</span>`;
  $('cheers').append(el); A.play('uiHover'); setTimeout(() => el.remove(), 2600); while ($('cheers').children.length > 5) $('cheers').firstChild.remove();
}

export function openRoom(code = '', opt = null) {
  closeRoom(true); html = {}; cur = 0; seenEnd = 0; prize = '';
  const r = room = ctx.make({ code, id: ctx.id(), me: ctx.me, opt, on: {
    change: () => { if (room === r) sync(); }, second: () => { if (room === r) tick(); }, live: () => { if (room === r) board(); },
    emo: (f, e) => { if (room === r) showCheer(f, e); },
    twin: () => ctx.toast('Hai la stanza aperta anche in un\'altra scheda'),
    fail: (t) => { if (room !== r) return; closeRoom(true); ctx.stop(); ctx.show('menuOnline'); ctx.status(t, true); },
  } });
  if (opt && r.S) Object.assign(r.S.opt, opt); ctx.busy(true);
  ctx.show('menuRoom'); render(); keep(); return r;
}
function keep() { try { if (room && !room.code) return; if (room) sessionStorage.setItem(KEY, JSON.stringify({ code: room.code, ts: Date.now() })); else sessionStorage.removeItem(KEY); } catch (e) { /* modalità privata */ } }
// pagina ricaricata per sbaglio: si rientra da soli
export function returning() { try { const k = JSON.parse(sessionStorage.getItem(KEY) || 'null'); return k && Date.now() - k.ts < 120000 ? k.code : ''; } catch (e) { return ''; } }
export function closeRoom(silent) { if (!room) return; const r = room; room = null; r.close(silent); $('raceBoard').hidden = true; clearTimeout(waitT); ctx.busy(false); if (!silent) keep(); }
export function leaveRoom() { closeRoom(false); keep(); ctx.stop(); ctx.show('menuOnline'); ctx.done(); }

async function invite() {
  if (!room) return;
  const u = gameUrl(), b = new URLSearchParams(location.search).get('broker'); u.searchParams.set('stanza', room.code); if (b) u.searchParams.set('broker', b);
  const url = u.toString(), text = `Vieni a giocare a Serpentara Smash. Codice stanza: ${room.code}`;
  if (navigator.share && ctx.touch) { try { await navigator.share({ title: 'Serpentara Smash', text, url }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
  try { await navigator.clipboard.writeText(url); ctx.toast('Link copiato: mandalo ai tuoi amici'); } catch (e) { ctx.toast(`Codice stanza: ${room.code}`); }
}

// lo stato è cambiato: se tocca a me gioco, altrimenti guardo
let waitT = 0;
function sync() {
  const S = room.S, m = room.match; render(); if (!S) return;
  // la partita appena finita si guarda fino in fondo prima di tornare qui
  if (cur && (S.phase !== 'play' || !m || m.n !== cur)) { const w = ctx.linger(); if (w > 0) { clearTimeout(waitT); waitT = setTimeout(() => { if (room) sync(); }, w + 20); return; } }
  if (S.phase === 'play' && m && m.n !== cur) {
    cur = m.n; prize = '';
    if (m.race) { if (S.g.pts[room.id] !== undefined) ctx.race(m); } else if (m.a === room.id || m.b === room.id) ctx.play(m, m.a === room.id ? 0 : 1, room.who(m.a === room.id ? m.b : m.a)); else ctx.watch(m, [room.who(m.a), room.who(m.b)]);
  } else if (cur && (S.phase !== 'play' || !m)) { cur = 0; ctx.stop(); $('raceBoard').hidden = true; }
  if (S.phase === 'end' && S.g && seenEnd !== S.n) {
    seenEnd = S.n; const won = S.g.champ && S.g.champ.includes(room.id), played = S.g.wins[room.id] !== undefined;
    if (played && S.g.champ && S.g.champ.length) { ctx.finished(S.g.mode, won, Object.keys(S.g.wins).length); setTimeout(() => A.play(won ? 'win' : 'point'), 500); }
  }
  render();
}
export function note(t) { prize = t; if (room) render(); }

const courtName = (c) => (c.b ? `${esc((palazzoById(c.b) || {}).name || 'un tetto')}` : esc(PLACES[c.p].name));
const lawOf = (c) => (!c.b ? null : c.law === '*' ? (palazzoById(c.b) || {}).law : LAWS[c.law]);
export function tick() {
  if (room && !room.S) render(); if (!room || !room.S) return; keep();
  const el = $('roomCount'); if (el) el.textContent = room.left; if (room.S.phase === 'wait' && room.left > 0 && room.left <= 3) A.play('count', 0.4);
  const s = room.S.order.map((id) => (room.away(id) ? 1 : 0)).join(''); if (s !== tick.s) { tick.s = s; render(); }
}

function render() {
  if (!room) return;
  const S = room.S; put('roomCodeB', room.code || '·····');
  if (!S) { put('roomStage', `<p class="empty">${navigator.onLine === false ? 'Sei senza connessione: entro appena torna.' : 'Entro nella stanza…'}</p>`); for (const id of ['roomPeople', 'roomModes', 'roomOpts']) put(id, ''); $('roomStart').hidden = true; put('roomNote', ''); return; }
  const lobby = S.phase === 'lobby', g = S.g, boss = room.boss, M = MODES[S.mode], n = S.order.length;
  put('roomPeople', S.order.map((id) => { const p = room.who(id), t = g && g.team ? (g.teams[0].includes(id) ? ' s1' : g.teams[1].includes(id) ? ' s2' : '') : '';
    return `<div class="man${id === room.id ? ' me' : ''}${room.away(id) ? ' away' : ''}${t}">${dot(id)}<span><b>${nameTag(p.name)}</b><small>${isCreator(p.name) ? CREA + ' ' : ''}${id === S.boss ? 'guida la stanza' : room.away(id) ? 'si ricollega…' : esc(p.title || '') || `livello ${p.lv}`}</small></span>${room.remote && id !== room.id ? `<button class="more" data-who="${esc(id)}" aria-label="Altro su ${esc(p.name)}">⋯</button>` : ''}</div>`; }).join('')
    + (lobby && n < 8 && room.remote ? ctx.invites() : '') + (lobby && n < 8 ? `<div class="man free"><span><small>${n === 1 ? 'Manda il codice o il link a un amico' : 'C\'è ancora posto'}</small></span></div>` : ''));
  const choose = lobby || S.phase === 'end';
  put('roomModes', choose ? Object.entries(MODES).map(([k, m]) => `<button data-mode="${k}" class="${k === S.mode ? 'on' : ''}" ${boss ? '' : 'disabled'}><b>${m.name}</b><small>${m.text}</small>${n < m.min ? `<em>da ${m.min} persone</em>` : ''}</button>`).join('') : '');
  put('roomOpts', choose ? opts(S, M, boss) : '');
  put('roomStage', (S.phase === 'end' ? endHtml(g) : '') + (lobby || S.phase === 'end' ? '' : stage(S, g)));
  $('roomStart').hidden = !choose || !boss; $('roomStart').textContent = S.phase === 'end' ? (g && g.mode === S.mode ? 'Un\'altra' : `Inizia: ${M.name}`) : 'Inizia'; $('roomStart').disabled = n < M.min;
  put('roomNote', choose ? (boss ? (n < M.min ? `Per ${M.name.toLowerCase()} servono almeno ${M.min} persone.` : M.how) : `${M.how} Fa partire ${nm(S.boss)}.`) : prize ? '' : '');
}

function opts(S, M, boss) {
  const o = S.opt, dis = boss ? '' : 'disabled', b = (k, v, t, on) => `<button data-o="${k}:${v}" class="${on ? 'on' : ''}" ${dis}>${t}</button>`;
  let h = '';
  if (S.mode !== 'race' && S.mode !== 'derby') h += `<div><div class="label">Campo</div><select id="roomCourt" ${dis}><option value="caso" ${o.court === 'caso' ? 'selected' : ''}>A sorpresa</option>${room.who(S.boss).base ? `<option value="tetto" ${o.court === 'tetto' ? 'selected' : ''}>Il tetto di ${esc(room.who(S.boss).name)}</option>` : ''}${PLACES.map((p, i) => `<option value="${i}" ${o.court === i ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></div>`;
  if (S.mode !== 'race') h += `<div><div class="label">Punti per vincere</div><div class="seg">${[5, 7, 11].map((v) => b('win', v, v, (o.win || M.win) === v)).join('')}</div></div>`
    + `<div><div class="label">Regole</div><div class="seg">${b('arcade', 0, 'Classiche', !o.arcade)}${b('arcade', 1, 'Arcade', o.arcade)}</div></div>`;
  return h;
}

// partita in corso o in arrivo
function stage(S, g) {
  const m = g.m, wait = S.phase === 'wait'; let h = '';
  if (g.last && wait) h += `<div class="lastres">${lastHtml(g)}</div>`;
  if (prize) h += `<div class="lastres prize">${prize}</div>`;
  if (m) {
    const head = wait ? `<div class="cnt">Si comincia tra <b id="roomCount">${room.left}</b></div>` : '<div class="cnt">Adesso</div>';
    if (m.race) h += `<div class="next">${head}<div class="vs one"><b>${esc(PLACES[m.i].game.name)}</b></div><small>${esc(PLACES[m.i].name)} · gara ${m.round} di ${RACES}<br>${esc(PLACES[m.i].game.desc)}</small></div>`;
    else {
      const law = lawOf(m.court), mine = m.a === room.id || m.b === room.id;
      h += `<div class="next${mine ? ' mine' : ''}">${head}<div class="vs"><span>${dot(m.a)}<b>${nameTag(room.who(m.a).name)}</b></span><i>contro</i><span>${dot(m.b)}<b>${nameTag(room.who(m.b).name)}</b></span></div>`
        + `<small>${m.round ? esc(m.round) + ' · ' : ''}${courtName(m.court)} · a ${m.win}${m.s0 && m.s0[1] ? ` · ${nm(m.b)} parte da ${m.s0[1]}` : ''}</small>${law ? `<small class="law" style="--c:${law.col}"><b>${esc(law.name)}</b> ${esc(law.text)}</small>` : ''}${mine ? `<em>${wait ? 'Tocca a te' : 'Collegamento…'}</em>` : ''}</div>`;
      if (!wait) h += mine ? '<button class="line wide" data-a="back">Rientra in partita</button>' : '<button class="line wide" data-a="watch">Guarda la partita</button>';
    }
  }
  h += progress(g);
  if (room.boss) h += `<div class="row bossrow"><button class="ghost" data-a="skip">Salta</button><button class="ghost" data-a="stop">Cambia modalità</button></div>`;
  return h;
}
function lastHtml(g) {
  const l = g.last; if (l.race) return `<b>${esc(PLACES[l.race.i].game.name)}</b>: ${l.race.r.slice(0, 3).map((e) => `${Nm(e.id)} ${e.v} <i>+${e.p}</i>`).join(' · ')}`;
  const o = l.w === l.a ? l.b : l.a, k = l.w === l.a ? l.s : [l.s[1], l.s[0]], won = `<b>${Nm(l.w)}</b>`, v = l.w === room.id ? 'hai battuto' : 'ha battuto';
  if (l.off) return `${nm(o) === 'tu' ? 'Sei uscito tu' : Nm(o) + ' è uscito'}: il punto va a ${nm(l.w)}.`;
  return `${won} ${v} ${nm(o)} ${k[0]}-${k[1]}` + (g.mode === 'king' ? (l.crown ? ' e si prende il tavolo' : g.streak > 1 ? `, ${g.streak} di fila al tavolo` : '') : l.pal ? `. ${esc((palazzoById(l.pal) || {}).name || '')} va a Serpentara ${l.team + 1}` : '');
}
function progress(g) {
  if (g.mode === 'derby') return `<div class="derby"><div class="side s1"><b>${g.own.filter((o) => o === 0).length}</b><small>Serpentara 1<br>${g.teams[0].map(Nm).join(', ')}</small></div><div class="pals">${g.pal.map((id, k) => `<i class="${g.own[k] === 0 ? 's1' : g.own[k] === 1 ? 's2' : g.m && g.m.k === k ? 'now' : ''}" title="${esc((palazzoById(id) || {}).name || '')}"></i>`).join('')}</div><div class="side s2"><b>${g.own.filter((o) => o === 1).length}</b><small>Serpentara 2<br>${g.teams[1].map(Nm).join(', ')}</small></div></div>`;
  if (g.mode === 'cup') {
    const R = [...g.rounds, ...(g.up ? [g.up] : [])], full = []; for (let n = g.rounds[0].length; n >= 1; n /= 2) full.push(n);
    return `<div class="bracket">${full.map((n, r) => `<div><small>${n === 8 ? 'Quarti' : n === 4 ? 'Semifinale' : n === 2 ? 'Finale' : 'Coppa'}</small>${Array.from({ length: n }, (_, i) => { const id = R[r] && R[r][i], next = R[r + 1] && R[r + 1][i >> 1]; return `<span class="${id ? '' : 'no'}${id && next && next !== id ? ' out' : ''}${id === room.id ? ' me' : ''}">${id ? esc(room.who(id).name) : r === 0 ? '–' : ''}</span>`; }).join('')}</div>`).join('')}</div>`;
  }
  const src = g.mode === 'race' ? g.pts : g.wins, l = Object.keys(src).sort((a, b) => src[b] - src[a]);
  return `<div class="table">${l.map((id, i) => `<div class="${id === room.id ? 'me' : ''}"><i>${i + 1}</i>${dot(id)}<span>${Nm(id)}${g.mode === 'king' && g.king === id ? ' <em>al tavolo</em>' : g.mode === 'king' && g.queue.includes(id) ? ` <small>${g.queue.indexOf(id) + 1}º in fila</small>` : ''}</span><b>${src[id]}${g.mode === 'king' ? `<small> / ${KING_GOAL}</small>` : ''}</b></div>`).join('')}</div>`;
}
function endHtml(g) {
  if (!g) return ''; const c = g.champ || [];
  const t = !c.length ? 'Finita qui' : g.mode === 'derby' ? `Il derby è di Serpentara ${g.champTeam + 1}` : g.mode === 'king' ? `${list(c)} ${c.length === 1 && c[0] === room.id ? 'sei' : 'è'} il re del tavolo` : g.mode === 'cup' ? `Coppa a ${c[0] === room.id ? 'te' : esc(room.who(c[0]).name)}` : c.length > 1 ? `Pari merito: ${list(c)}` : `${list(c)} ${c[0] === room.id ? 'hai vinto' : 'ha vinto'}`;
  return `<div class="next win"><div class="vs one"><b>${t}</b></div></div>${prize ? `<div class="lastres prize">${prize}</div>` : ''}${progress(g)}`;
}

// punteggi degli altri durante una gara
export function board() {
  const m = room && room.match, on = !!(m && m.race && room.S.phase === 'play' && ctx.racing()); $('raceBoard').hidden = !on; if (!on) return;
  const l = Object.keys(room.S.g.pts).map((id) => { const v = id === room.id ? room.live : (room.people.get(id) || {}).live; return { id, v: v && v.n === m.n ? v.v : 0, d: v && v.n === m.n && v.done }; }).sort((a, b) => b.v - a.v);
  put('raceBoard', l.map((e, i) => `<div class="${e.id === room.id ? 'me' : ''}${e.d ? ' done' : ''}"><i>${i + 1}</i><span>${Nm(e.id)}</span><b>${e.v}</b></div>`).join(''));
}
