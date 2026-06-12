"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  SERATA_LIVE_SYNC,
  SERATA_RESERVATIONS_SYNC,
  type SerataSyncDetail,
} from "@/lib/serata-sync-events";
import {
  clearSerataStreamAlive,
  markSerataStreamAlive,
} from "@/lib/serata-stream-status";

/**
 * Bridge realtime multi-client (B.9): apre lo stream SSE della serata e traduce gli
 * eventi `sync` negli stessi CustomEvent già usati per la sync intra-tab
 * (SERATA_LIVE_SYNC / SERATA_RESERVATIONS_SYNC), così piantina ed elenco rifanno il
 * fetch senza modifiche. Il dominio `tables` (nuovo tavolo walk-in) richiede i dati
 * server-side della pagina → `router.refresh()`.
 *
 * Gli eventi ravvicinati (es. flusso modale: PATCH reservation + PATCH live) vengono
 * coalizzati in un'unica dispatch entro FLUSH_MS. La riconnessione è quella nativa
 * di EventSource (`retry` dal server).
 */

const FLUSH_MS = 300;

type Props = { clubSlug: string; eventId: string };

export function SerataRealtimeBridge({ clubSlug, eventId }: Props) {
  const router = useRouter();

  useEffect(() => {
    if (typeof window === "undefined" || typeof EventSource === "undefined") return;

    const url = `/api/club/${encodeURIComponent(clubSlug)}/serata-stream?eventId=${encodeURIComponent(eventId)}`;
    const es = new EventSource(url);

    const pendingDomains = new Set<string>();
    let flushTimer: number | null = null;

    const flush = () => {
      flushTimer = null;
      const domains = new Set(pendingDomains);
      pendingDomains.clear();
      const detail: SerataSyncDetail = { eventId };
      if (domains.has("live")) {
        window.dispatchEvent(new CustomEvent<SerataSyncDetail>(SERATA_LIVE_SYNC, { detail }));
      }
      if (domains.has("reservations")) {
        window.dispatchEvent(
          new CustomEvent<SerataSyncDetail>(SERATA_RESERVATIONS_SYNC, { detail })
        );
      }
      if (domains.has("tables")) {
        router.refresh();
      }
    };

    const onSync = (e: MessageEvent) => {
      markSerataStreamAlive(eventId);
      try {
        const msg = JSON.parse(String(e.data)) as { eventId?: string; domains?: unknown };
        if (msg?.eventId !== eventId || !Array.isArray(msg.domains)) return;
        for (const d of msg.domains) pendingDomains.add(String(d));
        if (pendingDomains.size > 0 && flushTimer == null) {
          flushTimer = window.setTimeout(flush, FLUSH_MS);
        }
      } catch {
        /* payload malformato: ignora */
      }
    };

    const onAlive = () => markSerataStreamAlive(eventId);

    es.addEventListener("sync", onSync);
    es.addEventListener("connected", onAlive);
    es.addEventListener("hb", onAlive);
    es.onerror = () => {
      // EventSource riprova da solo; nel frattempo il polling watchdog riprende.
      clearSerataStreamAlive(eventId);
    };

    return () => {
      if (flushTimer != null) window.clearTimeout(flushTimer);
      es.close();
      clearSerataStreamAlive(eventId);
    };
  }, [clubSlug, eventId, router]);

  return null;
}
