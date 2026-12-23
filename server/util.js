// Serpentara Smash — piccoli attrezzi comuni ai pezzi del server.

const enc = new TextEncoder();
export const PROTO = 1;                                   // cambia quando gioco e server non si capiscono più
export const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';   // senza lettere e numeri che si confondono
export const CODE = /^[A-Z0-9]{5}$/;

export const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
export const fail = (msg, status = 400, why = '') => json({ error: msg, why }, status);
export const hash = async (s) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(s)))].map((v) => v.toString(16).padStart(2, '0')).join('');
// 256 è multiplo di 32: ogni lettera ha la stessa probabilità
export const letters = (n) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (v) => ALPHABET[v & 31]).join('');
export const token = () => Array.from(crypto.getRandomValues(new Uint8Array(24)), (v) => v.toString(16).padStart(2, '0')).join('');
export const newUid = () => 'u' + Array.from(crypto.getRandomValues(new Uint8Array(11)), (v) => 'abcdefghijklmnopqrstuvwxyz234567'[v & 31]).join('');

export const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
export const int = (v, a, b) => Math.max(a, Math.min(b, Math.floor(Number.isFinite(+v) ? +v : a)));
export const str = (v, n) => String(v === undefined || v === null ? '' : v).slice(0, n);

// confronto che non rivela con il tempo quanto si è andati vicino
export async function sameSecret(a, b) { const [x, y] = await Promise.all([hash(String(a)), hash(String(b))]); let d = 0; for (let i = 0; i < x.length; i++) d |= x.charCodeAt(i) ^ y.charCodeAt(i); return d === 0; }

// Quante volte in quanto tempo. Resta solo in memoria: niente indirizzi salvati.
export class Limits {
  constructor() { this.m = new Map(); }
  ok(key, max, ms, now = Date.now()) {
    let v = this.m.get(key); if (!v || v.t < now) { this.sweep(now); this.m.set(key, v = { n: 0, t: now + ms }); }
    return ++v.n <= max;
  }
  // solo guardare, senza contare: per i tentativi si contano gli errori
  full(key, max, now = Date.now()) { const v = this.m.get(key); return !!v && v.t >= now && v.n >= max; }
  // non deve crescere senza fine nemmeno sotto attacco, né costare a ogni richiesta
  sweep(now) {
    if (this.m.size < 4000) return;
    if (now - (this.swept || 0) > 5000) { this.swept = now; for (const [k, v] of this.m) if (v.t < now) this.m.delete(k); }
    if (this.m.size > 20000) { let n = 2000; for (const k of this.m.keys()) { this.m.delete(k); if (!--n) break; } }
  }
}

// Collegamento aperto dal gioco. Il codice segreto viaggia come "sottoprotocollo",
// non nell'indirizzo, così non finisce in nessun registro.
export const wsSecret = (req) => { const l = (req.headers.get('Sec-WebSocket-Protocol') || '').split(',').map((s) => s.trim()); return l[0] === 'ss1' ? l[1] || '' : null; };
export function accept(ctx, att) {
  const [client, server] = Object.values(new WebSocketPair());
  ctx.acceptWebSocket(server); server.serializeAttachment(att);
  return { ws: server, res: new Response(null, { status: 101, webSocket: client, headers: { 'Sec-WebSocket-Protocol': 'ss1' } }) };
}
// si accetta e si chiude subito: al gioco arriva il perché (un 403 non lo vedrebbe)
export function refuse(code, why) {
  const [client, server] = Object.values(new WebSocketPair()); server.accept(); server.close(code, why);
  return new Response(null, { status: 101, webSocket: client, headers: { 'Sec-WebSocket-Protocol': 'ss1' } });
}
export const say = (ws, o) => { try { ws.send(typeof o === 'string' ? o : JSON.stringify(o)); } catch (e) { /* si sta chiudendo */ } };
// voce di un elenco fisso ("constructor" e simili non lo sono)
export const pick = (table, key) => (typeof key === 'string' && Object.hasOwn(table, key) ? table[key] : null);
// messaggio ricevuto: oggetto piccolo e con un tipo, altrimenti niente
export function read(data, max = 8192) { if (typeof data !== 'string' || data.length > max) return null; try { const m = JSON.parse(data); return m && typeof m === 'object' && typeof m.t === 'string' ? m : null; } catch (e) { return null; } }
// "p" -> "o": segno di vita a cui risponde Cloudflare senza svegliare il server
export const heartbeat = (ctx) => ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('p', 'o'));
export const alive = (ctx, ws, ms, now = Date.now()) => { const t = ctx.getWebSocketAutoResponseTimestamp(ws); return !t || now - t.getTime() < ms; };
