// Serpentara Smash — l'indirizzo che si manda in giro: inviti, sfide, codici.
// Se il gioco avrà un dominio suo si cambia qui, in index.html (anteprima dei
// link) e in server/admin.html.
export const SITE = 'https://davisco8967.github.io/serpentara-smash/';

// Il server ha un indirizzo tecnico (…workers.dev) da cui il gioco si apre lo
// stesso, ma nei link non deve comparire.
const here = typeof location === 'undefined' ? null : location, tech = !!here && /\.workers\.dev$/.test(here.hostname || '');
export const gameUrl = () => { const u = new URL(tech ? SITE : here.href); u.search = ''; u.hash = ''; return u; };

// Chi ci arriva per la prima volta da un link vecchio passa all'indirizzo giusto.
// Chi lì ha già i suoi progressi, o l'app installata, resta: sono salvati lì.
if (tech) {
  let mine = false; try { mine = ['serpentara-progress', 'serpentara-account'].some((k) => localStorage.getItem(k)); } catch (e) { /* niente memoria, niente da perdere */ }
  if (!mine && !navigator.standalone && !matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches) {
    here.replace(SITE + here.search + here.hash); throw new Error('Il gioco è su ' + SITE);     // il resto non deve partire
  }
}
