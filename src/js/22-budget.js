/* myFinances on FIRE · schermata Budget */
"use strict";
(function () {
const h = T.h, A = T.A;

A.applyPreset = kind => {
  const S = A.S, p = T.presetBudget(S, kind);
  S.categories.forEach(c => c.budget = p[c.id] || 0);
  S.budget.preset = kind;
};

const PRESETS = ["attuale", "realistico", "ambizioso"];

A.renderBudget = main => {
  const S = A.S, av = T.averages(S);
  if (!S.categories.some(c => +c.budget > 0) && av.cov) A.applyPreset("realistico");
  const pic = T.picture(S);
  /* riepilogo */
  const res = h("div.card");
  main.appendChild(res);
  const fillRes = () => {
    const p = T.picture(S); T.clear(res);
    res.appendChild(h("h2", T.tr("Il vostro budget")));
    res.appendChild(h("div.kpis", T.kpi(T.tr("A settimana"), A.money(p.weeklyCap), T.tr("spese di tutti i giorni")), T.kpi(T.tr("Al giorno"), A.money(p.dailyCap), T.tr("in media")),
      T.kpi(T.tr("Totale al mese"), A.money(p.plan.total), T.tr("fissi ") + T.fmt.k(p.plan.fixed) + T.tr(" + spese ") + T.fmt.k(p.plan.variable)),
      T.kpi(T.tr("Tasso di risparmio"), p.ratePlan == null ? "-" : T.fmt.pct(p.ratePlan), p.rateNow == null ? T.tr("inserisci il reddito") : T.tr("oggi ") + T.fmt.pct(p.rateNow), p.ratePlan != null && p.rateNow != null && p.ratePlan >= p.rateNow ? "ok" : null)));
    const delta = p.yearlyDelta;
    res.appendChild(h("p", { style: { marginBlock: "12px 4px" } }, delta >= 0 ? h("span", T.tr("Rispetto alle abitudini di oggi") + (T.hasNextFixed(S) ? T.tr(" (con i costi fissi futuri)") : "") + T.tr(" risparmiate "), h("b.ok", A.money(delta) + T.tr(" all'anno")), ".") : h("span", T.tr("Questo budget costa "), h("b.bad", A.money(-delta) + T.tr(" all'anno")), T.tr(" in piu' delle abitudini di oggi."))));
    const fx = h("div.small.muted"); res.appendChild(fx);
    A.budgetFire(fx);
  };
  /* punto di partenza: il budget di ogni voce viene dalle vostre medie */
  const legacy = !PRESETS.includes(S.budget.preset);
  main.appendChild(h("div.card#presetCard", h("h2", T.tr("Punto di partenza")), h("p.sub", T.tr("Attuale = la vostra media. Realistico e Ambizioso tagliano soprattutto le spese non essenziali.")),
    T.seg([["attuale", T.tr("Attuale")], ["realistico", T.tr("Realistico")], ["ambizioso", T.tr("Ambizioso")]], S.budget.preset, v => { A.applyPreset(v); A.changed(); }),
    legacy ? h("p.small.muted", { style: { margin: "10px 0 0" } }, T.tr("Oggi il budget e' quello che avevi impostato a mano. Scegli un punto di partenza per ricalcolarlo dalle vostre medie.")) : null));
  /* budget e speso, mese per mese, voce per voce */
  A.budgetMonthCard(main);
  /* fissi e reddito */
  const fxNow = T.fixedMonthly(S, false), fxNext = T.fixedMonthly(S, true);
  main.appendChild(h("div.card", h("h2", T.tr("Costi fissi e reddito")),
    h("div.li", h("div.grow", h("div.t", T.tr("Costi fissi")), h("div.d", T.hasNextFixed(S) ? T.tr("Oggi ") + A.money(fxNow.cost) + T.tr(", dal ") + T.fmt.month(T.nextFixedFrom(S)) + " " + A.money(fxNext.cost) : S.fixed.length + T.tr(" voci"))), h("button.btn", { type: "button", onclick: () => A.go("altro", "fissi") }, T.tr("Modifica"))),
    h("div.li", h("div.grow", h("div.t", T.tr("Reddito netto al mese")), h("div.d", pic.income ? A.money(pic.income) : T.tr("non inserito"))), h("button.btn", { type: "button", onclick: () => A.go("altro", "profilo") }, T.tr("Modifica"))),
    fxNow.save ? h("div.small.muted", T.tr("Risparmio automatico (per esempio 3a): ") + A.money(fxNow.save) + T.tr(" al mese, non conteggiato come spesa.")) : null));
  fillRes();
};

/* differenza breve per le caselle dei mesi: +512, -1,2k */
const shortDiff = v => (v > 0.5 ? "+" : v < -0.5 ? "\u2212" : "") + (Math.abs(v) >= 1000 ? T.fmt.k(Math.abs(v)) : T.fmt.n0(Math.abs(v)));

/* spese di tutti i giorni: quanto dovevate spendere e quanto avete speso davvero, voce per voce, un mese alla volta */
A.budgetMonthCard = main => {
  const S = A.S, months = T.budgetMonths(S), cur = T.today().slice(0, 7);
  const card = h("div.card#budgetMonth", h("h2", T.tr("Spese di tutti i giorni: budget e speso")));
  main.appendChild(card);
  if (!months.length) { card.appendChild(h("p.muted", T.tr("Importa i movimenti per confrontarli con il budget."))); return; }
  /* di base l'ultimo mese finito; il mese in corso si vede con la freccia a destra */
  const lastFull = months.filter(m => m < cur).pop() || months[months.length - 1];
  const mk = A.ui.budgetMonth && months.includes(A.ui.budgetMonth) ? A.ui.budgetMonth : lastFull;
  const idx = months.indexOf(mk), r = T.monthVsBudget(S, mk);
  const go = m => { A.ui.budgetMonth = m; A.render(); };
  card.appendChild(h("p.sub", T.tr("Quanto dovevate spendere e quanto avete speso davvero, voce per voce. Le frecce e le caselle cambiano mese.")));
  /* mese scelto */
  card.appendChild(h("div.row.between#bmNav",
    h("button.btn.ghost", { type: "button", "aria-label": T.tr("Mese precedente"), disabled: idx <= 0, onclick: () => go(months[idx - 1]) }, "\u2039"),
    h("div", { style: { textAlign: "center" } }, h("div", { style: { fontWeight: 650 } }, T.fmt.month(mk)),
      h("div.small.muted", r.partial ? (mk === cur ? T.tr("mese in corso, {n} giorni su {d}", { n: r.covered, d: r.days }) : T.tr("dati per {n} giorni su {d}", { n: r.covered, d: r.days })) : T.tr("mese completo"))),
    h("button.btn.ghost", { type: "button", "aria-label": T.tr("Mese successivo"), disabled: idx >= months.length - 1, onclick: () => go(months[idx + 1]) }, "\u203a")));
  /* gli ultimi mesi in una riga: verde nel budget, rosso fuori */
  const end = idx >= months.length - 6 ? months.length - 1 : idx, start = Math.max(0, end - 5);
  const strip = h("div.mstrip#bmStrip", { role: "group", "aria-label": T.tr("Ultimi mesi") });
  for (let i = start; i <= end; i++) {
    const m = months[i], x = i === idx ? r : T.monthVsBudget(S, m), none = !x.covered;
    strip.appendChild(h("button", { type: "button", class: (none ? "none" : x.over ? "bad" : "ok") + (m === mk ? " on" : "") + (x.partial ? " part" : ""), "aria-pressed": m === mk ? "true" : "false",
      "aria-label": T.fmt.month(m) + ": " + (none ? T.tr("nessun dato") : x.over ? T.tr("fuori budget") : T.tr("nel budget")), onclick: () => go(m) },
      h("span.m", T.fmt.monthShort(m)), h("span.v", none ? "-" : shortDiff(x.diff))));
  }
  card.appendChild(strip);
  if (!r.covered) {
    card.appendChild(h("div.empty", T.tr("Nessun movimento importato per questo mese.")));
    return;
  }
  /* totale del mese */
  const ref = r.partial ? r.target : r.budget;
  card.appendChild(h("div.row.between", { style: { alignItems: "flex-end", marginBlockStart: "14px" } },
    h("div", h("div.big", A.money(r.spent)), h("div.small.muted", r.partial ? T.tr("speso su {b} a oggi", { b: A.money(r.target) }) : T.tr("speso su {b} di budget", { b: A.money(r.budget) }))),
    r.budget > 0 ? h("span.pill." + (r.over ? "bad" : "ok"), r.over ? T.tr("Fuori budget") : T.tr("Nel budget")) : null));
  if (r.budget > 0) {
    card.appendChild(h("div", { style: { marginBlockStart: "8px" } }, T.progress(r.spent, Math.max(r.budget, r.spent), r.over ? "var(--bad)" : "var(--ok)", ref)));
    const overs = r.rows.filter(x => x.over).sort((a, b) => b.diff - a.diff);
    card.appendChild(h("p.small", { style: { margin: "8px 0 0" } }, h("b", { class: r.over ? "bad" : "ok" }, r.over ? T.tr("{v} oltre il budget", { v: A.money(r.diff) }) : T.tr("{v} sotto il budget", { v: A.money(-r.diff) })),
      ". " + T.tr("Voci nel budget: {a} su {b}.", { a: r.rows.length - r.overN, b: r.rows.length }),
      overs.length ? h("span.muted", " " + T.tr("Fuori: {l}.", { l: overs.slice(0, 3).map(x => A.cat(x.id).name + " +" + T.fmt.n0(x.diff)).join(", ") })) : null));
  }
  /* voce per voce: la tacca e' il budget (nel mese in corso, la parte di budget dei giorni passati) */
  const list = h("div.list", { style: { marginBlockStart: "8px" } });
  const from = mk + "-" + String(r.first).padStart(2, "0"), to = mk + "-" + String(Math.max(r.first, r.elapsed)).padStart(2, "0");
  for (const x of r.rows) {
    const c = A.cat(x.id), refC = r.partial ? x.target : x.budget, max = Math.max(x.budget, x.spent, 1);
    const note = !x.budget ? T.tr("nessun budget") : x.over ? T.tr("{v} oltre", { v: A.money(x.spent - refC) }) : T.tr("{v} sotto", { v: A.money(refC - x.spent) });
    list.appendChild(h("div.li.tap", { onclick: () => A.spendSheet({ title: c.name + " \u00b7 " + T.fmt.month(mk), from, to, cat: x.id }) }, h("i.dot", { style: { background: c.color } }),
      h("div.grow", h("div.row.between", h("span.t", c.name), h("span.a", h("b", { class: x.over ? "bad" : "" }, T.fmt.n0(x.spent)), h("span.muted", " / " + T.fmt.n0(r.partial ? x.target : x.budget)))),
        T.progress(x.spent, max, x.over ? "var(--bad)" : "var(--ok)", x.budget ? refC : null),
        h("div.d", { class: x.over ? "bad" : "" }, note + (r.partial && x.budget ? T.tr(" a oggi (budget del mese {b})", { b: T.fmt.n0(x.budget) }) : ""))),
      h("span.muted", "\u203a")));
  }
  if (!r.rows.length) list.appendChild(h("div.empty", T.tr("Nessuna spesa e nessun budget in questo mese")));
  card.appendChild(list);
};

/* effetto del budget sull'eta' FIRE: due simulazioni rapide (abitudini di oggi e budget) */
let bfTimer = null;
A.budgetFire = el => {
  const S = A.S; if (!S.fire.birthYear) { el.textContent = T.tr("Per vedere l'effetto sul FIRE, inserisci eta' e patrimonio nella sezione FIRE."); return; }
  el.textContent = T.tr("Calcolo dell'effetto sul FIRE...");
  clearTimeout(bfTimer);
  bfTimer = setTimeout(() => {
    try {
      const sims = 600;
      const a = T.simulateFire(S, { sims, useBudget: false }), b = T.simulateFire(S, { sims, useBudget: true });
      const fa = a.fireAge, fb = b.fireAge;
      if (fa == null || fb == null) { el.textContent = T.tr("Con questi numeri il FIRE resta oltre i 70 anni in almeno uno dei due casi."); return; }
      const d = fa - fb;
      el.textContent = T.tr("Eta' FIRE stimata: ") + T.fmt.n1(fb) + T.tr(" anni con questo budget, ") + T.fmt.n1(fa) + T.tr(" con le abitudini di oggi (") + (d >= 0 ? T.fmt.n1(d) + T.tr(" anni prima") : T.fmt.n1(-d) + T.tr(" anni dopo")) + T.tr("). Probabilita' richiesta ") + T.fmt.pct(b.conf) + ".";
    } catch (e) { el.textContent = ""; }
  }, 350);
};
})();
