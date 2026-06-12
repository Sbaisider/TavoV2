/**
 * Service worker Tavò (F9 J.2, 2026-06-12).
 *
 * Strategia conservativa per un gestionale dove i dati DEVONO essere freschi:
 *   - /api/**            → network-only. MAI cache: prenotazioni/ordini/stock
 *                          stantii in serata sono peggio di un errore.
 *   - /_next/static/**   → cache-first (asset immutabili con hash nel nome).
 *   - navigazioni (HTML) → network-first; fallback alla pagina /offline
 *                          pre-cacheata quando la rete manca del tutto.
 *
 * Versione nel nome cache: bump di CACHE_VERSION invalida tutto al deploy.
 */

const CACHE_VERSION = "tavo-v1";
const STATIC_CACHE = `${CACHE_VERSION}-static`;
const PAGES_CACHE = `${CACHE_VERSION}-pages`;
const OFFLINE_URL = "/offline";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(PAGES_CACHE)
      .then((cache) => cache.add(OFFLINE_URL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => !k.startsWith(CACHE_VERSION))
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // API: sempre rete, niente cache (dati operativi).
  if (url.pathname.startsWith("/api/")) return;

  // Asset Next con hash: cache-first.
  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      caches.open(STATIC_CACHE).then((cache) =>
        cache.match(req).then(
          (hit) =>
            hit ??
            fetch(req).then((res) => {
              if (res.ok) cache.put(req, res.clone());
              return res;
            })
        )
      )
    );
    return;
  }

  // Navigazioni: network-first con fallback offline.
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req).catch(() =>
        caches.open(PAGES_CACHE).then(
          (cache) =>
            cache.match(OFFLINE_URL).then((hit) => hit ?? Response.error())
        )
      )
    );
  }
});
