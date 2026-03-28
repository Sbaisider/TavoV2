"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import styles from "../../club.module.css";
import { LiveFloorplanView } from "@/components/floor-plan/LiveFloorplanView";
import type { LiveRow } from "@/lib/live-row";
import type { FloorplanObject } from "@/db/schema";
import type { VenueTable, EventExtraTable } from "@/db/schema";
import type { FloorplanMapReadiness } from "@/services/floorplan-map-readiness.service";

type Props = {
  tenantId: string;
  clubSlug: string;
  eventId: string | null;
  eventLocationId: string | null;
  reservationCountByTableId: Record<string, number>;
  tables: VenueTable[];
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

export function TavoliClient({
  tenantId,
  clubSlug,
  eventId,
  eventLocationId,
  reservationCountByTableId,
  tables,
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
  const liveActionsEnabled = hasSerataContext && canEditLive;
  const [liveRows, setLiveRows] = useState<LiveRow[]>(initialLiveRows);
  const [newTableCode, setNewTableCode] = useState("");
  const [newTableName, setNewTableName] = useState("");
  const [addingTable, setAddingTable] = useState(false);
  const [addTableError, setAddTableError] = useState<string | null>(null);
  const [deletingTableId, setDeletingTableId] = useState<string | null>(null);
  const [deleteTableError, setDeleteTableError] = useState<string | null>(null);

  useEffect(() => {
    setLiveRows(initialLiveRows);
  }, [initialLiveRows]);

  const sortedTables = [...tables].sort(
    (a, b) => a.sortOrder - b.sortOrder || a.code.localeCompare(b.code)
  );

  const sortedExtraTables = [...eventExtraTables].sort(
    (a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)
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

  async function handleAddManualTable(e: React.FormEvent) {
    e.preventDefault();
    if (!newTableCode.trim()) return;
    setAddTableError(null);
    setAddingTable(true);
    try {
      const res = await fetch(`/api/tables`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenantId,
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

  async function handleDeleteTable(tableId: string) {
    const n = reservationCountByTableId[tableId] ?? 0;
    if (n > 0) return;
    if (typeof window !== "undefined" && !window.confirm("Eliminare definitivamente questo tavolo?")) return;
    setDeleteTableError(null);
    setDeletingTableId(tableId);
    try {
      const res = await fetch(`/api/tables/${encodeURIComponent(tableId)}`, {
        method: "DELETE",
        credentials: "same-origin",
      });
      const data = await res.json();
      if (data?.ok) {
        router.refresh();
        return;
      }
      const err = data?.error;
      const msg =
        typeof err === "object" && err?.message
          ? err.message
          : typeof err === "string"
            ? err
            : "Eliminazione non riuscita";
      setDeleteTableError(msg);
    } finally {
      setDeletingTableId(null);
    }
  }

  return (
    <div className={styles.sectionStack}>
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
            Struttura tavoli
          </h2>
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
            Tutti i tavoli
          </span>
        </div>
        <p className={styles.pageDesc} style={{ marginBottom: "var(--space-3)" }}>
          Elenco di tutti i tavoli del club (per sede e senza sede). Per lo stato live della serata contano i tavoli
          della sede dell’evento e quelli senza sede, come in mappa ed elenco operativo.
        </p>
        {sortedTables.length === 0 ? (
          <p className={styles.pageDesc}>
            Nessun tavolo in elenco.{" "}
            {canManageVenueTables
              ? "Puoi aggiungere un tavolo senza sede con il modulo qui sotto."
              : "Serve un ruolo owner o manager per crearli."}
          </p>
        ) : null}
        {deleteTableError && (
          <p style={{ color: "var(--error, #ef4444)", fontSize: 14, marginBottom: "var(--space-3)" }}>
            {deleteTableError}
          </p>
        )}
        {sortedTables.length > 0 ? (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
              <thead>
                <tr style={{ textAlign: "left", borderBottom: "1px solid var(--line)" }}>
                  <th style={{ padding: "var(--space-2)" }}>Tavolo</th>
                  {canManageVenueTables ? (
                    <th style={{ padding: "var(--space-2)", textAlign: "right", whiteSpace: "nowrap" }}>
                      Azioni
                    </th>
                  ) : null}
                </tr>
              </thead>
              <tbody>
                {sortedTables.map((t) => {
                  const resN = reservationCountByTableId[t.id] ?? 0;
                  const blocked = resN > 0;
                  return (
                    <tr key={t.id} style={{ borderBottom: "1px solid var(--line)" }}>
                      <td style={{ padding: "var(--space-2)" }}>
                        <strong>{t.code}</strong>
                        {t.name ? <span style={{ color: "var(--muted)" }}> — {t.name}</span> : null}
                        {blocked ? (
                          <span className="small" style={{ display: "block", marginTop: 4, color: "var(--muted)" }}>
                            {resN === 1
                              ? "1 prenotazione attiva — eliminazione disabilitata"
                              : `${resN} prenotazioni attive — eliminazione disabilitata`}
                          </span>
                        ) : null}
                      </td>
                      {canManageVenueTables ? (
                        <td style={{ padding: "var(--space-2)", textAlign: "right", verticalAlign: "top" }}>
                          <button
                            type="button"
                            className="btn small"
                            disabled={blocked || deletingTableId === t.id}
                            title={
                              blocked
                                ? `Ci sono ${resN} prenotazione/i attive (non annullate) su questo tavolo`
                                : "Elimina tavolo"
                            }
                            onClick={() => handleDeleteTable(t.id)}
                          >
                            {deletingTableId === t.id ? "…" : "Elimina"}
                          </button>
                        </td>
                      ) : null}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>

      {canManageVenueTables && (
        <section>
          <h2 className={styles.cardTitle} style={{ marginBottom: "var(--space-3)" }}>
            Aggiungi tavolo
          </h2>
          <p className={styles.pageDesc} style={{ marginBottom: "var(--space-3)" }}>
            Crea un tavolo a livello club (nessuna sede). Puoi usarlo nello stato live delle serate.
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
              ? "Clicca un tavolo sulla piantina per aggiornare stato e dettagli."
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
              completo (o ci sono ancora tavoli manuali da consolidare).
              {hasSerataContext
                ? " La mappa si abilita quando ogni tavolo sulla sede è in corrispondenza 1:1 con la piantina."
                : " La mappa si abilita quando l’allineamento è completo; lo stato live sarà disponibile con una serata aperta."}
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
              Nessuna piantina assegnata a questa sede: la mappa non è disponibile. I tavoli della sede restano
              gestiti dalla configurazione e dagli strumenti di club.
            </p>
          </div>
        </section>
      )}

    </div>
  );
}
