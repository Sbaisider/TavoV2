// Service Worker minimale per Tavò
// Serve solo per eliminare errori 404 su /sw.js
// Non implementa funzionalità PWA (offline, cache, ecc.)

// Versione del service worker (incrementare per forzare update)
const CACHE_VERSION = '1.0.0';

// Installazione: non fa nulla, solo per evitare errori
self.addEventListener('install', (event) => {
  // Skip waiting per attivazione immediata
  self.skipWaiting();
});

// Attivazione: pulizia cache vecchie (se necessario in futuro)
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      // Per ora non facciamo pulizia, ma la struttura è pronta
      return Promise.all(
        cacheNames.map((cacheName) => {
          // Se in futuro implementiamo cache, qui possiamo pulire versioni vecchie
          // if (cacheName !== CACHE_VERSION) {
          //   return caches.delete(cacheName);
          // }
        })
      );
    })
  );
  // Prendi controllo immediato di tutte le pagine
  return self.clients.claim();
});

// Fetch: passa tutto alla rete (no cache, no offline)
self.addEventListener('fetch', (event) => {
  // Non intercettiamo nulla, tutto passa alla rete
  // Questo elimina i 404 senza attivare funzionalità PWA
  event.respondWith(fetch(event.request));
});
