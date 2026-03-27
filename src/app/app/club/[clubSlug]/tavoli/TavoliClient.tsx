"use client";

import { useEffect, useState, useMemo, useCallback } from "react";
import { useRouter } from "next/navigation";
import styles from "../../club.module.css";
import { LiveFloorplanView } from "@/components/floor-plan/LiveFloorplanView";
import { LiveTableEditPanel } from "@/components/floor-plan/LiveTableEditPanel";
import type { LiveRow } from "@/lib/live-row";
import type { FloorplanObject } from "@/db/schema";
import type { VenueTable, EventExtraTable } from "@/db/schema";
import type { FloorplanMapReadiness } from "@/services/floorplan-map-readiness.service";
import { TablesSummaryCard } from "./TablesSummaryCard";

type Reservation = {
  id: string;
  eventId: string;
  venueTableId: string;
  guestName: string | null;
  pax: number;
  status: string;
  notes: string | null;
  integrityState?: "VALID" | "INVALID";
  integrityIssues?: string[];
  operationalMatter?: "ACTIVE" | "CANCELLED" | "HISTORICAL";
};

type Props = {
  tenantId: string;
  clubSlug: string;
  reservationsIntegritySummary?: {
    eventLocationId: string | null;
    validCount: number;
    invalidCount: number;
    historicalReservationCount?: number;
    operationalActiveReservationCount?: number;
    cancelledReservationCount?: number;
    venueTableIdsWithOperationalHold?: string[];
  } | null;
  eventId: string | null;
  /** `scheduled` | `open` quando c’è contesto serata di lavoro; altrimenti null. */
  serataStatus: string | null;
  eventLocationId: string | null;
  initialReservations: Reservation[];
  tables: VenueTable[];
  canManage: boolean;
  canEditLive: boolean;
  canManageVenueTables: boolean;
  mapReadiness: FloorplanMapReadiness | null;
  /** Unica vista mappa: stessi venue_tables e event_table_live della tabella. */
  showFloorplanMap: boolean;
  floorplan: { id: string; width: number; height: number } | null;
  floorplanObjects: FloorplanObject[];
  floorplanTables: VenueTable[];
  initialLiveRows: LiveRow[];
  eventExtraTables: EventExtraTable[];
};

const STATUS_LABEL: Record<"FREE" | "RESERVED" | "ACTIVE", string> = {
  FREE: "Libero",
  RESERVED: "Prenotato",
  ACTIVE: "Occupato",
};

function defaultLiveVenueRow(venueTableId: string, tableUiLabel: string): LiveRow {
  return {
    id: "",
    kind: "venue",
    venueTableId,
    eventExtraTableId: null,
    displayCode: tableUiLabel,
    liveStatus: "FREE",
    peopleCount: 0,
    payersCount: 0,
    paymentSummary: null,
    prName: null,
    notes: null,
    guestName: null,
  };
}

function defaultLiveExtraRow(eventExtraTableId: string, tableUiLabel: string): LiveRow {
  return {
    id: "",
    kind: "extra",
    venueTableId: null,
    eventExtraTableId,
    displayCode: tableUiLabel,
    liveStatus: "FREE",
    peopleCount: 0,
    payersCount: 0,
    paymentSummary: null,
    prName: null,
    notes: null,
    guestName: null,
  };
}

export function TavoliClient({
  tenantId,
  clubSlug,
  reservationsIntegritySummary,
  eventId,
  serataStatus,
  eventLocationId,
  initialReservations,
  tables,
  canManage,
  canEditLive,
  canManageVenueTables,
  mapReadiness,
  showFloorplanMap,
  floorplan,
  floorplanObjects,
  floorplanTables,
  initialLiveRows,
  eventExtraTables,
}: Props) {
  const router = useRouter();
  const hasSerataContext = Boolean(eventId);
  const isScheduledSerata = serataStatus === "scheduled";
  const liveActionsEnabled = hasSerataContext && canEditLive;
  const [reservations, setReservations] = useState<Reservation[]>(initialReservations);
  const [liveRows, setLiveRows] = useState<LiveRow[]>(initialLiveRows);
  const [guestName, setGuestName] = useState("");
  const [pax, setPax] = useState("");
  const [notes, setNotes] = useState("");
  const [venueTableId, setVenueTableId] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [listEditVenueTableId, setListEditVenueTableId] = useState<string | null>(null);
  const [listEditExtraTableId, setListEditExtraTableId] = useState<string | null>(null);
  const [newExtraName, setNewExtraName] = useState("");
  const [newExtraCapacity, setNewExtraCapacity] = useState("4");
  const [newExtraZone, setNewExtraZone] = useState("");
  const [addingExtra, setAddingExtra] = useState(false);
  const [addExtraError, setAddExtraError] = useState<string | null>(null);
  const [newTableCode, setNewTableCode] = useState("");
  const [newTableName, setNewTableName] = useState("");
  const [addingTable, setAddingTable] = useState(false);
  const [addTableError, setAddTableError] = useState<string | null>(null);

  useEffect(() => {
    setReservations(initialReservations);
  }, [initialReservations]);

  useEffect(() => {
    setLiveRows(initialLiveRows);
  }, [initialLiveRows]);

  const sortedTables = [...tables].sort(
    (a, b) => a.sortOrder - b.sortOrder || a.code.localeCompare(b.code)
  );

  const sortedExtraTables = [...eventExtraTables].sort(
    (a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)
  );

  const liveByKey = useMemo(() => {
    const m = new Map<string, LiveRow>();
    for (const r of liveRows) {
      if (r.kind === "venue" && r.venueTableId) m.set(`v:${r.venueTableId}`, r);
      if (r.kind === "extra" && r.eventExtraTableId) m.set(`e:${r.eventExtraTableId}`, r);
    }
    return m;
  }, [liveRows]);

  const getLiveForVenue = useCallback(
    (vid: string, code: string): LiveRow => {
      return liveByKey.get(`v:${vid}`) ?? defaultLiveVenueRow(vid, code);
    },
    [liveByKey]
  );

  const getLiveForExtra = useCallback(
    (eid: string, name: string): LiveRow => {
      return liveByKey.get(`e:${eid}`) ?? defaultLiveExtraRow(eid, name);
    },
    [liveByKey]
  );

  const handleLiveUpdated = (row: LiveRow) => {
    setLiveRows((prev) => {
      const idx = prev.findIndex((r) =>
        row.kind === "venue"
          ? r.kind === "venue" && r.venueTableId === row.venueTableId
          : r.kind === "extra" && r.eventExtraTableId === row.eventExtraTableId
      );
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = row;
        return next;
      }
      return [...prev, row];
    });
  };

  useEffect(() => {
    if (!eventId) return;
    const t = setInterval(async () => {
      try {
        const res = await fetch(
          `/api/club/${encodeURIComponent(clubSlug)}/live-tables?eventId=${encodeURIComponent(eventId)}`,
          { credentials: "same-origin" }
        );
        const data = await res.json();
        if (data?.ok && data?.data?.liveRows && Array.isArray(data.data.liveRows)) {
          setLiveRows(data.data.liveRows as LiveRow[]);
        }
      } catch {
        /* ignore */
      }
    }, 12_000);
    return () => clearInterval(t);
  }, [eventId, clubSlug]);

  async function handleCreateReservation(e: React.FormEvent) {
    e.preventDefault();
    if (!eventId || !venueTableId.trim()) return;
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch(`/api/club/${encodeURIComponent(clubSlug)}/reservations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          venueTableId: venueTableId.trim(),
          guestName: guestName.trim() || null,
          pax: pax.trim() ? Math.max(0, parseInt(pax, 10) || 0) : 0,
          notes: notes.trim() || null,
          eventId,
        }),
        credentials: "same-origin",
      });
      const data = await res.json();
      if (data?.ok && data?.data) {
        setReservations((prev) => [...prev, data.data]);
        setGuestName("");
        setPax("");
        setNotes("");
        setVenueTableId("");
        return;
      }
      const err = data?.error;
      const msg =
        typeof err === "object" && err?.message
          ? err.message
          : typeof err === "string"
            ? err
            : "Errore durante la creazione";
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAddExtraTable(e: React.FormEvent) {
    e.preventDefault();
    if (!eventId || !newExtraName.trim()) return;
    setAddExtraError(null);
    setAddingExtra(true);
    try {
      const cap = newExtraCapacity.trim() ? Math.max(0, parseInt(newExtraCapacity, 10) || 0) : 4;
      const res = await fetch(`/api/club/${encodeURIComponent(clubSlug)}/event-extra-tables`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventId,
          name: newExtraName.trim(),
          capacity: cap,
          zone: newExtraZone.trim() || null,
        }),
        credentials: "same-origin",
      });
      const data = await res.json();
      if (data?.ok) {
        setNewExtraName("");
        setNewExtraCapacity("4");
        setNewExtraZone("");
        router.refresh();
        return;
      }
      const err = data?.error;
      setAddExtraError(
        typeof err === "object" && err?.message
          ? err.message
          : typeof err === "string"
            ? err
            : "Errore creazione tavolo extra"
      );
    } finally {
      setAddingExtra(false);
    }
  }

  async function handleDeleteExtra(id: string) {
    if (!eventId) return;
    const ok = typeof window !== "undefined" ? window.confirm("Rimuovere questo tavolo extra dalla serata?") : false;
    if (!ok) return;
    try {
      const res = await fetch(`/api/club/${encodeURIComponent(clubSlug)}/event-extra-tables/${encodeURIComponent(id)}`, {
        method: "DELETE",
        credentials: "same-origin",
      });
      const data = await res.json();
      if (data?.ok) {
        setListEditExtraTableId(null);
        router.refresh();
      }
    } catch {
      /* ignore */
    }
  }

  async function handleAddManualTable(e: React.FormEvent) {
    e.preventDefault();
    if (!eventLocationId || !newTableCode.trim()) return;
    setAddTableError(null);
    setAddingTable(true);
    try {
      const res = await fetch(`/api/tables`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenantId,
          locationId: eventLocationId,
          code: newTableCode.trim(),
          name: newTableName.trim() || null,
        }),
        credentials: "same-origin",
      });
      const data = await res.json();
      if (data?.ok) {
        setNewTableCode("");
        setNewTableName("");
        router.refresh();
        return;
      }
      const err = data?.error;
      setAddTableError(
        typeof err === "object" && err?.message
          ? err.message
          : typeof err === "string"
            ? err
            : "Errore creazione tavolo"
      );
    } finally {
      setAddingTable(false);
    }
  }

  const panelLive: LiveRow | null = (() => {
    if (listEditVenueTableId) {
      const t = sortedTables.find((x) => x.id === listEditVenueTableId);
      return t ? getLiveForVenue(listEditVenueTableId, t.code) : null;
    }
    if (listEditExtraTableId) {
      const et = sortedExtraTables.find((x) => x.id === listEditExtraTableId);
      return et ? getLiveForExtra(et.id, et.name) : null;
    }
    return null;
  })();

  const panelExtraRecord =
    listEditExtraTableId != null
      ? sortedExtraTables.find((x) => x.id === listEditExtraTableId) ?? null
      : null;

  return (
    <div className={styles.sectionStack}>
      <TablesSummaryCard clubSlug={clubSlug} hasSerataContext={hasSerataContext} />

      {!eventLocationId && (
        <div className={styles.clubInfoNotice} style={{ maxWidth: "40rem" }}>
          <h2 className={styles.clubInfoNoticeTitle}>Nessuna sede configurata</h2>
          <p className={styles.pageDesc} style={{ marginBottom: 0 }}>
            Aggiungi almeno una sede al club per definire e gestire i tavoli.
          </p>
        </div>
      )}

      {eventLocationId && (
        <section>
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              gap: "var(--space-3)",
              marginBottom: "var(--space-3)",
            }}
          >
            <h2 className={styles.cardTitle} style={{ margin: 0 }}>
              {hasSerataContext ? "Tavoli serata (vista tabellare)" : "Struttura tavoli"}
            </h2>
            {!hasSerataContext && (
              <span
                className="small"
                style={{
                  padding: "2px 10px",
                  borderRadius: 999,
                  border: "1px solid var(--line)",
                  color: "var(--muted)",
                  fontWeight: 600,
                  letterSpacing: "0.04em",
                }}
              >
                Configurazione sede
              </span>
            )}
          </div>
          {!hasSerataContext && (
            <p className={styles.pageDesc} style={{ marginBottom: "var(--space-3)" }}>
              Vista configurazione: consulta e prepara i tavoli della sede. Programma o apri una serata per
              prenotazioni e stato live sugli stessi tavoli standard.
            </p>
          )}
          {hasSerataContext && (
            <p className={styles.pageDesc} style={{ marginBottom: "var(--space-3)" }}>
              {isScheduledSerata
                ? "Serata programmata: stato e prenotazioni sono già operativi; al passaggio a serata aperta restano gli stessi record."
                : "Stato operativo unico per la serata: modifiche da qui e dalla mappa (se attiva) aggiornano gli stessi dati."}
            </p>
          )}
          {sortedTables.length === 0 && !(hasSerataContext && sortedExtraTables.length > 0) ? (
            <p className={styles.pageDesc}>
              {hasSerataContext
                ? "Non ci sono ancora tavoli operativi per questa sede. "
                : "Non ci sono ancora tavoli configurati per questa sede. "}
              {canManageVenueTables && !showFloorplanMap
                ? "Aggiungine uno con il modulo qui sotto."
                : "Contatta owner/manager o completa l’assegnazione piantina."}
            </p>
          ) : null}
          {sortedTables.length > 0 || (hasSerataContext && sortedExtraTables.length > 0) ? (
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
                <thead>
                  <tr style={{ textAlign: "left", borderBottom: "1px solid var(--line)" }}>
                    <th style={{ padding: "var(--space-2)" }}>Tavolo</th>
                    {hasSerataContext ? (
                      <>
                        <th style={{ padding: "var(--space-2)" }}>Stato</th>
                        <th style={{ padding: "var(--space-2)" }}>Persone</th>
                        <th style={{ padding: "var(--space-2)" }}>PR</th>
                        <th style={{ padding: "var(--space-2)" }}>Nome</th>
                      </>
                    ) : (
                      <>
                        <th style={{ padding: "var(--space-2)" }}>Capacità</th>
                        <th style={{ padding: "var(--space-2)" }}>Zona</th>
                      </>
                    )}
                    {liveActionsEnabled && <th style={{ padding: "var(--space-2)" }} />}
                  </tr>
                </thead>
                <tbody>
                  {sortedTables.map((t) => {
                    const live = getLiveForVenue(t.id, t.code);
                    return (
                      <tr key={t.id} style={{ borderBottom: "1px solid var(--line)" }}>
                        <td style={{ padding: "var(--space-2)" }}>
                          <strong>{t.code}</strong>
                          {t.name ? <span style={{ color: "var(--muted)" }}> — {t.name}</span> : null}
                        </td>
                        {hasSerataContext ? (
                          <>
                            <td style={{ padding: "var(--space-2)" }}>{STATUS_LABEL[live.liveStatus]}</td>
                            <td style={{ padding: "var(--space-2)" }}>{live.peopleCount}</td>
                            <td style={{ padding: "var(--space-2)", color: "var(--muted)" }}>
                              {live.prName ?? "—"}
                            </td>
                            <td style={{ padding: "var(--space-2)", color: "var(--muted)", fontSize: 13 }}>
                              {live.guestName ?? "—"}
                            </td>
                          </>
                        ) : (
                          <>
                            <td style={{ padding: "var(--space-2)", color: "var(--muted)" }}>
                              {t.capacity ?? "—"}
                            </td>
                            <td style={{ padding: "var(--space-2)", color: "var(--muted)" }}>
                              {t.zone ?? "—"}
                            </td>
                          </>
                        )}
                        {liveActionsEnabled && (
                          <td style={{ padding: "var(--space-2)" }}>
                            <button
                              type="button"
                              className="btn small"
                              onClick={() => {
                                setListEditExtraTableId(null);
                                setListEditVenueTableId(t.id);
                              }}
                            >
                              Modifica
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                  {hasSerataContext &&
                    sortedExtraTables.map((et) => {
                      const live = getLiveForExtra(et.id, et.name);
                      return (
                        <tr key={et.id} style={{ borderBottom: "1px solid var(--line)", background: "var(--surface)" }}>
                          <td style={{ padding: "var(--space-2)" }}>
                            <strong>{et.name}</strong>
                            <span
                              className="small"
                              style={{
                                marginLeft: 8,
                                padding: "1px 8px",
                                borderRadius: 999,
                                border: "1px solid var(--line)",
                                color: "var(--muted)",
                              }}
                            >
                              Extra serata
                            </span>
                            {et.zone ? (
                              <span style={{ color: "var(--muted)", marginLeft: 8 }}> · {et.zone}</span>
                            ) : null}
                          </td>
                          <td style={{ padding: "var(--space-2)" }}>{STATUS_LABEL[live.liveStatus]}</td>
                          <td style={{ padding: "var(--space-2)" }}>{live.peopleCount}</td>
                          <td style={{ padding: "var(--space-2)", color: "var(--muted)" }}>
                            {live.prName ?? "—"}
                          </td>
                          <td style={{ padding: "var(--space-2)", color: "var(--muted)", fontSize: 13 }}>
                            {live.guestName ?? "—"}
                          </td>
                          {liveActionsEnabled && (
                            <td style={{ padding: "var(--space-2)" }}>
                              <button
                                type="button"
                                className="btn small"
                                onClick={() => {
                                  setListEditVenueTableId(null);
                                  setListEditExtraTableId(et.id);
                                }}
                              >
                                Modifica
                              </button>
                              <button
                                type="button"
                                className="btn small"
                                style={{ marginLeft: 8 }}
                                onClick={() => handleDeleteExtra(et.id)}
                              >
                                Elimina
                              </button>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          ) : null}
          {liveActionsEnabled && panelLive && eventId && (
            <div style={{ marginTop: "var(--space-4)" }}>
              <LiveTableEditPanel
                clubSlug={clubSlug}
                eventId={eventId}
                live={panelLive}
                extraTableForMap={panelExtraRecord}
                onExtraMapChanged={() => router.refresh()}
                onClose={() => {
                  setListEditVenueTableId(null);
                  setListEditExtraTableId(null);
                }}
                onSaved={(row) => {
                  handleLiveUpdated(row);
                  setListEditVenueTableId(null);
                  setListEditExtraTableId(null);
                }}
              />
            </div>
          )}
        </section>
      )}

      {liveActionsEnabled && hasSerataContext && eventId && (
        <section>
          <h2 className={styles.cardTitle} style={{ marginBottom: "var(--space-3)" }}>
            Aggiungi tavolo extra (solo questa serata)
          </h2>
          <p className={styles.pageDesc} style={{ marginBottom: "var(--space-3)" }}>
            I tavoli extra non sono tavoli standard della sede: restano legati alla serata e condividono lo stesso
            stato live della tabella e della mappa.
          </p>
          <form
            onSubmit={handleAddExtraTable}
            className={styles.formStack}
            style={{ maxWidth: "24rem", marginTop: 0 }}
          >
            <div className={styles.field}>
              <label className={styles.fieldLabel} htmlFor="extra-table-name">
                Nome
              </label>
              <input
                id="extra-table-name"
                className={styles.fieldInput}
                value={newExtraName}
                onChange={(e) => setNewExtraName(e.target.value)}
                placeholder="es. Tavolo DJ"
                required
              />
            </div>
            <div className={styles.field}>
              <label className={styles.fieldLabel} htmlFor="extra-table-cap">
                Capacità
              </label>
              <input
                id="extra-table-cap"
                type="number"
                min={0}
                className={styles.fieldInput}
                value={newExtraCapacity}
                onChange={(e) => setNewExtraCapacity(e.target.value)}
              />
            </div>
            <div className={styles.field}>
              <label className={styles.fieldLabel} htmlFor="extra-table-zone">
                Zona (opzionale)
              </label>
              <input
                id="extra-table-zone"
                className={styles.fieldInput}
                value={newExtraZone}
                onChange={(e) => setNewExtraZone(e.target.value)}
              />
            </div>
            {addExtraError && (
              <p style={{ color: "var(--error, #ef4444)", fontSize: 14 }}>{addExtraError}</p>
            )}
            <button type="submit" className="btn primary" disabled={addingExtra}>
              {addingExtra ? "Creazione…" : "Aggiungi tavolo extra"}
            </button>
          </form>
        </section>
      )}

      {canManageVenueTables && eventLocationId && !showFloorplanMap && (
        <section>
          <h2 className={styles.cardTitle} style={{ marginBottom: "var(--space-3)" }}>
            Aggiungi tavolo (sede corrente)
          </h2>
          <p className={styles.pageDesc} style={{ marginBottom: "var(--space-3)" }}>
            Finché la mappa non è attiva (nessuna piantina o allineamento incompleto), puoi creare tavoli manualmente
            per questa sede.
            {hasSerataContext
              ? " Stesso elenco usato per prenotazioni e stato live nella serata aperta."
              : " Con una serata aperta, gli stessi tavoli saranno usati per prenotazioni e stato live."}
          </p>
          <form
            onSubmit={handleAddManualTable}
            className={styles.formStack}
            style={{ maxWidth: "24rem", marginTop: 0 }}
          >
            <div className={styles.field}>
              <label className={styles.fieldLabel} htmlFor="manual-table-code">
                Codice
              </label>
              <input
                id="manual-table-code"
                className={styles.fieldInput}
                value={newTableCode}
                onChange={(e) => setNewTableCode(e.target.value)}
                placeholder="es. T12"
                required
              />
            </div>
            <div className={styles.field}>
              <label className={styles.fieldLabel} htmlFor="manual-table-name">
                Nome (opzionale)
              </label>
              <input
                id="manual-table-name"
                className={styles.fieldInput}
                value={newTableName}
                onChange={(e) => setNewTableName(e.target.value)}
              />
            </div>
            {addTableError && (
              <p style={{ color: "var(--error, #ef4444)", fontSize: 14 }}>{addTableError}</p>
            )}
            <button type="submit" className="btn primary" disabled={addingTable}>
              {addingTable ? "Creazione…" : "Crea tavolo"}
            </button>
          </form>
        </section>
      )}

      {floorplan && showFloorplanMap && floorplanTables.length > 0 && (
        <section>
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              gap: "var(--space-3)",
              marginBottom: "var(--space-3)",
            }}
          >
            <h2 className={styles.cardTitle} style={{ margin: 0 }}>
              {hasSerataContext ? "Mappa live" : "Mappa tavoli sede"}
            </h2>
            {!hasSerataContext && (
              <span
                className="small"
                style={{
                  padding: "2px 10px",
                  borderRadius: 999,
                  border: "1px solid var(--line)",
                  color: "var(--muted)",
                  fontWeight: 600,
                  letterSpacing: "0.04em",
                }}
              >
                Solo layout
              </span>
            )}
          </div>
          <p className={styles.pageDesc} style={{ marginBottom: "var(--space-3)" }}>
            {hasSerataContext
              ? "Stesso stato della tabella sopra. Clicca un tavolo sulla piantina per aggiornare stato e dettagli."
              : "Disposizione dei tavoli sulla piantina (configurazione). Codice sul disegno; capacità e zona nella tabella struttura sopra. Consultazione: nessuna modifica da qui."}
          </p>
          <LiveFloorplanView
            clubSlug={clubSlug}
            eventId={eventId}
            floorplan={floorplan}
            objects={floorplanObjects}
            tables={floorplanTables}
            liveRows={liveRows}
            eventExtras={sortedExtraTables}
            canEditLive={liveActionsEnabled}
            structureOnly={!hasSerataContext}
            onLiveUpdated={handleLiveUpdated}
            onExtraMapChanged={() => router.refresh()}
          />
        </section>
      )}

      {floorplan && !showFloorplanMap && eventLocationId && (
        <section>
          <div className={styles.clubInfoNotice} style={{ maxWidth: "40rem" }}>
            <h2 className={styles.clubInfoNoticeTitle}>
              {hasSerataContext ? "Mappa non attiva" : "Completare l’allineamento piantina"}
            </h2>
            <p className={styles.pageDesc} style={{ marginBottom: 0 }}>
              La piantina risulta assegnata ma l’allineamento tra oggetti piantina e tavoli operativi non è ancora
              completo (o ci sono ancora tavoli manuali da consolidare). L’elenco struttura tavoli resta disponibile;
              {hasSerataContext
                ? " la mappa si abilita quando ogni tavolo sulla sede è in corrispondenza 1:1 con la piantina."
                : " la mappa si abilita quando l’allineamento è completo; lo stato live sarà disponibile con una serata aperta."}
            </p>
            {mapReadiness && (
              <div style={{ marginTop: "var(--space-3)", color: "var(--muted)", fontSize: 14 }}>
                <div>{hasSerataContext ? "Diagnostica readiness:" : "Dettaglio allineamento:"}</div>
                <ul style={{ margin: "var(--space-2) 0 0", paddingLeft: "1.1rem" }}>
                  <li>
                    Oggetti TABLE senza venue_table collegato:{" "}
                    {mapReadiness.tableObjectsWithoutVenueTableLinkCount}
                  </li>
                  <li>Tavoli manuali orfani: {mapReadiness.unlinkedManualVenueTableCount}</li>
                  <li>
                    Codici duplicati normalizzati: {mapReadiness.duplicateNormalizedManualCodeCount}
                    {mapReadiness.duplicateNormalizedManualCodes.length > 0
                      ? ` (${mapReadiness.duplicateNormalizedManualCodes.join(", ")})`
                      : ""}
                  </li>
                  <li>Motivo: {mapReadiness.reasonMessage}</li>
                </ul>
              </div>
            )}
          </div>
        </section>
      )}

      {!floorplan && eventLocationId && (
        <section>
          <div className={styles.card} style={{ padding: "var(--space-4)" }}>
            <p className={styles.pageDesc}>
              Nessuna piantina assegnata a questa sede: la mappa non è disponibile. Usa la vista tabellare e i tavoli
              creati per la sede.
            </p>
          </div>
        </section>
      )}

      {hasSerataContext && (
        <section>
          <h2 className={styles.cardTitle} style={{ marginBottom: "var(--space-3)" }}>
            Prenotazioni
          </h2>
          {reservationsIntegritySummary &&
            (reservationsIntegritySummary.historicalReservationCount ??
              reservationsIntegritySummary.invalidCount) > 0 && (
            <p
              className={styles.pageDesc}
              style={{
                marginBottom: "var(--space-3)",
                padding: "var(--space-2) var(--space-3)",
                borderRadius: "var(--r-m)",
                background: "color-mix(in srgb, var(--error, #f87171) 12%, transparent)",
                color: "var(--error, #f87171)",
              }}
            >
              Attenzione:{" "}
              {reservationsIntegritySummary.historicalReservationCount ??
                reservationsIntegritySummary.invalidCount}{" "}
              prenotazione/i con operationalMatter HISTORICAL (non operative). Usa i dettagli per riga.
            </p>
          )}
          {reservations.length === 0 ? (
            <p className={styles.pageDesc}>Nessuna prenotazione per questa serata.</p>
          ) : (
            <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
              {reservations.map((r) => {
                const tbl = sortedTables.find((t) => t.id === r.venueTableId);
                const opGuest = getLiveForVenue(r.venueTableId, tbl?.code ?? "").guestName;
                return (
                <li
                  key={r.id}
                  style={{
                    padding: "var(--space-2) var(--space-3)",
                    background: "var(--surface)",
                    borderRadius: "var(--r-m)",
                    marginBottom: "var(--space-2)",
                    fontSize: 14,
                  }}
                >
                  Tavolo {tbl?.code ?? r.venueTableId}
                  {opGuest ? ` — ${opGuest}` : ""}
                  {r.pax > 0 ? ` (${r.pax} pax)` : ""}
                  <span style={{ color: "var(--muted)", marginLeft: "var(--space-2)" }}>
                    {r.status}
                  </span>
                  {r.operationalMatter === "HISTORICAL" && (
                    <span
                      style={{
                        display: "block",
                        marginTop: "var(--space-1)",
                        fontSize: 12,
                        color: "var(--error, #f87171)",
                      }}
                      title={(r.integrityIssues ?? []).join(", ")}
                    >
                      operationalMatter HISTORICAL — non operativa (dettaglio integrità nel tooltip)
                    </span>
                  )}
                  {r.operationalMatter === "CANCELLED" && (
                    <span
                      style={{
                        display: "block",
                        marginTop: "var(--space-1)",
                        fontSize: 12,
                        color: "var(--muted)",
                      }}
                    >
                      operationalMatter CANCELLED — non operativa
                    </span>
                  )}
                </li>
              );
              })}
            </ul>
          )}
        </section>
      )}

      {canManage && hasSerataContext && eventId && sortedTables.length > 0 && (
        <section style={{ marginTop: "var(--space-6)" }}>
          <h2 className={styles.cardTitle} style={{ marginBottom: "var(--space-3)" }}>
            Nuova prenotazione
          </h2>
          <form onSubmit={handleCreateReservation} className={styles.formStack} style={{ maxWidth: "24rem" }}>
            <div className={styles.field}>
              <label className={styles.fieldLabel} htmlFor="tavoli-table">
                Tavolo
              </label>
              <select
                id="tavoli-table"
                className={styles.fieldSelect}
                value={venueTableId}
                onChange={(e) => setVenueTableId(e.target.value)}
                required
              >
                <option value="">Seleziona tavolo</option>
                {sortedTables.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.code}
                    {t.name ? ` — ${t.name}` : ""}
                  </option>
                ))}
              </select>
            </div>
            <div className={styles.field}>
              <label className={styles.fieldLabel} htmlFor="tavoli-guest">
                Ospite
              </label>
              <input
                id="tavoli-guest"
                type="text"
                className={styles.fieldInput}
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                placeholder="Nome ospite"
              />
            </div>
            <div className={styles.field}>
              <label className={styles.fieldLabel} htmlFor="tavoli-pax">
                Pax
              </label>
              <input
                id="tavoli-pax"
                type="number"
                min={0}
                className={styles.fieldInput}
                value={pax}
                onChange={(e) => setPax(e.target.value)}
                placeholder="0"
              />
            </div>
            <div className={styles.field}>
              <label className={styles.fieldLabel} htmlFor="tavoli-notes">
                Note
              </label>
              <input
                id="tavoli-notes"
                type="text"
                className={styles.fieldInput}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Note"
              />
            </div>
            {error && (
              <p style={{ color: "var(--error, #ef4444)", fontSize: 14 }}>{error}</p>
            )}
            <button type="submit" className="btn primary" disabled={submitting}>
              {submitting ? "Salvataggio…" : "Crea prenotazione"}
            </button>
          </form>
        </section>
      )}
    </div>
  );
}
