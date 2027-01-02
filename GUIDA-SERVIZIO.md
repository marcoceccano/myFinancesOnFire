# Il servizio myFinances (dalla versione 1.11)

Il vecchio "ponte" diventa **il servizio myFinances**: un solo Cloudflare Worker, quello di Marco, per tutti quelli che usano l'app.
Il suo indirizzo è scritto nell'app, quindi chi la usa (per esempio un genitore) non vede mai Cloudflare, ponti o codici.

## Cosa vede chi usa l'app

1. Apre il link dell'app e la installa (Chrome, menu, **Installa app**).
2. Tocca **Configura in 3 minuti**: valuta e reddito, costi fissi, FIRE, primo estratto conto. Nessun indirizzo, nessun codice.
3. In Home compare **Proteggi i tuoi dati**: un tocco su **Salva il codice di recupero**, poi **Salva in Google Password Manager** (oppure **Invia a me stesso**, oppure lo scrive su un foglio).
4. Da quel momento l'app fa da sola una copia cifrata al giorno.
5. Se l'app si azzera o cambia telefono: **Ritrova i miei dati**, poi **Usa il codice salvato in Google** (un tocco) oppure scrive il codice. Tutto torna, famiglia compresa.

La famiglia funziona allo stesso modo: chi la crea mostra il QR, l'altro telefono lo inquadra. Niente da configurare.

## Cosa fa il servizio

| Funzione | Per chi | Codice di accesso |
|---|---|---|
| Copia di sicurezza (`/v1/backup`) | tutti | no |
| Famiglia (`/family`) | tutti | no |
| Verifica dall'app (`/v1/ping`) | tutti | no |
| Revolut automatico (Enable Banking) | solo chi gestisce il servizio | sì, `APP_TOKEN` |
| Interactive Brokers (report Flex) | solo chi gestisce il servizio | sì, `APP_TOKEN` |

Revolut automatico resta personale: Enable Banking, gratis, legge solo i conti di chi ha registrato l'applicazione.
Aprirlo ad altre persone richiede un contratto con Enable Banking (verifica dell'azienda e costi a volume).

## 1. Aggiorna il Worker su Cloudflare (5 minuti, una volta sola)

Le variabili e lo spazio KV restano quelli di oggi: cambia solo il codice.
Fallo **prima** di pubblicare la nuova versione dell'app su GitHub: la copia automatica cerca le funzioni del servizio 2.0.0.

1. Apri [dash.cloudflare.com](https://dash.cloudflare.com), poi **Workers & Pages**, e scegli il Worker del servizio (quello di Marco si chiama `myfinances-bridge`).
2. Premi **Edit code** (in alto a destra).
3. Cancella tutto il codice e incolla il contenuto di `ponte/worker.js` di questa versione.
4. Premi **Deploy**.
5. Apri l'indirizzo del Worker nel browser. Deve comparire una riga come questa:
   `{"ok":true,"service":"myfinances","version":"2.0.0","missing":[],"backup":true,"family":true,"private":true,"bank":true,"ibkr":true}`

Se `ok` è `false`, guarda `missing`:

- `ALLOWED_ORIGIN`: in **Settings > Variables and Secrets** deve esserci `https://marcoceccano.github.io` (solo la parte iniziale, senza barra finale);
- `FAMIGLIA`: in **Settings > Bindings** deve esserci il KV namespace `myfinances-famiglia` collegato con il nome `FAMIGLIA`.

## 2. L'indirizzo del servizio nell'app (fatto nella 1.11.1)

L'indirizzo sta nel file `servizio.json`, accanto a `build.py`. Dalla 1.11.1 contiene quello del Worker di Marco:

```json
{
  "url": "https://myfinances-bridge.marco-ceccano.workers.dev"
}
```

Va cambiato solo se il servizio si sposta:

1. Copia il nuovo indirizzo: in Cloudflare è nella pagina del Worker (**Domains & Routes**).
2. Incollalo in `servizio.json` (`https://` si può anche omettere).
3. Ricostruisci l'app: `npm run build` (oppure `python build.py`).
4. Commit e Sync come sempre.

Sui telefoni già configurati (il tuo e quello di Debora) l'indirizzo salvato in Impostazioni avanzate era uguale a quello dell'app: dalla 1.11.1 si toglie da solo e il campo resta vuoto, con l'indirizzo dell'app come suggerimento. È normale: il telefono segue l'indirizzo dell'app e il codice di accesso personale resta.
Se `servizio.json` è vuoto (per esempio in una copia del progetto), un telefono nuovo non ha il servizio: niente copia automatica né "Ritrova i miei dati".

## 3. Controlla dal telefono

**Altro > Impostazioni avanzate > Verifica il servizio**. Devono comparire:

- Servizio raggiungibile, versione 2.0.0 (aggiornata);
- Indirizzo dell'app accettato (ALLOWED_ORIGIN);
- Spazio dati pronto: copie di sicurezza e famiglia;
- Codice di accesso personale corretto, Interactive Brokers configurato, Applicazione Enable Banking in produzione e attiva.

Il tuo `APP_TOKEN` non cambia. Sul tuo telefono le voci Revolut automatico e Interactive Brokers restano in **Altro** come prima.

## Sicurezza, in breve

- **Cifratura sul telefono.** La copia è compressa e cifrata con AES-GCM a 256 bit prima di partire. La chiave deriva dal codice di recupero (HKDF-SHA256) e non lascia mai il telefono.
- **Cosa vede chi gestisce il servizio.** Un identificativo, la data, la dimensione e dati illeggibili. Non può aprire le copie, nemmeno volendo. Le richieste passano da Cloudflare, che vede l'indirizzo IP.
- **Chiave di scrittura.** Anche lei deriva dal codice: il servizio ne tiene solo l'impronta (SHA-256). Senza il codice nessuno può leggere, sovrascrivere o cancellare una copia.
- **Copia precedente.** Se la copia nuova è molto più piccola, o quella vecchia ha più di 7 giorni, la vecchia resta da parte: "Ritrova i miei dati" la propone come **copia precedente**.
- **Scadenza.** Copie e famiglie non aggiornate per 400 giorni si cancellano da sole.
- **Abusi.** Il servizio risponde solo all'indirizzo dell'app (`ALLOWED_ORIGIN`), accetta solo dati cifrati, al massimo 5 MB per copia, e limita le richieste per indirizzo IP (per esempio al massimo 10 copie o famiglie nuove all'ora).
- **Codice perso = copia persa.** È il prezzo della cifratura vera: per questo l'app insiste perché il codice venga salvato.

## Limiti del piano gratuito di Cloudflare

| Risorsa (Workers KV) | Gratis al giorno | Uso tipico |
|---|---|---|
| Scritture | 1.000 | 1 copia al giorno per persona, più le modifiche della famiglia |
| Letture | 100.000 | poche decine per persona |
| Spazio | 1 GB in totale | circa 0,2-0,5 MB per persona |

Bastano per qualche decina di persone. Oltre, il piano Workers Paid costa 5 dollari al mese.
Se un giorno si superano le scritture gratuite, le copie di quel giorno non partono e riprovano il giorno dopo: nessun dato si perde.

## Domande frequenti

**Il Worker di Marco si chiama `myfinances-bridge`: va bene?** Sì: il nome su Cloudflare non conta, l'app usa l'indirizzo scritto in `servizio.json`.

**E se un giorno sposto il servizio?** Cambi `servizio.json`, ricostruisci e pubblichi. I telefoni seguono l'indirizzo dell'app, a meno che qualcuno non ne abbia scritto uno diverso in Impostazioni avanzate.

**Un utente può usare un servizio suo?** Sì: in **Impostazioni avanzate** scrive l'indirizzo del suo Worker (con lo stesso `ponte/worker.js`).
