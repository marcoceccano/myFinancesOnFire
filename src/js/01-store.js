/* myFinances on FIRE · archivio locale (IndexedDB sul telefono), backup e ripristino */
"use strict";
(function () {
const DB = "myfinances-on-fire", LEGACY_DB = "traguardo", STORE = "kv", KEY = "state";
const clone = o => JSON.parse(JSON.stringify(o));

T.FIRE_DEFAULTS = {
  birthYear: null, investable: 0, cash: 0, equityShare: 0.9, market: "world", safeReturn: 0.01, inflation: 0.015,
  savingMode: "auto", monthlySaving: 0, savingGrowth: 0, spendMode: "auto", spendFire: 0,
  withdrawalRate: 0.035, strategy: "guardrail", band: 0.2, step: 0.1, floor: 0.8, taxRate: 0,
  pensions: [], lumps: [], endAge: 95, confidence: 0.9, sims: 2000, blockLen: 5, retireAge: null, ibkrLink: false, investableOther: 0
};
T.newState = () => ({
  app: T.APP.id, schema: T.APP.schema,
  profile: { name: "", lang: T.LANG, currency: "CHF", locale: "de-CH", incomeMonthly: 0, fx: { EUR: 0.94, USD: 0.80, GBP: 1.07 }, onboarded: false, demo: false, created: T.today() },
  categories: clone(T.DEFAULT_CATEGORIES).map(c => Object.assign(c, { name: T.tr(c.name), budget: 0 })),
  rules: [], txs: [], vacations: [], fixed: [],
  budget: { preset: "attuale", vacationYear: 0, investMonthly: 0 },
  fire: clone(T.FIRE_DEFAULTS),
  csvProfiles: [], imports: [], meta: { lastBackup: null, lastSaved: null, v14: true, v19: true, v110: true }, bank: T.bankDefaults(), family: null, portfolio: null,
  cloud: null   /* copia di sicurezza automatica (17-cloud.js): il codice nasce alla fine della configurazione */
});

/* migrazioni future: ogni versione dello schema aggiunge un passo */
T.migrate = st => {
  if (st.profile && !st.profile.lang) st.profile.lang = "it";   /* dati creati prima delle lingue */
  const base = T.newState();
  for (const k of Object.keys(base)) if (st[k] == null) st[k] = base[k];
  st.profile = Object.assign(base.profile, st.profile);
  st.fire = Object.assign(clone(T.FIRE_DEFAULTS), st.fire);
  st.budget = Object.assign(base.budget, st.budget);
  st.bank = Object.assign(T.bankDefaults(), st.bank || {});
  /* 1.11: copia di sicurezza automatica; l'indirizzo del servizio si scrive senza spazi (https:// lo aggiunge l'app) */
  if (st.cloud && typeof st.cloud === "object" && T.CLOUD_DEFAULTS) st.cloud = Object.assign({}, T.CLOUD_DEFAULTS, st.cloud);
  if (st.bank.url) st.bank.url = String(st.bank.url).trim();
  /* 1.11.1: un indirizzo salvato uguale a quello dell'app non serve: il telefono segue l'indirizzo dell'app (servizio.json), il codice di accesso resta */
  if (st.bank.url && T.SERVICE_URL && T.normUrl && T.normUrl(st.bank.url) === T.normUrl(T.SERVICE_URL)) st.bank.url = "";
  /* 1.4: soglia FIRE predefinita al 90% e colori delle categorie nella nuova tavolozza */
  if (!st.meta.v14) {
    if (st.fire.confidence === 0.85) st.fire.confidence = 0.9;
    for (const c of st.categories || []) { const i = T.PALETTE_OLD.indexOf(String(c.color || "").toUpperCase()); if (i >= 0) c.color = T.PALETTE[i]; }
    st.meta.v14 = true;
  }
  /* 1.9: nomi dei costi fissi senza il luogo (per esempio "Affitto casa ..." diventa "Affitto") */
  if (!st.meta.v19) {
    for (const f of st.fixed || []) if (/^affitto casa\b/i.test(String(f.name || ""))) f.name = "Affitto";
    st.meta.v19 = true;
  }
  /* 1.9.1: portafoglio salvato dalle versioni precedenti (con le date europee giorno e mese erano scambiati,
     da qui il grafico a denti di sega): storico, dividendi e versamenti si ricostruiscono dal report,
     che si scarica subito all'avvio. Posizioni e valore restano. */
  if (st.portfolio && T.pfTrusted && !T.pfTrusted(st.portfolio)) {
    Object.assign(st.portfolio, { history: [], divs: [], flows: [], hasFlows: false, lastSync: null, lastTry: null });
    T.pfSeal(st.portfolio);
  }
  /* 1.9.2: i movimenti in altra valuta convertiti con il cambio dell'app ricordano il cambio usato
     (riconosciuti dall'importo), cosi' correggendo il cambio si ricalcolano */
  if (!st.meta.v192) {
    const base = st.profile.currency || "CHF", fx = st.profile.fx || {};
    for (const t of st.txs || []) {
      if (t.fxr != null || t.cur === base || t.amt == null || !t.amtLoc) continue;
      const r = +fx[t.cur];
      if (r > 0 && Math.abs(t.amt - T.round2(t.amtLoc * r)) < 0.015) t.fxr = r;
      else if (t.amt === t.amtLoc) t.fxr = 1;
    }
    st.meta.v192 = true;
  }
  if (T.fxReapply) T.fxReapply(st);
  /* 1.10: le spese sono tutte uguali, non c'e' piu' un budget vacanze a parte.
     Budget fatto a mano: il budget vacanze annuo passa alla categoria dei viaggi, cosi' il totale non cambia.
     Budget da un punto di partenza (Attuale, Realistico, Ambizioso): si ricalcola con tutte le spese. */
  if (!st.meta.v110) {
    const cats = st.categories || [], B = st.budget || {};
    const vy = +B.vacationYear || 0;
    if (B.preset === "custom" || !["attuale", "realistico", "ambizioso"].includes(B.preset)) {
      const trip = cats.find(c => c.vacation) || cats.find(c => c.id === "viaggi");
      if (vy > 0 && trip) trip.budget = Math.round(((+trip.budget || 0) + vy / 12) / 10) * 10;
    } else if (T.presetBudget && (st.txs || []).length) {
      for (const c of cats) delete c.vacation;
      const p = T.presetBudget(st, B.preset);
      cats.forEach(c => c.budget = p[c.id] || 0);
    }
    for (const c of cats) delete c.vacation;
    B.vacationYear = 0;
    st.meta.v110 = true;
  }
  st.schema = T.APP.schema;
  return st;
};

/* backend: IndexedDB, poi localStorage, poi memoria (test) */
function idb(name) {
  return new Promise((res, rej) => {
    if (typeof indexedDB === "undefined") return rej(new Error("no idb"));
    const r = indexedDB.open(name || DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
const mem = {};
T.storage = {
  async get() {
    const read = async name => { const db = await idb(name); return await new Promise((res, rej) => { const q = db.transaction(STORE).objectStore(STORE).get(KEY); q.onsuccess = () => res(q.result || null); q.onerror = () => rej(q.error); }); };
    try {
      const v = await read(DB); if (v) return v;
      /* dati salvati con il nome precedente dell'app (Traguardo): vengono ripresi */
      try { return await read(LEGACY_DB); } catch (e) { return null; }
    }
    catch (e) { try { const s = localStorage.getItem(DB + ":" + KEY) || localStorage.getItem(LEGACY_DB + ":" + KEY); return s ? JSON.parse(s) : null; } catch (e2) { return mem[KEY] ? clone(mem[KEY]) : null; } }
  },
  async set(v) {
    try { const db = await idb(); await new Promise((res, rej) => { const tx = db.transaction(STORE, "readwrite"); tx.objectStore(STORE).put(v, KEY); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); }
    catch (e) { try { localStorage.setItem(DB + ":" + KEY, JSON.stringify(v)); } catch (e2) { mem[KEY] = clone(v); } }
  },
  async clear() {
    try { const db = await idb(); await new Promise(res => { const tx = db.transaction(STORE, "readwrite"); tx.objectStore(STORE).delete(KEY); tx.oncomplete = res; tx.onerror = res; }); } catch (e) { }
    try { localStorage.removeItem(DB + ":" + KEY); } catch (e) { } delete mem[KEY];
  },
  /* altri valori nello stesso archivio (per esempio la base dell'ultimo allineamento di famiglia) */
  async getKey(k) {
    try { const db = await idb(); return await new Promise((res, rej) => { const q = db.transaction(STORE).objectStore(STORE).get(k); q.onsuccess = () => res(q.result == null ? null : q.result); q.onerror = () => rej(q.error); }); }
    catch (e) { try { const v = localStorage.getItem(DB + ":" + k); return v == null ? null : v; } catch (e2) { return mem[k] == null ? null : mem[k]; } }
  },
  async setKey(k, v) {
    try { const db = await idb(); await new Promise((res, rej) => { const tx = db.transaction(STORE, "readwrite"); tx.objectStore(STORE).put(v, k); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); }
    catch (e) { try { localStorage.setItem(DB + ":" + k, v); } catch (e2) { mem[k] = v; } }
  },
  async delKey(k) {
    try { const db = await idb(); await new Promise(res => { const tx = db.transaction(STORE, "readwrite"); tx.objectStore(STORE).delete(k); tx.oncomplete = res; tx.onerror = res; }); } catch (e) { }
    try { localStorage.removeItem(DB + ":" + k); } catch (e) { } delete mem[k];
  },
  /* cancellazione completa: archivio attuale, base della famiglia e dati salvati con il vecchio nome */
  async wipe() {
    await this.clear(); await this.delKey("famBase");
    try { if (typeof indexedDB !== "undefined") await new Promise(res => { const r = indexedDB.deleteDatabase(LEGACY_DB); r.onsuccess = r.onerror = r.onblocked = () => res(); }); } catch (e) { }
    try { localStorage.removeItem(LEGACY_DB + ":" + KEY); } catch (e) { }
    for (const k of Object.keys(mem)) delete mem[k];
  },
  async persist() { try { if (navigator.storage && navigator.storage.persist) return await navigator.storage.persist(); } catch (e) { } return false; }
};
T.load = async () => { const s = await T.storage.get(); return s ? T.migrate(s) : null; };
let saveTimer = null;
T.save = (st, now) => {
  st.meta.lastSaved = new Date().toISOString();
  clearTimeout(saveTimer);
  if (T.onSaved) { try { T.onSaved(st); } catch (e) { } }
  if (now) return T.storage.set(st);
  return new Promise(res => { saveTimer = setTimeout(() => T.storage.set(st).then(res), 250); });
};

/* backup: un solo file JSON, leggibile, che contiene tutto */
/* il backup su file non contiene le chiavi della famiglia (chi ha il file non entra nella famiglia)
   ne' il codice della copia di sicurezza (chi ripristina il file su un altro telefono tiene la copia di quel telefono) */
T.makeBackup = st => ({ app: T.APP.id, kind: "backup", schema: T.APP.schema, version: T.APP.version, exported: new Date().toISOString(), state: Object.assign({}, st, { family: null, cloud: null }) });
T.readBackup = obj => {
  if (!obj || !(obj.app === T.APP.id || obj.app === "traguardo") || !obj.state) throw new Error(T.tr("Questo file non e' un backup di ") + T.APP.name);
  if ((obj.schema || 1) > T.APP.schema) throw new Error(T.tr("Il backup arriva da una versione piu' recente dell'app: aggiorna l'app e riprova"));
  const st = T.migrate(obj.state);
  if (!Array.isArray(st.txs) || !Array.isArray(st.categories)) throw new Error(T.tr("Backup incompleto"));
  return st;
};
})();
