"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/**
 * Polling leggero per tenere i contatori della dashboard "in tempo reale".
 * Ogni 30s richiama router.refresh() — Next.js ri-esegue il server component
 * della dashboard e i numeri si aggiornano senza ricaricare l'intera pagina.
 *
 * Pausa quando la tab è in background per non sprecare risorse.
 */
export function AdminDashboardAutoRefresh({ intervalMs = 30000 }: { intervalMs?: number }) {
  const router = useRouter();

  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | null = null;

    function start() {
      if (timer) return;
      timer = setInterval(() => router.refresh(), intervalMs);
    }
    function stop() {
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
    }

    function onVisibility() {
      if (document.visibilityState === "visible") {
        // Quando la tab torna in primo piano: refresh immediato + riavvia polling
        router.refresh();
        start();
      } else {
        stop();
      }
    }

    if (document.visibilityState === "visible") start();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [router, intervalMs]);

  return null;
}
