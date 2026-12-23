// Serpentara Smash — accompagna chi gioca: la scheda dei primi passi, il
// percorso "Per cominciare" nel menu e la guida a colpi e modalità.

import * as Pr from './progress.js';
import { esc } from './menu.js';
import { STEPS } from './training.js';

const $ = (id) => document.getElementById(id);
let ctx = null, tab = 'colpi', tipT = 0;

// ------------------------------------------------------------ percorso
const PATH = [
  { id: 'school', t: 'Impara i colpi', d: 'Sette gesti in due minuti: rispondere, mirare, dare effetto, schiacciare, servire.', go: 'Comincia', done: () => !!Pr.state.seen.school },
  { id: 'casa', t: 'Scegli casa tua', d: 'Apri la mappa e tocca un palazzo. Il primo è gratis, e il suo tetto diventa il tuo campo.', go: 'Apri la mappa', done: () => Pr.palCount() > 0 },
  { id: 'leo', t: 'Batti Matteo Coluzzi', d: 'È il primo dei nove campioni del quartiere. Gioca in casa, a Sant\'Ugo.', go: 'Vai a Sant\'Ugo', done: () => Pr.champStars(0) > 0 },
  { id: 'vicino', t: 'Conquista un palazzo', d: 'Le frecce arancioni sulla mappa indicano quelli vicini a casa tua. Si gioca sul loro tetto.', go: 'Vedi i vicini', done: () => Pr.palCount() > 1 },
  { id: 'segnale', t: 'Raccogli un segnale', d: 'Dopo le partite, sulla mappa compaiono luci con dentro una figurina. Toccane una.', go: 'Cerca i segnali', done: () => Pr.cardCount() > 0 },
  { id: 'serata', t: 'Fai una serata sul tetto', d: 'Gli ospiti salgono uno alla volta, sempre più forti. Vai avanti finché vinci.', go: 'Vai sul tetto', done: () => Pr.state.dif.tot > 0 },
  { id: 'amici', t: 'Gioca con qualcuno', d: 'Crea una stanza e manda il link. Si entra dal telefono, senza installare niente.', go: 'Gioca online', done: () => !!Pr.state.seen.online || Pr.state.tot.onW > 0 },
];
const PATH_TOK = 20;
export function initGuide(c) {
  ctx = c;
  // chi gioca già da un pezzo non ha bisogno del percorso
  if (!Pr.state.path) { Pr.state.path = { got: {}, off: Pr.state.tot.games > 25 }; for (const s of PATH) if (s.done()) Pr.state.path.got[s.id] = 1; Pr.save(); }
  $('pathBox').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.off !== undefined) { Pr.state.path.off = true; Pr.save(); renderPath(); c.refresh(); } else if (b.dataset.path) c.go(b.dataset.path); });
  $('helpTabs').addEventListener('click', (e) => { const b = e.target.closest('[data-h]'); if (b) { tab = b.dataset.h; renderHelp(); } });
  $('helpBody').addEventListener('click', (e) => { const b = e.target.closest('[data-go]'); if (b) c.go(b.dataset.go); });
}
export const pathOn = () => !Pr.state.path.off && PATH.some((s) => !s.done());
export function renderPath() {
  const P = Pr.state.path, el = $('pathBox'); let won = 0;
  for (const s of PATH) if (s.done() && !P.got[s.id]) { P.got[s.id] = 1; won++; }
  if (won) { const end = PATH.every((s) => s.done()); if (!P.off) { Pr.reward({}, won * 10, won * PATH_TOK + (end ? 100 : 0)); ctx.toast(end ? 'Percorso finito: +100 gettoni. Adesso il quartiere è tuo.' : `Fatto! +${won * PATH_TOK} gettoni`); } else Pr.save(); }
  const on = pathOn(); el.hidden = !on; $('btnTour').className = on ? 'line wide big' : 'primary wide big'; $('goalBox').hidden = on; if (!on) return;
  const k = PATH.findIndex((s) => !s.done()), s = PATH[k], n = PATH.filter((q) => q.done()).length;
  el.innerHTML = `<div class="ph"><span>Per cominciare</span><i>${PATH.map((q, i) => `<u class="${q.done() ? 'ok' : i === k ? 'now' : ''}"></u>`).join('')}</i>${n >= 3 ? '<button class="link" data-off>Nascondi</button>' : ''}</div><b>${esc(s.t)}</b><p>${esc(s.d)}</p><button class="primary wide" data-path="${s.id}">${esc(s.go)}</button>`;
}

// ------------------------------------------------------------ primi passi
let said = '';
export function coach(game, note = '') {
  const el = $('coach'), on = !!game && game.type === 'scuola' && game.phase !== 'over'; clearTimeout(tipT); el.hidden = !on; if (!on) { said = ''; return; }
  const tr = game.tr, S = STEPS[tr.step]; if (!S) { el.hidden = true; return; }
  const key = `${tr.step}|${tr.done}|${note}`; if (key === said) return; said = key;
  el.className = note ? 'note' : '';
  if ($('coachGes').dataset.g !== S.g) { $('coachGes').dataset.g = S.g; $('coachGes').className = 'ges g-' + S.g; }
  $('coachN').textContent = `Passo ${tr.step + 1} di ${STEPS.length}`; $('coachT').textContent = S.title; $('coachP').textContent = note || (ctx.touch && S.touch ? S.touch : S.text);
  $('coachD').innerHTML = Array.from({ length: S.n }, (_, i) => `<i class="${i < tr.done ? 'on' : ''}"></i>`).join('');
}

// ------------------------------------------------ consigli in partita
// Nelle prime partite contro il computer, dopo un punto perso: perché è
// successo e cosa provare. Ognuno compare al massimo due volte.
const TIPS = {
  'Non presa': ['stay', 'Ti è scappata', 'Vai dove la palla rimbalza, poi aspettala un passo indietro: la racchetta la colpisce da sola.'],
  'Doppio rimbalzo': ['stay', 'Doppio rimbalzo', 'Era corta: porta la racchetta avanti, verso la rete, prima del secondo rimbalzo.'],
  'Fuori': ['fwd', 'È uscita', 'Hai spinto troppo per una palla bassa. Aspetta che salga, o accompagnala più piano.'],
  'Rete': ['fwd', 'Sulla rete', 'Il taglio dell\'avversario tira giù la palla. Rispondi spingendo in avanti, o tagliando anche tu.'],
  'Servizio sbagliato': ['serve', 'Servizio sbagliato', 'Trascina un po\' meno e guarda l\'anteprima: deve toccare le due metà del tavolo.'],
};
export function tip(reason) {
  const t = TIPS[reason], seen = Pr.state.seen, k = 'tip:' + reason; if (!t || Pr.state.tot.games > 4 || (seen[k] || 0) >= 2) return;
  seen[k] = (seen[k] || 0) + 1; Pr.save(); clearTimeout(tipT); tipT = setTimeout(() => show(t), 1500);   // dopo la scritta del punto
}
function show(t) {
  if ($('hud').hidden) return; said = '';
  $('coachGes').dataset.g = t[0]; $('coachGes').className = 'ges g-' + t[0]; $('coachN').textContent = 'Consiglio'; $('coachT').textContent = t[1]; $('coachP').textContent = t[2]; $('coachD').innerHTML = '';
  $('coach').className = ''; $('coach').hidden = false; tipT = setTimeout(() => { if ($('coachN').textContent === 'Consiglio') $('coach').hidden = true; }, 5200);
}

// ------------------------------------------------------------ guida
const M = (id, name, what, win, go, btn) => ({ id, name, what, win, go, btn });
export const MODES_GUIDE = [
  { g: 'Nel quartiere', l: [
    M('campioni', 'I nove campioni', 'Nove luoghi veri della Serpentara, ognuno con un campione che gioca a modo suo. Si affrontano in ordine, si vince a 11.', 'La racchetta del campione e fino a 3 stelle: meno punti subisci, più ne prendi.', 'mappa', 'Apri la mappa'),
    M('mini', 'Mini-giochi dei luoghi', 'In ogni luogo c\'è anche una prova a punteggio: bersagli, corsie, banchi da accendere, il treno che accelera.', 'Fino a 3 stelle per luogo e un record da battere.', 'mappa', 'Apri la mappa'),
    M('palazzi', 'Palazzi', 'Parti da casa tua e conquisti i palazzi vicini, uno alla volta, giocando sul loro tetto. Il grado, da I a V, dice quanto è forte chi difende. Alcuni tetti hanno una regola: vento, gravità lunare, blackout.', 'Il palazzo resta tuo e si accende sulla mappa. Con tutta una via arrivano gettoni in più.', 'palazzi', 'Prossimo palazzo'),
    M('tetto', 'Il tuo tetto', 'È il tuo campo: lo arredi, scegli la regola della casa e inviti chi vuoi. Nella serata sul tetto gli ospiti salgono uno alla volta, sempre più forti, a 3 punti.', 'Gettoni a ogni ospite e arredi che si sbloccano solo così.', 'tetto', 'Vai sul tetto'),
    M('segnali', 'Segnali e album', 'Dopo ogni partita sulla mappa si accendono dei segnali. Li cerchi, li tocchi e trovi una figurina con una storia del quartiere.', 'Ogni serie completa regala un oggetto.', 'album', 'Apri l\'album'),
  ] },
  { g: 'Da solo, quando vuoi', l: [
    M('veloce', 'Partita veloce', 'Scegli avversario, campo e regole. Con le regole Arcade giocando bene si carica il SUPER: Fulmine, Boomerang o Fantasma.', 'Esperienza e gettoni.', 'veloce', 'Gioca'),
    M('giorno', 'Sfida del giorno', 'Un mini-gioco diverso ogni giorno, con le stesse palle per tutti. Puoi mandare un link: chi lo apre gioca la tua stessa prova e vede chi ha fatto meglio.', 'Stelle e gettoni; dopo sette giorni un titolo.', 'giorno', 'Gioca quella di oggi'),
    M('torneo', 'Torneo del quartiere', 'Otto giocatori, partite a 7, chi perde esce. Si apre dopo quattro campioni battuti.', 'La coppa, e un\'esultanza d\'oro.', 'torneo', 'Vedi il torneo'),
    M('allena', 'Allenamento', 'Bersagli per 60 secondi, senza avversario.', 'Il tuo record, e la mano più calda.', 'allena', 'Allenati'),
  ] },
  { g: 'Con gli amici, in una stanza', l: [
    M('duel', 'Uno contro uno', 'La sfida classica, da 2 persone. Si tiene il conto delle partite vinte finché avete voglia.', 'Esperienza, gettoni e imprese online.', 'online', 'Crea una stanza'),
    M('king', 'Re del tavolo', 'Da 3 persone. Chi vince resta al tavolo, chi perde torna in fila e intanto guarda e fa il tifo.', 'Vince chi arriva prima a 5 partite.', 'online'),
    M('derby', 'Derby dei palazzi', 'Serpentara 1 contro Serpentara 2. Ogni partita vale un palazzo vero, con la sua regola.', 'Vince la squadra che ne prende 3.', 'online'),
    M('cup', 'Torneo tra amici', 'Tabellone a eliminazione, da 3 a 8 persone. Chi è fuori guarda le partite degli altri.', 'La coppa della serata.', 'online'),
    M('race', 'Gara a mini-giochi', 'Tutti insieme nello stesso momento, con le stesse palle. Il punteggio degli altri lo vedi salire mentre giochi.', 'Tre prove: vince chi fa più punti in totale.', 'online'),
  ] },
  { g: 'Con chi trovi', l: [
    M('rapida', 'Partita rapida', 'Ti trova un avversario da sola. È classificata: se vinci sali, se perdi scendi.', 'Punti in classifica, dal Bronzo in su.', 'online', 'Vai online'),
    M('guarda', 'Guarda una partita', 'Nella pagina Online ci sono le partite in corso: puoi entrare come spettatore e mandare reazioni.', '', 'online'),
  ] },
];
const GEST = [
  ['stay', 'Blocco', 'Racchetta ferma: la palla torna indietro da sola. Il colpo più sicuro.'], ['aim', 'Mira', 'La palla va dalla parte del bordo che la tocca. Il mirino sul tavolo mostra dove andrà.'],
  ['fwd', 'Topspin', 'Spingi in avanti mentre colpisci. Più forte spingi, più è veloce.'], ['back', 'Taglio e smorzata', 'Tira indietro: la palla rallenta. Piano, su una palla corta, cade appena dopo la rete.'],
  ['side', 'Effetto e tiro a giro', 'Muovi di lato: la palla curva. In diagonale curva e va veloce.'], ['smash', 'Schiacciata', 'Quando la palla è alta diventa rossa: spingi forte in avanti.'],
  ['serve', 'Servizio', 'Tieni premuto, trascina per scegliere l\'effetto guardando l\'anteprima, rilascia.'], ['perf', 'Colpo perfetto', 'Palla al centro della racchetta, nel punto più alto del rimbalzo, con un gesto deciso.'],
];
export function renderHelp() {
  for (const b of $('helpTabs').children) b.classList.toggle('on', b.dataset.h === tab);
  const el = $('helpBody');
  if (tab === 'colpi') el.innerHTML = `<p class="lead">La racchetta segue il mouse o il dito e colpisce da sola quando la palla arriva. Tu decidi dove stare e che gesto fare.</p><div class="gests">${GEST.map(([g, t, d]) => `<div><span class="ges g-${g}"><i></i><u></u></span><span><b>${t}</b><small>${d}</small></span></div>`).join('')}</div>`
    + '<p class="small-t left">Scia della palla: <span class="c-top">arancio</span> topspin, <span class="c-back">azzurro</span> taglio, <span class="c-side">viola</span> laterale. Le partite normali si vincono a 11 con due punti di scarto. Pausa: tasto <b>P</b>.</p><button class="line wide" data-go="school">Rifai i primi passi</button>';
  else if (tab === 'modi') el.innerHTML = MODES_GUIDE.map((G) => `<div class="label mt2">${G.g}</div>${G.l.map((m) => `<div class="gm"><b>${m.name}</b><p>${m.what}</p>${m.win ? `<p class="gw">${m.win}</p>` : ''}${m.btn ? `<button class="line" data-go="${m.go}">${m.btn}</button>` : ''}</div>`).join('')}`).join('');
  else el.innerHTML = `<p class="lead">Giocando sali di livello e guadagni gettoni. Non si compra niente con soldi veri e non ci sono estrazioni: di ogni oggetto sai prima come si ottiene.</p>
    <div class="gm"><b>Livello</b><p>Ogni partita dà esperienza. Salendo di livello si aprono i campioni successivi e gli oggetti più rari: rari dal 6, epici dal 14, leggendari dal 24, mitici dal 35.</p></div>
    <div class="gm"><b>Gettoni</b><p>Arrivano da partite, missioni del giorno, vie completate e serate sul tetto. Si spendono in racchette, scie, palline e arredi.</p></div>
    <div class="gm"><b>Forme delle racchette</b><p>Una racchetta nuova è spenta. Vincendo con lei in mano si accende (forma II) e poi arriva al massimo (forma III).</p></div>
    <div class="gm"><b>Imprese</b><p>Obiettivi difficili, ognuno con un oggetto che non si può comprare.</p><button class="line" data-go="imprese">Vedi le imprese</button></div>
    <div class="gm"><b>Aura</b><p>È la somma del valore di quello che possiedi. La vedono anche gli altri nelle stanze online.</p></div>`;
}
