// Serpentara Smash — il portone: riceve ogni richiesta e la passa a chi serve.
//
//   /             il gioco (file del repository)
//   /api/...      account, amici, classifica, salvataggi  → Hub
//   /ws           collegamento sempre aperto con il banco → Hub
//   /t/CODICE     una partita                             → Tavolo
//   /r/CODICE     una stanza (/r/nuova la crea)           → Stanza
//   /admin        il pannello di chi gestisce il gioco, con la chiave ADMIN_KEY

import { Hub } from './hub.js';
import { Tavolo } from './tavolo.js';
import { Stanza } from './stanza.js';
import ADMIN from './admin.html';
import { fail, hash, letters, token, sameSecret, wsSecret, refuse, CODE, Limits } from './util.js';
export { Hub, Tavolo, Stanza };

const WEUR = { locationHint: 'weur' }, LOCAL = /^(localhost|127\.0\.0\.1)$/, BODY = 48000;
// primo filtro, prima ancora di svegliare tavoli e stanze: una rete intera (una
// scuola, un bar) ci sta comoda, chi prova a intasare il server no
const door = new Limits(), DOOR = 600;
const CORS = { 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, Authorization', 'Access-Control-Max-Age': '86400' };

export default {
  async fetch(req, env) {
    const url = new URL(req.url), p = url.pathname, from = req.headers.get('Origin');
    // il gioco pubblicato qui parla con questo stesso indirizzo
    if (p === '/js/server.js') return new Response('export const SERVER = location.origin;\n', { headers: { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-cache' } });
    // ORIGINS (wrangler.toml): gli altri siti che possono usare il server, separati da virgola
    const list = (env.ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean), own = from === url.origin || (LOCAL.test(url.hostname) && !!from && LOCAL.test(new URL(from).hostname));
    if (from && !own && !list.includes(from)) return fail('Questo sito non può usare il server', 403);
    // il pannello si usa solo da questo indirizzo, non dagli altri siti ammessi
    if (from && !own && p.startsWith('/api/admin')) return fail('Non esiste', 404);
    const cors = (res) => { if (!from || res.status === 101) return res; const r = new Response(res.body, res); r.headers.set('Access-Control-Allow-Origin', from); r.headers.set('Vary', 'Origin'); for (const [k, v] of Object.entries(CORS)) r.headers.set(k, v); return r; };
    if (req.method === 'OPTIONS') return cors(new Response(null, { status: 204 }));
    try { return cors(await route(req, env, url, p)); } catch (e) { console.error(p, e && e.stack); return cors(fail('Il server ha avuto un problema, riprova tra poco', 500)); }
  },
};

// Chi ha una rete IPv6 ne ha miliardi di indirizzi: si conta la rete, non il singolo
function net(ip) {
  if (!ip.includes(':')) return ip; const [a, b] = ip.toLowerCase().split('::'), l = a ? a.split(':') : [], r = b ? b.split(':') : [];
  return [...l, ...Array(Math.max(0, 8 - l.length - r.length)).fill('0'), ...r].slice(0, 4).map((x) => x.replace(/^0+(?=.)/, '')).join(':');
}
async function route(req, env, url, p) {
  // richieste piccole e di dimensione dichiarata: niente corpi enormi da leggere
  if (req.method !== 'GET' && req.method !== 'HEAD') { const n = req.headers.get('Content-Length'); if (n === null || !(+n <= BODY)) return fail('Troppi dati', 413); }
  const hub = env.HUB.get(env.HUB.idFromName('serpentara'), WEUR), ws = req.headers.get('Upgrade') === 'websocket';
  // L'indirizzo di rete serve solo a contare le richieste: diventa subito
  // un'impronta che cambia ogni giorno e resta in memoria per pochi minuti.
  const ip = (await hash(`${Math.floor(Date.now() / 864e5)}|${env.ADMIN_KEY || 'serpentara'}|${net(req.headers.get('CF-Connecting-IP') || '')}`)).slice(0, 16);
  const pass = (o) => { const h = new Headers(req.headers); for (const k of ['x-ip', 'x-uid', 'x-name', 'x-own', 'x-code', 'x-new', 'x-admin']) h.delete(k); for (const [k, v] of Object.entries(o)) h.set(k, v); return new Request(req, { headers: h }); };
  if (p === '/admin') {
    // esegue solo lo script di questa pagina, riconosciuto da un numero che cambia ogni volta
    const n = token();
    return new Response(ADMIN.replaceAll('%NONCE%', n), { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Frame-Options': 'DENY', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex',
      'Content-Security-Policy': `default-src 'none'; style-src 'nonce-${n}'; script-src 'nonce-${n}'; connect-src 'self'; font-src 'self'; img-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'` } });
  }
  if (p === '/api/admin') {
    const key = String(env.ADMIN_KEY || '').trim();
    if (!key) return fail('Pannello spento: al gioco non è arrivata nessuna ADMIN_KEY. Su Cloudflare va in Settings, Variables and Secrets (non in Build), poi Deploy', 403);
    if (key.length < 16) return fail('Pannello spento: la ADMIN_KEY è troppo corta, servono almeno 16 caratteri', 403);
    const good = await sameSecret((req.headers.get('Authorization') || '').replace(/^Bearer /, '').trim(), key);
    // si contano gli errori: dopo 8 si aspetta mezz'ora, anche con la chiave giusta
    if (!(await hub.adminTry(ip, good))) return fail('Troppi tentativi: riprova tra mezz\'ora', 429);
    return good ? hub.fetch(pass({ 'x-ip': ip, 'x-admin': '1' })) : fail('Chiave sbagliata', 403);
  }
  if (!door.ok(ip, DOOR, 6e4)) return ws ? refuse(4008, 'calma') : fail('Troppe richieste, aspetta un minuto', 429);
  if (p.startsWith('/api/')) return hub.fetch(pass({ 'x-ip': ip }));
  if (p === '/ws' || p.startsWith('/t/') || p.startsWith('/r/')) {
    if (!ws) return fail('Serve un collegamento WebSocket', 426); if (wsSecret(req) === null) return fail('Richiesta non valida');
    if (p === '/ws') return hub.fetch(pass({ 'x-ip': ip }));
    const code = p.slice(3).toUpperCase();
    if (p.startsWith('/t/')) return CODE.test(code) ? env.TAVOLO.get(env.TAVOLO.idFromName(code), WEUR).fetch(pass({})) : refuse(4004, 'codice');
    const u = await hub.pass(wsSecret(req)); if (!u) return refuse(4003, 'scollegato'); if (u.slow) return refuse(4008, 'calma'); if (u.ban) return refuse(4005, 'sospeso');
    const h = { 'x-uid': u.uid, 'x-name': encodeURIComponent(u.name), 'x-own': [].concat(u.own || []).join(',') };
    if (code !== 'NUOVA') return CODE.test(code) ? env.STANZA.get(env.STANZA.idFromName(code), WEUR).fetch(pass({ ...h, 'x-code': code })) : refuse(4004, 'codice');
    for (let i = 0; i < 6; i++) { const c = letters(5), r = await env.STANZA.get(env.STANZA.idFromName(c), WEUR).fetch(pass({ ...h, 'x-code': c, 'x-new': '1' })); if (r.status !== 409) return r; }
    return refuse(4009, 'pieno');
  }
  return env.ASSETS ? env.ASSETS.fetch(req) : fail('Non esiste', 404);
}
