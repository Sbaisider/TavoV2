"use client";

import { useEffect } from "react";

/**
 * Registra il service worker PWA (F9). Solo in produzione: in dev il SW
 * interferirebbe con HMR e maschererebbe gli errori di rete reali.
 */
export function ServiceWorkerRegistration() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(() => {
      // Registrazione fallita (browser vecchio, storage pieno): l'app
      // funziona comunque, solo senza offline shell.
    });
  }, []);
  return null;
}
