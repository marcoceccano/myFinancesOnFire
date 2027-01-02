/* myFinances on FIRE · impostazioni, import, backup e configurazione guidata */
"use strict";
(function () {
const h = T.h, A = T.A;
const CURRENCIES = [["CHF", T.tr("Franco svizzero (CHF)")], ["EUR", T.tr("Euro (EUR)")], ["GBP", T.tr("Sterlina (GBP)")], ["USD", T.tr("Dollaro (USD)")]];
const FREQS = [["mensile", T.tr("Ogni mese")], ["bimestrale", T.tr("Ogni 2 mesi")], ["trimestrale", T.tr("Ogni 3 mesi")], ["semestrale", T.tr("Ogni 6 mesi")], ["annuale", T.tr("Una volta l'anno")]];

/* ---------- import ---------- */
A.importFlow = async () => {
  const f = await T.pickFile(".csv,.xlsx,.pdf,.json,text/csv,application/pdf,application/json,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  if (!f) return;
  return A.importFile(f);
};
A.importFile = async f => {
  try {
    if (/\.json$/i.test(f.name)) return A.restoreBackup(f);
    T.toast(T.tr("Lettura di ") + f.name + "...");
    const r = await T.readAnyFile(f.name, f.buf);
    if (r.type === "revolut-statement" || r.type === "revolut-csv") return A.confirmTxImport(f.name, r.rows, "revolut", "Revolut");
    if (r.type === "ubs-payments") return A.fixedFromPayments(r.payments);
    if (r.type === "table") return A.mapCsv(f.name, r);
    T.sheet(T.tr("File non riconosciuto"), h("p", T.tr("Questo PDF non sembra un elenco di pagamenti registrati UBS. Per i movimenti usa l'export CSV o Excel della banca.")), [h("button.btn.primary", { type: "button", onclick: T.closeSheet }, "Ok")]);
  } catch (e) { console.error(e); T.sheet(T.tr("Non riesco a leggere il file"), h("p", String(e.message || e)), [h("button.btn.primary", { type: "button", onclick: T.closeSheet }, "Ok")]); }
};
A.confirmTxImport = (name, rows, source, label) => {
  const S = A.S;
  T.assignIds(rows, source);
  const have = new Set(S.txs.map(t => t.id)), fresh = rows.filter(r => !have.has(r.id));
  const from = rows.reduce((m, r) => r.d < m ? r.d : m, "9999"), to = rows.reduce((m, r) => r.d > m ? r.d : m, "0000");
  const missingFx = [...new Set(fresh.filter(r => r.amt == null && r.cur !== S.profile.currency && !(S.profile.fx || {})[r.cur]).map(r => r.cur))];
  T.sheet(T.tr("Importa da ") + label, h("div",
    h("div.kpis", T.kpi(T.tr("Movimenti nel file"), T.fmt.n0(rows.length), T.fmt.date(from) + " - " + T.fmt.date(to)), T.kpi(T.tr("Nuovi"), T.fmt.n0(fresh.length), (rows.length - fresh.length) + T.tr(" gia' presenti"))),
    missingFx.length ? h("div.note.warn", { style: { marginBlockStart: "10px" } }, T.tr("Manca il cambio per ") + missingFx.join(", ") + T.tr(": aggiungilo in Altro > Profilo, altrimenti uso 1:1.")) : null,
    h("p.small.muted", T.tr("I movimenti restano su questo telefono. Ricariche, cambi valuta, investimenti e giroconti vengono riconosciuti ed esclusi dalle spese."))),
    [h("button.btn", { type: "button", onclick: T.closeSheet }, T.tr("Annulla")), h("button.btn.primary", { type: "button", disabled: !fresh.length, onclick: () => {
      const res = T.mergeTxs(S, rows, source);
      S.imports.unshift({ at: new Date().toISOString(), file: name, source: label, added: res.added, dup: res.dup, from: res.from, to: res.to });
      S.imports = S.imports.slice(0, 50);
      if (S.profile.demo) S.profile.demo = false;
      T.closeSheet(); T.toast(res.added + T.tr(" movimenti aggiunti")); A.ui.week = null; A.changed();
      if (A.cloudSoon) A.cloudSoon(15000, true);
    } }, fresh.length ? T.tr("Importa ") + fresh.length : T.tr("Niente di nuovo"))]);
};
A.mapCsv = (name, r) => {
  const S = A.S, rows = r.table, m = Object.assign({}, r.mapping);
  const sig = (rows[m.headerRow] || []).join("|");
  const saved = (S.csvProfiles || []).find(p => p.sig === sig);
  if (saved) Object.assign(m, saved.mapping);
  let source = saved ? saved.name : r.source || T.tr("Banca");
  const head = (rows[m.headerRow] || []).map((c, i) => [String(i), (c || T.tr("Colonna ") + (i + 1)) + ""]);
  const opt = [["-1", T.tr("(nessuna)")]].concat(head);
  const prev = h("div");
  const refresh = () => {
    T.clear(prev);
    const tx = T.parseGenericCsv(rows, m, S.profile.currency);
    prev.appendChild(h("div.small.muted", tx.length + T.tr(" movimenti riconosciuti")));
    prev.appendChild(h("div.list", tx.slice(0, 5).map(t => h("div.li", h("div.grow", h("div.t", t.desc || T.tr("(senza descrizione)")), h("div.d", T.fmt.date(t.d))), h("div.a", T.fmt.n2(t.amtLoc) + " " + t.cur)))));
    return tx;
  };
  const sel = (label, k) => T.selectField(label, String(m[k]), opt, v => { m[k] = +v; refresh(); });
  const body = h("div",
    h("p.small.muted", T.tr("Indica quali colonne usare. La scelta viene ricordata per i prossimi file con le stesse colonne.")),
    T.textField(T.tr("Nome della fonte"), source, v => source = v, { hint: T.tr("Per esempio UBS, PostFinance, carta di credito") }),
    sel(T.tr("Data"), "date"), sel(T.tr("Descrizione"), "desc"), sel(T.tr("Importo (con segno)"), "amount"),
    h("div.grid2", sel(T.tr("Oppure: addebito"), "debit"), sel(T.tr("e accredito"), "credit")), sel(T.tr("Valuta (facoltativa)"), "currency"),
    T.selectField(T.tr("Formato data"), m.dateHint, [["dmy", "giorno.mese.anno"], ["mdy", T.tr("mese/giorno/anno")]], v => { m.dateHint = v; refresh(); }),
    h("div.lbl", T.tr("Anteprima")), prev);
  refresh();
  T.sheet(T.tr("Colonne del file"), body, [h("button.btn", { type: "button", onclick: T.closeSheet }, T.tr("Annulla")), h("button.btn.primary", { type: "button", onclick: () => {
    const tx = T.parseGenericCsv(rows, m, S.profile.currency);
    if (!tx.length) { T.toast(T.tr("Nessun movimento riconosciuto: controlla le colonne")); return; }
    S.csvProfiles = (S.csvProfiles || []).filter(p => p.sig !== sig); S.csvProfiles.push({ sig, name: source, mapping: m }); A.save();
    T.closeSheet(); setTimeout(() => A.confirmTxImport(name, tx, "csv:" + source.toLowerCase(), source), 50);
  } }, T.tr("Continua"))]);
};
/* PDF UBS: pagamenti registrati -> costi fissi */
A.fixedFromPayments = pays => {
  const S = A.S;
  const items = pays.map(p => { const s = T.suggestFixed(p); const ex = S.fixed.find(f => f.payee && f.payee.toLowerCase() === p.payee.toLowerCase()); return Object.assign(s, { use: !(ex && ex.kind === "risparmio" && ex.freq !== "mensile"), existing: ex || null, freq: ex ? ex.freq : s.freq, name: ex ? ex.name : s.name, kind: ex ? ex.kind : s.kind }); });
  const body = h("div", h("p.small.muted", T.tr("Pagamenti trovati nel PDF. Scegli quali sono costi fissi e con che frequenza arrivano. Quelli gia' presenti vengono aggiornati.")),
    items.map(it => h("div", { style: { borderBlockEnd: "1px solid var(--line)", paddingBlock: "8px" } },
      h("label.row", h("input", { type: "checkbox", checked: true, onchange: e => it.use = e.target.checked }), h("div.grow", h("b", it.payee), h("div.small.muted", T.fmt.n2(it.amount) + " " + S.profile.currency + (it.existing ? T.tr(" \u00b7 aggiorna \u00ab") + it.existing.name + "\u00bb" : T.tr(" \u00b7 nuova voce"))))),
      h("div.grid2", T.textField(T.tr("Nome"), it.name, v => it.name = v), T.selectField(T.tr("Frequenza"), it.freq, FREQS, v => it.freq = v)),
      T.seg([["costo", T.tr("Costo")], ["risparmio", T.tr("Risparmio (3a, ecc.)")]], it.kind, v => it.kind = v))));
  T.sheet(T.tr("Pagamenti registrati UBS"), body, [h("button.btn", { type: "button", onclick: T.closeSheet }, T.tr("Annulla")), h("button.btn.primary", { type: "button", onclick: () => {
    let n = 0;
    for (const it of items.filter(x => x.use)) {
      if (it.existing) Object.assign(it.existing, { name: it.name, amount: it.amount, freq: it.freq, kind: it.kind, payee: it.payee });
      else S.fixed.push({ id: T.uid(), name: it.name, payee: it.payee, amount: it.amount, freq: it.freq, kind: it.kind, note: it.note || "" });
      n++;
    }
    T.closeSheet(); T.toast(n + T.tr(" costi fissi aggiornati")); A.changed();
  } }, T.tr("Aggiorna i costi fissi"))]);
};

/* ---------- backup ---------- */
A.exportBackup = () => {
  const S = A.S; S.meta.lastBackup = new Date().toISOString(); A.save();
  T.download("myfinances-backup-" + T.today() + ".json", JSON.stringify(T.makeBackup(S)));
  T.toast(T.tr("Backup creato: salvalo in un posto sicuro (per esempio il tuo cloud personale)"));
  A.render();
};
A.restoreBackup = async f => {
  if (A.isMember()) { T.toast(T.tr("Per ripristinare un backup esci prima dalla famiglia")); return; }
  let st;
  try { st = T.readBackup(JSON.parse(new TextDecoder().decode(new Uint8Array(f.buf)))); } catch (e) { T.sheet(T.tr("Backup non valido"), h("p", String(e.message || e)), [h("button.btn.primary", { type: "button", onclick: T.closeSheet }, "Ok")]); return; }
  const cov = (() => { const s = A.S; A.S = st; const c = T.coverage(st); A.S = s; return c; })();
  const ok = A.S.txs.length ? await T.confirm(T.tr("Ripristinare il backup?"), T.tr("Il backup contiene ") + st.txs.length + T.tr(" movimenti") + (cov ? T.tr(" dal ") + T.fmt.date(cov.from) + T.tr(" al ") + T.fmt.date(cov.to) : "") + T.tr(". I dati attuali su questo telefono verranno sostituiti.") + (A.inFamily() ? T.tr(" Anche gli altri telefoni della famiglia riceveranno questi dati.") : ""), T.tr("Ripristina"), true) : true;
  if (!ok) return;
  st.family = A.S.family || null; if (st.family) { st.bank = Object.assign(st.bank || T.bankDefaults(), { url: A.S.bank.url, token: A.S.bank.token }); }
  /* la copia di sicurezza resta quella di questo telefono (il file non porta il codice) e si aggiorna presto */
  st.cloud = A.S.cloud ? Object.assign({}, A.S.cloud, { print: null }) : null;
  st.profile.onboarded = true; A.S = st; await T.save(st, true); A.fire.key = ""; A.ui.week = null;
  T.toast(T.tr("Backup ripristinato")); A.go("home", null, true);
  if (A.cloudSoon) A.cloudSoon(15000, true);
};

/* ---------- ALTRO ---------- */
A.renderAltro = main => {
  if (A.sub) return A.renderSub(main, A.sub);
  const S = A.S, item = (t, d, fn, pill) => h("div.li.tap", { onclick: fn, role: "button", tabindex: "0" }, h("div.grow", h("div.t", t), d ? h("div.d", d) : null), pill || h("span.muted", "\u203a"));
  const last = S.imports[0];
  /* lingua e tema si cambiano al volo, qui in cima */
  const lang = S.profile.lang || "it", th = A.getTheme();
  main.appendChild(h("div.card#look", h("h2", T.tr("Lingua e aspetto")),
    h("div.small.muted", { style: { marginBlockEnd: "6px" } }, T.tr("Lingua")),
    h("div.seg#langSeg", { role: "group", "aria-label": T.tr("Lingua") }, T.LANGS.map(([c, n]) => h("button", { type: "button", lang: c, class: c === lang ? "on" : "", "aria-pressed": c === lang ? "true" : "false", onclick: () => A.setLanguage(c) }, n))),
    h("div.small.muted", { style: { margin: "14px 0 6px" } }, T.tr("Tema")),
    h("div.seg#themeSeg", { role: "group", "aria-label": T.tr("Tema") }, [["auto", T.tr("Automatico~tema")], ["light", T.tr("Chiaro~tema")], ["dark", T.tr("Scuro~tema")]].map(([k, l]) => h("button", { type: "button", class: k === th ? "on" : "", "aria-pressed": k === th ? "true" : "false", onclick: () => A.setTheme(k) }, l))),
    h("p.small.muted", { style: { margin: "8px 0 0" } }, th === "auto" ? T.tr("Automatico segue il tema chiaro o scuro del telefono.") : T.tr("Il tema vale solo per questo telefono."))));
  const priv = T.privateAccess(S);
  main.appendChild(h("div.card", h("h2", T.tr("Dati")), h("div.list",
    item(T.tr("Copia di sicurezza"), A.cloudDesc(S), () => A.go("altro", "copia"), A.cloudPill(S)),
    !(priv || T.bankConnected(S)) ? null : item(T.tr("Collegamento automatico Revolut"), T.bankConnected(S) ? (T.bankExpired(S) ? T.tr("Consenso scaduto") : T.tr("Collegato \u00b7 aggiornato ") + A.relTime(S.bank.lastSync)) : T.tr("Movimenti aggiornati da soli, in sola lettura"), () => A.go("altro", "collega"), T.bankConnected(S) ? h("span.pill" + (T.bankExpired(S) ? ".warn" : ".ok"), T.bankExpired(S) ? T.tr("Scaduto") : T.tr("Attivo")) : null),
    (() => { const F = S.family; return item(T.tr("Famiglia"), !F ? T.tr("Condividi spese e budget con un altro telefono") : F.gone ? T.tr("Non piu' raggiungibile: serve un QR nuovo") : (F.role === "master" ? T.tr("Attiva") : T.tr("Famiglia di {n}", { n: A.masterName() })) + T.tr(" \u00b7 allineata ") + A.relTime(F.lastSync),
      () => A.go("altro", "famiglia"), F ? h("span.pill" + (F.gone ? ".warn" : ".ok"), F.gone ? T.tr("Da rifare") : T.tr("Attiva")) : null); })(),
    !(priv || T.pfHas(S)) ? null : item(T.tr("Interactive Brokers"), T.pfHas(S) ? T.tr("Portafoglio al {d}", { d: T.fmt.date(S.portfolio.date) }) : T.tr("Posizioni, ripartizione e dividendi, il FIRE si aggiorna da solo"), () => A.go("altro", "ibkr"), T.pfHas(S) ? h("span.pill" + (S.portfolio.lastError ? ".warn" : ".ok"), S.portfolio.lastError ? T.tr("Errore") : T.tr("Attivo")) : null),
    item(T.tr("Importa movimenti"), T.tr("Revolut (Excel o CSV), PDF pagamenti registrati UBS, CSV di qualsiasi banca"), () => A.importFlow()),
    item(T.tr("Storico import"), last ? T.tr("Ultimo: ") + last.source + T.tr(" il ") + T.fmt.date(last.at.slice(0, 10)) : T.tr("Nessun import"), () => A.go("altro", "storico")))));
  main.appendChild(h("div.card", h("h2", T.tr("Impostazioni")), h("div.list",
    item(T.tr("Profilo e reddito"), (S.profile.currency || "CHF") + (S.profile.incomeMonthly ? " \u00b7 " + A.money(S.profile.incomeMonthly) + T.tr(" netti al mese") : ""), () => A.go("altro", "profilo")),
    item(T.tr("Costi fissi"), S.fixed.length + T.tr(" voci \u00b7 ") + A.money(T.fixedMonthly(S).cost) + T.tr(" al mese"), () => A.go("altro", "fissi")),
    item(T.tr("Categorie"), S.categories.length + T.tr(" categorie"), () => A.go("altro", "categorie")),
    item(T.tr("Regole degli esercenti"), (S.rules || []).length + T.tr(" regole tue"), () => A.go("altro", "regole")))));
  main.appendChild(h("div.card", h("h2", "App"), h("div.list",
    A.installPrompt ? item(T.tr("Installa l'app"), T.tr("Aggiungi l'icona alla schermata Home"), async () => { A.installPrompt.prompt(); A.installPrompt = null; A.render(); }) : null,
    item(T.tr("Prova con dati di esempio"), T.tr("Sostituisce i dati con dati inventati"), async () => { if (A.inFamily()) { T.toast(T.tr("Prima esci dalla famiglia: i dati di esempio finirebbero anche sugli altri telefoni")); return; } if (S.txs.length && !(await T.confirm(T.tr("Caricare i dati di esempio?"), T.tr("I tuoi dati su questo telefono verranno sostituiti. Fai prima un backup se ti servono."), T.tr("Carica"), true))) return; A.S = T.makeDemoState(); await T.save(A.S, true); A.fire.key = ""; A.go("home", null, true); }),
    item(T.tr("Impostazioni avanzate"), priv ? T.tr("Servizio e codice di accesso personale \u00b7 attivo") : T.tr("Solo per chi gestisce il servizio myFinances"), () => A.go("altro", "avanzate")),
    item(T.tr("Privacy e informazioni"), T.tr("Versione ") + T.APP.version, () => A.go("altro", "info")),
    item(T.tr("Ricomincia da zero"), T.tr("Cancella i dati di questo telefono e riparte dall'inizio"), () => A.resetFlow(), h("span.bad", "\u203a")))));
};

A.renderSub = (main, sub) => {
  const S = A.S;
  const back = h("button.btn.ghost", { type: "button", onclick: () => history.length > 1 ? history.back() : A.go("altro") }, T.tr("\u2039 Altro"));
  main.appendChild(back);
  const card = h("div.card"); main.appendChild(card);
  const save = () => { A.fire.key = ""; A.save(); };
  if (sub === "collega") {
    A.renderCollega(card);
  } else if (sub === "famiglia") {
    A.renderFamiglia(card);
  } else if (sub === "ibkr") {
    A.renderIbkr(card);
  } else if (sub === "profilo") {
    card.appendChild(h("h2", T.tr("Profilo e reddito")));
    /* la lingua si cambia in Altro, in "Lingua e aspetto" */
    /* nella famiglia nome, valuta, reddito e cambi li gestisce chi l'ha creata */
    const pf = h("fieldset.plain", { disabled: A.isMember() || null });
    if (A.isMember()) card.appendChild(h("div.note", { style: { marginBlockEnd: "10px" } }, T.tr("Reddito, valuta e cambi li gestisce {n}: qui li vedi ma non li cambi.", { n: A.masterName() })));
    card.appendChild(pf);
    pf.appendChild(T.textField(T.tr("Nome (facoltativo)"), S.profile.name, v => { S.profile.name = v; save(); }));
    pf.appendChild(T.selectField(T.tr("Valuta di base"), S.profile.currency, CURRENCIES, v => { S.profile.currency = v; save(); }, { hint: T.tr("La valuta in cui vedi tutti i totali.") }));
    pf.appendChild(T.numField(T.tr("Reddito netto al mese"), S.profile.incomeMonthly, v => { S.profile.incomeMonthly = v || 0; save(); }, { hint: T.tr("Quello che entra sul conto in un mese normale, senza bonus.") }));
    pf.appendChild(h("h2", { style: { marginBlockStart: "14px" } }, T.tr("Cambi per i movimenti in altre valute")));
    const base = S.profile.currency;
    pf.appendChild(h("p.sub", T.tr("Servono per i movimenti che arrivano senza l'importo gia' convertito (per esempio dal collegamento Revolut). Scrivi quanti {b} vale 1 unita' dell'altra valuta.", { b: base })));
    for (const c of ["EUR", "USD", "GBP"].filter(c => c !== base)) {
      const box = h("div.fxbox"), info = h("div.hint"), warn = h("div");
      const fld = T.numField(T.tr("Quanti {b} vale 1 {c}", { c, b: base }), (S.profile.fx || {})[c], v => set(v, false), { step: 0.0001 });
      const inp = fld.querySelector("input");
      const show = (n) => {
        const v = +(S.profile.fx || {})[c];
        T.clear(info); T.clear(warn);
        if (v > 0) info.appendChild(h("span", "1 " + c + " = " + T.fmt.rate(v) + " " + base + " \u00b7 250 " + c + " = " + T.fmt.n2(250 * v) + " " + base + (n ? " \u00b7 " + T.tr("ricalcolati {n} movimenti", { n }) : "")));
        const fix = T.fxSuspect(c, base, v);
        if (fix) warn.appendChild(h("div.note.warn", { style: { marginBlockStart: "6px" } }, T.tr("Sembra scritto al contrario: 1 {c} vale circa {r} {b}.", { c, r: T.fmt.rate(T.fxRef(c, base)), b: base }), " ",
          h("button.btn.ghost", { type: "button", onclick: () => { inp.value = fix; set(fix, true); } }, T.tr("Correggi in {r}", { r: T.fmt.rate(fix) }))));
      };
      const set = (v) => { S.profile.fx = S.profile.fx || {}; S.profile.fx[c] = v; const n = v > 0 ? T.fxReapply(S) : 0; save(); show(n); };
      fld.appendChild(info); box.appendChild(fld); box.appendChild(warn); pf.appendChild(box); show(0);
    }
  } else if (sub === "fissi") {
    card.appendChild(h("h2", T.tr("Costi fissi")));
    card.appendChild(h("p.sub", T.tr("Pagamenti regolari dal conto principale. \u00abDal\u00bb serve per un cambio gia' previsto (per esempio una nuova rata dall'anno prossimo).")));
    const list = h("div"); card.appendChild(list);
    const fill = () => {
      T.clear(list);
      S.fixed.forEach((f, i) => {
        const nx = f.next || {};
        list.appendChild(h("details.acc", h("summary", h("span", f.name + " \u00b7 " + A.money(T.monthlyOf(f)) + T.tr("/mese") + (f.kind === "risparmio" ? T.tr(" (risparmio)") : ""))), h("div.acc-in",
          T.textField(T.tr("Nome"), f.name, v => { f.name = v; save(); }),
          h("div.grid2", T.numField(T.tr("Importo"), f.amount, v => { f.amount = v || 0; save(); }), T.selectField(T.tr("Frequenza"), f.freq, FREQS, v => { f.freq = v; save(); })),
          T.seg([["costo", T.tr("Costo")], ["risparmio", T.tr("Risparmio")]], f.kind || "costo", v => { f.kind = v; save(); }),
          h("div", { style: { blockSize: "10px" } }),
          h("div.grid2", T.textField(T.tr("Nuovo importo dal (mese)"), nx.from || "", v => { f.next = Object.assign(f.next || {}, { from: v }); save(); }, { type: "month", ph: "2027-01" }), T.numField(T.tr("Nuovo importo"), nx.amount, v => { if (v == null) { delete f.next; } else f.next = Object.assign(f.next || {}, { amount: v }); save(); })),
          T.textField(T.tr("Nota"), f.note || "", v => { f.note = v; save(); }),
          h("button.btn.danger", { type: "button", onclick: async () => { if (await T.confirm(T.tr("Eliminare \u00ab") + f.name + T.tr("\u00bb?"), T.tr("La voce viene tolta dai costi fissi."), T.tr("Elimina"), true)) { S.fixed.splice(i, 1); save(); fill(); } } }, T.tr("Elimina")))));
      });
      list.appendChild(h("div.row.wrap", { style: { marginBlockStart: "12px" } },
        h("button.btn", { type: "button", onclick: () => { S.fixed.push({ id: T.uid(), name: T.tr("Nuova voce"), amount: 0, freq: "mensile", kind: "costo" }); save(); fill(); } }, T.tr("Aggiungi voce")),
        h("button.btn", { type: "button", onclick: () => A.importFlow() }, T.tr("Importa PDF UBS"))));
      list.appendChild(h("div.small.muted", { style: { marginBlockStart: "10px" } }, T.tr("Totale oggi: ") + A.money(T.fixedMonthly(S).cost) + T.tr(" al mese") + (T.hasNextFixed(S) ? T.tr(" \u00b7 dopo i cambi previsti: ") + A.money(T.fixedMonthly(S, true).cost) : "")));
    };
    fill();
  } else if (sub === "categorie") {
    card.appendChild(h("h2", T.tr("Categorie")));
    card.appendChild(h("p.sub", T.tr("Essenziale = difficile da tagliare: i punti di partenza Realistico e Ambizioso la riducono poco.")));
    const list = h("div"); card.appendChild(list);
    const fill = () => {
      T.clear(list);
      S.categories.forEach((c, i) => list.appendChild(h("details.acc", h("summary", h("span.row", h("i.dot", { style: { background: c.color } }), c.name)), h("div.acc-in",
        T.textField(T.tr("Nome"), c.name, v => { c.name = v; save(); }),
        h("div.lbl", T.tr("Colore")), h("div.chips", T.PALETTE.map(col => h("button.chip", { type: "button", "aria-label": T.tr("Colore ") + col, style: { background: col, minInlineSize: "36px", borderColor: col === c.color ? "var(--ink)" : "transparent" }, onclick: () => { c.color = col; save(); fill(); } }))),
        h("label.row", { style: { marginBlock: "10px" } }, h("input", { type: "checkbox", checked: !!c.essential, onchange: e => { c.essential = e.target.checked; save(); } }), T.tr("Essenziale")),
        c.id !== "altro" ? h("button.btn.danger", { type: "button", onclick: async () => { if (!(await T.confirm(T.tr("Eliminare \u00ab") + c.name + T.tr("\u00bb?"), T.tr("I movimenti passano in \u00abAltro\u00bb."), T.tr("Elimina"), true))) return; S.txs.forEach(t => { if (t.cat === c.id) t.cat = "altro"; }); S.rules = S.rules.filter(r => r.cat !== c.id); S.categories.splice(i, 1); save(); fill(); } }, T.tr("Elimina")) : null))));
      list.appendChild(h("button.btn", { type: "button", style: { marginBlockStart: "12px" }, onclick: () => { S.categories.push({ id: "c" + T.uid(), name: T.tr("Nuova categoria"), color: T.PALETTE[S.categories.length % T.PALETTE.length], essential: false, budget: 0 }); save(); fill(); } }, T.tr("Aggiungi categoria")));
    };
    fill();
  } else if (sub === "regole") {
    card.appendChild(h("h2", T.tr("Regole degli esercenti")));
    card.appendChild(h("p.sub", T.tr("Nascono quando correggi un movimento con \u00abvale anche per gli altri\u00bb. Le regole generiche dell'app restano sotto.")));
    const list = h("div.list"); card.appendChild(list);
    const fill = () => { T.clear(list); if (!S.rules.length) list.appendChild(h("div.empty", T.tr("Nessuna regola tua"))); S.rules.forEach((r, i) => list.appendChild(h("div.li", h("div.grow", h("div.t", r.m), h("div.d", r.flow === "spesa" ? A.cat(r.cat).name : r.flow === "escluso" ? T.tr("Escluso: ") + T.tr(T.EXCLUDE_KINDS[r.kind] || "") : T.tr("Entrata"))), h("button.btn.ghost", { type: "button", onclick: () => { S.rules.splice(i, 1); T.reclassifyAll(S); save(); fill(); } }, T.tr("Elimina"))))); };
    fill();
  } else if (sub === "storico") {
    card.appendChild(h("h2", T.tr("Storico import")));
    card.appendChild(h("div.list", S.imports.length ? S.imports.map(x => h("div.li", h("div.grow", h("div.t", x.source + " \u00b7 " + x.file), h("div.d", T.fmt.date(x.at.slice(0, 10)) + T.tr(" \u00b7 periodo ") + T.fmt.date(x.from) + " - " + T.fmt.date(x.to))), h("div.a", "+" + x.added))) : h("div.empty", T.tr("Nessun import"))));
  } else if (sub === "backup" || sub === "copia") {
    A.renderCopia(card);
  } else if (sub === "avanzate") {
    A.renderAvanzate(card);
  } else if (sub === "info") {
    card.appendChild(h("h2", T.APP.name + " " + T.APP.version));
    card.appendChild(h("p", T.tr("Budget settimanale, analisi delle spese e simulatore FIRE.")));
    card.appendChild(h("h2", { style: { marginBlockStart: "12px" } }, "Privacy"));
    [ T.tr("Nessun account: i dati vivono nella memoria di questo telefono."),
      T.tr("Copia di sicurezza: ogni giorno una copia cifrata sul telefono con il tuo codice di recupero va al servizio myFinances (un Worker su Cloudflare). Senza il codice nessuno la puo' aprire, nemmeno chi gestisce il servizio. Se non apri l'app per piu' di un anno, la copia scade."),
      T.tr("I file degli estratti conto vengono letti sul telefono e non vengono inviati da nessuna parte."),
      T.tr("L'app non usa pubblicita', statistiche d'uso o servizi di terze parti."),
      T.tr("Il backup su file e' un file che crei tu e che decidi tu dove salvare."),
      T.tr("Se colleghi Interactive Brokers, il report passa dal servizio myFinances senza essere salvato li': in Interactive Brokers resta solo in lettura."),
      T.tr("Se crei una famiglia, una copia dei dati passa dal servizio myFinances, cifrata sul telefono: la chiave e' solo nei telefoni della famiglia."),
      T.tr("Puoi cancellare tutto in qualsiasi momento da Altro > Ricomincia da zero, anche la copia di sicurezza.") ].forEach(t => card.appendChild(h("p.small", "\u2022 " + t)));
    card.appendChild(h("h2", { style: { marginBlockStart: "12px" } }, T.tr("Avvertenza")));
    card.appendChild(h("p.small.muted", T.tr("Le simulazioni sono stime basate su rendimenti storici e sui dati che inserisci. Non sono una consulenza finanziaria, fiscale o previdenziale.")));
    card.appendChild(h("p.small.muted", T.tr("Spazio usato: ") + (JSON.stringify(S).length / 1024).toFixed(0) + T.tr(" KB \u00b7 ") + S.txs.length + T.tr(" movimenti")));
  }
};

/* ---------- tema: automatico (come il telefono), chiaro o scuro; vale solo per questo telefono ---------- */
const THEME_KEY = "myfinances-on-fire:tema";
A.getTheme = () => { try { const v = localStorage.getItem(THEME_KEY); return v === "light" || v === "dark" ? v : "auto"; } catch (e) { return "auto"; } };
A.applyTheme = v => {
  v = v || A.getTheme();
  const r = document.documentElement;
  try { if (v === "auto") r.removeAttribute("data-theme"); else r.setAttribute("data-theme", v); } catch (e) { }
  let dark = v === "dark";
  try { if (v === "auto" && typeof window !== "undefined" && window.matchMedia) dark = window.matchMedia("(prefers-color-scheme: dark)").matches; } catch (e) { }
  try { const m = document.querySelector('meta[name="theme-color"]'); if (m) m.setAttribute("content", dark ? "#1B3328" : "#2F5D46"); } catch (e) { }
};
A.setTheme = v => {
  try { if (v === "auto") localStorage.removeItem(THEME_KEY); else localStorage.setItem(THEME_KEY, v); } catch (e) { }
  A.applyTheme(v); A.render();
};
A.clearTheme = () => { try { localStorage.removeItem(THEME_KEY); } catch (e) { } A.applyTheme("auto"); };

/* ---------- lingua ---------- */
A.setLanguage = v => {
  const S = A.S, old = S.profile.lang || "it";
  if (v === old) return;
  S.profile.lang = v; T.setLang(v, S.profile.currency); T.relabel(S, old, v);
  A.fire.key = ""; A.save(); A.render();
};
A.langChips = () => h("div.chips", { style: { justifyContent: "center", marginBlockEnd: "6px" } }, T.LANGS.map(([c, n]) => h("button.chip" + ((A.S.profile.lang || "it") === c ? ".on" : ""), { type: "button", lang: c, onclick: () => A.setLanguage(c) }, n)));

/* ---------- logo: lo stesso disegno dell'icona del telefono (A "Fiamma che sale", dalla 1.10.1; sorgenti in strumenti/icona) ---------- */
const LOGO_FLAME = "M54 0C58 20 78 34 88 52C98 70 100 88 94 102C86 120 70 128 50 128C26 128 6 112 6 86C6 66 16 52 28 42C28 56 34 66 44 70C40 46 42 22 54 0Z";
A.logo = () => {
  const svg = T.s("svg", { viewBox: "0 0 512 512", class: "logo", "aria-hidden": "true" }), defs = T.s("defs", {}, svg);
  const grad = (tag, id, at, stops) => { const g = T.s(tag, Object.assign({ id }, at), defs); stops.forEach(([o, c, op]) => T.s("stop", { offset: o, "stop-color": c, "stop-opacity": op }, g)); };
  grad("linearGradient", "logoBg", { x1: 0, y1: 0, x2: 1, y2: 1 }, [[0, "#3B7457"], [1, "#1B3A2B"]]);
  grad("linearGradient", "logoFl", { x1: 0, y1: 1, x2: 0, y2: 0 }, [[0, "#F7B733"], [0.55, "#F08A3C"], [1, "#E2553A"]]);
  grad("radialGradient", "logoGl", { cx: 0.5, cy: 0.62, r: 0.42 }, [[0, "#F7B733", 0.18], [1, "#F7B733", 0]]);
  T.s("rect", { width: 512, height: 512, rx: 117, fill: "url(#logoBg)" }, svg);
  T.s("circle", { cx: 256, cy: 300, r: 200, fill: "url(#logoGl)" }, svg);
  T.s("path", { d: LOGO_FLAME, fill: "url(#logoFl)", transform: "translate(130 74) scale(2.52)" }, svg);
  const line = { fill: "none", stroke: "#FFF6E6", "stroke-width": 30, "stroke-linecap": "round", "stroke-linejoin": "round" };
  T.s("path", Object.assign({ d: "M190 356L238 308L270 338L326 280" }, line), svg);
  T.s("path", Object.assign({ d: "M292 274L334 270L330 312" }, line), svg);
  return svg;
};

/* ---------- configurazione guidata ---------- */
A.wiz = { step: 0 };
A.renderOnboarding = main => {
  const S = A.S, w = A.wiz, steps = 4;
  const next = () => { w.step++; A.save(); A.render(); }, prev = () => { w.step = Math.max(0, w.step - 1); A.render(); };
  const finish = async () => {
    S.profile.onboarded = true;
    if (A.cloudReady && A.cloudReady(S)) await T.cloudEnsure(S);   /* codice di recupero: la prima copia parte tra pochi secondi */
    await T.save(S, true); T.storage.persist(); A.fire.key = ""; w.step = 0; A.go("home", null, true); A.autoSync();
    if (A.cloudSoon) A.cloudSoon(8000, true);
  };
  if (w.step > 0) main.appendChild(h("div.wiz-steps", Array.from({ length: steps }, (_, i) => h("i" + (i < w.step ? ".on" : "")))));
  const card = h("div.card"); main.appendChild(card);
  const nav = (canSkip, nextLabel) => h("div.row", { style: { marginBlockStart: "16px" } }, h("button.btn", { type: "button", onclick: prev }, T.tr("Indietro")), h("div.grow"), canSkip ? h("button.btn.ghost", { type: "button", onclick: next }, T.tr("Salta")) : null, h("button.btn.primary", { type: "button", onclick: next }, nextLabel || T.tr("Avanti")));
  if (w.step === 0) {
    const logo = A.logo(), svc = T.hasService(S), gap = () => h("div", { style: { blockSize: "10px" } });
    card.appendChild(A.langChips());
    card.appendChild(h("div.hero", logo, h("h2", T.tr("Benvenuto in ") + T.APP.name), h("p", T.tr("Budget settimanale, spese per categoria e quando potrai raggiungere l'indipendenza finanziaria.")),
      h("p.small", svc ? T.tr("Niente account: i dati restano su questo telefono, con una copia di sicurezza cifrata che solo tu puoi aprire.") : T.tr("Niente account e niente server: i dati restano su questo telefono."))));
    card.appendChild(h("div.list",
      h("button.btn.primary.block", { type: "button", onclick: next }, T.tr("Configura in 3 minuti")),
      gap(),
      svc ? h("button.btn.block", { type: "button", onclick: () => A.findFlow() }, T.tr("Ritrova i miei dati")) : null,
      svc ? gap() : null,
      h("button.btn.block", { type: "button", onclick: async () => { const f = await T.pickFile(".json,application/json"); if (f) A.restoreBackup(f); } }, T.tr("Ho un backup su file")),
      gap(),
      h("button.btn.ghost.block", { type: "button", onclick: async () => { A.S = T.makeDemoState(); await T.save(A.S, true); A.go("home", null, true); } }, T.tr("Prova con dati di esempio"))));
    if (svc) card.appendChild(h("p.small.muted", { style: { marginBlockStart: "14px", textAlign: "center" } }, T.tr("L'app si e' azzerata o hai cambiato telefono? Tocca Ritrova i miei dati e scrivi il codice di recupero.")));
  } else if (w.step === 1) {
    card.appendChild(h("h2", T.tr("1 \u00b7 Valuta e reddito")));
    card.appendChild(T.selectField(T.tr("Valuta"), S.profile.currency, CURRENCIES, v => { S.profile.currency = v; A.save(); }));
    card.appendChild(T.numField(T.tr("Reddito netto al mese (della famiglia)"), S.profile.incomeMonthly || null, v => { S.profile.incomeMonthly = v || 0; A.save(); }, { hint: T.tr("Un mese normale, senza bonus. Lo puoi cambiare quando vuoi.") }));
    card.appendChild(nav(false));
  } else if (w.step === 2) {
    card.appendChild(h("h2", T.tr("2 \u00b7 Costi fissi")));
    card.appendChild(h("p.sub", T.tr("Le spese che escono ogni mese o a scadenza fissa. Scrivi l'importo di ogni pagamento e quanto spesso arriva.")));
    const tmpl = [[T.tr("Affitto o mutuo"), "mensile"], [T.tr("Cassa malati / assicurazione sanitaria"), "mensile"], [T.tr("Leasing o rata auto"), "mensile"], [T.tr("Energia e acqua"), "trimestrale"], [T.tr("Internet e telefono"), "mensile"], [T.tr("Assicurazioni (auto, casa)"), "annuale"]];
    if (!S.fixed.length) tmpl.forEach(([n, f]) => S.fixed.push({ id: T.uid(), name: n, amount: 0, freq: f, kind: "costo" }));
    S.fixed.forEach(f => card.appendChild(h("div.grid2", { style: { alignItems: "end" } }, T.numField(f.name, f.amount || null, v => { f.amount = v || 0; A.save(); }), T.selectField(T.tr("Frequenza"), f.freq, FREQS, v => { f.freq = v; A.save(); }))));
    card.appendChild(h("div.row.wrap", h("button.btn", { type: "button", onclick: () => { S.fixed.push({ id: T.uid(), name: T.tr("Altro costo fisso"), amount: 0, freq: "mensile", kind: "costo" }); A.render(); } }, T.tr("Aggiungi")), h("button.btn", { type: "button", onclick: () => A.importFlow() }, T.tr("Importa PDF UBS"))));
    card.appendChild(nav(true));
  } else if (w.step === 3) {
    const F = S.fire;
    card.appendChild(h("h2", T.tr("3 \u00b7 Obiettivo FIRE")));
    card.appendChild(h("p.sub", T.tr("Servono per stimare quando potrai smettere di lavorare. Bastano numeri arrotondati.")));
    card.appendChild(T.numField(T.tr("Anno di nascita"), F.birthYear, v => { F.birthYear = v; A.save(); }, { step: 1 }));
    card.appendChild(T.numField(T.tr("Patrimonio investito"), F.investable || null, v => { F.investable = v || 0; A.save(); }, { hint: T.tr("Azioni, ETF, fondi") }));
    card.appendChild(T.numField(T.tr("Liquidita' e risparmi"), F.cash || null, v => { F.cash = v || 0; A.save(); }));
    const pen = F.pensions[0] || (F.pensions[0] = { name: T.tr("Pensione statale"), age: 65, monthly: 0 });
    card.appendChild(h("div.grid2", T.numField(T.tr("Pensione statale da (eta')"), pen.age, v => { pen.age = v || 65; A.save(); }), T.numField(T.tr("Importo al mese (stima)"), pen.monthly || null, v => { pen.monthly = v || 0; A.save(); })));
    card.appendChild(h("p.small.muted", T.tr("Cassa pensione, 3a e altri dettagli si aggiungono dopo nella sezione FIRE.")));
    card.appendChild(nav(true));
  } else {
    card.appendChild(h("h2", T.tr("4 \u00b7 Primo estratto conto")));
    card.appendChild(h("p", T.tr("Importa l'export della carta che usi per le spese quotidiane. Funziona con l'estratto Revolut (Excel o CSV) e con il CSV di quasi tutte le banche.")));
    card.appendChild(h("p.small.muted", T.tr("Su Revolut: Profilo > Documenti ed estratti > Estratto conto > Excel o CSV, periodo a scelta.")));
    card.appendChild(h("button.btn.primary.block", { type: "button", onclick: async () => { const f = await T.pickFile(); if (!f) return; await finish(); A.importFile(f); } }, T.icon("import"), T.tr("Scegli il file")));
    card.appendChild(h("div.row", { style: { marginBlockStart: "16px" } }, h("button.btn", { type: "button", onclick: prev }, T.tr("Indietro")), h("div.grow"), h("button.btn.ghost", { type: "button", onclick: finish }, T.tr("Lo faccio dopo"))));
  }
};
})();
