"use client";

import { useEffect, useMemo, useState } from "react";
import styles from "../admin.module.css";

type Club = { id: string; slug: string; name: string };
type SelectedClubSnapshot = {
  club: Club;
  locations: Array<{
    id: string;
    name: string;
    assignedLayoutId: string | null;
    materializedOperationalTableCount: number;
    linkedToActiveFloorplanTableCount: number;
    openEventActiveOnThisLocation: boolean;
    openEventId: string | null;
    openEventName: string | null;
    assignment: { status: "assigned" | "not_assigned"; layoutId: string | null; layoutName: string | null };
  }>;
  layouts: Array<{
    id: string;
    name: string;
    locationId: string;
    locationName: string | null;
    isActive: boolean;
  }>;
};

type ApiData = {
  clubs: Club[];
  selectedClub: SelectedClubSnapshot | null;
};

export function FloorplanAssignmentsClient() {
  const [clubs, setClubs] = useState<Club[]>([]);
  const [selectedClubSlug, setSelectedClubSlug] = useState("");
  const [selectedClub, setSelectedClub] = useState<SelectedClubSnapshot | null>(null);
  const [layoutByLocation, setLayoutByLocation] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadData = async (clubSlug?: string) => {
    setLoading(true);
    setError(null);
    setSuccess(null);
    try {
      const url = clubSlug?.trim()
        ? `/api/admin/floorplans/assignments?clubSlug=${encodeURIComponent(clubSlug)}`
        : "/api/admin/floorplans/assignments";
      const res = await fetch(url, { credentials: "same-origin", cache: "no-store" });
      const data = await res.json();
      if (data?.ok && data?.data) {
        const payload = data.data as ApiData;
        setClubs(payload.clubs ?? []);
        setSelectedClub(payload.selectedClub ?? null);
        if (payload.selectedClub) {
          const defaults: Record<string, string> = {};
          for (const loc of payload.selectedClub.locations) {
            defaults[loc.id] = loc.assignment.layoutId ?? "";
          }
          setLayoutByLocation(defaults);
        } else {
          setLayoutByLocation({});
        }
      } else {
        setError(data?.error?.message ?? "Errore caricamento assegnazioni");
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const layoutsByLocation = useMemo(() => {
    const map: Record<string, SelectedClubSnapshot["layouts"]> = {};
    if (!selectedClub) return map;
    for (const layout of selectedClub.layouts) {
      if (!map[layout.locationId]) map[layout.locationId] = [];
      map[layout.locationId].push(layout);
    }
    return map;
  }, [selectedClub]);

  const assign = async (locationId: string) => {
    const layoutId = layoutByLocation[locationId] || "";
    if (!selectedClubSlug || !layoutId) {
      setError("Seleziona club e layout prima di assegnare.");
      return;
    }
    setLoading(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch("/api/admin/floorplans/assignments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          clubSlug: selectedClubSlug,
          locationId,
          layoutId,
        }),
      });
      const data = await res.json();
      if (!data?.ok) {
        setError(data?.error?.message ?? "Assegnazione non riuscita");
        return;
      }
      const materializedTables =
        typeof data?.data?.materializedTablesCount === "number"
          ? data.data.materializedTablesCount
          : null;
      setSuccess(
        materializedTables === null
          ? "Assegnazione aggiornata con successo."
          : `Assegnazione aggiornata con successo. Tavoli materializzati: ${materializedTables}.`
      );
      await loadData(selectedClubSlug);
    } finally {
      setLoading(false);
    }
  };

  const unassign = async (locationId: string) => {
    if (!selectedClubSlug) return;
    setLoading(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch("/api/admin/floorplans/assignments", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          clubSlug: selectedClubSlug,
          locationId,
        }),
      });
      const data = await res.json();
      if (!data?.ok) {
        setError(data?.error?.message ?? "Disassegnazione non riuscita");
        return;
      }
      const removedTables =
        typeof data?.data?.removedTablesCount === "number" ? data.data.removedTablesCount : null;
      const stale = data?.data?.liveStalePurge;
      const staleOrphan =
        typeof stale?.deletedOrphanVenueReferences === "number" ? stale.deletedOrphanVenueReferences : null;
      const staleDrift =
        typeof stale?.deletedLocationDrift === "number" ? stale.deletedLocationDrift : null;
      setSuccess(
        removedTables === null
          ? "Layout disassegnato con successo."
          : `Layout disassegnato. Tavoli rimossi: ${removedTables}. Pulizia live: ${staleOrphan ?? 0} orfani, ${
              staleDrift ?? 0
            } drift.`
      );
      await loadData(selectedClubSlug);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={styles.sectionStack}>
      <div style={{ display: "flex", gap: "var(--space-3)", alignItems: "center", flexWrap: "wrap" }}>
        <select
          className={styles.fieldInput}
          value={selectedClubSlug}
          onChange={(e) => setSelectedClubSlug(e.target.value)}
          style={{ maxWidth: 320 }}
        >
          <option value="">Seleziona club…</option>
          {clubs.map((club) => (
            <option key={club.id} value={club.slug}>
              {club.name} ({club.slug})
            </option>
          ))}
        </select>
        <button
          type="button"
          className="btn primary"
          disabled={loading}
          onClick={() => loadData(selectedClubSlug)}
        >
          {loading ? "Caricamento…" : "Carica sedi e assegnazioni"}
        </button>
      </div>

      {error && (
        <p className={styles.pageDesc} style={{ color: "var(--error, #f87171)" }}>
          {error}
        </p>
      )}
      {success && (
        <p className={styles.pageDesc} style={{ color: "var(--success, #34d399)" }}>
          {success}
        </p>
      )}

      {selectedClub && selectedClub.locations.length === 0 && (
        <p className={styles.pageDesc}>Questo club non ha sedi/location configurate.</p>
      )}

      {selectedClub && selectedClub.locations.length > 0 && (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Sede</th>
                <th>Location ID</th>
                <th>Stato assegnazione</th>
                <th>assignedLayoutId</th>
                <th>Tavoli operativi</th>
                <th>Tavoli collegati alla piantina attiva</th>
                <th>Serata aperta (sede)</th>
                <th>Layout attuale</th>
                <th>Layout disponibili</th>
                <th>Azioni</th>
              </tr>
            </thead>
            <tbody>
              {selectedClub.locations.map((location) => {
                const layouts = layoutsByLocation[location.id] ?? [];
                return (
                  <tr key={location.id}>
                    <td>{location.name}</td>
                    <td>{location.id}</td>
                    <td>{location.assignment.status === "assigned" ? "Assegnata" : "Non assegnata"}</td>
                    <td>
                      <code style={{ fontSize: 12 }}>{location.assignedLayoutId ?? "—"}</code>
                    </td>
                    <td>{location.materializedOperationalTableCount}</td>
                    <td>
                      {location.linkedToActiveFloorplanTableCount}
                      <span className={styles.pageDesc} style={{ display: "block", fontSize: 12, marginTop: 4 }}>
                        collegati
                      </span>
                    </td>
                    <td>
                      {location.openEventActiveOnThisLocation ? (
                        <span title={location.openEventId ?? undefined}>
                          Sì — {location.openEventName ?? "?"}
                          {location.openEventId ? (
                            <code style={{ display: "block", fontSize: 11, marginTop: 4 }}>
                              {location.openEventId}
                            </code>
                          ) : null}
                        </span>
                      ) : (
                        <span className={styles.pageDesc}>No</span>
                      )}
                    </td>
                    <td>
                      {location.assignment.layoutName
                        ? `${location.assignment.layoutName} (${location.assignment.layoutId})`
                        : "Nessun layout assegnato"}
                    </td>
                    <td>
                      {layouts.length === 0 ? (
                        <span className={styles.pageDesc}>Nessun layout per questa sede</span>
                      ) : (
                        <select
                          className={styles.fieldInput}
                          value={layoutByLocation[location.id] ?? ""}
                          onChange={(e) =>
                            setLayoutByLocation((prev) => ({ ...prev, [location.id]: e.target.value }))
                          }
                        >
                          <option value="">Seleziona layout…</option>
                          {layouts.map((layout) => (
                            <option key={layout.id} value={layout.id}>
                              {layout.name} ({layout.id}) {layout.isActive ? "• attivo" : ""}
                            </option>
                          ))}
                        </select>
                      )}
                    </td>
                    <td style={{ display: "flex", gap: "var(--space-2)", flexWrap: "wrap" }}>
                      <button
                        type="button"
                        className="btn small"
                        disabled={loading || layouts.length === 0 || !(layoutByLocation[location.id] ?? "")}
                        onClick={() => assign(location.id)}
                      >
                        Assign
                      </button>
                      <button
                        type="button"
                        className="btn small"
                        disabled={loading || location.assignment.status !== "assigned"}
                        onClick={() => unassign(location.id)}
                      >
                        Unassign
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
