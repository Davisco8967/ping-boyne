// Serpentara Smash — i nomi dei giocatori: come devono essere fatti e quali non
// vanno bene. Il gioco li controlla mentre si scrive, il server decide.

export const MIN = 3, MAX = 14;
// "Dàvi_Sco 95" e "davisco95" sono lo stesso nome: conta solo questa forma
export const nameKey = (s) => String(s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const RESERVED = new Set(['admin', 'administrator', 'amministratore', 'moderatore', 'moderator', 'staff', 'server', 'sistema', 'system', 'arbitro', 'ospite', 'guest', 'giocatore', 'avversario', 'spettatore', 'cpu', 'computer', 'serpentara', 'serpentarasmash', 'null', 'undefined', 'anonimo', 'tu', 'io', 'creatore', 'ilcreatore', 'creator', 'autore', 'sviluppatore', 'developer', 'fondatore']);

// Parole che offendono qualcuno, bestemmie, violenza. "in" vale ovunque nel
// nome, "solo" soltanto se è tutto il nome (altrimenti colpirebbe nomi normali).
const IN = ['negr', 'nigg', 'nigga', 'zingar', 'froci', 'frocio', 'ricchion', 'culatton', 'finocchion', 'checca', 'faggot', 'mongoloid', 'handicappat', 'ritardat', 'mignott', 'puttan', 'zoccol', 'troia', 'troie', 'baldracc', 'bagasci', 'cazz', 'coglion', 'minchi', 'stronz', 'vaffan', 'fanculo', 'incul', 'pompin', 'sborr', 'figadimerda', 'merda', 'porcodio', 'diocan', 'dioporc', 'diomerd', 'diobo', 'madonnaputt', 'madonnatro', 'porcamadonn', 'porcoddio', 'hitler', 'nazist', 'naziskin', 'siegheil', 'heilh', 'mussolin', 'stupr', 'pedofil', 'pedoporn', 'suicid', 'ammazzat', 'terrorist', 'isis666', 'fuck', 'bitch', 'cunt', 'whore', 'rapist', 'pornhub', 'xvideos', 'kkk', 'giudeodi', 'ebreodi'];
const SOLO = ['troione', 'gay', 'ebreo', 'nazi', 'duce', 'dux', 'puta', 'dio', 'gesu', 'allah', 'madonna', 'figa', 'fica', 'culo', 'tette', 'cesso', 'down', 'porno', 'sesso', 'droga', 'cocaina', 'eroina', 'slut', 'dick', 'cock', 'penis', 'pene', 'vagina', 'anal', 'ano'];
const leet = (k) => k.replace(/0/g, 'o').replace(/[1!]/g, 'i').replace(/3/g, 'e').replace(/4/g, 'a').replace(/5/g, 's').replace(/7/g, 't').replace(/8/g, 'b').replace(/9/g, 'g');
// due nomi che a occhio si confondono: o e 0, i e 1…
export const alike = (a, b) => leet(nameKey(a)).replace(/l/g, 'i') === leet(nameKey(b)).replace(/l/g, 'i');
const squeeze = (k) => k.replace(/(.)\1+/g, '$1');

export const tidy = (s) => String(s || '').normalize('NFC').replace(/\s+/g, ' ').trim();
// '' = va bene, altrimenti la frase da mostrare
export function nameError(raw) {
  const s = tidy(raw), k = nameKey(s);
  if (s.length < MIN) return `Servono almeno ${MIN} caratteri`;
  if (s.length > MAX) return `Al massimo ${MAX} caratteri`;
  if (!/^[A-Za-z0-9À-ÖØ-öø-ÿ][A-Za-z0-9À-ÖØ-öø-ÿ _.-]*$/.test(s)) return 'Solo lettere, numeri, spazi e . _ -';
  if (k.length < MIN) return 'Servono almeno tre lettere o numeri';
  if (/^\d+$/.test(k)) return 'Metti almeno una lettera';
  if (RESERVED.has(k)) return 'Questo nome è riservato, scegline un altro';
  if (/\d{8,}/.test(k)) return 'Troppi numeri di fila: non usare un numero di telefono';
  const l = leet(k), letters = l.replace(/[0-9]/g, ''), no = 'Questo nome non va bene, scegline un altro';
  // anche con le lettere raddoppiate per aggirare il controllo
  if (IN.some((w) => k.includes(w) || l.includes(w) || (squeeze(w).length > 4 && squeeze(l).includes(squeeze(w))))) return no;
  if (SOLO.includes(letters) || SOLO.includes(k.replace(/[0-9]/g, '')) || SOLO.includes(squeeze(letters))) return no;
  return '';
}

// ------------------------------------------------------------ il creatore del gioco
// Il nome lo dice il server, che i nomi li tiene unici: qui si mette solo l'etichetta.
let creator = '';
export const setCreator = (n) => { creator = nameKey(n); };
export const isCreator = (n) => !!creator && nameKey(n) === creator;
const safe = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const nameTag = (n) => (isCreator(n) ? `<span class="crea">${safe(n)}</span>` : safe(n));
export const CREA = '<em class="ctag">Creatore</em>';          // da mettere accanto allo stato, dove il nome sta stretto
