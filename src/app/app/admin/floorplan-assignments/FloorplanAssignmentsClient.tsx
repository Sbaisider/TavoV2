"use client";

import { useCallback, useEffect, useState } from "react";
import styles from "../admin.module.css";

type Club = { id: string; slug: string; name: string };
type SelectedClubSnapshot = {
  club: Club;
  locations: Array<{
    id: string;
    name: string;
    assignment: {
      status: "assigned" | "not_assigned";
      layoutId: string | null;
      layoutName: string | null;
      sourceLayoutUpdatedAt: string | null;
      materializedFloorplanId: string | null;
    };
  }>;
  layouts: Array<{ id: string; name: string }>;
};

type ApiData = {
  clubs: Club[];
  selectedClub: SelectedClubSnapshot | null;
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

  const assign = async () => {
    if (!selectedClubSlug || !selectedLocationId || !assignLayoutId) {
      setError("Seleziona discoteca, sede e layout globale.");
      return;
    }
    setLoading(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch("/api/admin/floorplan-assignments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          clubSlug: selectedClubSlug,
          locationId: selectedLocationId,
          layoutId: assignLayoutId,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        data?: { layoutName?: string; locationName?: string; clubName?: string };
        error?: { message?: string };
      };
      if (!res.ok || !data?.ok) {
        setError(data?.error?.message ?? "Assegnazione non riuscita");
        return;
      }
      const d = data.data;
      if (d?.layoutName && d?.locationName && d?.clubName) {
        setSuccess(
          `Layout '${d.layoutName}' assegnato alla sede '${d.locationName}' della discoteca '${d.clubName}'.`
        );
      } else {
        setError("Risposta incompleta dal server.");
      }
      await loadAssignments(selectedClubSlug);
    } finally {
      setLoading(false);
    }
  };

  const unassign = async () => {
    if (!selectedClubSlug || !selectedLocationId) return;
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
          locationId: selectedLocationId,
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
        setSuccess(`Layout rimosso dalla sede '${d.locationName}' della discoteca '${d.clubName}'.`);
      } else {
        setError("Risposta incompleta dal server.");
      }
      await loadAssignments(selectedClubSlug);
    } finally {
      setLoading(false);
    }
  };

  const currentLocationAssignment = selectedClub?.locations.find((l) => l.id === selectedLocationId);
  const hasLayouts = (selectedClub?.layouts.length ?? 0) > 0;

  return (
    <div className={styles.sectionStack}>
      <section className={styles.dashboardCard}>
        <div className={styles.dashboardCardTitle}>Assegnazione a sede</div>
        <p className={styles.dashboardCardDesc}>
          Scegli discoteca e sede, poi un layout dalla libreria globale (stesso elenco per tutte le sedi). Assign
          aggiorna la piantina operativa sulla sede; Unassign disattiva assegnazione e piantina attiva.
        </p>

        <div
          style={{
            display: "flex",
            gap: "var(--space-3)",
            alignItems: "flex-end",
            flexWrap: "wrap",
            marginTop: "var(--space-4)",
          }}
        >
          <div className={styles.field} style={{ minWidth: 220 }}>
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
                  {club.name} ({club.slug})
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            className="btn primary"
            disabled={loading || !selectedClubSlug.trim()}
            onClick={handleLoadClub}
          >
            {loading ? "Caricamento…" : "Carica sedi e layout"}
          </button>
        </div>

        {initialFetchDone && clubs.length === 0 && !loading && (
          <p className={styles.pageDesc} style={{ marginTop: "var(--space-4)" }}>
            Nessuna discoteca nel sistema.
          </p>
        )}

        {selectedClub && (
          <div style={{ marginTop: "var(--space-6)" }}>
            <p className={styles.pageDesc}>
              <strong>{selectedClub.club.name}</strong> · Tenant ID{" "}
              <code style={{ fontSize: 12 }}>{selectedClub.club.id}</code>
            </p>

            <div
              className={styles.field}
              style={{ marginTop: "var(--space-4)", maxWidth: 360 }}
            >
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
              <p className={styles.pageDesc} style={{ marginTop: "var(--space-2)" }}>
                Stato:{" "}
                {currentLocationAssignment.assignment.status === "assigned"
                  ? `Assegnato — ${currentLocationAssignment.assignment.layoutName ?? currentLocationAssignment.assignment.layoutId}`
                  : "Nessun layout assegnato"}
                {currentLocationAssignment.assignment.materializedFloorplanId
                  ? ` · Snapshot ${currentLocationAssignment.assignment.materializedFloorplanId}`
                  : ""}
              </p>
            )}

            <div
              className={styles.field}
              style={{ marginTop: "var(--space-4)", maxWidth: 420 }}
            >
              <label className={styles.fieldLabel} htmlFor="layoutSelect">
                Layout globale
              </label>
              {!hasLayouts ? (
                <p className={styles.pageDesc}>
                  Nessun layout in libreria: usa il pulsante <strong>Crea layout</strong> in alto.
                </p>
              ) : (
                <select
                  id="layoutSelect"
                  className={styles.fieldInput}
                  value={assignLayoutId}
                  onChange={(e) => setAssignLayoutId(e.target.value)}
                >
                  <option value="">Seleziona layout…</option>
                  {selectedClub.layouts.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div style={{ display: "flex", gap: "var(--space-2)", marginTop: "var(--space-4)" }}>
              <button
                type="button"
                className="btn primary"
                disabled={
                  loading ||
                  !selectedLocationId ||
                  !assignLayoutId ||
                  !hasLayouts
                }
                onClick={() => void assign()}
              >
                Assign
              </button>
              <button
                type="button"
                className="btn"
                disabled={
                  loading ||
                  !selectedLocationId ||
                  currentLocationAssignment?.assignment.status !== "assigned"
                }
                onClick={() => void unassign()}
              >
                Unassign
              </button>
            </div>
          </div>
        )}

        {error && (
          <p className={styles.pageDesc} style={{ color: "var(--error, #f87171)", marginTop: "var(--space-4)" }} role="alert">
            {error}
          </p>
        )}
        {success && (
          <p
            className={styles.pageDesc}
            style={{
              marginTop: "var(--space-4)",
              color: "var(--success, #34d399)",
              padding: "var(--space-3)",
              border: "1px solid var(--success, #34d399)",
              borderRadius: 8,
              background: "color-mix(in srgb, var(--success, #34d399) 12%, transparent)",
            }}
            role="status"
          >
            {success}
          </p>
        )}
      </section>
    </div>
  );
}
