/* myFinances on FIRE · grafici SVG leggeri, disegnati sul telefono */
"use strict";
(function () {
const W = el => Math.max(260, Math.min(720, (el && el.clientWidth) || 340));
const svgBox = (w, h, label) => { label = T.tr(label); const s = T.s("svg", { viewBox: `0 0 ${w} ${h}`, class: "chart", role: "img", "aria-label": label, width: "100%", height: h }); T.s("title", {}, s).textContent = label; return s; };
const txt = (svg, x, y, s, a) => { const t = T.s("text", Object.assign({ x, y }, a || {}), svg); t.textContent = T.tr(String(s)); return t; };
const nice = raw => { const p = Math.pow(10, Math.floor(Math.log10(Math.max(raw, 1e-9)))), f = raw / p; return (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * p; };
T.nice = nice;
const paint = (svg, c) => c;

/* anello di avanzamento */
T.ring = (pct, main, sub, color) => {
  const s = svgBox(132, 132, main + " " + (sub || "")), r = 54, c = 2 * Math.PI * r, p = T.clamp(pct, 0, 1);
  T.s("circle", { cx: 66, cy: 66, r, fill: "none", stroke: "var(--soft)", "stroke-width": 14 }, s);
  T.s("circle", { cx: 66, cy: 66, r, fill: "none", stroke: color || "var(--brand2)", "stroke-width": 14, "stroke-linecap": "round", "stroke-dasharray": `${(c * p).toFixed(1)} ${c.toFixed(1)}`, transform: "rotate(-90 66 66)" }, s);
  txt(s, 66, 66, main, { "text-anchor": "middle", class: "lbl-strong", style: "font-size:20px" });
  if (sub) txt(s, 66, 86, sub, { "text-anchor": "middle", style: "font-size:11px" });
  return s;
};

/* colonne (anche impilate) con linea di riferimento */
T.columns = (host, items, opt) => {
  opt = opt || {};
  const w = W(host), h = opt.h || 200, L = 44, R = 8, Tp = 12, B = 24, iw = w - L - R, ih = h - Tp - B;
  const s = svgBox(w, h, opt.label || T.tr("grafico a colonne"));
  const max = Math.max(opt.ref || 0, ...items.map(it => T.sum((it.parts || [{ v: it.v }]).map(p => Math.max(0, p.v)))), 1);
  const step = nice(max / 4), top = Math.ceil(max / step) * step;
  for (let v = 0; v <= top + 1e-9; v += step) { const y = Tp + ih - v / top * ih; T.s("line", { x1: L, x2: w - R, y1: y, y2: y, stroke: "var(--line)" }, s); txt(s, L - 6, y + 4, T.fmt.k(v), { "text-anchor": "end" }); }
  const bw = iw / Math.max(1, items.length), gap = Math.min(10, bw * 0.25), every = Math.max(1, Math.ceil(items.length / (opt.maxLabels || 8)));
  items.forEach((it, i) => {
    let y = Tp + ih; const x = L + i * bw + gap / 2;
    for (const p of it.parts || [{ v: it.v, c: it.c }]) {
      if (p.v <= 0) continue; const hh = p.v / top * ih; y -= hh;
      const r = T.s("rect", { x, y, width: Math.max(2, bw - gap), height: hh, fill: paint(s, p.c || "var(--brand2)"), rx: 2 }, s);
      const tt = T.s("title", {}, r); tt.textContent = (it.title || it.l) + (p.n ? " · " + T.tr(p.n) : "") + ": " + T.fmt.money(p.v);
    }
    if (it.l && i % every === 0) txt(s, x + (bw - gap) / 2, h - 7, it.l, { "text-anchor": "middle" });
    if (opt.onClick) { const hit = T.s("rect", { x: L + i * bw, y: Tp, width: bw, height: ih, fill: "transparent", style: "cursor:pointer", class: "hit" }, s); hit.addEventListener("click", () => opt.onClick(it, i)); }
  });
  if (opt.ref) { const y = Tp + ih - opt.ref / top * ih; T.s("line", { x1: L, x2: w - R, y1: y, y2: y, stroke: "var(--bad)", "stroke-dasharray": "5 4", "stroke-width": 1.6 }, s); txt(s, w - R, y - 4, opt.refLabel || "", { "text-anchor": "end", style: "fill:var(--bad);font-size:11px" }); }
  return s;
};

/* ciambella */
T.donut = (items, center, sub) => {
  const s = svgBox(180, 180, "composizione"), tot = T.sum(items.map(i => Math.max(0, i.v))) || 1;
  let a = -Math.PI / 2; const R = 80, r = 52;
  for (const it of items) {
    if (it.v <= 0) continue;
    const da = it.v / tot * Math.PI * 2, a2 = a + da - (items.length > 1 ? 0.012 : 0);
    const p = (ang, rad) => [90 + rad * Math.cos(ang), 90 + rad * Math.sin(ang)];
    const large = da > Math.PI ? 1 : 0, [x1, y1] = p(a, R), [x2, y2] = p(a2, R), [x3, y3] = p(a2, r), [x4, y4] = p(a, r);
    const path = da >= Math.PI * 2 - 0.02 ? `M90 10 A80 80 0 1 1 89.9 10 L89.9 38 A52 52 0 1 0 90 38Z` : `M${x1} ${y1} A${R} ${R} 0 ${large} 1 ${x2} ${y2} L${x3} ${y3} A${r} ${r} 0 ${large} 0 ${x4} ${y4}Z`;
    const el = T.s("path", { d: path, fill: it.c }, s); T.s("title", {}, el).textContent = it.n + ": " + T.fmt.money(it.v) + " (" + T.fmt.pct(it.v / tot) + ")";
    if (it.onClick) { el.style.cursor = "pointer"; el.addEventListener("click", it.onClick); }
    a += da;
  }
  txt(s, 90, 90, center, { "text-anchor": "middle", class: "lbl-strong", style: "font-size:17px" });
  if (sub) txt(s, 90, 108, sub, { "text-anchor": "middle" });
  return s;
};

/* linea con soglia (probabilita' per eta') */
T.lineChart = (host, xs, ys, opt) => {
  opt = opt || {};
  const w = W(host), h = opt.h || 210, L = 40, R = 10, Tp = 12, B = 26, iw = w - L - R, ih = h - Tp - B;
  const s = svgBox(w, h, opt.label || "grafico");
  const x0 = xs[0], x1 = xs[xs.length - 1], X = x => L + (x - x0) / Math.max(1, x1 - x0) * iw, Y = v => Tp + ih - v * ih;
  for (const v of [0, 0.25, 0.5, 0.75, 1]) { T.s("line", { x1: L, x2: w - R, y1: Y(v), y2: Y(v), stroke: "var(--line)" }, s); txt(s, L - 6, Y(v) + 4, T.fmt.pct(v), { "text-anchor": "end" }); }
  const stepX = Math.max(1, Math.round((x1 - x0) / 7));
  for (let x = x0; x <= x1; x += stepX) txt(s, X(x), h - 8, String(x), { "text-anchor": "middle" });
  if (opt.thr != null) { T.s("line", { x1: L, x2: w - R, y1: Y(opt.thr), y2: Y(opt.thr), stroke: "var(--muted)", "stroke-dasharray": "5 4" }, s); txt(s, w - R, Y(opt.thr) + 13, opt.thrLabel || "", { "text-anchor": "end", style: "fill:var(--muted)" }); }
  T.s("polyline", { points: xs.map((x, i) => X(x).toFixed(1) + "," + Y(ys[i]).toFixed(1)).join(" "), fill: "none", stroke: "var(--accent2)", "stroke-width": 2.5, "stroke-linejoin": "round" }, s);
  if (opt.mark != null) { T.s("line", { x1: X(opt.mark), x2: X(opt.mark), y1: Tp, y2: Tp + ih, stroke: "var(--muted)", "stroke-width": 1.2, "stroke-dasharray": "3 3" }, s); txt(s, X(opt.mark) + 4, Tp + ih * 0.55, opt.markLabel || "", { style: "fill:var(--muted);font-size:11px" }); }
  if (opt.sel != null && xs.includes(opt.sel)) {
    const i = xs.indexOf(opt.sel), xx = X(opt.sel), right = xx > L + iw * 0.7;
    T.s("line", { x1: xx, x2: xx, y1: Tp, y2: Tp + ih, stroke: "var(--brand)", "stroke-width": 2 }, s);
    T.s("circle", { cx: xx, cy: Y(ys[i]), r: 5.5, fill: "var(--brand)", stroke: "var(--card)", "stroke-width": 2 }, s);
    /* a destra della scelta la curva e' alta: etichetta in basso; a sinistra e' bassa: etichetta in alto */
    txt(s, xx + (right ? -6 : 6), right ? Tp + 12 : Tp + ih - 10, opt.selLabel || "", { "text-anchor": right ? "end" : "start", style: "fill:var(--brand);font-weight:700;font-size:12px" });
  }
  if (opt.onClick) {
    const hit = T.s("rect", { x: L, y: Tp, width: iw, height: ih, fill: "transparent", style: "cursor:pointer", class: "hit" }, s);
    hit.addEventListener("click", e => { const r = s.getBoundingClientRect(), vx = (e.clientX - r.left) / Math.max(1, r.width) * w; opt.onClick(Math.round(T.clamp(x0 + (vx - L) / iw * (x1 - x0), x0, x1))); });
  }
  return s;
};

/* ventaglio del patrimonio (percentili) */
T.fanChart = (host, bands, opt) => {
  opt = opt || {};
  const w = W(host), h = opt.h || 230, L = 48, R = 10, Tp = 12, B = 26, iw = w - L - R, ih = h - Tp - B;
  const s = svgBox(w, h, T.tr("patrimonio nel tempo"));
  /* scala sulla mediana: le code alte crescono troppo e schiaccerebbero il grafico */
  const focus = bands.filter(b => !opt.retire || b.age <= opt.retire + 15);
  const max = Math.max(...focus.map(b => b.p75), 1) * 1.1, step = nice(max / 4), top = Math.ceil(max / step) * step;
  const a0 = bands[0].age, a1 = bands[bands.length - 1].age;
  const X = a => L + (a - a0) / Math.max(1, a1 - a0) * iw, Y = v => Tp + ih - Math.min(v, top) / top * ih;
  for (let v = 0; v <= top + 1e-9; v += step) { T.s("line", { x1: L, x2: w - R, y1: Y(v), y2: Y(v), stroke: "var(--line)" }, s); txt(s, L - 6, Y(v) + 4, T.fmt.k(v), { "text-anchor": "end" }); }
  const area = (lo, hi, fill) => T.s("path", { d: "M" + bands.map(b => X(b.age) + "," + Y(b[hi])).join(" L") + " L" + bands.slice().reverse().map(b => X(b.age) + "," + Y(b[lo])).join(" L") + "Z", fill, stroke: "none" }, s);
  area("p10", "p90", "var(--fan1)"); area("p25", "p75", "var(--fan2)");
  const inTop = bands.filter(b => b.p50 <= top);
  T.s("polyline", { points: inTop.map(b => X(b.age) + "," + Y(b.p50)).join(" "), fill: "none", stroke: "var(--brand2)", "stroke-width": 2.5 }, s);
  if (inTop.length < bands.length) { const last = inTop[inTop.length - 1] || bands[0]; txt(s, X(last.age) - 4, Tp + 26, T.tr("↑ continua a salire"), { "text-anchor": "end", style: "fill:var(--brand2);font-size:11px" }); }
  T.s("polyline", { points: bands.map(b => X(b.age) + "," + Y(b.p10)).join(" "), fill: "none", stroke: "var(--bad)", "stroke-width": 1.4, "stroke-dasharray": "4 3" }, s);
  const stepX = Math.max(1, Math.round((a1 - a0) / 7));
  for (let a = a0; a <= a1; a += stepX) txt(s, X(a), h - 8, String(a), { "text-anchor": "middle" });
  if (opt.retire) { T.s("line", { x1: X(opt.retire), x2: X(opt.retire), y1: Tp, y2: Tp + ih, stroke: "var(--brand)", "stroke-width": 2 }, s); txt(s, X(opt.retire) + 4, Tp + 12, T.tr("FIRE a ") + opt.retire, { style: "fill:var(--brand);font-weight:650" }); }
  if (opt.pick != null) {
    const b = bands.find(x => x.age === opt.pick);
    if (b) { T.s("line", { x1: X(b.age), x2: X(b.age), y1: Tp, y2: Tp + ih, stroke: "var(--ink)", "stroke-width": 1.2, "stroke-dasharray": "3 3" }, s);
      T.s("circle", { cx: X(b.age), cy: Y(b.p50), r: 4.5, fill: "var(--brand2)", stroke: "var(--card)", "stroke-width": 2 }, s);
      T.s("circle", { cx: X(b.age), cy: Y(b.p10), r: 4, fill: "var(--bad)", stroke: "var(--card)", "stroke-width": 2 }, s); }
  }
  if (opt.onPick) {
    const hit = T.s("rect", { x: L, y: Tp, width: iw, height: ih, fill: "transparent", style: "cursor:pointer", class: "hit" }, s);
    hit.addEventListener("click", e => { const r = s.getBoundingClientRect(), vx = (e.clientX - r.left) / Math.max(1, r.width) * w; opt.onPick(Math.round(T.clamp(a0 + (vx - L) / iw * (a1 - a0), a0, a1))); });
  }
  return s;
};
/* semicerchio della probabilita' di riuscita, con le 5 zone */
T.gauge = (p, label, opt) => {
  opt = opt || {};
  const mini = !!opt.mini, s = svgBox(210, mini ? 112 : 124, T.tr("Probabilita' di riuscita") + " " + T.fmt.pct(p) + ", " + T.tr(label));
  if (mini) s.setAttribute("height", opt.h || 96); else s.setAttribute("height", opt.h || 124);
  s.style.maxInlineSize = mini ? "190px" : "260px";
  const cx = 105, cy = 100, R = 82, sw = mini ? 18 : 16;
  const pt = (a, r) => [cx - r * Math.cos(Math.PI * a), cy - r * Math.sin(Math.PI * a)];
  let a0 = 0;
  for (const z of T.FIRE_ZONES) {
    const a1 = Math.min(1, z.to), [x0, y0] = pt(a0 + 0.004, R), [x1, y1] = pt(a1 - 0.004, R);
    T.s("path", { d: `M${x0.toFixed(1)} ${y0.toFixed(1)} A${R} ${R} 0 0 1 ${x1.toFixed(1)} ${y1.toFixed(1)}`, fill: "none", stroke: z.c, "stroke-width": sw, opacity: p >= a0 && p < z.to ? 1 : 0.55 }, s);
    a0 = a1;
  }
  const pp = T.clamp(p, 0, 1), [nx0, ny0] = pt(pp, R - sw / 2 - 14), [nx1, ny1] = pt(pp, R + sw / 2 + 2);
  T.s("line", { x1: nx0.toFixed(1), y1: ny0.toFixed(1), x2: nx1.toFixed(1), y2: ny1.toFixed(1), stroke: "var(--ink)", "stroke-width": 4, "stroke-linecap": "round" }, s);
  const [dx, dy] = pt(pp, R);
  T.s("circle", { cx: dx.toFixed(1), cy: dy.toFixed(1), r: 5, fill: "var(--card)", stroke: "var(--ink)", "stroke-width": 2.5 }, s);
  txt(s, cx, cy - (mini ? 18 : 26), T.fmt.pct(p), { "text-anchor": "middle", class: "lbl-strong", style: "font-size:" + (mini ? 30 : 30) + "px" });
  txt(s, cx, cy - (mini ? 0 : 6), label, { "text-anchor": "middle", style: "font-size:" + (mini ? 13 : 12) + "px;font-weight:700;fill:var(--muted)" });
  if (!mini) { txt(s, cx - R, cy + 18, "0%", { "text-anchor": "middle" }); txt(s, cx + R, cy + 18, "100%", { "text-anchor": "middle" }); }
  return s;
};

/* giorno per giorno: colonne impilate per categoria, tetto giornaliero tratteggiato.
   Una settimana (7 colonne con importo e giorno della settimana) oppure un mese intero
   (colonne sottili, fine settimana in grigio chiaro, numeri dei giorni ogni 5 e oggi) */
T.dayChart = (host, days, opt) => {
  opt = opt || {};
  const n = days.length, month = n > 7;
  const w = W(host), h = opt.h || (month ? 176 : 190), L = 6, R = 6, Tp = month ? 12 : 18, B = 24, iw = w - L - R, ih = h - Tp - B;
  const s = svgBox(w, h, opt.label || (month ? T.tr("Spese del mese giorno per giorno") : T.tr("Spese della settimana giorno per giorno")));
  const tot = d => T.sum(d.parts.map(p => Math.max(0, p.v)));
  const max = Math.max(opt.cap || 0, ...days.map(tot), 1) * 1.12;
  const Y = v => Tp + ih - v / max * ih, bw = iw / Math.max(1, n), cw = month ? Math.max(3, bw * 0.68) : Math.min(42, bw * 0.62);
  /* nel mese: numeri dei giorni 1, 5, 10, 15, 20, 25 e l'ultimo; oggi sempre, togliendo quelli troppo vicini */
  const labels = new Set();
  if (month) {
    [1, 5, 10, 15, 20, 25, n].forEach(k => labels.add(k)); if (n - 25 < 3) labels.delete(25);
    const td = days.findIndex(d => d.today) + 1;
    if (td > 0) { for (const k of [...labels]) if (k !== td && Math.abs(k - td) <= 2) labels.delete(k); labels.add(td); }
  }
  if (month) days.forEach((d, i) => { const wd = T.parseIso(d.d).getDay(); if (wd === 0 || wd === 6) T.s("rect", { x: L + i * bw, y: Tp, width: bw, height: ih, fill: "var(--soft)", opacity: 0.7, class: "we" }, s); });
  T.s("line", { x1: L, x2: w - R, y1: Tp + ih, y2: Tp + ih, stroke: "var(--line)" }, s);
  days.forEach((d, i) => {
    const x = L + i * bw + (bw - cw) / 2;
    if (opt.sel === i) T.s("rect", { x: x - 4, y: Tp - 14, width: cw + 8, height: ih + 16, rx: 8, fill: "var(--soft)" }, s);
    if (d.future) {
      if (month) T.s("circle", { cx: x + cw / 2, cy: Tp + ih - 3, r: Math.min(2, cw / 2), fill: "var(--line)" }, s);
      else T.s("rect", { x, y: Y(opt.cap || max * 0.5), width: cw, height: Tp + ih - Y(opt.cap || max * 0.5), rx: 6, fill: "none", stroke: "var(--line)", "stroke-dasharray": "3 3" }, s);
    } else {
      let y = Tp + ih; const np = d.parts.filter(p => p.v > 0).length; let j = 0;
      const rr = month ? Math.min(3, cw / 2) : 5;
      for (const p of d.parts) {
        if (p.v <= 0) continue; j++;
        const hh = Math.max(1.5, p.v / max * ih); y -= hh;
        const r = T.s("rect", { x, y, width: cw, height: hh, fill: paint(s, p.c), rx: j === np ? rr : 0 }, s);
        T.s("title", {}, r).textContent = d.label + " · " + p.n + ": " + T.fmt.money(p.v);
        if (j === np && hh > rr + 1) T.s("rect", { x, y: y + hh - Math.min(hh, rr + 1), width: cw, height: Math.min(hh, rr + 1), fill: paint(s, p.c) }, s);
      }
      if (!month) {
        if (tot(d) > 0) txt(s, x + cw / 2, y - 5, T.fmt.n0(tot(d)), { "text-anchor": "middle", style: "font-size:11px;font-weight:700;fill:var(--ink)" });
        else txt(s, x + cw / 2, Tp + ih - 5, "0", { "text-anchor": "middle", style: "font-size:11px;fill:var(--muted)" });
      }
    }
    if (!month) txt(s, x + cw / 2, h - 7, d.short, { "text-anchor": "middle", style: d.today ? "font-size:12px;font-weight:700;fill:var(--brand)" : "font-size:12px" });
    else if (labels.has(i + 1)) txt(s, x + cw / 2, h - 7, String(i + 1), { "text-anchor": i === 0 ? "start" : i === n - 1 ? "end" : "middle", style: d.today ? "font-size:12px;font-weight:700;fill:var(--brand)" : "font-size:11.5px" });
    if (d.today && month) T.s("rect", { x: x - 1, y: Tp + ih + 2, width: cw + 2, height: 2.5, rx: 1.2, fill: "var(--brand)" }, s);
    if (opt.onClick && !d.future) { const hit = T.s("rect", { x: L + i * bw, y: 0, width: bw, height: h, fill: "transparent", style: "cursor:pointer", class: "hit", "data-day": i }, s); hit.addEventListener("click", () => opt.onClick(d, i)); }
  });
  /* il valore del tetto e' nella legenda sotto il grafico, cosi' non copre le colonne */
  if (opt.cap) { const y = Y(opt.cap); T.s("line", { x1: L, x2: w - R, y1: y, y2: y, stroke: "var(--accent2)", "stroke-dasharray": "5 4", "stroke-width": 1.5 }, s); }
  return s;
};
/* portafoglio nel tempo: valore o rendimento %, linea semplice verde o rossa; tocca per leggere un giorno */
T.perfChart = (host, pts, opt) => {
  opt = opt || {};
  const pctMode = opt.mode === "rend";
  const w = W(host), h = opt.h || 210, L = pctMode ? 46 : 50, R = 10, Tp = 12, B = 24, iw = w - L - R, ih = h - Tp - B;
  const s = svgBox(w, h, opt.label || T.tr("valore nel tempo"));
  if (pts.length < 2) { txt(s, w / 2, h / 2 - 8, T.tr("In questo periodo c'e' un solo giorno di dati"), { "text-anchor": "middle" }); txt(s, w / 2, h / 2 + 12, T.tr("Scegli un periodo piu' lungo"), { "text-anchor": "middle", class: "muted" }); return s; }
  const val = p => pctMode ? p.r * 100 : p.v, base = pctMode ? 0 : pts[0].v;
  const t0 = T.parseIso(pts[0].d).getTime(), t1 = T.parseIso(pts[pts.length - 1].d).getTime();
  let lo = Math.min(base, ...pts.map(val)), hi = Math.max(base, ...pts.map(val));
  const pad = hi - lo > 0 ? (hi - lo) * 0.06 : Math.max(Math.abs(hi) * 0.001, pctMode ? 0.1 : 1); lo -= pad; hi += pad;
  const step = nice((hi - lo) / 4), y0 = Math.floor(lo / step) * step, y1 = Math.ceil(hi / step) * step;
  const X = d => L + (T.parseIso(d).getTime() - t0) / Math.max(1, t1 - t0) * iw, Y = v => Tp + ih - (v - y0) / Math.max(1e-9, y1 - y0) * ih;
  const fine = pctMode ? step < 1 : step < 10000;
  const lab = v => pctMode ? (v > 0 ? "+" : v < 0 ? "\u2212" : "") + (fine ? T.fmt.n1(Math.abs(v)) : T.fmt.n0(Math.abs(v))) + "%" : fine ? T.fmt.n0(v) : T.fmt.k(v);
  for (let v = y0; v <= y1 + 1e-9; v += step) { T.s("line", { x1: L, x2: w - R, y1: Y(v), y2: Y(v), stroke: "var(--line)", "stroke-dasharray": "2 3" }, s); txt(s, L - 6, Y(v) + 4, lab(Math.abs(v) < step / 1e6 ? 0 : v), { "text-anchor": "end" }); }
  /* linea di partenza (0% o valore iniziale), tratteggiata */
  T.s("line", { x1: L, x2: w - R, y1: Y(base), y2: Y(base), stroke: "var(--muted)", "stroke-width": 1, "stroke-dasharray": "4 4", opacity: 0.7 }, s);
  /* al massimo un punto ogni 2 pixel */
  const every = Math.max(1, Math.ceil(pts.length / (iw / 2))), draw = pts.filter((p, i) => i % every === 0 || i === pts.length - 1);
  /* una linea sola: verde se nel periodo si e' guadagnato, rossa se si e' perso, con un'area leggera sotto */
  const upAll = val(pts[pts.length - 1]) >= base, col = upAll ? "var(--ok)" : "var(--bad)";
  const P2 = p => X(p.d).toFixed(1) + "," + Y(val(p)).toFixed(1), yb = (Tp + ih).toFixed(1), line = draw.map(P2);
  T.s("path", { d: "M" + X(draw[0].d).toFixed(1) + "," + yb + " L" + line.join(" L") + " L" + X(draw[draw.length - 1].d).toFixed(1) + "," + yb + "Z", fill: upAll ? "var(--fan1)" : "rgba(185,83,47,.12)" }, s);
  T.s("polyline", { points: line.join(" "), fill: "none", stroke: col, "stroke-width": 2.2, "stroke-linejoin": "round", "stroke-linecap": "round" }, s);
  if (pts.length <= 12) for (const p of pts) T.s("circle", { cx: X(p.d).toFixed(1), cy: Y(val(p)).toFixed(1), r: 3, fill: col }, s);
  /* etichette dell'asse del tempo secondo la durata */
  const span = (t1 - t0) / 864e5, ticks = [];
  if (span <= 10) pts.forEach(p => ticks.push({ d: p.d, l: T.fmt.dateShort(p.d) }));
  else if (span <= 100) { for (let d = pts[0].d; d <= pts[pts.length - 1].d; d = T.addDays(d, Math.max(7, Math.round(span / 5)))) ticks.push({ d, l: T.fmt.dateShort(d) }); }
  else if (span <= 800) { let mk = null; for (const p of pts) if (p.d.slice(0, 7) !== mk) { mk = p.d.slice(0, 7); ticks.push({ d: p.d, l: T.fmt.monthShort(mk) }); } }
  else { let yk = null; for (const p of pts) if (p.d.slice(0, 4) !== yk) { yk = p.d.slice(0, 4); ticks.push({ d: p.d, l: yk }); } }
  const te = Math.max(1, Math.ceil(ticks.length / 6));
  ticks.forEach((t, i) => { const x = X(t.d); if (i % te !== 0) return;
    if (span <= 10) txt(s, x, h - 7, t.l, { "text-anchor": x < L + 24 ? "start" : x > w - R - 24 ? "end" : "middle" });
    else if (x > L + 8 && x < w - R - 14) txt(s, x, h - 7, t.l, { "text-anchor": "middle" }); });
  if (opt.pick) {
    const p = opt.pick, x = X(p.d), y = Y(val(p));
    T.s("line", { x1: x, x2: x, y1: Tp, y2: Tp + ih, stroke: "var(--ink)", "stroke-width": 1.2, "stroke-dasharray": "3 3" }, s);
    T.s("circle", { cx: x, cy: y, r: 5, fill: col, stroke: "var(--card)", "stroke-width": 2 }, s);
  }
  if (opt.onPick) {
    const hit = T.s("rect", { x: L, y: Tp, width: iw, height: ih, fill: "transparent", style: "cursor:pointer", class: "hit" }, s);
    hit.addEventListener("click", e => {
      const r = s.getBoundingClientRect(), vx = (e.clientX - r.left) / Math.max(1, r.width) * w, t = t0 + (vx - L) / iw * (t1 - t0);
      let best = pts[0], bd = Infinity; for (const p of pts) { const dd = Math.abs(T.parseIso(p.d).getTime() - t); if (dd < bd) { bd = dd; best = p; } }
      opt.onPick(best);
    });
  }
  return s;
};

})();
