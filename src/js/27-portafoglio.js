/* myFinances on FIRE · schermata Portafoglio (Interactive Brokers), riquadro in Home, configurazione e legame con il FIRE */
"use strict";
(function () {
const h = T.h, A = T.A;
const PALETTE = ["#2F5D46", "#C4623F", "#D99A2B", "#8DB596", "#7A4E6D", "#4F7C8A", "#B5739D", "#9C7A4D", "#5C6B8A"];
/* importi del portafoglio nella valuta dell'app (o in quella del conto se manca il cambio) */
A.pm = v => { const S = A.S, r = T.pfRate(S); return r ? A.money(v * r) : T.fmt.n0(v) + " " + S.portfolio.base; };
A.pmK = v => { const S = A.S, r = T.pfRate(S); return r ? T.fmt.k(v * r) + " " + T.fmt.cur : T.fmt.k(v) + " " + S.portfolio.base; };
const sign = v => (v > 0 ? "+" : v < 0 ? "\u2212" : "") ;
const pctTxt = v => sign(v) + (Math.abs(v) < 0.01 ? T.fmt.n2(Math.abs(v) * 100) + "%" : T.fmt.pct1(Math.abs(v)));
const typeName = k => T.tr(T.PF_TYPES[k] || T.PF_TYPES.OTHER);
const groupName = (by, g) => by === "tipo" ? typeName(g.k) : g.k === "__cash" ? T.tr("Liquidita'") : by === "valuta" ? g.k : (g.items[0] && g.items[0].sym) || g.k;

/* aggiornamento: manuale o automatico (al massimo ogni 12 ore, i report sono di fine giornata) */
A.pfSync = async silent => {
  const S = A.S;
  if (A._pfBusy) return; A._pfBusy = true; if (!silent) A.render();
  try {
    const rep = await T.ibkrSync(S);
    A.fire.key = ""; await T.save(S, true);
    if (!silent) T.toast(T.tr("Portafoglio aggiornato: dati al {d}", { d: T.fmt.date(rep.date) }));
    if (A.inFamily && A.inFamily()) A.famSoon(300);
  } catch (e) {
    S.portfolio = S.portfolio || T.pfDefaults(); S.portfolio.lastError = e.message; S.portfolio.lastTry = new Date().toISOString(); A.save();
    if (!silent) T.sheet(T.tr("Interactive Brokers"), h("p", e.message), [h("button.btn.primary", { type: "button", onclick: () => T.closeSheet() }, "Ok")]);
  } finally { A._pfBusy = false; if (A.view === "fire" || A.view === "portafoglio" || A.view === "home" || (A.view === "altro" && A.sub === "ibkr")) A.render(); }
};
A.pfAutoSync = () => {
  const S = A.S, P = S && S.portfolio;
  if (!P || !P.auto || A._pfBusy || !T.privateAccess(S)) return;
  const last = Math.max(P.lastSync ? Date.parse(P.lastSync) : 0, P.lastTry ? Date.parse(P.lastTry) : 0);
  if (last && Date.now() - last < 12 * 3600e3) return;
  if (!P.lastSync && !P.date) return;   /* prima volta: solo dal pulsante */
  A.pfSync(true);
};

/* collega al FIRE: il patrimonio investito diventa "altri investimenti + Interactive Brokers" */
A.pfLinkFlow = () => {
  const S = A.S, F = S.fire, nav = T.pfNavApp(S), cur = +F.investable || 0;
  const done = other => { F.investableOther = Math.max(0, Math.round(other)); F.ibkrLink = true; T.pfSyncFire(S); A.fire.key = ""; A.save(); T.closeSheet(); T.toast(T.tr("Il FIRE usa ora il valore di Interactive Brokers")); A.render(); };
  if (!cur) return done(0);
  T.sheet(T.tr("Collega al FIRE"), h("div",
    h("p", T.tr("Nel FIRE avevi inserito un patrimonio investito di {a}. Interactive Brokers vale oggi {b}.", { a: A.money(cur), b: A.money(nav) })),
    h("p", h("b", T.tr("Quel valore comprende gia' Interactive Brokers?"))),
    h("p.small.muted", T.tr("Da ora in poi il FIRE somma da solo il valore aggiornato di Interactive Brokers agli altri investimenti (per esempio azioni del datore di lavoro, 3a investito)."))),
    [h("button.btn", { type: "button", onclick: () => done(cur) }, T.tr("No, va aggiunto")),
     h("button.btn.primary", { type: "button", onclick: () => done(cur - nav) }, T.tr("Si', e' gia' compreso"))]);
};
A.pfUnlink = () => { const F = A.S.fire; F.investable = Math.round(T.investableNow(A.S)); F.ibkrLink = false; A.fire.key = ""; A.save(); T.toast(T.tr("Il FIRE usa di nuovo il valore inserito a mano")); A.render(); };

/* il portafoglio sta dentro la voce FIRE */
A.openPf = () => { A.ui.fireTab = "portafoglio"; A.go("fire"); };

/* ---------- riquadro in Home ---------- */
A.pfHomeCard = main => {
  const S = A.S, P = S.portfolio; if (!T.pfHas(S)) return;
  const se = T.pfSeries(P, "1M"), go = () => A.openPf();
  const card = h("div.card.tapcard#pfCard", { role: "button", tabindex: "0", "aria-label": T.tr("Apri il portafoglio"), onclick: go, onkeydown: e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } } },
    h("div.row.between", h("h2", { style: { margin: 0 } }, T.tr("Portafoglio")), h("span.chev", { "aria-hidden": "true" }, "\u203a")),
    h("div.row.between", { style: { alignItems: "flex-end", marginBlockStart: "6px" } },
      h("div", h("div.big", A.pm(P.nav)), h("div.small.muted", T.tr("Interactive Brokers, dati al {d}", { d: T.fmt.date(P.date) }))),
      se.pts.length > 1 ? h("div", { style: { textAlign: "end" } }, h("div.mid" + (se.ret >= 0 ? ".ok" : ".bad"), pctTxt(se.ret)), h("div.small.muted", T.tr("in 1 mese"))) : null));
  if (P.lastError) card.appendChild(h("div.small.bad", { style: { marginBlockStart: "6px" } }, P.lastError));
  main.appendChild(card);
};

/* ---------- grafico Valore / Rendimento con gli orizzonti ---------- */
A.pfPerfCard = main => {
  const S = A.S, P = S.portfolio, ui = A.ui;
  const mode = ui.pfMode || "valore", hz = ui.pfHz || "1A";
  const se = T.pfSeries(P, hz), up = (mode === "rend" ? se.ret : se.abs) >= 0;
  const hzName = T.tr((T.PF_HORIZONS.find(x => x[0] === hz) || T.PF_HORIZONS[6])[2]);
  const acc = (P.accounts || []).filter(Boolean).map(a => a.length > 4 ? "\u2022\u2022\u2022" + a.slice(-4) : a).join(", ");
  const card = h("div.card#pfPerf");
  card.appendChild(h("div.row.between", { style: { alignItems: "flex-start", gap: "10px" } },
    h("div", h("div.small.muted", "Interactive Brokers" + (acc ? " \u00b7 " + acc : "")), h("div.big", A.pm(P.nav)), h("div.small.muted", T.tr("dati al {d} \u00b7 aggiornato {t}", { d: T.fmt.date(P.date), t: A.relTime(P.lastSync) }))),
    h("div.seg.mini", { role: "group" }, [["valore", T.tr("Valore")], ["rend", T.tr("Rendimento")]].map(([k, l]) => h("button", { type: "button", class: k === mode ? "on" : "", "aria-pressed": k === mode ? "true" : "false", onclick: () => { ui.pfMode = k; A.render(); } }, l)))));
  if (se.pts.length > 1) {
    const big = mode === "rend" ? pctTxt(se.ret) : sign(se.abs) + A.pm(Math.abs(se.abs));
    const small = mode === "rend" ? sign(se.abs) + A.pm(Math.abs(se.abs)) + T.tr(" di valore") : pctTxt(se.abs / (se.pts[0].v || 1));
    card.appendChild(h("div.pf-ret", h("span.arrow" + (up ? ".ok" : ".bad"), { "aria-hidden": "true" }, up ? "\u2191" : "\u2193"),
      h("div", h("div.small.muted", (mode === "rend" ? T.tr("Rendimento") : T.tr("Variazione del valore")) + " (" + hzName + ")"), h("div.mid" + (up ? ".ok" : ".bad"), big, h("span.small.muted", { style: { fontWeight: 400, marginInlineStart: "8px" } }, small)))));
  }
  /* storico vuoto (per esempio appena ripulito dalla 1.9.1): si ricostruisce dal report */
  if (!se.n) {
    card.appendChild(h("div.note#pfRebuild", { style: { marginBlockStart: "10px" } }, A._pfBusy
      ? T.tr("Sto scaricando lo storico da Interactive Brokers...")
      : T.tr("Lo storico non c'e' ancora: premi Aggiorna per scaricarlo da Interactive Brokers.")));
    main.appendChild(card);
    return;
  }
  const box = h("div"), read = h("div.readout");
  const draw = pick => {
    T.clear(box); box.appendChild(T.perfChart(card, se.pts, { mode, pick, onPick: draw, label: T.tr("Portafoglio nel tempo") }));
    T.clear(read); if (!se.pts.length) return;
    const p = pick || se.pts[se.pts.length - 1];
    T.add(read, [h("b", T.fmt.date(p.d)), " \u00b7 " + A.pm(p.v) + " \u00b7 ", h("span", { class: p.r >= 0 ? "ok" : "bad" }, pctTxt(p.r)), T.tr(" dal {d}", { d: T.fmt.date(se.from) })]);
  };
  card.appendChild(box); card.appendChild(read); draw(null);
  /* orizzonti: una barra sola a tutta larghezza, 8 pulsanti uguali che stanno sempre in una riga */
  card.appendChild(h("div.hzbar", { role: "group", "aria-label": T.tr("Orizzonte") }, T.PF_HORIZONS.map(([k, l, long]) => h("button", { type: "button", class: k === hz ? "on" : "",
    "aria-pressed": k === hz ? "true" : "false", "aria-label": T.tr(long), title: T.tr(long), onclick: () => { ui.pfHz = k; A.render(); } }, T.tr(l)))));
  /* quanto storico c'e': aiuta a capire se la Flex Query manda tutti i giorni */
  if (se.n) card.appendChild(h("p.small.muted#pfHist", { style: { margin: "8px 0 0" } }, se.n === 1
    ? T.tr("Storico: 1 giorno ({d}).", { d: T.fmt.date(se.first) })
    : T.tr("Storico: {n} giorni, dal {a} al {b}.", { n: se.n, a: T.fmt.date(se.first), b: T.fmt.date(se.last) })));
  if (se.n && se.n < 5) card.appendChild(h("div.note#pfHistHint", { style: { marginBlockStart: "8px" } },
    T.tr("Il report di Interactive Brokers contiene pochi giorni. Nella Flex Query imposta Period su Last 365 Calendar Days e includi la sezione Net Asset Value (NAV) in Base, poi premi Aggiorna. Lo storico cresce comunque da solo a ogni aggiornamento.")));
  card.appendChild(h("p.small.muted", { style: { margin: "8px 0 0" } }, se.twr
    ? T.tr("Il rendimento e' ponderato nel tempo (TWR): versamenti e prelievi non contano come guadagni o perdite.")
    : T.tr("Il rendimento e' calcolato sul valore del conto: se nel periodo hai versato o prelevato, aggiungi Deposits & Withdrawals alla Flex Query per toglierli.")));
  main.appendChild(card);
};

/* ---------- schermata ---------- */
A.renderPortafoglio = (main, embedded) => {
  const S = A.S, P = S.portfolio;
  if (!embedded) main.appendChild(h("button.btn.ghost", { type: "button", onclick: () => history.length > 1 ? history.back() : A.go("home") }, T.tr("\u2039 Indietro")));
  if (!T.pfHas(S)) {
    main.appendChild(h("div.card", h("h2", T.tr("Portafoglio")), h("p", T.tr("Collega Interactive Brokers per vedere qui posizioni, ripartizione, andamento e dividendi, e per aggiornare da solo il patrimonio del FIRE.")),
      h("button.btn.primary.block", { type: "button", onclick: () => A.go("altro", "ibkr") }, T.tr("Configura Interactive Brokers"))));
    return;
  }
  const rate = T.pfRate(S), td = T.today();
  /* valore e rendimento nel tempo */
  A.pfPerfCard(main);
  /* numeri chiave */
  const pnl = T.sum(P.positions.map(p => p.pnl)), cost = T.sum(P.positions.map(p => p.cost));
  const div12 = T.sum(T.pfDivMonths(P, td).map(m => m.v));
  const top = h("div.card#pfValue",
    h("div.kpis.k4", h("div.kpi", h("div.l", T.tr("Guadagno non realizzato")), h("div.v" + (pnl >= 0 ? ".ok" : ".bad"), sign(pnl) + A.pm(Math.abs(pnl))), h("div.s", cost ? pctTxt(pnl / cost) + T.tr(" sul costo") : "")),
      h("div.kpi", h("div.l", T.tr("Liquidita'")), h("div.v", A.pm(P.cash)), h("div.s", T.fmt.pct1(P.cash / (P.nav || 1)) + T.tr(" del portafoglio"))),
      h("div.kpi", h("div.l", T.tr("Dividendi")), h("div.v", A.pm(div12)), h("div.s", T.tr("netti, ultimi 12 mesi"))),
      h("div.kpi", h("div.l", T.tr("Posizioni")), h("div.v", String(P.positions.length)), h("div.s", T.tr("titoli aperti")))),
    h("div.row.wrap", { style: { marginBlockStart: "10px" } }, h("button.btn", { type: "button", disabled: !!A._pfBusy, onclick: () => A.pfSync(false) }, A._pfBusy ? T.tr("Aggiornamento...") : T.tr("Aggiorna"))));
  if (!rate) top.appendChild(h("div.note.warn", { style: { marginBlockStart: "8px" } }, T.tr("Manca il cambio {c} in Profilo e reddito: gli importi sono in {c}.", { c: P.base })));
  if (P.lastError) top.appendChild(h("div.note.warn", { style: { marginBlockStart: "8px" } }, P.lastError));
  main.appendChild(top);

  /* ripartizione: per titolo, tipo, valuta, oppure guardando dentro gli ETF (Esposizione reale e Distribuzione) */
  const by = A.ui.pfBy || "titolo";
  const c1 = h("div.card#pfAlloc", h("h2", T.tr("Ripartizione")));
  const bseg = T.seg([["titolo", T.tr("Per titolo")], ["tipo", T.tr("Per tipo")], ["valuta", T.tr("Per valuta")], ["corr", T.tr("Esposizione reale")], ["distr", T.tr("Distribuzione")]], by, v => { A.ui.pfBy = v; A.render(); });
  bseg.classList.add("g32"); c1.appendChild(bseg);
  main.appendChild(c1);
  if (by === "corr") A.pfCorr(c1);
  else if (by === "distr") A.pfDistr(c1);
  else {
    const groups = T.pfGroups(S, by), tot = T.sum(groups.map(g => g.v)) || 1;
    const shown = groups.slice(0, 8), rest = groups.slice(8);
    if (rest.length) shown.push({ k: "__altri", v: T.sum(rest.map(g => g.v)), items: rest.flatMap(g => g.items), rest });
    const col = i => PALETTE[i % PALETTE.length];
    const openGroup = g => {
      if (g.k === "__cash") return A.groupSheet(T.tr("Liquidita'"), [], P.cash);
      if (by === "titolo" && g.k !== "__altri" && g.items.length === 1) return A.posSheet(g.items[0]);
      return A.groupSheet(g.k === "__altri" ? T.tr("Altri") : groupName(by, g), g.items, g.cash ? P.cash : 0);
    };
    c1.appendChild(h("div", { style: { display: "flex", justifyContent: "center", marginBlockStart: "10px" } },
      T.donut(shown.map((g, i) => ({ v: g.v, c: g.k === "__cash" || g.k === "CASH" ? T.FIXED_COLOR : col(i), n: g.k === "__altri" ? T.tr("Altri") : groupName(by, g), onClick: () => openGroup(g) })), A.pmK(P.nav), T.tr("totale"))));
    const list = h("div.list");
    shown.forEach((g, i) => list.appendChild(h("div.li.tap", { onclick: () => openGroup(g) }, h("i.dot", { style: { background: g.k === "__cash" || g.k === "CASH" ? T.FIXED_COLOR : col(i) } }),
      h("div.grow", h("div.row.between", h("span.t", g.k === "__altri" ? T.tr("Altri") : groupName(by, g)), h("b", T.fmt.pct1(g.v / tot))), T.progress(g.v, tot, g.k === "__cash" || g.k === "CASH" ? T.FIXED_COLOR : col(i)),
        h("div.d", A.pm(g.v) + (by === "titolo" && g.items[0] && g.k !== "__altri" ? " \u00b7 " + g.items[0].desc : by !== "titolo" ? " \u00b7 " + g.items.length + (g.items.length === 1 ? T.tr(" posizione") : T.tr(" posizioni")) : ""))))));
    c1.appendChild(list);
  }

  /* posizioni */
  const c3 = h("div.card#pfPos", h("h2", T.tr("Posizioni")));
  const pl = h("div.list");
  for (const p of P.positions) {
    const pp = p.cost ? p.pnl / p.cost : null;
    pl.appendChild(h("div.li.tap", { onclick: () => A.posSheet(p) },
      h("div.grow", h("div.t", p.sym + " \u00b7 " + p.desc), h("div.d", T.fmt.n2(p.qty).replace(/[.,]00$/, "") + " \u00d7 " + T.fmt.n2(p.price) + " " + p.cur + " \u00b7 " + T.fmt.pct1(p.value / (P.nav || 1)))),
      h("div", { style: { textAlign: "end" } }, h("div.a", A.pm(p.value)), pp != null ? h("div.small" + (pp >= 0 ? ".ok" : ".bad"), pctTxt(pp)) : null)));
  }
  if (!P.positions.length) pl.appendChild(h("div.empty", T.tr("Nessuna posizione aperta")));
  c3.appendChild(pl); main.appendChild(c3);

  /* dividendi */
  if ((P.divs || []).length) {
    const months = T.pfDivMonths(P, td), y12 = T.sum(months.map(m => m.v));
    const c4 = h("div.card#pfDiv", h("h2", T.tr("Dividendi")), h("p.sub", T.tr("Netti, dopo le ritenute alla fonte. Ultimi 12 mesi: {v}.", { v: A.pm(y12) })));
    c4.appendChild(T.columns(c4, months.map(m => ({ l: T.fmt.monthShort(m.mk), title: T.fmt.month(m.mk), parts: [{ v: m.v, c: "var(--accent)" }] })), { h: 150 }));
    const bySym = {}; for (const d of P.divs) if (d.d >= T.addDays(td, -365)) bySym[d.sym || "?"] = (bySym[d.sym || "?"] || 0) + d.amt;
    c4.appendChild(h("div.list", Object.entries(bySym).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => h("div.li", h("div.grow", h("div.t", k)), h("div.a", A.pm(v))))));
    main.appendChild(c4);
  }

  /* nel FIRE */
  const F = S.fire, member = A.isMember && A.isMember();
  const c5 = h("div.card#pfFire", h("h2", T.tr("Nel FIRE")));
  if (F.ibkrLink) {
    c5.appendChild(h("p", T.tr("Il patrimonio investito del FIRE si aggiorna da solo: {o} di altri investimenti + {i} di Interactive Brokers = {t}.", { o: A.money(+F.investableOther || 0), i: A.money(T.pfNavApp(S)), t: A.money(T.investableNow(S)) })));
    if (!member) c5.appendChild(h("button.btn", { type: "button", onclick: () => A.pfUnlink() }, T.tr("Scollega dal FIRE")));
  } else {
    c5.appendChild(h("p", T.tr("Il FIRE usa ancora il patrimonio inserito a mano ({v}).", { v: A.money(+F.investable || 0) })));
    if (!member) c5.appendChild(h("button.btn.primary", { type: "button", onclick: () => A.pfLinkFlow() }, T.tr("Collega al FIRE")));
  }
  if (member) c5.appendChild(h("p.small.muted", T.tr("Il FIRE lo gestisce {n}.", { n: A.masterName() })));
  const eq = T.sum(P.positions.filter(p => p.type === "ETF" || p.type === "STK" || p.type === "FUND").map(p => p.value)) / (P.nav || 1);
  c5.appendChild(h("p.small.muted", T.tr("Azioni, ETF e fondi sono il {p} del conto (nel FIRE la quota in azioni e' {q}). Gli ETF obbligazionari contano qui come ETF.", { p: T.fmt.pct(eq), q: T.fmt.pct(+F.equityShare || 0) })));
  main.appendChild(c5);
};

/* ---------- dentro gli ETF ---------- */
const LOOK_PAL = ["#2F5D46", "#C4623F", "#D99A2B", "#4F7C8A", "#7A4E6D", "#8DB596", "#B5739D", "#9C7A4D", "#5C6B8A", "#E07B54", "#46564C", "#C9A24A"];
const BUCKET = { other: T.OTHER_COLOR, cash: "#7C8C82", bond: "#8A8F86", etf: "#A89F8E", misc: "#C8BFAE" };
/* barra a due toni: la parte tenuta come titolo e quella dentro gli ETF */
const twoBar = (a, b, col) => h("div.bar-track.two", h("div.bar-fill", { style: { inlineSize: (T.clamp(a, 0, 1) * 100).toFixed(1) + "%", background: col } }), h("div.bar-fill.via", { style: { inlineSize: (T.clamp(b, 0, 1) * 100).toFixed(1) + "%", background: col } }));
const symsOf = c => Object.entries(c.via).sort((a, b) => b[1] - a[1]).map(x => x[0]);
/* righe comuni: liquidita', obbligazioni, ETF senza composizione, altri strumenti */
const bucketRows = look => {
  const out = [];
  if (look.cash > 0) out.push({ k: "__cash", v: look.cash, n: T.tr("Liquidita'"), c: BUCKET.cash, d: T.tr("sul conto Interactive Brokers"), open: () => A.groupSheet(T.tr("Liquidita'"), [], look.cash) });
  if (look.bond > 0) out.push({ k: "__bond", v: look.bond, n: T.tr("Obbligazioni"), c: BUCKET.bond, d: T.tr("ETF e titoli obbligazionari"), open: () => A.groupSheet(T.tr("Obbligazioni"), A.S.portfolio.positions.filter(p => { const e = T.ltEtf(p); return (e && e.bond) || p.type === "BOND"; }), 0) });
  if (look.unknownV > 0) out.push({ k: "__etf", v: look.unknownV, n: T.tr("ETF senza composizione"), c: BUCKET.etf, d: look.unknown.map(p => p.sym).join(", "), open: () => A.groupSheet(T.tr("ETF senza composizione"), look.unknown, 0) });
  if (look.othersV > 0) out.push({ k: "__misc", v: look.othersV, n: T.tr("Altri strumenti"), c: BUCKET.misc, d: look.others.map(p => p.sym).join(", "), open: () => A.groupSheet(T.tr("Altri strumenti"), look.others, 0) });
  return out;
};
const lookFoot = (card, look) => {
  const a = look.asOf ? T.fmt.date(look.asOf) : "-", b = look.asOfMax ? T.fmt.date(look.asOfMax) : a;
  card.appendChild(h("p.small.muted#lookFoot", { style: { margin: "10px 0 0" } }, (a === b ? T.tr("Composizione degli ETF al {d}, dai siti degli emittenti: cambia poco da un mese all'altro.", { d: a })
    : T.tr("Composizioni degli ETF tra il {a} e il {b}, dai siti degli emittenti: cambiano poco da un mese all'altro.", { a, b })) +
    (look.unknown.length ? " " + T.tr("Senza composizione nell'app: {l}, contati come un blocco unico.", { l: look.unknown.map(p => p.sym).join(", ") }) : "")));
};
const rowLi = (dot, title, pct, bar, sub, onClick) => h("div.li" + (onClick ? ".tap" : ""), onClick ? { onclick: onClick } : null, h("i.dot", { style: { background: dot } }),
  h("div.grow", h("div.row.between", h("span.t", title), h("b", pct)), bar, sub ? h("div.d", sub) : null), onClick ? h("span.muted", "\u203a") : null);

/* Esposizione reale (id interno corr; nella 1.10.0 si chiamava Correlazione): il peso vero di ogni azienda, titolo piu' quote dentro gli ETF */
A.pfCorr = card => {
  const S = A.S, look = T.pfLook(S), tot = look.tot;
  card.appendChild(h("p.sub", { style: { marginBlockStart: "10px" } }, T.tr("Quanto pesa davvero ogni azienda, contando anche le azioni dentro gli ETF. Le aziende sotto l'1% del portafoglio sono in Altre azioni.")));
  if (!look.all.length) { card.appendChild(h("div.empty", T.tr("Nessuna azione nel portafoglio"))); lookFoot(card, look); return; }
  /* in breve: concentrazione, il titolo piu' grande che hai anche dentro gli ETF e l'azienda piu' grande che hai solo dentro gli ETF */
  let both = null, only = null;
  for (const c of look.big) {
    if (c.direct > 0 && c.viaV > 0 && (!both || c.v > both.v)) both = c;
    if (c.direct <= 0 && c.viaV > 0 && (!only || c.v > only.v)) only = c;
  }
  const top5 = T.sum(look.big.slice(0, 5).map(c => c.v)) / tot, ins = [];
  if (look.big.length >= 5) ins.push(T.tr("Le prime 5 aziende sono il {p} del portafoglio.", { p: T.fmt.pct(top5) }));
  if (both) ins.push(T.tr("{n} pesa {b}: {a} come titolo e il resto dentro gli ETF.", { n: both.name, a: T.fmt.pct1(both.direct / tot), b: T.fmt.pct1(both.share) }));
  if (only) ins.push(T.tr("{n} pesa {b}, tutto dentro gli ETF.", { n: only.name, b: T.fmt.pct1(only.share) }));
  if (ins.length) card.appendChild(h("div.note#lookInsight", ins.join(" ")));
  const col = i => LOOK_PAL[i % LOOK_PAL.length];
  const rows = look.big.map((c, i) => ({ k: c.k, v: c.v, n: c.name, c: col(i), co: c }));
  if (look.other > 0) rows.push({ k: "__other", v: look.other, n: T.tr("Altre azioni"), c: BUCKET.other, d: T.tr("{n} aziende sotto l'1% e la parte piu' piccola degli ETF", { n: look.small.length }), open: () => A.lookOtherSheet(look) });
  rows.push(...bucketRows(look));
  card.appendChild(h("div", { style: { display: "flex", justifyContent: "center", marginBlockStart: "10px" } },
    T.donut(rows.map(r => ({ v: r.v, c: r.c, n: r.n, onClick: r.co ? () => A.lookSheet(r.co, look) : r.open })), A.pmK(tot), T.tr("totale"))));
  const max = Math.max(...look.big.map(c => c.share), 1e-9), list = h("div.list#lookList");
  for (const r of rows) {
    if (r.co) {
      const c = r.co, sy = symsOf(c);
      const sub = c.direct > 0 && c.viaV > 0 ? T.tr("{a} come titolo + {b} dentro gli ETF ({e})", { a: T.fmt.pct1(c.direct / tot), b: T.fmt.pct1(c.viaV / tot), e: sy.slice(0, 4).join(", ") })
        : c.direct > 0 ? T.tr("solo come titolo") : T.tr("dentro gli ETF ({e})", { e: sy.slice(0, 4).join(", ") });
      list.appendChild(rowLi(r.c, c.name + " \u00b7 " + c.k, T.fmt.pct1(c.share), twoBar(c.direct / tot / max, c.viaV / tot / max, r.c), sub, () => A.lookSheet(c, look)));
    } else list.appendChild(rowLi(r.c, r.n, T.fmt.pct1(r.v / tot), T.progress(r.v, tot, r.c), A.pm(r.v) + (r.d ? " \u00b7 " + r.d : ""), r.open));
  }
  card.appendChild(list);
  card.appendChild(h("div.legend", h("span", h("i.dot", { style: { background: "var(--ink)" } }), T.tr("come titolo")), h("span", h("i.dot", { style: { background: "var(--ink)", opacity: 0.42 } }), T.tr("dentro gli ETF"))));
  lookFoot(card, look);
};

/* Distribuzione: settori e industrie (GICS), aziende degli ETF comprese */
A.pfDistr = card => {
  const S = A.S, look = T.pfLook(S), tot = look.tot, mode = A.ui.pfDist || "settori";
  card.appendChild(h("p.sub", { style: { marginBlockStart: "10px" } }, T.tr("Le aziende, anche quelle dentro gli ETF, divise per settore e per industria (classificazione GICS). La parte degli ETF fuori dal dettaglio segue la ripartizione pubblicata dall'emittente.")));
  const ms = T.seg([["settori", T.tr("Settori")], ["industrie", T.tr("Industrie")]], mode, v => { A.ui.pfDist = v; A.render(); });
  ms.classList.add("mini"); ms.id = "distMode"; card.appendChild(h("div.row", { style: { justifyContent: "center", marginBlockStart: "4px" } }, ms));
  if (!look.all.length && !look.rest) { card.appendChild(h("div.empty", T.tr("Nessuna azione nel portafoglio"))); lookFoot(card, look); return; }
  let rows;
  if (mode === "settori") {
    rows = look.sectors.map(s => ({ k: s.k, v: s.v, n: T.ltSector(s.k === "?" ? null : s.k), c: T.ltSectorColor(s.k === "?" ? null : s.k),
      d: s.inds.filter(x => x.k !== "_rest" && x.k !== "?" && x.share >= 0.0005).slice(0, 2).map(x => T.ltIndustry(x.k) + " " + T.fmt.pct1(x.share)).join(", "), open: () => A.sectorSheet(s, look) }));
  } else {
    const top = look.industries.filter(x => x.k !== "?").slice(0, 12), restI = look.industries.filter(x => !top.includes(x));
    rows = top.map((x, i) => ({ k: x.k, v: x.v, n: T.ltIndustry(x.k), c: LOOK_PAL[i % LOOK_PAL.length], d: x.cos.slice(0, 3).map(c => c.k).join(", "), open: () => A.industrySheet(x, look) }));
    const rv = T.sum(restI.map(x => x.v));
    if (rv > 0) rows.push({ k: "__ind", v: rv, n: T.tr("Altre industrie"), c: "#B5AA97", d: T.tr("{n} industrie", { n: restI.length }), open: () => A.groupLookSheet(T.tr("Altre industrie"), restI.flatMap(x => x.cos), look) });
    if (look.rest > 0) rows.push({ k: "__rest", v: look.rest, n: T.tr("Aziende piu' piccole degli ETF"), c: BUCKET.other, d: T.tr("fuori dal dettaglio delle composizioni") });
  }
  rows.push(...bucketRows(look));
  card.appendChild(h("div", { style: { display: "flex", justifyContent: "center", marginBlockStart: "10px" } },
    T.donut(rows.map(r => ({ v: r.v, c: r.c, n: r.n, onClick: r.open })), A.pmK(tot), T.tr("totale"))));
  const list = h("div.list#distList"), max = Math.max(...rows.map(r => r.v), 1e-9);
  for (const r of rows) list.appendChild(rowLi(r.c, r.n, T.fmt.pct1(r.v / tot), T.progress(r.v, max, r.c), A.pm(r.v) + (r.d ? " \u00b7 " + r.d : ""), r.open));
  card.appendChild(list);
  lookFoot(card, look);
};

/* foglio di un'azienda: da dove arriva il suo peso */
A.lookSheet = (c, look) => {
  const P = A.S.portfolio, tot = look.tot, body = h("div");
  body.appendChild(h("div.big", A.pm(c.v)));
  body.appendChild(h("div.small.muted", T.tr("{p} del portafoglio", { p: T.fmt.pct1(c.share) }) + (c.sec ? " \u00b7 " + T.ltSector(c.sec) + (c.ind ? ", " + T.ltIndustry(c.ind) : "") : "")));
  const list = h("div.list", { style: { marginBlockStart: "10px" } });
  if (c.direct > 0) list.appendChild(h("div.li", h("div.grow", h("div.t", T.tr("Azioni {s} nel portafoglio", { s: c.k })), T.progress(c.direct, c.v, "var(--brand)"), h("div.d", T.fmt.pct1(c.direct / tot) + T.tr(" del portafoglio"))), h("div.a", A.pm(c.direct))));
  for (const [sym, v] of Object.entries(c.via).sort((a, b) => b[1] - a[1])) {
    const pos = (P.positions || []).find(p => p.sym === sym), w = pos && pos.value ? v / pos.value : null;
    list.appendChild(h("div.li", h("div.grow", h("div.t", T.tr("Dentro {e}", { e: sym })), T.progress(v, c.v, "var(--accent)"),
      h("div.d", (w != null ? T.tr("{w} dell'ETF", { w: T.fmt.pct1(w) }) + " \u00b7 " : "") + T.fmt.pct1(v / tot) + T.tr(" del portafoglio"))), h("div.a", A.pm(v))));
  }
  body.appendChild(list);
  if (c.viaV > 0 && c.direct > 0) body.appendChild(h("p.small.muted", T.tr("Come titolo pesa {a}; con gli ETF arriva a {b}.", { a: T.fmt.pct1(c.direct / tot), b: T.fmt.pct1(c.share) })));
  T.sheet(c.name + " (" + c.k + ")", body, [h("button.btn.primary", { type: "button", onclick: () => T.closeSheet() }, T.tr("Chiudi"))]);
};
/* elenco di aziende (Altre azioni, un'industria, un gruppo di industrie) */
A.groupLookSheet = (title, cos, look, extra) => {
  const tot = look.tot, list = h("div.list"), MAX = 60;
  const arr = cos.slice().sort((a, b) => b.v - a.v);
  arr.slice(0, MAX).forEach(c => list.appendChild(h("div.li.tap", { onclick: () => A.lookSheet(c, look) }, h("div.grow", h("div.t", c.name + " \u00b7 " + c.k),
    h("div.d", T.fmt.pct2(c.share) + T.tr(" del portafoglio"))), h("div.a", A.pm(c.v)))));
  const body = h("div", h("div.big", A.pm(T.sum(arr.map(c => c.v)) + (extra ? extra.v : 0))), extra ? h("p.small.muted", extra.text) : null, list);
  if (arr.length > MAX) body.appendChild(h("p.small.muted", T.tr("E altre {n} aziende.", { n: arr.length - MAX })));
  T.sheet(title, body, [h("button.btn.primary", { type: "button", onclick: () => T.closeSheet() }, T.tr("Chiudi"))]);
};
A.lookOtherSheet = look => A.groupLookSheet(T.tr("Altre azioni"), look.small, look, look.rest > 0 ? { v: look.rest, text: T.tr("Comprende {r} di aziende piu' piccole dentro gli ETF, fuori dal dettaglio delle composizioni ({e}).", { r: A.pm(look.rest), e: Object.keys(look.restBy).join(", ") }) } : null);
A.industrySheet = (x, look) => A.groupLookSheet(T.ltIndustry(x.k) + " \u00b7 " + T.fmt.pct1(x.share), x.cos, look);
A.sectorSheet = (s, look) => {
  const tot = look.tot, body = h("div", h("div.big", A.pm(s.v)), h("div.small.muted", T.tr("{p} del portafoglio", { p: T.fmt.pct1(s.share) })));
  const list = h("div.list", { style: { marginBlockStart: "10px" } });
  for (const x of s.inds) {
    const name = x.k === "_rest" ? T.tr("Aziende piu' piccole degli ETF") : T.ltIndustry(x.k === "?" ? null : x.k);
    list.appendChild(h("div.li" + (x.cos.length ? ".tap" : ""), x.cos.length ? { onclick: () => A.groupLookSheet(name, x.cos, look) } : null,
      h("div.grow", h("div.row.between", h("span.t", name), h("b", T.fmt.pct1(x.v / tot))), T.progress(x.v, s.v, T.ltSectorColor(s.k === "?" ? null : s.k)),
        h("div.d", x.cos.length ? x.cos.slice(0, 4).map(c => c.k).join(", ") : T.tr("fuori dal dettaglio delle composizioni"))), x.cos.length ? h("span.muted", "\u203a") : null));
  }
  body.appendChild(list);
  T.sheet(T.ltSector(s.k === "?" ? null : s.k), body, [h("button.btn.primary", { type: "button", onclick: () => T.closeSheet() }, T.tr("Chiudi"))]);
};

/* foglio di una posizione */
A.posSheet = p => {
  const S = A.S, P = S.portfolio, pp = p.cost ? p.pnl / p.cost : null;
  const row = (l, v) => h("div.row.between", { style: { paddingBlock: "6px", borderBlockEnd: "1px solid var(--line)" } }, h("span.muted", l), h("b", v));
  T.sheet(p.sym, h("div",
    h("p.muted", p.desc),
    h("div.big", A.pm(p.value)), h("div.small.muted", T.fmt.pct1(p.value / (P.nav || 1)) + T.tr(" del portafoglio")),
    h("div", { style: { marginBlockStart: "12px" } },
      row(T.tr("Quantita'"), T.fmt.n2(p.qty).replace(/[.,]00$/, "")),
      row(T.tr("Prezzo"), T.fmt.n2(p.price) + " " + p.cur),
      row(T.tr("Valore in {c}", { c: p.cur }), T.fmt.n0(p.valueLoc) + " " + p.cur),
      p.cost ? row(T.tr("Costo di acquisto"), A.pm(p.cost)) : null,
      p.cost ? row(T.tr("Guadagno non realizzato"), h("span", { class: p.pnl >= 0 ? "ok" : "bad" }, sign(p.pnl) + A.pm(Math.abs(p.pnl)) + (pp != null ? " (" + pctTxt(pp) + ")" : ""))) : null,
      row(T.tr("Tipo"), typeName(p.type)),
      p.isin ? row("ISIN", p.isin) : null,
      p.exch ? row(T.tr("Borsa"), p.exch) : null)),
    [h("button.btn.primary", { type: "button", onclick: () => T.closeSheet() }, T.tr("Chiudi"))]);
};
/* foglio di un gruppo (tipo, valuta, altri) */
A.groupSheet = (title, items, cash) => {
  const tot = T.sum(items.map(p => p.value)) + (cash || 0);
  const body = h("div", h("div.big", A.pm(tot)));
  const list = h("div.list");
  items.slice().sort((a, b) => b.value - a.value).forEach(p => list.appendChild(h("div.li.tap", { onclick: () => A.posSheet(p) }, h("div.grow", h("div.t", p.sym + " \u00b7 " + p.desc), h("div.d", T.fmt.pct1(p.value / (tot || 1)))), h("div.a", A.pm(p.value)))));
  if (cash) list.appendChild(h("div.li", h("div.grow", h("div.t", T.tr("Liquidita'"))), h("div.a", A.pm(cash))));
  body.appendChild(list);
  T.sheet(title, body, [h("button.btn.primary", { type: "button", onclick: () => T.closeSheet() }, T.tr("Chiudi"))]);
};

/* ---------- Altro > Interactive Brokers ---------- */
A.renderIbkr = card => {
  const S = A.S, P = S.portfolio, B = S.bank, member = A.isMember && A.isMember();
  card.appendChild(h("h2", T.tr("Interactive Brokers")));
  card.appendChild(h("p.sub", T.tr("Posizioni, liquidita', valore nel tempo e dividendi dal report Flex di Interactive Brokers, in sola lettura. Il token resta nel servizio myFinances (Worker su Cloudflare). La guida completa e' nel file GUIDA-INTERACTIVE-BROKERS.md.")));
  if (T.pfHas(S)) card.appendChild(h("div.note" + (P.lastError ? ".warn" : ""), h("b", T.tr("Collegato")), h("div", T.tr("Dati al {d}, aggiornato {t}", { d: T.fmt.date(P.date), t: A.relTime(P.lastSync) })), P.lastError ? h("div.bad", P.lastError) : null));
  else if (P && P.lastError) card.appendChild(h("div.note.warn", P.lastError));
  if (!T.privateAccess(S)) {
    card.appendChild(h("div.note.warn", T.tr("Interactive Brokers usa le funzioni personali del servizio myFinances: serve il codice di accesso personale.")));
    card.appendChild(h("button.btn", { type: "button", style: { marginBlockStart: "10px" }, onclick: () => A.go("altro", "avanzate") }, T.tr("Apri le impostazioni avanzate")));
    return;
  }
  if (!member) {
    const steps = [
      [T.tr("1 \u00b7 Crea la Flex Query"), [T.tr("In Interactive Brokers: Performance & Reports, poi Flex Queries, poi + accanto a Activity Flex Query."),
        T.tr("Sezioni: Account Information, Open Positions (opzione Summary), Cash Report, Net Asset Value (NAV) in Base, Cash Transactions (Dividends, Withholding Tax, Payment In Lieu Of Dividends, Deposits & Withdrawals). In ciascuna scegli Select All."),
        T.tr("Formato XML, periodo Last 365 Calendar Days. Salva e annota il numero (Query ID).")]],
      [T.tr("2 \u00b7 Attiva il Flex Web Service"), [T.tr("Flex Queries, poi Flex Web Service Configuration: attivalo, scegli la scadenza piu' lunga, lascia vuoto il campo IP e genera il token."),
        T.tr("Il token scade: segna qui sotto la data, l'app ti avvisa 14 giorni prima.")]],
      [T.tr("3 \u00b7 Inseriscili nel servizio"), [T.tr("In Cloudflare, Worker del servizio myFinances, Settings, Variables and Secrets: IBKR_TOKEN (Secret) con il token e IBKR_QUERY_ID (Text) con il numero."),
        T.tr("Poi premi Deploy: il servizio deve essere alla versione 2.0.0 (file ponte/worker.js).")]]];
    for (const [t, lines] of steps) card.appendChild(h("details.acc", { open: T.pfHas(S) ? null : "" }, h("summary", t), h("div.acc-in", lines.map(l => h("p.small", l)))));
    const tu = h("input", { type: "date", value: (P && P.tokenUntil) || "", "aria-label": T.tr("Il token scade il") });
    tu.addEventListener("change", () => { S.portfolio = S.portfolio || T.pfDefaults(); S.portfolio.tokenUntil = tu.value || null; A.save(); });
    card.appendChild(h("div.field", { style: { marginBlockStart: "12px" } }, h("label", T.tr("Il token scade il")), tu));
  }
  card.appendChild(h("div.row.wrap", { style: { marginBlockStart: "8px" } },
    h("button.btn.primary", { type: "button", disabled: !!A._pfBusy, onclick: async () => { S.portfolio = S.portfolio || T.pfDefaults(); await A.pfSync(false); } }, A._pfBusy ? T.tr("Scarico il report...") : T.pfHas(S) ? T.tr("Aggiorna ora") : T.tr("Scarica il portafoglio")),
    T.pfHas(S) ? h("button.btn", { type: "button", onclick: () => A.openPf() }, T.tr("Apri il portafoglio")) : null));
  if (A._pfBusy) card.appendChild(h("p.small.muted", T.tr("Interactive Brokers prepara il report: di solito servono da 5 a 20 secondi.")));
  if (P) {
    card.appendChild(h("label.row", { style: { marginBlock: "12px 4px" } }, h("input", { type: "checkbox", checked: P.auto !== false, onchange: e => { P.auto = e.target.checked; A.save(); } }), T.tr("Aggiorna da solo all'apertura (al massimo ogni 12 ore)")));
    if (!member && T.pfHas(S)) card.appendChild(h("button.btn.danger", { type: "button", style: { marginBlockStart: "8px" }, onclick: async () => {
      if (!(await T.confirm(T.tr("Togliere il portafoglio?"), T.tr("Posizioni e storico vengono cancellati dall'app. Il FIRE torna al valore inserito a mano. Il token resta nel servizio finche' non lo togli tu."), T.tr("Togli"), true))) return;
      if (S.fire.ibkrLink) { S.fire.investable = Math.round(T.investableNow(S)); S.fire.ibkrLink = false; }
      S.portfolio = null; A.fire.key = ""; A.save(); A.render();
    } }, T.tr("Togli il portafoglio")));
  }
};
})();
