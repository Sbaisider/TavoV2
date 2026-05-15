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
      setError("Seleziona discoteca, sede e piantina.");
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
        setSuccess(`«${d.layoutName}» assegnata a «${d.locationName}» (${d.clubName})`);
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
        setSuccess(`Piantina rimossa da «${d.locationName}» (${d.clubName})`);
      }
      await loadAssignments(selectedClubSlug);
    } finally {
      setLoading(false);
    }
  };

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
              disabled={loading || !selectedLocationId || !assignLayoutId || !hasLayouts}
              onClick={() => void assign()}
            >
              Assegna
            </button>
            <button
              type="button"
              className={styles.btnGhost}
              disabled={
                loading ||
                !selectedLocationId ||
                currentLocationAssignment?.assignment.status !== "assigned"
              }
              onClick={() => void unassign()}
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
    </div>
  );
}
