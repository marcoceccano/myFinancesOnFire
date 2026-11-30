# Storia del progetto

## Prima dell'app (settembre e ottobre 2026)

Marco teneva la pianificazione finanziaria in un file Excel ("Life Planning"), con fogli per stipendio, net worth, spese, auto e consumi di casa. Il lavoro è partito da lì:

- **Dashboard Excel.** Fogli nuovi collegati ai dati grezzi, che restano modificabili mese per mese:
  - progressione FIRE;
  - stipendio e peso delle tasse negli anni;
  - spese;
  - portafoglio con torte;
  - in seguito, il vesting delle azioni del datore di lavoro.
- **Simulatore "Monte Carlo FIRE.html".** Pagina singola, arrivata alla versione 15:
  - sequenze storiche ricampionate e guardrail;
  - spesa base e flessibile;
  - riserva di liquidità;
  - acquisto della casa;
  - orizzonte fino ai 100 anni della moglie.

  Il modello del FIRE dell'app viene da qui. Il modello di interfaccia per la schermata FIRE della 1.4 (cursore dell'età, indicatore a zone, 4 riquadri) è questa pagina.
- **Analisi delle spese.** Partita dall'export Revolut (gennaio-ottobre 2026), con la pagina "Dashboard spese 2026.html", i costi fissi letti dal PDF UBS e una proposta di budget: circa 740 CHF a settimana divisi in "cassetti".

Da qui l'idea: un'app sul telefono per il budget di ogni giorno che usi gli stessi dati e lo stesso simulatore.

## Versioni dell'app

| Versione | Data | Cosa |
|---|---|---|
| 1.0 "Traguardo" | 27.10.2026 | PWA da zero, senza dipendenze, dati solo sul telefono (IndexedDB). Contiene: budget settimanale; spese per mese, categoria ed esercente; budget con proposte; FIRE Monte Carlo; import Revolut (xlsx e csv), PDF UBS "Pagamenti registrati" e CSV generico; categorie e regole degli esercenti; configurazione guidata; dati di esempio; funzionamento offline. |
| 1.1 | fine ottobre | Nuovo nome **myFinances on FIRE** e nuova icona. Riprende i dati e i backup del vecchio nome ("traguardo"). |
| 1.2 | entro il 03.11 | **Revolut automatico**: Enable Banking (open banking, sola lettura) con un **ponte** personale su Cloudflare Workers. |
| 1.3 | 03.11 | **Inglese e tedesco**: dizionario con chiave il testo italiano; pagine privacy e termini in 3 lingue. |
| 1.3.1 | 03.11 | Correzione: sul telefono la tastiera si chiudeva da sola nei campi di testo (vedi trappole). |
| 1.4 | 04.11 | **Home** con la settimana giorno per giorno e il pannello di ogni giorno; le ultime 8 settimane spostate in Spese. **FIRE** come il simulatore HTML: cursore dell'età, indicatore a 5 zone, 4 riquadri, grafici da toccare. Soglia al 90%. **Stile Bosco** scelto tra 4 proposte, con il carattere Rubik incluso, il tema scuro e l'icona nuova. |
| 1.5 | 04.11 | **Famiglia**: QR, copia cifrata AES-GCM nel ponte (Workers KV), unione a tre vie, ruoli (FIRE e reddito li gestisce chi crea la famiglia). **Ricomincia da zero** al posto di "Cancella tutti i dati". Ponte 1.1.0. |
| 1.6 | 04.11 | Home: cifra a cui dovresti essere oggi e differenza (verde o rossa). **Spese**: periodo in testa (da inizio anno, da inizio mese, mese precedente, personalizzato), costi fissi sì o no, grafico che passa da giorni a settimane a mesi, dettagli dal basso su tutto. Tolti il grafico delle ultime 8 settimane e quello dei giorni della settimana. Correzione del salto in cima a ogni tocco. |
| 1.7 | 06.11 | **Interactive Brokers**: report Flex dal ponte (ponte 1.2.0). Riquadro in Home, schermata Portafoglio (valore, ripartizione a torta, posizioni, dividendi). Il patrimonio del FIRE si aggiorna da solo ("altri investimenti" più Interactive Brokers). |
| 1.8 | 06.11 | Il **portafoglio** è dentro la voce FIRE (selettore Simulatore / Portafoglio). Grafico **Valore / Rendimento %** con gli orizzonti 1G, 1S, 1M, 3M, 6M, da inizio anno, 1A e tutto. Rendimento **TWR**: versamenti e prelievi esclusi. |
| Passaggio a Copilot | 09.11 | Pacchetto con le istruzioni per GitHub Copilot, questa cartella di conoscenza, `tests/tutti.js`, `package.json` (solo comandi) e test che passano anche senza dati personali. Nessuna modifica all'app (sempre 1.8.0). |
| 1.9 | 09.11 | Grafico del portafoglio come **linea semplice** (verde o rossa) e date del report Flex lette in tutti i formati (anche giorno/mese europeo); storico salvato ripulito; riga "Storico: N giorni" sotto il grafico. **Lingua e tema** in cima ad Altro: lingua al volo, tema Automatico / Chiaro / Scuro (solo per quel telefono). "Verifica il ponte" mostra la versione. Costi fissi "Affitto casa ..." rinominati "Affitto". Test anche su Windows; `npm run test:personale`. |
| 1.9.1 | 09.11 | **Grafico del portafoglio a denti di sega**: lo storico salvato dalla 1.8 aveva giorno e mese scambiati (report Flex con date giorno/mese). Ora i dati del portafoglio hanno un **sigillo** (`T.pfSeal`): quelli vecchi senza sigillo si tolgono all'avvio e lo storico si riscarica subito dal report; in famiglia una copia senza sigillo non si unisce più. Nel periodo del report valgono solo i dati del report (niente dividendi o versamenti doppi). **Pulsanti dei periodi** in una barra sola che sta sempre nel telefono, con **YTD** al posto di "Da inizio anno". |
| 1.9.2 | 15.11 | **Cambio valuta**: in Altro il campo dice "Quanti CHF vale 1 EUR" con un esempio (250 EUR = ... CHF) e un avviso con "Correggi" se il cambio sembra scritto al contrario. I movimenti convertiti con il cambio dell'app ricordano il cambio usato (`fxr`) e si ricalcolano quando lo correggi (`T.fxReapply`, anche all'avvio); i movimenti con l'importo convertito dalla banca non si toccano. Nel dettaglio del movimento si vede il cambio. **Home, riquadro del mese** (proposta D): previsione di fine mese in grande con etichetta "Sopra il budget" o "In linea", barra con 1, ultimo giorno e giorno di oggi sotto la tacca, speso finora rispetto al ritmo di oggi. La previsione usa la media degli ultimi 7 giorni senza vacanza per i giorni che restano (`T.monthProjection`). |
| 1.10.0 | 30.11 | **Le spese sono spese**: niente piu' periodi di vacanza, budget vacanze annuo e spese "a righe"; tutto conta nel tetto e nelle medie (`meta.v110`: il budget vacanze fatto a mano passa alla categoria dei viaggi, un punto di partenza si ricalcola). **Home**: nel giorno per giorno un selettore Settimana / Mese; il mese mostra tutti i giorni (fine settimana in grigio, numeri ogni 5 giorni e oggi), con frecce per i mesi e media al giorno; la scelta resta sul telefono (`localStorage`). **Budget**: niente cursori e niente "Su misura" (restano Attuale, Realistico, Ambizioso); al loro posto "Spese di tutti i giorni: budget e speso", un mese alla volta (di base l'ultimo finito), con le caselle degli ultimi 6 mesi verdi o rosse e la tacca del budget per ogni voce (`T.monthVsBudget`). **Portafoglio**: in Ripartizione due viste nuove che guardano dentro gli ETF, **Correlazione** (peso vero di ogni azienda, titolo piu' quote negli ETF, sotto l'1% in Altre azioni) e **Distribuzione** (settori e industrie GICS), con le composizioni degli ETF salvate nell'app (`16-lookthrough.js`, `T.pfLook`). Quattro proposte per la nuova icona. |
| 1.10.1 | 30.11 | **Icona nuova** A "Fiamma che sale" scelta da Marco tra quattro proposte: fiamma calda con una freccia che sale, su verde bosco. PNG 192 e 512 con gli angoli arrotondati (raggio 22/96 come prima), maskable con il simbolo all'80% dentro la zona sicura, apple-touch opaca; lo stesso disegno nel logo della schermata di benvenuto (`A.logo`). Sorgenti SVG in `strumenti/icona`; i file hanno nomi nuovi (`fiamma-*.png`) perche' Chrome riconosce un'icona cambiata solo dall'indirizzo. La vista **Correlazione** si chiama **Esposizione reale** (EN True exposure, DE Echtes Exposure); l'id interno resta `corr`. |

## Come lavoravamo

- Ogni versione era uno zip con il nome della versione, per esempio "myFinances on FIRE v1.8.zip". Dentro c'erano la cartella del progetto e, a parte, il backup personale di Marco.
- Marco aggiornava GitHub dal sito, trascinando il contenuto della cartella `docs`, e Cloudflare incollando `ponte/worker.js` nell'editor.
- Con VS Code e git il flusso diventa: commit, push su `main`, e GitHub Pages pubblica `docs/`. Il ponte va ancora incollato a mano in Cloudflare (oppure si passa a `wrangler deploy`, vedi il backlog).
