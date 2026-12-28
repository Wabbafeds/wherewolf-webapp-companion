# Wherewolf Webapp Companion

Aiuto per il Moderatore: app web per chi conduce le partite di **Wherewolf**: si preparano i ruoli, si distribuiscono in segreto e si segue la partita notte per notte, dal telefono o dal computer. In italiano e in inglese (*Italian and English*).

**➜ [Apri l'app](https://wabbafeds.github.io/wherewolf-webapp-companion/)**

## Che cosa fa

- **Preparazione**: scegli ruoli, Spiriti e Talismani, escludi singoli ruoli o intere Fazioni, completa a caso.
- **Partita**: distribuzione segreta passando il telefono, chiamate della notte da leggere ad alta voce, effetti dei poteri, annunci del mattino, voti e ballottaggio, avvisi, diario e fine partita. Ogni risultato è un suggerimento: decide sempre il Moderatore, e si può annullare.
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

## Salvataggi

Restano solo nel browser del dispositivo: non viene inviato nulla. Per spostarli o tenerne una copia usa **Archivio → Esporta tutto** e poi **Importa file**. Su iPhone conviene installare l'app: Safari può cancellare i dati dei siti non usati da un po'.

## Per chi vuole modificarla

HTML, CSS e JavaScript senza librerie né passaggi di compilazione: i file del repository sono già l'app.

| | |
|---|---|
| `data/` | ruoli, Fazioni, chiamate, promemoria e testi, sempre in coppia `[inglese, italiano]` |
| `js/rules.js` | le regole della partita, indipendenti dalla pagina |
| `js/` (il resto) | schermate, salvataggi, installazione |
| `sw.js` | uso senza internet; elenca i file dell'app: aggiornalo se ne aggiungi o togli uno |

```sh
python3 -m http.server    # prova su http://localhost:8000
npm test                  # controlli (serve Node 22 o successivo)
```

---

Progetto amatoriale, non ufficiale. Wherewolf, i suoi personaggi e i testi originali appartengono ai rispettivi proprietari.
