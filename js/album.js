// Serpentara Smash — album "La Serpentara": 56 figurine del quartiere vero.
// Luoghi e palazzi: registro della mappa (OpenStreetMap e progetto Serpentara 3D).
// Voci e Scena: le vie del quartiere portano i nomi di cantanti e attori;
// date e notizie verificate sulle voci di Wikipedia in italiano.

export const SERIES = [
  { id: 'luoghi', name: 'Luoghi', sub: 'I posti di tutti i giorni', col: '#2ef2ff', prize: { item: 'trail:serpente', text: 'Scia Serpente' } },
  { id: 'palazzi', name: 'Palazzi', sub: 'Torri, stecche e semicerchi', col: '#ff3dcb', prize: { item: 'table:cemento', text: 'Tavolo Cemento' } },
  { id: 'voci', name: 'Voci', sub: "Le vie dei cantanti d'opera e non solo", col: '#ffb35c', prize: { item: 'joy:acuto', text: 'Esultanza Acuto' } },
  { id: 'scena', name: 'Scena', sub: 'Le vie degli attori', col: '#b8ff3c', prize: { item: 'joy:sipario', text: 'Esultanza Sipario' } },
];

const L = (id, name, poi, text, rare) => ({ id, s: 'luoghi', name, poi, text, rare: !!rare });
const P = (id, name, cx, text, rare) => ({ id, s: 'palazzi', name, cx, text, rare: !!rare });
const A = (s) => (id, name, street, years, text, rare) => ({ id, s, name, street, years, text, rare: !!rare });
const V = A('voci'), S = A('scena');

export const CARDS = [
  L('l-ugo', "Chiesa di Sant'Ugo", 'chiesa-sant-ugo', "Sta sul confine tra Serpentara 1 e Serpentara 2: di qua la collina, di là il piano verso Val Melaina."),
  L('l-palareny', 'Palareny', 'palareny', 'La tensostruttura con la copertura a botte bianca e azzurra, accanto al Pacinotti.'),
  L('l-mercato', 'Mercato Serpentara II', 'mercato-serpentara', 'I tetti a shed del mercato di Piazza Marianna Benti Bulgarelli: vetrate inclinate, come nelle fabbriche.'),
  L('l-delucia', 'Piazza Fernando De Lucia', 'piazza-fernando-de-lucia', 'La piazza dentro i due semicerchi concentrici, il cuore di Serpentara 1.', true),
  L('l-labia', 'Collina di Largo Labia', 'parco-largo-labia', 'Con i suoi 67 metri è il punto più alto della mappa.', true),
  L('l-musco', 'Parco Angelo Musco', 'parco-angelo-musco', 'Il parco dentro il Semicerchio. Angelo Musco (Catania 1871 – Milano 1937) era un attore, quattordicesimo figlio di un bottegaio.'),
  L('l-magnolie', 'Parco delle Magnolie', 'parco-magnolie', 'Il verde tra le stecche di Via Pacchiarotti e quelle di Via Pasquariello.'),
  L('l-marzano', 'Parco Carlo Marzano', 'parco-carlo-marzano', 'La valletta a sud di Via Virgilio Talli.'),
  L('l-capolinea', 'Capolinea Labia', 'capolinea-labia', 'Il capolinea degli autobus a nord di Serpentara 2, vicino a Largo Fausta Labia.'),
  L('l-viadotti', 'Viadotti Saragat e Segni', 'viadotti-saragat-segni', 'I viadotti intitolati a due presidenti della Repubblica: segnano il confine est del quartiere.'),
  L('l-scarpata', 'Scarpata della ferrovia', 'scarpata-ferrovia', 'Il confine ovest: dai 60 metri della collina ai 24 dei binari in circa 80 metri.', true),
  L('l-toscanini', 'Scuola Toscanini', 'scuola-toscanini', 'La scuola media intitolata ad Arturo Toscanini, ai piedi della collina di Largo Labia.'),
  L('l-salesiana', 'Università Salesiana', 'universita-salesiana', "L'Università Pontificia Salesiana, appena a sud di Serpentara, con la Biblioteca Don Bosco."),
  L('l-pasquariello', 'I passaggi di Via Pasquariello', 'stecche-pasquariello', 'Tre stecche lunghe di nove piani, con i passaggi coperti tra i pilotis al piano terra.'),

  P('p-semicerchio', 'Il Semicerchio', 'semicerchio-musco', 'Un edificio curvo a gradoni di nove piani: da qui partono quattro stecche a raggiera.', true),
  P('p-anello', "L'Anello De Lucia", 'anello-de-lucia', 'Due costruzioni semicircolari concentriche, con un nucleo vetrato in mezzo.', true),
  P('p-tetrazzini', 'Torri Tetrazzini', 'torri-tetrazzini', 'Torri di circa quindici piani, di fronte al Semicerchio.'),
  P('p-gradoni', 'I Gradoni', 'gradoni', 'Torri da dodici a quindici piani con i corpi bassi che scendono a gradoni.'),
  P('p-melato', 'Torri di Via Melato', 'torri-maria-melato', 'Quattro torri di nove piani con la pianta a croce.'),
  P('p-calo', 'Torri di Via Calò', 'torri-romano-calo', 'Quattro torri a croce affacciate sulla ferrovia.'),
  P('p-pilotto', 'Torri di Via Pilotto', 'pilotto', 'Con i loro sedici piani sono tra i palazzi più alti di Serpentara 2.', true),
  P('p-betulle', 'Stecche delle Betulle', 'stecche-betulle', 'Otto piani in Via Carnabuci, con gli attici dal tetto rosso sopra il parco.'),
  P('p-muro', 'Palazzine di Via De Muro', 'palazzine-de-muro', 'Si riconoscono dalle fasce rosse e bianche.'),
  P('p-raggiera', 'La raggiera', 'raggiera-musco', 'Quattro stecche che si aprono come raggi dal centro del Semicerchio.'),

  V('v-delucia', 'Fernando De Lucia', 'Piazza Fernando De Lucia', 'Napoli 1860 – 1925', "Tenore. Nel 1891 fu il primo protagonista dell'«Amico Fritz» di Mascagni, al Teatro Costanzi di Roma."),
  V('v-cavalieri', 'Lina Cavalieri', 'Viale Lina Cavalieri', 'Viterbo 1874 – Firenze 1944', 'Soprano. Nata il giorno di Natale, per questo Natalina. Gina Lollobrigida la interpretò ne «La donna più bella del mondo».', true),
  V('v-labia', 'Fausta Labia', 'Largo Fausta Labia', 'Verona 1870 – Roma 1935', 'Soprano, figlia di un conte e sorella maggiore della più famosa Maria Labia.'),
  V('v-tenco', 'Luigi Tenco', 'Largo Luigi Tenco', 'Cassine 1938 – Sanremo 1967', 'Cantautore, tra le voci della «scuola genovese» che rinnovò la canzone italiana.', true),
  V('v-pinza', 'Ezio Pinza', 'Via Ezio Pinza', 'Roma 1892 – Stamford 1957', 'Basso. Prima del canto stava per diventare ciclista professionista.', true),
  V('v-deangelis', 'Nazzareno De Angelis', 'Via Nazzareno De Angelis', 'Roma 1881 – 1962', 'Basso. Da bambino cantava nel coro della Cappella Sistina.'),
  V('v-demuro', 'Bernardo De Muro', 'Via Bernardo De Muro', 'Tempio Pausania 1881 – Roma 1955', 'Tenore sardo: cominciò a studiare come baritono e debuttò nel 1910 al Costanzi.'),
  V('v-lablache', 'Luigi Lablache', 'Via Luigi Lablache', 'Napoli 1794 – 1858', 'Basso. Fu il primo Don Pasquale di Donizetti e insegnò canto alla regina Vittoria.'),
  V('v-pacchierotti', 'Gaspare Pacchierotti', 'Via Gaspare Pacchiarotti', 'Fabriano 1740 – Padova 1821', 'Uno dei grandi cantanti castrati del Settecento. Sulla targa della via il cognome è scritto Pacchiarotti.'),
  V('v-babini', 'Matteo Babini', 'Via Matteo Babini', 'Bologna 1754 – 1816', 'Tenore, debuttò giovanissimo a Modena e cantò nelle corti di mezza Europa.'),
  V('v-frezzolini', 'Erminia Frezzolini', 'Via Erminia Frezzolini', 'Orvieto 1818 – Parigi 1884', "Soprano. Fu la prima Giovanna d'Arco di Verdi e la prima Gilda di New York."),
  V('v-garbin', 'Edoardo Garbin', 'Via Edoardo Garbin', 'Padova 1865 – Brescia 1943', 'Tenore. Fu il primo Fenton del «Falstaff» di Verdi, il 9 febbraio 1893, accanto ad Adelina Stehle, che fu sua moglie.'),
  V('v-tetrazzini', 'Sorelle Tetrazzini', 'Via Sorelle Tetrazzini', 'Eva 1862 – 1938 · Luisa 1871 – 1940', 'Due soprani celebri: Luisa cominciò a studiare canto proprio con la sorella Eva.'),
  V('v-bulgarelli', 'Marianna Benti Bulgarelli', 'Piazza Marianna Benti Bulgarelli', 'Roma 1684 – 1734', 'Soprano detta «la Romanina». Convinse Pietro Metastasio a lasciare la legge per la poesia.', true),
  V('v-pasquariello', 'Gennaro Pasquariello', 'Via Gennaro Pasquariello', 'Napoli 1869 – 1958', 'Una delle tre «P» della canzone napoletana. Da piccolo faceva l\'aiuto sarto.'),
  V('v-badiali', 'Cesare Badiali', 'Via Cesare Badiali', 'Bologna 1810 – 1865', 'Baritono. Per un periodo lasciò la musica per fare l\'esattore delle tasse, poi ci ripensò.'),

  S('s-pica', 'Tina Pica', 'Via Tina Pica', 'Napoli 1884 – 1968', "La Caramella di «Pane, amore e fantasia»: con il seguito vinse il Nastro d'argento.", true),
  S('s-titina', 'Titina De Filippo', 'Viale Titina De Filippo', 'Napoli 1898 – Roma 1963', 'Tra le più grandi attrici del Novecento, in scena con i fratelli Eduardo e Peppino.', true),
  S('s-morelli', 'Rina Morelli', 'Largo Rina Morelli', 'Napoli 1908 – Roma 1976', 'Attrice e doppiatrice: la voce italiana di Katharine Hepburn e Ginger Rogers.'),
  S('s-borelli', 'Lyda Borelli', 'Largo Lyda Borelli', 'La Spezia 1887 – Roma 1959', 'Attrice figlia d\'arte: il padre, garibaldino e avvocato, aveva lasciato tutto per il palcoscenico.'),
  S('s-gramatica', 'Sorelle Gramatica', 'Largo Sorelle Gramatica', 'Irma 1867 – 1962 · Emma 1874 – 1965', 'Con Anna erano tre sorelle, tutte attrici. Irma ed Emma recitarono insieme in «Sorelle Materassi».'),
  S('s-talli', 'Virgilio Talli', 'Via Virgilio Talli', 'Firenze 1857 – Milano 1928', 'Attore e capocomico: tra i primi a far provare la compagnia a lungo e tutta insieme.'),
  S('s-melato', 'Maria Melato', 'Via Maria Melato', 'Reggio Emilia 1885 – Forte dei Marmi 1950', 'Attrice, figlia di un maestro di scherma. Lavorò a lungo proprio con Virgilio Talli.'),
  S('s-guasti', 'Amerigo Guasti', 'Via Amerigo Guasti', 'Montespertoli 1872 – Busto Arsizio 1926', 'Attore. A tredici anni si imbarcò come marinaio su un brigantino e ci restò due anni e mezzo.', true),
  S('s-pilotto', 'Camillo Pilotto', 'Via Camillo Pilotto', 'Roma 1888 – 1963', 'Attore e doppiatore, figlio d\'arte: debuttò a quindici anni con Ermete Novelli.'),
  S('s-calo', 'Romano Calò', 'Via Romano Calò', 'Roma 1883 – Lugano 1952', 'Attore dai tempi del muto. Nel 1934 fondò una compagnia di soli spettacoli gialli.'),
  S('s-maldacea', 'Nicola Maldacea', 'Via Nicola Maldacea', 'Napoli 1870 – Roma 1945', "Comico, pioniere della macchietta: «'O jettatore», «il Superuomo», «l'Elegante»."),
  S('s-viarisio', 'Enrico Viarisio', 'Via Enrico Viarisio', 'Torino 1897 – Roma 1967', 'Attore brillante. Al suo debutto mancava il primo attore: toccarono subito a lui le parti principali.'),
  S('s-cimara', 'Luigi Cimara', 'Via Luigi Cimara', 'Roma 1891 – 1962', 'Attore di famiglia aristocratica: il padre era Guardia Nobile in Vaticano.'),
  S('s-carnabuci', 'Piero Carnabuci', 'Via Piero Carnabuci', 'Santa Teresa di Riva 1893 – Milano 1958', 'Attore siciliano: studiava ingegneria a Catania quando scoppiò la Grande Guerra.'),
  S('s-ando', 'Flavio Andò', 'Via Flavio Andò', 'Palermo 1851 – Marina di Pisa 1915', 'Attore. Poco più che adolescente scappò di casa per cercare fortuna in teatro a Napoli.'),
  S('s-demarini', 'Giuseppe De Marini', 'Via Giuseppe De Marini', 'Milano 1772 – Santa Maria Capua Vetere 1829', 'Attore tra Sette e Ottocento: esordì nel 1798 e recitò ai Fiorentini di Napoli.'),
];
const BY = new Map(CARDS.map((c) => [c.id, c]));
export const cardById = (id) => BY.get(id);
export const seriesOf = (c) => SERIES.find((s) => s.id === c.s);

// Dove compare la figurina sulla mappa: [x, y, z, altezza sopra il punto].
export function cardPos(c, world) {
  let x, y, z;
  if (c.poi) { const p = world.poi.get(c.poi); if (!p || !p.posizione) return null; [x, y, z] = p.posizione; }
  else if (c.cx) { const q = world.complexes.find((k) => k.id === c.cx); if (!q) return null; [x, y, z] = q.baricentro; }
  else {
    const pts = world.streets.filter((s) => s.nome === c.street).sort((a, b) => b.punti.length - a.punti.length)[0];
    if (!pts) return null;
    [x, y, z] = pts.punti[pts.punti.length >> 1];
  }
  x = Math.max(-750, Math.min(850, x));
  const g = world.heightAt(x, z);
  let top = g;
  for (let u = -12; u <= 12; u += 6) for (let w = -12; w <= 12; w += 6) { const t = world.tops.get(world.topKey(x + u, z + w)); if (t > top) top = t; }
  return [x, g, z, Math.max(26, Math.min(70, top - g + 14))];
}
