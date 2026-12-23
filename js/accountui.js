// Serpentara Smash — schermate dell'account e degli amici: scegliere il nome,
// salvare la chiave, collegare un altro dispositivo, richieste, inviti,
// classifica, blocchi e segnalazioni. Tutto spento se il server non c'è.

import { gameUrl } from './site.js';
import * as Acc from './account.js';
import { nameError, tidy, nameTag, isCreator, CREA } from './names.js';
import { qrSvg } from './qr.js';
import { esc, swatch, many } from './menu.js';
import { TOKENS, MSG, SEND, giftList, giftable } from './doni.js';
import { profile, tierOf } from './profile.js';
import { DECOR } from './items.js';
import * as Pr from './progress.js';

const $ = (id) => document.getElementById(id);
let ctx = null, next = null, why = '', view = '', F = null, who = null, code = null, codeT = 0, askN = 0, held = null, ladTab = 'tutti', entered = null, giftCode = '', gifts = [], giftOn = false, present = null;
const GIC = '<svg class="gic" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 11h14v9H5zM3.5 7h17v4h-17zM12 7v13M12 7C10 3 6 3 6 5.2S9 7 12 7zM12 7c2-4 6-4 6-1.8S15 7 12 7z"/></svg>';
const WHY = { nome: 'Nome offensivo', scorretto: 'Si comporta male', trucco: 'Gioca con un trucco' };
const SOFT = { '': 'collegato', partita: 'in partita', stanza: 'in una stanza' };
const ago = (t) => { const s = (Date.now() - t) / 1000; return s < 90 ? 'adesso' : s < 3600 ? `${Math.round(s / 60)} minuti fa` : s < 86400 ? (s < 5400 ? 'un\'ora fa' : `${Math.round(s / 3600)} ore fa`) : s < 172800 ? 'ieri' : `${Math.round(s / 86400)} giorni fa`; };
const html = (id, h) => { const el = $(id); if (el.dataset.h !== h) { el.dataset.h = h; el.innerHTML = h; } };
const busyBtn = async (b, f) => { if (b.disabled) return; b.disabled = true; try { return await f(); } finally { b.disabled = false; } };
const msg = (el, t, bad) => { el.textContent = t || ''; el.classList.toggle('err', !!bad); };

export function init(c) {
  ctx = c; if (!Acc.on) return; document.body.classList.add('hassrv'); const H = c.hub;
  $('btnAccount').addEventListener('click', () => c.showPage('menuAccount')); $('btnAccount').hidden = false;
  for (const id of ['accGate', 'accBody']) { $(id).addEventListener('click', click); $(id).addEventListener('submit', submit); $(id).addEventListener('input', typing); }
  $('friends').addEventListener('click', friendClick); $('friends').addEventListener('submit', (e) => { e.preventDefault(); const i = $('friendName'), n = tidy(i.value); if (n) act('chiedi', { name: n }).then((ok) => { if (ok) i.value = ''; }); });
  $('sheet').addEventListener('click', sheetClick); $('rankTabs').addEventListener('click', (e) => { const b = e.target.closest('[data-l]'); if (b) { ladTab = b.dataset.l; renderLadder(ctx.tier); } });
  for (const id of ['rankList', 'histList']) $(id).addEventListener('click', (e) => { const b = e.target.closest('[data-who]'); if (b) person(b.dataset.who, b.dataset.name); });
  $('inviteYes').addEventListener('click', () => { const i = held; closeInvite(); if (i) ctx.enterRoom(i.code); }); $('inviteNo').addEventListener('click', closeInvite);
  H.on('invito', (m) => { held = { ...m, at: Date.now() }; showInvite(); });
  H.on('richiesta', (m) => { ctx.toast(`${m.name} vuole essere tuo amico`); askN++; load(); }); H.on('amici', () => load());
  H.on('stato', (m) => { const f = F && F.friends.find((x) => x.uid === m.uid); if (f) { f.on = m.on; f.s = m.s; drawFriends(); } });
  H.on('ciao', (m) => { askN = m.asks | 0; badge(); if (!$('menuOnline').hidden) load(); }); H.on('nuovoDisp', () => { ctx.toast('Dispositivo collegato'); code = null; clearInterval(codeT); if (view === 'codice') view = ''; Acc.refresh().then(draw).catch(() => {}); });
  $('giftOk').addEventListener('click', closeGift); $('shopGift').hidden = false; $('shopGift').addEventListener('click', () => openGift());
  H.on('regalo', () => Acc.refresh().catch(() => {})); H.on('crea', () => { draw(); load(); }); H.on('grazie', (m) => { ctx.sound('win'); ctx.toast(`${m.name} ti ringrazia per il regalo`); }); H.on('dev', (m) => { ctx.toast(m.on ? 'Il tuo account è diventato sviluppatore: trovi gli strumenti nel Profilo' : 'Il tuo account non è più sviluppatore'); Acc.refresh().catch(() => {}).then(() => draw()); });
  H.on('invitato', () => ctx.toast('Invito mandato')); H.on('no', (m) => { if (m.why && (!m.f || m.f === 'invita')) ctx.toast(m.why); });
  H.on('+fine', (m) => { if (m.why === 'sospeso' || m.why === 'versione') ctx.toast(ctx.SAY[m.why]); else if (m.why === 'altrove') setTimeout(() => H.start(), 60000); });
  Acc.onChange((w) => {
    if (w === 'progressi') ctx.refresh(); if (w === 'dati') { ctx.rank(); queueGifts(Acc.info().gifts); const x = Acc.info().thx; if (x && x.length) ctx.toast(`${x.length > 1 ? x.slice(0, -1).join(', ') + ' e ' + x[x.length - 1] + ' ti ringraziano' : x[0] + ' ti ringrazia'} per il regalo`); } if (w === 'fuori' && !entered) ctx.toast('Questo dispositivo non è più collegato all\'account');
    if (w === 'entrato' || w === 'fuori') { F = null; view = ''; } if (['entrato', 'fuori', 'nome', 'salvato', 'chiave', 'dati'].includes(w)) draw();
  });
  // arrivo da un QR: si collega solo se la persona conferma
  const k = /(?:^|[#&])entra=([A-Za-z0-9]{8})\b/.exec(location.hash); if (k) { try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* pagina da file */ } entered = k[1].toUpperCase(); view = 'conferma'; setTimeout(() => ctx.showPage('menuAccount'), 0); }
  // arrivo dal link di un regalo: il codice è già scritto, manca solo il tocco
  const g = /(?:^|[#&])regalo=([A-Za-z0-9-]{3,34})\b/.exec(location.hash); if (g) { try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* pagina da file */ } setTimeout(() => ctx.whenReady(() => openGift(g[1])), 0); }
  if (Acc.account()) { Acc.refresh().catch(() => {}); Acc.later(1200); } ctx.rank(); draw();
}

// pagina aperta: aggiorna quello che serve
export function page(id) {
  if (!Acc.on || !ctx) return; if (id !== 'menuAccount' && id !== 'menuOnline') { if (view !== 'conferma') view = ''; clearInterval(codeT); code = null; }
  if (id !== 'menuOnline') { next = null; why = ''; }
  if (id === 'menuAccount' && Acc.account()) Acc.refresh().then(draw).catch(() => {}); if (id === 'menuOnline' && Acc.account()) load(); draw();
}
// true = manca l'account: si apre la scelta del nome e poi si riprende da "then"
export function need(then, text = '') { if (!Acc.on || Acc.account()) return false; ctx.showPage('menuOnline'); next = then; why = text; draw(); const i = $('accGate').querySelector('input'); if (i && !ctx.touch) i.focus(); return true; }

function draw() {
  if (!Acc.on || !ctx) return; const a = Acc.account(), gate = !a || (a && view === 'chiave' && !$('menuOnline').hidden);
  $('onlineBody').hidden = gate; $('accGate').hidden = !gate; html('accGate', gate ? (a ? keyHtml(true) : view === 'entra' ? loginHtml() : nameHtml()) : '');
  $('nameRow').hidden = !!a; const l = $('btnAccount'); html('btnAccount', a ? `<b>${nameTag(a.name)}</b><small>${a.keyOk || !a.key ? 'account, dispositivi e chiave' : 'salva la tua chiave'}</small>` : '<b>Crea il tuo account</b><small>per giocare online e portarti dietro i progressi</small>'); l.classList.toggle('warn', !!a && !a.keyOk);
  const m = $('btnAccMain'); m.hidden = false; m.classList.toggle('warn', !!a && !a.keyOk && !!a.key); m.classList.toggle('new', !a); html('btnAccMain', a ? `<b>${nameTag(a.name)}</b><small>${a.key && !a.keyOk ? 'salva la chiave' : isCreator(a.name) ? CREA : 'il tuo account'}</small>` : '<b>Accedi</b><small>o crea l\'account</small>'); if (ctx.dev) ctx.dev();
  if (!$('menuAccount').hidden) html('accBody', view === 'conferma' ? confirmHtml() : view === 'unisci' ? mergeHtml() : !a ? (view === 'entra' ? loginHtml() : nameHtml()) : view === 'chiave' ? keyHtml() : accountHtml(a));
  badge();
}
function badge() { const n = F ? F.asks.length : askN; $('onSub').textContent = !Acc.account() ? 'scegli un nome e gioca con chi vuoi' : n ? `${n} ${n === 1 ? 'richiesta' : 'richieste'} di amicizia` : 'stanze fino a 8, partita rapida, classifica'; $('btnOnline').classList.toggle('news', !!n); }

// ------------------------------------------------------------ entrare
const nameHtml = () => `<form class="acc" data-f="crea" autocomplete="off"><h3>${why ? esc(why) : 'Scegli il tuo nome'}</h3><p>Basta questo: niente email, niente password. Lo vedono gli altri giocatori, quindi meglio un soprannome che nome e cognome.</p>
  <label class="fld"><span>Nome</span><input name="nome" maxlength="14" value="${esc(nameError(ctx.name()) ? '' : ctx.name())}" autocomplete="off" autocapitalize="words" spellcheck="false" enterkeyhint="go" aria-describedby="accMsg"></label><p id="accMsg" class="amsg" role="status"></p>
  <button class="primary wide big">Crea l'account</button><button type="button" class="link mid" data-a="entra">Ho già un account</button></form>`;
const loginHtml = () => `<div class="acc"><h3>Entra nel tuo account</h3>
  <form data-f="codice" autocomplete="off"><p><b>Con un codice.</b> Sul dispositivo dove giochi già apri Profilo, poi Account, e scegli "Collega un altro dispositivo".</p><div class="row join"><input name="codice" maxlength="9" placeholder="ABCD EFGH" aria-label="Codice di 8 caratteri" autocomplete="one-time-code" autocapitalize="characters" spellcheck="false" enterkeyhint="go"><button class="line">Collega</button></div></form>
  <form data-f="chiave"><p><b>Con la chiave.</b> Quella che hai salvato quando hai creato l'account.</p><label class="fld"><span>Nome</span><input name="username" maxlength="14" autocomplete="username" spellcheck="false" autocapitalize="none"></label><label class="fld"><span>Chiave</span><input name="password" type="password" maxlength="24" autocomplete="current-password"></label><button class="line wide mt">Entra con la chiave</button></form>
  <p id="accMsg" class="amsg" role="status"></p><button type="button" class="link mid" data-a="nuovo">Voglio un account nuovo</button></div>`;
const confirmHtml = () => `<div class="acc"><h3>Colleghi questo dispositivo?</h3><p>Il codice arriva da un altro dispositivo. Vai avanti solo se l'hai aperto tu: da qui si potrà giocare con quell'account.</p>${Acc.account() ? `<p>Adesso qui c'è l'account <b>${esc(Acc.account().name)}</b>: verrà scollegato da questo dispositivo.</p>` : ''}<p id="accMsg" class="amsg" role="status"></p><button class="primary wide big" data-a="confermo">Collega</button><button class="link mid" data-a="indietro">Lascia stare</button></div>`;
const mergeHtml = () => '<div class="acc"><h3>Qui c\'erano già dei progressi</h3><p>Su questo dispositivo hai giocato senza account. Vuoi unire quei progressi a quelli dell\'account, o tenere solo l\'account?</p><button class="primary wide big" data-a="unisci">Unisci tutto <small>di ogni cosa resta il meglio</small></button><button class="line wide mt" data-a="solo">Tieni solo l\'account</button></div>';
// La chiave sta in un campo password: così il browser propone di salvarla
const keyHtml = (first) => { const a = Acc.account(); return `<form class="acc" data-f="salvata"><h3>${first || a.fresh ? `Benvenuto, ${esc(a.name)}` : 'La tua chiave'}</h3><p>Questa chiave serve per rientrare se cambi telefono o cancelli i dati del browser. Non c'è un'email a cui mandarla: se la perdi e non hai altri dispositivi collegati, l'account non si recupera.</p>
  <input type="text" name="username" value="${esc(a.name)}" autocomplete="username" class="ghosted" tabindex="-1" aria-hidden="true" readonly><div class="keybox"><b id="keyText">${Acc.showKey(a.key)}</b><input type="password" name="password" value="${esc(a.key)}" autocomplete="new-password" class="ghosted" tabindex="-1" aria-hidden="true" readonly></div>
  <div class="row"><button type="button" class="line" data-a="copia">Copia</button><button type="button" class="line" data-a="scarica">Scarica</button></div><button class="primary wide big mt">L'ho salvata</button><button type="button" class="link mid" data-a="dopo">Più tardi</button></form>`; };
const firstTouch = () => { const i = $('menuAccount').hidden ? $('accGate') : $('accBody'); return i.querySelector('#accMsg') || document.createElement('p'); };

let typeT = 0;
function typing(e) {
  const f = e.target.closest('form'); if (!f) return; if (e.target.name === 'codice') { const v = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8); e.target.value = v.length > 4 ? v.slice(0, 4) + ' ' + v.slice(4) : v; return; }
  if (e.target.name === 'regalo') { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ''); return; }
  if (f.dataset.f !== 'crea') return; const n = tidy(e.target.value), m = firstTouch(); clearTimeout(typeT); if (n.length < 3) { msg(m, ''); return; } const err = nameError(n); if (err) { msg(m, err, true); return; } msg(m, '');
  typeT = setTimeout(async () => { try { const r = await Acc.api('nome', { name: n }, { open: true }); if (tidy(e.target.value) === n) msg(m, r.ok ? 'Libero' : r.error, !r.ok); } catch (x) { /* lo dirà il pulsante */ } }, 450);
}
async function submit(e) {
  e.preventDefault(); const f = e.target, b = f.querySelector('button.primary, button.line:not([type=button]), button:not([type=button])'), m = firstTouch(), v = Object.fromEntries(new FormData(f)); msg(m, '');
  const go = (fn) => busyBtn(b, async () => { try { await fn(); } catch (x) { msg(m, x.message, true); } });
  if (f.dataset.f === 'crea') { const n = tidy(v.nome), err = nameError(n); if (err) { msg(m, err, true); return; } await go(async () => { await Acc.create(n); ctx.setName(n); view = 'chiave'; draw(); ctx.sound('go'); }); }
  if (f.dataset.f === 'codice') await go(async () => arrived(await Acc.link(v.codice)));
  if (f.dataset.f === 'chiave') await go(async () => arrived(await Acc.login(v.username, v.password)));
  if (f.dataset.f === 'salvata') { Acc.keySeen(); offerSave(v); done(); }
  if (f.dataset.f === 'rinomina') await go(async () => { const r = await Acc.rename(tidy(v.nome)); ctx.setName(r.name); view = ''; ctx.toast('Nome cambiato'); await Acc.refresh(); draw(); });
  if (f.dataset.f === 'regalo') await go(async () => { const c = v.regalo.replace(/-/g, ''); if (c.length < 3) throw new Error('Scrivi il codice che ti hanno dato'); giftOn = true; try { const r = await Acc.redeem(c); view = ''; giftCode = ''; gifts.push(r); draw(); giftOn = false; showGift(); } catch (x) { giftOn = false; throw x; } });
  if (f.dataset.f === 'elimina') await go(async () => { await Acc.remove(v.nome); view = ''; ctx.toast('Account eliminato. I progressi restano solo qui.'); ctx.showPage('menuMain'); });
}
// Chrome ed Edge: propone lui di ricordare la chiave
function offerSave(v) { try { if (window.PasswordCredential) navigator.credentials.store(new window.PasswordCredential({ id: v.username, password: v.password })).catch(() => {}); } catch (e) { /* non c'è */ } }
let remote = null;
async function arrived(r) { entered = null; ctx.setName(r.name); if (r.ask) { remote = r.remote; view = 'unisci'; ctx.showPage('menuAccount'); return; } await Acc.choose(r.remote, r.same || !r.remote.data); ctx.refresh(); ctx.toast(`Ciao ${r.name}, sei dentro`); done(); Acc.refresh().catch(() => {}); }
// fatto: si torna a quello che si stava facendo
function done() { view = ''; const f = next; next = null; why = ''; draw(); if (f) f(); else if (!$('menuOnline').hidden) load(); }

async function click(e) {
  const b = e.target.closest('[data-a]'); if (!b) return; const a = b.dataset.a, acc = Acc.account(), m = firstTouch(), t = (fn) => busyBtn(b, async () => { try { await fn(); } catch (x) { if (x.unsaved) msg($('accMsg') || m, x.message, true); else ctx.toast(x.message); } });
  if (a === 'entra' || a === 'nuovo') { view = a === 'entra' ? 'entra' : ''; draw(); }
  if (a === 'indietro') { entered = null; view = ''; ctx.showPage('menuMain'); }
  if (a === 'confermo') await busyBtn(b, async () => { try { const c = entered; if (acc) await Acc.sync(); await arrived(await Acc.link(c)); if (!view) ctx.showPage('menuMain'); } catch (x) { msg(m, x.message, true); } });
  if (a === 'unisci' || a === 'solo') await t(async () => { await Acc.choose(remote, a === 'unisci'); remote = null; view = ''; ctx.refresh(); ctx.toast('Fatto'); if (next) { ctx.showPage('menuOnline'); done(); } else draw(); });
  if (a === 'copia') { try { await navigator.clipboard.writeText(acc.key); ctx.toast('Chiave copiata'); } catch (x) { ctx.toast('Copiala a mano: il browser non lo permette'); } }
  if (a === 'scarica') { const u = URL.createObjectURL(new Blob([`Serpentara Smash\r\n\r\nNome: ${acc.name}\r\nChiave: ${Acc.showKey(acc.key)}\r\n\r\nServe per rientrare nel tuo account da un altro dispositivo.\r\nNon darla a nessuno: chi ce l'ha può giocare al posto tuo.\r\n`], { type: 'text/plain' })), l = document.createElement('a'); l.href = u; l.download = 'serpentara-smash-chiave.txt'; l.click(); setTimeout(() => URL.revokeObjectURL(u), 5000); }
  if (a === 'dopo') done();
  if (a === 'chiave') { view = 'chiave'; draw(); } if (a === 'chiaveNuova') { if (!confirm('La chiave di prima smetterà di funzionare. Ne creo una nuova?')) return; await t(async () => { await Acc.newKey(); view = 'chiave'; draw(); }); }
  if (a === 'regalo') openGift(); if (a === 'codice') await t(newCode); if (a === 'chiudi') { view = ''; clearInterval(codeT); code = null; draw(); }
  if (a === 'nome') { view = 'nome'; draw(); const i = $('accBody').querySelector('input[name=nome]'); if (i) i.focus(); } if (a === 'via') { view = 'elimina'; draw(); }
  if (a === 'salva') await t(async () => { if (await Acc.sync()) ctx.toast('Progressi salvati'); else ctx.toast('Non riesco a salvare adesso: riprovo da solo tra poco.'); draw(); });
  if (a === 'esci') { if (!acc.keyOk) { ctx.toast('Prima salva la chiave, altrimenti non potrai rientrare'); view = 'chiave'; draw(); return; } if (confirm('Esci dall\'account su questo dispositivo? I progressi restano nell\'account.')) await t(() => Acc.logout()); }
  if (a === 'stacca') await t(async () => { await Acc.api('esci', { id: b.dataset.id }); await Acc.refresh(); draw(); }); if (a === 'staccaTutti') await t(async () => { await Acc.api('esci', { all: 1 }); await Acc.refresh(); draw(); });
}
async function newCode() { const r = await Acc.api('codice'); code = { v: r.code, end: Date.now() + r.ms }; view = 'codice'; draw(); clearInterval(codeT); codeT = setInterval(() => { const s = code ? Math.ceil((code.end - Date.now()) / 1000) : 0, el = $('codeLeft'); if (s <= 0) { clearInterval(codeT); code = null; view = ''; draw(); return; } if (el) el.textContent = `Vale ancora ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }, 500); }

function accountHtml(a) {
  const i = Acc.info(), dev = i ? i.devices : [], card = (t, p, b) => `<section class="acard"><div><b>${t}</b><p>${p}</p></div>${b}</section>`;
  const link = `${gameUrl()}#entra=${code ? code.v : ''}`;
  return `<div class="acc full"><div class="ahead">${ctx.tier(profile.rating)}<div><h3>${esc(a.name)}</h3><small>${profile.rating} punti, ${tierOf(profile.rating).name}${i && i.pos ? ` · ${i.pos}º in classifica` : ''}</small></div><button class="line" data-a="nome">Cambia nome</button></div>
  ${i && i.ban ? `<p class="awarn">Questo account è sospeso ${i.until ? `fino al ${new Date(i.until).toLocaleDateString('it-IT', { day: 'numeric', month: 'long' })}` : 'e non può giocare online'}${i.why ? `. Motivo: ${esc(i.why.toLowerCase())}` : ''}. Il resto del gioco funziona come sempre.</p>` : ''}
  ${i && i.review ? '<p class="awarn">Il tuo punteggio è in verifica: alcune partite sono sembrate strane al server. Intanto puoi giocare, ma i punti non cambiano.</p>' : ''}
  ${view === 'nome' ? `<form data-f="rinomina" class="inform"><label class="fld"><span>Nome nuovo</span><input name="nome" maxlength="14" value="${esc(a.name)}" autocomplete="off" spellcheck="false"></label><p class="note">${i && i.renameIn > 0 ? `Potrai cambiarlo tra ${Math.ceil(i.renameIn / 864e5)} giorni.` : 'Si può cambiare una volta a settimana. Quello vecchio resta riservato a te per due.'}</p><p id="accMsg" class="amsg" role="status"></p><div class="row"><button class="line">Cambia</button><button type="button" class="ghost" data-a="chiudi">Annulla</button></div></form>` : ''}
  ${card('Progressi', Acc.pending() ? 'C\'è qualcosa di nuovo da salvare.' : Acc.savedAt() ? `Al sicuro nell'account. Ultimo controllo: ${ago(Acc.savedAt())}.` : 'Si salvano da soli dopo ogni partita.', '<button class="line" data-a="salva">Salva adesso</button>')}
  ${view === 'codice' && code ? `<section class="acard qr"><div class="qrimg">${qrSvg(link, 'Codice QR per collegare un altro dispositivo')}</div><div><b>Collega un altro dispositivo</b><p>Inquadra il QR con il telefono, oppure apri il gioco dall'altra parte, scegli "Ho già un account" e scrivi:</p><strong class="bigcode">${code.v.slice(0, 4)} ${code.v.slice(4)}</strong><p id="codeLeft" class="note"></p><button class="ghost" data-a="chiudi">Chiudi</button></div></section>` : card('Collega un altro dispositivo', 'Per ritrovare progressi, amici e punti sul telefono o su un altro computer.', '<button class="line accent" data-a="codice">Collega</button>')}
  ${view === 'regalo' ? `<form data-f="regalo" class="inform" autocomplete="off"><label class="fld"><span>Codice regalo</span><input name="regalo" maxlength="34" value="${esc(giftCode)}" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="go"></label><p id="accMsg" class="amsg" role="status"></p><div class="row"><button class="primary">Riscatta</button><button type="button" class="ghost" data-a="chiudi">Annulla</button></div></form>` : card('Codice regalo', 'Se te ne hanno dato uno, qui lo trasformi in gettoni e oggetti.', '<button class="line" data-a="regalo">Scrivi il codice</button>')}
  ${card('La tua chiave', a.key ? (a.keyOk ? 'Serve per rientrare se perdi tutti i dispositivi.' : '<span class="warn">Non l\'hai ancora salvata.</span>') : 'Per sicurezza non è scritta qui. Se l\'hai persa puoi crearne un\'altra.', a.key ? '<button class="line" data-a="chiave">Mostra</button>' : '<button class="line" data-a="chiaveNuova">Creane una</button>')}
  <section class="acard list"><b>Dispositivi collegati</b>${dev.map((d) => `<div class="drow"><span>${esc(d.label)}${d.me ? ' <em>questo</em>' : `<small>usato ${ago(d.seen)}</small>`}</span>${d.me ? '' : `<button class="ghost" data-a="stacca" data-id="${d.id}">Scollega</button>`}</div>`).join('') || '<p class="note">Un attimo…</p>'}${dev.length > 2 ? '<button class="ghost" data-a="staccaTutti">Scollega tutti gli altri</button>' : ''}${i && i.young ? `<p class="note">Questo dispositivo è collegato da poco. Per sicurezza potrà cambiare la chiave, scollegare gli altri o eliminare l'account tra ${Math.ceil(i.young / 36e5)} ore; entrando con la chiave si può subito.</p>` : ''}</section>
  <div class="row afoot"><button class="ghost" data-a="esci">Esci da questo dispositivo</button><button class="ghost" data-a="via">Elimina l'account</button></div>
  ${view === 'elimina' ? '<form data-f="elimina" class="inform"><p>Si cancellano subito nome, progressi salvati, amici e punteggio. Non si può tornare indietro. Per confermare scrivi il tuo nome.</p><label class="fld"><span>Nome</span><input name="nome" maxlength="14" autocomplete="off" spellcheck="false"></label><p id="accMsg" class="amsg" role="status"></p><div class="row"><button class="line danger">Elimina per sempre</button><button type="button" class="ghost" data-a="chiudi">Annulla</button></div></form>' : ''}</div>`;
}

// ------------------------------------------------------------ amici
async function load() { if (!Acc.account()) return; try { F = await Acc.api('amici'); askN = F.asks.length; } catch (e) { if (!F) F = null; } drawFriends(); badge(); if (ctx.room() && ctx.room().S) ctx.room().changed(); }
async function act(op, q) { try { F = { ...F, ...(await Acc.api('amici', { op, ...q })) }; askN = F.asks.length; if (F.ok) ctx.toast(F.ok); drawFriends(); badge(); return true; } catch (e) { ctx.toast(e.message); return false; } }
function drawFriends() {
  if (!F) { html('friendList', '<p class="empty">Un attimo…</p>'); return; } const order = F.friends.slice().sort((a, b) => (b.on - a.on) || a.name.localeCompare(b.name, 'it'));
  html('friendList', F.asks.map((f) => `<div class="room ask"><span class="who">${nameTag(f.name)}<small>vuole essere tuo amico</small></span><button class="line" data-f="accetta" data-u="${f.uid}">Accetta</button><button class="ghost" data-f="togli" data-u="${f.uid}" aria-label="Rifiuta">No</button></div>`).join('')
    + order.map((f) => `<div class="room${f.on ? '' : ' off'}"><i class="on${f.on ? ' yes' : ''}"></i><span class="who">${ctx.tier(f.rating)} ${nameTag(f.name)}<small>${isCreator(f.name) ? CREA + ' ' : ''}${f.on ? SOFT[f.s] || 'collegato' : 'non collegato'}</small></span>${f.on && f.s !== 'partita' ? `<button class="line" data-f="invita" data-u="${f.uid}">Invita</button>` : ''}<button class="more" data-f="dono" data-u="${f.uid}" data-n="${esc(f.name)}" aria-label="Fai un regalo a ${esc(f.name)}" title="Fai un regalo">${GIC}</button><button class="more" data-f="chi" data-u="${f.uid}" data-n="${esc(f.name)}" aria-label="Altro su ${esc(f.name)}">⋯</button></div>`).join('')
    + F.sent.map((f) => `<div class="room off"><i class="on"></i><span class="who">${esc(f.name)}<small>non ha ancora risposto</small></span><button class="ghost" data-f="togli" data-u="${f.uid}">Annulla</button></div>`).join('')
    || '<p class="empty">Scrivi il nome di un amico per aggiungerlo. Quando è collegato puoi invitarlo con un tocco.</p>');
  html('blockList', F.blocks.length ? `<details><summary>Giocatori bloccati (${F.blocks.length})</summary>${F.blocks.map((f) => `<div class="room off"><span class="who">${esc(f.name)}</span><button class="ghost" data-f="sblocca" data-u="${f.uid}">Sblocca</button></div>`).join('')}</details>` : '');
}
function friendClick(e) { const b = e.target.closest('[data-f]'); if (!b || b.tagName !== 'BUTTON') return; const uid = b.dataset.u, op = b.dataset.f; if (op === 'chi') person(uid, b.dataset.n); else if (op === 'dono') donate(uid, b.dataset.n); else if (op === 'invita') busyBtn(b, () => invite(uid, '')); else busyBtn(b, () => act(op, { uid })); }
// invita nella stanza aperta, o ne apre una apposta
export async function invite(uid, c) {
  if (!c) { ctx.openRoom(); for (let i = 0; i < 60 && !(ctx.room() && ctx.room().code); i++) await new Promise((r) => setTimeout(r, 100)); c = ctx.room() && ctx.room().code; if (!c) return; }
  if (!ctx.hub.say({ t: 'invita', uid, code: c })) ctx.toast('Non sono collegato al server: riprova tra un momento');
}
// nella stanza: amici collegati da chiamare con un tocco
export function inviteList() { const r = ctx.room(); if (!F) { if (!inviteList.t) { inviteList.t = 1; load(); } return ''; } return F.friends.filter((f) => f.on && f.s !== 'partita' && r && r.S && !r.S.order.includes(f.uid)).slice(0, 6).map((f) => `<div class="man free"><i class="on yes"></i><span><b>${esc(f.name)}</b><small>collegato</small></span><button class="line" data-inv="${f.uid}">Invita</button></div>`).join(''); }
function showInvite() { if (!held || Date.now() - held.at > 90000) { closeInvite(); return; } if (ctx.busy()) return; $('inviteText').innerHTML = `<b>${nameTag(held.name)}</b> ti invita nella sua stanza`; $('invite').hidden = false; ctx.sound('go'); clearTimeout(showInvite.t); showInvite.t = setTimeout(closeInvite, 45000); }
function closeInvite() { held = null; $('invite').hidden = true; clearTimeout(showInvite.t); }
export function free() { if (held) setTimeout(showInvite, 1200); if (gifts.length) setTimeout(showGift, 1600); }

// ------------------------------------------------------------ regali
export function openGift(c = '') { if (c) giftCode = c.toUpperCase(); if (need(() => openGift(), 'Scegli un nome per ritirare il regalo')) return; ctx.showPage('menuAccount'); view = 'regalo'; draw(); const i = $('accBody').querySelector('input[name=regalo]'); if (i) { i.scrollIntoView({ block: 'center' }); if (!ctx.touch || !giftCode) i.focus(); } }
// prima si apre il regalo, poi si vedono gli oggetti uno per uno
export const gifting = () => giftOn;
async function queueGifts(l) {
  const n = (l || []).filter((g) => !gifts.some((x) => x.id === g.id)); if (!n.length || giftOn) return;
  giftOn = true; const ok = await Acc.pull().catch(() => false); giftOn = false; if (!ok) { setTimeout(() => Acc.refresh().catch(() => {}), 20000); return; } gifts.push(...n.filter((g) => !gifts.some((x) => x.id === g.id))); showGift();
}
function showGift() {
  if (!gifts.length || !$('gift').hidden) return; if (ctx.busy()) return;
  if (ctx.covered()) { clearTimeout(showGift.t); showGift.t = setTimeout(showGift, 1200); return; }
  const g = gifts[0], K = Object.fromEntries(Pr.KINDS.map((k) => [k.id, k.one])); giftOn = true;
  const row = (k) => { const d = k.startsWith('decor:') && DECOR.find((x) => x.id === k.slice(6)), it = !d && Pr.itemById(k); if (!d && !it) return ''; const had = it && Pr.state.known && Pr.state.known[k]; return `<div class="gi" style="--r:${it ? Pr.RARITY[it.r].col : '#a9b4d6'}"><b>${esc((d || it).name)}</b><small>${d ? 'Per il tuo tetto' : `${K[Pr.kindOf(k)]}, ${Pr.RARITY[it.r].name.toLowerCase()}`}${had ? ', ce l\'avevi già' : ''}</small></div>`; };
  $('giftTitle').innerHTML = g.from ? `Un regalo da ${nameTag(g.from)}` : 'Hai ricevuto un regalo'; $('giftOk').textContent = g.from ? 'Grazie!' : 'Prendi';
  $('giftNote').textContent = g.note || ''; $('giftNote').hidden = !g.note; $('giftList').innerHTML = (g.tokens ? `<div class="gi tk"><b><i class="coin"></i>${g.tokens.toLocaleString('it-IT')}</b><small>gettoni</small></div>` : '') + (g.xp ? `<div class="gi" style="--r:var(--cyan)"><b>+${g.xp.toLocaleString('it-IT')}</b><small>esperienza</small></div>` : '') + (g.items.length > 3 ? `<p class="small-t left">${g.items.length} oggetti</p>` : '') + g.items.map(row).join('');
  $('gift').hidden = false; ctx.sound('win'); $('giftOk').focus({ preventScroll: true });
}
function closeGift() {
  const g = gifts.shift(); $('gift').hidden = true; giftOn = false; if (!g) return; Acc.api('visto', { id: g.id }).catch(() => {}); if (g.from) Acc.api('grazie', { id: g.id }).catch(() => {});
  for (const k of g.items) if (k.startsWith('decor:') && !Pr.state.decor.on.includes(k.slice(6))) Pr.decorToggle(k.slice(6));
  ctx.refresh(); if (gifts.length) setTimeout(showGift, 600);
}

// ------------------------------------------------------------ una persona
export function person(uid, name) { if (!Acc.on || !uid || !Acc.account() || uid === Acc.account().uid) return; present = null; who = { uid, name }; sheet(''); }
function sheet(v) {
  const f = F && F.friends.some((x) => x.uid === who.uid), bl = F && F.blocks.some((x) => x.uid === who.uid), r = ctx.room(), kick = r && r.boss && r.S.order.includes(who.uid);
  $('sheet').hidden = false; $('sheetBody').innerHTML = `<h3>${nameTag(who.name)}</h3>` + (v === 'segnala' ? `<p>Che cosa non va? La segnalazione arriva a chi gestisce il gioco; ${esc(who.name)} non saprà chi l'ha mandata.</p>${Object.entries(WHY).map(([k, t]) => `<button class="line wide" data-s="perche" data-w="${k}">${t}</button>`).join('')}`
    : `${f ? `<button class="primary wide" data-s="dono">Fai un regalo</button>` : ''}${kick ? '<button class="line wide" data-s="fuori">Fai uscire dalla stanza</button>' : ''}<button class="line wide" data-s="${f ? 'togli' : 'chiedi'}">${f ? 'Togli dagli amici' : 'Chiedi l\'amicizia'}</button><button class="line wide" data-s="${bl ? 'sblocca' : 'blocca'}">${bl ? 'Sblocca' : 'Blocca'}<small>${bl ? '' : 'non potrà invitarti né trovarti nella partita rapida'}</small></button><button class="line wide" data-s="segnala">Segnala</button>`) + '<button class="ghost wide" data-s="chiudi">Chiudi</button>';
}
async function sheetClick(e) {
  if (e.target.id === 'sheet') { present = null; $('sheet').hidden = true; return; } const b = e.target.closest('[data-s]'); if (!b || b.disabled) return; const s = b.dataset.s;
  if (present && presentClick(s, b)) return;
  if (s === 'chiudi') { $('sheet').hidden = true; return; } if (s === 'segnala') { sheet('segnala'); return; } if (s === 'dono') { donate(who.uid, who.name); return; } $('sheet').hidden = true;
  if (s === 'fuori') { ctx.room().kick(who.uid); return; } if (s === 'perche') { try { await Acc.api('segnala', { uid: who.uid, why: b.dataset.w }); ctx.toast('Segnalazione mandata, grazie'); } catch (x) { ctx.toast(x.message); } return; }
  await act(s, { uid: who.uid });
}

// ------------------------------------------------------------ regalo a un amico
// uid '' = l'oggetto è già scelto (dalla Collezione) e si sceglie a chi
export async function donate(uid, name = '', item = '') {
  if (need(() => donate(uid, name, item), 'Scegli un nome per fare regali agli amici')) return;
  present = { uid, name, tab: item ? 'item' : 'tok', tok: TOKENS[0], item, msg: new Date().getMonth() === 11 && new Date().getDate() < 27 ? 1 : 0, q: '' }; $('sheet').hidden = false; drawGift(); if (!F || !uid) { await load(); if (present) drawGift(); }
}
export const canDonate = () => Acc.on && !!Acc.account();
function drawGift(err = '') {
  const g = present, T = Pr.state.tokens, lv = Pr.level().l, box = $('sheetBody'), old = box.querySelector('.gpick'), top = old ? old.scrollTop : 0, left = F && F.doni !== undefined ? F.doni : SEND;
  if (!g.uid) {
    const it = giftable(g.item), L = F ? F.friends.slice().sort((a, b) => (b.on - a.on) || a.name.localeCompare(b.name, 'it')) : null;
    box.innerHTML = `<h3>${esc(it.name)}: a chi lo regali?</h3>` + (!L ? '<p>Un attimo…</p>' : L.length ? `<div class="gpick">${L.map((f) => `<button class="line wide" data-s="achi" data-u="${f.uid}" data-n="${esc(f.name)}">${esc(f.name)}</button>`).join('')}</div>` : '<p>Non hai ancora amici nel gioco. Aggiungine uno dalla pagina Online: basta il suo nome.</p><button class="primary wide" data-s="online">Vai a Online</button>') + '<button class="ghost wide" data-s="annulla">Annulla</button>'; return;
  }
  const items = giftList().filter((i) => lv >= i.lv).sort((a, b) => a.price - b.price), it = g.item && giftable(g.item), cost = g.tab === 'item' ? (it ? it.price : 0) : g.tok, poor = cost > T;
  const pic = (i) => (i.id.startsWith('decor:') ? `<i class="sw roofi" style="--c:${DECOR.find((d) => 'decor:' + d.id === i.id).col || '#8a5cff'}"></i>` : swatch(Pr.itemById(i.id)));
  box.innerHTML = `<h3>Un regalo per ${esc(g.name)}</h3><div class="seg"><button data-s="tab" data-v="tok" class="${g.tab === 'tok' ? 'on' : ''}">Gettoni</button><button data-s="tab" data-v="item" class="${g.tab === 'item' ? 'on' : ''}">Un oggetto</button></div>`
    + (g.tab === 'tok' ? `<div class="gtok">${TOKENS.map((n) => `<button data-s="tok" data-v="${n}" class="${n === g.tok ? 'on' : ''}" ${n > T ? 'disabled' : ''}><i class="coin"></i>${n}</button>`).join('')}</div>`
      : `<div class="gpick">${items.map((i) => `<button data-s="item" data-v="${i.id}" class="gopt${i.id === g.item ? ' on' : ''}" ${i.price > T ? 'disabled' : ''}>${pic(i)}<b>${esc(i.name)}<small>${i.r ? Pr.RARITY[i.r].name : 'Per il tetto'}</small></b><span><i class="coin"></i>${i.price}</span></button>`).join('')}</div>`)
    + `<div class="gmsg">${MSG.map((m, i) => `<button data-s="msg" data-v="${i}" class="${i === g.msg ? 'on' : ''}">${m}</button>`).join('')}</div>`
    + `<p class="gerr" role="status">${err ? `<b>${esc(err)}</b>` : !left ? `Oggi hai già fatto ${SEND} regali: domani puoi farne altri.` : `Hai ${many(T)} gettoni. Oggi puoi fare ancora ${left === 1 ? 'un regalo' : left + ' regali'}.`}</p>`
    + `<button class="primary wide big" data-s="manda" ${g.busy || !left || poor || !cost ? 'disabled' : ''}>${g.busy ? 'Un attimo…' : g.tab === 'item' && !it ? 'Scegli un oggetto' : `Regala <span class="tok"><i class="coin"></i>${cost}</span>`}</button><button class="ghost wide" data-s="annulla">Annulla</button>`;
  const now = box.querySelector('.gpick'); if (now) now.scrollTop = top;
}
function presentClick(s, b) {
  const g = present, v = b.dataset.v; if (g.busy) return true;
  if (s === 'annulla') { present = null; $('sheet').hidden = true; } else if (s === 'online') { present = null; $('sheet').hidden = true; ctx.showPage('menuOnline'); }
  else if (s === 'achi') { g.uid = b.dataset.u; g.name = b.dataset.n; drawGift(); }
  else if (s === 'tab') { g.tab = v; drawGift(); } else if (s === 'tok') { g.tok = +v; drawGift(); } else if (s === 'item') { g.item = v; drawGift(); } else if (s === 'msg') { g.msg = +v; drawGift(); }
  else if (s === 'manda') {
    g.busy = true; drawGift(); Acc.donate({ uid: g.uid, msg: g.msg, ...(g.tab === 'item' ? { item: g.item } : { tokens: g.tok }) }).then((left) => {
      if (F) F.doni = left; ctx.sound('win'); ctx.toast(`Regalo mandato a ${g.name}`); ctx.refresh(); if (present === g) { present = null; $('sheet').hidden = true; }
    }, (e) => { g.busy = false; if (present === g) drawGift(e.message); else ctx.toast(e.message); });
  } else return false; return true;
}

// ------------------------------------------------------------ classifica
export async function renderLadder(tier) {
  const t = tierOf(profile.rating), a = Acc.account(), i = Acc.info(); $('rankTabs').hidden = !a; $('rankText').textContent = a ? 'Partita rapida e partite aperte valgono per la classifica. Con gli amici, in stanza, si gioca senza punti.' : 'Scegli un nome dalla pagina Online per entrare in classifica.';
  $('rankMe').innerHTML = `${tier(profile.rating)}<div><div class="big">${profile.rating}</div><small>${t.name} · ${profile.w} vinte, ${profile.l} perse${i && i.pos ? ` · ${i.pos}º posto` : ''}</small></div>`;
  for (const b of $('rankTabs').children) b.classList.toggle('on', b.dataset.l === ladTab);
  $('histList').innerHTML = (i ? i.hist : []).slice(0, 12).map((h) => `<div class="rank-row"><span class="n">${h.won ? 'V' : 'P'}</span><span>${h.uid ? `<button class="name" data-who="${h.uid}" data-name="${esc(h.op)}">${nameTag(h.op)}</button>` : esc(h.op)} · ${h.s[0]}-${h.s[1]}${h.off ? ', abbandono' : ''}</span><span class="wl">${h.ranked ? '' : 'amichevole'}</span><span class="r ${h.d >= 0 ? 'up' : 'down'}">${h.ranked ? (h.d >= 0 ? '+' : '') + h.d : ''}</span></div>`).join('') || '<p class="empty">Ancora nessuna partita online.</p>';
  if (!a) { $('rankList').innerHTML = ''; return; } const tab = ladTab;
  try { const r = await Acc.api('classifica', { amici: tab === 'amici' ? 1 : 0 }); if (tab !== ladTab) return;
    $('rankList').innerHTML = r.top.length ? r.top.map((q) => `<div class="rank-row${q.me ? ' me' : ''}"><span class="n">${q.pos}</span><span>${tier(q.rating)} ${q.me ? `${nameTag(q.name)} (tu)` : `<button class="name" data-who="${esc(q.uid)}" data-name="${esc(q.name)}">${nameTag(q.name)}</button>`}</span><span class="wl">${q.w}-${q.l}</span><span class="r">${q.rating}</span></div>`).join('') + (tab === 'tutti' && r.pos > 50 ? `<p class="small-t">Tu sei al ${r.pos}º posto.</p>` : '') : '<p class="empty">Ancora nessuno: la prima partita classificata può essere la tua.</p>';
  } catch (e) { $('rankList').innerHTML = `<p class="empty">${esc(e.message)}</p>`; }
}
