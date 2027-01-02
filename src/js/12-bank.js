/* myFinances on FIRE · servizio myFinances e collegamento automatico con la banca (open banking, sola lettura)
   L'app parla solo con il servizio myFinances (ponte/worker.js): copie di sicurezza e famiglia per tutti,
   Revolut (tramite Enable Banking) e Interactive Brokers solo per chi ha il codice di accesso personale. */
"use strict";
(function () {
/* versione del servizio che questa app si aspetta (ponte/worker.js) */
T.BRIDGE_VERSION = "2.0.0";
/* indirizzo del servizio scritto nell'app: lo inserisce build.py dal file servizio.json del repository */
T.SERVICE_URL = "__SERVICE_URL__";
if (/^__/.test(T.SERVICE_URL)) T.SERVICE_URL = "";
T.verCmp = (a, b) => { const x = String(a).split(".").map(Number), y = String(b).split(".").map(Number); for (let i = 0; i < 3; i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d > 0 ? 1 : -1; } return 0; };
T.BANK_DEFAULTS = { url: "", token: "", country: "LT", aspsp: "Revolut", session: null, validUntil: null, accounts: [],
  lastSync: null, lastResult: null, lastError: null, auto: true, pendingState: null, cursors: {} };
T.bankDefaults = () => JSON.parse(JSON.stringify(T.BANK_DEFAULTS));
T.randomToken = n => { const b = new Uint8Array(n || 32); crypto.getRandomValues(b); let s = ""; b.forEach(x => s += String.fromCharCode(x)); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
T.bankConnected = st => !!(st.bank && st.bank.session && st.bank.accounts && st.bank.accounts.length);
T.bankExpired = st => !!(st.bank && st.bank.validUntil && Date.parse(st.bank.validUntil) < Date.now());
T.bankDaysLeft = st => st.bank && st.bank.validUntil ? Math.floor((Date.parse(st.bank.validUntil) - Date.now()) / 864e5) : null;

/* indirizzo: "https://" si aggiunge da solo, niente spazi ne' barre finali */
T.normUrl = u => {
  let s = String(u || "").replace(/\s+/g, "");
  if (!s) return "";
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = "https://" + s.replace(/^\/+/, "");
  return s.replace(/\/+$/, "");
};
/* indirizzo in uso: quello personalizzato (Impostazioni avanzate) oppure quello dell'app */
T.serviceUrl = st => T.normUrl((st && st.bank && st.bank.url) || T.SERVICE_URL);
/* dall'app aperta come file locale il servizio non risponde (origine "null"): niente servizio */
const webPage = () => { try { return typeof location === "undefined" || /^https?:$/.test(location.protocol); } catch (e) { return true; } };
T.hasService = st => webPage() && /^https?:\/\/[^/\s]+/i.test(T.serviceUrl(st));
T.customService = st => !!(st && st.bank && st.bank.url && T.normUrl(st.bank.url) !== T.normUrl(T.SERVICE_URL));
/* funzioni personali (Revolut automatico, Interactive Brokers): servono il servizio e il codice di accesso */
T.privateAccess = st => !!(st && st.bank && st.bank.token && T.hasService(st));

T.bankErrorText = (status, d) => {
  const e = (d && d.error) || "", det = String((d && (d.detail || d.message)) || "");
  if (status === 401 || e === "unauthorized") return T.tr("Il codice di accesso personale non corrisponde a quello impostato nel servizio (APP_TOKEN).");
  if (e === "origin_not_allowed") return T.tr("Il servizio non accetta richieste da questo indirizzo: controlla ALLOWED_ORIGIN.");
  if (status === 405 || e === "method_not_allowed") return T.tr("L'indirizzo del servizio non e' giusto: deve essere quello del Worker su Cloudflare (finisce con workers.dev).");
  if (e === "too_many_requests" || status === 429 && !det) return T.tr("Troppe richieste al servizio: riprova tra un'ora.");
  if (e === "bank_not_configured") return T.tr("Nel servizio manca la configurazione di Enable Banking (EB_APP_ID, EB_PRIVATE_KEY, REDIRECT_URL).");
  if (/EXPIRED|REVOKED|CLOSED|INVALID_SESSION|SESSION_NOT|access.?expired|consent/i.test(det)) return T.tr("Il consenso Revolut e' scaduto o e' stato revocato: ricollega Revolut.");
  if (/REDIRECT/i.test(det)) return T.tr("L'indirizzo di ritorno non e' registrato su Enable Banking: controlla REDIRECT_URL e gli Allowed redirect URLs.");
  if (/NOT_ACTIVE|inactive|not active|NOT_ACTIVATED/i.test(det)) return T.tr("L'applicazione Enable Banking non e' ancora attiva: collega il tuo conto dal Control Panel.");
  if (/kid|JWT|signature|token/i.test(det)) return T.tr("Enable Banking non riconosce la firma: controlla EB_APP_ID e EB_PRIVATE_KEY nel servizio.");
  if (e === "bank_not_found") return T.tr("Revolut non e' disponibile per il paese scelto: prova un altro paese.");
  if (status === 429 || /TOO_MANY|rate/i.test(det)) return T.tr("Troppe richieste alla banca: riprova tra qualche ora.");
  return T.tr("Errore ") + status + (e ? " (" + e + ")" : "") + (det ? ": " + det.slice(0, 180) : "");
};
const fail = (msg, status, data) => { const err = new Error(msg); err.status = status; err.data = data; return err; };
/* chiamata al servizio myFinances. auth: false = senza codice di accesso (funzioni per tutti) */
T.svcCall = async (st, path, body, auth) => {
  const base = T.serviceUrl(st);
  if (!base) throw fail(T.tr("Il servizio myFinances non e' disponibile in questa versione dell'app."), 0, { error: "no_service" });
  const tok = auth === false ? "" : String((st && st.bank && st.bank.token) || "").trim();
  const headers = { "Content-Type": "application/json" };
  if (tok) headers.Authorization = "Bearer " + tok;
  let r;
  try { r = await fetch(base + path, { method: "POST", headers, body: JSON.stringify(body || {}) }); }
  catch (e) { throw fail(T.tr("Il servizio myFinances non risponde: controlla la connessione e riprova."), 0, { error: "offline" }); }
  let d = null; try { d = await r.json(); } catch (e) { }
  if (!r.ok) {
    /* servizio di una versione precedente: le funzioni nuove non esistono ancora o chiedono il codice di accesso */
    const e = d && d.error;
    if ((r.status === 404 && e === "not_found") || (r.status === 401 && !tok && e === "unauthorized"))
      throw fail(T.tr("Il servizio myFinances e' di una versione precedente: chi lo gestisce deve aggiornarlo alla {v}.", { v: T.BRIDGE_VERSION }), r.status, Object.assign({ old: true }, d || {}));
    throw fail(T.bankErrorText(r.status, d), r.status, d);
  }
  return d;
};
/* funzioni personali: servono il codice di accesso */
T.bankCall = async (st, path, body) => {
  if (!T.hasService(st)) throw fail(T.tr("Il servizio myFinances non e' disponibile in questa versione dell'app."), 0, { error: "no_service" });
  if (!st.bank || !st.bank.token) throw fail(T.tr("Serve il codice di accesso personale: inseriscilo in Altro > Impostazioni avanzate."), 0, { error: "no_token" });
  return T.svcCall(st, path, body);
};

/* movimento Enable Banking -> riga di import */
T.mapEbTx = (t, acc) => {
  const ta = t.transaction_amount || {}, x = parseFloat(ta.amount);
  if (!isFinite(x)) return null;
  const ind = t.credit_debit_indicator;
  const amt = ind === "DBIT" ? -Math.abs(x) : ind === "CRDT" ? Math.abs(x) : x;
  const d = T.parseDate(t.transaction_date || t.booking_date || t.value_date); if (!d) return null;
  const party = amt < 0 ? t.creditor && t.creditor.name : t.debtor && t.debtor.name;
  const rem = (t.remittance_information || []).filter(s => s && !/^RF\d{2}|^\d{8,}$/.test(String(s).trim())).join(" ").trim();
  const btc = t.bank_transaction_code || {}, code = String(btc.description || btc.code || "");
  const desc = String(party || rem || t.note || code || "Movimento").replace(/\s+/g, " ").trim();
  const c = (code + " " + rem + " " + desc).toLowerCase();
  const rcat = /exchange|conversion|cambio valuta|conversione/.test(c) ? "Cambio valuta"
    : /top.?up|ricarica|aufladung/.test(c) ? "Ricarica"
    : /\batm\b|cash withdrawal|prelievo/.test(c) ? "Prelievo"
    : /refund|rimborso|rückerstattung/.test(c) || (amt > 0 && t.merchant_category_code) ? "Rimborso"
    : t.merchant_category_code || /card/.test(c) ? "Esercente" : "";
  const ref = t.transaction_id || t.entry_reference || null;
  return { d, desc, rcat, amtLoc: T.round2(amt), cur: ta.currency || acc.currency || "", amt: null, fee: 0,
    acct: acc.name ? acc.name + (acc.currency ? " (" + acc.currency + ")" : "") : "Revolut " + (acc.currency || ""),
    pending: t.status === "PDNG", fixedId: ref ? T.hash("revolut-api|" + acc.uid + "|" + ref) : null };
};

/* scarica i movimenti nuovi di tutti i conti collegati */
T.bankSync = async (st, opt) => {
  opt = opt || {};
  const B = st.bank;
  if (!T.bankConnected(st)) throw new Error(T.tr("Revolut non e' collegato."));
  if (T.bankExpired(st)) throw new Error(T.tr("Il consenso Revolut e' scaduto: ricollega Revolut."));
  const today = T.today(), rows = [];
  const fam = st.txs.filter(t => /^revolut/.test(t.src || "") && !t.pending).map(t => t.d).sort();
  const lastKnown = fam.length ? fam[fam.length - 1] : null;
  for (const acc of B.accounts) {
    let from = opt.from || (B.cursors[acc.uid] ? T.addDays(B.cursors[acc.uid], -10) : lastKnown ? T.addDays(lastKnown, -10) : T.addDays(today, -89));
    if (from > today) from = today;
    let key = null, pages = 0, maxBooked = B.cursors[acc.uid] || null;
    do {
      const d = await T.bankCall(st, "/transactions", { account_uid: acc.uid, date_from: from, continuation_key: key || undefined });
      for (const t of (d && d.transactions) || []) {
        const r = T.mapEbTx(t, acc); if (!r) continue;
        rows.push(r);
        if (!r.pending && (!maxBooked || r.d > maxBooked)) maxBooked = r.d;
      }
      key = (d && d.continuation_key) || null; pages++;
    } while (key && pages < 40);
    if (maxBooked) B.cursors[acc.uid] = maxBooked > today ? today : maxBooked;
  }
  /* i movimenti in sospeso vengono sostituiti a ogni aggiornamento, conservando le modifiche fatte a mano */
  const old = {};
  st.txs = st.txs.filter(t => { if (t.src === "revolut-api" && t.pending) { old[t.id] = t; return false; } return true; });
  const res = T.mergeTxs(st, rows, "revolut-api");
  let back = 0;
  for (const t of st.txs) {
    const o = old[t.id]; if (!o) continue; back++;
    if (o.manual || o.note || o.vac != null) ["manual", "flow", "cat", "kind", "note", "vac"].forEach(k => { if (o[k] !== undefined) t[k] = o[k]; });
  }
  B.lastSync = new Date().toISOString(); B.lastError = null;
  B.lastResult = { added: Math.max(0, res.added - back), dup: res.dup, pending: st.txs.filter(t => t.src === "revolut-api" && t.pending).length, received: rows.length, noFx: res.noFx };
  return B.lastResult;
};
})();
