/* Test di fumo: esegue l'app costruita in Node, attraversa tutte le schermate e i flussi principali.
   Uso: node tests/smoke.js app/index.html [estratto-revolut.xlsx] [pagamenti-ubs.pdf] */
"use strict";
const fs = require("fs"), path = require("path");
const stub = require("./dom-stub.js");
const [, , htmlPath, revPath, ubsPath] = process.argv;
const html = fs.readFileSync(htmlPath, "utf8");
const js = html.split("<script>")[1].split("</script>")[0].replace(/T\.SERVICE_URL = "[^"]*";/, 'T.SERVICE_URL = "";') /* i test non usano mai il servizio vero di servizio.json */;
global.document = stub.document; global.window = global; global.location = { protocol: "file:", hostname: "" };
global.history = { length: 1, pushState() { }, replaceState() { }, back() { } };
global.scrollTo = () => { }; global.addEventListener = () => { };
Object.defineProperty(global, "navigator", { value: { storage: {}, languages: ["it-CH", "it"] }, configurable: true });
global.URL.createObjectURL = () => "blob:x"; global.URL.revokeObjectURL = () => { };
const store = {}; global.localStorage = { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } };
stub.buildShell(html);
let downloads = [];
const origCreate = stub.document.createElement;
stub.document.createElement = t => { const e = origCreate(t); if (t === "a") e.click = () => downloads.push(e.download); return e; };
let nextFile = null; global.__filePicked = inp => { const f = nextFile; nextFile = null; inp.files = f ? [{ name: f.name, arrayBuffer: async () => f.buf }] : []; inp.dispatch("change"); };
const wait = ms => new Promise(r => setTimeout(r, ms || 60));
const $ = id => stub.document.getElementById(id);
const txt = el => el.textContent.replace(/\s+/g, " ").trim();
const btn = (root, label) => root.querySelectorAll("button").find(b => txt(b).includes(label));
const tap = async (root, label) => { const b = btn(root, label); if (!b) throw new Error("bottone non trovato: " + label + " in " + txt(root).slice(0, 200)); b.click(); await wait(); };
const tapLi = async (root, label) => { const it = root.querySelectorAll("div.li.tap").find(x => txt(x).startsWith(label)); if (!it) throw new Error("voce non trovata: " + label); it.dispatch("click"); await wait(); };
const tab = async t => { $("tabs").children.find(b => b.dataset.tab === t).click(); await wait(400); };
const fileBuf = p => { const b = fs.readFileSync(p); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
const check = (cond, msg) => { console.log((cond ? "OK   " : "FAIL ") + msg); if (!cond) process.exitCode = 1; };
/* 1.12: dito che scorre su un elemento (dx verso destra se positivo, dy verso il basso) */
const swipe = async (el, dx, dy) => { dy = dy || 0; const p = (x, y) => [{ clientX: x, clientY: y }];
  el.dispatch("touchstart", { touches: p(200, 300) }); el.dispatch("touchmove", { touches: p(200 + dx / 3, 300 + dy / 3) }); el.dispatch("touchmove", { touches: p(200 + dx, 300 + dy) });
  el.dispatch("touchend", { touches: [], changedTouches: p(200 + dx, 300 + dy) }); await wait(150); };

(async () => {
  eval(js);
  await wait(200);
  check(txt($("view")).includes("Benvenuto"), "primo avvio: schermata di benvenuto");
  { const logo = $("view").querySelectorAll("svg").find(s => s.attributes.class === "logo");
    check(!!logo && logo.querySelectorAll("stop").length === 7 && logo.querySelectorAll("path").length === 3 && logo.querySelectorAll("rect").length === 1, "primo avvio: logo con l'icona nuova (fiamma che sale)"); }
  /* configurazione guidata */
  await tap($("view"), "Configura");
  const inc = $("view").querySelectorAll("input").find(i => i.attributes["aria-label"] && i.attributes["aria-label"].startsWith("Reddito"));
  inc.value = "9000"; inc.dispatch("input");
  await tap($("view"), "Avanti");
  const rent = $("view").querySelectorAll("input")[0]; rent.value = "2000"; rent.dispatch("input");
  await tap($("view"), "Avanti");
  const by = $("view").querySelectorAll("input")[0]; by.value = "1988"; by.dispatch("input");
  const inv = $("view").querySelectorAll("input")[1]; inv.value = "150000"; inv.dispatch("input");
  await tap($("view"), "Avanti");
  check(txt($("view")).includes("Primo estratto"), "configurazione: passo import");
  await tap($("view"), "Lo faccio dopo");
  await wait(300);
  check(T.A.S.profile.onboarded && T.A.S.profile.incomeMonthly === 9000 && T.A.S.fixed[0].amount === 2000 && T.A.S.fire.birthYear === 1988, "configurazione salvata nello stato");
  check(txt($("view")).includes("Importa un estratto conto"), "home vuota invita a importare");
  /* dati di esempio */
  await tab("altro");
  await tapLi($("view"), "Prova con dati di esempio"); await wait(); if (!$("sheet").hidden) await tap($("sheetBody"), "Carica"); await wait(600);
  check(T.A.S.profile.demo && T.A.S.txs.length > 200, "dati di esempio caricati: " + T.A.S.txs.length + " movimenti");
  await wait(800);
  for (const t of ["home", "spese", "budget", "fire", "altro"]) { await tab(t); await wait(900); check(txt($("view")).length > 100, "schermata " + t + " disegnata (" + txt($("view")).length + " caratteri)"); }
  await tab("home"); await wait(900);
  { const v = txt($("view"));
    { const mc = txt($("monthCard")), sc = $("monthCard").querySelectorAll(".mscale span").map(x => x.textContent);
      check(/(Al ritmo degli ultimi 7 giorni, a fine mese spendi[\d'’.,]+ CHF|Spese di tutti i giorni del mese)/.test(mc) && /[\d'’.,]+ CHF (oltre|sotto) il budget di [\d'’.,]+ CHF/.test(mc) && /(Sopra il budget|In linea)/.test(mc) && !/tacca/.test(v), "home: previsione a fine mese, budget ed etichetta (" + mc.slice(0, 90) + ")");
      check(sc.includes(String(+T.today().slice(8))) && (sc.includes("1") || +T.today().slice(8) <= 3), "home: barra del mese con 1, ultimo giorno e giorno di oggi (" + sc.join(" ") + ")");
      check(/Speso finora [\d'’.,]+ CHF, [\d'’.,]+ CHF in (piu'|meno) del ritmo di oggi/.test(mc) || /Spese di tutti i giorni del mese/.test(mc), "home: speso finora rispetto al ritmo di oggi"); }
    check(/Portafoglio/.test(txt($("pfCard"))), "home: riquadro del portafoglio (dati di esempio)");
    check(/Budget settimanale/.test(v) && /giorno per giorno/i.test(v) && /del numero FIRE/.test(v) && !/Ultime 8 settimane/.test(v), "home: settimana, giorno per giorno e FIRE"); }
  { const hits = $("dayCard").querySelectorAll("rect.hit");
    check(hits.length >= 1, "home: giorni toccabili (" + hits.length + ")");
    hits[hits.length - 1].dispatch("click"); await wait();
    const sb = txt($("sheetBody"));
    check(!$("sheet").hidden && /Movimenti/.test(sb) && /tetto di/.test(sb), "home: pannello del giorno (" + sb.slice(0, 60) + ")");
    const row = $("sheetBody").querySelectorAll("div.li.tap")[0];
    if (row) { row.dispatch("click"); await wait(); check(txt($("sheetBody")).includes("Modifica movimento") && !/Vacanza/.test(txt($("sheetBody"))), "home: dal giorno si modifica un movimento (senza la scelta vacanza)"); }
    T.closeSheet(); }
  /* 1.12: scorrendo di lato si cambia settimana, sia sul Budget settimanale sia sul Giorno per giorno */
  { const S = T.A.S, cov = T.coverage(S), thisWeek = T.weekStart(T.today());
    const ws0 = T.A.ui.week || (S.txs.some(t => t.flow === "spesa" && t.d >= thisWeek) ? thisWeek : T.weekStart(cov.to)), w1 = T.addDays(ws0, -7);
    const shows = (el, ws) => txt(el).includes(T.fmt.dateShort(ws) + " - " + T.fmt.dateShort(T.addDays(ws, 6)));
    check($("weekCard").classList.contains("swipe") && $("dayCard").classList.contains("swipe") && shows($("weekCard"), ws0), "home 1.12: settimana e giorno per giorno si scorrono di lato");
    await swipe($("weekCard"), 120);
    check(T.A.ui.week === w1 && shows($("weekCard"), w1) && shows($("dayCard"), w1) && $("weekCard").classList.contains("slide-prev") && $("dayCard").classList.contains("slide-prev"), "home 1.12: verso destra la settimana precedente (" + w1 + "), in tutti e due i riquadri");
    await swipe($("dayCard"), -120);
    check(T.A.ui.week === ws0 && shows($("weekCard"), ws0) && shows($("dayCard"), ws0) && $("dayCard").classList.contains("slide-next"), "home 1.12: verso sinistra sul giorno per giorno la settimana successiva");
    await swipe($("weekCard"), 25, -160); await swipe($("dayCard"), -20); await swipe($("weekCard"), 8, 4);
    check(T.A.ui.week === ws0 && $("weekCard").style.transform === "", "home 1.12: scorrere in verticale o di poco non cambia settimana");
    T.A.ui.week = thisWeek; T.A.render(); await wait(100);
    const cur = $("weekCard"); await swipe(cur, -150);
    check(T.A.ui.week === thisWeek && $("weekCard") === cur && cur.style.transform === "" && !cur.classList.contains("dragging"), "home 1.12: oltre questa settimana non si va, il riquadro torna al suo posto");
    $("weekCard").querySelectorAll("button")[0].click(); await wait(100);
    check(T.A.ui.week === T.addDays(thisWeek, -7) && $("weekCard").classList.contains("slide-prev"), "home 1.12: anche la freccia fa entrare la settimana dal lato giusto");
    T.A.render(); await wait(50);
    check(!$("weekCard").classList.contains("slide-prev"), "home 1.12: l'entrata laterale solo una volta, non a ogni aggiornamento");
    T.A.ui.week = null; T.A.render(); await wait(100); }
  /* 1.10: vista del mese intero, giorno per giorno */
  { await tap($("dayView"), "Mese"); await wait(200);
    const dc = $("dayCard"), hits = dc.querySelectorAll("rect.hit"), nav = txt(dc.querySelector("#monthNav"));
    const mk = T.A.ui.dayMonth || (T.A.S.txs.some(t => t.flow === "spesa" && t.d.slice(0, 7) === T.today().slice(0, 7)) ? T.today().slice(0, 7) : T.coverage(T.A.S).to.slice(0, 7));
    check(T.A.dayView() === "mese" && hits.length >= 1 && hits.length <= 31 && nav.includes(T.fmt.month(mk)) && /Media [\d'’.,]+ CHF al giorno su \d+ giorni/.test(txt(dc)) && dc.querySelectorAll("rect.we").length >= 8, "home: vista mese con tutti i giorni (" + hits.length + " giorni toccabili, " + nav + ")");
    check(localStorage.getItem("myfinances-on-fire:dayView") === "mese", "home: la vista scelta resta salvata");
    hits[0].dispatch("click"); await wait();
    check(!$("sheet").hidden && /tetto di/.test(txt($("sheetBody"))), "home: dal mese si apre il pannello del giorno"); T.closeSheet();
    dc.querySelector("#monthNav").querySelectorAll("button")[0].click(); await wait(200);
    check(txt($("dayCard").querySelector("#monthNav")).includes(T.fmt.month(T.addMonths(mk, -1))) && $("dayCard").querySelectorAll("rect.hit").length >= 28, "home: mese precedente, tutti i giorni");
    /* 1.12: nella vista Mese lo scorrimento sul giorno per giorno cambia mese, quello sulla settimana cambia settimana */
    await swipe($("dayCard"), -120);
    check(T.A.ui.dayMonth === mk && txt($("dayCard").querySelector("#monthNav")).includes(T.fmt.month(mk)) && $("dayCard").classList.contains("slide-next") && !$("weekCard").classList.contains("slide-next"), "home 1.12: vista Mese, verso sinistra il mese successivo (" + mk + ")");
    await swipe($("dayCard"), 120);
    check(T.A.ui.dayMonth === T.addMonths(mk, -1) && $("dayCard").classList.contains("slide-prev"), "home 1.12: vista Mese, verso destra il mese precedente");
    T.A.ui.dayMonth = T.today().slice(0, 7); T.A.render(); await wait(100);
    { const m0 = T.A.ui.dayMonth; await swipe($("dayCard"), -150);
      check(T.A.ui.dayMonth === m0 && $("dayCard").style.transform === "", "home 1.12: vista Mese, oltre questo mese non si va"); }
    { const wb = T.A.ui.week; await swipe($("weekCard"), 120);
      check(T.A.dayView() === "mese" && T.A.ui.week && T.A.ui.week !== wb && $("weekCard").classList.contains("slide-prev") && !$("dayCard").classList.contains("slide-prev"), "home 1.12: vista Mese, il riquadro della settimana scorre per conto suo");
      T.A.ui.week = null; T.A.ui.dayMonth = null; T.A.render(); await wait(100); }
    await tap($("dayView"), "Settimana"); await wait(200);
    check(T.A.dayView() === "sett" && $("dayCard").querySelectorAll("rect.hit").length <= 7, "home: ritorno alla settimana"); }
  $("fireCard").dispatch("click"); await wait(900);
  check(T.A.view === "fire" && /Probabilita' di riuscita/.test(txt($("view"))), "home: la scheda FIRE apre il simulatore");
  { const v = txt($("view")), F = T.A.S.fire;
    check(/Quando smetto di lavorare/.test(v) && /Prima eta' con almeno il 90%/.test(v) && /Arrivo mediano/.test(v) && /Spesa media in pensione/.test(v) && /Capitale residuo/.test(v), "fire: cursore, indicatore e 4 riquadri");
    const sl = $("retireAge"), a = +sl.attributes.min + 3;
    sl.value = String(a); sl.dispatch("input"); sl.dispatch("change"); await wait(300);
    check(F.retireAge === a && txt($("view")).includes("Ritiro a " + a + " anni") && txt($("retireCard")).includes("Torna all'eta' stimata"), "fire: il cursore cambia l'eta' (" + a + ")");
    await tap($("retireCard"), "Torna all'eta' stimata"); await wait(300);
    check(F.retireAge == null && /E' l'eta' stimata/.test(txt($("retireCard"))), "fire: ritorno all'eta' stimata");
    $("probCard").querySelector("rect.hit").dispatch("click", { clientX: 250 }); await wait(300);
    check(F.retireAge != null && +$("retireAge").value === F.retireAge, "fire: tocco sul grafico della probabilita' sposta il cursore (" + F.retireAge + ")");
    const before = txt($("fanCard").querySelector("div.readout"));
    $("fanCard").querySelector("rect.hit").dispatch("click", { clientX: 340 }); await wait(100);
    check(txt($("fanCard").querySelector("div.readout")) !== before && /mediana/.test(txt($("fanCard"))), "fire: tocco sul grafico del patrimonio mostra i valori");
    F.retireAge = null; T.A.save(); }
  await tab("spese"); await wait(300);
  /* il grafico dipende dalla lunghezza del periodo (A.buckets): a gennaio "Da inizio anno" ha pochi giorni, fino ad aprile poche settimane */
  const granOf = p => { const n = T.daysBetween(p.from, p.to) + 1; return n <= 35 ? "Giorno per giorno" : n <= 120 ? "Settimana per settimana" : "Mese per mese"; };
  { const v = txt($("view"));
    check(!/Ultime 8 settimane/.test(v) && !/Giorni della settimana/.test(v) && /Da inizio anno/.test(v) && v.includes(granOf(T.A.period())), "spese: periodo in testa, senza 8 settimane e giorni della settimana");
    await tap($("periodCard"), "Mese precedente"); await wait(200);
    const p = T.A.period();
    check(p.key === "prec" && p.from.endsWith("-01") && /Giorno per giorno/.test(txt($("trendCard"))) && $("trendCard").querySelectorAll("rect.hit").length >= 28, "spese: mese precedente, grafico giorno per giorno");
    await tap($("periodCard"), "Personalizzato"); await wait(100);
    /* due mesi interi dentro i dati di esempio (gli ultimi 6 mesi), qualunque sia la data di oggi */
    const cm = T.addMonths(T.today().slice(0, 7), -4), cf = cm + "-01", ct = T.monthEnd(T.addMonths(cm, 1));
    let di = $("periodCard").querySelectorAll("input").filter(i => i.attributes.type === "date"); di[0].value = cf; di[0].dispatch("change"); await wait(100);
    di = $("periodCard").querySelectorAll("input").filter(i => i.attributes.type === "date"); di[1].value = ct; di[1].dispatch("change"); await wait(100);
    check(T.A.period().from === cf && T.A.period().to === ct && /Settimana per settimana/.test(txt($("trendCard"))), "spese: periodo personalizzato, grafico settimana per settimana (" + cf + " - " + ct + ")");
    await tap($("periodCard"), "Da inizio anno"); await wait(100);
    check(txt($("trendCard")).includes(granOf(T.A.period())) && T.A.period().from.endsWith("-01-01"), "spese: da inizio anno, grafico " + granOf(T.A.period()).toLowerCase());
    /* da gennaio ad aprile l'anno ha ancora pochi dati: i controlli che seguono usano gli ultimi 10 mesi (grafico mese per mese) */
    if (granOf(T.A.period()) !== "Mese per mese") { T.A.ui.period = "custom"; T.A.ui.from = T.addDays(T.today(), -300); T.A.ui.to = T.today(); T.A.render(); await wait(150); }
    const tot0 = txt($("view").querySelector("div.kpis"));
    await tap($("periodCard"), "Con i costi fissi"); await wait(100);
    check(T.A.S.fixed.length > 0 && /di cui/.test(txt($("view").querySelector("div.kpis"))) && txt($("view").querySelector("div.kpis")) !== tot0 && /Costi fissi/.test(txt($("catCard"))), "spese: interruttore costi fissi (totale, ciambella, elenco)");
    $("catCard").querySelectorAll("div.li.tap").find(x => /^Costi fissi/.test(txt(x))).dispatch("click"); await wait(80);
    check(!$("sheet").hidden && /distribuiti giorno per giorno/.test(txt($("sheetBody"))), "spese: dettaglio dei costi fissi"); T.closeSheet();
    await tap($("periodCard"), "Solo spese variabili"); await wait(100);
    const crow = $("catCard").querySelectorAll("div.li.tap")[0], cname = txt(crow.querySelector("span.t"));
    crow.dispatch("click"); await wait(80);
    check(!$("sheet").hidden && txt($("sheetBody").querySelector("h3")) === cname && /Movimenti/.test(txt($("sheetBody"))) && T.A.view === "spese", "spese: tocco su una categoria apre il dettaglio (" + cname + ")"); T.closeSheet();
    const slice = $("catCard").querySelector("path"); slice.dispatch("click"); await wait(80);
    check(!$("sheet").hidden, "spese: tocco sulla ciambella apre il dettaglio"); T.closeSheet();
    const bars = $("trendCard").querySelectorAll("rect.hit"); bars[bars.length - 2].dispatch("click"); await wait(80);
    check(/Per categoria/.test(txt($("sheetBody"))), "spese: tocco su una colonna apre il dettaglio del mese");
    $("sheetBody").querySelectorAll("div.li.tap")[0].dispatch("click"); await wait(80);
    check(!!$("sheetBody").querySelectorAll("button").find(b => txt(b) === "Indietro"), "spese: dal mese alla categoria");
    await tap($("sheetBody"), "Indietro");
    check(/Per categoria/.test(txt($("sheetBody"))), "spese: indietro al mese"); T.closeSheet(); }
  /* spese: modifica movimento con regola */
  { const q = $("view").querySelectorAll("input").find(i => i.attributes.type === "search"); q.value = "Coop"; q.dispatch("change"); await wait(100); }
  const li = $("view").querySelectorAll("div.li.tap").find(x => /^Coop\d{2}\.\d{2}\.\d{4}/.test(txt(x)));
  li.dispatch("click"); await wait();
  check(!$("sheet").hidden && txt($("sheetBody")).includes("Modifica movimento"), "spese: apre la modifica del movimento");
  const sel = $("sheetBody").querySelector("select"); sel.value = "casa"; sel.dispatch("change");
  await tap($("sheetBody"), "Salva"); await wait(200);
  check(T.A.S.rules.some(r => r.m === "coop" && r.cat === "casa") && T.A.S.txs.filter(t => t.desc === "Coop").every(t => t.cat === "casa"), "spese: regola utente applicata a tutti i Coop");
  /* budget: punto di partenza e confronto budget e speso, mese per mese */
  await tab("budget"); await wait(900);
  { const totR = T.sum(T.A.S.categories.map(c => c.budget));
    await tap($("presetCard"), "Ambizioso"); await wait(300);
    const tot1 = T.sum(T.A.S.categories.map(c => c.budget)), v = txt($("view"));
    check(T.A.S.budget.preset === "ambizioso" && tot1 < totR && !$("view").querySelectorAll("input").some(i => i.attributes.type === "range") && !/Su misura/.test(v) && !/\+ vacanze|Budget all'anno|Budget vacanze/.test(v), "budget: punti di partenza senza cursori, senza Su misura e senza vacanze");
    const bm = $("budgetMonth"), nav0 = txt(bm.querySelector("#bmNav")), cur = T.today().slice(0, 7);
    const exp = T.budgetMonths(T.A.S).filter(m => m < cur).pop();
    check(nav0.includes(T.fmt.month(exp)) && /mese completo|dati per/.test(nav0) && bm.querySelectorAll("#bmStrip button").length >= 2 && /(Nel budget|Fuori budget)/.test(txt(bm)) && /Voci nel budget: \d+ su \d+/.test(txt(bm)), "budget: si apre sull'ultimo mese finito (" + nav0 + ")");
    const r = T.monthVsBudget(T.A.S, exp), rows = bm.querySelectorAll("div.li.tap");
    check(rows.length === r.rows.length && r.rows.length > 3 && Math.abs(r.spent - T.aggregate(T.A.S, { months: new Set([exp]) }).total) < 0.01, "budget: una riga per voce con budget o spese (" + rows.length + ")");
    rows[0].dispatch("click"); await wait(80);
    check(!$("sheet").hidden && txt($("sheetBody").querySelector("h3")).includes(T.fmt.month(exp)), "budget: tocco su una voce apre le spese del mese"); T.closeSheet();
    bm.querySelector("#bmNav").querySelectorAll("button")[0].click(); await wait(200);
    check(txt($("budgetMonth").querySelector("#bmNav")).includes(T.fmt.month(T.addMonths(exp, -1))), "budget: freccia, mese precedente");
    const last = $("budgetMonth").querySelectorAll("#bmStrip button"); last[last.length - 1].click(); await wait(200);
    check(T.A.ui.budgetMonth === T.budgetMonths(T.A.S).slice(-1)[0] && /mese in corso|mese completo|dati per/.test(txt($("budgetMonth").querySelector("#bmNav"))), "budget: casella dell'ultimo mese"); }
  await wait(1500);
  check(/Eta' FIRE stimata/.test(txt($("view"))), "budget: effetto sul FIRE calcolato");
  /* fire: cambio parametro */
  await tab("fire"); await wait(1200);
  check(/Numero FIRE/.test(txt($("view"))), "fire: risultati");
  const eqf = $("view").querySelectorAll("input").find(i => (i.attributes["aria-label"] || "").startsWith("Quota in azioni")); eqf.value = "60"; eqf.dispatch("input"); await wait(1500);
  check(Math.abs(T.A.S.fire.equityShare - 0.6) < 1e-9, "fire: parametro aggiornato");
  await tap($("view"), "Aggiungi un capitale"); await wait();
  check(T.A.S.fire.lumps.length === 1, "fire: aggiunta capitale futuro");
  /* altro: sottoschermate */
  await tab("altro");
  check(!/Periodi di vacanza/.test(txt($("view"))), "altro: niente piu' periodi di vacanza");
  for (const s of ["Profilo e reddito", "Costi fissi", "Categorie", "Regole degli esercenti", "Storico import", "Copia di sicurezza", "Impostazioni avanzate", "Privacy e informazioni"]) {
    const it = $("view").querySelectorAll("div.li.tap").find(x => txt(x).startsWith(s)); it.dispatch("click"); await wait(100);
    check(txt($("view")).length > 25, "altro: " + s); T.A.go("altro"); await wait(50);
  }
  /* backup e ripristino */
  T.A.exportBackup(); await wait();
  check(downloads.some(d => /^myfinances-backup-/.test(d)), "backup scaricato");
  const bk = JSON.stringify(T.makeBackup(T.A.S));
  nextFile = { name: "b.json", buf: new TextEncoder().encode(bk).buffer };
  T.A.go("altro", "copia"); await wait();
  check(/Backup su file/.test(txt($("view"))) && /Con i dati di esempio la copia automatica e' spenta/.test(txt($("view"))), "copia di sicurezza: con i dati di esempio resta il backup su file");
  await tap($("view"), "Ripristina da file"); await wait(200); await tap($("sheetBody"), "Ripristina"); await wait(400);
  check(T.A.S.txs.length > 200 && T.A.S.profile.onboarded, "ripristino del backup");
  /* import reali (facoltativi) */
  if (revPath) {
    await tab("altro"); await tapLi($("view"), "Ricomincia da zero"); await tap($("sheetBody"), "Ricomincia"); await wait(); await tap($("sheetBody"), "cancella tutto"); await wait(300);
    check(!T.A.S.profile.onboarded && T.A.S.txs.length === 0, "ricomincia da zero: dati cancellati");
    T.A.S.profile.onboarded = true; T.A.render();
    nextFile = { name: path.basename(revPath), buf: fileBuf(revPath) };
    $("btnImport").dispatch("click"); await wait(1500);
    check(txt($("sheetBody")).includes("Importa da Revolut"), "import Revolut: anteprima");
    await tap($("sheetBody"), "Importa"); await wait(400);
    check(T.A.S.txs.length > 1000, "import Revolut: " + T.A.S.txs.length + " movimenti");
    nextFile = { name: path.basename(revPath), buf: fileBuf(revPath) }; $("btnImport").dispatch("click"); await wait(1500);
    check(txt($("sheetBody")).includes("Niente di nuovo"), "import Revolut ripetuto: nessun doppione");
    T.closeSheet();
  }
  if (ubsPath) {
    nextFile = { name: path.basename(ubsPath), buf: fileBuf(ubsPath) }; $("btnImport").dispatch("click"); await wait(1500);
    check(txt($("sheetBody")).includes("Pagamenti registrati UBS"), "import PDF UBS: elenco pagamenti");
    await tap($("sheetBody"), "Aggiorna i costi fissi"); await wait(200);
    check(T.A.S.fixed.some(f => f.payee && +f.amount > 0), "import PDF UBS: costi fissi creati (" + T.A.S.fixed.length + " voci)");
  }
  /* CSV generico */
  const csv = "Data;Descrizione;Addebito;Accredito;Valuta\n01.10.2026;Migros Lugano;45,20;;CHF\n02.10.2026;Stipendio;;9000,00;CHF\n03.10.2026;Farmacia Centrale;12,50;;CHF\n";
  nextFile = { name: "conto.csv", buf: new TextEncoder().encode(csv).buffer }; $("btnImport").dispatch("click"); await wait(400);
  check(txt($("sheetBody")).includes("3 movimenti riconosciuti"), "CSV generico: colonne riconosciute");
  await tap($("sheetBody"), "Continua"); await wait(300); await tap($("sheetBody"), "Importa"); await wait(300);
  check(T.A.S.txs.some(t => t.desc === "Stipendio" && t.flow === "entrata") && T.A.S.txs.some(t => t.desc === "Migros Lugano" && t.cat === "alimentari"), "CSV generico: entrate e categorie");
  for (const t of ["home", "spese", "budget", "fire"]) { await tab(t); await wait(900); }
  console.log("elementi creati:", stub.all().length, "| errori JS:", stub.errors.length);
  stub.errors.slice(0, 5).forEach(e => console.log(e));
  if (stub.errors.length) process.exitCode = 1;
})().catch(e => { console.log("ERRORE", e.stack); process.exitCode = 1; });
