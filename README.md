# myFinances on FIRE

App per il telefono che mette insieme tre cose:

- **Budget settimanale**: quanto avete speso questa settimana rispetto al tetto, quanto resta al giorno e, giorno per giorno, dove avete speso (tocca un giorno per il dettaglio).
- **Spese**: mese per mese, per categoria, per esercente, con la possibilita' di correggere le categorie.
- **FIRE**: simulatore Monte Carlo che usa le vostre spese reali e vi dice a che eta' potete smettere. Con il cursore scegli l'eta' e vedi subito la probabilita' di riuscita.

Disponibile in italiano, inglese e tedesco. I dati restano sul telefono: ogni giorno una copia di sicurezza cifrata va al servizio myFinances, che non la puo' leggere. Niente account, pubblicita' o statistiche: l'app e' un insieme di file che il browser scarica e poi usa anche offline.

## Sviluppo con GitHub Copilot

- Istruzioni per Copilot: `.github/copilot-instructions.md`, `AGENTS.md`, `.github/instructions/` (per cartella), la skill `.github/skills/rilascio` e i prompt `/orientati` e `/app-nativa` in `.github/prompts/`.
- Conoscenza del progetto (storia, decisioni, integrazioni, trappole, app nativa, backlog): `conoscenza/`.
- Tutti i test con un comando: `node tests/tutti.js` (oppure `npm test`; non ci sono pacchetti da installare).

## Novita' della 1.12

- **Scorri per cambiare settimana:** in Home, sul Budget settimanale e sul Giorno per giorno, scorri verso destra per la settimana precedente e verso sinistra per quella successiva. Le frecce restano.
- **Vista Mese:** sul Giorno per giorno lo stesso gesto cambia mese.
- Il riquadro segue il dito e la settimana nuova entra dal lato giusto. Oltre la settimana (o il mese) in corso non si va: il riquadro torna al suo posto.
- Lo scorrimento verticale della pagina funziona come prima.
- **Test validi tutto l'anno:** alcuni controlli davano per scontato che l'anno in corso avesse gia' molti mesi di dati, o usavano date fisse del 2026. A gennaio fallivano: ora si adattano alla data di oggi.

## Servizio 2.0.1 (29.12)

- **Interactive Brokers piu' robusto:** se il server che consegna il report non risponde (403, 530), il servizio riprova da solo con l'indirizzo standard di IBKR e poi con un User-Agent documentato da IBKR. L'app non cambia: basta incollare il nuovo `ponte/worker.js` su Cloudflare e premere Deploy.

## Novita' della 1.11.1

- **Servizio gia' collegato:** l'indirizzo del servizio e' scritto nell'app (`servizio.json`). Un telefono nuovo ha subito la copia di sicurezza automatica, "Ritrova i miei dati" e la famiglia, senza configurare nulla.
- **Telefoni gia' configurati:** se l'indirizzo salvato in Impostazioni avanzate e' uguale a quello dell'app si toglie da solo, cosi' il telefono segue sempre l'app. Il codice di accesso personale (Revolut automatico, Interactive Brokers) resta.
- **Test:** non parlano mai con il servizio vero; `copia.js` controlla che l'app pubblicata usi l'indirizzo di `servizio.json`.

## Novita' della 1.11

- **Niente da configurare per chi usa l'app.** Il ponte diventa il **servizio myFinances**: uno solo per tutti, con l'indirizzo scritto nell'app (`servizio.json`). Cloudflare, indirizzi e codici spariscono dalle schermate normali.
- **Copia di sicurezza automatica:** una volta al giorno, cifrata sul telefono con il **codice di recupero** (24 caratteri). Il codice si salva con un tocco in Google Password Manager, si manda a se stessi o si scrive su un foglio.
- **Ritrova i miei dati:** se l'app si azzera o cambi telefono, la schermata di benvenuto ritrova tutto con il codice (anche dal gestore delle password di Google), famiglia compresa.
- **Famiglia per tutti:** si crea e si usa senza ponte ne' codice di accesso.
- **Impostazioni avanzate** (Altro): indirizzo del servizio (`https://` si aggiunge da solo), codice di accesso personale e verifica. Revolut automatico e Interactive Brokers restano funzioni personali di chi gestisce il servizio.
- **Servizio 2.0.0:** da aggiornare su Cloudflare. Guida: `GUIDA-SERVIZIO.md`.

## Novita' della 1.10.1

- **Icona nuova:** la fiamma che sale su verde bosco, sul telefono e nella schermata di benvenuto.
- **Esposizione reale:** la vista del portafoglio che nella 1.10.0 si chiamava Correlazione.

## Novita' della 1.10

- **Le spese sono spese:** niente piu' periodi e budget delle vacanze, tutto conta nel budget e nelle medie.
- **Home:** nel giorno per giorno scegli Settimana o Mese; il mese mostra tutti i giorni, con le frecce per i mesi precedenti.
- **Budget:** restano i punti di partenza Attuale, Realistico e Ambizioso. Al posto dei cursori c'e' il confronto budget e speso, voce per voce, un mese alla volta, con gli ultimi 6 mesi in verde o in rosso.
- **Portafoglio:** in Ripartizione le viste **Esposizione reale** (quanto pesa davvero ogni azienda, contando anche quella dentro gli ETF) e **Distribuzione** (settori e industrie).

## Novita' della 1.8

- **Portafoglio dentro la voce FIRE:** in cima alla schermata FIRE un selettore Simulatore / Portafoglio; il riquadro della Home porta li'.
- **Grafico del portafoglio:** valore o rendimento % nel tempo, orizzonti 1G, 1S, 1M, 3M, 6M, da inizio anno, 1A, tutto. Il rendimento e' ponderato nel tempo (TWR): versamenti e prelievi non contano. Verde sopra la partenza, rosso sotto; tocca per leggere un giorno.
- **Flex Query:** aggiungi l'opzione Deposits & Withdrawals in Cash Transactions (vedi la guida).

## Novita' della 1.7

- **Interactive Brokers (portafoglio):** valore, posizioni, ripartizione a torta (per titolo, tipo, valuta), andamento dell'ultimo anno e dividendi, dal report Flex in sola lettura. Riquadro in Home e schermata Portafoglio.
- **FIRE aggiornato da solo:** il patrimonio investito diventa "altri investimenti + Interactive Brokers".
- **Ponte 1.2.0:** scarica il report Flex con il token che resta su Cloudflare (`IBKR_TOKEN`, `IBKR_QUERY_ID`). Guida: `GUIDA-INTERACTIVE-BROKERS.md`.

## Novita' della 1.6

- **Home:** sotto la barra del mese la cifra a cui dovresti essere oggi e la differenza con la spesa reale (rosso se sei sopra, verde se hai ancora margine).
- **Spese:** periodo in testa (da inizio anno, da inizio mese, mese precedente, personalizzato con date), interruttore per sommare i costi fissi (distribuiti giorno per giorno), grafico che passa da giorni a settimane a mesi secondo il periodo, dettaglio in un pannello dal basso toccando colonne, categorie, fette della ciambella, esercenti e costi fissi. Tolti il grafico delle ultime 8 settimane e quello dei giorni della settimana.
- **Correzione:** toccare qualcosa in una schermata non la riporta piu' in cima.

## Novita' della 1.5

- **Famiglia:** condividi spese, categorie, budget e collegamento Revolut con un altro telefono. L'altro telefono inquadra un QR e vede subito gli stessi dati; le modifiche si allineano da sole. FIRE e reddito li gestisce chi crea la famiglia. I dati passano dal tuo ponte gia' cifrati. Guida: `GUIDA-FAMIGLIA.md`.
- **Ricomincia da zero** (Altro): propone prima il backup, chiede se tenere il ponte e il collegamento Revolut, cancella tutto (anche i dati salvati con il vecchio nome) e riparte dalla configurazione iniziale.
- **Ponte 1.1.0:** custodisce la copia cifrata della famiglia (serve uno spazio Workers KV chiamato `FAMIGLIA`).

## Novita' della 1.4

- **Home:** al posto delle ultime 8 settimane c'e' la settimana giorno per giorno, divisa per categoria, con il tetto giornaliero. Tocca un giorno per vedere categorie e movimenti.
- **Spese:** le ultime 8 settimane sono qui. Tocca una settimana per vederla giorno per giorno.
- **FIRE:** cursore dell'eta' in cui smetti, indicatore della probabilita' di riuscita con 5 fasce, 4 riquadri (prima eta' al 90%, arrivo mediano, spesa media in pensione, capitale residuo), grafici da toccare. La soglia predefinita e' il 90%.
- **Aspetto:** stile Bosco (crema, verde bosco, ocra, terracotta), carattere Rubik incluso nell'app, tema scuro, nuova icona. I colori delle categorie esistenti passano alla nuova tavolozza se non li avevi cambiati.

## Cosa c'e' in questa cartella

| Cartella o file | A cosa serve |
|---|---|
| `ponte/worker.js` | Il servizio myFinances (Cloudflare Worker): copie di sicurezza e famiglia per tutti; Revolut e Interactive Brokers con il codice di accesso. Vedi `GUIDA-SERVIZIO.md`. |
| `servizio.json` | L'indirizzo del servizio scritto nell'app (lo legge `build.py`). |
| `GUIDA-SERVIZIO.md` | Come aggiornare il servizio, cosa vede chi usa l'app, sicurezza e limiti. |
| `GUIDA-COLLEGAMENTO-REVOLUT.md` | Guida passo passo per far arrivare i movimenti Revolut da soli. |
| `GUIDA-INTERACTIVE-BROKERS.md` | Guida per collegare Interactive Brokers (Flex Query, token, ponte). |
| `GUIDA-FAMIGLIA.md` | Guida per condividere l'app con un altro telefono (spazio KV nel ponte, QR, sicurezza). |
| `docs/` | **L'app pronta da pubblicare.** E' quella che va online (il nome `docs` lo richiede GitHub Pages). |
| `src/` | Il codice sorgente, diviso in moduli leggibili. |
| `build.py` | Ricostruisce `docs/` da `src/`: `python3 build.py`. Nessuna libreria da installare. |
| `tests/` | Test automatici: `node tests/unit.js`, `node tests/smoke.js docs/index.html`, `node tests/ponte.mjs`, `node tests/collegamento.js docs/index.html`, `node tests/lingue.js docs/index.html`, `node tests/qr.js docs/index.html`, `node tests/famiglia.js docs/index.html`, `node tests/copia.js docs/index.html`, `node tests/portafoglio.js docs/index.html`. Tutti insieme: `node tests/tutti.js`. |
| `PROGETTO.md` | Come e' fatta l'app: architettura, dati, regole, scelte. Da dare a chi continua lo sviluppo. |
| `PRIVACY.md` | Informativa sulla privacy (pubblicata anche in `docs/privacy.html`). |
| `.gitignore` | Impedisce di caricare per sbaglio backup ed estratti conto nel repository. |

Il file con i tuoi dati personali **non** e' in questa cartella e non deve mai entrarci.

## Provarla subito sul computer

Apri `docs/index.html` con Chrome o Edge. Funziona tutto tranne l'uso offline, che richiede la pubblicazione su un indirizzo https.

## Pubblicarla e installarla sul telefono (circa 10 minuti)

1. Crea un account su github.com con la tua email **personale**, non quella di lavoro.
2. Crea un nuovo repository, per esempio `myfinances-on-fire`, di tipo **Public** (GitHub Pages gratuito richiede un repository pubblico; contiene solo codice, nessun dato).
3. Nel repository: **Add file > Upload files**, trascina tutto il contenuto di questa cartella, poi **Commit changes**.
4. **Settings > Pages**: in *Build and deployment* scegli *Deploy from a branch*, ramo `main`, cartella `/docs`, **Save**.
5. Dopo un paio di minuti l'app e' su `https://TUO-UTENTE.github.io/myfinances-on-fire/`.
6. Sul telefono apri quell'indirizzo con Chrome, menu in alto a destra, **Installa app** (o *Aggiungi a schermata Home*).

## Caricare i tuoi dati

- Con la copia di sicurezza: apri myFinances on FIRE, tocca **Ritrova i miei dati** e scrivi il codice di recupero (o usa quello salvato in Google).
- Con un file: copialo sul telefono (per esempio dall'app OneDrive), apri l'app, tocca **Ho un backup su file** e scegli il file.

## Collegamento automatico con Revolut

I movimenti possono arrivare da soli, in sola lettura, tramite Enable Banking e il servizio myFinances. E' una funzione personale di chi gestisce il servizio (Enable Banking gratuito legge solo i propri conti): codice di accesso in **Altro > Impostazioni avanzate**. La guida completa e' in `GUIDA-COLLEGAMENTO-REVOLUT.md`.

## La routine mensile

1. Revolut (solo se non usi il collegamento automatico): estratto conto in Excel o CSV del periodo, poi nell'app l'icona di import in alto. I movimenti gia' presenti vengono riconosciuti e saltati.
2. UBS, solo quando cambia qualcosa: PDF dei pagamenti registrati, stesso pulsante. Aggiorna i costi fissi.
3. La copia di sicurezza si fa da sola ogni giorno. Una volta al mese, se vuoi una seconda copia: **Altro > Copia di sicurezza > Scarica il file** e salvalo nel tuo cloud personale.

Le categorie si correggono toccando un movimento: con *Vale anche per gli altri movimenti* la correzione diventa una regola per tutti gli import futuri.

## Aggiornare l'app

Modifica i file in `src/`, esegui `python3 build.py`, carica di nuovo la cartella `docs/` su GitHub. Il telefono scarica la nuova versione alla prima apertura con rete; i dati restano. Se cambia `ponte/worker.js`, incollalo anche su Cloudflare e premi Deploy (vedi `GUIDA-SERVIZIO.md`).

## Un domani sul Play Store

L'app e' gia' pensata per essere pubblicata: nessun dato personale nel codice, configurazione guidata al primo avvio, dati di esempio, informativa privacy, icone e funzionamento offline.
I passaggi sono in fondo a `PROGETTO.md` (pacchetto Android con PWABuilder, account sviluppatore Google, verifica del dominio).
