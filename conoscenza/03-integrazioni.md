# Integrazioni

## Panorama

```
Telefono (PWA, IndexedDB)  ──HTTPS──>  Servizio myFinances (Cloudflare Worker, 2.0.0, uno per tutti)
   per tutti, senza codice:            ├─> Workers KV "FAMIGLIA": bk:<id> copie di sicurezza, fam:<id> famiglie (tutto cifrato)
   con APP_TOKEN (solo Marco):         ├─> Enable Banking API ──> Revolut (open banking, sola lettura)
                                       └─> Interactive Brokers Flex Web Service (report XML)
```

Il servizio serve a: custodire copie cifrate sul telefono (copia di sicurezza e famiglia), tenere i segreti fuori dall'app pubblica, firmare le richieste a Enable Banking e superare il CORS. Non salva movimenti né report. Vedi `ponte/worker.js`, `GUIDA-SERVIZIO.md` e PROGETTO.md.

## Servizio myFinances 2.0.0 (dalla 1.11)

- **Indirizzo nell'app.** `servizio.json` (radice del repository) → `build.py` → `T.SERVICE_URL`. Dalla 1.11.1 contiene l'indirizzo di Marco (`https://myfinances-bridge.marco-ceccano.workers.dev`). Se vuoto (copia del progetto senza servizio), l'app usa l'indirizzo salvato sul telefono (`bank.url`, Impostazioni avanzate); un `bank.url` uguale a quello dell'app si toglie all'avvio (`T.migrate`). `T.normUrl` aggiunge `https://` (causa del 405 del 24.12: senza schema la richiesta andava a GitHub Pages).
- **Rotte per tutti** (solo `ALLOWED_ORIGIN`, limite per IP in memoria): `POST /v1/backup` (`op` put, get, info, delete; `which: "prev"`), `POST /family`, `POST /v1/ping`. `GET /` dice versione e cosa manca.
- **Rotte personali** (`Authorization: Bearer APP_TOKEN`): `/v1/private`, `/check`, `/banks`, `/connect`, `/session`, `/status`, `/transactions`, `/disconnect`, `/ibkr`.
- **Copia di sicurezza.** Dal codice (22 caratteri + 2 di controllo) con HKDF-SHA256 e sale `myfinances-backup-v1`: `id` (64 hex), `wk` chiave di scrittura (64 hex, il servizio tiene `sha256(wk)`), chiave AES-GCM 256 (dato associato: `id`). Formato `v1.g.<iv>.<dati>` come la famiglia. Copia precedente `bk:<id>:prev` se la nuova è sotto il 60% o la vecchia ha più di 7 giorni. Scadenza 400 giorni (`expirationTtl`), anche per le famiglie. Massimo 5 MB per copia o famiglia; al massimo 10 copie o famiglie nuove all'ora per indirizzo IP.
- **Copia automatica nell'app** (`28-copia.js`): 15 secondi dopo l'avvio e ogni 30 minuti controlla; al massimo una al giorno (10 minuti dopo import, ripristino, ingresso in famiglia); impronta SHA-256 dello stato senza date di salvataggio: se uguale non rimanda nulla (ma almeno una volta al mese, per la scadenza). Mai con i dati di esempio. Dopo un errore riprova ogni ora.

## Stato della configurazione di Marco (al 9 novembre 2026)

| Pezzo | Stato |
|---|---|
| App su GitHub Pages | Attiva, `https://marcoceccano.github.io/myFinancesOnFire/`, versione 1.8.0 (se Marco ha caricato l'ultima `docs`) |
| Enable Banking | Account registrato in **Production**, in **modalità ristretta**: attivata collegando il proprio conto Revolut dal Control Panel. |
| Ponte Cloudflare | Funzionante: "ponte verificato" il 03.11. Il KV `myfinances-famiglia` è collegato come `FAMIGLIA` e la verifica è riuscita il 04.11. Quando abbiamo lasciato Cowork doveva essere aggiornato al ponte **1.2.0** per Interactive Brokers. |
| Consenso Revolut (passo 3 dell'app) | **Non confermato** da Marco: chiedi se i movimenti arrivano da soli. |
| Famiglia | Configurata, con la moglie entrata con il QR (Android). |
| Interactive Brokers | Codice pronto (1.7 e 1.8). **Non confermato** che Marco abbia creato la Flex Query e inserito `IBKR_TOKEN` e `IBKR_QUERY_ID`. Il primo scaricamento reale non è mai stato visto: i test usano un report inventato. |

## Revolut con Enable Banking

- **API.** `https://api.enablebanking.com`, autenticazione con un JWT RS256 firmato dal ponte. Il JWT ha `kid` = EB_APP_ID, `iss` "enablebanking.com", `aud` "api.enablebanking.com" e dura al massimo 24 ore. Si tiene in memoria.
- **Flusso del consenso.**
  1. `/aspsps?country=LT&psu_type=personal&service=AIS`: cerca "Revolut".
  2. `POST /auth` con `access.valid_until`, `redirect_url` = REDIRECT_URL e uno `state` casuale generato dall'app. La durata chiesta è di 180 giorni, ridotta al massimo previsto dalla banca.
  3. L'utente conferma nell'app Revolut e torna all'app con `?code=&state=`.
  4. `POST /sessions {code}` restituisce la sessione e i conti. L'IBAN viene mascherato dal ponte.
- **Movimenti.**
  - Si leggono con `/accounts/{uid}/transactions` e si scorrono le pagine con `continuation_key`.
  - Si inviano le intestazioni PSU (IP, User-Agent e altre). Se la banca risponde con un errore PSU_HEADER, il ponte riprova senza.
  - Movimenti in sospeso (`PDNG`): sostituiti a ogni aggiornamento, conservando le modifiche fatte a mano.
  - L'id di un movimento è `hash("revolut-api|" + uid + "|" + transaction_id)`.
  - Doppioni con l'estratto importato: stessa valuta, stesso importo, date a meno di 3 giorni.
- **Aggiornamento automatico** all'apertura, al massimo ogni 4 ore. In famiglia `lastSync` è condiviso, così un telefono non riscarica se l'altro l'ha appena fatto (limite PSD2 di circa 4 accessi al giorno senza l'utente presente).
- **Variabili del ponte.** `EB_APP_ID`, `EB_PRIVATE_KEY` (PEM PKCS#8 o PKCS#1), `APP_TOKEN` (generato nell'app, almeno 24 caratteri), `ALLOWED_ORIGIN` = `https://marcoceccano.github.io`, `REDIRECT_URL` = `https://marcoceccano.github.io/myFinancesOnFire/`. Lo stesso indirizzo va negli "Allowed redirect URLs" di Enable Banking.
- Guida completa per l'utente: GUIDA-COLLEGAMENTO-REVOLUT.md.

## Famiglia (Workers KV)

- **Copia condivisa.** Una sola chiave KV `fam:<id>` con `{ver, at, data}`. `data` ha la forma `v1.g.<iv>.<cifrato>` (JSON gzip più AES-GCM 256, con l'id come dato associato).
- **Scritture.** Si scrive solo sulla versione attuale: se è cambiata nel frattempo, il ponte risponde 409 e il telefono rilegge, unisce e riprova.
- **QR.** Contiene `appUrl#famiglia=` + base64url di `[1, id, chiave, url del ponte, APP_TOKEN, nome]`. L'hash non arriva mai al server, e l'app lo legge e lo toglie subito, prima della navigazione.
- **Unione a tre vie** con la base dell'ultimo allineamento, salvata a parte nella chiave IndexedDB `famBase`. Dettagli in PROGETTO.md.
- **Costi.** Il piano gratuito di Cloudflare (100'000 letture e 1000 scritture al giorno, 1 GB) basta ampiamente.

## Interactive Brokers (Flex Web Service)

- **Chiamate.**
  - Prima `SendRequest?t=TOKEN&q=QUERY_ID&v=3`, che restituisce `ReferenceCode` e `Url`.
  - Poi `GetStatement?t=TOKEN&q=REF&v=3`, finché il report è pronto.
  - Si usa la versione 3, con l'intestazione `User-Agent` obbligatoria.
- **Limiti.** Al massimo 1 richiesta al secondo e 10 al minuto per token. Il ponte fa al massimo 6 tentativi di GetStatement ogni 3,5 secondi.
- **Codici di attesa** (si riprova): 1001, 1004-1009, 1019, 1021. **Errori** da spiegare:
  - 1012 token scaduto, 1015 token non valido;
  - 1014 query non valida, 1010 query di tipo vecchio;
  - 1013 restrizione IP, 1011 servizio non attivo;
  - 1018 e 1025 troppe richieste.
- **Token.** Scade (lo si sceglie alla generazione: per impostazione 6 ore, va presa la durata più lunga). Generarne uno nuovo invalida il precedente. L'app ricorda la scadenza (`portfolio.tokenUntil`) e avvisa 14 giorni prima.
- **Report richiesto.** Activity Flex Query in XML, ultimi 365 giorni, con le sezioni:
  - Account Information;
  - Open Positions (Summary);
  - Cash Report;
  - Net Asset Value in Base;
  - Cash Transactions (Dividends, Withholding Tax, Payment In Lieu Of Dividends, Deposits & Withdrawals).
- **Lettura** (`T.parseFlex`):
  - `OpenPosition` (solo il riepilogo se ci sono anche i lotti);
  - `CashReportCurrency` BASE_SUMMARY;
  - `EquitySummaryByReportDateInBase` (valore giorno per giorno);
  - `CashTransaction`.

  I valori sono convertiti con `fxRateToBase`. Storico, dividendi e versamenti si accumulano oltre i 365 giorni del report.
- **Da verificare con un report vero.** Nomi esatti dei tipi di CashTransaction, presenza di `subCategory="ETF"`, conti con più valute, formato delle date. Il report di prova `tests/fixtures/flex-esempio.xml` segue la documentazione pubblica ed esempi di altri progetti.

## Composizione degli ETF (Esposizione reale e Distribuzione, dalla 1.10)

- **Dove sono i dati.** Nel blocco `T.LT` di `src/js/16-lookthrough.js`, tra i commenti `/*LT-DATA*/` e `/*LT-END*/`. Nessuna chiamata di rete: l'app guarda dentro gli ETF con una fotografia salvata.
- **Cosa contiene.**
  - `etfs`: per ogni ETF nome, ISIN, data (`d`), sito della fonte, aziende principali con il peso in % (`h`) e ripartizione per settore GICS (`s`). Le quotazioni gemelle puntano all'originale con `same` (QQQM -> QQQ; VOO, SPY, IVV, CSPX, SPYL, VUSA -> SP500; VWCE, VWRL, VWRA -> FTSEAW). Gli ETF obbligazionari hanno `bond: 1`.
  - `co`: azienda -> [nome, settore, industria]; `alias`: doppie quotazioni (GOOG -> GOOGL, 2330.TW -> TSM, ...); `sec` e `ind`: nomi in italiano, inglese e tedesco e colore dei settori.
- **Raccolta del 30.11.2026.** QQQ (Invesco, 25.11, pesi da 0,25%), XLK (SSGA, 25.11, da 0,25%), SMH (VanEck, 23.11, tutte), ARKQ (25.11, tutte), VT (31.10, prime 30), QTUM (Defiance, 30.11, prime 30), EXUS (Xtrackers MSCI World ex USA, 30.10, prime 25), DXYZ (30.09, prime 10, senza settori), BNDW (obbligazionario), SP500 (SPY, SSGA, 27.11, da 0,25%), FTSEAW (VWCE, 31.10, prime 25).
- **Calcolo** (`T.pfLook`). Ogni posizione: ETF con composizione -> le sue aziende pesate per il valore della posizione; la parte fuori dal dettaglio va in "Altre azioni" e, nei settori, segue la ripartizione pubblicata meno quella gia' contata. Azioni -> l'azienda stessa. ETF obbligazionari (dai dati o dal nome) -> Obbligazioni. ETF senza composizione -> un blocco a parte, elencato sotto il grafico. Sotto l'1% del portafoglio un'azienda va in "Altre azioni". Il totale e' lo stesso della ripartizione per titolo (posizioni piu' liquidita').
- **Aggiornarla** (ogni 3-6 mesi basta, o quando compri un ETF nuovo): raccogliere le composizioni dai siti degli emittenti in un JSON con la stessa struttura di `strumenti/etf-composizioni-2026-11-30.json`, poi `python3 strumenti/etf-lt.py <file.json>` riscrive il blocco `T.LT` (classificazione GICS a 74 industrie, settori in inglese) e `node tests/tutti.js`. Un ETF nuovo senza composizione non rompe niente: finisce in "ETF senza composizione".

## Import di file

- **Revolut.** L'"estratto conto consolidato" in Excel è in realtà una sola colonna di righe CSV, con caratteri a doppia codifica (corretti da `T.fixMojibake` in 00-util), sezioni separate per valuta e una colonna con l'importo già convertito nella valuta base. È supportato anche il CSV dell'app Revolut.
- **UBS "Pagamenti registrati" (PDF).** Il PDF è cifrato RC4 o AES con password vuota e usa caratteri Type1 con codifica Differences. Il lettore è scritto da zero in `02-files.js`. Le righe diventano proposte di costi fissi.
- **CSV generico.** Riconosce le colonne e ricorda il profilo di ogni file per firma delle intestazioni.
- **xlsx.** Lettura zip e XML con `DecompressionStream`, senza librerie.
