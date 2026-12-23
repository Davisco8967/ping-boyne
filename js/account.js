// Serpentara Smash — l'account: un nome e una chiave, niente altro.
//
// Il dispositivo tiene un gettone che lo fa riconoscere dal server; la chiave
// (16 lettere) serve per rientrare da un altro dispositivo. Nessuna email,
// nessuna password scelta da ricordare o da rubare altrove.
//
// Il salvataggio viaggia da solo: dopo le partite e quando si lascia la pagina.
// Se due dispositivi hanno giocato entrambi, i progressi si uniscono (save.js).

import { setCreator } from './names.js';
import { SERVER } from './server.js';
import { merge, same, ONLINE } from './save.js';
import * as Pr from './progress.js';
import { profile, save as saveProfile } from './profile.js';

const KEY = 'serpentara-account';
export const on = !!SERVER;
export const PROTO = 2;
const read = () => { try { const a = JSON.parse(localStorage.getItem(KEY) || 'null'); return a && typeof a.token === 'string' && typeof a.uid === 'string' ? a : null; } catch (e) { return null; } };
let acc = on ? read() : null, listeners = [];
export const account = () => acc;
export const token = () => (acc ? acc.token : '');
const keep = () => { try { if (acc) localStorage.setItem(KEY, JSON.stringify(acc)); else localStorage.removeItem(KEY); } catch (e) { /* spazio pieno o modalità privata */ } };
export const onChange = (f) => listeners.push(f);
const tell = (why) => listeners.forEach((f) => f(why));

// nome del dispositivo, solo per riconoscerlo nell'elenco
export function deviceName() {
  const u = navigator.userAgent, m = /iPhone/.test(u) ? 'iPhone' : /iPad/.test(u) || (/Macintosh/.test(u) && navigator.maxTouchPoints > 1) ? 'iPad' : /Android/.test(u) ? 'Android' : /Macintosh/.test(u) ? 'Mac' : /Windows/.test(u) ? 'Windows' : /Linux/.test(u) ? 'Linux' : 'Dispositivo';
  const b = /Edg\//.test(u) ? 'Edge' : /Firefox|FxiOS/.test(u) ? 'Firefox' : /Chrome|CriOS/.test(u) ? 'Chrome' : /Safari/.test(u) ? 'Safari' : ''; return `${m} ${b}`.trim();
}

export async function api(op, body = {}, opt = {}) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), 12000); let r, j = {};
  try {
    r = await fetch(`${SERVER}/api/${op}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(acc && !opt.open ? { Authorization: 'Bearer ' + acc.token } : {}) }, body: JSON.stringify(body), signal: c.signal, keepalive: !!opt.last });
    j = await r.json();
  } catch (e) { const x = new Error('Il server non risponde. Controlla la connessione e riprova.'); x.net = true; throw x; } finally { clearTimeout(t); }
  if (r.ok) return j;
  const e = new Error(j.error || 'Il server ha avuto un problema, riprova tra poco'); e.status = r.status; e.why = j.why; e.data = j;
  if (r.status === 401 && acc && !opt.open) dropped('fuori');
  throw e;
}

// ------------------------------------------------------------ entrare e uscire
function enter(r, key) { acc = { uid: r.uid, name: r.name, token: r.token, key: key || '', keyOk: !key, v: 0, base: null, ts: 0, tries: [] }; checked = false; keep(); tell('entrato'); }
export async function create(name) { const r = await api('nuovo', { name, device: deviceName() }, { open: true }); enter(r, r.key); sync(); return r; }
// i progressi già presenti qui: true = da unire a quelli dell'account
export async function login(name, key) { return arrive(await api('entra', { name, key, device: deviceName() }, { open: true })); }
// Se qui c'era già un account si lascia solo quando il codice è buono: un codice
// scaduto non deve costare l'accesso a quello di prima.
export async function link(code) {
  const old = acc, r = await api('collega', { code, device: deviceName() }, { open: true }), out = await arrive(r);
  if (old) { fetch(`${SERVER}/api/esci`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + old.token }, body: '{}' }).catch(() => {}); out.same = old.uid === r.uid; out.ask = false; }
  return out;
}
async function arrive(r) {
  const guest = hasProgress(); enter(r, ''); let d = { v: 0, data: null }; try { d = await api('leggi'); } catch (e) { /* si riprova con sync */ }
  // la scelta tocca a chi gioca solo se ci sono progressi da tutte e due le parti
  return { name: r.name, ask: !!(guest && d.data), remote: d };
}
export const hasProgress = () => Pr.state.xp > 0 || Object.keys(profile.tour).length > 0 || Pr.palCount() > 0;
// dopo l'ingresso: tiene solo l'account, oppure unisce
export async function choose(remote, join) { if (!join && remote.data) { apply(remote.data); acc.v = remote.v; acc.base = remote.data; keep(); tell('progressi'); } await sync(); }

export async function newKey() { const r = await api('chiave'); acc.key = r.key; acc.keyOk = false; keep(); tell('chiave'); return r.key; }
export function keySeen() { if (acc && !acc.keyOk) { acc.keyOk = true; keep(); tell('chiave'); } }
export const showKey = (k) => (k || '').replace(/(.{4})(?=.)/g, '$1-');
export async function rename(name) { const r = await api('rinomina', { name }); acc.name = r.name; keep(); tell('nome'); return r; }
export function setName(n) { if (acc && acc.name !== n) { acc.name = n; keep(); tell('nome'); } }
// Esce da qui. I progressi restano nell'account; questo dispositivo riparte da zero.
export async function logout() { Pr.sandbox(false); if (!(await sync())) { const e = new Error('Non riesco a salvare gli ultimi progressi: riprova quando c\'è connessione.'); e.unsaved = true; throw e; } await api('esci'); wipe(); }
export async function remove(name) { Pr.sandbox(false); await api('elimina', { name }); acc = null; keep(); tell('fuori'); }
export function wipe() { acc = null; keep(); try { for (const k of ['serpentara-progress', 'pingboyne-profile', 'pingboyne-resume', 'serpentara-vero']) localStorage.removeItem(k); } catch (e) { /* */ } stopped = true; location.reload(); }
export function dropped(why) { if (!acc) return; Pr.sandbox(false); acc = null; keep(); tell(why); }

// ------------------------------------------------------------ salvataggio
let busy = null, again = false, stopped = false, timer = 0, paused = () => false;
export const pauseWhen = (f) => { paused = f; };          // mai durante una partita
const doc = () => { const p = JSON.parse(JSON.stringify(Pr.state)); return { p, tour: { ...profile.tour } }; };
function apply(d) { Pr.importState(d.p); profile.tour = { ...d.tour }; saveProfile(); }
export const savedAt = () => (acc ? acc.ts : 0);
export const pending = () => !!acc && !Pr.testing() && (!acc.base || !same(clean(doc()), clean(acc.base)));
// i conteggi online li tiene il server: qui non sono una differenza
const clean = (d) => ({ tour: d.tour, p: { ...d.p, tot: { ...d.p.tot, ...Object.fromEntries(ONLINE.map((k) => [k, 0])) } } });
export function later(ms = 6000) { if (!acc || stopped) return; clearTimeout(timer); timer = setTimeout(sync, ms); }
export function sync() {
  if (!acc || stopped || Pr.testing()) return Promise.resolve(false); if (busy) { again = true; return busy; }
  busy = run().finally(() => { busy = null; if (again) { again = false; later(500); } }); return busy;
}
let checked = false;
// Salvataggi partiti di cui non si è vista la risposta (rete caduta sul più bello).
// Si ricordano finché il server non dice se erano arrivati: quello che contenevano
// sarebbe altrimenti contato due volte.
const tries = () => (Array.isArray(acc.tries) ? acc.tries : (acc.tries = []));
const prev = () => tries().map((q) => q.id);
// Lo stesso contenuto tiene lo stesso numero. Non si scarta mai il primo: se la
// rete è caduta sul più bello, è quello che può essere arrivato.
function attempt(doc) {
  const l = tries(), z = l[l.length - 1], again = z && z.v === acc.v && JSON.stringify(z.doc) === JSON.stringify(doc), q = again ? z : { id: Math.random().toString(36).slice(2, 12), v: acc.v, doc };
  if (!again) acc.tries = l.length > 7 ? [l[0], ...l.slice(-6), q] : [...l, q];
  keep(); return { v: acc.v, data: doc, id: q.id, prev: prev().filter((k) => k !== q.id) };
}
function settle(r) { const q = r.had && tries().find((x) => x.id === r.had); if (q) acc.base = q.doc; acc.tries = tries().filter((x) => x.v >= r.v); }
async function run() {
  if (paused()) { later(15000); return false; }
  try {
    if (!checked) { const r = await api('leggi', { prev: prev() }); checked = true; if (r.data) settle(r); if (r.data && r.v !== acc.v) join(r); else if (!r.data) { acc.v = 0; acc.base = null; } }
    for (let i = 0; i < 4 && acc && pending(); i++) {
      const mine = doc();
      try { const r = await api('salva', attempt(mine)); acc.v = r.v; acc.tries = []; if (!r.data) acc.base = mine; else if (same(clean(mine), clean(doc()))) { acc.base = r.data; apply(r.data); tell('progressi'); } else { acc.base = mine; join(r); } } catch (e) { if (e.status !== 409) throw e; settle(e.data); join(e.data); }
    }
    if (acc) { acc.ts = Date.now(); keep(); tell('salvato'); } return !!acc;
  } catch (e) { if (acc && !e.net && e.status !== 429) console.warn('Salvataggio non riuscito', e.message); later(e.status === 429 ? 120000 : 45000); return false; }
}
// ------------------------------------------------------------ regali
// Il regalo lo mette il server nel salvataggio. Prima si manda quello che c'è
// qui, poi si unisce la risposta: così non si perde né si conta due volte.
export async function redeem(code) {
  if (paused()) throw new Error('Finisci prima la partita'); let ok = await sync(); while (busy) ok = await busy;
  if (!acc) throw new Error('Questo dispositivo non è più collegato all\'account'); if (!ok) throw new Error('Non riesco a parlare con il server: controlla la connessione e riprova.');
  const job = api('riscatta', { code }).then((r) => { if (acc) join(r); return r.gift; });
  busy = job.then(() => true, () => false).then((v) => { busy = null; if (again) { again = false; later(500); } return v; });
  // risposta persa per strada: il regalo potrebbe essere già nell'account
  try { return await job; } catch (e) { if (e.net) { checked = false; later(1500); } throw e; }
}
// Regalo a un amico: i gettoni li toglie il server dal salvataggio, quindi prima si
// manda quello che c'è qui. "k" fa sì che riprovando non parta due volte.
export async function donate(q) {
  if (paused()) throw new Error('Finisci prima la partita'); if (Pr.testing()) throw new Error('In modalità prova non si possono fare regali'); let ok = await sync(); while (busy) ok = await busy;
  if (!acc) throw new Error('Questo dispositivo non è più collegato all\'account'); if (!ok) throw new Error('Non riesco a parlare con il server: controlla la connessione e riprova.');
  const k = [0, 1].map(() => Math.random().toString(36).slice(2, 10).padEnd(8, '0')).join(''), ask = async (n) => { try { return await api('dona', { ...q, k }); } catch (e) { if (!e.net || !n) throw e; await new Promise((r) => setTimeout(r, 1500)); return ask(n - 1); } };
  const job = ask(2).then((r) => { if (acc) join(r); return r.left; });
  busy = job.then(() => true, () => false).then((v) => { busy = null; if (again) { again = false; later(500); } return v; });
  try { return await job; } catch (e) { if (e.net) { checked = false; later(1500); } throw e; }
}
// prende dal server quello che è cambiato (un regalo arrivato da fuori)
export async function pull() { checked = false; let ok = await sync(); while (busy) ok = await busy; return ok; }
function join(r) { const d = merge(acc.base, doc(), r.data); acc.v = r.v; acc.base = r.data; apply(d); keep(); tell('progressi'); }
// chiudendo la pagina: un ultimo salvataggio, senza aspettare la risposta
function last() { if (!acc || stopped || busy || !checked || !pending()) return; const mine = doc(), v = acc.v; api('salva', attempt(mine), { last: true }).then((r) => { if (acc && acc.v === v) { acc.v = r.v; acc.tries = []; acc.base = r.data || mine; keep(); } }).catch(() => {}); }
if (on) {
  Pr.hooks.saved = () => later();
  document.addEventListener('visibilitychange', () => { if (document.hidden) last(); else { checked = false; later(800); } });
  window.addEventListener('online', () => later(800));
}

// ------------------------------------------------------------ dati dell'account
let me = null;
export const info = () => me;
export async function refresh() {
  if (!acc) return null; me = await api('io'); if (!acc) return null; if (!me.dev && Pr.testing()) { Pr.sandbox(false); tell('progressi'); }
  setCreator(me.crea); setName(me.name); Object.assign(profile, { rating: me.rating, best: me.best, w: me.w, l: me.l, games: me.w + me.l, hist: me.hist.filter((h) => h.ranked).slice(0, 20) }); saveProfile(); counts(me.online); tell('dati'); return me;
}
export function counts(o) { if (!o) return; for (const k of ONLINE) Pr.state.tot[k] = o[k] || 0; Pr.checkFeats(); Pr.save(); }
