/* myFinances on FIRE · servizio myFinances (il "ponte"), versione 2
   ---------------------------------------------------------------------
   Gira come Cloudflare Worker (piano gratuito). E' UN SOLO servizio per tutti quelli che usano l'app:
   il suo indirizzo e' gia' scritto nell'app (file servizio.json del repository), chi usa l'app non configura nulla.

   Funzioni per tutti (nessun codice di accesso: rispondono solo all'indirizzo dell'app, ALLOWED_ORIGIN):
   - /v1/backup  copia di sicurezza automatica: un pacchetto per persona, cifrato sul telefono con il codice di recupero.
                 Il servizio e Cloudflare vedono solo dati illeggibili: senza il codice nessuno li apre,
                 nemmeno chi gestisce il servizio. La copia scade se non viene rinnovata per 400 giorni.
   - /family     copia condivisa della famiglia, cifrata con la chiave che passa solo nel QR.
   - /v1/ping    verifica dall'app (indirizzo e spazio dati).

   Funzioni personali di chi gestisce il servizio (serve il codice APP_TOKEN, che sta solo nei suoi telefoni):
   - collegamento automatico con la banca tramite Enable Banking, solo in LETTURA: conserva la chiave privata,
     firma le richieste (JWT RS256), non salva movimenti, non puo' fare pagamenti;
   - report Flex di Interactive Brokers (sola lettura) con il token che resta qui.

   Impostazioni in Cloudflare
     Settings > Variables and Secrets:
       ALLOWED_ORIGIN  testo    https://TUO-UTENTE.github.io                     (obbligatoria)
     Settings > Bindings, un "KV namespace":
       FAMIGLIA        KV       spazio Workers KV, es. myfinances-famiglia         (obbligatorio: copie e famiglia)
     Solo per le funzioni personali (Settings > Variables and Secrets):
       APP_TOKEN       segreto  codice lungo generato dall'app (Altro > Impostazioni avanzate)
       EB_APP_ID       testo    ID dell'applicazione Enable Banking (il nome del file .pem senza estensione)
       EB_PRIVATE_KEY  segreto  contenuto completo del file .pem
       REDIRECT_URL    testo    indirizzo esatto dell'app, es. https://TUO-UTENTE.github.io/myFinancesOnFire/
       IBKR_TOKEN      segreto  token del Flex Web Service (Performance & Reports > Flex Queries)
       IBKR_QUERY_ID   testo    numero (Query ID) della Activity Flex Query
*/
const API = "https://api.enablebanking.com";
const VERSION = "2.0.1";
let KEY_CACHE = null, JWT_CACHE = null;
/* funzioni per tutti: nessun codice di accesso */
const PUBLIC = { "/v1/backup": backup, "/family": family, "/v1/ping": ping };
const MAX_BODY = 16 * 1024 * 1024;

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const allowed = String(env.ALLOWED_ORIGIN || "").split(",").map(s => s.trim().replace(/\/+$/, "")).filter(Boolean);
    const okOrigin = allowed.includes(origin);
    const cors = { "Access-Control-Allow-Origin": okOrigin ? origin : (allowed[0] || "null"), "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Authorization, Content-Type", "Access-Control-Max-Age": "86400", "Vary": "Origin" };
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname === "/") {
      const missing = ["ALLOWED_ORIGIN"].filter(k => !env[k]).concat(hasKv(env) ? [] : ["FAMIGLIA"]);
      return json({ ok: missing.length === 0, service: "myfinances", version: VERSION, missing, backup: hasKv(env), family: hasKv(env),
        private: !!env.APP_TOKEN, bank: hasBank(env), ibkr: hasIbkr(env) }, 200, cors);
    }
    if (request.method !== "POST") return json({ error: "method_not_allowed", hint: "service address expected, e.g. https://myfinances-ponte.NAME.workers.dev" }, 405, cors);
    if (!okOrigin) return json({ error: "origin_not_allowed", origin }, 403, cors);
    if (+(request.headers.get("Content-Length") || 0) > MAX_BODY) return json({ error: "too_large" }, 413, cors);
    const pub = PUBLIC[url.pathname];
    if (!pub && !(await tokenOk(request, env))) return json({ error: "unauthorized" }, 401, cors);
    let body = {};
    try { body = await request.json(); } catch (e) { body = {}; }
    if (!body || typeof body !== "object") body = {};
    if (pub) {
      body._ip = request.headers.get("CF-Connecting-IP") || "";
      if (!rate(body._ip, url.pathname, body.op)) return json({ error: "too_many_requests" }, 429, cors);
      try { return await pub(body, env, cors); }
      catch (e) { return json({ error: "service_error", detail: String((e && e.message) || e).slice(0, 300) }, 502, cors); }
    }
    try {
      switch (url.pathname) {
        case "/v1/private": return json({ ok: true, version: VERSION, bank: hasBank(env), ibkr: hasIbkr(env), family: hasKv(env) }, 200, cors);
        case "/check": {
          if (!hasBank(env)) return json({ error: "bank_not_configured" }, 501, cors);
          const r = await eb(env, "GET", "/application");
          if (!r.ok) return upstreamError(r, cors);
          const d = await r.json();
          return json({ name: d.name, environment: d.environment, active: d.active, redirect_urls: d.redirect_urls, countries: d.countries,
            redirect_ok: (d.redirect_urls || []).includes(env.REDIRECT_URL), redirect_url: env.REDIRECT_URL, family: hasKv(env), ibkr: hasIbkr(env), version: VERSION }, 200, cors);
        }
        case "/banks": {
          const country = String(body.country || "LT").toUpperCase();
          if (!/^[A-Z]{2}$/.test(country)) return json({ error: "bad_country" }, 400, cors);
          const filter = String(body.name || "revolut").toLowerCase();
          const r = await eb(env, "GET", "/aspsps?country=" + country + "&psu_type=personal&service=AIS");
          if (!r.ok) return upstreamError(r, cors);
          const d = await r.json();
          const banks = (d.aspsps || []).filter(a => String(a.name).toLowerCase().includes(filter))
            .map(a => ({ name: a.name, country: a.country, maximum_consent_validity: a.maximum_consent_validity, beta: !!a.beta, required_psu_headers: a.required_psu_headers || [] }));
          return json({ banks }, 200, cors);
        }
        case "/connect": {
          const country = String(body.country || "LT").toUpperCase(), name = String(body.name || "Revolut");
          const state = String(body.state || "");
          if (!/^[A-Z]{2}$/.test(country) || !/^[\w-]{16,80}$/.test(state)) return json({ error: "bad_request" }, 400, cors);
          const r0 = await eb(env, "GET", "/aspsps?country=" + country + "&psu_type=personal&service=AIS");
          if (!r0.ok) return upstreamError(r0, cors);
          const bank = ((await r0.json()).aspsps || []).find(a => a.name === name);
          if (!bank) return json({ error: "bank_not_found" }, 404, cors);
          const maxSec = Math.max(86400, +bank.maximum_consent_validity || 90 * 86400);
          const wantSec = Math.min(maxSec, Math.max(1, +body.days || 180) * 86400) - 600;
          const validUntil = new Date(Date.now() + wantSec * 1000).toISOString();
          const r = await eb(env, "POST", "/auth", { access: { valid_until: validUntil }, aspsp: { name, country }, state,
            redirect_url: env.REDIRECT_URL, psu_type: "personal", language: body.language || "it" });
          if (!r.ok) return upstreamError(r, cors);
          const d = await r.json();
          return json({ url: d.url, valid_until: validUntil }, 200, cors);
        }
        case "/session": {
          const code = String(body.code || "");
          if (!code || code.length > 400) return json({ error: "bad_code" }, 400, cors);
          const r = await eb(env, "POST", "/sessions", { code });
          if (!r.ok) return upstreamError(r, cors);
          const d = await r.json();
          return json({ session_id: d.session_id, valid_until: d.access && d.access.valid_until, aspsp: d.aspsp,
            accounts: (d.accounts || []).map(a => ({ uid: a.uid, currency: a.currency, name: a.name || a.product || a.details || "", iban: mask(a.account_id && a.account_id.iban) })) }, 200, cors);
        }
        case "/status": {
          const sid = String(body.session_id || "");
          if (!UUID.test(sid)) return json({ error: "bad_session" }, 400, cors);
          const r = await eb(env, "GET", "/sessions/" + sid);
          if (!r.ok) return upstreamError(r, cors);
          const d = await r.json();
          return json({ status: d.status, valid_until: d.access && d.access.valid_until, accounts: d.accounts || [] }, 200, cors);
        }
        case "/transactions": {
          const uid = String(body.account_uid || "");
          if (!UUID.test(uid)) return json({ error: "bad_account" }, 400, cors);
          const q = new URLSearchParams();
          if (body.date_from) { if (!DATE.test(body.date_from)) return json({ error: "bad_date" }, 400, cors); q.set("date_from", body.date_from); }
          if (body.date_to) { if (!DATE.test(body.date_to)) return json({ error: "bad_date" }, 400, cors); q.set("date_to", body.date_to); }
          if (body.continuation_key) q.set("continuation_key", String(body.continuation_key).slice(0, 2000));
          const path = "/accounts/" + uid + "/transactions" + (q.toString() ? "?" + q : "");
          let r = await eb(env, "GET", path, null, psuHeaders(request, env));
          let text = await r.text();
          if (r.status >= 400 && /PSU_HEADER|psu.?header/i.test(text)) { r = await eb(env, "GET", path); text = await r.text(); }
          return new Response(text, { status: r.ok ? 200 : 502, headers: Object.assign({ "Content-Type": "application/json", "Cache-Control": "no-store" }, cors) });
        }
        case "/disconnect": {
          const sid = String(body.session_id || "");
          if (!UUID.test(sid)) return json({ error: "bad_session" }, 400, cors);
          const r = await eb(env, "DELETE", "/sessions/" + sid);
          return json({ ok: r.ok }, 200, cors);
        }
        case "/ibkr": return await ibkr(body, env, cors);
        default: return json({ error: "not_found" }, 404, cors);
      }
    } catch (e) {
      return json({ error: "bridge_error", detail: String((e && e.message) || e).slice(0, 300) }, 502, cors);
    }
  }
};

/* verifica dall'app: indirizzo giusto, origine accettata, spazio dati presente */
async function ping(body, env, cors) {
  return json({ ok: true, service: "myfinances", version: VERSION, backup: hasKv(env), family: hasKv(env) }, 200, cors);
}

/* copia di sicurezza: un pacchetto cifrato per persona.
   id  = identificativo (64 caratteri esadecimali) derivato dal codice di recupero sul telefono
   wk  = chiave di scrittura, anche lei derivata dal codice: il servizio ne conserva solo l'impronta (SHA-256),
         chi non ha il codice non puo' leggere, sovrascrivere o cancellare la copia
   put: salva (la copia precedente resta come "prev" se ha piu' di 7 giorni o se la nuova e' molto piu' piccola)
   get: restituisce la copia (which: "prev" per quella precedente); info: solo data e dimensione; delete: cancella tutto */
const HEX64 = /^[0-9a-f]{64}$/;
const SEALED = /^v1\.[gr]\.[\w-]+\.[\w-]+$/;
const TTL = 400 * 86400;
const MAX_DATA = 5000000;   /* 5 MB: dieci anni di movimenti compressi stanno sotto 1 MB */
async function backup(body, env, cors) {
  if (!hasKv(env)) return json({ error: "storage_missing" }, 501, cors);
  const op = String(body.op || ""), id = String(body.id || ""), wk = String(body.wk || "");
  if (!HEX64.test(id) || !HEX64.test(wk)) return json({ error: "bad_request" }, 400, cors);
  const kv = env.FAMIGLIA, key = "bk:" + id, wh = await sha256hex(wk);
  const cur = await kv.get(key, "json");
  if (cur && !sameText(cur.wh, wh)) return json({ error: "wrong_key" }, 403, cors);
  if (op === "put") {
    const data = String(body.data || "");
    if (!SEALED.test(data) || data.length > MAX_DATA) return json({ error: "bad_data" }, 400, cors);
    if (!cur && !rate(body._ip, "create", "put")) return json({ error: "too_many_requests" }, 429, cors);
    if (cur && (Date.now() - Date.parse(cur.at) > 7 * 864e5 || data.length < cur.size * 0.6)) await kv.put(key + ":prev", JSON.stringify(cur), { expirationTtl: TTL });
    const next = { v: 1, at: new Date().toISOString(), size: data.length, wh, data };
    await kv.put(key, JSON.stringify(next), { expirationTtl: TTL });
    return json({ ok: true, at: next.at, size: next.size }, 200, cors);
  }
  if (op === "get" || op === "info") {
    const prev = await kv.get(key + ":prev", "json");
    const rec = body.which === "prev" ? prev : cur;
    if (!rec || !sameText(rec.wh, wh)) return json({ error: "backup_not_found" }, 404, cors);
    const out = { at: rec.at, size: rec.size, prev: body.which !== "prev" && prev ? { at: prev.at, size: prev.size } : null };
    if (op === "get") out.data = rec.data;
    return json(out, 200, cors);
  }
  if (op === "delete") { await kv.delete(key); await kv.delete(key + ":prev"); return json({ ok: true }, 200, cors); }
  return json({ error: "bad_request" }, 400, cors);
}

/* limite di richieste per indirizzo IP (nella memoria del Worker: protezione semplice contro gli abusi, non un muro) */
const HITS = new Map();
function rate(ip, path, op) {
  if (!ip) return true;
  const now = Date.now(), k = ip + "|" + path + "|" + (op === "put" || op === "delete" ? "w" : "r");
  let e = HITS.get(k);
  if (!e || now - e.t > 3600e3) { if (HITS.size > 5000) HITS.clear(); e = { t: now, n: 0 }; HITS.set(k, e); }
  e.n++;
  /* nuove copie o famiglie: poche all'ora (riempirebbero lo spazio); scritture e letture normali: molte di piu' */
  const max = path === "create" ? 10 : path === "/family" ? (k.endsWith("w") ? 300 : 900) : (k.endsWith("w") ? 40 : 120);
  return e.n <= max;
}

/* copia condivisa della famiglia: un solo valore cifrato per famiglia, con numero di versione.
   get: legge (se "have" e' gia' la versione attuale risponde senza dati)
   put: scrive solo se "base" e' la versione attuale (altrimenti 409: rileggi, unisci e riprova)
   delete: cancella (famiglia sciolta o chiave cambiata) */
const hasKv = env => !!(env.FAMIGLIA && typeof env.FAMIGLIA.get === "function");
async function family(body, env, cors) {
  if (!hasKv(env)) return json({ error: "family_storage_missing" }, 501, cors);
  const fid = String(body.fid || ""), op = String(body.op || "");
  if (!/^[\w-]{20,64}$/.test(fid)) return json({ error: "bad_family" }, 400, cors);
  const key = "fam:" + fid, kv = env.FAMIGLIA;
  if (op === "get") {
    const cur = await kv.get(key, "json");
    if (!cur) return json({ error: "family_not_found" }, 404, cors);
    if (body.have != null && +body.have === cur.ver) return json({ ver: cur.ver, at: cur.at, same: true }, 200, cors);
    return json({ ver: cur.ver, at: cur.at, data: cur.data }, 200, cors);
  }
  if (op === "put") {
    const data = String(body.data || "");
    if (!SEALED.test(data) || data.length > MAX_DATA) return json({ error: "bad_data" }, 400, cors);
    const cur = await kv.get(key, "json"), curVer = cur ? cur.ver : 0;
    if (body.create ? !!cur : !cur) return json({ error: body.create ? "conflict" : "family_not_found", ver: curVer }, body.create ? 409 : 404, cors);
    if (body.create && !rate(body._ip, "create", "put")) return json({ error: "too_many_requests" }, 429, cors);
    if (!body.create && +body.base !== curVer) return json({ error: "conflict", ver: curVer }, 409, cors);
    const next = { ver: curVer + 1, at: new Date().toISOString(), data };
    await kv.put(key, JSON.stringify(next), { expirationTtl: TTL });
    return json({ ver: next.ver, at: next.at }, 200, cors);
  }
  if (op === "delete") { await kv.delete(key); return json({ ok: true }, 200, cors); }
  return json({ error: "bad_request" }, 400, cors);
}

/* Interactive Brokers: Flex Web Service versione 3, solo report (nessun ordine possibile).
   1) SendRequest con token e Query ID -> codice di riferimento; 2) GetStatement finche' il report e' pronto. */
const IB_BASE = "https://ndcdyn.interactivebrokers.com/AccountManagement/FlexWebService";
const IB_WAIT = ["1001", "1004", "1005", "1006", "1007", "1008", "1009", "1019", "1021"];
const hasIbkr = env => !!(env.IBKR_TOKEN && env.IBKR_QUERY_ID && env.APP_TOKEN);
const hasBank = env => !!(env.EB_APP_ID && env.EB_PRIVATE_KEY && env.APP_TOKEN && env.REDIRECT_URL);
const xmlTag = (x, t) => { const m = String(x || "").match(new RegExp("<" + t + ">([^<]*)</" + t + ">", "i")); return m ? m[1].trim() : ""; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function ibkr(body, env, cors) {
  if (body.op === "status") return json({ configured: hasIbkr(env) }, 200, cors);
  if (!hasIbkr(env)) return json({ error: "ibkr_not_configured" }, 501, cors);
  const token = String(env.IBKR_TOKEN).trim(), query = String(env.IBKR_QUERY_ID).trim();
  if (!/^\d{3,12}$/.test(query)) return json({ error: "ibkr_bad_query" }, 400, cors);
  const H = { "User-Agent": "myFinancesOnFire/" + VERSION, "Accept": "application/xml,text/xml" };
  const pause = env.IBKR_POLL_MS !== undefined ? Math.max(0, +env.IBKR_POLL_MS || 0) : 3500;   /* attesa tra i tentativi (nei test: 0) */
  const fail = (code, message) => json({ error: "ibkr_error", code: String(code || ""), message: String(message || "").slice(0, 200) }, 502, cors);
  const r1 = await fetch(IB_BASE + "/SendRequest?t=" + encodeURIComponent(token) + "&q=" + encodeURIComponent(query) + "&v=3", { headers: H });
  const x1 = await r1.text();
  if (xmlTag(x1, "Status") !== "Success") return fail(xmlTag(x1, "ErrorCode") || r1.status, xmlTag(x1, "ErrorMessage") || "SendRequest");
  const ref = xmlTag(x1, "ReferenceCode");
  let url = xmlTag(x1, "Url") || IB_BASE + "/GetStatement";
  /* il report si scarica solo da interactivebrokers.com */
  try { if (!/(^|\.)interactivebrokers\.com$/i.test(new URL(url).hostname)) url = IB_BASE + "/GetStatement"; } catch (e) { url = IB_BASE + "/GetStatement"; }
  if (!/^\d+$/.test(ref)) return fail("", "reference");
  /* 2.0.1: se il server indicato da IBKR non risponde (403, 5xx, 530 di Cloudflare: nessuna risposta XML di IBKR),
     si passa all'indirizzo standard e poi a un User-Agent documentato da IBKR ("Java/1.8"). Gli errori XML di IBKR restano errori. */
  const std = IB_BASE + "/GetStatement", ways = [{ url, ua: H["User-Agent"] }];
  if (url !== std) ways.push({ url: std, ua: H["User-Agent"] });
  ways.push({ url: std, ua: "Java/1.8" });
  /* al massimo 6 tentativi: con la richiesta iniziale restano sotto il limite di 10 al minuto */
  let last = "", w = 0, http = 0;
  for (let i = 0; i < 6; i++) {
    await sleep(i === 0 ? Math.min(pause, 1500) : pause);
    const way = ways[w];
    let r2, x2 = "";
    try { r2 = await fetch(way.url + "?t=" + encodeURIComponent(token) + "&q=" + ref + "&v=3", { headers: Object.assign({}, H, { "User-Agent": way.ua }) }); x2 = await r2.text(); }
    catch (e) { r2 = { status: 0 }; }
    if (/<FlexQueryResponse[\s>]/.test(x2)) return new Response(JSON.stringify({ xml: x2 }), { status: 200, headers: Object.assign({ "Content-Type": "application/json", "Cache-Control": "no-store" }, cors) });
    last = xmlTag(x2, "ErrorCode");
    if (!last) {   /* nessuna risposta di IBKR: prova la strada successiva */
      http = r2.status;
      if (w < ways.length - 1) { w++; continue; }
      return fail(http || "", "GetStatement " + new URL(way.url).hostname);
    }
    if (!IB_WAIT.includes(last)) return fail(last, xmlTag(x2, "ErrorMessage") || "GetStatement");
  }
  return json({ error: "ibkr_pending", code: last }, 504, cors);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const json = (o, status, headers) => new Response(JSON.stringify(o), { status, headers: Object.assign({ "Content-Type": "application/json", "Cache-Control": "no-store" }, headers) });
const mask = iban => iban ? "\u2022\u2022\u2022\u2022 " + String(iban).replace(/\s/g, "").slice(-4) : "";
async function upstreamError(r, cors) {
  let detail = ""; try { detail = (await r.text()).slice(0, 600); } catch (e) { }
  return json({ error: "bank_error", status: r.status, detail }, r.status === 401 || r.status === 403 ? 502 : r.status >= 500 ? 502 : r.status, cors);
}
function psuHeaders(request, env) {
  return {
    "Psu-Ip-Address": request.headers.get("CF-Connecting-IP") || "127.0.0.1",
    "Psu-User-Agent": (request.headers.get("User-Agent") || "Mozilla/5.0").slice(0, 300),
    "Psu-Accept": "application/json",
    "Psu-Accept-Charset": "utf-8",
    "Psu-Accept-Encoding": "gzip, deflate, br",
    "Psu-Accept-language": (request.headers.get("Accept-Language") || "it").slice(0, 100),
    "Psu-Referer": String(env.REDIRECT_URL || "")
  };
}

const sha256hex = async t => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(t)))), b => b.toString(16).padStart(2, "0")).join("");
/* confronto di due testi in tempo costante */
const sameText = (a, b) => { a = String(a || ""); b = String(b || ""); if (a.length !== b.length || !a) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };

/* confronto del token in tempo costante */
async function tokenOk(request, env) {
  const got = (request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  const want = String(env.APP_TOKEN || "");
  if (!got || want.length < 24) return false;
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([crypto.subtle.digest("SHA-256", enc.encode(got)), crypto.subtle.digest("SHA-256", enc.encode(want))]);
  const x = new Uint8Array(a), y = new Uint8Array(b); let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

/* chiamata firmata a Enable Banking */
async function eb(env, method, path, body, extra) {
  const headers = Object.assign({ "Authorization": "Bearer " + (await jwt(env)), "Accept": "application/json" }, extra || {});
  if (body) headers["Content-Type"] = "application/json";
  return fetch(API + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
}
const b64url = bytes => { let s = ""; const u = new Uint8Array(bytes); for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
const b64urlStr = s => b64url(new TextEncoder().encode(s));
async function jwt(env) {
  const now = Math.floor(Date.now() / 1000);
  if (JWT_CACHE && JWT_CACHE.exp - 300 > now && JWT_CACHE.kid === env.EB_APP_ID && JWT_CACHE.src === env.EB_PRIVATE_KEY) return JWT_CACHE.token;
  const key = await privateKey(env);
  const head = b64urlStr(JSON.stringify({ typ: "JWT", alg: "RS256", kid: env.EB_APP_ID }));
  const exp = now + 3600;
  const payload = b64urlStr(JSON.stringify({ iss: "enablebanking.com", aud: "api.enablebanking.com", iat: now, exp }));
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(head + "." + payload));
  JWT_CACHE = { token: head + "." + payload + "." + b64url(sig), exp, kid: env.EB_APP_ID, src: env.EB_PRIVATE_KEY };
  return JWT_CACHE.token;
}
async function privateKey(env) {
  if (KEY_CACHE && KEY_CACHE.src === env.EB_PRIVATE_KEY) return KEY_CACHE.key;
  let pem = String(env.EB_PRIVATE_KEY || "").replace(/\\n/g, "\n").trim();
  const pkcs1 = /BEGIN RSA PRIVATE KEY/.test(pem);
  const b64 = pem.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  let der = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
  if (pkcs1) der = wrapPkcs1(der);
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  KEY_CACHE = { src: env.EB_PRIVATE_KEY, key };
  return key;
}
/* chiave "BEGIN RSA PRIVATE KEY" (PKCS#1) -> PKCS#8 */
function wrapPkcs1(der) {
  const len = n => n < 128 ? [n] : n < 256 ? [0x81, n] : n < 65536 ? [0x82, n >> 8, n & 255] : [0x83, n >> 16, (n >> 8) & 255, n & 255];
  const tlv = (tag, bytes) => [tag, ...len(bytes.length), ...bytes];
  const algo = [0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00];
  return new Uint8Array(tlv(0x30, [0x02, 0x01, 0x00, ...algo, ...tlv(0x04, Array.from(der))]));
}
