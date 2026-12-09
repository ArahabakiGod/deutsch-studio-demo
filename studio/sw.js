/* Deutsch Studio service worker. One job: when the server is off, show offline.html with a «start» button
   instead of the browser's «site can't be reached» page.
   Everything else (API, static files) goes to the network as usual; no data caching. */
const CACHE = "studio-offline-v1";
const SHELL = ["/offline.html", "/icon.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (req.mode === "navigate") {
    e.respondWith(fetch(req).catch(() => caches.match("/offline.html")));
  } else if (SHELL.includes(url.pathname)) {
    e.respondWith(fetch(req).then((r) => {
      const copy = r.clone();
      caches.open(CACHE).then((c) => c.put(req, copy));   // keep a fresh copy
      return r;
    }).catch(() => caches.match(req)));
  }
});
