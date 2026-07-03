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
      // `tables` (nuovo tavolo walk-in) e `orders` (un ordine creato/inviato/letto/
      // terminato/annullato da un altro client) dipendono da dati server-side della
      // pagina serata (lista tavoli, badge conteggio ordini per prenotazione) → refresh.
      if (domains.has("tables") || domains.has("orders")) {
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

    // Su RICONNESSIONE rifà il fetch dei dati server-side (badge conteggio ordini per
    // prenotazione, tavoli, prenotazioni): durante il gap di disconnessione gli eventi
    // del bus — privo di retention — sono persi, e `markSerataStreamAlive` sopprime il
    // watchdog di polling per 40s. Senza questo refresh la pagina Serate resterebbe
    // stale fino al prossimo `sync`. Sul PRIMO connect la pagina è già fresca da SSR,
    // quindi si salta il refresh ridondante (simmetrico al refetch-on-connect di
    // OrdiniSerataReservations lato cambusa).
    let hasConnected = false;
    const onConnected = () => {
      markSerataStreamAlive(eventId);
      if (hasConnected) router.refresh();
      hasConnected = true;
    };

    es.addEventListener("sync", onSync);
    es.addEventListener("connected", onConnected);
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
