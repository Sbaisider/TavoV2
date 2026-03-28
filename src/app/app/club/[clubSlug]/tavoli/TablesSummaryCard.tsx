"use client";

import { useEffect, useState } from "react";
import styles from "../../club.module.css";

type OperationalTableAuditRow = {
  id: string;
  code: string;
  name: string | null;
  locationId: string | null;
  floorplanId: string | null;
  floorplanObjectId: string | null;
};

type OpenTablesAudit = {
  event: {
    id: string;
    name: string;
    status: string;
    locationId: string | null;
  } | null;
  location: { id: string; name: string | null } | null;
  assignedLayout: { id: string; name: string; isActive: boolean } | null;
  operationalTables: {
    count: number;
    rows: OperationalTableAuditRow[];
    idsSorted: string[];
    codesSorted: string[];
  };
  integrity: {
    allTablesMatchEventLocation: boolean;
    noDuplicateOperationalIds: boolean;
    materializedRowsReferenceAssignedLayout: boolean;
  };
};

type OpenTablesSummary = {
  event: {
    id: string;
    name: string;
    status: string;
    locationId: string | null;
  } | null;
  location: {
    id: string;
    name: string | null;
  } | null;
  floorplanAssignment: {
    hasAssignedLayout: boolean;
    status: "assigned" | "not_assigned" | "missing_location" | "no_open_event";
    layoutId: string | null;
    layoutName: string | null;
  };
  operationalTables: {
    count: number;
    tables?: OperationalTableAuditRow[];
  };
  reservations?: {
    operationalActiveReservationCount: number;
    invalidReservationCount: number;
    historicalReservationCount: number;
    cancelledReservationCount: number;
    venueTableIdsWithOperationalHold: string[];
  } | null;
  audit?: OpenTablesAudit | null;
};

type Props = {
  clubSlug: string;
  /** false = solo struttura sede; true = contesto serata di lavoro (scheduled o open) */
  hasSerataContext?: boolean;
};

function floorplanStatusLabel(
  status: OpenTablesSummary["floorplanAssignment"]["status"],
  structureMode: boolean
): string {
  if (status === "assigned") return structureMode ? "Assegnata alla sede" : "Assegnata";
  if (status === "not_assigned") return "Non assegnata";
  if (status === "missing_location") return "Non verificabile (sede non risolta)";
  if (status === "no_open_event" && structureMode) {
    return "Configurazione sulla sede corrente (nessuna serata aperta)";
  }
  return "Non verificabile (nessuna serata open)";
}

export function TablesSummaryCard({ clubSlug, hasSerataContext = true }: Props) {
  const [summary, setSummary] = useState<OpenTablesSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetch(
      `/api/club/${encodeURIComponent(clubSlug)}/tables/summary?audit=1`,
      {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
      }
    )
      .then((res) => res.json())
      .then((data) => {
        if (cancelled) return;
        if (data?.ok && data?.data) {
          setSummary(data.data as OpenTablesSummary);
          return;
        }
        setError(
          typeof data?.error?.message === "string"
            ? data.error.message
            : "Impossibile caricare il riepilogo tavoli."
        );
      })
      .catch(() => {
        if (cancelled) return;
        setError("Impossibile caricare il riepilogo tavoli.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [clubSlug]);

  const audit = summary?.audit;

  const structureMode = !hasSerataContext;

  return (
    <section className={styles.card} style={{ marginBottom: "var(--space-4)" }}>
      <h2 className={styles.cardTitle} style={{ marginBottom: "var(--space-2)" }}>
        {structureMode ? "Riepilogo tavoli sede" : "Riepilogo serata"}
      </h2>

      {loading && (
        <p className={styles.pageDesc}>
          {structureMode ? "Caricamento riepilogo sede…" : "Caricamento riepilogo…"}
        </p>
      )}

      {!loading && error && <p className={styles.pageDesc}>{error}</p>}

      {!loading && !error && summary && (
        <div className={styles.sectionStack}>
          {structureMode ? (
            <p className={styles.pageDesc}>
              Vista strutturale dei tavoli della sede: programma o apri una serata per vedere qui il contesto operativo
              (prenotazioni e riepilogo legati alla serata di lavoro).
            </p>
          ) : (
            <>
              <p className={styles.pageDesc}>
                <strong>Serata ({summary.event?.status === "scheduled" ? "programmata" : "aperta"}):</strong>{" "}
                {summary.event ? summary.event.name : "Nessuna serata attiva"}
              </p>
              {summary.event && (
                <p className={styles.pageDesc}>
                  <strong>Event ID:</strong> {summary.event.id}
                </p>
              )}
              {summary.event && (
                <p className={styles.pageDesc}>
                  <strong>Event location ID:</strong> {summary.event.locationId ?? "N/D"}
                </p>
              )}
            </>
          )}
          <p className={styles.pageDesc}>
            <strong>Sede:</strong> {summary.location?.name ?? "Nessuna sede collegata"}
          </p>
          {!structureMode && (
            <p className={styles.pageDesc}>
              <strong>Location ID (risolta):</strong> {summary.location?.id ?? "N/D"}
            </p>
          )}
          <p className={styles.pageDesc}>
            <strong>Piantina / layout:</strong>{" "}
            {floorplanStatusLabel(summary.floorplanAssignment.status, structureMode)}
          </p>
          <p className={styles.pageDesc}>
            <strong>Layout:</strong>{" "}
            {summary.floorplanAssignment.layoutName
              ? `${summary.floorplanAssignment.layoutName} (${summary.floorplanAssignment.layoutId})`
              : "Nessun layout assegnato"}
          </p>
          <p className={styles.pageDesc}>
            <strong>{structureMode ? "Tavoli sulla sede:" : "Tavoli operativi:"}</strong>{" "}
            {summary.operationalTables.count}
          </p>
          {hasSerataContext && summary.reservations && (
            <>
              <p className={styles.pageDesc} style={{ marginTop: "var(--space-2)" }}>
                <strong>Prenotazioni (solo operative)</strong>
              </p>
              <ul className={styles.pageDesc} style={{ margin: 0, paddingLeft: "1.25rem" }}>
                <li>Attive (operationalMatter ACTIVE): {summary.reservations.operationalActiveReservationCount}</li>
                <li>Annullate (operationalMatter CANCELLED): {summary.reservations.cancelledReservationCount}</li>
                <li>
                  Non operative per incoerenza (operationalMatter HISTORICAL):{" "}
                  {summary.reservations.historicalReservationCount}
                </li>
                <li className={styles.pageDesc} style={{ fontSize: 12 }}>
                  (Integrità INVALID diagnostic: {summary.reservations.invalidReservationCount})
                </li>
                <li>
                  Tavoli con hold prenotazione (ACTIVE RESERVED/SEATED):{" "}
                  {summary.reservations.venueTableIdsWithOperationalHold.length}
                </li>
              </ul>
            </>
          )}
          {audit && (
            <>
              <p className={styles.pageDesc} style={{ marginTop: "var(--space-2)" }}>
                <strong>Audit integrità</strong>
              </p>
              <ul className={styles.pageDesc} style={{ margin: 0, paddingLeft: "1.25rem" }}>
                <li>
                  {structureMode ? "Tavoli coerenti con la sede mostrata:" : "Tavoli stessa sede evento:"}{" "}
                  {audit.integrity.allTablesMatchEventLocation ? "sì" : "no"}
                </li>
                <li>ID tavoli unici: {audit.integrity.noDuplicateOperationalIds ? "sì" : "no"}</li>
                <li>
                  {structureMode
                    ? "Coerenza dati con layout piantina attivo:"
                    : "Righe materializzate vs layout attivo:"}{" "}
                  {audit.integrity.materializedRowsReferenceAssignedLayout ? "ok" : "no"}
                </li>
              </ul>
              {summary.operationalTables.tables && summary.operationalTables.tables.length > 0 && (
                <p className={styles.pageDesc} style={{ fontSize: 12, color: "var(--muted)" }}>
                  Tavoli:{" "}
                  {summary.operationalTables.tables
                    .map((t) => `${t.code} (${t.id})`)
                    .join(", ")}
                </p>
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
}
