// Serpentara Smash — classifica uguale per tutti, quando c'è il server del
// gioco (js/server.js). Senza server queste funzioni non fanno niente e la
// classifica resta quella del dispositivo.

import { SERVER } from './server.js';
import { profile, save } from './profile.js';

export const online = !!SERVER;
const base = SERVER.replace(/\/$/, '');
if (online && !profile.key) { profile.key = Array.from(crypto.getRandomValues(new Uint8Array(20)), (v) => v.toString(16).padStart(2, '0')).join(''); save(); }

async function call(path, body) {
  if (!online) return null;
  try {
    const c = new AbortController(), t = setTimeout(() => c.abort(), 8000);
    const r = await fetch(base + path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: c.signal } : { signal: c.signal });
    clearTimeout(t); return r.ok ? await r.json() : null;
  } catch (e) { return null; }      // senza rete si gioca lo stesso
}
const who = (name) => ({ pid: profile.pid, key: profile.key, name });
export const start = (game, name) => call('/api/start', { ...who(name), game });
export const end = (game, name, won, score) => call('/api/end', { ...who(name), game, won, score });
export const top = () => call('/api/top?pid=' + encodeURIComponent(profile.pid));
