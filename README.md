# Wherewolf Webapp Companion

Aiuto per il Moderatore: app web per chi conduce le partite di **Wherewolf**: si preparano i ruoli, si distribuiscono in segreto e si segue la partita notte per notte, dal telefono o dal computer. In italiano e in inglese (*Italian and English*).

**➜ [Apri l'app](https://wabbafeds.github.io/wherewolf-webapp-companion/)**

## Che cosa fa

- **Preparazione**: scegli ruoli, Spiriti e Talismani, escludi singoli ruoli o intere Fazioni, completa a caso.
- **Partita**: distribuzione segreta passando il telefono, chiamate della notte da leggere ad alta voce, effetti dei poteri, annunci del mattino, voti e ballottaggio, avvisi, diario e fine partita. Ogni risultato è un suggerimento: decide sempre il Moderatore, e si può annullare.
- **Lobby** (facoltativa): i giocatori inquadrano un QR, scrivono il nome e dal proprio telefono vedono il loro ruolo e ciò che hanno scoperto, consultano i ruoli possibili, votano e alla fine ricevono il riepilogo della partita.
- **Documenti**: copione del Moderatore e guida per i giocatori, da stampare o condividere in PDF.
- **Archivio**: preparazioni e partite salvate, da cercare per nome, ruolo, numero di giocatori o Fazioni presenti.

## Come si usa

1. In **Preparazione** scegli i ruoli e premi **Giocatori e avvio**.
2. Scrivi i nomi in ordine di posto, in senso orario, e distribuisci i ruoli.
3. Leggi ciò che è escluso, poi segui le chiamate. Il testo normale si legge ad alta voce; quello `[tra parentesi e colorato]` è da fare, non da dire.

## Installarla sul telefono

- **Android** (Chrome): menu ⋮ → *Aggiungi a schermata Home* o *Installa app*.
- **iPhone** (Safari): *Condividi* → *Aggiungi alla schermata Home*.

Dopo la prima apertura funziona anche senza internet. Quando c'è una versione nuova, l'app lo segnala.

## Aspetto e immagini

Dal menu si sceglie il tema: nero e rosso, viola scuro o chiaro. Ogni ruolo ha un simbolo disegnato per questa app; con **Menu → Immagini dei ruoli** ognuno può sostituirli con immagini proprie, per esempio le foto delle sue carte. Restano su quel dispositivo; con la lobby aperta le vedono anche i giocatori, sul proprio telefono.

Quando l'app è avviata dal proprio computer (`python3 -m http.server`), le immagini nella cartella `pictures/` vengono usate da sole: basta che ogni file abbia il nome del ruolo, come `Veggente.jpg`. Quelle aggiunte dal menu hanno la precedenza. La cartella è esclusa da Git, perché ciò che si pubblica è visibile a tutti: metterci solo immagini che si ha il diritto di diffondere, se si decide di includerla.

## Lobby

Si apre dalla schermata dei giocatori o dal menu e serve internet. A mettere in contatto i telefoni è il server pubblico di [PeerJS](https://peerjs.com): vede il codice della lobby e gli indirizzi di rete, non nomi, ruoli o voti, che viaggiano cifrati fra i telefoni. Per scoprire il proprio indirizzo i telefoni contattano anche un server di Google (STUN). Se due telefoni non riescono a parlarsi direttamente, i messaggi cifrati passano da un ripetitore dello stesso servizio.

Chi si scollega rientra da solo, o scrivendo lo stesso nome. Il telefono del Moderatore deve restare acceso con l'app aperta. Chi non ha il telefono gioca come sempre.

## Salvataggi

Restano solo nel browser del dispositivo: non viene inviato nulla. Per spostarli o tenerne una copia usa **Archivio → Esporta tutto** e poi **Importa file**. Su iPhone conviene installare l'app: Safari può cancellare i dati dei siti non usati da un po'.

## Per chi vuole modificarla

HTML, CSS e JavaScript senza passaggi di compilazione: i file del repository sono già l'app.

| | |
|---|---|
| `data/` | ruoli, Fazioni, chiamate, promemoria e testi, sempre in coppia `[inglese, italiano]` |
| `js/rules.js` | le regole della partita, indipendenti dalla pagina |
| `join.html`, `js/guest.js` | la pagina dei giocatori |
| `js/art.js` | simboli dei ruoli, sfondi e immagini aggiunte a mano |
| `pictures/` | immagini dei ruoli, solo su questo computer |
| `js/lobby.js`, `js/net.js` | la lobby dal lato del Moderatore; in `net.js` si può indicare un proprio server |
| `lib/` | PeerJS e uqr (licenza MIT) |
| `js/` (il resto) | schermate, salvataggi, installazione |
| `sw.js` | uso senza internet; elenca i file dell'app: aggiornalo se ne aggiungi o togli uno |

```sh
python3 -m http.server    # prova su http://localhost:8000
npm test                  # controlli (serve Node 22 o successivo)
```

---

Progetto amatoriale, non ufficiale. Wherewolf, i suoi personaggi e i testi originali appartengono ai rispettivi proprietari.
