"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/**
 * AN1 — Bridge realtime per la dashboard LIVE della serata aperta. Apre lo stream
 * SSE serata (`/serata-stream`, riusa `serata-sync-bus`) e a ogni evento `sync`
 * o riconnessione fa `router.refresh()`: la pagina analytics è SSR, quindi il
 * refresh ri-esegue `getEventLiveSnapshot` e aggiorna i KPI live.
 *
 * Gli eventi ravvicinati sono coalizzati entro FLUSH_MS per evitare una raffica di
 * refresh. La riconnessione è quella nativa di EventSource (`retry` dal server).
 */

const FLUSH_MS = 400;

type Props = { clubSlug: string; eventId: string };

export function AnalyticsLiveBridge({ clubSlug, eventId }: Props) {
  const router = useRouter();

  useEffect(() => {
    if (typeof window === "undefined" || typeof EventSource === "undefined") return;

    const url = `/api/club/${encodeURIComponent(clubSlug)}/serata-stream?eventId=${encodeURIComponent(eventId)}`;
    const es = new EventSource(url);

    let flushTimer: number | null = null;
    const scheduleRefresh = () => {
      if (flushTimer != null) return;
      flushTimer = window.setTimeout(() => {
        flushTimer = null;
        router.refresh();
      }, FLUSH_MS);
    };

    // Qualunque mutazione della serata (prenotazioni, live tables, ordini) può
    // muovere i KPI live → refresh indiscriminato sul `sync`.
    const onSync = () => scheduleRefresh();
    // Sulla RICONNESSIONE (non il primo connect: la pagina è già fresca da SSR)
    // rifà il fetch perché durante il gap gli eventi del bus sono persi.
    let hasConnected = false;
    const onConnected = () => {
      if (hasConnected) scheduleRefresh();
      hasConnected = true;
    };

    es.addEventListener("sync", onSync);
    es.addEventListener("connected", onConnected);

    return () => {
      if (flushTimer != null) window.clearTimeout(flushTimer);
      es.close();
    };
  }, [clubSlug, eventId, router]);

  return null;
}
