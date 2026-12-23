// Serpentara Smash — il catalogo: rarità, oggetti da sbloccare, arredi del
// tetto. Solo dati, letti dal gioco e dal server.

// ------------------------------------------------------------------ rarità
// La rarità dice quanto è difficile ottenere un oggetto: non ci sono estrazioni.
// aura = punti di prestigio che l'oggetto aggiunge al profilo.
// Tutto è progressivo:
// - lv = livello da cui quella rarità si può comprare o ritirare. Un'impresa
//   compiuta prima vale lo stesso, ma il suo oggetto aspetta quel livello.
//   Fanno eccezione le racchette dei campioni, che seguono l'ordine della mappa.
// - forms = vittorie con la racchetta in mano per la forma II e la forma III.
export const RARITY = {
  // fuori scala: si riceve solo in regalo da chi ha fatto il gioco
  autore: { id: 'autore', name: 'D\'autore', col: '#fff1c4', aura: 1000, lv: 1, forms: [1, 5] },
  comune: { id: 'comune', name: 'Comune', col: '#a9b4d6', aura: 10, lv: 1, forms: [4, 12] },
  rara: { id: 'rara', name: 'Rara', col: '#38d9ff', aura: 30, lv: 6, forms: [8, 22] },
  epica: { id: 'epica', name: 'Epica', col: '#c26bff', aura: 90, lv: 14, forms: [12, 35] },
  leggendaria: { id: 'leggendaria', name: 'Leggendaria', col: '#ffc53d', aura: 250, lv: 24, forms: [18, 50] },
  mitica: { id: 'mitica', name: 'Mitica', col: '#ff3d6e', aura: 700, lv: 35, forms: [25, 75] },
};
export const RK = { a: 'autore', c: 'comune', r: 'rara', e: 'epica', l: 'leggendaria', m: 'mitica' };

// ------------------------------------------------------------------ oggetti
// Come si ottengono: free (di serie), champ (campione battuto), price
// (gettoni), series (album completato), feat (impresa compiuta), gift (solo in
// regalo dall'autore, dal pannello: il server toglie quelli non regalati).
export const KINDS = [
  { id: 'skin', name: 'Racchette', one: 'Racchetta' }, { id: 'aura', name: 'Aure', one: 'Aura' }, { id: 'trail', name: 'Scie', one: 'Scia' }, { id: 'ball', name: 'Palline', one: 'Pallina' },
  { id: 'table', name: 'Tavoli', one: 'Tavolo' }, { id: 'joy', name: 'Esultanze', one: 'Esultanza' }, { id: 'title', name: 'Titoli', one: 'Titolo' },
];
const I = (id, name, r, how, text = '') => ({ id, name, r: RK[r], v: id.split(':')[1], text, ...how });
export const ITEMS = [
  I('skin:firma', 'Firma d\'autore', 'a', { gift: true }, 'Inchiostro d\'oro che si scrive da solo, sempre diverso. Non si vince e non si compra: la regala soltanto chi ha fatto il gioco.'),
  I('skin:natale', 'Regalo di Natale', 'a', { gift: true }, 'Il quartiere sotto la neve, un fiocco al neon e le lucine accese tutto attorno. Non si vince e non si compra: la regala soltanto chi ha fatto il gioco.'),
  I('skin:base', 'Fiamma', 'c', { free: true }, 'La gomma rossa classica, quella con cui cominciano tutti.'),
  I('skin:s1', 'Serpentara 1', 'c', { price: 180 }, 'Magenta, come la parte in collina sulla mappa.'),
  I('skin:s2', 'Serpentara 2', 'c', { price: 220 }, 'Ciano, come la parte in piano sulla mappa.'),
  I('skin:ice', 'Vetrata', 'c', { champ: 'leo' }, 'Vetri colorati che si accendono uno alla volta.'),
  I('skin:jade', 'Mattone', 'c', { champ: 'greta' }, 'Un muro di mattoni, come al Pacinotti, con la luce tra uno e l\'altro.'),
  I('skin:lime', 'Betulla', 'r', { champ: 'sara' }, 'Corteccia bianca con i segni neri, come al parco.'),
  I('skin:violet', 'Tetti del mercato', 'r', { champ: 'kenji' }, 'Il profilo dei tetti del mercato, che scorre piano.'),
  I('skin:venom', 'Vernice', 'r', { price: 750 }, 'Vernice fluo che cola goccia dopo goccia, come un murale ancora fresco.'),
  I('skin:gold', 'Insegna', 'r', { champ: 'bruno' }, 'Un\'insegna al neon che ogni tanto sfarfalla.'),
  I('skin:abc', 'Ghiaccio e menta', 'r', { champ: 'flavia' }, 'Cubetti di ghiaccio, bollicine che salgono e una fetta di lime sul bordo.'),
  I('skin:steel', 'Binario', 'e', { champ: 'nico' }, 'I binari scorrono sotto i fari di un treno.'),
  I('skin:rose', 'Palcoscenico', 'e', { champ: 'mira' }, 'Quattro fari da teatro che si muovono sulla gomma.'),
  I('skin:coral', 'Codice a barre', 'e', { champ: 'dario' }, 'Un codice a barre con il laser che lo legge di continuo.'),
  I('skin:skyline', 'Skyline', 'e', { feat: 'pal25' }, 'I palazzi del quartiere che scorrono, con le finestre accese.'),
  I('skin:holo', 'Ologramma', 'e', { price: 3200 }, 'Cambia colore a seconda di come la inclini.'),
  I('skin:asfalto', 'Asfalto rovente', 'e', { feat: 'kmh' }, 'Asfalto crepato, con la lava che si vede sotto.'),
  I('skin:prism', 'Semicerchio', 'l', { champ: 'viktor' }, 'Nove piani accesi, come il palazzo, con schegge di neon attorno.'),
  I('skin:vipera', 'Corazza', 'l', { feat: 'palS1' }, 'Placche esagonali con la luce che corre nelle fessure, e punte su tutto il bordo.'),
  I('skin:notte', 'Notte d\'agosto', 'l', { feat: 'stars27' }, 'Un cielo pieno di stelle che gira lentamente.'),
  I('skin:oro', 'Oro zecchino', 'l', { feat: 'cup3' }, 'Oro liquido con una corona di raggi.'),
  I('skin:bobina', 'Bobina', 'l', { feat: 'sup9' }, 'Scariche elettriche che partono dal centro e cercano il bordo.'),
  I('skin:talli', 'Ultimo piano', 'l', { feat: 's170' }, 'La facciata di Via Virgilio Talli 170 di notte: le finestre si accendono piano dopo piano, fino al tetto d\'oro.'),
  I('skin:platino', 'Platino', 'm', { feat: 'tutte' }, 'Metallo liquido che riflette tutto. Ce l\'ha solo chi ha finito ogni impresa.'),
  I('skin:basilisco', 'Reattore', 'm', { feat: 'viktor0' }, 'Tre anelli che girano attorno a un nucleo acceso. Ogni tanto scarica.'),
  I('skin:zero', 'Punto zero', 'm', { feat: 'palAll' }, 'Un buco nero che piega la luce tutto intorno.'),
  I('aura:base', 'Nessuna', 'c', { free: true }, 'Solo la racchetta, senza niente attorno.'),
  I('aura:anello', 'Anello', 'c', { price: 300 }, 'Un filo di luce che oscilla attorno alla paletta.'),
  I('aura:scintille', 'Scintille', 'r', { feat: 'pal5' }, 'Piccole scintille che partono dal bordo.'),
  I('aura:orbita', 'Orbita', 'e', { feat: 'rally40' }, 'Tre satelliti che le girano attorno.'),
  I('aura:fiamme', 'Fiamme', 'e', { feat: 'back5' }, 'Il fuoco segue tutto il bordo della racchetta.'),
  I('aura:fulmini', 'Tempesta', 'l', { feat: 'perf5' }, 'Scariche elettriche che saltano da un lato all\'altro.'),
  I('aura:serpi', 'Vortice', 'l', { feat: 'mini27' }, 'Bracci di luce che girano attorno alla racchetta come una galassia.'),
  I('aura:corona', 'Corona della Serpentara', 'm', { feat: 'pal300' }, 'Una corona di luce sopra la racchetta. È la più difficile da avere.'),
  I('trail:base', 'Classica', 'c', { free: true }, 'La scia normale, colorata in base all\'effetto.'), I('trail:cometa', 'Cometa', 'c', { feat: 'rally10' }, 'Una coda larga e piena.'),
  I('trail:doppia', 'Doppia', 'r', { price: 600 }, 'Due nastri che corrono paralleli.'), I('trail:scintille', 'Scintille', 'r', { price: 800 }, 'La palla lascia cadere scintille.'),
  I('trail:pixel', 'Pixel', 'r', { feat: 'rally20' }, 'Quadretti che restano un attimo in aria, come nei vecchi videogiochi.'),
  I('trail:serpente', 'Onda', 'e', { series: 'luoghi' }, 'La scia ondeggia come un segnale radio.'),
  I('trail:treno', 'Treno notturno', 'e', { feat: 'treno' }, 'Vagoni con i finestrini accesi dietro la palla.'),
  I('trail:fulmine', 'Fulmine', 'e', { price: 2400 }, 'Una saetta che cambia forma di continuo.'),
  I('trail:spettro', 'Spettro', 'l', { feat: 'rally75' }, 'Tutti i colori dell\'arcobaleno, uno dietro l\'altro.'),
  I('trail:elica', 'Doppia elica', 'm', { feat: 'grado5' }, 'Due scie che si avvitano una sull\'altra.'),
  I('ball:base', 'Bianca', 'c', { free: true }, 'La pallina da gara.'), I('ball:orange', 'Arancio', 'c', { feat: 'win1' }, 'Arancione, come quelle che si trovavano ovunque.'), I('ball:lime', 'Lime', 'c', { price: 80 }, 'Giallo-verde, si vede bene su tutti i tavoli.'), I('ball:pink', 'Rosa', 'c', { price: 120 }, 'Rosa chiaro, semplice.'),
  I('ball:luna', 'Luna', 'r', { price: 650 }, 'Grigia e piena di crateri.'), I('ball:anguria', 'Cocomero', 'r', { feat: 'smash8' }, 'Buccia verde a strisce scure.'),
  I('ball:disco', 'Stroboscopica', 'e', { feat: 'ace5' }, 'Specchietti, come la palla di una discoteca.'), I('ball:magma', 'Magma', 'e', { feat: 'laws' }, 'Crosta scura con la lava nelle crepe.'),
  I('ball:occhio', 'Occhio di gatto', 'l', { feat: 'viktor4' }, 'Come le biglie di una volta: vetro giallo e una lama scura al centro.'), I('ball:stella', 'Stella', 'l', { feat: 'album' }, 'Una piccola stella che fa luce da sola.'),
  I('table:base', 'Del luogo', 'c', { free: true, v: '' }, 'Ogni campo ha il suo colore.'), I('table:torneo', 'Blu torneo', 'c', { price: 100 }, 'Il blu dei tavoli da gara.'), I('table:verde', 'Verde classico', 'c', { price: 150 }, 'Il verde dei tavoli da oratorio.'),
  I('table:griglia', 'Griglia', 'r', { price: 700 }, 'Una griglia di luce su fondo scuro.'), I('table:cemento', 'Cemento', 'e', { series: 'palazzi' }, 'Cemento a vista, con la luce che passa dalle crepe.'),
  I('table:circuito', 'Circuito', 'e', { price: 2200 }, 'Il tavolo sembra una scheda elettronica.'),
  I('table:semi', 'Il Semicerchio', 'l', { feat: 'semi' }, 'Il palazzo curvo e il suo parco, su tutte e due le metà del tavolo.'),
  I('table:mappa', 'La mappa', 'l', { feat: 'palS2' }, 'Le vie della Serpentara disegnate al neon sul tavolo.'),
  I('joy:base', 'Onda', 'c', { free: true, v: 'onda' }, 'Cerchi di luce che si allargano sul tavolo.'), I('joy:fuochi', 'Fuochi', 'r', { price: 500 }, 'Fuochi d\'artificio sopra il campo.'), I('joy:serpe', 'Spirale', 'r', { price: 600 }, 'Una spirale di scintille che sale dal tavolo.'),
  I('joy:acuto', 'Acuto', 'e', { series: 'voci' }, 'Cerchi che si aprono uno dopo l\'altro, come una nota tenuta.'), I('joy:sipario', 'Sipario', 'e', { series: 'scena' }, 'Coriandoli colorati, come a fine spettacolo.'), I('joy:tuono', 'Tuono', 'e', { price: 2600 }, 'Quattro saette sul campo.'),
  I('joy:coppa', 'Coppa', 'e', { feat: 'cup1' }, 'Fuochi d\'artificio tutti d\'oro.'), I('joy:eclissi', 'Eclissi', 'm', { feat: 'cupPure' }, 'Il campo si spegne e resta acceso solo il tuo punto.'),
  I('title:base', 'Titolo del livello', 'c', { free: true, v: '' }, 'Cambia da solo quando sali di livello.'),
  I('title:creatore', 'Ha battuto il creatore', 'a', { gift: true, v: 'Ha battuto il creatore' }, 'Arriva da solo a chi vince una partita online contro il creatore del gioco.'),
  I('title:casa', 'Di casa', 'r', { feat: 'days7', v: 'Di casa' }, 'Per chi torna a giocare tutti i giorni.'), I('title:fisso', 'Presenza fissa', 'r', { feat: 'win50', v: 'Presenza fissa' }, 'Per chi ha vinto almeno 50 partite.'), I('title:velluto', 'Mano di velluto', 'e', { feat: 'velvet', v: 'Mano di velluto' }, 'Per chi vince senza bisogno di schiacciare.'),
  I('title:padrone', 'Padrone di casa', 'e', { feat: 'vie5', v: 'Padrone di casa' }, 'Per chi ha completato cinque vie.'), I('title:notte', 'Nottambulo', 'e', { feat: 'notte10', v: 'Nottambulo' }, 'Per chi ha battuto dieci ospiti in una sola serata sul tetto.'), I('title:campione', 'Campione della Serpentara', 'l', { feat: 'champs', v: 'Campione della Serpentara' }, 'Per chi ha battuto tutti i campioni.'),
  I('title:ospite', 'Ospite d\'onore', 'c', { feat: 'console', v: 'Ospite d\'onore' }, 'Per chi ha casa al Consolato di Serpentara, o l\'ha conquistato.'),
  I('title:compagnia', 'In compagnia', 'c', { feat: 'on1', v: 'In compagnia' }, 'Per chi ha vinto la prima partita online.'), I('title:volto', 'Volto noto', 'r', { feat: 'on25', v: 'Volto noto' }, 'Per chi online ha già vinto 25 partite.'),
  I('title:re', 'Re del tavolo', 'e', { feat: 'king1', v: 'Re del tavolo' }, 'Per chi ha tenuto il tavolo contro almeno tre amici.'), I('table:derby', 'Derby', 'e', { feat: 'derby5' }, 'Metà magenta e metà ciano, con la linea di confine in mezzo.'),
  I('title:coppa', 'Coppa tra amici', 'l', { feat: 'fcup', v: 'Coppa tra amici' }, 'Per chi ha vinto un torneo con almeno sei persone.'),
  I('title:firma', 'Invitato dell\'autore', 'a', { gift: true, v: 'Invitato dell\'autore' }, 'Un titolo che dà solo chi ha fatto il gioco.'),
  I('title:carico', 'Carico', 'c', { feat: 'sup1', v: 'Carico' }, 'Per chi ha chiuso un punto con un super colpo.'), I('title:tris', 'Tre su tre', 'r', { feat: 'sup3', v: 'Tre su tre' }, 'Per chi ha usato tutti i suoi super colpi in una partita.'),
  I('title:battuta', 'Battuta pesante', 'e', { feat: 'supA', v: 'Battuta pesante' }, 'Per chi ha fatto un ace con un super colpo.'),
  I('title:mese', 'Tutti i giorni', 'e', { feat: 'days30', v: 'Tutti i giorni' }, 'Per chi ha giocato la sfida del giorno trenta volte.'), I('title:cento', 'Cento giorni', 'l', { feat: 'days100', v: 'Cento giorni' }, 'Per chi ha giocato la sfida del giorno cento volte.'),
  I('title:rastrelliera', 'Rastrelliera', 'l', { feat: 'forme', v: 'Rastrelliera' }, 'Per chi ha portato dieci racchette alla forma III.'),
  I('title:oro', 'Medaglia d\'oro', 'l', { feat: 'medOro', v: 'Medaglia d\'oro' }, 'Per chi ha tutte le medaglie almeno d\'oro.'), I('title:diamante', 'Diamante', 'm', { feat: 'medMax', v: 'Diamante' }, 'Per chi ha portato ogni medaglia al massimo.'),
  I('title:piccole', 'Ore piccole', 'r', { feat: 'notte', v: 'Ore piccole' }, 'Per chi vince quando gli altri dormono.'), I('title:rete', 'Tutto calcolato', 'r', { feat: 'rete', v: 'Tutto calcolato' }, 'Per chi ha avuto una mano dalla rete.'),
  I('title:coda', 'Fino ai titoli', 'c', { feat: 'film', v: 'Fino ai titoli' }, 'Per chi ha visto tutto il filmato.'), I('title:piuma', 'Piuma', 'e', { feat: 'piuma', v: 'Piuma' }, 'Per chi chiude i punti con una smorzata.'),
  I('title:duro', 'Duro a morire', 'e', { feat: 'lunga', v: 'Duro a morire' }, 'Per chi ha vinto una partita infinita.'), I('title:trasloco', 'Nuovo vicino', 'e', { feat: 'trasloco', v: 'Nuovo vicino' }, 'Per chi ha cambiato casa ed è ripartito.'),
  I('title:perfetto', 'Senza macchia', 'm', { feat: 'stars54', v: 'Senza macchia' }, 'Per chi ha preso tutte le stelle dei luoghi.'),
];


// ------------------------------------------------------------------ arredi del tetto
export const DECOR = [
  { id: 'luci', name: 'Fili di luci', text: 'Lampadine calde tese sopra il campo.', free: true },
  { id: 'piante', name: 'Vasi e piante', text: 'Limoni, agavi e vasi lungo la rete.', price: 120 },
  { id: 'bandiere', name: 'Bandiere', text: 'I colori della tua parte di Serpentara.', price: 180, at: [7.8, 3.4] },
  { id: 'antenne', name: 'Antenne', text: 'Come sui tetti veri, con la lucina rossa in cima.', price: 240, at: [7.8, 7.8] },
  { id: 'salotto', name: 'Salottino', text: 'Divani di pallet, un tavolino e una lampada.', price: 380, at: [4.6, 9.3] },
  { id: 'insegna', name: 'La tua insegna', text: 'Il tuo nome al neon sopra la rete di fondo.', need: ['pal', 5] },
  { id: 'piscina', name: 'Piscinetta', text: 'Gonfiabile, tonda, con l\'acqua che si illumina.', price: 560, at: [6, -6.4] },
  { id: 'impianto', name: 'Impianto', text: 'Due colonne di casse con gli anelli che respirano.', price: 950, at: [3, 9.7] },
  { id: 'fari', name: 'Fari da concerto', text: 'Quattro fasci di luce che girano piano nel cielo.', need: ['pal', 25] },
  { id: 'ologramma', name: 'Ologramma', text: 'Il tuo palazzo in miniatura, sospeso accanto al campo.', need: ['dif', 10], at: [6.2, 6.6] },
  { id: 'albero', name: 'Albero di Natale', text: 'Abete al neon con le palline accese e la stella in cima.', price: 150, at: [5.4, 4.6, 7] },
  { id: 'pannelli', name: 'Pannelli solari', text: 'Una fila bassa dietro il campo, con le celle che luccicano.', price: 220, at: [0, 9.7, 7] },
  { id: 'telescopio', name: 'Telescopio', text: 'Puntato sul quartiere, ma va bene anche per la luna.', price: 280, at: [4.8, 6.5, 5] },
  { id: 'sdraio', name: 'Sdraio e ombrellone', text: 'Per chi aspetta il suo turno.', price: 320, at: [6.3, -8.45, 6.5] },
  { id: 'braciere', name: 'Braciere', text: 'Fuoco vero, panche attorno e scintille che salgono.', price: 450, at: [6.1, 0, 6] },
  { id: 'calcetto', name: 'Calcio balilla', text: 'Con gli omini dei colori di Serpentara 1 e 2.', price: 520, at: [5.4, -4.3, 5] },
  { id: 'distributore', name: 'Distributore', text: 'Lattine fredde e luce al neon, anche di notte.', price: 640, at: [6.35, -9.8, 6.5] },
  { id: 'gatti', name: 'Gatti del palazzo', text: 'Uno guarda la partita, l\'altro dorme.', need: ['pal', 12], at: [6.2, 2.75, 3.6] },
  { id: 'cabinato', name: 'Cabinato', text: 'Un gioco da bar anni Ottanta, acceso e in funzione.', price: 800, at: [7.42, 3.66, 5.5] },
  { id: 'serra', name: 'Serra', text: 'Vetro, basilico e luce viola per farlo crescere.', price: 1100, at: [5.6, 8, 6] },
  { id: 'schermo', name: 'Maxischermo', text: 'Due pannelli a bordo campo con le barre che si muovono.', price: 1600, at: [8, 0] },
  { id: 'droni', name: 'Droni', text: 'Quattro droni di guardia che girano attorno al tetto.', need: ['pal', 35], at: [6, 6] },
  { id: 'laser', name: 'Laser', text: 'Ventagli di luce dagli angoli, come alle serate.', need: ['dif', 15], at: [8, 10] },
  // pavimento, luci del campo e cielo: se ne sceglie uno per volta
  { id: 'pavlegno', slot: 'pav', name: 'Doghe di legno', text: 'Legno scuro da terrazza.', price: 260 },
  { id: 'pavprato', slot: 'pav', name: 'Prato', text: 'Erba tagliata a strisce.', price: 340 },
  { id: 'pavscacchi', slot: 'pav', name: 'Scacchiera', text: 'Quadri scuri e chiari, lucidi.', price: 480 },
  { id: 'pavesagoni', slot: 'pav', name: 'Esagoni', text: 'Celle al neon che si accendono a caso.', price: 950 },
  { id: 'pavacqua', slot: 'pav', name: 'Vetro sull\'acqua', text: 'Sotto il vetro l\'acqua si muove piano.', price: 1500 },
  { id: 'pavstelle', slot: 'pav', name: 'Via Lattea', text: 'Si gioca sospesi sopra le stelle.', need: ['pal', 50] },
  { id: 'neonviola', slot: 'neon', name: 'Luci viola', text: '', price: 120, col: ['#b98aff', '#6f4dff'] },
  { id: 'neonsmeraldo', slot: 'neon', name: 'Luci smeraldo', text: '', price: 120, col: ['#3dffa0', '#b8ff3c'] },
  { id: 'neonfuoco', slot: 'neon', name: 'Luci di fuoco', text: '', price: 180, col: ['#ff9a3d', '#ff3d5a'] },
  { id: 'neonghiaccio', slot: 'neon', name: 'Luci di ghiaccio', text: '', price: 180, col: ['#eaf6ff', '#5fb8ff'] },
  { id: 'neonnatale', slot: 'neon', name: 'Luci di Natale', text: '', price: 180, col: ['#35ff7c', '#ff3347'] },
  { id: 'neonoro', slot: 'neon', name: 'Luci dorate', text: '', need: ['pal', 20], col: ['#ffd76a', '#ffb52e'] },
  { id: 'neonarcobaleno', slot: 'neon', name: 'Arcobaleno', text: '', price: 1300, col: ['#ff3dcb', '#2ef2ff'], rainbow: true },
  { id: 'cielostelle', slot: 'cielo', name: 'Stelle cadenti', text: 'Ogni tanto ne passa una.', price: 300 },
  { id: 'cieloneve', slot: 'cielo', name: 'Nevicata', text: 'Scende piano, tutto attorno al campo.', price: 420 },
  { id: 'cieloluna', slot: 'cielo', name: 'Luna piena', text: 'Grande e bassa, dietro ai palazzi.', price: 700 },
  { id: 'cieloaurora', slot: 'cielo', name: 'Aurora', text: 'Tende di luce verde e viola sopra Roma.', price: 1400 },
  { id: 'cielofuochi', slot: 'cielo', name: 'Fuochi d\'artificio', text: 'Lontani, sopra i tetti, come a Capodanno.', need: ['dif', 20] },
];
export const SLOTS = [{ id: '', name: 'Oggetti' }, { id: 'pav', name: 'Pavimento', none: 'Quello del campo' }, { id: 'neon', name: 'Luci', none: 'I colori del palazzo' }, { id: 'cielo', name: 'Cielo', none: 'Notte serena' }];

// titolo che arriva con il livello
export const LEVELS = [[1, 'Esordiente'], [3, 'Riserva'], [5, 'Titolare'], [8, 'Capitano'], [12, 'Veterano'], [16, 'Campione di zona'], [21, 'Bandiera del quartiere']];
