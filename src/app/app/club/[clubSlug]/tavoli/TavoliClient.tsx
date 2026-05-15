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
  const [showAddForm, setShowAddForm] = useState(false);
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
        setShowAddForm(false);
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
            justifyContent: "space-between",
            gap: "var(--space-3)",
            marginBottom: "var(--space-4)",
          }}
        >
          <h2 className={styles.cardTitle} style={{ margin: 0 }}>
            Struttura tavoli
          </h2>
          {canManageVenueTables ? (
            <button
              type="button"
              className={styles.pageCta}
              onClick={() => setShowAddForm((v) => !v)}
              aria-expanded={showAddForm}
            >
              <span aria-hidden style={{ fontSize: 16, lineHeight: 1, fontWeight: 700 }}>
                {showAddForm ? "−" : "＋"}
              </span>
              <span>{showAddForm ? "Annulla" : "Nuovo tavolo"}</span>
            </button>
          ) : null}
        </div>

        {showAddForm && canManageVenueTables ? (
          <form
            onSubmit={handleAddManualTable}
            className={styles.formStack}
            style={{
              maxWidth: "28rem",
              marginBottom: "var(--space-5)",
              padding: "var(--space-4)",
              border: "1px solid var(--line)",
              borderRadius: "var(--r-m)",
              background: "var(--surface)",
            }}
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
                autoFocus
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
              <p style={{ color: "#f8b4b4", fontSize: 13, margin: 0 }}>{addTableError}</p>
            )}
            <div style={{ display: "flex", gap: "var(--space-2)" }}>
              <button type="submit" className={styles.pageCta} disabled={addingTable}>
                {addingTable ? "…" : "Crea tavolo"}
              </button>
              <button
                type="button"
                className={styles.btnGhost}
                onClick={() => {
                  setShowAddForm(false);
                  setNewTableCode("");
                  setNewTableName("");
                  setAddTableError(null);
                }}
                disabled={addingTable}
              >
                Annulla
              </button>
            </div>
          </form>
        ) : null}

        {deleteTableError && (
          <p style={{ color: "#f8b4b4", fontSize: 13, marginBottom: "var(--space-3)" }}>
            {deleteTableError}
          </p>
        )}

        {sortedTables.length === 0 ? (
          <div
            style={{
              padding: "var(--space-8) var(--space-6)",
              textAlign: "center",
              border: "1px solid var(--line)",
              borderRadius: "var(--r-l)",
              background: "var(--bg-elev)",
              color: "var(--muted)",
            }}
          >
            <p style={{ margin: 0, fontWeight: 600, color: "var(--text)", fontSize: 15 }}>
              Nessun tavolo
            </p>
          </div>
        ) : (
          <div
            style={{
              border: "1px solid var(--line)",
              borderRadius: "var(--r-l)",
              background: "var(--bg-elev)",
              overflowX: "auto",
            }}
          >
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
              <thead>
                <tr>
                  <th
                    style={{
                      textAlign: "left",
                      padding: "10px var(--space-4)",
                      fontWeight: 600,
                      color: "var(--muted)",
                      fontSize: 12,
                      textTransform: "uppercase",
                      letterSpacing: "0.03em",
                      borderBottom: "1px solid var(--line)",
                    }}
                  >
                    Tavolo
                  </th>
                  {canManageVenueTables ? (
                    <th
                      style={{
                        textAlign: "right",
                        padding: "10px var(--space-4)",
                        fontWeight: 600,
                        color: "var(--muted)",
                        fontSize: 12,
                        textTransform: "uppercase",
                        letterSpacing: "0.03em",
                        borderBottom: "1px solid var(--line)",
                        whiteSpace: "nowrap",
                        width: "1%",
                      }}
                    >
                      Azioni
                    </th>
                  ) : null}
                </tr>
              </thead>
              <tbody>
                {sortedTables.map((t, i) => {
                  const resN = reservationCountByTableId[t.id] ?? 0;
                  const blocked = resN > 0;
                  const isLast = i === sortedTables.length - 1;
                  return (
                    <tr key={t.id}>
                      <td
                        style={{
                          padding: "10px var(--space-4)",
                          borderBottom: isLast ? "none" : "1px solid var(--line)",
                          color: "var(--text)",
                        }}
                      >
                        <strong style={{ fontWeight: 600 }}>{t.code}</strong>
                        {t.name ? <span style={{ color: "var(--muted)" }}> — {t.name}</span> : null}
                        {blocked ? (
                          <span
                            style={{
                              display: "block",
                              marginTop: 3,
                              color: "var(--muted)",
                              fontSize: 12,
                            }}
                          >
                            {resN === 1 ? "1 prenotazione attiva" : `${resN} prenotazioni attive`}
                          </span>
                        ) : null}
                      </td>
                      {canManageVenueTables ? (
                        <td
                          style={{
                            padding: "10px var(--space-4)",
                            textAlign: "right",
                            verticalAlign: "top",
                            borderBottom: isLast ? "none" : "1px solid var(--line)",
                          }}
                        >
                          <button
                            type="button"
                            className={styles.btnGhost}
                            disabled={blocked || deletingTableId === t.id}
                            title={
                              blocked
                                ? `${resN} prenotazione/i attive — eliminazione disabilitata`
                                : "Elimina tavolo"
                            }
                            onClick={() => handleDeleteTable(t.id)}
                            style={{ padding: "6px 12px", fontSize: 12.5 }}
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
        )}
      </section>
    </div>
  );
}
