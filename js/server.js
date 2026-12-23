// Serpentara Smash — indirizzo del server del gioco.
//
// Se il gioco è pubblicato su Cloudflare insieme al server (vedi
// server/README.md) questo file viene sostituito da solo e non c'è niente da
// scrivere. Serve soltanto se il gioco sta anche altrove, per esempio su GitHub
// Pages: in quel caso si scrive qui l'indirizzo del server, tipo
// 'https://serpentara-smash.nome.workers.dev'.
//
// Vuoto: niente account; l'online usa server pubblici e gratuiti (net.js).
const ADDRESS = 'https://serpentara-smash.crossy-vimercati-server.workers.dev';

// Le prove sul proprio computer non toccano mai il server vero: senza niente si
// gioca senza server, con ?server=http://127.0.0.1:8787 se ne usa uno locale. Fuori da lì il parametro non conta niente:
// un link non deve poter mandare la chiave di qualcuno a un altro indirizzo.
const local = /^(localhost|127\.0\.0\.1)$/, here = local.test(location.hostname), q = here ? new URLSearchParams(location.search).get('server') : null;
export const SERVER = q && local.test(new URL(q).hostname) ? new URL(q).origin : here ? '' : ADDRESS.replace(/\/$/, '');
