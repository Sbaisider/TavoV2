"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import styles from "../../club.module.css";
import type { VenueTable } from "@/db/schema";

type Props = {
  tenantId: string;
  reservationCountByTableId: Record<string, number>;
  tables: VenueTable[];
  canManageVenueTables: boolean;
};

export function TavoliClient({
  tenantId,
  reservationCountByTableId,
  tables,
  canManageVenueTables,
}: Props) {
  const router = useRouter();
  const [newTableCode, setNewTableCode] = useState("");
  const [newTableName, setNewTableName] = useState("");
  const [addingTable, setAddingTable] = useState(false);
  const [addTableError, setAddTableError] = useState<string | null>(null);
  const [deletingTableId, setDeletingTableId] = useState<string | null>(null);
  const [deleteTableError, setDeleteTableError] = useState<string | null>(null);

  const sortedTables = [...tables].sort(
    (a, b) =>
      a.sortOrder - b.sortOrder ||
      a.code.localeCompare(b.code, "it", { numeric: true })
  );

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
          Elenco di tutti i tavoli del club (per sede e senza sede). Per lo stato live e la piantina usa la sezione
          Serate.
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
    </div>
  );
}
