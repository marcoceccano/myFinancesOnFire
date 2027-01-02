/* Test del ponte con Enable Banking simulato. Uso: node tests/ponte.mjs */
import { generateKeyPairSync, createVerify } from "node:crypto";
const worker = (await import(new URL("../ponte/worker.js", import.meta.url))).default;
let fails = 0; const ok = (c, m) => { console.log((c ? "OK   " : "FAIL ") + m); if (!c) fails++; };
const ORIGIN = "https://utente.github.io", TOKEN = "t".repeat(40);
const calls = [];
const UID = "07cc67f4-45d6-494b-adac-09b5cbc7e2b5", SID = "497f6eca-6276-4993-bfeb-53cbbbba6f08";
globalThis.fetch = async (url, opt) => {
  calls.push({ url, opt });
  const u = new URL(url);
  const J = (o, s) => new Response(JSON.stringify(o), { status: s || 200, headers: { "Content-Type": "application/json" } });
  if (u.pathname === "/application") return J({ name: "myFinances", environment: "PRODUCTION", active: true, redirect_urls: ["https://utente.github.io/app/"], countries: ["LT"] });
  if (u.pathname === "/aspsps") return J({ aspsps: [{ name: "Revolut", country: "LT", maximum_consent_validity: 15552000, beta: false }, { name: "SEB", country: "LT", maximum_consent_validity: 7776000 }] });
  if (u.pathname === "/auth") return J({ url: "https://auth.enablebanking.com/ais/start?sessionid=x", authorization_id: "x" });
  if (u.pathname === "/sessions" && opt.method === "POST") return J({ session_id: SID, access: { valid_until: "2027-05-01T00:00:00Z" }, aspsp: { name: "Revolut", country: "LT" }, accounts: [{ uid: UID, currency: "CHF", name: "Marco", account_id: { iban: "LT00 0000 0000 0000 1234" } }] });
  if (u.pathname === "/sessions/" + SID && opt.method === "GET") return J({ status: "AUTHORIZED", access: { valid_until: "2027-05-01T00:00:00Z" }, accounts: [UID] });
  if (u.pathname === "/sessions/" + SID && opt.method === "DELETE") return J({ message: "OK" });
  if (u.pathname.startsWith("/accounts/")) { if (opt.headers["Psu-Ip-Address"] && u.searchParams.get("date_from") === "2026-01-01") return J({ code: 422, error: "PSU_HEADER_NOT_PROVIDED" }, 422); return J({ transactions: [{ transaction_id: "a1", transaction_amount: { currency: "CHF", amount: "12.50" }, credit_debit_indicator: "DBIT", status: "BOOK", booking_date: "2026-11-01", creditor: { name: "Coop" } }], continuation_key: null }); }
  return J({ error: "?" }, 404);
};
for (const fmt of ["pkcs8", "pkcs1"]) {
  const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048, publicKeyEncoding: { type: "spki", format: "pem" }, privateKeyEncoding: { type: fmt, format: "pem" } });
  const env = { EB_APP_ID: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee", EB_PRIVATE_KEY: privateKey, APP_TOKEN: TOKEN, ALLOWED_ORIGIN: ORIGIN, REDIRECT_URL: "https://utente.github.io/app/" };
  const req = (path, body, o) => new Request("https://ponte.example.workers.dev" + path, Object.assign({ method: "POST", headers: { Origin: ORIGIN, Authorization: "Bearer " + TOKEN, "Content-Type": "application/json", "CF-Connecting-IP": "1.2.3.4" }, body: JSON.stringify(body || {}) }, o || {}));
  calls.length = 0;
  let r = await worker.fetch(new Request("https://p/", { method: "GET" }), env); let d = await r.json();
  ok(!d.ok && d.missing.join() === "FAMIGLIA" && d.version === "2.0.1" && d.bank === true && d.private === true && !JSON.stringify(d).includes(TOKEN), fmt + ": stato del servizio senza segreti esposti (manca solo lo spazio dati)");
  r = await worker.fetch(new Request("https://p/check", { method: "GET" }), env); d = await r.json();
  ok(r.status === 405 && d.error === "method_not_allowed", fmt + ": indirizzo aperto dal browser (GET) rifiutato con 405");
  r = await worker.fetch(new Request("https://p/check", { method: "OPTIONS", headers: { Origin: ORIGIN } }), env);
  ok(r.status === 204 && r.headers.get("Access-Control-Allow-Origin") === ORIGIN, fmt + ": CORS preflight");
  r = await worker.fetch(req("/check", {}, { headers: { Origin: ORIGIN, Authorization: "Bearer sbagliato" } }), env);
  ok(r.status === 401, fmt + ": token sbagliato rifiutato");
  r = await worker.fetch(req("/check", {}, { headers: { Origin: "https://altro.sito", Authorization: "Bearer " + TOKEN } }), env);
  ok(r.status === 403, fmt + ": origine non consentita rifiutata");
  r = await worker.fetch(req("/check"), env); d = await r.json();
  ok(r.status === 200 && d.active && d.redirect_ok, fmt + ": verifica applicazione");
  const auth = calls[calls.length - 1].opt.headers.Authorization.replace("Bearer ", "");
  const [h, p, s] = auth.split(".");
  const head = JSON.parse(Buffer.from(h, "base64url")), pay = JSON.parse(Buffer.from(p, "base64url"));
  const v = createVerify("RSA-SHA256"); v.update(h + "." + p);
  ok(v.verify(publicKey, Buffer.from(s, "base64url")) && head.kid === env.EB_APP_ID && head.alg === "RS256" && pay.iss === "enablebanking.com" && pay.aud === "api.enablebanking.com" && pay.exp - pay.iat <= 86400, fmt + ": JWT firmato correttamente");
  r = await worker.fetch(req("/banks", { country: "LT" }), env); d = await r.json();
  ok(d.banks.length === 1 && d.banks[0].name === "Revolut", fmt + ": cerca Revolut");
  r = await worker.fetch(req("/connect", { country: "LT", name: "Revolut", state: "abcdefghijklmnopqrstuv", days: 180 }), env); d = await r.json();
  const ab = JSON.parse(calls[calls.length - 1].opt.body);
  ok(d.url && ab.redirect_url === env.REDIRECT_URL && ab.psu_type === "personal" && ab.aspsp.name === "Revolut" && new Date(ab.access.valid_until) > new Date(Date.now() + 170 * 864e5), fmt + ": avvio consenso con indirizzo di ritorno fisso");
  r = await worker.fetch(req("/connect", { country: "LT", name: "Revolut", state: "x" }), env);
  ok(r.status === 400, fmt + ": state non valido rifiutato");
  r = await worker.fetch(req("/session", { code: "abc" }), env); d = await r.json();
  ok(d.session_id === SID && d.accounts[0].uid === UID && d.accounts[0].iban === "\u2022\u2022\u2022\u2022 1234", fmt + ": sessione creata, IBAN mascherato");
  r = await worker.fetch(req("/transactions", { account_uid: UID, date_from: "2026-10-01" }), env); d = await r.json();
  ok(d.transactions.length === 1 && calls[calls.length - 1].opt.headers["Psu-Ip-Address"] === "1.2.3.4", fmt + ": movimenti con intestazioni PSU");
  r = await worker.fetch(req("/transactions", { account_uid: UID, date_from: "2026-01-01" }), env); d = await r.json();
  ok(r.status === 200 && d.transactions.length === 1 && !calls[calls.length - 1].opt.headers["Psu-Ip-Address"], fmt + ": nuovo tentativo senza intestazioni PSU");
  r = await worker.fetch(req("/transactions", { account_uid: "../../payments" }), env);
  ok(r.status === 400, fmt + ": percorso non valido rifiutato");
  r = await worker.fetch(req("/payments", {}), env);
  ok(r.status === 404, fmt + ": nessun accesso ai pagamenti");
  r = await worker.fetch(req("/status", { session_id: SID }), env); d = await r.json();
  ok(d.status === "AUTHORIZED", fmt + ": stato del consenso");
  r = await worker.fetch(req("/disconnect", { session_id: SID }), env); d = await r.json();
  ok(d.ok, fmt + ": scollegamento");
}
/* cassaforte della famiglia (KV simulato) */
{
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048, publicKeyEncoding: { type: "spki", format: "pem" }, privateKeyEncoding: { type: "pkcs8", format: "pem" } });
  const base = { EB_APP_ID: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee", EB_PRIVATE_KEY: privateKey, APP_TOKEN: TOKEN, ALLOWED_ORIGIN: ORIGIN, REDIRECT_URL: "https://utente.github.io/app/" };
  const req = (body, tok) => new Request("https://ponte.example.workers.dev/family", { method: "POST", headers: { Origin: ORIGIN, Authorization: "Bearer " + (tok || TOKEN), "Content-Type": "application/json" }, body: JSON.stringify(body) });
  let r = await worker.fetch(req({ op: "get", fid: "f".repeat(24) }), base);
  ok(r.status === 501 && (await r.json()).error === "family_storage_missing", "famiglia: spazio KV mancante segnalato");
  const mem = new Map();
  const KV = { get: async (k, t) => mem.has(k) ? (t === "json" ? JSON.parse(mem.get(k)) : mem.get(k)) : null, put: async (k, v) => { mem.set(k, v); }, delete: async k => { mem.delete(k); } };
  const env = Object.assign({ FAMIGLIA: KV }, base), FID = "Ab3_-".repeat(5) + "xyz", DATA = "v1.g.aaaaaaaaaaaaaaaa.bbbbbbbbbbbbbbbbbbbb";
  r = await worker.fetch(new Request("https://p/", { method: "GET" }), env); let d = await r.json();
  ok(d.family === true && !JSON.stringify(d).includes(TOKEN), "famiglia: stato del ponte indica lo spazio pronto");
  r = await worker.fetch(new Request("https://ponte.example.workers.dev/family", { method: "POST", headers: { Origin: ORIGIN, "Content-Type": "application/json" }, body: JSON.stringify({ op: "get", fid: FID }) }), env);
  ok(r.status === 404 && (await r.json()).error === "family_not_found", "famiglia: funzione per tutti, senza codice di accesso");
  r = await worker.fetch(req({ op: "get", fid: FID }, "x".repeat(40)), env);
  ok(r.status === 404, "famiglia: un codice di accesso sbagliato non conta (app di versioni precedenti)");
  r = await worker.fetch(new Request("https://ponte.example.workers.dev/family", { method: "POST", headers: { Origin: "https://altro.sito", "Content-Type": "application/json" }, body: JSON.stringify({ op: "get", fid: FID }) }), env);
  ok(r.status === 403, "famiglia: solo dall'indirizzo dell'app");
  r = await worker.fetch(req({ op: "get", fid: "../x" }), env);
  ok(r.status === 400, "famiglia: identificativo non valido rifiutato");
  r = await worker.fetch(req({ op: "get", fid: FID }), env);
  ok(r.status === 404, "famiglia: inesistente");
  r = await worker.fetch(req({ op: "put", fid: FID, data: "testo in chiaro", create: true }), env);
  ok(r.status === 400, "famiglia: rifiuta dati non cifrati");
  r = await worker.fetch(req({ op: "put", fid: FID, data: DATA, create: true }), env); d = await r.json();
  ok(r.status === 200 && d.ver === 1, "famiglia: creata (versione 1)");
  r = await worker.fetch(req({ op: "put", fid: FID, data: DATA, create: true }), env);
  ok(r.status === 409, "famiglia: non si crea due volte");
  r = await worker.fetch(req({ op: "get", fid: FID }), env); d = await r.json();
  ok(d.ver === 1 && d.data === DATA, "famiglia: lettura");
  r = await worker.fetch(req({ op: "get", fid: FID, have: 1 }), env); d = await r.json();
  ok(d.same === true && !d.data, "famiglia: nessun dato se gia' aggiornata");
  r = await worker.fetch(req({ op: "put", fid: FID, data: DATA + "c", base: 1 }), env); d = await r.json();
  ok(d.ver === 2, "famiglia: scrittura sulla versione attuale");
  r = await worker.fetch(req({ op: "put", fid: FID, data: DATA, base: 1 }), env); d = await r.json();
  ok(r.status === 409 && d.ver === 2, "famiglia: scrittura su versione vecchia rifiutata (conflitto)");
  r = await worker.fetch(req({ op: "delete", fid: FID }), env);
  r = await worker.fetch(req({ op: "get", fid: FID }), env);
  ok(r.status === 404, "famiglia: sciolta");
}
/* Interactive Brokers (Flex Web Service simulato) */
{
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048, publicKeyEncoding: { type: "spki", format: "pem" }, privateKeyEncoding: { type: "pkcs8", format: "pem" } });
  const IBT = "123456789012345678901234", base = { EB_APP_ID: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee", EB_PRIVATE_KEY: privateKey, APP_TOKEN: TOKEN, ALLOWED_ORIGIN: ORIGIN, REDIRECT_URL: "https://utente.github.io/app/", IBKR_POLL_MS: "0" };
  const req = body => new Request("https://ponte.example.workers.dev/ibkr", { method: "POST", headers: { Origin: ORIGIN, Authorization: "Bearer " + TOKEN, "Content-Type": "application/json" }, body: JSON.stringify(body || {}) });
  const XML = (await import("node:fs")).readFileSync(new URL("./fixtures/flex-esempio.xml", import.meta.url), "utf8");
  let ib = [], mode = "ok", pending = 1;
  globalThis.fetch = async (url, opt) => {
    const u = new URL(url); ib.push({ u, opt });
    const X = t => new Response(t, { status: 200, headers: { "Content-Type": "text/xml" } });
    if (u.pathname.endsWith("/SendRequest")) {
      if (mode === "expired") return X("<FlexStatementResponse timestamp='x'><Status>Fail</Status><ErrorCode>1012</ErrorCode><ErrorMessage>Token has expired.</ErrorMessage></FlexStatementResponse>");
      return X("<FlexStatementResponse timestamp='x'><Status>Success</Status><ReferenceCode>9876543210</ReferenceCode><Url>" + (mode === "evil" ? "https://evil.example.com/steal" : "https://gdcdyn.interactivebrokers.com/Universal/servlet/FlexStatementService.GetStatement") + "</Url></FlexStatementResponse>");
    }
    if (/GetStatement/.test(u.pathname)) {
      if (mode === "blocked" && u.hostname === "gdcdyn.interactivebrokers.com") return new Response("<html>Forbidden</html>", { status: 403 });
      if (mode === "ua" && opt.headers["User-Agent"] !== "Java/1.8") return new Response("<html>Forbidden</html>", { status: 403 });
      if (mode === "down") return new Response("error code: 530", { status: 530 });
      if (mode === "slow" || pending-- > 0) return X("<FlexStatementResponse timestamp='x'><Status>Warn</Status><ErrorCode>1019</ErrorCode><ErrorMessage>Statement generation in progress. Please try again shortly.</ErrorMessage></FlexStatementResponse>");
      return X(XML);
    }
    return new Response("{}", { status: 404 });
  };
  let r = await worker.fetch(req({}), base), d = await r.json();
  ok(r.status === 501 && d.error === "ibkr_not_configured", "ibkr: senza token segnala la configurazione mancante");
  const env = Object.assign({ IBKR_TOKEN: IBT, IBKR_QUERY_ID: "1099104" }, base);
  r = await worker.fetch(req({ op: "status" }), env); d = await r.json();
  ok(d.configured === true && ib.length === 0, "ibkr: stato senza chiamare Interactive Brokers");
  r = await worker.fetch(new Request("https://p/", { method: "GET" }), env); d = await r.json();
  ok(d.ibkr === true && d.version === "2.0.1" && !JSON.stringify(d).includes(IBT), "ibkr: stato del ponte senza esporre il token");
  ib = []; pending = 1;
  r = await worker.fetch(req({}), env); d = await r.json();
  const send = ib[0], gets = ib.filter(x => /GetStatement/.test(x.u.pathname));
  ok(r.status === 200 && /<FlexQueryResponse/.test(d.xml) && send.u.searchParams.get("t") === IBT && send.u.searchParams.get("q") === "1099104" && send.u.searchParams.get("v") === "3", "ibkr: report scaricato (SendRequest con token, Query ID e versione 3)");
  ok(gets.length === 2 && gets[1].u.searchParams.get("q") === "9876543210" && gets[0].u.hostname === "gdcdyn.interactivebrokers.com", "ibkr: attende il report in preparazione (1019) e riprova");
  ok(ib.every(x => /^myFinancesOnFire\//.test(x.opt.headers["User-Agent"])), "ibkr: intestazione User-Agent impostata");
  ok(!JSON.stringify(d).includes(IBT), "ibkr: il token non torna all'app");
  ib = []; mode = "evil"; pending = 0;
  r = await worker.fetch(req({}), env);
  ok(r.status === 200 && ib.every(x => /interactivebrokers\.com$/.test(x.u.hostname)), "ibkr: scarica solo da interactivebrokers.com");
  mode = "expired"; r = await worker.fetch(req({}), env); d = await r.json();
  ok(r.status === 502 && d.error === "ibkr_error" && d.code === "1012", "ibkr: token scaduto riportato con il codice");
  ib = []; mode = "slow"; r = await worker.fetch(req({}), env); d = await r.json();
  ok(r.status === 504 && d.error === "ibkr_pending" && ib.length <= 7, "ibkr: rinuncia dopo pochi tentativi (" + ib.length + " richieste, limite 10 al minuto)");
  ib = []; mode = "blocked"; pending = 0; r = await worker.fetch(req({}), env); d = await r.json();
  let gs = ib.filter(x => /GetStatement/.test(x.u.pathname));
  ok(r.status === 200 && /<FlexQueryResponse/.test(d.xml) && gs.length === 2 && gs[1].u.hostname === "ndcdyn.interactivebrokers.com", "ibkr 2.0.1: server del report bloccato (403), scarica dall'indirizzo standard");
  ib = []; mode = "ua"; r = await worker.fetch(req({}), env); d = await r.json();
  gs = ib.filter(x => /GetStatement/.test(x.u.pathname));
  ok(r.status === 200 && gs.length === 3 && gs[2].opt.headers["User-Agent"] === "Java/1.8", "ibkr 2.0.1: se serve usa il User-Agent documentato da IBKR");
  ib = []; mode = "down"; r = await worker.fetch(req({}), env); d = await r.json();
  ok(r.status === 502 && d.error === "ibkr_error" && d.code === "530" && /GetStatement ndcdyn/.test(d.message) && ib.length <= 7 && !JSON.stringify(d).includes(IBT), "ibkr 2.0.1: IBKR irraggiungibile, errore chiaro dopo " + ib.length + " richieste");
  mode = "ok";
  r = await worker.fetch(req({}), Object.assign({}, env, { IBKR_QUERY_ID: "abc" })); d = await r.json();
  ok(r.status === 400 && d.error === "ibkr_bad_query", "ibkr: Query ID non valido rifiutato");
}
/* 2.0: copia di sicurezza per tutti (nessun codice di accesso), funzioni personali solo con APP_TOKEN */
{
  const mem = new Map(), puts = [];
  const KV = { get: async (k, t) => mem.has(k) ? (t === "json" ? JSON.parse(mem.get(k)) : mem.get(k)) : null, put: async (k, v, o) => { puts.push({ k, o }); mem.set(k, v); }, delete: async k => { mem.delete(k); } };
  const env = { ALLOWED_ORIGIN: ORIGIN, FAMIGLIA: KV };
  const post = (path, body, headers) => worker.fetch(new Request("https://ponte.example.workers.dev" + path, { method: "POST", headers: Object.assign({ Origin: ORIGIN, "Content-Type": "application/json" }, headers || {}), body: JSON.stringify(body || {}) }), env);
  let r = await worker.fetch(new Request("https://p/", { method: "GET" }), env), d = await r.json();
  ok(d.ok && d.backup && !d.bank && !d.private && d.missing.length === 0, "servizio per tutti: pronto con ALLOWED_ORIGIN e spazio dati, senza Enable Banking");
  r = await post("/v1/ping"); d = await r.json();
  ok(r.status === 200 && d.ok && d.version === "2.0.1" && d.backup, "servizio: verifica dall'app senza codice di accesso");
  r = await post("/check");
  ok(r.status === 401, "servizio: le funzioni personali restano chiuse senza APP_TOKEN");
  r = await post("/v1/private", {}, { Authorization: "Bearer " + "z".repeat(40) });
  ok(r.status === 401, "servizio: con APP_TOKEN non impostato nessun codice apre le funzioni personali");
  const ID = "a".repeat(64), WK = "b".repeat(64), DATA = "v1.g.aaaaaaaaaaaaaaaa." + "c".repeat(400);
  r = await post("/v1/backup", { op: "get", id: ID, wk: WK });
  ok(r.status === 404 && (await r.json()).error === "backup_not_found", "copia: inesistente");
  r = await post("/v1/backup", { op: "put", id: "../x", wk: WK, data: DATA });
  ok(r.status === 400, "copia: identificativo non valido rifiutato");
  r = await post("/v1/backup", { op: "put", id: ID, wk: WK, data: "testo in chiaro" });
  ok(r.status === 400, "copia: rifiuta dati non cifrati");
  r = await post("/v1/backup", { op: "put", id: ID, wk: WK, data: DATA }); d = await r.json();
  const rec = JSON.parse(mem.get("bk:" + ID));
  ok(r.status === 200 && d.ok && d.size === DATA.length && rec.data === DATA && !mem.get("bk:" + ID).includes(WK) && /^[0-9a-f]{64}$/.test(rec.wh), "copia: salvata, la chiave di scrittura non e' conservata (solo l'impronta)");
  ok(puts[puts.length - 1].o && puts[puts.length - 1].o.expirationTtl === 400 * 86400, "copia: scade se non viene rinnovata per 400 giorni");
  r = await post("/v1/backup", { op: "get", id: ID, wk: WK }); d = await r.json();
  ok(r.status === 200 && d.data === DATA && d.prev === null && d.at, "copia: lettura con la chiave giusta");
  r = await post("/v1/backup", { op: "get", id: ID, wk: "d".repeat(64) });
  ok(r.status === 403, "copia: chiave sbagliata, niente lettura");
  r = await post("/v1/backup", { op: "put", id: ID, wk: "d".repeat(64), data: DATA });
  ok(r.status === 403 && JSON.parse(mem.get("bk:" + ID)).data === DATA, "copia: chiave sbagliata, niente sovrascrittura");
  r = await post("/v1/backup", { op: "delete", id: ID, wk: "d".repeat(64) });
  ok(r.status === 403 && mem.has("bk:" + ID), "copia: chiave sbagliata, niente cancellazione");
  r = await post("/v1/backup", { op: "put", id: ID, wk: WK, data: DATA + "e" });
  ok(r.status === 200 && !mem.has("bk:" + ID + ":prev"), "copia: aggiornata nello stesso giorno senza tenere la precedente");
  r = await post("/v1/backup", { op: "put", id: ID, wk: WK, data: "v1.g.aaaaaaaaaaaaaaaa.ffff" });
  ok(r.status === 200 && JSON.parse(mem.get("bk:" + ID + ":prev")).data === DATA + "e", "copia: molto piu' piccola della precedente, la precedente resta da parte");
  r = await post("/v1/backup", { op: "info", id: ID, wk: WK }); d = await r.json();
  ok(r.status === 200 && !d.data && d.size === "v1.g.aaaaaaaaaaaaaaaa.ffff".length && d.prev && d.prev.size === DATA.length + 1, "copia: informazioni senza scaricare i dati");
  r = await post("/v1/backup", { op: "get", id: ID, wk: WK, which: "prev" }); d = await r.json();
  ok(r.status === 200 && d.data === DATA + "e" && d.prev === null, "copia: si puo' riprendere quella precedente");
  /* copia di una settimana fa: diventa la precedente */
  const old = JSON.parse(mem.get("bk:" + ID)); old.at = new Date(Date.now() - 8 * 864e5).toISOString(); mem.set("bk:" + ID, JSON.stringify(old));
  r = await post("/v1/backup", { op: "put", id: ID, wk: WK, data: "v1.g.aaaaaaaaaaaaaaaa.gggg" });
  ok(r.status === 200 && JSON.parse(mem.get("bk:" + ID + ":prev")).data === "v1.g.aaaaaaaaaaaaaaaa.ffff", "copia: quella di piu' di 7 giorni fa resta come precedente");
  r = await post("/v1/backup", { op: "delete", id: ID, wk: WK });
  ok(r.status === 200 && !mem.has("bk:" + ID) && !mem.has("bk:" + ID + ":prev"), "copia: cancellata con la chiave giusta (anche la precedente)");
  r = await worker.fetch(new Request("https://ponte.example.workers.dev/v1/backup", { method: "POST", headers: { Origin: "https://altro.sito", "Content-Type": "application/json" }, body: JSON.stringify({ op: "get", id: ID, wk: WK }) }), env);
  ok(r.status === 403, "copia: solo dall'indirizzo dell'app");
  r = await worker.fetch(new Request("https://ponte.example.workers.dev/v1/backup", { method: "POST", headers: { Origin: ORIGIN, "Content-Type": "application/json", "Content-Length": String(20 * 1024 * 1024) }, body: "{}" }), env);
  ok(r.status === 413, "copia: richieste troppo grandi rifiutate");
  r = await worker.fetch(new Request("https://p/v1/backup", { method: "POST", headers: { Origin: ORIGIN }, body: JSON.stringify({ op: "get", id: ID, wk: WK }) }), { ALLOWED_ORIGIN: ORIGIN });
  ok(r.status === 501 && (await r.json()).error === "storage_missing", "copia: spazio dati mancante segnalato");
  /* limite per indirizzo IP */
  let last = 0;
  for (let i = 0; i < 45; i++) { const x = await worker.fetch(new Request("https://p/v1/backup", { method: "POST", headers: { Origin: ORIGIN, "CF-Connecting-IP": "9.9.9.9" }, body: JSON.stringify({ op: "put", id: "f".repeat(64), wk: WK, data: DATA }) }), env); last = x.status; }
  ok(last === 429, "copia: troppe scritture dallo stesso indirizzo IP fermate (429)");
  /* nuove copie dallo stesso indirizzo: al massimo 10 all'ora */
  const made = [];
  for (let i = 0; i < 12; i++) { const x = await worker.fetch(new Request("https://p/v1/backup", { method: "POST", headers: { Origin: ORIGIN, "CF-Connecting-IP": "8.8.8.8" }, body: JSON.stringify({ op: "put", id: (i + 10).toString(16).padStart(64, "0"), wk: WK, data: DATA }) }), env); made.push(x.status); }
  ok(made.filter(x => x === 200).length === 10 && made[11] === 429, "copia: al massimo 10 copie nuove all'ora dallo stesso indirizzo IP");
  r = await post("/v1/backup", { op: "put", id: "e".repeat(64), wk: WK, data: "v1.g.aaaa." + "x".repeat(5000001) });
  ok(r.status === 400, "copia: oltre 5 MB rifiutata");
}
console.log(fails ? fails + " test falliti" : "Tutti i test del ponte passati");
process.exitCode = fails ? 1 : 0;
