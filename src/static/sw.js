/* myFinances on FIRE · service worker: l'app funziona anche senza rete.
   Non vede ne' salva i tuoi dati: mette in cache solo i file dell'app. */
const VERSION = "myfinances-on-fire-__VERSION__";
const ASSETS = ["./", "./index.html", "./manifest.webmanifest", "./privacy.html", "./terms.html", "./icons/fiamma-192.png", "./icons/fiamma-512.png", "./icons/fiamma-maskable-512.png", "./icons/fiamma-apple-touch-180.png"];
self.addEventListener("install", e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;
  if (req.mode === "navigate") {
    e.respondWith(fetch(req).then(r => { const cp = r.clone(); caches.open(VERSION).then(c => c.put("./index.html", cp)); return r; }).catch(() => caches.match("./index.html")));
    return;
  }
  e.respondWith(caches.match(req).then(r => r || fetch(req)));
});
