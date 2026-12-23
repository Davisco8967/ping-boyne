# Il server di Serpentara Smash

Gioco e server stanno insieme su Cloudflare, allo stesso indirizzo. Il piano gratuito basta per
cominciare e non chiede una carta.

## Accenderlo

1. Crea un account gratuito su [dash.cloudflare.com](https://dash.cloudflare.com/sign-up).
2. Nel pannello apri **Workers & Pages**, poi **Create** e scegli di importare un repository da
   GitHub. Autorizza Cloudflare e scegli `serpentara-smash`.
3. Lascia tutto com'è (`wrangler.toml` contiene già le impostazioni, il comando di pubblicazione è
   `npx wrangler deploy`) e conferma. Dopo un minuto il gioco è su
   `https://serpentara-smash.<tuo-nome>.workers.dev`. È l'indirizzo tecnico del server e del pannello:
   ai giocatori si manda quello del gioco (`js/site.js`). Chi apre questo per la prima volta ci viene
   portato da solo; chi ha già qui i suoi progressi resta.

Da quel momento ogni modifica al branch principale su GitHub si pubblica da sola.

In alternativa, dal proprio computer con Node installato:

```bash
npx wrangler login
```

```bash
npx wrangler deploy
```

### Se il gioco resta anche su GitHub Pages

Scrivi l'indirizzo del server in `js/server.js`, alla riga `ADDRESS`. I due siti useranno gli stessi
account e la stessa classifica.

### Il pannello di chi gestisce il gioco

Su Cloudflare, in **Settings → Variables and Secrets**, aggiungi un *Secret* chiamato `ADMIN_KEY`: una
password di almeno 16 caratteri (meglio 30, a caso), solo lettere senza accenti, numeri e simboli, senza
spazi. Non scriverla mai nel repository. Poi apri `/admin` in fondo all'indirizzo del gioco ed entra con
quella. Senza `ADMIN_KEY` il pannello è spento.

Attenzione: nella stessa pagina, più in basso, la sezione **Build** ha un elenco di variabili quasi uguale,
ma quelle servono solo durante la pubblicazione e al gioco non arrivano. Dopo aver aggiunto la chiave
bisogna premere **Deploy**.

- **Panoramica**: iscritti, collegati, partite, giocatori attivi giorno per giorno.
- **Giocatori**: tutti gli account, con ricerca e filtri. Aprendone uno si vedono partite, progressi,
  regali e segnalazioni; si può mandare un regalo, sospendere (per un tempo o senza scadenza), fermare o
  azzerare i punti, togliere un nome offensivo, eliminare l'account.
- **Account sviluppatore**: si assegna e si toglie dalla scheda di un giocatore. Nel suo Profilo compare
  una modalità prova con tutto sbloccato, separata dai progressi veri, e i comandi per le partite contro il
  computer. Online valgono le regole di tutti: le sue partite non contano e non compare in classifica.
- **Creatore**: un solo account, segnato dalla scheda del giocatore (in fondo, *Altro*). Il suo nome
  compare in oro con l'etichetta in tutto il gioco, ha gli oggetti d'autore, e nessun altro può prendere
  quel nome o uno che gli somiglia. L'etichetta è legata all'account: chi copia il nome non la ottiene.
- **Regali**: gettoni, esperienza e oggetti, senza limiti. Si mandano a una persona, a più persone o a tutto
  un gruppo (tutti, attivi, collegati), oppure si crea un codice. Gli oggetti *d'autore* (in cima alla lista)
  si possono avere solo così: chi se li mette da solo non riesce a mostrarli agli altri, il server li
  controlla uno per uno. Per i codici si decide quante persone possono usarli, se scadono e con che
  messaggio arrivano; se ne possono creare fino a 1000 diversi in una volta. Ogni persona riscatta un
  codice una volta sola. Chi riceve il link trova il codice già scritto.
- **Sfida del giorno**: la classifica di oggi e di ieri; un punteggio strano si può togliere.
- **Segnalazioni** e **Registro**: chi è stato segnalato e tutto quello che è stato fatto dal pannello.

Chi conosce la chiave può fare tutto questo: se pensi che l'abbia vista qualcun altro, cambiala su
Cloudflare e quella vecchia smette di funzionare.

### Impostazioni facoltative

- `ORIGINS`, in `wrangler.toml`: gli altri siti che possono usare il server, separati da virgola. C'è già
  quello di GitHub Pages; tutti gli altri vengono rifiutati.

## Provarlo sul proprio computer

```bash
npx wrangler dev
```

Il gioco è su `http://localhost:8787`. Per moderare in prova, metti `ADMIN_KEY=...` in un file
`.dev.vars` (non finisce su GitHub).

## Com'è fatto

- `worker.js`: riceve le richieste e le smista. Serve i file del gioco.
- `hub.js` (**Hub**, uno solo): account, dispositivi, salvataggi, amici, classifica, abbinamento.
- `tavolo.js` (**Tavolo**, uno per partita): l'arbitro. Rifà ogni colpo con `js/physics.js` e
  `js/shots.js`, tiene il punteggio, aspetta 45 secondi chi cade, trasmette agli spettatori.
- `stanza.js` (**Stanza**, una per gruppo): applica le regole di `js/party.js`; i risultati arrivano
  dai tavoli, non dai giocatori.
- `admin.html`: il pannello. `regia.js`: quello che si può fare da lì. `regali.js`: codici e regali.
  `doni.js`: regali tra amici, tolti a chi regala e consegnati nello stesso istante.
  `giorno.js`: la classifica della sfida del giorno, rigiocata con `js/replay.js`.
- `util.js`: pezzi comuni.

I tre oggetti sono Durable Object: quando nessuno parla dormono e non consumano.

## Quello che conserva

| Cosa | Per quanto |
|---|---|
| Nome, punti, vittorie e sconfitte, coppe online | finché esiste l'account |
| Impronta (hash) della chiave e dei dispositivi collegati, tipo di dispositivo | finché esiste l'account o il dispositivo resta collegato |
| Progressi del gioco | finché esiste l'account |
| Amici, blocchi, segnalazioni | finché servono |
| Regali fatti e ricevuti | finché esiste l'account |
| Partite (chi, punteggio, data) | 90 giorni |
| Punteggio nella sfida del giorno | 60 giorni |
| Conteggi del giorno (quanti giocatori, partite, account nuovi), senza nomi | sempre |
| Azioni fatte dal pannello | un anno |

Mai: email, telefono, età, posizione, indirizzo di rete. La chiave vera non è scritta da nessuna
parte: se si perde e non ci sono altri dispositivi collegati l'account non si recupera. "Elimina
l'account" cancella tutto subito; dopo due anni senza entrare succede da solo. Cloudflare tiene per 30
giorni una copia di sicurezza del database, poi sparisce anche da lì.

Cloudflare, come ogni servizio di rete, vede gli indirizzi dei collegamenti per farli funzionare. Se il
gioco diventa pubblico, il nome di chi lo gestisce e un contatto vanno scritti nelle Info.

## Sicurezza

- **Segreti**: chiavi (80 bit) e gettoni dei dispositivi (192 bit) sono casuali e sul server ne resta solo
  l'impronta. Viaggiano sempre cifrati (HTTPS/WSS) e mai negli indirizzi.
- **Furto di un account**: un dispositivo collegato con un codice per 24 ore non può cambiare la chiave,
  scollegare gli altri o eliminare l'account; chi possiede l'account viene avvisato e lo scollega.
- **Tentativi**: limiti per rete su accessi, account nuovi, codici, moderazione. Sbagliare apposta la
  chiave di un altro non lo chiude fuori.
- **Dati in arrivo**: dimensione massima, solo campi previsti, elenchi chiusi per tutto quello che si vede
  a schermo. Tra due giocatori non passa nessun testo libero.
- **Pagina**: esegue solo codice del sito stesso (Content-Security-Policy), non si può incorniciare in un
  altro sito; gli altri siti non possono usare il server.
- **Indirizzi di rete**: il collegamento diretto si apre solo tra amici già aggiunti, e si può spegnere.

- **Regali**: li mette il server nel salvataggio, una volta sola per account. I codici a caso hanno 50 bit
  e dopo 10 errori bisogna aspettare; una parola scelta a mano la può indovinare chiunque.
- **Pannello**: funziona solo dall'indirizzo del server, dopo 8 chiavi sbagliate si ferma per mezz'ora e i
  tentativi compaiono nel registro (il conto resta anche se il server si riavvia). Si chiude da solo dopo
  20 minuti senza usarlo.

## Contro chi bara

Il server decide: palle, velocità ed effetti impossibili, punti inventati, tempi sbagliati, colpi di
un altro, risultati falsi, abbinamenti ripetuti per gonfiare i punti. Non può escludere un programma
che giochi *bene ma da umano*: in quel caso restano la verifica automatica sulle serie sospette e le
segnalazioni. Chi riceve sempre la palla al rallentatore viene segnato ("lento"), ma senza fermargli i
punti: può essere solo una rete pessima. Anche nella sfida del giorno un programma che gioca al posto tuo
si può solo segnalare. I progressi da soli (carriera, gettoni) si giocano sul dispositivo e vengono controllati
solo per plausibilità: danno oggetti estetici, mai vantaggi in partita.

## Limiti del piano gratuito

Si azzerano ogni notte: 100.000 richieste al giorno (20 messaggi contano come una). Una partita
classificata di 5 minuti ne usa circa 300-500: circa 200-300 partite al giorno. Quelle tra amici
con il collegamento diretto costano molto meno. Superato il limite l'online si ferma fino al giorno
dopo, il resto del gioco no. Il piano a pagamento parte da 5 dollari al mese.
