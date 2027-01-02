/* Test dei moduli di calcolo, senza interfaccia. Uso: node tests/unit.js */
"use strict";
const fs = require("fs"), path = require("path"), D = path.join(__dirname, "..", "src", "js");
for (const f of ["00-util", "03-dict", "03-i18n", "08-market", "01-store", "02-files", "04-importers", "05-categorize", "06-stats", "07-fire", "12-bank", "13-family", "15-ibkr", "16-lookthrough", "17-cloud", "09-demo"]) require(path.join(D, f + ".js"));
let fails = 0; const eq = (a, b, m) => { const ok = JSON.stringify(a) === JSON.stringify(b); console.log((ok ? "OK   " : "FAIL ") + m + (ok ? "" : " -> " + JSON.stringify(a) + " invece di " + JSON.stringify(b))); if (!ok) fails++; };
const fx = p => fs.readFileSync(path.join(__dirname, "fixtures", p), "utf8");
eq(["1 gen 2026", "31.12.2025", "2026-03-04 10:22:11", "Jan 5, 2026", "15 ott 2026"].map(s => T.parseDate(s)), ["2026-01-01", "2025-12-31", "2026-03-04", "2026-01-05", "2026-10-15"], "date in vari formati");
eq(["-41,45 CHF", "1.234,56\u20ac", "CHF 2'700.00", "-1,234.56", "(12.00)", "0,5"].map(T.parseAmount), [-41.45, 1234.56, 2700, -1234.56, -12, 0.5], "importi in vari formati");
eq(T.fixMojibake("Titolarit\u00c3\u00a0"), "Titolarit\u00e0", "correzione testo con doppia codifica");
/* Revolut CSV */
const rows = T.parseCsv(fx("revolut-esempio.csv"));
eq(T.isRevolutCsv(rows), true, "riconosce il CSV Revolut");
const rv = T.parseRevolutCsv(rows);
eq(rv.length, 7, "scarta i movimenti non completati");
const st = T.newState(); st.profile.fx = { EUR: 0.94 };
const r1 = T.mergeTxs(st, rv, "revolut");
eq([r1.added, T.mergeTxs(st, T.parseRevolutCsv(rows), "revolut").dup], [7, 7], "nessun doppione reimportando lo stesso file");
const by = d => st.txs.find(t => t.desc === d);
eq([by("Coop").cat, by("Pizzeria Bella").cat, by("To Robo portfolio").flow, by("Exchanged to EUR").flow, by("Top-Up by *1234").flow], ["alimentari", "ristoranti", "escluso", "escluso", "escluso"], "classificazione predefinita");
eq(st.txs.find(t => t.desc === "Zalando" && t.amt < 0).amt, -84.51, "conversione EUR con il cambio del profilo");
eq(st.txs.find(t => t.desc === "Zalando" && t.amt > 0).flow, "spesa", "rimborso conta come spesa negativa");
/* CSV generico */
const b = T.parseCsv(fx("banca-esempio.csv")), m = T.guessCsvMapping(b);
eq([m.headerRow, m.date, m.debit, m.credit], [3, 0, 3, 4], "CSV banca: colonne riconosciute");
const g = T.parseGenericCsv(b, m, "CHF");
eq(g.map(x => x.amtLoc), [-2150, 8600, -85.4], "CSV banca: addebiti e accrediti");
eq(g[0].desc, "Affitto \u00b7 Immobiliare Esempio SA", "CSV banca: descrizioni unite");
/* regole utente */
T.addUserRule(st, "Coop", "spesa", "casa"); T.reclassifyAll(st);
eq(by("Coop").cat, "casa", "regola utente");
/* pagamenti UBS dal testo */
const pays = T.parseUbsPayments(["Pagamenti registrati", "02.11.2026\tImmobiliare Esempio SA\tCH0000000000000000000\tCHF 2'150.00", "Completamente vistato CH10 3000", "pigione mensile"]);
eq([pays[0].amount, pays[0].payee, T.suggestFixed(pays[0]).name], [2150, "Immobiliare Esempio SA", "Affitto"], "PDF UBS: riga di pagamento");
/* demo, statistiche, FIRE */
const demo = T.makeDemoState(), pic = T.picture(demo);
eq(pic.now.fixed > 3000 && pic.plan.variable > 0 && pic.weeklyCap > 0, true, "quadro mensile e tetto settimanale");
const f = T.simulateFire(demo, { sims: 500 });
eq(f.prob.every((p, i) => i === 0 || p >= f.prob[i - 1] - 0.02), true, "probabilita' crescente con l'eta' di ritiro");
eq(f.fireAge != null && f.fireAge > f.age, true, "eta' FIRE trovata");
const bk = T.readBackup(JSON.parse(JSON.stringify(T.makeBackup(demo))));
eq(bk.txs.length, demo.txs.length, "backup e ripristino");
console.log(fails ? fails + " test falliti" : "Tutti i test passati");
process.exitCode = fails ? 1 : 0;
/* collegamento automatico: conversione, doppioni con l'estratto, movimenti in sospeso */
(async () => {
  const acc = { uid: "07cc67f4-45d6-494b-adac-09b5cbc7e2b5", currency: "CHF", name: "Conto" };
  const m = T.mapEbTx({ transaction_id: "x1", transaction_amount: { currency: "CHF", amount: "12.50" }, credit_debit_indicator: "DBIT", status: "BOOK", transaction_date: "2026-11-01", booking_date: "2026-11-02", creditor: { name: "Coop" }, merchant_category_code: "5411" }, acc);
  eq([m.d, m.desc, m.amtLoc, m.rcat, m.pending], ["2026-11-01", "Coop", -12.5, "Esercente", false], "collegamento: conversione di un movimento");
  const st2 = T.newState(); st2.profile.fx = { EUR: 0.94 };
  T.mergeTxs(st2, [{ d: "2026-10-30", desc: "Coop Pronto", rcat: "Esercente", amtLoc: -12.5, cur: "CHF", amt: -12.5 }], "revolut");
  st2.bank = Object.assign(T.bankDefaults(), { url: "https://p", token: "t", session: "s", accounts: [acc], validUntil: "2099-01-01T00:00:00Z" });
  let page = 0;
  global.fetch = async (url, o) => { const b = JSON.parse(o.body); page++;
    const tx = [{ transaction_id: "x1", transaction_amount: { currency: "CHF", amount: "12.50" }, credit_debit_indicator: "DBIT", status: "BOOK", transaction_date: "2026-11-01", creditor: { name: "Coop" } },
      { transaction_id: "x2", transaction_amount: { currency: "CHF", amount: "40.00" }, credit_debit_indicator: "DBIT", status: page > 2 ? "BOOK" : "PDNG", transaction_date: "2026-11-02", creditor: { name: "Ristorante Sole" } }];
    return { ok: true, status: 200, json: async () => b.continuation_key ? { transactions: [tx[1]] } : { transactions: [tx[0]], continuation_key: "k" } }; };
  const r1 = await T.bankSync(st2);
  eq([r1.added, r1.dup, r1.pending], [1, 1, 1], "collegamento: nessun doppione con l'estratto, movimento in sospeso");
  st2.txs.find(t => t.desc === "Ristorante Sole").note = "Cena compleanno";
  const r2 = await T.bankSync(st2);
  const rs = st2.txs.filter(t => t.desc === "Ristorante Sole");
  eq([r2.added, rs.length, rs[0].pending || false, rs[0].note], [0, 1, false, "Cena compleanno"], "collegamento: il movimento in sospeso diventa definitivo senza doppioni e conserva la nota");
  eq(T.bankErrorText(401, { error: "unauthorized" }).includes("APP_TOKEN"), true, "collegamento: messaggio d'errore comprensibile");
  console.log(fails ? fails + " test falliti" : "Tutti i test del collegamento passati");
  process.exitCode = fails ? 1 : 0;
})();
/* la tastiera del telefono (solo altezza) non deve ridisegnare la schermata */
/* report Flex di Interactive Brokers */
{ const xml = fs.readFileSync(path.join(__dirname, "fixtures", "flex-esempio.xml"), "utf8"), r = T.parseFlex(xml);
  eq(r.positions.length, 6, "Flex: posizioni lette");
  eq(r.base + " " + r.date + " " + Math.round(r.nav), "CHF 2026-11-05 378776", "Flex: valuta, data e valore");
  eq(T.round2(T.sum(r.divs.map(d => d.amt))), T.round2(41.5 * 0.7985 * 0.85 * 2 + 45.5 * 0.7985 * 0.85 * 2 + 312.8), "Flex: dividendi netti dopo le ritenute");
  eq(T.flexDate("20261105;061502") + " " + T.flexDate("2026-11-05") + " " + T.flexDate("11/05/2026"), "2026-11-05 2026-11-05 2026-11-05", "Flex: formati delle date");
  eq([T.flexDate("05/11/2026", "dmy"), T.flexDate("05/11/26", "dmy"), T.flexDate("05-Nov-26"), T.flexDate("Nov 5, 2026"), T.flexDate("13/11/2026"), T.flexDate("2026-13-11")], ["2026-11-05", "2026-11-05", "2026-11-05", "2026-11-05", null, null], "Flex: date europee, con il mese in lettere e date impossibili");
  /* lo stesso report con le date europee (giorno/mese/anno) deve dare lo stesso storico */
  const eu = xml.replace(/(Date|date|dateTime)="(\d{4})(\d{2})(\d{2})/g, (x, k, y, mo, d) => k + '="' + d + "/" + mo + "/" + y);
  eq(T.flexDateOrder(eu, "2026-11-06"), "dmy", "Flex: riconosce le date giorno/mese");
  const re = T.parseFlex(eu, "2026-11-06");
  eq([re.date, re.history.length, re.history[0].d, re.divs.length], [r.date, r.history.length, r.history[0].d, r.divs.length], "Flex: report con date europee letto come quello standard");
  const S1 = T.pfSeries(re, "1M"), S2 = T.pfSeries(r, "1M");
  eq([S1.pts.length > 15, S1.pts.length === S2.pts.length, S1.n === r.history.length], [true, true, true], "Flex: ogni orizzonte ha i suoi giorni anche con le date europee");
  /* storico salvato da una versione precedente (senza sigillo): non si unisce, vale solo il report */
  const bad = T.pfMerge({ history: [{ d: "2026-05-11", v: 1 }, { d: "2026-13-11", v: 2 }, { d: "2025-01-02", v: 3 }], divs: [{ key: "x", d: "2025-12-11", amt: 50 }] }, r);
  eq([bad.history.length, bad.history[0].d, bad.divs.length, T.pfTrusted(bad)], [r.history.length, r.history[0].d, r.divs.length, true], "Flex: dati senza sigillo scartati, il report li sostituisce");
  /* 1.9.1, il caso vero: report con date giorno/mese salvato dalla 1.8, che scambiava giorno e mese (grafico a denti di sega) */
  { const swap = d => { const [y, mo, dd] = d.split("-"); return +dd <= 12 ? y + "-" + dd + "-" + mo : y + "-" + mo + "-" + dd; };
    const old18 = { date: swap(re.date), nav: re.nav, positions: re.positions, history: re.history.map(x => ({ d: swap(x.d), v: x.v })).sort((a, b) => a.d < b.d ? -1 : 1),
      divs: re.divs.map(x => Object.assign({}, x, { d: swap(x.d), key: x.key + "18" })), flows: re.flows.map(x => Object.assign({}, x, { d: swap(x.d), key: x.key + "18" })), hasFlows: true, lastSync: "2026-11-09T08:00:00.000Z" };
    const jumps = P => { const s = T.pfSeries(P, "1A").pts; let n = 0; for (let i = 1; i < s.length; i++) if (Math.abs(s[i].v / s[i - 1].v - 1) > 0.08) n++; return n; };
    eq(jumps(old18) > 10, true, "1.8: con le date scambiate il grafico a 1 anno salta su e giu' (" + jumps(old18) + " salti oltre l'8%)");
    const st18 = T.newState(); st18.portfolio = JSON.parse(JSON.stringify(old18)); T.migrate(st18);
    const P0 = st18.portfolio;
    eq([P0.history.length, P0.divs.length, P0.flows.length, P0.lastSync, P0.positions.length, P0.nav, T.pfTrusted(P0)], [0, 0, 0, null, re.positions.length, re.nav, true], "1.9.1: all'avvio storico, dividendi e versamenti vecchi tolti, posizioni e valore restano");
    const P1 = T.pfMerge(P0, re);
    eq([P1.history.length, P1.history[0].d, P1.divs.length, P1.flows.length, jumps(P1)], [re.history.length, re.history[0].d, re.divs.length, re.flows.length, 0], "1.9.1: dopo il report lo storico e' giusto, senza salti e senza dividendi o versamenti doppi");
    /* famiglia: un telefono non ancora aggiornato unisce i dati vecchi a quelli nuovi; la copia unita non ha piu' il sigillo giusto */
    const mixed = Object.assign({}, P1, { history: P1.history.concat(old18.history.filter(x => x.d < P1.history[0].d)).sort((a, b) => a.d < b.d ? -1 : 1), divs: P1.divs.concat(old18.divs) });
    eq(T.pfTrusted(mixed), false, "famiglia: copia unita da una versione vecchia riconosciuta");
    const fm = T.pfMergeCopies(P1, mixed), fm2 = T.pfMergeCopies(mixed, P1);
    eq([fm.history.length, fm.divs.length, fm2.history.length, fm2.divs.length], [P1.history.length, P1.divs.length, P1.history.length, P1.divs.length], "famiglia: la copia vecchia non sporca quella buona");
    const bothOld = T.pfMergeCopies(old18, Object.assign({}, old18, { lastSync: "2026-11-08T08:00:00.000Z" }));
    eq([bothOld.history.length, bothOld.lastSync, T.pfTrusted(bothOld)], [0, null, true], "famiglia: due copie vecchie, storico da riscaricare");
    /* due copie buone: la piu' recente vale nel suo periodo, della vecchia resta cio' che viene prima */
    const olderOk = T.pfSeal(Object.assign({}, P1, { lastSync: "2026-11-01T08:00:00.000Z", history: [{ d: "2024-06-03", v: 100000 }].concat(P1.history.map(x => ({ d: x.d, v: x.v + 1 }))) }));
    const j = T.pfMergeCopies(olderOk, Object.assign({}, P1, { lastSync: "2026-11-09T08:00:00.000Z" }));
    eq([j.history.length, j.history[0].d, j.history[1].v === P1.history[0].v, j.divs.length, T.pfTrusted(j)], [P1.history.length + 1, "2024-06-03", true, P1.divs.length, true], "famiglia: due copie buone si uniscono senza doppioni");
  }
  eq(T.pfSeries({ history: [{ d: "2026-13-11", v: 5 }, { d: "2026-11-01", v: 10 }, { d: "2026-11-02", v: 11 }] }, "1S").pts.length, 2, "Flex: date impossibili ignorate nel grafico");
  let err = ""; try { T.parseFlex("<FlexStatementResponse><Status>Fail</Status><ErrorCode>1012</ErrorCode></FlexStatementResponse>"); } catch (e) { err = e.message; }
  eq(/scaduto/.test(err), true, "Flex: errore di token scaduto spiegato");
  const lots = xml.replace(/levelOfDetail="SUMMARY" \/>/, 'levelOfDetail="SUMMARY" />\n<OpenPosition symbol="VWRA" currency="USD" fxRateToBase="0.7985" position="10" markPrice="145.2" positionValue="1452" levelOfDetail="LOT" />');
  eq(T.parseFlex(lots).positions.length, 6, "Flex: con i lotti conta solo il riepilogo");
  const m = T.pfMerge(T.pfSeal({ history: [{ d: "2025-01-02", v: 1 }], divs: [{ key: "old", d: "2025-01-05", amt: 3 }] }), r);
  eq(m.history[0].d === "2025-01-02" && m.history.length === r.history.length + 1 && m.divs.length === r.divs.length + 1, true, "Flex: storico e dividendi si accumulano oltre l'anno");
  const Q = { history: [{ d: "2026-01-02", v: 100 }, { d: "2026-01-05", v: 110 }, { d: "2026-01-07", v: 210 }], flows: [{ d: "2026-01-06", amt: 100, key: "a" }], hasFlows: true };
  eq(T.round2(T.pfSeries(Q, "ALL").ret * 100), 10, "rendimento ponderato nel tempo: un versamento non e' un guadagno");
  eq(T.round2(T.pfSeries(Object.assign({}, Q, { hasFlows: false }), "ALL").ret * 100), 110, "senza versamenti noti: variazione del valore");
  eq(T.pfFrom(Q, "1G") + " " + T.pfFrom(Q, "YTD") + " " + T.pfFrom(Q, "ALL"), "2026-01-05 2025-12-31 2026-01-02", "orizzonti: 1 giorno, da inizio anno, tutto");
  const st = T.makeDemoState(); st.fire.investable = 200000; st.fire.ibkrLink = true; st.fire.investableOther = 50000;
  eq(Math.round(T.investableNow(st)), Math.round(50000 + st.portfolio.nav), "FIRE: patrimonio = altri investimenti + portafoglio");
}
{ const src = fs.readFileSync(path.join(D, "30-main.js"), "utf8");
  eq(/if \(w === lastW\) return;/.test(src) && /INPUT\|TEXTAREA\|SELECT/.test(src), true, "la tastiera non chiude i campi di testo"); }
/* 1.9.2: cambio dell'app ricordato sul movimento, ricalcolo quando lo correggi, cambio rovesciato riconosciuto */
{ const st = T.newState(); st.profile.fx = { EUR: 1.08 };
  T.mergeTxs(st, [{ d: "2026-11-10", desc: "Negozio Milano", rcat: "Esercente", amtLoc: -250, cur: "EUR", amt: null, fee: 0, acct: "Revolut (EUR)" },
    { d: "2026-11-11", desc: "Libreria", rcat: "Esercente", amtLoc: -100, cur: "EUR", amt: -93.2, fee: 0, acct: "Estratto" }], "revolut-api");
  const a = st.txs.find(t => t.desc === "Negozio Milano"), b = st.txs.find(t => t.desc === "Libreria");
  eq([a.amt, a.fxr, b.fxr], [-270, 1.08, undefined], "cambio dell'app ricordato solo sui movimenti che ha convertito");
  eq([T.fxSuspect("EUR", "CHF", 1.08), T.fxSuspect("EUR", "CHF", 0.93), T.fxSuspect("EUR", "CHF", 0.87), T.fxSuspect("GBP", "CHF", 1.07), T.fxSuspect("GBP", "CHF", 0.93), T.fxSuspect("USD", "CHF", 1.25)],
    [0.9259, null, null, null, 1.0753, 0.8], "cambio rovesciato riconosciuto, cambi plausibili accettati");
  st.profile.fx.EUR = 0.93;
  eq([T.fxReapply(st), a.amt, a.fxr, b.amt, T.fxReapply(st)], [1, -232.5, 0.93, -93.2, 0], "correggendo il cambio si ricalcola solo cio' che l'app aveva convertito");
  /* dati salvati prima della 1.9.2: il cambio usato si riconosce dall'importo */
  const old = T.newState(); old.profile.fx = { EUR: 1.08 }; old.meta = {};
  old.txs = [{ id: "x1", d: "2026-11-10", desc: "A", amtLoc: -250, amt: -270, cur: "EUR", flow: "spesa", cat: "shopping" },
    { id: "x2", d: "2026-11-10", desc: "B", amtLoc: -150.99, amt: -140.63, cur: "EUR", flow: "spesa", cat: "shopping" },
    { id: "x3", d: "2026-11-10", desc: "C", amtLoc: -20, amt: -20, cur: "CHF", flow: "spesa", cat: "shopping" }];
  T.migrate(old);
  eq([old.txs[0].fxr, old.txs[1].fxr, old.txs[2].fxr, old.meta.v192], [1.08, undefined, undefined, true], "1.9.2: movimenti gia' convertiti dall'app riconosciuti");
  old.profile.fx.EUR = 0.93; T.migrate(old);
  eq([old.txs[0].amt, old.txs[1].amt], [-232.5, -140.63], "1.9.2: un cambio corretto da un altro telefono si applica all'avvio");
}
/* 1.9.2: proiezione del mese con il ritmo degli ultimi 7 giorni */
{ const st = T.newState(); st.vacations = [];
  const add = (d, v) => st.txs.push({ id: "p" + st.txs.length, d, desc: "x", amt: -v, amtLoc: -v, cur: "CHF", flow: "spesa", cat: "alimentari" });
  for (let i = 1; i <= 31; i++) add("2026-10-" + String(i).padStart(2, "0"), 50);
  add("2026-11-01", 900); add("2026-11-02", 300);
  const p = T.monthProjection(st, "2026-11", 2);
  eq([p.days, p.left, p.spent, p.recentDays, Math.round(p.rate), Math.round(p.proj)], [30, 28, 1200, 7, Math.round((1200 + 250) / 7), Math.round(1200 + 1450 / 7 * 28)], "proiezione: spese forti dei primi giorni pesano solo nella settimana");
  const lin = 1200 / 2 * 30; eq(p.proj < lin / 2, true, "proiezione: molto sotto la proiezione lineare (" + Math.round(p.proj) + " invece di " + lin + ")");
  /* 1.10: le spese sono spese, anche nei periodi di vacanza salvati con le versioni precedenti */
  st.vacations = [{ from: "2026-10-28", to: "2026-10-31", label: "via" }];
  st.txs.filter(t => t.d >= "2026-10-28" && t.d <= "2026-10-31").forEach(t => { t.amt = -200; t.amtLoc = -200; });
  const q = T.monthProjection(st, "2026-11", 2);
  eq([q.recentDays, Math.round(q.rate)], [7, Math.round((1200 + 4 * 200 + 50) / 7)], "proiezione: anche i giorni di vacanza contano nel ritmo");
  const e = T.monthProjection(st, "2026-11", 30);
  eq([e.left, e.proj], [0, e.spent], "proiezione: a fine mese e' quanto speso");
  eq(st.txs.filter(t => t.d.startsWith("2026-10")).length, T.aggregate(st, { months: new Set(["2026-10"]) }).n, "1.10: nessuna spesa tolta perche' in vacanza");

}
/* 1.10: mese intero giorno per giorno, budget contro speso, mesi con dati */
{ const st = T.newState();
  const add = (d, v, cat) => st.txs.push({ id: "m" + st.txs.length, d, desc: "x", amt: -v, amtLoc: -v, cur: "CHF", flow: "spesa", cat });
  for (let i = 1; i <= 30; i++) add("2026-09-" + String(i).padStart(2, "0"), 20, "alimentari");
  for (let i = 1; i <= 31; i++) add("2026-10-" + String(i).padStart(2, "0"), 30, "alimentari");
  add("2026-10-05", 400, "shopping"); add("2026-10-20", 100, "ristoranti");
  st.categories.find(c => c.id === "alimentari").budget = 800; st.categories.find(c => c.id === "shopping").budget = 300; st.categories.find(c => c.id === "ristoranti").budget = 150;
  const md = T.monthDays(st, "2026-10");
  eq([md.length, md[4].total, md[4].cats.shopping, md[30].d, T.monthDays(st, "2026-02").length, T.addMonths("2026-12", 1), T.addMonths("2026-01", -1)], [31, 430, 400, "2026-10-31", 28, "2027-01", "2025-12"], "1.10: tutti i giorni del mese");
  const r = T.monthVsBudget(st, "2026-10"), g = id => r.rows.find(x => x.id === id);
  eq([r.partial, r.days, Math.round(r.spent), r.budget, g("alimentari").spent, g("alimentari").over, g("shopping").over, Math.round(g("shopping").diff), g("ristoranti").over, r.overN, r.over, r.rows[0].id],
    [false, 31, 1430, 1250, 930, true, true, 100, false, 2, true, "alimentari"], "1.10: budget contro speso, voce per voce");
  const s9 = T.monthVsBudget(st, "2026-09");
  eq([s9.over, Math.round(s9.diff), s9.overN], [false, -650, 0], "1.10: mese nel budget");
  /* dati che si fermano a meta' mese: il budget si confronta per i giorni coperti */
  const st2 = T.newState(); st2.categories.find(c => c.id === "alimentari").budget = 900;
  for (let i = 1; i <= 10; i++) st2.txs.push({ id: "q" + i, d: "2026-08-" + String(i).padStart(2, "0"), desc: "x", amt: -20, amtLoc: -20, cur: "CHF", flow: "spesa", cat: "alimentari" });
  for (let i = 16; i <= 31; i++) st2.txs.push({ id: "r" + i, d: "2026-07-" + String(i).padStart(2, "0"), desc: "x", amt: -20, amtLoc: -20, cur: "CHF", flow: "spesa", cat: "alimentari" });
  const p8 = T.monthVsBudget(st2, "2026-08"), p7 = T.monthVsBudget(st2, "2026-07");
  eq([p8.partial, p8.covered, Math.round(p8.target), p8.over, p7.first, p7.covered, Math.round(p7.target), p7.over], [true, 10, Math.round(900 * 10 / 31), false, 16, 16, Math.round(900 * 16 / 31), false], "1.10: mesi coperti solo in parte");
  eq(T.budgetMonths(st2).slice(0, 3), ["2026-07", "2026-08", "2026-09"], "1.10: mesi con dati dal primo movimento");
  const pic = T.picture(st);
  eq([pic.now.vacation, pic.plan.vacation, Math.round(pic.plan.variable)], [undefined, undefined, 1250], "1.10: niente piu' budget vacanze nel quadro mensile");
}
/* 1.10: migrazione, il budget vacanze passa ai viaggi o il punto di partenza si ricalcola con tutte le spese */
{ const old = T.newState(); old.meta = {};
  old.categories.find(c => c.id === "viaggi").vacation = true; old.categories.find(c => c.id === "viaggi").budget = 0;
  old.categories.find(c => c.id === "alimentari").budget = 700; old.budget = { preset: "custom", vacationYear: 8000, investMonthly: 0 };
  T.migrate(old);
  eq([old.categories.find(c => c.id === "viaggi").budget, old.categories.find(c => c.id === "alimentari").budget, old.budget.vacationYear, old.categories.some(c => "vacation" in c), old.meta.v110],
    [670, 700, 0, false, true], "1.10: budget fatto a mano, il budget vacanze passa ai viaggi");
  const o2 = T.newState(); o2.meta = {}; o2.budget = { preset: "attuale", vacationYear: 4000, investMonthly: 0 };
  o2.categories.find(c => c.id === "viaggi").vacation = true;
  for (let i = 1; i <= 30; i++) o2.txs.push({ id: "v" + i, d: "2026-09-" + String(i).padStart(2, "0"), desc: "x", amt: -10, amtLoc: -10, cur: "CHF", flow: "spesa", cat: i === 5 ? "viaggi" : "alimentari" });
  o2.txs[4].amt = -300; o2.txs[4].amtLoc = -300;
  T.migrate(o2);
  const av = T.averages(o2);
  eq([o2.categories.find(c => c.id === "viaggi").budget > 0, o2.categories.find(c => c.id === "viaggi").budget, Math.round(av.byCat.viaggi)], [true, Math.round(300 / (30 / T.DAYS_PER_MONTH) / 10) * 10, Math.round(300 / (30 / T.DAYS_PER_MONTH))], "1.10: punto di partenza ricalcolato, i viaggi hanno il loro budget");
}
/* 1.10: dentro gli ETF (con una composizione inventata): peso vero per azienda, settori, parte fuori dal dettaglio */
{ const keep = T.LT;
  T.LT = { asOf: "2026-11-27", alias: { GOOG: "GOOGL" },
    sec: { IT: ["Tecnologia", "IT", "IT", "#111111"], CS: ["Comunicazione", "CS", "KD", "#222222"], FIN: ["Finanza", "Fin", "Fin", "#333333"] },
    ind: { soft: ["Software", "Software", "Software", "IT"], semi: ["Semiconduttori", "Semis", "Halbleiter", "IT"], media: ["Media", "Media", "Medien", "CS"] },
    co: { MSFT: ["Microsoft", "IT", "soft"], NVDA: ["NVIDIA", "IT", "semi"], GOOGL: ["Alphabet", "CS", "media"], TINY: ["Tiny", "IT", "soft"] },
    etfs: { QQQ: { n: "Invesco QQQ", isin: "US46090E1038", d: "2026-11-27", h: [["NVDA", 10], ["MSFT", 8], ["GOOGL", 4], ["GOOG", 3], ["TINY", 0.5]], s: { IT: 60, CS: 30, FIN: 10 } },
      QQQM: { same: "QQQ", isin: "US46138G6492" }, BNDW: { n: "Bond", bond: 1, isin: "X1", d: "2026-11-20", h: [] } } };
  const st = T.newState();
  st.portfolio = { base: "CHF", nav: 0, cash: 1000, positions: [
    { sym: "MSFT", desc: "MICROSOFT", type: "STK", value: 30000 }, { sym: "QQQM", desc: "INVESCO NASDAQ 100", type: "ETF", isin: "US46138G6492", value: 50000 },
    { sym: "BNDW", type: "ETF", value: 5000 }, { sym: "VWRA", type: "ETF", value: 9000 }, { sym: "ABCD", desc: "SMALL CO", type: "STK", value: 400 }, { sym: "BTC", type: "CRYPTO", value: 600 }] };
  const L = T.pfLook(st), co = k => L.all.find(c => c.k === k), tot = 96000;
  eq([L.tot, co("MSFT").v, co("MSFT").direct, co("MSFT").via.QQQM, co("GOOGL").v, L.all.some(c => c.k === "GOOG")], [tot, 34000, 30000, 4000, 3500, false], "1.10: Microsoft come titolo e dentro QQQM, GOOG e GOOGL uniti");
  eq([L.big.map(c => c.k), L.small.map(c => c.k).sort(), Math.round(L.rest), Math.round(L.other), L.bond, L.unknownV, L.othersV, L.cash], [["MSFT", "NVDA", "GOOGL"], ["ABCD", "TINY"], 37250, 37250 + 250 + 400, 5000, 9000, 600, 1000], "1.10: sotto l'1% in Altre azioni, obbligazioni, ETF senza composizione");
  const sec = k => L.sectors.find(s => s.k === k);
  /* parte fuori dal dettaglio (74.5%): IT 60-18.5=41.5, CS 30-7=23, FIN 10 su 74.5 */
  eq([Math.round(sec("IT").v), Math.round(sec("CS").v), Math.round(sec("FIN").v), Math.round(sec("?").v), L.sectors[L.sectors.length - 1].k], [Math.round(34000 + 5000 + 250 + 37250 * 41.5 / 74.5), Math.round(3500 + 37250 * 23 / 74.5), Math.round(37250 * 10 / 74.5), 400, "?"], "1.10: settori, compresa la parte fuori dal dettaglio");
  eq([L.industries[0].k, Math.round(L.industries[0].v), L.asOf, T.ltEtf({ sym: "XYZ", isin: "US46090E1038" }).base], ["soft", 30000 + 4000 + 250, "2026-11-20", "QQQ"], "1.10: industrie, data piu' vecchia, ETF riconosciuto dall'ISIN");
  T.LT = keep;
}
process.exitCode = fails ? 1 : 0;
/* 1.11: indirizzo del servizio e copia di sicurezza (codice di recupero, chiavi, cifratura) */
(async () => {
  eq([T.normUrl(" myfinances-ponte.marco.workers.dev/ "), T.normUrl("https://x.workers.dev//"), T.normUrl("http://localhost:8787"), T.normUrl("")], ["https://myfinances-ponte.marco.workers.dev", "https://x.workers.dev", "http://localhost:8787", ""], "1.11: https:// aggiunto da solo all'indirizzo del servizio");
  const keepUrl = T.SERVICE_URL; T.SERVICE_URL = "https://servizio.example.workers.dev";
  const sv = T.newState();
  eq([T.serviceUrl(sv), T.hasService(sv), T.customService(sv), T.privateAccess(sv)], ["https://servizio.example.workers.dev", true, false, false], "1.11: servizio dell'app senza configurare nulla, niente funzioni personali");
  sv.bank.url = "altro.example.workers.dev"; sv.bank.token = "t".repeat(40);
  eq([T.serviceUrl(sv), T.customService(sv), T.privateAccess(sv)], ["https://altro.example.workers.dev", true, true], "1.11: indirizzo personalizzato e codice di accesso");
  /* 1.11.1: telefono con l'indirizzo salvato uguale a quello dell'app (Marco, Debora): segue l'app e tiene Revolut e IBKR; un indirizzo diverso resta */
  const same = T.migrate(Object.assign(T.newState(), { bank: Object.assign(T.bankDefaults(), { url: " servizio.example.workers.dev/ ", token: "t".repeat(40) }) }));
  const other = T.migrate(Object.assign(T.newState(), { bank: Object.assign(T.bankDefaults(), { url: "altro.example.workers.dev", token: "t".repeat(40) }) }));
  eq([same.bank.url, T.serviceUrl(same), T.customService(same), T.privateAccess(same), other.bank.url, T.customService(other)], ["", "https://servizio.example.workers.dev", false, true, "altro.example.workers.dev", true], "1.11.1: indirizzo salvato uguale a quello dell'app tolto all'avvio, codice di accesso e indirizzo diverso restano");
  T.SERVICE_URL = keepUrl;
  const codes = []; for (let i = 0; i < 40; i++) codes.push(await T.cloudNewCode());
  eq([codes.every(c => /^[0-9A-HJKMNP-TV-Z]{4}(-[0-9A-HJKMNP-TV-Z]{4}){5}$/.test(c)), new Set(codes).size], [true, 40], "1.11: codici di recupero di 24 caratteri a gruppi di 4, tutti diversi");
  /* codice fisso (cosi' il test e' sempre uguale): con un carattere sbagliato il controllo lo scopre */
  const c = "X3CH-GJ5Z-PWG0-HP77-68J7-YVFH", messy = " x3ch gj5z pwgo hp77 68j7 yvfh ";
  eq([codes.every(x => T.cloudClean(x).length === 24), await T.cloudValid(c), await T.cloudValid(messy), await T.cloudValid(c.slice(0, -1)), await T.cloudValid("X3CH-AJ5Z-PWG0-HP77-68J7-YVFH")], [true, c, c, null, null], "1.11: codice scritto male ma riconosciuto (minuscole, spazi, O al posto di 0), errori di battitura scoperti");
  const k1 = await T.cloudKeys(c), k2 = await T.cloudKeys(messy), k3 = await T.cloudKeys(codes[1]);
  eq([/^[0-9a-f]{64}$/.test(k1.id), /^[0-9a-f]{64}$/.test(k1.wk), k1.id === k2.id && k1.wk === k2.wk, k1.id !== k3.id, k1.id !== k1.wk], [true, true, true, true, true], "1.11: identificativo e chiave di scrittura derivati dal codice, diversi per ogni codice");
  const st = T.makeDemoState(); await T.cloudEnsure(st);
  const sealed = await T.cloudSeal(k1, T.cloudPayload(st));
  const back = await T.cloudOpen(k1, sealed);
  let wrong = ""; try { await T.cloudOpen(k3, sealed); } catch (e) { wrong = e.message; }
  eq([/^v1\.[gr]\.[\w-]+\.[\w-]+$/.test(sealed), !sealed.includes(st.txs[0].desc), back.state.txs.length === st.txs.length, back.state.cloud, wrong], [true, true, true, null, "Il codice non apre questa copia."], "1.11: copia cifrata e compressa, si apre solo con il suo codice, senza il codice dentro");
  const p1 = await T.cloudPrint(st); st.meta.lastSaved = new Date().toISOString(); st.cloud.lastAt = st.meta.lastSaved;
  const p2 = await T.cloudPrint(st); st.txs[0].note = "cambiato";
  eq([p1 === p2, p2 === await T.cloudPrint(st)], [true, false], "1.11: impronta uguale se cambiano solo le date di salvataggio, diversa se cambiano i dati");
  eq([T.makeBackup(st).state.cloud, T.makeBackup(st).state.family, T.cloudPayload(Object.assign({}, st, { family: { id: "f" } })).state.family.id], [null, null, "f"], "1.11: il backup su file non porta il codice; la copia di sicurezza porta la famiglia");
  process.exitCode = fails ? 1 : 0;
})();
