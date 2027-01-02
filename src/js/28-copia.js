/* myFinances on FIRE · copia di sicurezza automatica (Altro > Copia di sicurezza) e "Ritrova i miei dati"
   Pensata per chi non sa nulla di servizi e chiavi: la copia parte da sola, una volta al giorno, e per ritrovarla
   basta il codice di recupero (salvato in Google Password Manager, mandato a se stessi o scritto su un foglio). */
"use strict";
(function () {
const h = T.h, A = T.A, HOUR = 3600e3;

/* quando la copia automatica puo' partire: dati veri, configurazione finita, servizio disponibile */
A.cloudReady = S => !!(S && S.profile && S.profile.onboarded && !S.profile.demo && T.hasService(S));
A.cloudOn = S => A.cloudReady(S) && !!(S.cloud && S.cloud.code && S.cloud.on);
/* il codice c'e' ma non e' ancora stato messo al sicuro */
A.cloudNeedsSave = S => A.cloudOn(S) && !S.cloud.saved;

/* ---------- copia automatica ---------- */
A.cloudSoon = (ms, important) => {
  clearTimeout(A._cloudT);
  A._cloudT = setTimeout(() => A.cloudAuto(important), ms == null ? 10000 : ms);
  if (A._cloudT && A._cloudT.unref) A._cloudT.unref();
};
A.cloudAuto = async important => {
  const S = A.S;
  if (!A.cloudReady(S) || A._cloudBusy) return;
  if (!S.cloud || !S.cloud.code) { await T.cloudEnsure(S); if (A.S !== S) return; await T.save(S, true); if (A.view === "home") A.softRender(); }
  const C = S.cloud; if (!C.on) return;
  try { if (navigator.onLine === false) return; } catch (e) { }
  const now = Date.now(), last = Math.max(C.lastAt ? Date.parse(C.lastAt) : 0, C.checked ? Date.parse(C.checked) : 0), tried = C.lastTry ? Date.parse(C.lastTry) : 0;
  if (tried && now - tried < (C.lastError ? 1 : 0.15) * HOUR) return;   /* dopo un errore riprova al massimo ogni ora */
  if (last && now - last < (important ? 0.15 : 20) * HOUR) return;      /* una al giorno; dopo un cambiamento importante, 10 minuti */
  await A.cloudNow(true);
};
/* copia adesso: se i dati non sono cambiati non rimanda nulla (ma almeno una volta al mese, cosi' la copia non scade) */
A.cloudNow = async silent => {
  const S = A.S;
  if (A._cloudBusy || !A.cloudReady(S)) return false;
  A._cloudBusy = true;
  let ok = false;
  try {
    const C = await T.cloudEnsure(S);
    C.lastTry = new Date().toISOString();
    const print = await T.cloudPrint(S);
    const stale = !C.lastAt || Date.now() - Date.parse(C.lastAt) > 30 * 24 * HOUR;
    if (!silent || stale || print !== C.print) { const r = await T.cloudPut(S); Object.assign(C, { lastAt: r.at, size: r.size, print, checked: null }); }
    else C.checked = new Date().toISOString();
    C.lastError = null; ok = true;
    if (!silent) T.toast(T.tr("Copia di sicurezza fatta"));
  } catch (e) {
    if (S.cloud) S.cloud.lastError = String((e && e.message) || e).slice(0, 220);
    if (!silent && A.S === S) T.sheet(T.tr("Copia non riuscita"), h("p", String((e && e.message) || e)), [h("button.btn.primary", { type: "button", onclick: T.closeSheet }, "Ok")]);
  } finally {
    A._cloudBusy = false;
    /* se nel frattempo lo stato e' cambiato (ripristino, ricomincia da zero) non si salva quello vecchio */
    if (A.S === S) {
      await T.save(S, true);
      if (A.view === "home" || (A.view === "altro" && (!A.sub || A.sub === "copia" || A.sub === "backup"))) A.softRender();
    }
  }
  return ok;
};
/* all'avvio: codice per chi aggiorna l'app con dati gia' presenti, prima copia dopo 15 secondi, poi controllo ogni 30 minuti */
A.cloudStart = async () => {
  const S = A.S;
  if (A.cloudReady(S) && (!S.cloud || !S.cloud.code)) { await T.cloudEnsure(S); if (A.S === S) { await T.save(S, true); A.softRender(); } }
  A.cloudSoon(15000);
  if (!A._cloudIv) {
    A._cloudIv = setInterval(() => { try { if (document.visibilityState !== "hidden") A.cloudAuto(); } catch (e) { } }, 30 * 60e3);
    if (A._cloudIv && A._cloudIv.unref) A._cloudIv.unref();
  }
};

/* ---------- testi brevi per Altro e Home ---------- */
A.cloudDesc = S => {
  if (!A.cloudReady(S)) return S.meta.lastBackup ? T.tr("Su file, ultimo il ") + T.fmt.date(S.meta.lastBackup.slice(0, 10)) : T.tr("Solo su file \u00b7 mai fatto");
  const C = S.cloud || {};
  if (!C.on) return T.tr("Copia automatica spenta");
  if (C.lastAt) return T.tr("Automatica \u00b7 ultima ") + A.relTime(C.lastAt);
  return T.tr("Automatica \u00b7 la prima copia parte tra poco");
};
A.cloudPill = S => {
  if (!A.cloudReady(S)) return S.meta.lastBackup ? null : h("span.pill.warn", T.tr("Da fare"));
  const C = S.cloud || {};
  if (A.cloudNeedsSave(S)) return h("span.pill.warn", T.tr("Salva il codice"));
  if (C.on && C.lastError && (!C.lastAt || Date.now() - Date.parse(C.lastAt) > 48 * HOUR)) return h("span.pill.warn", T.tr("Errore"));
  return C.on && C.lastAt ? h("span.pill.ok", T.tr("Attiva")) : null;
};
A.cloudCard = () => h("div.card#cloudCard",
  h("h2", T.tr("Proteggi i tuoi dati")),
  h("p", T.tr("Ogni giorno l'app fa una copia di sicurezza cifrata. Se l'app si azzera o cambi telefono, la ritrovi con il tuo codice di recupero: mettilo al sicuro adesso, bastano 10 secondi.")),
  h("button.btn.primary.block", { type: "button", onclick: () => A.go("altro", "copia") }, T.tr("Salva il codice di recupero")));

/* ---------- mettere al sicuro il codice ---------- */
A.canManager = () => { try { return typeof window !== "undefined" && typeof window.PasswordCredential === "function" && !!(navigator.credentials && navigator.credentials.store); } catch (e) { return false; } };
A.canShare = () => { try { return typeof navigator.share === "function"; } catch (e) { return false; } };
const markSaved = async how => { const S = A.S; S.cloud.saved = true; S.cloud.savedHow = how; await T.save(S, true); A.render(); };
/* Google Password Manager (Chrome, Android): il codice diventa una "password" di questo sito, legata al tuo account Google */
A.codeToManager = async () => {
  const S = A.S, C = S.cloud;
  try {
    const cred = new window.PasswordCredential({ id: (S.profile.name ? S.profile.name + " \u00b7 " : "") + T.tr("codice di recupero"), name: T.APP.name, password: C.code });
    await navigator.credentials.store(cred);
  } catch (e) { T.toast(T.tr("Il gestore delle password non e' disponibile: invia il codice a te stesso o scrivilo su un foglio")); return; }
  if (await T.confirm(T.tr("Il codice e' stato salvato?"), T.tr("Google ti ha chiesto se salvare la password e hai toccato Salva? Se il messaggio non e' comparso, usa Invia a me stesso o scrivi il codice su un foglio."), T.tr("Si', e' salvato"))) await markSaved("manager");
};
A.codeFromManager = async () => {
  try { const c = await navigator.credentials.get({ password: true, mediation: "required" }); return c && c.password ? String(c.password) : null; }
  catch (e) { return null; }
};
A.codeShare = async () => {
  const C = A.S.cloud;
  try {
    await navigator.share({ title: T.APP.name, text: T.tr("Codice di recupero di myFinances on FIRE: {c}. Serve per ritrovare i dati se l'app si azzera o cambi telefono. Non darlo a nessuno.", { c: C.code }) });
    await markSaved("share");
  } catch (e) { /* condivisione annullata */ }
};
A.codeCopy = async () => {
  try { await navigator.clipboard.writeText(A.S.cloud.code); T.toast(T.tr("Codice copiato: incollalo nelle tue note o in un messaggio a te stesso")); }
  catch (e) { T.toast(T.tr("Tieni premuto sul codice per copiarlo.")); }
};

/* ---------- Altro > Copia di sicurezza ---------- */
A.renderCopia = card => {
  const S = A.S, ready = A.cloudReady(S);
  card.appendChild(h("h2", T.tr("Copia di sicurezza")));
  if (ready) {
    const C = S.cloud;
    if (!C || !C.code) {
      card.appendChild(h("div.row", h("span.spinner"), h("span.muted", T.tr("Preparo il codice di recupero..."))));
      if (!A._cloudPrep) { A._cloudPrep = true; T.cloudEnsure(S).then(() => T.save(S, true)).then(() => { A._cloudPrep = false; A.render(); A.cloudSoon(3000, true); }); }
      return;
    }
    card.appendChild(h("p.sub", T.tr("Ogni giorno l'app salva una copia cifrata di tutti i tuoi dati sul servizio myFinances. Se l'app si azzera o cambi telefono, la ritrovi con il codice di recupero.")));
    const err = C.on && C.lastError && (!C.lastAt || Date.now() - Date.parse(C.lastAt) > 48 * HOUR);
    card.appendChild(h("div.note" + (err || !C.on ? ".warn" : ""),
      h("b", !C.on ? T.tr("Copia automatica spenta") : err ? T.tr("L'ultima copia non e' riuscita") : C.lastAt ? T.tr("Attiva") : T.tr("La prima copia parte tra poco")),
      C.lastAt ? h("div", T.tr("Ultima copia: ") + A.relTime(C.lastAt) + (C.size ? " \u00b7 " + Math.max(1, Math.round(C.size / 1024)) + " KB" : "") + (C.checked ? T.tr(" \u00b7 controllata ") + A.relTime(C.checked) + T.tr(", nessuna modifica") : "")) : C.on ? h("div", T.tr("Serve la connessione a internet.")) : null,
      err ? h("div.bad", C.lastError) : null));
    card.appendChild(h("button.btn" + (C.lastAt ? "" : ".primary"), { type: "button", style: { marginBlockStart: "10px" }, disabled: !!A._cloudBusy, onclick: async () => { A.S.cloud.on = true; await A.cloudNow(false); } }, A._cloudBusy ? T.tr("Copia in corso...") : T.tr("Fai una copia adesso")));

    card.appendChild(h("h4", T.tr("Il tuo codice di recupero")));
    /* a meta' (dopo il terzo gruppo) se non sta su una riga: due righe uguali, piu' facili da copiare a mano */
    card.appendChild(h("div.code-box", { "aria-label": T.tr("Codice di recupero") }, h("span", C.code.slice(0, 15)), h("span", C.code.slice(15))));
    card.appendChild(h("p.small", T.tr("Conservalo come la chiave di casa: senza codice la copia non si apre e nessuno puo' recuperarla al posto tuo, nemmeno chi gestisce il servizio. Chi ha il codice puo' leggere i tuoi dati: non darlo a nessuno.")));
    card.appendChild(h("div.row.wrap", { style: { gap: "8px" } },
      A.canManager() ? h("button.btn" + (C.saved ? "" : ".primary"), { type: "button", onclick: () => A.codeToManager() }, T.tr("Salva in Google Password Manager")) : null,
      A.canShare() ? h("button.btn", { type: "button", onclick: () => A.codeShare() }, T.tr("Invia a me stesso")) : null,
      h("button.btn", { type: "button", onclick: () => A.codeCopy() }, T.tr("Copia"))));
    if (C.saved) card.appendChild(h("p.small.ok", { style: { marginBlockStart: "8px" } }, "\u2705 " + ({ manager: T.tr("Codice salvato in Google Password Manager"), share: T.tr("Codice inviato a te stesso"), paper: T.tr("Codice scritto su un foglio"), restore: T.tr("Codice usato per ritrovare i dati") }[C.savedHow] || T.tr("Codice al sicuro"))));
    else card.appendChild(h("button.btn.ghost.block", { type: "button", style: { marginBlockStart: "8px" }, onclick: async () => { if (await T.confirm(T.tr("Hai scritto il codice?"), T.tr("Controlla carattere per carattere: {c}", { c: A.S.cloud.code }), T.tr("Si', l'ho scritto"))) await markSaved("paper"); } }, T.tr("L'ho scritto su un foglio")));

    card.appendChild(h("details.acc", { style: { marginBlockStart: "12px" } }, h("summary", T.tr("Altre opzioni")), h("div.acc-in",
      h("label.row", { style: { gap: "10px" } }, h("input", { type: "checkbox", checked: !!C.on, onchange: async e => { const C2 = A.S.cloud; C2.on = e.target.checked; await T.save(A.S, true); if (C2.on) A.cloudSoon(2000, true); A.render(); } }), T.tr("Copia automatica ogni giorno")),
      h("div.row.wrap", { style: { gap: "8px", marginBlockStart: "10px" } },
        h("button.btn", { type: "button", onclick: () => A.newCode() }, T.tr("Nuovo codice")),
        h("button.btn.danger", { type: "button", onclick: () => A.deleteCloud() }, T.tr("Cancella la copia online"))),
      h("p.small.muted", T.tr("Nuovo codice: la copia con il codice attuale viene cancellata e ne nasce una nuova. Serve se il codice e' finito in mani sbagliate.")))));
  } else if (S.profile.demo) card.appendChild(h("div.note", T.tr("Con i dati di esempio la copia automatica e' spenta: parte quando inizi con i tuoi dati.")));
  else if (!T.hasService(S)) card.appendChild(h("div.note", T.tr("La copia automatica non e' disponibile in questa versione dell'app: usa il backup su file.")));

  card.appendChild(h("h4", T.tr("Backup su file")));
  card.appendChild(h("p.small", T.tr("Un file che contiene tutto: movimenti, regole, budget e parametri FIRE. Serve anche per passare i dati a un altro telefono.")));
  card.appendChild(h("div.row.wrap", h("button.btn" + (ready ? "" : ".primary"), { type: "button", onclick: () => A.exportBackup() }, T.tr("Scarica il file")), h("button.btn", { type: "button", onclick: async () => { const f = await T.pickFile(".json,application/json"); if (f) A.restoreBackup(f); } }, T.tr("Ripristina da file"))));
  card.appendChild(h("p.small.muted", { style: { marginBlockStart: "10px" } }, S.meta.lastBackup ? T.tr("Ultimo file il ") + T.fmt.date(S.meta.lastBackup.slice(0, 10)) + ". " : "", T.privateAccess(S) ? T.tr("Il file contiene anche il codice di accesso personale: tienilo privato.") : T.tr("Tienilo privato: dentro ci sono le tue finanze.")));
  /* memoria del telefono: protetta o liberabile dal browser */
  const pers = h("p.small.muted");
  card.appendChild(pers);
  (async () => { try { if (navigator.storage && navigator.storage.persisted) { const p = await navigator.storage.persisted(); pers.textContent = p ? T.tr("Memoria del telefono: protetta dalla pulizia automatica del browser.") : T.tr("Memoria del telefono: il browser la puo' liberare se manca spazio. Installa l'app sulla schermata Home per proteggerla."); } } catch (e) { } })();
};

/* nuovo codice: prima la copia nuova, poi si cancella quella vecchia */
A.newCode = async () => {
  if (!(await T.confirm(T.tr("Creare un nuovo codice?"), T.tr("La copia online con il codice attuale viene cancellata e ne nasce una nuova. Poi dovrai mettere al sicuro il nuovo codice."), T.tr("Nuovo codice")))) return;
  const S = A.S, before = Object.assign({}, S.cloud), code = await T.cloudNewCode();
  Object.assign(S.cloud, { code, on: true, saved: false, savedHow: null, print: null, lastAt: null, checked: null, created: new Date().toISOString() });
  if (!(await A.cloudNow(false))) { S.cloud = before; await T.save(S, true); A.render(); return; }
  try { await T.cloudDelete(S, before.code); } catch (e) { }
  A.render();
};
A.deleteCloud = async () => {
  if (!(await T.confirm(T.tr("Cancellare la copia online?"), T.tr("La copia di sicurezza viene cancellata dal servizio e la copia automatica si spegne. I dati su questo telefono restano."), T.tr("Cancella"), true))) return;
  const S = A.S;
  try { await T.cloudDelete(S, S.cloud.code); Object.assign(S.cloud, { on: false, lastAt: null, checked: null, print: null, lastError: null }); await T.save(S, true); T.toast(T.tr("Copia online cancellata")); }
  catch (e) { T.toast(e.message); }
  A.render();
};

/* ---------- Ritrova i miei dati ---------- */
A.findFlow = () => {
  const S0 = A.S, msg = h("div");
  const inp = h("input", { type: "text", "aria-label": T.tr("Codice di recupero"), placeholder: "XXXX-XXXX-XXXX-XXXX-XXXX-XXXX", autocomplete: "off", autocapitalize: "characters", spellcheck: "false", class: "code-in" });
  const go = async raw => {
    T.clear(msg);
    const code = await T.cloudValid(raw);
    if (!code) { msg.appendChild(h("div.note.warn", { style: { marginBlockStart: "10px" } }, T.tr("Il codice non e' completo o c'e' un errore di battitura: sono 24 caratteri, lettere e numeri. Trattini e spazi non contano."))); return; }
    msg.appendChild(h("div.row", { style: { marginBlockStart: "10px" } }, h("span.spinner"), h("span.muted", T.tr("Cerco la copia..."))));
    try { A.foundSheet(await T.cloudFetch(S0, code), code); }
    catch (e) { T.clear(msg); msg.appendChild(h("div.note.warn", { style: { marginBlockStart: "10px" } }, e.message)); }
  };
  const body = h("div",
    h("p", T.tr("Scrivi il codice di recupero che l'app ti ha dato quando hai iniziato: 24 caratteri, lettere e numeri. Trattini e spazi non contano.")),
    h("div.field", h("label", T.tr("Codice di recupero")), inp),
    A.canManager() ? h("button.btn.block", { type: "button", onclick: async () => { const c = await A.codeFromManager(); if (c) { inp.value = c; go(c); } else T.toast(T.tr("Nessun codice salvato in Google su questo telefono")); } }, T.tr("Usa il codice salvato in Google")) : null,
    msg);
  T.sheet(T.tr("Ritrova i tuoi dati"), body, [h("button.btn", { type: "button", onclick: T.closeSheet }, T.tr("Annulla")), h("button.btn.primary", { type: "button", onclick: () => go(inp.value) }, T.tr("Cerca la copia"))]);
};
/* copia trovata: che cosa contiene, poi ripristino */
A.foundSheet = (res, code) => {
  const st = res.st, cov = (() => { const s = A.S; A.S = st; let c = null; try { c = T.coverage(st); } catch (e) { } A.S = s; return c; })();
  const F = st.family, replace = A.S.profile.onboarded && A.S.txs.length > 0;
  const msg = h("div");
  const body = h("div",
    h("div.note", h("b", res.which === "prev" ? T.tr("Copia precedente trovata") : T.tr("Copia trovata")),
      h("div", T.tr("Salvata ") + A.relTime(res.at)),
      h("div", T.fmt.n0(st.txs.length) + T.tr(" movimenti") + (cov ? T.tr(" dal ") + T.fmt.date(cov.from) + T.tr(" al ") + T.fmt.date(cov.to) : "")),
      F && F.id ? h("div", F.role === "master" ? T.tr("Con la tua famiglia: si riallinea da sola") : T.tr("Con la famiglia di {n}: si riallinea da sola", { n: F.master || "" })) : null),
    replace ? h("div.note.warn", { style: { marginBlockStart: "10px" } }, T.tr("I dati attuali su questo telefono verranno sostituiti.")) : null,
    res.prev ? h("button.btn.ghost.block", { type: "button", style: { marginBlockStart: "10px" }, onclick: async () => {
      T.clear(msg); msg.appendChild(h("div.row", h("span.spinner"), h("span.muted", T.tr("Cerco la copia..."))));
      try { A.foundSheet(await T.cloudFetch(A.S, code, "prev"), code); } catch (e) { T.clear(msg); msg.appendChild(h("div.note.warn", e.message)); }
    } }, T.tr("Usa la copia precedente, del {d}", { d: T.fmt.date(res.prev.at.slice(0, 10)) })) : null,
    msg);
  T.sheet(T.tr("Ritrova i tuoi dati"), body, [h("button.btn", { type: "button", onclick: T.closeSheet }, T.tr("Annulla")), h("button.btn.primary", { type: "button", onclick: () => A.applyRestore(res, code) }, T.tr("Ripristina"))]);
};
A.applyRestore = async (res, code) => {
  const old = A.S, st = res.st, prev = res.which === "prev";
  clearTimeout(A._famT); clearTimeout(A._cloudT);
  /* la copia che questo telefono aveva con un altro codice non serve piu' */
  if (old && old.cloud && old.cloud.code && old.cloud.lastAt && T.cloudClean(old.cloud.code) !== T.cloudClean(code)) { try { await T.cloudDelete(old, old.cloud.code); } catch (e) { } }
  st.cloud = Object.assign({}, T.CLOUD_DEFAULTS, { code, on: true, saved: true, savedHow: "restore", created: new Date().toISOString() });
  /* copia precedente scelta di proposito: diventa subito quella online; altrimenti la copia online e' gia' questa */
  if (!prev) Object.assign(st.cloud, { lastAt: res.at, size: res.size || 0, print: await T.cloudPrint(st) });
  st.profile.onboarded = true;
  /* famiglia: al primo allineamento vince la copia condivisa (la copia di sicurezza puo' essere di ieri) */
  if (st.family && st.family.id) await T.famBase.set(JSON.stringify(T.famShared(st)));
  else { st.family = null; await T.famBase.del(); }
  A.S = st; A.fire.key = ""; A.fire.base = null; A.wiz.step = 0; A.ui.week = null;
  await T.save(st, true);
  T.storage.persist();
  T.closeSheet();
  A.go("home", null, true);
  T.toast(T.tr("Bentornato: i tuoi dati sono di nuovo qui"));
  if (A.inFamily()) A.famSync(true).then(() => { A.autoSync(); A.pfAutoSync(); }); else { A.autoSync(); A.pfAutoSync(); }
  if (prev) A.cloudSoon(10000, true);
};
})();
