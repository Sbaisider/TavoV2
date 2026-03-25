"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import styles from "../admin.module.css";

const ADMIN_TEMPLATES_PATH = "/app/admin/floorplan-templates";

type Club = { id: string; slug: string; name: string };
type SelectedClubSnapshot = {
  club: Club;
  locations: Array<{
    id: string;
    name: string;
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

function NoLayoutsBadge() {
  return (
    <span
      style={{
        display: "inline-block",
        fontSize: 11,
        fontWeight: 600,
        textTransform: "uppercase",
        letterSpacing: "0.04em",
        padding: "5px 10px",
        borderRadius: 6,
        border: "1px solid var(--line)",
        color: "var(--muted)",
        background: "rgba(255, 255, 255, 0.04)",
      }}
    >
      Nessun layout creato
    </span>
  );
}

export function FloorplanAssignmentsClient() {
  const [clubs, setClubs] = useState<Club[]>([]);
  const [selectedClubSlug, setSelectedClubSlug] = useState("");
  const [selectedClub, setSelectedClub] = useState<SelectedClubSnapshot | null>(null);
  const [layoutByLocation, setLayoutByLocation] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [initialFetchDone, setInitialFetchDone] = useState(false);

  const loadData = async (clubSlug?: string) => {
    setLoading(true);
    setError(null);
    try {
      const url = clubSlug?.trim()
        ? `/api/admin/floorplans/assignments?clubSlug=${encodeURIComponent(clubSlug)}`
        : "/api/admin/floorplans/assignments";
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
        const payload = data.data;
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
      }
    } finally {
      setLoading(false);
      setInitialFetchDone(true);
    }
  };

  useEffect(() => {
    void loadData();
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
      setError("Seleziona un layout dall’elenco prima di assegnare.");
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
      const data = (await res.json()) as {
        ok?: boolean;
        data?: {
          layoutName?: string;
          locationName?: string;
          clubName?: string;
        };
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
        setError("Risposta incompleta dal server. Controlla lo stato e riprova.");
      }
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
        setError("Risposta incompleta dal server. Controlla lo stato e riprova.");
      }
      await loadData(selectedClubSlug);
    } finally {
      setLoading(false);
    }
  };

  const layoutsJsonHref = selectedClub
    ? `/app/admin/floorplans?tenantId=${encodeURIComponent(selectedClub.club.id)}`
    : "/app/admin/floorplans";

  return (
    <div className={styles.sectionStack}>
      <div className={styles.dashboardCard} style={{ marginTop: 0 }}>
        <div className={styles.dashboardCardTitle}>Flusso rapido</div>
        <ol
          style={{
            margin: 0,
            paddingLeft: "1.25rem",
            color: "var(--text)",
            fontSize: 14,
            lineHeight: 1.65,
          }}
        >
          <li>Scegli la discoteca e premi <strong>Carica sedi e layout</strong>.</li>
          <li>Qui vedi solo layout <strong>già creati</strong> per quel tenant: se una sede non ne ha, lo stato è normale, non un errore.</li>
          <li>Per creare una nuova piantina operativa su una sede usa i link sotto nello stato &quot;Nessun layout creato&quot;, oppure altri strumenti admin (es. API) già previsti dal progetto.</li>
        </ol>
      </div>

      <div style={{ display: "flex", gap: "var(--space-3)", alignItems: "center", flexWrap: "wrap" }}>
        <select
          className={styles.fieldInput}
          value={selectedClubSlug}
          onChange={(e) => {
            setSelectedClubSlug(e.target.value);
            setSuccess(null);
            setSelectedClub(null);
          }}
          aria-label="Seleziona discoteca"
          style={{ maxWidth: 360 }}
        >
          <option value="">Seleziona discoteca…</option>
          {clubs.map((club) => (
            <option key={club.id} value={club.slug}>
              {club.name} ({club.slug})
            </option>
          ))}
        </select>
        <button
          type="button"
          className="btn primary"
          disabled={loading || !selectedClubSlug.trim()}
          onClick={() => {
            setSuccess(null);
            void loadData(selectedClubSlug);
          }}
        >
          {loading ? "Caricamento…" : "Carica sedi e layout"}
        </button>
      </div>

      {initialFetchDone && clubs.length === 0 && !loading && (
        <p className={styles.pageDesc} role="status">
          Non risultano discoteche nel sistema. Crea prima un club (es. da affiliazione), poi torna qui.
        </p>
      )}

      {initialFetchDone && clubs.length > 0 && !selectedClubSlug.trim() && (
        <p className={styles.pageDesc} style={{ marginTop: "var(--space-4)" }}>
          Scegli una discoteca dall&apos;elenco e carica i dati: finché non lo fai, la tabella sotto non
          viene mostrata.
        </p>
      )}

      {initialFetchDone && selectedClubSlug.trim() && !selectedClub && !loading && !error && (
        <p className={styles.pageDesc} style={{ marginTop: "var(--space-4)" }}>
          Premi <strong>Carica sedi e layout</strong> per caricare sedi e layout della discoteca selezionata.
        </p>
      )}

      {error && (
        <p className={styles.pageDesc} style={{ color: "var(--error, #f87171)" }} role="alert">
          {error}
        </p>
      )}
      {success && (
        <p
          className={styles.pageDesc}
          style={{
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

      {selectedClub && (
        <div className={styles.dashboardCard} style={{ marginTop: "var(--space-6)" }}>
          <div className={styles.dashboardCardTitle}>Dati discoteca</div>
          <div className={styles.dashboardCardValue} style={{ fontSize: "1.25rem" }}>
            {selectedClub.club.name}
          </div>
          <p className={styles.dashboardCardDesc}>
            Slug: <code style={{ fontSize: 12 }}>{selectedClub.club.slug}</code>
            {" · "}
            Tenant ID: <code style={{ fontSize: 12 }}>{selectedClub.club.id}</code>
          </p>
          <p className={styles.dashboardCardDesc} style={{ marginTop: "var(--space-2)" }}>
            Usa questi riferimenti negli altri strumenti admin se ti servono per creare o pubblicare
            layout prima di attivarli qui.
          </p>
        </div>
      )}

      {selectedClub && selectedClub.locations.length === 0 && (
        <p className={styles.pageDesc}>Questa discoteca non ha sedi configurate.</p>
      )}

      {selectedClub && selectedClub.locations.length > 0 && (
        <div className={styles.tableWrap} style={{ marginTop: "var(--space-4)" }}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Discoteca</th>
                <th>Slug</th>
                <th>Sede</th>
                <th>Location ID</th>
                <th>Stato assegnazione</th>
                <th>Layout assegnato</th>
                <th>Layout disponibili</th>
                <th>Azioni</th>
              </tr>
            </thead>
            <tbody>
              {selectedClub.locations.map((location) => {
                const layouts = layoutsByLocation[location.id] ?? [];
                const selectedId = layoutByLocation[location.id] ?? "";
                const needsPick = layouts.length > 0 && !selectedId;
                return (
                  <tr key={location.id}>
                    <td>{selectedClub.club.name}</td>
                    <td>
                      <code style={{ fontSize: 12 }}>{selectedClub.club.slug}</code>
                    </td>
                    <td>{location.name}</td>
                    <td>
                      <code style={{ fontSize: 12 }}>{location.id}</code>
                    </td>
                    <td>{location.assignment.status === "assigned" ? "Assegnato" : "Non assegnato"}</td>
                    <td>
                      {location.assignment.layoutName ? (
                        <>
                          {location.assignment.layoutName}
                          {location.assignment.layoutId ? (
                            <code style={{ display: "block", fontSize: 11, marginTop: 4 }}>
                              {location.assignment.layoutId}
                            </code>
                          ) : null}
                        </>
                      ) : (
                        <span className={styles.pageDesc}>Nessun layout assegnato</span>
                      )}
                    </td>
                    <td>
                      {layouts.length === 0 ? (
                        <div
                          style={{
                            padding: "var(--space-3)",
                            borderRadius: 8,
                            border: "1px dashed var(--line)",
                            background: "rgba(255, 255, 255, 0.02)",
                            maxWidth: 320,
                          }}
                        >
                          <div style={{ marginBottom: "var(--space-2)" }}>
                            <NoLayoutsBadge />
                          </div>
                          <p className={styles.pageDesc} style={{ margin: 0, color: "var(--text)" }}>
                            Per questa sede non esiste ancora alcun layout assegnabile.
                          </p>
                          <p className={styles.pageDesc} style={{ marginTop: "var(--space-2)", marginBottom: "var(--space-3)" }}>
                            Crea una piantina operativa per questa sede (es. assegnando un template al
                            club), poi torna qui per attivarla se necessario.
                          </p>
                          <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)", alignItems: "flex-start" }}>
                            <Link href={ADMIN_TEMPLATES_PATH} className="btn small primary">
                              Crea da template
                            </Link>
                            <Link href={layoutsJsonHref} className="btn small">
                              Layout JSON (tenant)
                            </Link>
                          </div>
                        </div>
                      ) : (
                        <div>
                          <select
                            className={styles.fieldInput}
                            aria-label={`Layout per sede ${location.name}`}
                            value={selectedId}
                            onChange={(e) =>
                              setLayoutByLocation((prev) => ({ ...prev, [location.id]: e.target.value }))
                            }
                          >
                            <option value="">Seleziona layout…</option>
                            {layouts.map((layout) => (
                              <option key={layout.id} value={layout.id}>
                                {layout.name}
                                {layout.isActive ? " (attivo)" : ""}
                              </option>
                            ))}
                          </select>
                          {selectedId ? (
                            <span
                              className={styles.pageDesc}
                              style={{ display: "block", fontSize: 12, marginTop: 6 }}
                            >
                              Selezionato: <code style={{ fontSize: 11 }}>{selectedId}</code>
                            </span>
                          ) : null}
                          {needsPick ? (
                            <span
                              className={styles.pageDesc}
                              style={{
                                display: "block",
                                fontSize: 12,
                                marginTop: 6,
                                color: "var(--warning, #fbbf24)",
                              }}
                            >
                              Seleziona un layout dall’elenco per abilitare Assign.
                            </span>
                          ) : null}
                        </div>
                      )}
                    </td>
                    <td style={{ verticalAlign: "top" }}>
                      <div style={{ display: "flex", gap: "var(--space-2)", flexWrap: "wrap" }}>
                        <button
                          type="button"
                          className="btn small primary"
                          disabled={loading || layouts.length === 0 || !selectedId}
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
                      </div>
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
