"use client";

import { useCallback, useEffect, useState } from "react";
import styles from "../admin.module.css";

type Club = { id: string; slug: string; name: string };
type AssignmentStatus = "assigned" | "legacy" | "not_assigned";
type SelectedClubSnapshot = {
  club: Club;
  locations: Array<{
    id: string;
    name: string;
    assignment: {
      status: AssignmentStatus;
      layoutId: string | null;
      layoutName: string | null;
      sourceLayoutUpdatedAt: string | null;
      materializedFloorplanId: string | null;
      floorplanId: string | null;
    };
  }>;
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

  const requestAssign = () => {
    if (!selectedClubSlug || !selectedLocationId || !assignLayoutId) {
      setError("Seleziona discoteca, sede e piantina.");
      return;
    }
    // Regola: una sede può avere una sola piantina assegnata. Se ne ha già una
    // (assigned o legacy), blocco con messaggio chiaro. L'admin deve prima
    // rimuovere quella esistente dalla tabella "Piantine assegnate".
    const target = selectedClub?.locations.find((l) => l.id === selectedLocationId);
    if (target && target.assignment.status !== "not_assigned") {
      const existingName = target.assignment.layoutName ?? "una piantina";
      setError(
        `La sede «${target.name}» ha già assegnata «${existingName}». ` +
          `Rimuovila prima dalla tabella «Piantine assegnate», poi assegna la nuova.`
      );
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

  const unassign = async (locationIdOverride?: string) => {
    const targetLocationId = locationIdOverride ?? selectedLocationId;
    if (!selectedClubSlug || !targetLocationId) return;
    setLoading(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch("/api/admin/floorplan-assignments", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          clubSlug: selectedClubSlug,
          locationId: targetLocationId,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        data?: { locationName?: string; clubName?: string };
        error?: { message?: string };
      };
      if (!res.ok || !data?.ok) {
        setError(data?.error?.message ?? "Disassegnazione non riuscita");
        return;
      }
      const d = data.data;
      if (d?.locationName && d?.clubName) {
        setSuccess(`Piantina rimossa da «${d.locationName}» (${d.clubName})`);
      }
      await loadAssignments(selectedClubSlug);
    } finally {
      setLoading(false);
    }
  };

  // Sia "assigned" (assegnazioni nuovo flusso) sia "legacy" (floorplan creato via
  // richiesta approvata, senza riga in floorplan_assignments) sono piantine
  // visibili lato club → devono essere listate ed eliminabili dall'admin.
  const assignedLocations = selectedClub?.locations.filter(
    (loc) => loc.assignment.status !== "not_assigned"
  ) ?? [];

  const currentLocationAssignment = selectedClub?.locations.find((l) => l.id === selectedLocationId);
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
          {/* Piantine già assegnate alle sedi del club selezionato */}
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
              Piantine assegnate
            </h2>
            {assignedLocations.length === 0 ? (
              <p className={styles.pageDesc} style={{ fontSize: 13, margin: 0 }}>
                Nessuna piantina ancora assegnata alle sedi di {selectedClub.club.name}.
              </p>
            ) : (
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>Sede</th>
                      <th>Piantina</th>
                      <th className={styles.thActions}>Azioni</th>
                    </tr>
                  </thead>
                  <tbody>
                    {assignedLocations.map((loc) => (
                      <tr key={loc.id}>
                        <td className={styles.tdStrong}>{loc.name}</td>
                        <td>
                          {loc.assignment.layoutName ?? "—"}
                          {loc.assignment.status === "legacy" ? (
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
                        </td>
                        <td>
                          <div className={styles.rowActions}>
                            <button
                              type="button"
                              className={styles.btnGhost}
                              disabled={loading}
                              onClick={() =>
                                setPendingConfirm({
                                  title: "Rimuovere la piantina?",
                                  message: `Stai per rimuovere «${loc.assignment.layoutName ?? "la piantina"}» dalla sede «${loc.name}». L'azione è definitiva.`,
                                  confirmLabel: "Rimuovi",
                                  tone: "danger",
                                  onConfirm: () => {
                                    setPendingConfirm(null);
                                    void unassign(loc.id);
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
            Nuova assegnazione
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

          {selectedLocationId && currentLocationAssignment && (
            <p
              className={styles.pageDesc}
              style={{ marginTop: "var(--space-2)", fontSize: 13 }}
            >
              {currentLocationAssignment.assignment.status === "assigned"
                ? `Assegnata: ${currentLocationAssignment.assignment.layoutName ?? "—"}`
                : currentLocationAssignment.assignment.status === "legacy"
                  ? `Piantina presente (legacy): ${currentLocationAssignment.assignment.layoutName ?? "—"}`
                  : "Nessuna piantina assegnata"}
            </p>
          )}

          {/* Piantina selector */}
          <div className={styles.field} style={{ marginTop: "var(--space-4)", maxWidth: 420 }}>
            <label className={styles.fieldLabel} htmlFor="layoutSelect">
              Piantina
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

          {/* Azioni */}
          <div style={{ display: "flex", gap: "var(--space-2)", marginTop: "var(--space-4)" }}>
            <button
              type="button"
              className={styles.btnApprove}
              disabled={
                loading ||
                !selectedLocationId ||
                !assignLayoutId ||
                !hasLayouts ||
                // Blocca se la sede ha già una piantina: prima va rimossa.
                (currentLocationAssignment?.assignment.status === "assigned" ||
                  currentLocationAssignment?.assignment.status === "legacy")
              }
              title={
                currentLocationAssignment?.assignment.status === "assigned" ||
                currentLocationAssignment?.assignment.status === "legacy"
                  ? "La sede ha già una piantina assegnata. Rimuovila prima per assegnarne un'altra."
                  : undefined
              }
              onClick={() => requestAssign()}
            >
              Assegna
            </button>
            <button
              type="button"
              className={styles.btnGhost}
              disabled={
                loading ||
                !selectedLocationId ||
                !currentLocationAssignment ||
                currentLocationAssignment.assignment.status === "not_assigned"
              }
              onClick={() => {
                const name = currentLocationAssignment?.assignment.layoutName ?? "la piantina";
                const locName = currentLocationAssignment?.name ?? "questa sede";
                setPendingConfirm({
                  title: "Rimuovere la piantina?",
                  message: `Stai per rimuovere «${name}» dalla sede «${locName}». L'azione è definitiva.`,
                  confirmLabel: "Rimuovi",
                  tone: "danger",
                  onConfirm: () => {
                    setPendingConfirm(null);
                    void unassign();
                  },
                });
              }}
            >
              Rimuovi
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
