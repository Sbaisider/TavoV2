"use client";

import React, { useCallback, useEffect, useReducer, useRef, useState } from "react";
import Link from "next/link";
import FloorPlan from "./FloorPlan";
import TableEditorModal from "./TableEditorModal";
import type { Table, Obstacle } from "./types";
import {
  floorplanStoreReducer,
  initialFloorplanStoreState,
  loadFromStorage,
  saveToStorage,
} from "./floorplanStore";
const PERSIST_DEBOUNCE_MS = 280;

const PencilIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
    <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
  </svg>
);

const CloseIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M18 6L6 18M6 6l12 12" />
  </svg>
);

const TOOLBAR_GAP = 16;
const TOOLBAR_ITEM_GAP = 8;
const CONTROL_HEIGHT = 40;
const SEPARATOR_HEIGHT = 24;

function formatSavedAt(ts: number): string {
  const d = new Date(ts);
  return d.toLocaleDateString("it-IT", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function PiantinaPage() {
  const [state, dispatch] = useReducer(
    floorplanStoreReducer,
    initialFloorplanStoreState
  );
  const [selectedTableId, setSelectedTableId] = useState<string | null>(null);
  const [editingTable, setEditingTable] = useState<Table | null>(null);
  const [addTablesCount, setAddTablesCount] = useState(5);
  const [renameActive, setRenameActive] = useState(false);
  const [renameValue, setRenameValue] = useState("");
  const [renameError, setRenameError] = useState("");
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [filterSaved, setFilterSaved] = useState<"all" | "saved">("all");
  const [hasHydrated, setHasHydrated] = useState(false);
  const renameInputRef = useRef<HTMLInputElement>(null);
  const stateRef = useRef(state);
  stateRef.current = state;

  const active = state.floorplans.find(
    (f) => f.id === state.activeFloorplanId
  );

  useEffect(() => {
    const loaded = loadFromStorage();
    if (loaded) {
      dispatch({
        type: "LOAD",
        payload: { floorplans: loaded.floorplans, activeId: loaded.activeId },
      });
    } else {
      dispatch({ type: "LOAD", payload: null });
    }
    setHasHydrated(true);
  }, []);

  useEffect(() => {
    if (!hasHydrated || state.floorplans.length === 0) return;
    const t = setTimeout(() => {
      saveToStorage(stateRef.current);
    }, PERSIST_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [state, hasHydrated]);

  useEffect(() => {
    if (renameActive) {
      setRenameValue(active?.name ?? "");
      setRenameError("");
      renameInputRef.current?.focus();
    }
  }, [renameActive, active?.name]);

  const mapWidth = active?.mapWidth ?? 850;
  const mapHeight = active?.mapHeight ?? 700;
  const tables = active?.tables ?? [];
  const obstacles = active?.obstacles ?? [];

  const savedFloorplans = state.floorplans.filter((f) => f.isSaved);
  let selectorOptions =
    filterSaved === "saved"
      ? savedFloorplans
      : state.floorplans;
  if (active && !selectorOptions.some((f) => f.id === active.id)) {
    selectorOptions = [active, ...selectorOptions];
  }
  const hasUnsavedChanges =
    active?.isSaved &&
    active.savedAt != null &&
    active.updatedAt > active.savedAt;

  const handleSaveRename = useCallback(() => {
    const trimmed = renameValue.trim();
    if (!trimmed) {
      setRenameError("Il nome non può essere vuoto.");
      return;
    }
    if (active) {
      dispatch({
        type: "RENAME_FLOORPLAN",
        payload: { id: active.id, name: trimmed },
      });
    }
    setRenameError("");
    setRenameActive(false);
  }, [active, renameValue]);

  const handleCancelRename = useCallback(() => {
    setRenameActive(false);
    setRenameError("");
  }, []);

  const handleDeleteFloorplan = useCallback(() => {
    if (active) {
      dispatch({ type: "DELETE_FLOORPLAN", payload: active.id });
    }
    setDeleteConfirmOpen(false);
  }, [active]);

  const handleUpdateTable = useCallback(
    (id: string, patch: Partial<Table>) => {
      dispatch({ type: "UPDATE_TABLE", payload: { id, patch } });
    },
    []
  );
  const handleDeleteTable = useCallback((id: string) => {
    dispatch({ type: "DELETE_TABLE", payload: id });
    setSelectedTableId((prev) => (prev === id ? null : prev));
    setEditingTable((prev) => (prev?.id === id ? null : prev));
  }, []);
  const handleEditTable = useCallback((table: Table) => {
    setSelectedTableId(table.id);
    setEditingTable(table);
  }, []);
  const handleUpdateObstacle = useCallback(
    (id: string, patch: Partial<Obstacle>) => {
      dispatch({ type: "UPDATE_OBSTACLE", payload: { id, patch } });
    },
    []
  );
  const handleDeleteObstacle = useCallback((id: string) => {
    dispatch({ type: "DELETE_OBSTACLE", payload: id });
  }, []);
  const handleMapResize = useCallback((width: number, height: number) => {
    dispatch({ type: "SET_MAP_SIZE", payload: { width, height } });
  }, []);

  if (!hasHydrated || state.floorplans.length === 0) {
    return (
      <div className="stack-lg">
        <header className="stack-sm">
          <Link href="/console/app" className="btn pill" style={{ textDecoration: "none" }}>
            ← Dashboard
          </Link>
          <h1 className="h1" style={{ margin: 0 }}>Piantina tavoli</h1>
        </header>
        <p className="small" style={{ color: "var(--muted)" }}>
          Caricamento…
        </p>
      </div>
    );
  }

  return (
    <div className="stack-lg">
      <header className="stack-sm">
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 12,
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <Link href="/console/app" className="btn pill" style={{ textDecoration: "none" }}>
              ← Dashboard
            </Link>
            <h1 className="h1" style={{ margin: 0 }}>
              Piantina tavoli
            </h1>
          </div>
        </div>
      </header>

      {/* Toolbar: single glass card, LEFT / CENTER / RIGHT with separators, responsive wrap */}
      <section
        className="card panel glass"
        style={{
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "space-between",
          alignItems: "center",
          gap: TOOLBAR_GAP,
          padding: "12px 16px",
          borderRadius: "var(--r-l)",
        }}
      >
        {/* LEFT: Floorplan management — full width on small screens so row 2 = CENTER + RIGHT */}
        <div
          className="piantina-toolbar-left"
          style={{
            display: "flex",
            alignItems: "center",
            gap: TOOLBAR_ITEM_GAP,
            minHeight: CONTROL_HEIGHT,
            flex: "1 1 100%",
            minWidth: 0,
          }}
        >
          <span className="label" style={{ margin: 0, flexShrink: 0 }}>
            Piantina:
          </span>
          {renameActive ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 0 }}>
              <input
                ref={renameInputRef}
                type="text"
                className="input"
                value={renameValue}
                onChange={(e) => setRenameValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleSaveRename();
                  if (e.key === "Escape") handleCancelRename();
                }}
                onBlur={handleSaveRename}
                placeholder="Nome piantina"
                style={{ width: 224, height: CONTROL_HEIGHT, boxSizing: "border-box" }}
                aria-label="Nuovo nome piantina"
              />
              {renameError && (
                <span className="small" style={{ color: "var(--danger)" }}>
                  {renameError}
                </span>
              )}
            </div>
          ) : (
            <>
              <select
                className="input"
                value={state.activeFloorplanId}
                onChange={(e) =>
                  dispatch({ type: "SET_ACTIVE", payload: e.target.value })
                }
                style={{
                  width: 224,
                  minWidth: 224,
                  height: CONTROL_HEIGHT,
                  paddingLeft: 12,
                  paddingRight: 12,
                  boxSizing: "border-box",
                }}
              >
                {selectorOptions.map((fp) => (
                  <option key={fp.id} value={fp.id}>
                    {fp.name} — {fp.isSaved ? "Salvata" : "Bozza"}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="btn"
                onClick={() => setRenameActive(true)}
                title="Rinomina piantina"
                aria-label="Rinomina piantina"
                style={{
                  width: CONTROL_HEIGHT,
                  height: CONTROL_HEIGHT,
                  padding: 0,
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <PencilIcon />
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  dispatch({ type: "SAVE_FLOORPLAN" });
                  setTimeout(() => saveToStorage(stateRef.current), 80);
                }}
                style={{ height: CONTROL_HEIGHT, paddingLeft: 16, paddingRight: 16 }}
              >
                Salva
              </button>
            </>
          )}
          {hasUnsavedChanges && !renameActive && (
            <span className="small" style={{ color: "var(--muted)" }}>
              Modifiche non salvate
            </span>
          )}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 4,
            }}
          >
            <button
              type="button"
              className={`small ${filterSaved === "all" ? "btn" : ""}`}
              onClick={() => setFilterSaved("all")}
              style={{
                height: CONTROL_HEIGHT,
                paddingLeft: 10,
                paddingRight: 10,
                fontSize: 13,
                background: filterSaved === "all" ? "var(--surface)" : "transparent",
                border: "1px solid var(--line)",
                borderRadius: "var(--r-s)",
                color: "var(--text)",
                cursor: "pointer",
              }}
            >
              Tutte
            </button>
            <button
              type="button"
              className={`small ${filterSaved === "saved" ? "btn" : ""}`}
              onClick={() => setFilterSaved("saved")}
              style={{
                height: CONTROL_HEIGHT,
                paddingLeft: 10,
                paddingRight: 10,
                fontSize: 13,
                background: filterSaved === "saved" ? "var(--surface)" : "transparent",
                border: "1px solid var(--line)",
                borderRadius: "var(--r-s)",
                color: "var(--text)",
                cursor: "pointer",
              }}
            >
              Salvate
            </button>
          </div>
          <button
            type="button"
            className="btn"
            onClick={() => dispatch({ type: "CREATE_FLOORPLAN" })}
            style={{ height: CONTROL_HEIGHT, paddingLeft: 16, paddingRight: 16 }}
          >
            Nuova
          </button>
          <button
            type="button"
            className="btn"
            onClick={() =>
              dispatch({
                type: "DUPLICATE_FLOORPLAN",
                payload: state.activeFloorplanId,
              })
            }
            style={{ height: CONTROL_HEIGHT, paddingLeft: 16, paddingRight: 16 }}
          >
            Duplica
          </button>
          {state.floorplans.length > 1 && (
            <button
              type="button"
              className="btn btn-danger"
              onClick={() => setDeleteConfirmOpen(true)}
              title="Elimina piantina"
              aria-label="Elimina piantina"
              style={{
                width: CONTROL_HEIGHT,
                height: CONTROL_HEIGHT,
                padding: 0,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <CloseIcon />
            </button>
          )}
        </div>

        <div
          style={{
            width: 1,
            height: SEPARATOR_HEIGHT,
            background: "var(--line)",
            opacity: 0.7,
            flexShrink: 0,
          }}
          aria-hidden
        />

        {/* CENTER: Create elements */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: TOOLBAR_ITEM_GAP,
            minHeight: CONTROL_HEIGHT,
            flex: "0 1 auto",
            minWidth: 0,
          }}
        >
          <input
            type="number"
            min={1}
            max={50}
            className="input"
            value={addTablesCount}
            onChange={(e) =>
              setAddTablesCount(
                Math.max(1, Math.min(50, Number(e.target.value) || 1))
              )
            }
            placeholder="N"
            style={{
              width: 64,
              minWidth: 64,
              height: CONTROL_HEIGHT,
              textAlign: "center",
              boxSizing: "border-box",
            }}
            aria-label="Numero di tavoli da aggiungere"
          />
          <button
            type="button"
            className="btn btn-primary"
            onClick={() =>
              dispatch({ type: "CREATE_TABLES", payload: addTablesCount })
            }
            style={{ height: CONTROL_HEIGHT, paddingLeft: 16, paddingRight: 16 }}
          >
            Aggiungi tavoli
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => dispatch({ type: "ADD_OBSTACLE" })}
            style={{ height: CONTROL_HEIGHT, paddingLeft: 16, paddingRight: 16 }}
          >
            Aggiungi colonna
          </button>
        </div>

        <div
          style={{
            width: 1,
            height: SEPARATOR_HEIGHT,
            background: "var(--line)",
            opacity: 0.7,
            flexShrink: 0,
          }}
          aria-hidden
        />

        {/* RIGHT: Stats */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 12,
            minHeight: CONTROL_HEIGHT,
            flex: "0 0 auto",
          }}
        >
          <span className="small" style={{ margin: 0, color: "var(--muted)" }}>
            Tavoli: {tables.length}
          </span>
          <span className="small" style={{ margin: 0, color: "var(--muted)" }}>
            Colonne: {obstacles.length}
          </span>
        </div>
      </section>

      {/* Saved floorplans list: open a saved one as active */}
      {savedFloorplans.length > 0 && (
        <section
          className="card panel"
          style={{
            marginTop: 12,
            padding: "12px 16px",
            borderRadius: "var(--r-l)",
          }}
        >
          <p className="label" style={{ margin: "0 0 10px 0" }}>
            Piantine salvate
          </p>
          <ul
            style={{
              listStyle: "none",
              margin: 0,
              padding: 0,
              display: "flex",
              flexDirection: "column",
              gap: 6,
            }}
          >
            {savedFloorplans
              .slice()
              .sort((a, b) => (b.savedAt ?? 0) - (a.savedAt ?? 0))
              .map((fp) => (
                <li key={fp.id}>
                  <button
                    type="button"
                    onClick={() => dispatch({ type: "SET_ACTIVE", payload: fp.id })}
                    style={{
                      width: "100%",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 12,
                      padding: "10px 12px",
                      textAlign: "left",
                      background:
                        state.activeFloorplanId === fp.id
                          ? "rgba(255,255,255,0.08)"
                          : "transparent",
                      border: "1px solid var(--line)",
                      borderRadius: "var(--r-s)",
                      color: "var(--text)",
                      cursor: "pointer",
                      fontSize: 14,
                    }}
                  >
                    <span style={{ fontWeight: 600 }}>{fp.name}</span>
                    <span className="small" style={{ color: "var(--muted)" }}>
                      {fp.savedAt != null
                        ? formatSavedAt(fp.savedAt)
                        : "—"}
                      {" · "}
                      {fp.tables.length} tavoli, {fp.obstacles.length} colonne
                    </span>
                  </button>
                </li>
              ))}
          </ul>
        </section>
      )}

      <div style={{ marginTop: "var(--space-6)" }}>
        <FloorPlan
          mapWidth={mapWidth}
          mapHeight={mapHeight}
          tables={tables}
          obstacles={obstacles}
          selectedTableId={selectedTableId}
          onUpdateTable={handleUpdateTable}
          onDeleteTable={handleDeleteTable}
          onEditTable={handleEditTable}
          onUpdateObstacle={handleUpdateObstacle}
          onDeleteObstacle={handleDeleteObstacle}
          onMapResize={handleMapResize}
        />
      </div>

      {editingTable && (
        <TableEditorModal
          table={editingTable}
          onSave={(patch) => {
            handleUpdateTable(editingTable.id, patch);
            setEditingTable((prev) => (prev ? { ...prev, ...patch } : null));
          }}
          onClose={() => {
            setEditingTable(null);
            setSelectedTableId(null);
          }}
          onDelete={() => {
            handleDeleteTable(editingTable.id);
            setEditingTable(null);
            setSelectedTableId(null);
          }}
        />
      )}

      {deleteConfirmOpen && (
        <>
          <div
            className="modal-backdrop"
            style={{ zIndex: 45 }}
            aria-hidden
            onClick={() => setDeleteConfirmOpen(false)}
          />
          <div
            className="glass modal-card"
            role="dialog"
            aria-modal="true"
            aria-label="Conferma eliminazione piantina"
            style={{
              position: "fixed",
              zIndex: 50,
              left: "50%",
              top: "50%",
              transform: "translate(-50%, -50%)",
              minWidth: 320,
              maxWidth: "92vw",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="stack-sm">
              <h3 className="h4" style={{ margin: 0 }}>
                Eliminare piantina?
              </h3>
              <p className="small" style={{ margin: 0 }}>
                L&apos;azione non si può annullare.
              </p>
              <div
                style={{
                  display: "flex",
                  justifyContent: "flex-end",
                  gap: 8,
                  marginTop: 12,
                }}
              >
                <button
                  type="button"
                  className="btn"
                  onClick={() => setDeleteConfirmOpen(false)}
                >
                  Annulla
                </button>
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={handleDeleteFloorplan}
                >
                  Elimina
                </button>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
