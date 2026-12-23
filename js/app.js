// Serpentara Smash — schermo intero, installazione tra le app e pagine che
// continuano oltre lo schermo.
//
// Lo schermo intero con un tocco c'è su Android, iPad e computer. Su iPhone
// Safari non lo permette: lì si apre a tutto schermo solo dalla schermata Home.

const $ = (id) => document.getElementById(id), D = document.documentElement, UA = navigator.userAgent;
const mq = (q) => matchMedia(q).matches;
export const ios = /iPhone|iPad|iPod/.test(UA) || (/Macintosh/.test(UA) && navigator.maxTouchPoints > 1);
const android = /Android/.test(UA), inApp = /Instagram|FBAN|FBAV|FB_IAB|Line\/|TikTok|musical_ly|Snapchat/i.test(UA);
const macSafari = /Macintosh/.test(UA) && !ios && /Safari/.test(UA) && !/Chrome|Chromium|Edg|Firefox/.test(UA);
export const touch = mq('(pointer: coarse)');
const ask = D.requestFullscreen || D.webkitRequestFullscreen, out = document.exitFullscreen || document.webkitExitFullscreen;
export const canFull = !!ask && (document.fullscreenEnabled !== false || !!document.webkitFullscreenEnabled);
export const isFull = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
// aperto dalla schermata Home: è già a tutto schermo
export const installed = () => navigator.standalone === true || mq('(display-mode: standalone)') || (mq('(display-mode: fullscreen)') && !isFull());
const get = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } }, put = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* modalità privata */ } };

export function goFull() {
  if (!canFull || isFull()) return Promise.resolve(isFull());
  let r; try { r = ask.call(D, { navigationUI: 'hide' }); } catch (e) { return Promise.resolve(false); }
  return Promise.resolve(r).then(() => {
    put('ss_full', '1');
    // Chrome ed Edge: a schermo intero Esc arriva al gioco (pausa) invece di
    // farti uscire; per uscire basta tenerlo premuto
    if (navigator.keyboard && navigator.keyboard.lock) navigator.keyboard.lock(['Escape']).catch(() => {});
    return true;
  }).catch(() => false);
}
export function toggleFull() { if (isFull()) { put('ss_full', '0'); out.call(document); } else goFull(); }

// ------------------------------------------------------------ installazione
let prompt = null, ctx = { toast() {}, showPage() {} };
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); prompt = e; draw(); });
window.addEventListener('appinstalled', () => { prompt = null; put('ss_app', 'fatta'); ctx.toast('Installato: lo trovi tra le tue app'); draw(); });
export async function install() {
  if (!prompt) { ctx.showPage('menuApp'); return; }
  const p = prompt; prompt = null; p.prompt(); const r = await p.userChoice.catch(() => null); if (r && r.outcome === 'accepted') put('ss_app', 'fatta'); draw();
}
const canInstall = () => !installed() && get('ss_app') !== 'fatta' && (!!prompt || ios || android || macSafari);

// Il consiglio nel menu principale. Chiuso con la croce torna dopo tre giorni.
const HIDE = 3 * 864e5;
function strip() {
  if (installed() || Date.now() - (+get('ss_strip') || 0) < HIDE) return '';
  const row = (b, s, act, l) => `<div class="appstrip"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg><span><b>${b}</b><small>${s}</small></span><button data-app="${act}" class="primary">${l}</button><button data-app="via" class="x" aria-label="Non adesso">×</button></div>`;
  if (inApp) return row('Aprilo nel browser', 'qui dentro non può andare a tutto schermo', 'pagina', 'Come');
  if (touch && canFull) return isFull() ? (canInstall() ? row('Tienilo tra le app', 'si apre già a tutto schermo, anche senza internet', 'installa', 'Installa') : '') : row('Gioca a schermo intero', 'menu compresi, si vede molto meglio', 'intero', 'Attiva');
  if (ios) return row('Aggiungilo alla Home', 'si apre a tutto schermo, come un\'app', 'pagina', 'Come');
  if (prompt || macSafari) return row('Installalo sul computer', 'una finestra tutta sua, anche senza internet', prompt ? 'installa' : 'pagina', prompt ? 'Installa' : 'Come');
  return '';
}
function draw() {
  const b = $('appStrip'); if (b) { const h = strip(); if (b.dataset.h !== h) { b.innerHTML = h; b.dataset.h = h; } b.hidden = !h; }
  const f = $('btnFullMenu'); if (f) { f.hidden = !canFull || installed(); f.classList.toggle('on', isFull()); f.setAttribute('aria-label', isFull() ? 'Esci dallo schermo intero' : 'Schermo intero'); }
  const i = $('btnInstall'); if (i) i.hidden = installed();
}
// a fine partita: alla prima, poi ogni tanto
export function endTip(games) {
  const el = $('endApp'); if (!el) return; const on = canInstall() && !inApp && [1, 4, 10, 25].includes(games); el.hidden = !on;
  if (on) el.innerHTML = `<span><b>Vuoi ritrovarlo subito?</b><small>${ios ? 'Mettilo nella schermata Home: si apre a tutto schermo.' : 'Installalo tra le app: si apre a tutto schermo, anche senza internet.'}</small></span><button data-app="installa" class="line">${prompt ? 'Installa' : 'Come si fa'}</button>`;
}

const SHARE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3M8 7l4-4 4 4M6 11H5v10h14V11h-1"/></svg>', PLUS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h16v16H4zM12 8v8M8 12h8"/></svg>', DOTS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5h.01M12 12h.01M12 19h.01"/></svg>', OK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12l5 5 9-10"/></svg>';
export function renderApp() {
  const step = (i, b, s = '') => `<li>${i}<span><b>${b}</b>${s ? `<small>${s}</small>` : ''}</span></li>`, L = (h, l, on) => `<section class="${on ? 'mine' : ''}"><h3>${h}</h3><ol class="steps">${l.join('')}</ol></section>`;
  const iph = L('iPhone e iPad', [step(SHARE, 'Tocca Condividi', 'il quadrato con la freccia; se non lo vedi sta dentro i tre puntini'), step(PLUS, 'Aggiungi alla schermata Home'), step(OK, 'Aggiungi', 'da adesso si apre dall\'icona, a tutto schermo')], ios);
  const andr = L('Android', [step(DOTS, 'Apri il menu del browser', 'i tre puntini in alto a destra'), step(PLUS, 'Installa app', 'oppure "Aggiungi a schermata Home"')], android);
  const pc = L('Computer', [step(PLUS, 'Chrome o Edge: l\'icona Installa', 'a destra nella barra dell\'indirizzo'), step(SHARE, 'Safari su Mac: File, Aggiungi al Dock')], !ios && !android);
  const mine = ios ? [iph, andr, pc] : android ? [andr, iph, pc] : [pc, iph, andr];
  $('appBody').innerHTML = `<p class="lead">Si apre con un tocco dalla tua schermata, a tutto schermo e anche senza internet. Non occupa quasi niente e non passa da nessuno store.</p>${installed() ? '<p class="lead"><b class="v">È già installato: lo stai usando adesso.</b></p>' : ''}
    ${inApp ? '<p class="lead"><b>Adesso sei dentro un\'altra app.</b> Dal suo menu scegli "Apri nel browser", poi segui questi passi.</p>' : ''}${prompt ? '<button data-app="installa" class="primary wide big">Installa adesso</button>' : ''}${mine.join('')}`;
}

// ------------------------------------------------------------ c'è altro sotto
// Una pagina più lunga dello schermo lo dice: sfuma in fondo e mostra una freccia.
const BOX = '#lobby .menu-panel:not(.coll), .coll-list, #end .card, #sheetBody';
let tick = 0;
function check() {
  tick = 0; for (const el of document.querySelectorAll(BOX)) {
    if (!el.clientHeight) continue; let c = el.lastElementChild; if (!c || !c.classList.contains('morebar')) { c = el.querySelector(':scope > .morebar') || Object.assign(document.createElement('button'), { className: 'morebar', type: 'button', tabIndex: -1, innerHTML: '<span>Altro sotto</span>' }); c.setAttribute('aria-hidden', 'true'); el.append(c); }
    const foot = el.querySelector(':scope > .endact'); if (foot) { const v = foot.offsetHeight - 14 + 'px'; if (c.style.bottom !== v) c.style.bottom = v; }
    const h = el.firstElementChild; if (h && h.classList.contains('mhead') && h.classList.contains('stuck') !== el.scrollTop > 3) h.classList.toggle('stuck');
    const on = el.scrollHeight - el.scrollTop - el.clientHeight > 28; if (c.classList.contains('on') !== on) c.classList.toggle('on', on);
  }
}
export const checkMore = () => { if (!tick) tick = requestAnimationFrame(check); };

export function initApp(c) {
  ctx = c; put('ss_seen', '1'); const act = (e) => { const b = e.target.closest('[data-app]'); if (!b) return; const a = b.dataset.app; if (a === 'intero') goFull(); else if (a === 'installa') install(); else if (a === 'pagina') ctx.showPage('menuApp'); else { put('ss_strip', String(Date.now())); draw(); checkMore(); } };
  for (const id of ['appStrip', 'appBody', 'endApp']) $(id).addEventListener('click', act);
  $('btnFullMenu').addEventListener('click', toggleFull); $('btnInstall').addEventListener('click', install);
  for (const k of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(k, () => { if (!isFull() && navigator.keyboard && navigator.keyboard.unlock) navigator.keyboard.unlock(); draw(); checkMore(); });
  // chi lo usa a schermo intero ci torna al primo tocco
  if (touch && canFull && get('ss_full') === '1' && !installed()) document.addEventListener('pointerup', (e) => { if (e.isTrusted && !e.target.closest('#btnFullMenu, #appStrip, input')) goFull(); }, { once: true });
  document.addEventListener('scroll', checkMore, { capture: true, passive: true }); window.addEventListener('resize', checkMore);
  document.addEventListener('click', (e) => { const m = e.target.closest('.morebar'); if (m) m.parentElement.scrollBy({ top: m.parentElement.clientHeight * 0.75, behavior: 'smooth' }); });
  new MutationObserver((l) => { if (l.some((m) => !m.target.classList || !m.target.classList.contains('morebar'))) checkMore(); }).observe($('lobby'), { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden', 'open'] });
  new MutationObserver(checkMore).observe($('end'), { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden', 'open'] });
  draw(); checkMore();
}
export const refreshApp = draw;
