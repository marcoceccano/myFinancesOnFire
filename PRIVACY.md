# myFinances on FIRE: informativa sulla privacy

myFinances on FIRE non vende dati personali e non usa pubblicita' o statistiche d'uso. Non ci sono account.

- Movimenti, budget, categorie e parametri restano nella memoria locale del dispositivo.
- I file degli estratti conto vengono letti sul dispositivo e non vengono caricati da nessuna parte.
- Copia di sicurezza automatica (dalla 1.11): una volta al giorno l'app cifra sul telefono una copia di tutti i dati (AES-GCM 256, chiave derivata dal codice di recupero) e la manda al servizio myFinances (un Cloudflare Worker gestito da chi pubblica l'app). Il servizio tiene solo la copia cifrata, un identificativo e l'impronta di una chiave di scrittura: non conosce il codice e non puo' leggere i dati. La copia scade se non viene rinnovata per 400 giorni.
- Il backup su file e' un file creato dall'utente e salvato dove preferisce.
- Famiglia (facoltativa): una copia dei dati passa dal servizio myFinances, cifrata sul telefono (AES-GCM 256). La chiave e' solo nei telefoni della famiglia; sciogliendo la famiglia la copia viene cancellata.
- Funzioni personali di chi gestisce il servizio (facoltative, con codice di accesso): Revolut automatico tramite Enable Banking e report Flex di Interactive Brokers, in sola lettura; movimenti e report passano dal servizio senza esservi salvati.
- La connessione serve per scaricare l'app, per la copia di sicurezza e, se usate, per famiglia e funzioni personali; dopo la prima apertura l'app funziona anche offline.
- Per cancellare tutto: Altro, poi Ricomincia da zero (anche la copia online), oppure Altro, Copia di sicurezza, Cancella la copia online.

Le stime FIRE si basano su rendimenti storici e sui dati inseriti. Non sono consulenza finanziaria, fiscale o previdenziale.

La stessa informativa, pubblicata con l'app, e' in `docs/privacy.html`.
