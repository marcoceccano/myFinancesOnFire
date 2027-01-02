/* Prova della copia di sicurezza (1.11): il percorso di chi non sa nulla di servizi e chiavi.
   Telefono nuovo con il servizio gia' scritto nell'app -> configurazione -> copia automatica cifrata -> codice messo al sicuro
   -> il telefono si azzera -> "Ritrova i miei dati" con il codice -> tutto torna, famiglia compresa.
   App vera, servizio vero (ponte/worker.js) con spazio KV simulato, nessuna rete.
   Uso: node tests/copia.js docs/index.html [backup.json] */
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
const [, , htmlPath, backupPath] = process.argv;
let fails = 0; const ok = (c, m) => { console.log((c ? "OK   " : "FAIL ") + m); if (!c) fails++; };
const wait = ms => new Promise(r => setTimeout(r, ms || 60));
(async () => {
  const worker = (await import(require("url").pathToFileURL(path.resolve(__dirname, "../ponte/worker.js")).href)).default;
  const ORIGIN = "https://utente.github.io", APP = ORIGIN + "/myFinancesOnFire/", SERVICE = "https://myfinances-ponte.utente.workers.dev";
  const kv = new Map(), log = [];
  const KV = { get: async (k, t) => kv.has(k) ? (t === "json" ? JSON.parse(kv.get(k)) : kv.get(k)) : null, put: async (k, v) => { kv.set(k, v); }, delete: async k => { kv.delete(k); } };
  /* servizio per tutti: niente Enable Banking, niente APP_TOKEN */
  const env = { ALLOWED_ORIGIN: ORIGIN, FAMIGLIA: KV };
  const backups = () => [...kv.keys()].filter(k => /^bk:[0-9a-f]{64}$/.test(k));
  global.fetch = async url => { throw new Error("rete non disponibile nei test: " + url); };
  const html = fs.readFileSync(htmlPath, "utf8");
  /* l'indirizzo del servizio scritto nell'app, come lo mette build.py da servizio.json */
  const js0 = html.split("<script>")[1].split("</script>")[0];
  if (!js0.includes('T.SERVICE_URL = "";') && !js0.includes("T.SERVICE_URL = \"https://")) throw new Error("indirizzo del servizio non trovato nel build");
  /* l'app pubblicata usa proprio l'indirizzo di servizio.json (https:// aggiunto, niente barra finale); nel resto del test lo sostituisce uno finto */
  let sj = ""; try { sj = String(JSON.parse(fs.readFileSync(path.join(__dirname, "..", "servizio.json"), "utf8")).url || "").trim(); } catch (e) { }
  const want = sj ? (/^[a-z][a-z0-9+.-]*:\/\//i.test(sj) ? sj : "https://" + sj).replace(/\/+$/, "") : "";
  ok(js0.includes("T.SERVICE_URL = " + JSON.stringify(want) + ";"), "l'app pubblicata usa l'indirizzo del servizio scritto in servizio.json" + (want ? " (" + want + ")" : " (vuoto)"));
  const js = js0.replace(/T\.SERVICE_URL = "[^"]*";/, "T.SERVICE_URL = " + JSON.stringify(SERVICE) + ";");

  function phone(label, opt) {
    opt = opt || {};
    delete require.cache[require.resolve("./dom-stub.js")];
    const stub = require("./dom-stub.js");
    const loc = { protocol: "https:", hostname: "utente.github.io", origin: ORIGIN, pathname: "/myFinancesOnFire/", search: "", hash: opt.hash || "", href: APP + (opt.hash || "") };
    const store = opt.store || {}, P = { label, stub, loc, saved: [], shared: [] };
    const pfetch = async (url, o) => {
      o = o || {};
      log.push({ who: label, url: String(url), body: o.body ? JSON.parse(o.body) : null, auth: !!(o.headers && o.headers.Authorization) });
      if (!String(url).startsWith(SERVICE)) throw new Error("rete non disponibile nei test: " + url);
      return worker.fetch(new Request(String(url), Object.assign({}, o, { headers: Object.assign({ Origin: ORIGIN }, o.headers || {}) })), env);
    };
    class PasswordCredential { constructor(d) { Object.assign(this, d); } }
    const ctx = { console, setTimeout, clearTimeout, setInterval, clearInterval, TextEncoder, TextDecoder, URL, URLSearchParams, Blob, Response, Request, Headers,
      crypto: globalThis.crypto, CompressionStream, DecompressionStream, atob, btoa, structuredClone, queueMicrotask, fetch: pfetch,
      document: stub.document, location: loc, history: { length: 1, pushState() { }, replaceState(a, b, url) { if (url !== undefined) { loc.hash = ""; loc.search = ""; } }, back() { } },
      navigator: { storage: {}, languages: ["it-CH", "it"], clipboard: { writeText: async t => { P.clip = t; } },
        credentials: opt.google ? { store: async c => { opt.google.push(c); }, get: async () => opt.google.length ? opt.google[opt.google.length - 1] : null } : undefined,
        share: async d => { P.shared.push(d); } },
      localStorage: { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } },
      scrollTo() { }, addEventListener() { } };
    if (opt.google) ctx.PasswordCredential = PasswordCredential;
    ctx.window = ctx; ctx.globalThis = ctx; ctx.self = ctx;
    vm.createContext(ctx);
    stub.buildShell(html);
    vm.runInContext(js, ctx);
    P.T = ctx.T; P.A = ctx.T.A; P.store = store; P.ctx = ctx;
    P.$ = id => stub.document.getElementById(id);
    P.txt = el => el.textContent.replace(/\s+/g, " ").trim();
    P.view = () => P.txt(P.$("view"));
    P.sheet = () => P.$("sheet").hidden ? "" : P.txt(P.$("sheetBody"));
    P.btn = l => P.stub.document.body.querySelectorAll("button").find(b => P.txt(b).includes(l));
    P.sbtn = l => P.$("sheetBody").querySelectorAll("button").find(b => P.txt(b) === l);
    P.tap = async (l, ms) => { const b = P.btn(l); if (!b) throw new Error(label + ": bottone non trovato: " + l + " in " + P.view().slice(0, 160)); b.click(); await wait(ms || 80); };
    P.stap = async (l, ms) => { const b = P.sbtn(l); if (!b) throw new Error(label + ": bottone del foglio non trovato: " + l + " in " + P.sheet().slice(0, 160)); b.click(); await wait(ms || 80); };
    P.input = aria => P.stub.document.body.querySelectorAll("input").find(i => (i.attributes["aria-label"] || "") === aria);
    P.li = t => P.$("view").querySelectorAll("div.li.tap").find(x => P.txt(x).startsWith(t));
    return P;
  }

  /* --- 1. il telefono del papa': nessuna configurazione tecnica --- */
  const google = [];
  const A = phone("papa", { google }); await wait(300);
  ok(/Benvenuto/.test(A.view()) && /Ritrova i miei dati/.test(A.view()) && /Ho un backup su file/.test(A.view()) && /copia di sicurezza cifrata che solo tu puoi aprire/.test(A.view()), "primo avvio: Configura, Ritrova i miei dati e backup su file, nessuna parola tecnica");
  ok(!/ponte|Cloudflare|APP_TOKEN|Worker/i.test(A.view()), "primo avvio: niente ponte, Cloudflare o codici da impostare");
  await A.tap("Configura in 3 minuti");
  const inc = A.stub.document.body.querySelectorAll("input").find(i => (i.attributes["aria-label"] || "").startsWith("Reddito")); inc.value = "6200"; inc.dispatch("input");
  await A.tap("Avanti"); await A.tap("Avanti"); await A.tap("Avanti");
  await A.tap("Lo faccio dopo", 400);
  let S = A.A.S;
  ok(S.profile.onboarded && S.cloud && /^[0-9A-Z]{4}(-[0-9A-Z]{4}){5}$/.test(S.cloud.code) && !S.cloud.saved, "configurazione finita: codice di recupero creato sul telefono");
  ok(/Proteggi i tuoi dati/.test(A.view()) && /Salva il codice di recupero/.test(A.view()), "Home: per prima cosa ricorda di mettere al sicuro il codice");
  /* un estratto conto */
  const csv = "Data;Descrizione;Addebito;Accredito\n01.12.2026;Migros Bellinzona;84,20;\n03.12.2026;Farmacia Amavita;23,50;\n05.12.2026;Ristorante Al Portico;96,00;\n";
  await A.A.importFile({ name: "conto.csv", buf: new TextEncoder().encode(csv).buffer }); await wait(200);
  await A.stap("Continua", 300); await A.stap("Importa 3", 300);
  ok(S.txs.length === 3, "estratto importato: 3 movimenti");
  /* copia automatica (qui senza aspettare il timer) */
  await A.A.cloudAuto(true); await wait(50);
  ok(backups().length === 1 && S.cloud.lastAt && !S.cloud.lastError, "copia automatica fatta dopo l'import");
  const blob = kv.get(backups()[0]);
  ok(!/Migros|Farmacia|Portico|6200/.test(blob) && /"data":"v1\.g\./.test(blob), "nel servizio solo dati cifrati: nessun esercente o importo leggibile");
  ok(log.filter(x => /\/v1\/backup/.test(x.url)).every(x => !x.auth), "copia senza codice di accesso (funzione per tutti)");
  /* subito dopo non rifa' la copia; con i dati uguali non rimanda nulla */
  const puts0 = log.filter(x => x.body && x.body.op === "put").length;
  await A.A.cloudAuto(); await A.A.cloudAuto(true);
  ok(log.filter(x => x.body && x.body.op === "put").length === puts0, "una copia al giorno: niente richieste inutili");
  S.cloud.lastAt = new Date(Date.now() - 25 * 3600e3).toISOString(); S.cloud.lastTry = S.cloud.lastAt;
  await A.A.cloudAuto();
  ok(log.filter(x => x.body && x.body.op === "put").length === puts0 && S.cloud.checked, "il giorno dopo, dati uguali: controllata senza rimandarla");
  /* Altro: niente funzioni personali, la copia di sicurezza in cima */
  A.A.go("altro"); await wait(60);
  ok(/Copia di sicurezza/.test(A.view()) && /Salva il codice/.test(A.view()) && !/Collegamento automatico Revolut/.test(A.view()) && !/Interactive Brokers/.test(A.view()), "Altro: copia di sicurezza, nessuna voce per Revolut automatico o Interactive Brokers");
  /* il codice al sicuro: Google Password Manager */
  A.A.go("altro", "copia"); await wait(60);
  ok(A.view().includes(S.cloud.code) && /Attiva/.test(A.view()) && /Salva in Google Password Manager/.test(A.view()) && /Invia a me stesso/.test(A.view()), "schermata Copia di sicurezza: stato, codice e modi per salvarlo");
  await A.tap("Salva in Google Password Manager");
  ok(/Il codice e' stato salvato/.test(A.sheet()), "dopo Google chiede conferma (il messaggio di Chrome potrebbe essere stato chiuso)");
  await A.stap("Si', e' salvato", 120);
  ok(google.length === 1 && google[0].password === S.cloud.code && S.cloud.saved && S.cloud.savedHow === "manager", "codice salvato come password del sito nell'account Google");
  A.A.go("home"); await wait(400);
  ok(!/Proteggi i tuoi dati/.test(A.view()), "Home: il promemoria sparisce quando il codice e' al sicuro");
  /* invio a se stesso */
  A.A.go("altro", "copia"); await wait(60); await A.tap("Invia a me stesso");
  ok(A.shared.length === 1 && A.shared[0].text.includes(S.cloud.code), "Invia a me stesso: il codice va nel foglio di condivisione del telefono");
  const code = S.cloud.code, n0 = S.txs.length, cats0 = JSON.stringify(S.categories.map(c => c.budget));
  S.categories[0].budget = 777; A.A.changed(); await wait(300);
  await A.tap("Fai una copia adesso", 300);
  ok(/Copia di sicurezza fatta/.test(A.txt(A.$("toast"))) && JSON.parse(kv.get(backups()[0])).at === S.cloud.lastAt, "Fai una copia adesso: copia aggiornata subito");

  /* --- 2. il telefono si azzera (dati del sito cancellati): stesso telefono, archivio vuoto --- */
  const B = phone("papa-dopo", { google }); await wait(300);
  ok(/Benvenuto/.test(B.view()) && !B.A.S.profile.onboarded, "dopo l'azzeramento: di nuovo la schermata di benvenuto");
  await B.tap("Ritrova i miei dati");
  ok(/Ritrova i tuoi dati/.test(B.sheet()) && B.input("Codice di recupero") && /Usa il codice salvato in Google/.test(B.sheet()), "Ritrova i miei dati: campo per il codice e codice salvato in Google");
  const cin = B.input("Codice di recupero");
  cin.value = code.slice(0, 20); await B.stap("Cerca la copia", 150);
  ok(/non e' completo o c'e' un errore di battitura/.test(B.sheet()), "codice incompleto: avviso prima di cercare");
  cin.value = "X3CH-GJ5Z-PWG0-HP77-68J7-YVFH"; await B.stap("Cerca la copia", 400);
  ok(/Nessuna copia trovata con questo codice/.test(B.sheet()), "codice valido ma di nessuno: nessuna copia");
  cin.value = " " + code.toLowerCase().replace(/-/g, " ").replace(/0/g, "o") + " "; await B.stap("Cerca la copia", 600);
  ok(/Copia trovata/.test(B.sheet()) && B.sheet().includes(n0 + " movimenti dal") && /Salvata oggi alle/.test(B.sheet()), "codice scritto in minuscolo e con spazi: copia trovata, con quanti movimenti e quando");
  await B.stap("Ripristina", 600);
  const R = B.A.S;
  ok(R.profile.onboarded && R.txs.length === n0 && R.profile.incomeMonthly === 6200 && R.categories[0].budget === 777, "ripristino: movimenti, reddito e budget tornano");
  ok(R.cloud.code === code && R.cloud.saved && R.cloud.on && R.cloud.lastAt && !/Proteggi i tuoi dati/.test(B.view()) && /Bentornato/.test(B.txt(B.$("toast"))), "ripristino: stesso codice, copia automatica attiva, nessun promemoria");
  ok(JSON.stringify(R.categories.map(c => c.budget)) !== cats0, "ripristino: c'e' anche la modifica dell'ultima copia");
  const putsB = log.filter(x => x.who === "papa-dopo" && x.body && x.body.op === "put").length;
  await B.A.cloudAuto(true);
  ok(log.filter(x => x.who === "papa-dopo" && x.body && x.body.op === "put").length === putsB, "dopo il ripristino non rimanda la stessa copia");

  /* --- 3. codice dal gestore delle password di Google --- */
  const C = phone("telefono-nuovo", { google }); await wait(300);
  await C.tap("Ritrova i miei dati"); await C.stap("Usa il codice salvato in Google", 700);
  ok(/Copia trovata/.test(C.sheet()), "telefono nuovo: un tocco su Usa il codice salvato in Google e la copia e' trovata");
  await C.stap("Ripristina", 500);
  ok(C.A.S.txs.length === n0 && C.A.S.cloud.code === code, "telefono nuovo: dati ritrovati senza scrivere nulla");

  /* --- 4. famiglia senza nessuna configurazione tecnica, e ripristino dentro la famiglia --- */
  B.A.go("altro", "famiglia"); await wait(60);
  ok(/Crea la famiglia/.test(B.view()) && !/serve il ponte/i.test(B.view()), "Famiglia: si crea senza ponte ne' codice di accesso");
  const nm = B.input("Il tuo nome"); nm.value = "Papa"; nm.dispatch("input");
  await B.tap("Crea la famiglia", 600);
  ok(R.family && R.family.role === "master" && kv.has("fam:" + R.family.id), "famiglia creata sul servizio dell'app");
  const link = B.T.famLink(R, APP), parsed = B.T.famParse(link);
  ok(parsed && !parsed.token && parsed.url === SERVICE, "QR della famiglia senza codice di accesso");
  const M = phone("mamma", { hash: "#" + link.split("#")[1] }); await wait(400);
  ok(/Entra nella famiglia/.test(M.sheet()), "mamma: il QR apre l'ingresso nella famiglia");
  const mn = M.input("Il tuo nome"); mn.value = "Mamma"; mn.dispatch("input");
  await M.stap("Entra nella famiglia", 900);
  ok(M.A.S.family && M.A.S.family.role === "member" && M.A.S.txs.length === n0 && M.A.S.bank.url === "" && !M.A.S.bank.token, "mamma nella famiglia: stessi dati, nessun indirizzo o codice salvato");
  /* il papa' fa la copia, la mamma cambia un budget, il telefono del papa' si azzera */
  await B.A.cloudNow(false); await wait(100);
  M.A.S.categories[1].budget = 555; M.A.changed(); await M.A.famSync(true, true); await wait(200);
  const D = phone("papa-terzo", {}); await wait(300);
  await D.tap("Ritrova i miei dati");
  D.input("Codice di recupero").value = code; await D.stap("Cerca la copia", 700);
  ok(/Con la tua famiglia/.test(D.sheet()), "copia con la famiglia: lo dice prima del ripristino");
  await D.stap("Ripristina", 400);
  for (let i = 0; i < 60 && (D.A._famBusy || !D.A.S.family.lastSync || D.A.S.categories[1].budget !== 555); i++) await wait(100);
  ok(D.A.S.family && D.A.S.family.role === "master" && D.A.S.family.id === R.family.id && !D.A.S.family.gone, "ripristino: di nuovo nella famiglia, come prima");
  ok(D.A.S.categories[1].budget === 555, "ripristino: la modifica fatta dalla mamma dopo la copia arriva con l'allineamento");

  /* --- 5. Ricomincia da zero cancella anche la copia online --- */
  D.A.go("altro"); await wait(60);
  D.li("Ricomincia da zero").dispatch("click"); await wait(80);
  ok(/Cancella anche la copia di sicurezza online/.test(D.sheet()), "Ricomincia da zero: si puo' cancellare anche la copia online");
  await D.stap("Ricomincia", 80); await D.tap("cancella tutto", 900);
  ok(!kv.has("bk:" + (await D.T.cloudKeys(code)).id) && !D.A.S.profile.onboarded, "Ricomincia da zero: copia online cancellata");

  /* --- 6. dati di esempio: nessuna copia --- */
  const E = phone("prova"); await wait(300);
  await E.tap("Prova con dati di esempio", 600);
  const nb = backups().length; await E.A.cloudAuto(true); await E.A.cloudNow(true);
  ok(backups().length === nb && !E.A.cloudReady(E.A.S), "dati di esempio: nessuna copia sul servizio");
  E.A.go("altro", "copia"); await wait(60);
  ok(/Con i dati di esempio la copia automatica e' spenta/.test(E.view()) && /Backup su file/.test(E.view()), "dati di esempio: resta il backup su file");

  /* --- 7. servizio della versione precedente (1.x): chiede il codice di accesso, le funzioni nuove non ci sono --- */
  { const f0 = E.ctx.fetch;
    E.ctx.fetch = async () => new Response(JSON.stringify({ error: "unauthorized" }), { status: 401 });
    const e1 = await E.T.svcCall({ bank: { url: SERVICE, token: "" } }, "/v1/backup", {}, false).catch(e => e);
    E.ctx.fetch = async () => new Response(JSON.stringify({ error: "not_found" }), { status: 404 });
    const e2 = await E.T.svcCall({ bank: { url: SERVICE, token: "t".repeat(40) } }, "/v1/backup", {}, false).catch(e => e);
    E.ctx.fetch = async () => { throw new TypeError("Failed to fetch"); };
    const e3 = await E.T.svcCall({ bank: { url: SERVICE, token: "" } }, "/v1/ping", {}, false).catch(e => e);
    E.ctx.fetch = f0;
    ok(/versione precedente/.test(e1 && e1.message) && /versione precedente/.test(e2 && e2.message), "servizio 1.x: avvisa che chi lo gestisce deve aggiornarlo");
    ok(/non risponde: controlla la connessione/.test(e3 && e3.message), "senza rete: messaggio semplice"); }

  const errs = [A, B, C, D, E, M].reduce((n, P) => n + P.stub.errors.length, 0);
  console.log("errori JS:", errs); [A, B, C, D, E, M].forEach(P => P.stub.errors.slice(0, 2).forEach(e => console.log(P.label, e)));
  if (errs) fails++;
  console.log(fails ? fails + " test falliti" : "Prova della copia di sicurezza superata");
  process.exit(fails ? 1 : 0);
})().catch(e => { console.log("ERRORE " + (e && e.stack || e)); process.exit(1); });
