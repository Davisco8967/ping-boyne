# Serpentara Smash

Ping pong 3D neon ambientato nel quartiere Serpentara di Roma (Municipio III). Dieci campi
con i palazzi veri del quartiere attorno, in scala 1:1; dieci campioni, dieci mini-giochi, un
torneo, una sfida al giorno e un album di 56 figurine sui luoghi e sugli artisti a cui sono
intitolate le vie. Scritto da zero in HTML, CSS e JavaScript con
[Three.js](https://threejs.org/), senza passaggi di compilazione. Si può installare come app
(PWA) e funziona anche senza rete.

Online ci sono stanze da 2 a 8 persone con cinque modalità, partita rapida classificata,
amici e spettatori. Con il suo server (cartella `server/`, gira gratis su Cloudflare) il gioco
ha account senza email, progressi che seguono la persona, classifica di tutti e un arbitro che
controlla ogni colpo. Senza server funziona lo stesso, con server pubblici e senza account.

## Mappa del quartiere

È lo sfondo del menu; **Mappa del quartiere** la apre sul prossimo campione da battere. Si
trascina per muoversi (un dito), rotella o pizzico per lo zoom, tasto destro oppure la manopola
**GIRA** per ruotare; doppio tocco per avvicinarsi. Da tastiera frecce/WASD, Q/E, +/-, **R** per i segnali. Confini di
Serpentara 1 (magenta) e 2 (ciano), traffico sulle strade vere, il treno sulla Firenze-Roma;
da vicino compaiono i nomi di vie, piazze, parchi e scuole.

- **Dieci luoghi** in ordine (`js/places.js`): Parrocchia Sant'Ugo (Matteo
  Coluzzi), Pacinotti (Natalia), Parco delle Betulle (Sara), Mercato Serpentara II (Elia),
  Heaven Bar (Bruno), Bar ABC (Flavia), Ferrovia (Nico), Largo Labia (Gabriele), MA
  Supermercati (Dario), Il Semicerchio (David, la finale). Ognuno ha un campione e un mini-gioco: fino a 3 + 3 stelle.
- **Campi**: `World.cut()` ritaglia il modello attorno al punto vero del campo (coordinate e
  direzione in `places.js`) e lo mette attorno al tavolo in scala reale; il campo sta su una
  piattaforma, ha i colori e l'insegna del luogo e si presenta con un breve volo. Finché la
  mappa non è pronta c'è un fondale provvisorio.
- **Segnali**: dopo ogni partita compaiono sulla mappa delle figurine da raccogliere, nel
  posto o nella via di cui parlano. La foto di ogni figurina è scattata dal modello 3D.
- **Palazzi** (`js/palazzi.js`): 101 palazzi singoli, chiamati con la via vera e, per 17 di loro,
  con i civici veri; per gli altri il numero lo dà il gioco. Si sceglie la propria casa e da
  lì si attaccano i vicini: ognuno ha un grado, un difensore e a volte una regola speciale
  (tavolo bagnato, gravità lunare…). Finire una via dà un premio. Se un luogo sta in un palazzo
  abitato (il Bar ABC, per esempio) si può prendere casa anche dalla sua scheda.
- **Consolato** (`CONSOLE` in `js/palazzi.js`): la casa di chi non abita alla Serpentara, un
  palazzo vero di Piazza Fernando De Lucia con la bandiera sul tetto. Chi ci abita ha il titolo
  «Ospite d'onore» e nel Derby dei palazzi gioca nella squadra che ha meno persone. L'idea è
  inventata: per spostarlo si cambiano il codice e il nome nella tabella.
- **Correzioni al modello** (`GONE`, `LOW` e `repair()` in `js/world.js`): gli edifici che nella
  realtà non esistono si tolgono, quelli con l'altezza sbagliata si abbassano.
- **Stile** (`js/world.js`): le strade sono nastri ridisegnati dalle linee del modello
  (marciapiede, bordo al neon, asfalto) al posto dei pezzi originali; fuori dal confine del
  quartiere si dissolve tutto nel buio e non ci si può andare.
- I file sono in `map/` e si caricano dopo il gioco, in sottofondo; se la rete cade si riprova
  una volta, poi restano l'elenco dei campioni e il fondale provvisorio. In caricamento si
  tolgono le cose che non servono (capanni, orti, tettoie, carri, segnaletica, lo scalo merci)
  e i ~470 pezzi diventano una ventina di gruppi per materiale. Le linee delle facciate sono
  divise in importanti (tetti, spigoli) e di dettaglio, che da lontano non si disegnano.
- Crediti obbligatori (in Info e in basso sulla mappa): dati cartografici © OpenStreetMap
  contributors (ODbL); terreno TINITALY/1.1, INGV (CC BY 4.0). Dettagli in `map/CREDITI.txt`.
  I file JSON di `map/` derivano da OpenStreetMap e restano sotto ODbL.

## Progressi

Tutto in `js/progress.js`, salvato sul dispositivo (`serpentara-progress`; i campioni battuti
stanno nel profilo) e, per chi ha un account, anche sul server. I dati rovinati si ripuliscono
all'avvio.

- **Livello** da esperienza e **gettoni**: si guadagnano solo giocando. Nessun acquisto e
  nessuna estrazione: i 101 oggetti della **Collezione** (racchette, aure, scie, palline, tavoli,
  esultanze, titoli) hanno un prezzo fisso o una condizione dichiarata.
- **Rarità progressive**: comune, rara (dal livello 6), epica (14), leggendaria (24), mitica (35).
  Una racchetta nuova è spenta e si accende vincendo con lei (forme I, II, III). Quattro oggetti di rarità
  *d'autore* esistono solo se li regala chi gestisce il gioco, dal pannello; uno arriva da solo a chi
  batte online il creatore del gioco.
- **Regali tra amici** (`js/doni.js`, serve l'account): gettoni o un oggetto che si compra, con una
  frase scelta da un elenco. Il prezzo lo paga chi regala; al massimo 5 al giorno.
- **Imprese**: 57 obiettivi, ognuno sblocca un oggetto che non si compra; sei sono segrete.
- **Medaglie** (`js/medals.js`): 15 conteggi di tutto quello che si fa, da sempre, in cinque gradi
  dal bronzo al diamante.
- **Album** (`js/album.js`): 14 luoghi, 10 palazzi, 16 voci, 16 attori. Luoghi e palazzi dal
  registro della mappa; date e notizie sugli artisti verificate sulle voci di Wikipedia in
  italiano. Ogni serie completa sblocca un oggetto.
- **Missioni**: tre al giorno, uguali per tutti.
- **Sfida del giorno** (`js/giorno.js`, `js/replay.js`): un mini-gioco con lo stesso seme per tutti, quindi
  le stesse palle, e una classifica visibile a tutti. Il gioco manda i colpi, non il punteggio: è il server
  a rigiocarli e a contare i punti. Il giorno cambia a mezzanotte, ora di Roma.
- **Sfida un amico**: il link `?sfida=luogo.seme.punti.nome` fa rigiocare le stesse palle a chi
  lo apre. Non serve un server (e il punteggio nel link si può falsare: è un gioco tra amici).
- **Torneo del quartiere**: otto giocatori, tre turni a 7 punti, finale al Semicerchio. Si apre
  con quattro campioni battuti; il tabellone resta salvato.

## Interruzioni

Se il telefono toglie la grafica 3D al gioco (succede in secondo piano), la partita va in pausa,
compare un avviso e tutto riparte da solo; dopo 6 secondi c'è il pulsante per ricaricare.

Il tasto Indietro di Android e il tasto Esc fanno quello che fa la freccia: una pagina alla volta, e in
partita mettono in pausa invece di uscire.

## Modalità

- **Classica**: ping pong vero, a 11 punti.
- **Arcade**: come la classica, più i **super colpi** (`js/shots.js`, `js/superui.js`). Giocando bene
  (punti vinti, scambi lunghi, schiacciate, colpi con effetto) ci si carica; ogni super costa una
  carica e se ne possono tenere due. Ce ne sono nove, che si aprono salendo di livello, e se ne portano
  tre in partita: tasti **Q**, **E**, **R**, tasto destro per scorrerli, oppure le caselle sul telefono.
  Valgono nello scambio e in battuta, e il gesto decide dove vanno:
  - in volo: **Fulmine** (oltre 100 km/h, radente), **Boomerang** (curva enorme), **Fantasma** (quasi
    invisibile dopo la rete), **Zig zag** (cambia direzione più volte), **Miraggio** (tre palle, una vera);
  - al rimbalzo: **Frenata** (si ferma), **Turbo** (riparte), **Gancio** (scarta di lato), **Meteora**
    (pesante: chi la prende risponde alto e piano).
- **Carriera**: dieci campioni controllati dal computer, uno per luogo della mappa, ognuno con
  un suo stile (Matteo Coluzzi il primo, Natalia che rimanda tutto, Sara degli angoli, Elia
  degli effetti, Bruno il cannone, Nico "il treno", Gabriele delle smorzate, Dario di rimessa,
  David il campione). Si battono in ordine; ogni vittoria dà da 1 a 3 stelle (3 = al massimo 5 punti concessi) e sblocca una
  racchetta nuova.
- **Mini-giochi** (`js/training.js`), uno per luogo: Bersagli, Il muro, Precisione, I banchi,
  Gara di smash, Treno in corsa, Gli angoli, Le corsie, L'arco. Le soglie delle stelle sono
  tarate con giocatori simulati di tre livelli.
- **Primi passi**: sette lezioni (rispondere, mirare, topspin, taglio, effetto, schiacciata,
  servizio) con il gesto animato e un consiglio quando il colpo è un altro.
- **Per cominciare** (`js/guide.js`): sette tappe nel menu che fanno conoscere il gioco, una alla
  volta, con 20 gettoni ciascuna. Nelle prime partite un consiglio spiega perché si è perso il punto.
- **Come funziona**: guida a colpi, modalità e premi, con i pulsanti per provarli.
- **Il tuo tetto** (`js/roof.js`, `js/decor.js`): il palazzo scelto come casa è un campo da
  personalizzare: 23 arredi, 6 pavimenti, 7 colori delle luci e 5 cieli, tutti con l'anteprima sul proprio
  tetto prima di comprarli, più una regola della casa a scelta. Il campo segue i muri del palazzo vero. La **serata sul tetto** è una serie di
  ospiti sempre più forti a 3 punti; si può anche invitare qualcuno in una stanza su quel tetto. Si può
  cambiare casa: in un palazzo già conquistato, oppure ricominciando la conquista da un altro punto
  (si tiene tutto il resto; i palazzi ripresi danno metà dei gettoni).
- **Allenamento**: 60 secondi di bersagli, con il record.

**Colpo perfetto**: palla presa al centro della racchetta, nel punto più alto del
rimbalzo, con un gesto deciso. Esce più veloce e con più effetto (sempre calcolata per
entrare), compare "PERFETTO!" con un anello dorato e in Arcade carica di più la barra.

In ogni partita: contatore dei colpi dello scambio (l'arena si accende e la musica cresce
negli scambi lunghi), conto alla rovescia iniziale, statistiche a fine partita (vincenti,
errori, ace, schiacciate, super colpi, velocità massima, scambio più lungo) e, contro il
computer, **replay al rallentatore** dei punti più belli da una telecamera laterale (si salta
con un clic).

## Giocare

Il gioco va aperto da un indirizzo web (GitHub Pages o un server locale): con il doppio
clic su `index.html` non parte, perché usa i moduli JavaScript.

### Pubblicarlo su GitHub Pages

1. Su GitHub apri **Settings → Pages**.
2. In *Build and deployment* scegli **Deploy from a branch**, il branch con il gioco e la
   cartella `/ (root)`.
3. Dopo un minuto il gioco è su `https://<utente>.github.io/<nome-repository>/`.

L'indirizzo da mandare in giro è **https://davisco8967.github.io/serpentara-smash/**. Inviti, sfide,
anteprime e codici regalo usano sempre quello (`js/site.js`, `index.html`, `server/admin.html`): con un
dominio proprio si cambia lì.

### Provarlo sul proprio computer

```bash
python3 -m http.server 8000
```

Poi apri `http://localhost:8000`.

## Comandi

- **Mouse / touchpad**, due modi (Impostazioni → Mouse):
  - **Bloccato**: il puntatore viene bloccato e nascosto, la racchetta segue i movimenti
    senza limiti di bordo schermo. Esc libera il mouse (lo decide il browser) e apre la pausa.
  - **Libero** (predefinito su Safari): niente blocco del puntatore, la racchetta sta sotto
    il cursore, che resta nascosto sopra il gioco. Esc non fa uscire dal gioco.
- **P** mette in pausa e riprende, in tutti e due i modi, senza toccare lo schermo intero.
  Su Chrome ed Edge, a schermo intero (pulsante in alto a destra), anche Esc mette in pausa
  invece di uscire; per uscire dallo schermo intero si tiene premuto Esc.
- **Touchscreen**: la racchetta sta sopra il dito.
- **Tastiera** (facoltativa): frecce o WASD per muoversi; per servire tieni premuto spazio,
  scegli l'effetto con le frecce e rilascia.

L'altezza della racchetta è automatica. La pallina si colpisce da sola quando arriva sulla
racchetta dopo il rimbalzo nel proprio campo; il colpo dipende dal **gesto** fatto in quel
momento. Il gesto si scompone in tre "ingredienti" che si sommano:

| Gesto | Effetto |
|---|---|
| Racchetta ferma | blocco (sicuro, sfrutta la velocità della palla in arrivo) |
| Spinta in avanti | drive, e più veloce topspin |
| Spinta in avanti su palla alta (la palla si illumina di rosso già in volo) | schiacciata: velocissima, angoli larghi |
| Tirare indietro | taglio: la palla galleggia e frena dopo il rimbalzo |
| Tocco leggero all'indietro su palla corta | smorzata: muore vicino alla rete |
| Movimento laterale | effetto laterale: curva in aria e scarta di lato al rimbalzo |
| Diagonale | combinazioni: tiro a giro (avanti + lato), taglio laterale |

Ogni ingrediente cresce col gesto ma si satura: un gesto violento dà più effetto, non manda
la palla fuori. Si sbaglia solo con una vera "cavolata":

- **Troppo forte!**: una botta spropositata, ben oltre un topspin deciso (più facile su palla
  bassa; la schiacciata ne sopporta di più), esce lunga;
- **Troppo angolata!**: un gesto laterale esagerato manda la palla larga;
- **Stecca!**: la palla presa proprio con l'ultimo bordo della racchetta parte storta, alta e lenta.

**Mirino**: mentre la palla arriva, un anello mostra dove la racchetta la incontrerà e un
mirino sul tavolo avversario mostra dove la manderesti con la posizione e il gesto di quel
momento (rosso = rischio di sbagliare). Si può spegnere nelle impostazioni.

**Schiacciata**: si può fare quando la palla, dopo il rimbalzo nel tuo campo, sale oltre
24 cm sopra il tavolo; la palla si illumina di rosso appena l'avversario la colpisce, così
c'è tempo per prepararsi. Basta una spinta in avanti media, prima che la palla ricada. L'avversario,
quando è sotto pressione, a volte si difende alzando la palla.

Su un telefono i gesti vengono amplificati, ma quelli più violenti sono compressi, così la
botta esagerata resta rara. Il colore della scia mostra l'effetto (arancio topspin, azzurro taglio,
viola laterale). Anche il punto d'impatto conta: col bordo destro la palla va a destra e
viceversa.

### Servizio

1. Muovi la racchetta per scegliere da dove servire.
2. **Tieni premuto** (tasto del mouse o spazio) e **trascina**: una levetta sullo schermo
   mostra l'effetto scelto e una traccia luminosa mostra dove andrà la palla, rimbalzi
   compresi.
   - avanti: lungo e veloce, con topspin;
   - indietro: corto e tagliato, può rimbalzare due volte dall'altra parte;
   - di lato: effetto laterale fortissimo, la palla curva in aria e scarta al rimbalzo;
   - in diagonale gli effetti si combinano.
3. **Rilascia** per servire. Un clic veloce è il servizio base.

Sul telefono: un tocco veloce fa il servizio base; per l'effetto si trascina la levetta in
basso a sinistra (anche col pollice dell'altra mano) e si rilascia.

Nel menu, in **Impostazioni**: sensibilità, qualità della grafica, mirino, audio.

## Fisica

Tutto è in unità reali: tavolo 2,74 × 1,525 m, rete 15,25 cm, pallina da 40 mm.

- Gravità, resistenza dell'aria ed **effetto Magnus**: il topspin fa scendere la palla,
  il taglio la sostiene, l'effetto laterale la fa curvare (tiri a giro con curve di 15-20
  cm, servizi che curvano e scartano). Come nella pallina vera, con tantissimo effetto e
  poca velocità la spinta del Magnus smette di crescere, così il taglio non "vola".
- **Effetto a cavatappi** (rotazione attorno alla direzione di volo): in aria non si vede,
  ma al rimbalzo fa scartare la palla di lato.
- **Rimbalzo con attrito**: la rotazione cambia il rimbalzo (il topspin scappa in avanti
  e basso, il taglio frena e si alza).
- **Rete** e nastro: la palla può fermarsi sulla rete o scavalcarla.
- **Effetto in arrivo**: con la racchetta ferma un taglio va in rete, un topspin forte
  esce lungo e un effetto laterale devia la palla di lato.
- Il colpo viene calcolato simulando la traiettoria completa (curva compresa) fino al punto
  scelto dal gesto. Gli errori arrivano dall'effetto dell'avversario preso in modo passivo
  e dalle "cavolate" descritte sopra, non da un gesto deciso.
- Il gioco scorre al 72% della velocità reale per dare il tempo di reagire.

Regole: a 11 con almeno 2 punti di scarto, servizio ogni 2 punti (ogni punto dal 10-10),
il servizio deve rimbalzare prima nel proprio campo.

## Suoni

Nessun file audio: tutto è sintetizzato dal gioco.

- Colpi, rimbalzi, rete e pavimento con **sintesi modale**: le frequenze di risonanza del
  guscio della pallina, della gomma e del legno della racchetta, del piano del tavolo. Ogni
  suono ha più varianti, così non si sente sempre lo stesso.
- I colpi con tanto effetto hanno il "fruscio" della gomma, quelli veloci lo spostamento
  d'aria; la schiacciata un colpo profondo.
- **Posizione**: il suono arriva da destra o da sinistra, più piano e con più eco quando è
  dalla parte dell'avversario; riverbero del palazzetto.
- Jingle per punti, vittoria e sconfitta, suoni dell'interfaccia, conto alla rovescia.
- **Musica generativa a strati** che segue la partita: batteria, basso e arpeggi entrano
  quando lo scambio si allunga, la tensione sale sui punti decisivi, ogni zona ha un'atmosfera.
- Volumi separati per effetti e musica (impostazioni e menu di pausa).

## Grafica

Notte neon sulla Serpentara vera: palazzi solidi con marcapiani e finestre accese, alberi,
lampioni e traffico attorno al campo; recinzione, insegna del luogo, transenne con la scritta
che scorre, tavolo scuro col bordo luminoso. Più lo scambio è lungo, più il quartiere si
accende. Ombre vere, bagliore (bloom), scia della pallina che mostra la curva, scintille,
onde sul tavolo, scossone sulle schiacciate, tabellone. La qualità (**Automatica**, Alta,
Media, Bassa) si sceglie nelle impostazioni.

Prestazioni:

- gli oggetti fermi con lo stesso materiale sono uniti in un'unica mesh (circa 120 comandi
  di disegno per fotogramma invece di 300) e le luci calcolate per pixel sono due;
- il pavimento riflette solo tavolo, palla, racchette e luci, a metà risoluzione;
- ogni livello ha un tetto di pixel (uno schermo Retina non disegna 5 milioni di pixel) e
  una **risoluzione dinamica**: se il gioco scende sotto ~46 fotogrammi al secondo disegna
  meno pixel, se non basta (in Automatica) passa al livello sotto, ma solo a fine scambio
  (cambiare livello può fermare il gioco per un attimo); quando torna fluido risale;
- tutti gli shader sono compilati durante il caricamento, per la stessa destinazione in cui
  il gioco disegna (il buffer del compositore): durante la partita non se ne compila
  nessuno, quindi niente blocchi la prima volta che compare un effetto o una racchetta;
- il maxischermo del punteggio si ridisegna solo quando il punteggio cambia;
- un errore imprevisto in un fotogramma non congela più il gioco: il fotogramma successivo
  parte comunque e compare un avviso per ricaricare;
- impostazioni o profilo salvati rovinati non impediscono più l'avvio: si riparte dai valori
  di serie;
- i moduli si scaricano in parallelo e il service worker apre il gioco dalla copia salvata;
  quando esce una versione nuova compare "Aggiorna".

## Online

- **Stanze** (`js/party.js` regole, `js/room.js` stato condiviso, `js/roomui.js` schermata): da 2 a
  8 persone con un codice di 5 lettere o un link. Cinque modalità:
  - **Uno contro uno**, col conto delle partite vinte;
  - **Re del tavolo**: chi vince resta, chi perde torna in fila, vince chi arriva a 5 partite;
  - **Derby dei palazzi**: Serpentara 1 contro Serpentara 2, ogni partita vale un palazzo;
  - **Torneo tra amici** (3-8): tabellone a eliminazione, chi è fuori guarda;
  - **Gara di mini-giochi**: tutti insieme con le stesse palle, tre prove da 100 secondi al massimo.

  Se chi ha creato la stanza esce, la guida passa a un altro e si continua.
- **Partita rapida**: ti abbina a un altro giocatore che sta cercando in quel momento.
- **Apri una partita**: compare nell'elenco e si comincia appena entra qualcuno.
- I due giocatori vedono i nomi scelti; valgono le regole (Classica o Arcade) di chi crea
  la partita. Tasti **1-4** (o il pulsante ☺ sul telefono) per mandare una reazione 👍 🔥 😮 🤝.
- La rivincita parte quando la vogliono tutti e due.
- Indicatore della connessione (verde, giallo, rosso).
- **Classificata**: partita rapida e partite aperte valgono punti (tipo Elo, si parte da
  1000; fasce Bronzo, Argento, Oro, Platino, Diamante). Da quando si gioca il primo punto, chi
  abbandona perde. Nelle stanze è amichevole.
- **Partite aperte e spettatori**: la lista mostra chi aspetta un avversario (pubbliche) e
  le partite in corso; **Guarda** apre la partita da spettatore con un'inquadratura
  televisiva (anche con il link `?watch=CODICE`). I giocatori vedono quanti spettatori ci sono.
- **Rientro in partita**: se cade la rete o si ricarica la pagina l'altro aspetta (45 secondi
  con il server del gioco, un minuto senza); riaprendo compare "Rientra" e si riprende dal
  punteggio a cui si era.

### Con il server del gioco

`js/server.js` dice se c'è un server; `js/main.js` sceglie una volta sola fra `js/online.js`
(con) e `js/net.js` (senza), che hanno le stesse funzioni.

- **Account** (`js/account.js`, `js/accountui.js`): un nome unico e una chiave di 16 caratteri
  creata dal gioco. Niente email, niente password scelta. Un altro dispositivo si collega con
  un QR o un codice di 8 caratteri che vale 5 minuti e una volta sola, oppure con nome e chiave.
- **Progressi** (`js/save.js`): si salvano da soli. Se due dispositivi hanno giocato entrambi i
  salvataggi si uniscono confrontandoli con l'ultimo in comune: niente si perde e niente si
  conta due volte. Il server controlla che i numeri siano possibili.
- **Arbitro** (`js/referee.js`, `js/rules.js`): ogni colpo passa dal server, che lo rifà con la
  stessa fisica del gioco. Una palla che non può uscire da quel gesto viene annullata e poi
  costa il punto; punti, punteggio e vincitore li decide il server. Chi colleziona partite
  impossibili finisce in verifica e i suoi punti si fermano.
- **Indirizzi di rete**: la partita passa dal server e nessuno vede l'indirizzo dell'altro. Solo tra
  due che si sono aggiunti come amici, in stanza, racchette e colpi viaggiano anche diretti (meno
  ritardo); si può spegnere. Le altre difese sono descritte in `server/README.md`.
- **Cadute di rete**: 45 secondi per rientrare in una partita, 50 per riprendere il posto in una stanza,
  anche ricaricando la pagina.
- **Amici, inviti, blocco, segnalazioni**; niente chat libera, solo reazioni.

### Senza server

- I due giocatori si trovano tramite **server MQTT pubblici e gratuiti** (EMQX, HiveMQ,
  Eclipse, shiftr.io, Mosquitto). Il gioco si collega a tutti quelli che rispondono, quindi
  funziona anche se uno è fuori servizio. Senza connessione diretta ogni messaggio parte da
  tutti i server e vale la prima copia che arriva: il ritardo è quello del server più veloce.
- Poi prova una **connessione diretta WebRTC** (più veloce), e se non riesce riprova. In
  alto a destra compare "diretto". Le posizioni delle racchette viaggiano su un canale che
  non aspetta i pacchetti persi (niente picchi di ritardo); colpi e punti su un canale
  affidabile. Il ping mostrato è la mediana delle ultime misure.
- Se la connessione diretta non riesce (alcune reti di scuole o uffici, reti mobili), i
  messaggi continuano a passare dal server: compare "via server" e si gioca lo stesso, con
  un po' più di ritardo.
- **Nessun messaggio perso**: colpi, punti, rivincita e rientro hanno un numero
  progressivo, vengono confermati da chi li riceve e ritrasmessi finché non arriva la
  conferma (`js/reliable.js`); chi riceve li usa una volta sola e in ordine. In simulazione
  regge anche il 20% di messaggi persi.
- Ogni server che cade viene ricollegato da solo (attese crescenti, al massimo 5 s durante
  la partita; subito quando il dispositivo torna in rete). Una connessione "morta" che il
  browser non segnala viene riconosciuta in 20 s. Se la connessione diretta si interrompe,
  la partita continua via server e chi ospita la ricrea.
- Stanze, lista partite e partita rapida hanno la versione del protocollo nel nome
  (`serpentara/v4/`): giocatori con versioni incompatibili non si incontrano.
- Ogni giocatore calcola i propri colpi. Chi deve rispondere alla pallina decide se l'ha
  presa o se il punto è finito, e lo comunica all'altro: il punteggio è sempre uguale sui
  due schermi.
- **Ritardo nascosto**: gli orologi dei due giocatori vengono allineati con i ping; mentre la
  pallina va verso l'avversario il tempo di gioco rallenta appena (fino a ~35%), così
  quando arriva il suo colpo la palla è già sulla sua racchetta e non deve saltare; mentre
  torna verso di te accelera un poco per recuperare. Le piccole correzioni diventano uno
  scivolamento morbido. La racchetta avversaria è interpolata tra posizioni con l'orario
  (60 al secondo con la connessione diretta). In simulazione, con 70 ms di ritardo il salto
  massimo della pallina è passato da 130 cm a 4 cm; con 150 ms da 270 cm a 16 cm, morbidi.

I messaggi passano da server pubblici: chiunque conosca il codice della stanza potrebbe
leggerli. Contengono solo le posizioni di gioco. Tutto quello che arriva dai canali pubblici
(lista partite, trasmissione per gli spettatori) e dall'avversario viene controllato prima
di usarlo: dati strani vengono scartati invece di bloccare il gioco.

### Provare l'online in locale

Con un server MQTT locale su WebSocket (per esempio Mosquitto con un listener
`websockets`) si possono forzare i server da usare:

```
http://localhost:8000/?broker=ws://localhost:9001
```

Il parametro `broker` accetta più indirizzi separati da virgole e viene copiato anche nel
link d'invito.

## Pubblicazione

- `manifest.webmanifest` e `sw.js`: il sito si installa come app e funziona senza rete
  (contro il computer e in allenamento). A ogni nuova versione conviene cambiare il nome
  della cache in `sw.js` (`VERSION`). La pagina si salva sempre come `./`, mai come `index.html`: su
  Cloudflare quello è un rimando, e una pagina salvata con un rimando non si riapre.
- `img/`: icone dell'app (la S è la traiettoria a effetto della pallina) e `copertina.jpg`
  (1200×630), l'anteprima che compare quando si manda il link su WhatsApp e simili. WhatsApp
  legge solo indirizzi completi: se cambia il dominio vanno aggiornati i tag `og:` in cima a
  `index.html`. Le anteprime restano in memoria per giorni: per cambiare copertina conviene
  dare un nome nuovo al file.
- `fonts/`: Orbitron e Chakra Petch, inclusi nel sito (licenza SIL OFL 1.1, testi accanto).
- Le impostazioni restano nel browser (`localStorage`). L'account, facoltativo, esiste solo con il
  server del gioco: vedi `server/README.md`, dove c'è anche l'elenco esatto di quello che conserva.

## File

- `index.html`, `css/style.css`: pagina, menu e HUD
- `js/main.js`: menu, pausa, HUD, collegamento online
- `js/game.js`: regole, turni, statistiche, modalità Arcade, sincronizzazione online
- `js/training.js`: mini-giochi, primi passi e allenamento
- `js/physics.js`: fisica della pallina e calcolo delle traiettorie
- `js/shots.js`: dal gesto al colpo
- `js/cpu.js`: avversario controllato dal computer
- `js/input.js`: mouse (Pointer Lock), touchpad, touch, tastiera
- `js/render.js`: grafica 3D del campo
- `js/world.js`: carica e prepara il quartiere; ritaglio per i campi, alberi, traffico
- `js/hub.js`: mappa navigabile, luoghi, segnali, etichette, foto delle figurine
- `js/places.js`: i dieci luoghi, con campo, colori, mini-gioco e soglie
- `js/album.js`: figurine; `js/progress.js`: progressi, negozio, missioni, torneo
- `js/menu.js`: pagine del menu (album, negozio, torneo, profilo, premi)
- `map/`: modello e dati della mappa (vedi sopra)
- `js/audio.js`: suoni sintetizzati, riverbero; `js/music.js`: musica generativa e colonna sonora del filmato
- `js/film.js`: filmato d'apertura, girato dal vivo dal gioco a tempo con la musica. Parte da solo la
  prima volta (non per chi entra in una stanza o rientra in partita) e si rivede da Info
- `js/net.js`, `js/mqtt.js`: collegamento online (MQTT + WebRTC), partita rapida, lista
  partite, trasmissione per gli spettatori, rientro, ricollegamento automatico
- `js/app.js`: schermo intero, installazione (Android, iPhone, computer) e avviso "Altro sotto" nelle
  pagine più lunghe dello schermo
- `js/dev.js`: strumenti per le prove, visibili solo agli account segnati come sviluppatori dal pannello
- `js/party.js`, `js/room.js`, `js/roomui.js`: stanze e modalità di gruppo
- `js/server.js`: indirizzo del server del gioco (vuoto = server pubblici)
- `js/online.js`: collegamento con il server: partite, stanze, inviti, partita rapida
- `js/account.js`, `js/accountui.js`, `js/qr.js`, `js/names.js`, `js/save.js`: account, schermate, QR, nomi, unione dei progressi
- `js/referee.js`, `js/rules.js`: arbitro e regole, usati dal gioco e dal server
- `js/items.js`: elenco degli oggetti della collezione
- `server/`, `wrangler.toml`: server Cloudflare e istruzioni per accenderlo
- `js/guide.js`: percorso per cominciare, lezioni, consigli e guida
- `js/roof.js`, `js/decor.js`: il tuo tetto e gli arredi
- `js/reliable.js`: consegna garantita dei messaggi importanti (conferme e ritrasmissioni)
- `js/watch.js`: modalità spettatore
- `js/profile.js`: profilo, punti delle classificate, carriera, racchette
- `js/vendor/three.module.min.js`: Three.js r170 (licenza MIT in `three.LICENSE`)
- `js/vendor/addons/`: moduli aggiuntivi di Three.js r170 (bloom, specchio, linee spesse, caricatore glTF e decompressore meshopt), stessa licenza
