"use client";

import { useCallback, useEffect, useState } from "react";
import styles from "../admin.module.css";

type Club = { id: string; slug: string; name: string };

// Multi-piantina: una sede ha una LISTA di stanze (piantine), assegnate o legacy.
type RoomAssignment = {
  status: "assigned" | "legacy";
  layoutId: string | null;
  layoutName: string | null;
  sourceLayoutUpdatedAt: string | null;
  materializedFloorplanId: string | null;
  /** Chiave per rimuovere la stanza. */
  floorplanId: string | null;
  /** Bridge #1: template modificato dopo l'assegnazione → snapshot da ri-applicare. */
  stale: boolean;
};

type LocationRow = { id: string; name: string; rooms: RoomAssignment[] };

type SelectedClubSnapshot = {
  club: Club;
  locations: LocationRow[];
  layouts: Array<{ id: string; name: string }>;
};

type ApiData = {
  clubs: Club[];
  selectedClub: SelectedClubSnapshot | null;
};

type PendingConfirm = {
  title: string;
  message: string;
  confirmLabel: string;
  tone: "primary" | "danger";
  onConfirm: () => void;
};

export function FloorplanAssignmentsClient() {
  const [clubs, setClubs] = useState<Club[]>([]);
  const [selectedClubSlug, setSelectedClubSlug] = useState("");
  const [selectedClub, setSelectedClub] = useState<SelectedClubSnapshot | null>(null);
  const [selectedLocationId, setSelectedLocationId] = useState("");
  const [assignLayoutId, setAssignLayoutId] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [initialFetchDone, setInitialFetchDone] = useState(false);
  /**
   * Modale di conferma custom (sostituisce window.confirm() che non permette
   * di rinominare i bottoni — l'utente vuole «Continua» invece di «OK»).
   */
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(null);

  // ESC chiude il modale
  useEffect(() => {
    if (!pendingConfirm) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setPendingConfirm(null);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pendingConfirm]);

  const loadAssignments = useCallback(async (clubSlug?: string) => {
    setLoading(true);
    setError(null);
    try {
      const url = clubSlug?.trim()
        ? `/api/admin/floorplan-assignments?clubSlug=${encodeURIComponent(clubSlug)}`
        : "/api/admin/floorplan-assignments";
      const res = await fetch(url, { credentials: "same-origin", cache: "no-store" });
      const data = (await res.json()) as {
        ok?: boolean;
        data?: ApiData;
        error?: { message?: string };
      };
      if (!res.ok || !data?.ok) {
        setError(data?.error?.message ?? "Errore caricamento assegnazioni");
        return;
      }
      if (data?.data) {
        setClubs(data.data.clubs ?? []);
        setSelectedClub(data.data.selectedClub ?? null);
        if (!data.data.selectedClub) {
          setSelectedLocationId("");
          setAssignLayoutId("");
        }
      }
    } finally {
      setLoading(false);
      setInitialFetchDone(true);
    }
  }, []);

  useEffect(() => {
    void loadAssignments();
  }, [loadAssignments]);

  const handleLoadClub = () => {
    setSuccess(null);
    setSelectedLocationId("");
    setAssignLayoutId("");
    void loadAssignments(selectedClubSlug);
  };

  // Multi-piantina: assegnare una piantina AGGIUNGE una stanza alla sede (nessun blocco
  // "una sola"). Ri-assegnare lo stesso layout = ri-materializzazione di quella stanza.
  const requestAssign = () => {
    if (!selectedClubSlug || !selectedLocationId || !assignLayoutId) {
      setError("Seleziona discoteca, sede e piantina.");
      return;
    }
    void performAssign({
      clubSlug: selectedClubSlug,
      locationId: selectedLocationId,
      layoutId: assignLayoutId,
    });
  };

  const performAssign = async (params: {
    clubSlug: string;
    locationId: string;
    layoutId: string;
  }) => {
    setLoading(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch("/api/admin/floorplan-assignments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          clubSlug: params.clubSlug,
          locationId: params.locationId,
          layoutId: params.layoutId,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        data?: { layoutName?: string; locationName?: string; clubName?: string };
        error?: { message?: string };
      };
      if (!res.ok || !data?.ok) {
        setError(data?.error?.message ?? "Assegnazione non riuscita");
        console.error("[admin/floorplan-assignments] POST failed:", res.status, data);
        return;
      }
      const d = data.data;
      if (d?.layoutName && d?.locationName && d?.clubName) {
        setSuccess(`«${d.layoutName}» assegnata a «${d.locationName}» (${d.clubName})`);
      }
      await loadAssignments(params.clubSlug);
    } catch (err) {
      console.error("[admin/floorplan-assignments] POST exception:", err);
      setError("Errore di rete durante l'assegnazione.");
    } finally {
      setLoading(false);
    }
  };

  // Multi-piantina: la rimozione è PER STANZA (floorplanId), non per sede.
  const unassign = async (locationId: string, floorplanId: string) => {
    if (!selectedClubSlug || !locationId || !floorplanId) return;
    setLoading(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch("/api/admin/floorplan-assignments", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ clubSlug: selectedClubSlug, locationId, floorplanId }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        data?: { locationName?: string; clubName?: string };
        error?: { message?: string };
      };
      if (!res.ok || !data?.ok) {
        setError(data?.error?.message ?? "Rimozione non riuscita");
        return;
      }
      const d = data.data;
      if (d?.locationName && d?.clubName) {
        setSuccess(`Stanza rimossa da «${d.locationName}» (${d.clubName})`);
      }
      await loadAssignments(selectedClubSlug);
    } finally {
      setLoading(false);
    }
  };

  // Righe tabella "appiattite": una per (sede, stanza).
  const roomRows =
    selectedClub?.locations.flatMap((loc) =>
      loc.rooms.map((room) => ({ locationId: loc.id, locationName: loc.name, room }))
    ) ?? [];

  const currentLocation = selectedClub?.locations.find((l) => l.id === selectedLocationId);
  const currentRooms = currentLocation?.rooms ?? [];
  const hasLayouts = (selectedClub?.layouts.length ?? 0) > 0;

  return (
    <div>
      {/* Riga 1: selezione discoteca + carica */}
      <div
        style={{
          display: "flex",
          gap: "var(--space-3)",
          alignItems: "flex-end",
          flexWrap: "wrap",
        }}
      >
        <div className={styles.field} style={{ minWidth: 240 }}>
          <label className={styles.fieldLabel} htmlFor="clubSelect">
            Discoteca
          </label>
          <select
            id="clubSelect"
            className={styles.fieldInput}
            value={selectedClubSlug}
            onChange={(e) => {
              setSelectedClubSlug(e.target.value);
              setSuccess(null);
              setSelectedClub(null);
              setSelectedLocationId("");
              setAssignLayoutId("");
            }}
          >
            <option value="">Seleziona…</option>
            {clubs.map((club) => (
              <option key={club.id} value={club.slug}>
                {club.name}
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          className={styles.btnGhost}
          disabled={loading || !selectedClubSlug.trim()}
          onClick={handleLoadClub}
        >
          {loading ? "…" : "Carica"}
        </button>
      </div>

      {initialFetchDone && clubs.length === 0 && !loading && (
        <p className={styles.pageDesc} style={{ marginTop: "var(--space-4)" }}>
          Nessuna discoteca nel sistema.
        </p>
      )}

      {selectedClub && (
        <div style={{ marginTop: "var(--space-5)" }}>
          {/* Stanze (piantine) già assegnate alle sedi del club selezionato */}
          <div style={{ marginBottom: "var(--space-5)" }}>
            <h2
              style={{
                fontSize: 13,
                fontWeight: 600,
                color: "var(--muted)",
                textTransform: "uppercase",
                letterSpacing: "0.04em",
                margin: 0,
                marginBottom: "var(--space-2)",
              }}
            >
              Stanze assegnate
            </h2>
            {roomRows.length === 0 ? (
              <p className={styles.pageDesc} style={{ fontSize: 13, margin: 0 }}>
                Nessuna piantina ancora assegnata alle sedi di {selectedClub.club.name}.
              </p>
            ) : (
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>Sede</th>
                      <th>Stanza (piantina)</th>
                      <th className={styles.thActions}>Azioni</th>
                    </tr>
                  </thead>
                  <tbody>
                    {roomRows.map(({ locationId, locationName, room }) => (
                      <tr key={room.floorplanId ?? `${locationId}-${room.layoutId}`}>
                        <td className={styles.tdStrong}>{locationName}</td>
                        <td>
                          {room.layoutName ?? "—"}
                          {room.status === "legacy" ? (
                            <span
                              style={{
                                marginLeft: 8,
                                fontSize: 11,
                                padding: "2px 6px",
                                borderRadius: 6,
                                background: "color-mix(in srgb, var(--accent) 12%, transparent)",
                                color: "var(--accent)",
                                border: "1px solid color-mix(in srgb, var(--accent) 35%, var(--line))",
                                textTransform: "uppercase",
                                letterSpacing: "0.04em",
                                fontWeight: 600,
                              }}
                              title="Piantina creata via richiesta approvata (vecchio flusso); non legata a una libreria global layout."
                            >
                              Legacy
                            </span>
                          ) : null}
                          {room.stale ? (
                            <span
                              style={{
                                marginLeft: 8,
                                fontSize: 11,
                                padding: "2px 6px",
                                borderRadius: 6,
                                background: "color-mix(in srgb, var(--warning, #f5b921) 14%, transparent)",
                                color: "var(--warning, #f5b921)",
                                border: "1px solid color-mix(in srgb, var(--warning, #f5b921) 40%, var(--line))",
                                textTransform: "uppercase",
                                letterSpacing: "0.04em",
                                fontWeight: 600,
                              }}
                              title="Il template è stato modificato dopo l'assegnazione: ri-applica per rigenerare la stanza dalla versione attuale."
                            >
                              Template aggiornato
                            </span>
                          ) : null}
                        </td>
                        <td>
                          <div className={styles.rowActions}>
                            {room.stale && room.layoutId ? (
                              <button
                                type="button"
                                className={styles.btnApprove}
                                disabled={loading}
                                onClick={() =>
                                  setPendingConfirm({
                                    title: "Ri-applicare il template aggiornato?",
                                    message: `Il template «${room.layoutName ?? ""}» è cambiato dopo l'assegnazione. Ri-applicandolo, la stanza «${room.layoutName ?? ""}» di «${locationName}» verrà rigenerata dalla versione attuale del template.`,
                                    confirmLabel: "Ri-applica",
                                    tone: "primary",
                                    onConfirm: () => {
                                      setPendingConfirm(null);
                                      void performAssign({
                                        clubSlug: selectedClubSlug,
                                        locationId,
                                        layoutId: room.layoutId as string,
                                      });
                                    },
                                  })
                                }
                              >
                                Ri-applica
                              </button>
                            ) : null}
                            <button
                              type="button"
                              className={styles.btnGhost}
                              disabled={loading || !room.floorplanId}
                              onClick={() =>
                                setPendingConfirm({
                                  title: "Rimuovere la stanza?",
                                  message: `Stai per rimuovere la stanza «${room.layoutName ?? "la piantina"}» dalla sede «${locationName}». Le altre stanze restano. L'azione è definitiva.`,
                                  confirmLabel: "Rimuovi",
                                  tone: "danger",
                                  onConfirm: () => {
                                    setPendingConfirm(null);
                                    if (room.floorplanId) void unassign(locationId, room.floorplanId);
                                  },
                                })
                              }
                            >
                              Rimuovi
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <h2
            style={{
              fontSize: 13,
              fontWeight: 600,
              color: "var(--muted)",
              textTransform: "uppercase",
              letterSpacing: "0.04em",
              margin: 0,
              marginBottom: "var(--space-2)",
            }}
          >
            Aggiungi stanza
          </h2>

          {/* Sede selector */}
          <div className={styles.field} style={{ maxWidth: 360 }}>
            <label className={styles.fieldLabel} htmlFor="locSelect">
              Sede
            </label>
            <select
              id="locSelect"
              className={styles.fieldInput}
              value={selectedLocationId}
              onChange={(e) => {
                setSelectedLocationId(e.target.value);
                setAssignLayoutId("");
              }}
            >
              <option value="">Seleziona sede…</option>
              {selectedClub.locations.map((loc) => (
                <option key={loc.id} value={loc.id}>
                  {loc.name}
                </option>
              ))}
            </select>
          </div>

          {selectedLocationId && currentLocation && (
            <p className={styles.pageDesc} style={{ marginTop: "var(--space-2)", fontSize: 13 }}>
              {currentRooms.length === 0
                ? "Nessuna stanza assegnata a questa sede."
                : `Stanze presenti: ${currentRooms.map((r) => r.layoutName ?? "—").join(", ")}`}
            </p>
          )}

          {/* Piantina selector */}
          <div className={styles.field} style={{ marginTop: "var(--space-4)", maxWidth: 420 }}>
            <label className={styles.fieldLabel} htmlFor="layoutSelect">
              Piantina (stanza)
            </label>
            {!hasLayouts ? (
              <p className={styles.pageDesc} style={{ fontSize: 13 }}>
                Nessuna piantina disponibile in libreria.
              </p>
            ) : (
              <select
                id="layoutSelect"
                className={styles.fieldInput}
                value={assignLayoutId}
                onChange={(e) => setAssignLayoutId(e.target.value)}
              >
                <option value="">Seleziona piantina…</option>
                {selectedClub.layouts.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Azione */}
          <div style={{ display: "flex", gap: "var(--space-2)", marginTop: "var(--space-4)" }}>
            <button
              type="button"
              className={styles.btnApprove}
              disabled={loading || !selectedLocationId || !assignLayoutId || !hasLayouts}
              onClick={() => requestAssign()}
            >
              Aggiungi stanza
            </button>
          </div>
        </div>
      )}

      {error && (
        <p style={{ color: "#f8b4b4", fontSize: 13, marginTop: "var(--space-4)" }} role="alert">
          {error}
        </p>
      )}
      {success && (
        <p
          style={{
            marginTop: "var(--space-4)",
            color: "#86efac",
            padding: "var(--space-3)",
            border: "1px solid rgba(100, 200, 100, 0.32)",
            borderRadius: 8,
            background: "rgba(100, 180, 100, 0.1)",
            fontSize: 13,
          }}
          role="status"
        >
          {success}
        </p>
      )}

      {pendingConfirm ? (
        <div
          className={styles.modalBackdrop}
          role="presentation"
          onClick={() => setPendingConfirm(null)}
        >
          <div
            className={styles.modal}
            role="dialog"
            aria-modal="true"
            aria-labelledby="confirm-modal-title"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: 480 }}
          >
            <div className={styles.modalHead}>
              <div>
                <h3 id="confirm-modal-title" className={styles.modalTitle}>
                  {pendingConfirm.title}
                </h3>
              </div>
              <button
                type="button"
                className={styles.modalClose}
                onClick={() => setPendingConfirm(null)}
                aria-label="Chiudi"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden>
                  <path
                    d="M6 6l12 12M18 6L6 18"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                  />
                </svg>
              </button>
            </div>
            <div className={styles.modalBody}>
              <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5, color: "var(--text)" }}>
                {pendingConfirm.message}
              </p>
            </div>
            <div className={styles.modalFoot}>
              <button
                type="button"
                className={styles.btnGhost}
                onClick={() => setPendingConfirm(null)}
              >
                Annulla
              </button>
              <button
                type="button"
                className={
                  pendingConfirm.tone === "danger" ? styles.btnReject : styles.btnApprove
                }
                onClick={() => pendingConfirm.onConfirm()}
                autoFocus
              >
                {pendingConfirm.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
