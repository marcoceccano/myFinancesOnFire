/* myFinances on FIRE · copia di sicurezza automatica: cifrata sul telefono, custodita dal servizio myFinances.
   - Il codice di recupero (24 caratteri, gli ultimi 2 sono di controllo) nasce sul telefono.
     Da lui derivano, con HKDF-SHA256: l'identificativo della copia, la chiave di scrittura e la chiave di cifratura.
   - Il servizio riceve solo l'identificativo, la chiave di scrittura (ne tiene l'impronta) e dati cifrati AES-GCM:
     senza il codice nessuno puo' aprire la copia, nemmeno chi gestisce il servizio. Per questo il codice va conservato.
   - Nella copia c'e' tutto lo stato del telefono, famiglia compresa; non c'e' il codice stesso. */
"use strict";
(function () {
const te = new TextEncoder(), td = new TextDecoder();
/* alfabeto di Crockford: niente I, L, O, U, cosi' non si confondono con 1, 0 e V */
const ALPHA = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const BODY = 22, CHECK = 2;
const hex = buf => Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, "0")).join("");
const checkOf = async body => {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", te.encode("myfinances-code|" + body)));
  const n = (h[0] << 2) | (h[1] >> 6);
  return ALPHA[(n >> 5) & 31] + ALPHA[n & 31];
};
T.CLOUD_DEFAULTS = { code: "", on: true, saved: false, savedHow: null, created: null, lastAt: null, lastTry: null, lastError: null, checked: null, print: null, size: 0 };

/* codice nuovo: 22 caratteri casuali (110 bit) + 2 di controllo, a gruppi di 4 */
T.cloudFormat = c => String(c).replace(/(.{4})(?=.)/g, "$1-");
T.cloudNewCode = async () => {
  const b = crypto.getRandomValues(new Uint8Array(BODY));
  let body = ""; for (const x of b) body += ALPHA[x & 31];
  return T.cloudFormat(body + await checkOf(body));
};
/* quello che scrive l'utente: maiuscole, senza spazi e trattini; O, I, L, U diventano 0, 1, 1, V */
T.cloudClean = s => String(s || "").toUpperCase().replace(/[\s\-_.,:;\u00b7\u2013\u2014]/g, "").replace(/O/g, "0").replace(/[IL]/g, "1").replace(/U/g, "V");
/* codice valido (formattato) oppure null se manca un carattere o c'e' un errore di battitura */
T.cloudValid = async s => {
  const c = T.cloudClean(s);
  if (c.length !== BODY + CHECK || [...c].some(ch => ALPHA.indexOf(ch) < 0)) return null;
  return (await checkOf(c.slice(0, BODY))) === c.slice(BODY) ? T.cloudFormat(c) : null;
};
/* completa lo stato della copia senza sostituire l'oggetto (le schermate aperte restano legate allo stesso) */
T.cloudEnsure = async st => {
  if (!st.cloud || typeof st.cloud !== "object") st.cloud = {};
  for (const k in T.CLOUD_DEFAULTS) if (st.cloud[k] === undefined) st.cloud[k] = T.CLOUD_DEFAULTS[k];
  if (!st.cloud.code) { st.cloud.code = await T.cloudNewCode(); st.cloud.created = new Date().toISOString(); st.cloud.saved = false; }
  return st.cloud;
};

/* chiavi dal codice (tenute in memoria per non ricalcolarle) */
const KEYS = new Map();
T.cloudKeys = async code => {
  const c = T.cloudClean(code).slice(0, BODY);
  if (KEYS.has(c)) return KEYS.get(c);
  const ikm = await crypto.subtle.importKey("raw", te.encode(c), "HKDF", false, ["deriveBits", "deriveKey"]);
  const p = info => ({ name: "HKDF", hash: "SHA-256", salt: te.encode("myfinances-backup-v1"), info: te.encode(info) });
  const k = {
    id: hex(await crypto.subtle.deriveBits(p("id"), ikm, 256)),
    wk: hex(await crypto.subtle.deriveBits(p("write"), ikm, 256)),
    key: await crypto.subtle.deriveKey(p("encrypt"), ikm, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"])
  };
  KEYS.set(c, k);
  return k;
};
/* JSON compresso (gzip) e cifrato AES-GCM, con l'identificativo come dato associato: stesso formato della famiglia */
T.cloudSeal = async (k, obj) => {
  let bytes = te.encode(JSON.stringify(obj)), g = "r";
  if (typeof CompressionStream === "function") { bytes = await T.gzip(bytes, true); g = "g"; }
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: te.encode(k.id) }, k.key, bytes));
  return "v1." + g + "." + T.b64u.enc(iv) + "." + T.b64u.enc(ct);
};
T.cloudOpen = async (k, data) => {
  const p = String(data || "").split(".");
  if (p.length !== 4 || p[0] !== "v1") throw new Error(T.tr("La copia non e' leggibile."));
  let bytes;
  try { bytes = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: T.b64u.dec(p[2]), additionalData: te.encode(k.id) }, k.key, T.b64u.dec(p[3]))); }
  catch (e) { throw new Error(T.tr("Il codice non apre questa copia.")); }
  if (p[1] === "g") bytes = await T.gzip(bytes, false);
  return JSON.parse(td.decode(bytes));
};

/* che cosa va nella copia: tutto lo stato, famiglia compresa, senza il codice e lo stato della copia */
T.cloudPayload = st => ({ app: T.APP.id, kind: "cloud", schema: T.APP.schema, version: T.APP.version, exported: new Date().toISOString(), state: Object.assign({}, st, { cloud: null }) });
/* impronta dei dati (senza date di salvataggio e stato della copia): se non cambia, la copia del giorno non si rifa' */
T.cloudPrint = async st => {
  const s = Object.assign({}, st, { cloud: null, meta: Object.assign({}, st.meta, { lastSaved: null }) });
  return hex(await crypto.subtle.digest("SHA-256", te.encode(JSON.stringify(s)))).slice(0, 32);
};

/* le chiamate: funzioni per tutti, senza codice di accesso */
const call = (st, body) => T.svcCall(st, "/v1/backup", body, false);
const notFound = e => e && e.status === 404 && e.data && e.data.error === "backup_not_found";
T.cloudPut = async st => {
  const k = await T.cloudKeys(st.cloud.code);
  const data = await T.cloudSeal(k, T.cloudPayload(st));
  const r = await call(st, { op: "put", id: k.id, wk: k.wk, data });
  return { at: (r && r.at) || new Date().toISOString(), size: data.length };
};
/* cerca e apre la copia: restituisce lo stato (gia' controllato e aggiornato alla versione dell'app) */
T.cloudFetch = async (st, code, which) => {
  const k = await T.cloudKeys(code);
  let r;
  try { r = await call(st, { op: "get", id: k.id, wk: k.wk, which: which === "prev" ? "prev" : undefined }); }
  catch (e) {
    if (notFound(e)) { const x = new Error(T.tr("Nessuna copia trovata con questo codice. Controlla di averlo scritto bene.")); x.notFound = true; throw x; }
    if (e && e.status === 403) throw new Error(T.tr("Il codice non apre questa copia."));
    throw e;
  }
  const obj = await T.cloudOpen(k, r.data);
  return { st: T.readBackup(obj), at: r.at, size: r.size, prev: r.prev || null, which: which === "prev" ? "prev" : "last" };
};
T.cloudInfo = async (st, code) => {
  const k = await T.cloudKeys(code);
  try { return await call(st, { op: "info", id: k.id, wk: k.wk }); }
  catch (e) { if (notFound(e)) return null; throw e; }
};
T.cloudDelete = async (st, code) => { const k = await T.cloudKeys(code); return call(st, { op: "delete", id: k.id, wk: k.wk }); };
})();
