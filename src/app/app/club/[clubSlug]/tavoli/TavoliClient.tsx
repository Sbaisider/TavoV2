"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import styles from "@/modules/club/ui/club.module.css";
import type { VenueTable } from "@/db/schema";

type Props = {
  tenantId: string;
  reservationCountByTableId: Record<string, number>;
  tables: VenueTable[];
  canManageVenueTables: boolean;
};

type EditState = {
  code: string;
  name: string;
  capacity: string;
  zone: string;
  isActive: boolean;
};

function errorMessage(err: unknown, fallback: string): string {
  if (typeof err === "object" && err !== null && "message" in err) {
    const m = (err as { message?: unknown }).message;
    if (typeof m === "string" && m) return m;
  }
  if (typeof err === "string" && err) return err;
  return fallback;
}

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
  const [newTableCapacity, setNewTableCapacity] = useState("");
  const [newTableZone, setNewTableZone] = useState("");
  const [addingTable, setAddingTable] = useState(false);
  const [addTableError, setAddTableError] = useState<string | null>(null);
  const [deletingTableId, setDeletingTableId] = useState<string | null>(null);
  const [deleteTableError, setDeleteTableError] = useState<string | null>(null);

  const [editingTableId, setEditingTableId] = useState<string | null>(null);
  const [edit, setEdit] = useState<EditState | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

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
      const capacityNum = newTableCapacity.trim() === "" ? null : Number(newTableCapacity);
      const res = await fetch(`/api/tables`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenantId,
          code: newTableCode.trim(),
          name: newTableName.trim() || null,
          capacity: capacityNum != null && Number.isFinite(capacityNum) ? capacityNum : null,
          zone: newTableZone.trim() || null,
        }),
        credentials: "same-origin",
      });
      const data = await res.json();
      if (data?.ok) {
        setNewTableCode("");
        setNewTableName("");
        setNewTableCapacity("");
        setNewTableZone("");
        setShowAddForm(false);
        router.refresh();
        return;
      }
      setAddTableError(errorMessage(data?.error, "Errore creazione tavolo"));
    } finally {
      setAddingTable(false);
    }
  }

  function handleStartEdit(t: VenueTable) {
    setEditError(null);
    setEditingTableId(t.id);
    setEdit({
      code: t.code,
      name: t.name ?? "",
      capacity: t.capacity != null ? String(t.capacity) : "",
      zone: t.zone ?? "",
      isActive: t.isActive,
    });
  }

  function handleCancelEdit() {
    setEditingTableId(null);
    setEdit(null);
    setEditError(null);
  }

  async function handleSaveEdit(tableId: string) {
    if (!edit) return;
    if (!edit.code.trim()) {
      setEditError("Il codice è obbligatorio");
      return;
    }
    setEditError(null);
    setSavingEdit(true);
    try {
      const capacityNum = edit.capacity.trim() === "" ? null : Number(edit.capacity);
      const res = await fetch(`/api/tables/${encodeURIComponent(tableId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: edit.code.trim(),
          name: edit.name.trim() || null,
          capacity: capacityNum != null && Number.isFinite(capacityNum) ? capacityNum : null,
          zone: edit.zone.trim() || null,
          isActive: edit.isActive,
        }),
        credentials: "same-origin",
      });
      const data = await res.json();
      if (data?.ok) {
        handleCancelEdit();
        router.refresh();
        return;
      }
      setEditError(errorMessage(data?.error, "Modifica non riuscita"));
    } finally {
      setSavingEdit(false);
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
      setDeleteTableError(errorMessage(data?.error, "Eliminazione non riuscita"));
    } finally {
      setDeletingTableId(null);
    }
  }

  const editFieldStyle: React.CSSProperties = { maxWidth: "100%" };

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
            <div className={styles.field}>
              <label className={styles.fieldLabel} htmlFor="manual-table-capacity">
                Capienza (opzionale)
              </label>
              <input
                id="manual-table-capacity"
                className={styles.fieldInput}
                type="number"
                min={0}
                inputMode="numeric"
                value={newTableCapacity}
                onChange={(e) => setNewTableCapacity(e.target.value)}
                placeholder="es. 6"
              />
            </div>
            <div className={styles.field}>
              <label className={styles.fieldLabel} htmlFor="manual-table-zone">
                Zona (opzionale)
              </label>
              <input
                id="manual-table-zone"
                className={styles.fieldInput}
                value={newTableZone}
                onChange={(e) => setNewTableZone(e.target.value)}
                placeholder="es. Privé"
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
                  setNewTableCapacity("");
                  setNewTableZone("");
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
                  const isEditing = editingTableId === t.id && edit != null;
                  if (isEditing) {
                    return (
                      <tr key={t.id}>
                        <td
                          colSpan={canManageVenueTables ? 2 : 1}
                          style={{
                            padding: "var(--space-4)",
                            borderBottom: isLast ? "none" : "1px solid var(--line)",
                            background: "var(--surface)",
                          }}
                        >
                          <div
                            className={styles.formStack}
                            style={{ maxWidth: "32rem", margin: 0 }}
                          >
                            <div
                              style={{
                                display: "grid",
                                gridTemplateColumns: "1fr 1fr",
                                gap: "var(--space-3)",
                              }}
                            >
                              <div className={styles.field} style={editFieldStyle}>
                                <label className={styles.fieldLabel}>Codice</label>
                                <input
                                  className={styles.fieldInput}
                                  value={edit.code}
                                  onChange={(e) =>
                                    setEdit((s) => (s ? { ...s, code: e.target.value } : s))
                                  }
                                  required
                                  autoFocus
                                />
                              </div>
                              <div className={styles.field} style={editFieldStyle}>
                                <label className={styles.fieldLabel}>Nome</label>
                                <input
                                  className={styles.fieldInput}
                                  value={edit.name}
                                  onChange={(e) =>
                                    setEdit((s) => (s ? { ...s, name: e.target.value } : s))
                                  }
                                />
                              </div>
                              <div className={styles.field} style={editFieldStyle}>
                                <label className={styles.fieldLabel}>Capienza</label>
                                <input
                                  className={styles.fieldInput}
                                  type="number"
                                  min={0}
                                  inputMode="numeric"
                                  value={edit.capacity}
                                  onChange={(e) =>
                                    setEdit((s) => (s ? { ...s, capacity: e.target.value } : s))
                                  }
                                />
                              </div>
                              <div className={styles.field} style={editFieldStyle}>
                                <label className={styles.fieldLabel}>Zona</label>
                                <input
                                  className={styles.fieldInput}
                                  value={edit.zone}
                                  onChange={(e) =>
                                    setEdit((s) => (s ? { ...s, zone: e.target.value } : s))
                                  }
                                />
                              </div>
                            </div>
                            <label
                              style={{
                                display: "flex",
                                alignItems: "center",
                                gap: "var(--space-2)",
                                fontSize: 13.5,
                                color: "var(--text)",
                              }}
                            >
                              <input
                                type="checkbox"
                                checked={edit.isActive}
                                onChange={(e) =>
                                  setEdit((s) => (s ? { ...s, isActive: e.target.checked } : s))
                                }
                              />
                              Tavolo attivo
                            </label>
                            {editError && (
                              <p style={{ color: "#f8b4b4", fontSize: 13, margin: 0 }}>{editError}</p>
                            )}
                            <div style={{ display: "flex", gap: "var(--space-2)" }}>
                              <button
                                type="button"
                                className={styles.pageCta}
                                disabled={savingEdit}
                                onClick={() => handleSaveEdit(t.id)}
                              >
                                {savingEdit ? "…" : "Salva"}
                              </button>
                              <button
                                type="button"
                                className={styles.btnGhost}
                                disabled={savingEdit}
                                onClick={handleCancelEdit}
                              >
                                Annulla
                              </button>
                            </div>
                          </div>
                        </td>
                      </tr>
                    );
                  }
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
                        {!t.isActive ? (
                          <span
                            style={{
                              marginLeft: 8,
                              fontSize: 11,
                              color: "var(--muted)",
                              border: "1px solid var(--line)",
                              borderRadius: 999,
                              padding: "1px 8px",
                            }}
                          >
                            non attivo
                          </span>
                        ) : null}
                        {t.capacity != null || t.zone ? (
                          <span
                            style={{
                              display: "block",
                              marginTop: 3,
                              color: "var(--muted)",
                              fontSize: 12,
                            }}
                          >
                            {t.capacity != null ? `Capienza ${t.capacity}` : null}
                            {t.capacity != null && t.zone ? " · " : null}
                            {t.zone ? `Zona ${t.zone}` : null}
                          </span>
                        ) : null}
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
                            whiteSpace: "nowrap",
                          }}
                        >
                          <button
                            type="button"
                            className={styles.btnGhost}
                            disabled={savingEdit}
                            title="Modifica tavolo"
                            onClick={() => handleStartEdit(t)}
                            style={{ padding: "6px 12px", fontSize: 12.5, marginRight: 6 }}
                          >
                            Modifica
                          </button>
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
