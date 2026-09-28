"use client";

import { useCallback, useEffect, useState } from "react";
import styles from "@/modules/club/ui/club.module.css";
import type { ClubFloorplanRequestDto } from "@/lib/club-floorplan-request.dto";
import { FloorplanRequestFormState, type LocationOption } from "./FloorplanRequestFormState";
import { PendingRequestState } from "./PendingRequestState";
import { ApprovedRequestState } from "./ApprovedRequestState";
import { RejectedRequestState } from "./RejectedRequestState";

type Props = {
  clubSlug: string;
  canSubmit: boolean;
  locations: LocationOption[];
};

export function LayoutRequestFlow({ clubSlug, canSubmit, locations }: Props) {
  const [request, setRequest] = useState<ClubFloorplanRequestDto | null | undefined>(undefined);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [fetching, setFetching] = useState(true);

  const refetch = useCallback(async () => {
    setFetching(true);
    setLoadError(null);
    try {
      const res = await fetch(`/api/club/${encodeURIComponent(clubSlug)}/floorplan-request`, {
        credentials: "same-origin",
        cache: "no-store",
      });
      const data = await res.json();
      if (data?.ok) {
        setRequest(data.data as ClubFloorplanRequestDto | null);
        return;
      }
      setLoadError(
        typeof data?.error === "object" && data.error?.message
          ? data.error.message
          : "Impossibile caricare lo stato della richiesta."
      );
      setRequest(null);
    } catch {
      setLoadError("Impossibile caricare lo stato della richiesta.");
      setRequest(null);
    } finally {
      setFetching(false);
    }
  }, [clubSlug]);

  useEffect(() => {
    void refetch();
  }, [refetch]);

  /** Form solo senza richiesta attiva, o dopo un rifiuto (stato reale dal backend, nessun flag locale). */
  const showForm =
    canSubmit && (request === null || (request !== undefined && request.status === "REJECTED"));

  /** Evita il form durante il primo caricamento o un retry dopo errore (request ancora null). */
  const suppressFormForFetch = Boolean(fetching && request === null && !loadError);

  return (
    <>
      <h1 className={`h1 ${styles.pageTitle}`}>Richiedi la piantina</h1>
      <p className={styles.pageDesc}>
        Per i locali affiliati a Tavò. Puoi inviare una richiesta al team: dopo la revisione potrà essere assegnata una
        piantina alla sede indicata.
      </p>

      <div className={styles.sectionStack}>
        {fetching && request == null && !loadError && (
          <p className={styles.pageDesc}>Caricamento stato richiesta…</p>
        )}

        {loadError && (
          <div className={styles.clubInfoNotice} style={{ maxWidth: "40rem" }}>
            <p className={styles.pageDesc}>{loadError}</p>
            <button type="button" className="btn small" onClick={() => void refetch()}>
              Riprova
            </button>
          </div>
        )}

        {request !== undefined &&
          !loadError &&
          !suppressFormForFetch &&
          request === null &&
          !canSubmit && (
            <div className={styles.clubInfoNotice} style={{ maxWidth: "40rem" }}>
              <p className={styles.pageDesc} style={{ marginBottom: 0 }}>
                Solo owner o manager del club possono inviare una richiesta piantina. Chiedi a un referente dello spazio
                di compilare il modulo, oppure vai alla pagina Sedi se hai i permessi.
              </p>
            </div>
          )}

        {request !== undefined && !loadError && request?.status === "REJECTED" && (
          <RejectedRequestState note={request.note} canResubmit={canSubmit} />
        )}

        {request !== undefined && !loadError && showForm && !suppressFormForFetch && (
          <FloorplanRequestFormState clubSlug={clubSlug} locations={locations} onSuccess={refetch} />
        )}

        {request !== undefined && !loadError && request?.status === "PENDING" && (
          <PendingRequestState createdAt={request.createdAt} />
        )}

        {request !== undefined && !loadError && request?.status === "APPROVED" && <ApprovedRequestState />}
      </div>
    </>
  );
}
