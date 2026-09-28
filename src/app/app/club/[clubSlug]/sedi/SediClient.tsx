"use client";

import { useState, useEffect } from "react";
import styles from "@/modules/club/ui/club.module.css";

type LocationRow = {
  id: string;
  name: string;
  slug: string;
  kind?: string | null;
  isActive: boolean;
};

type LocationZoneRow = {
  id: string;
  name: string;
  sortOrder: number;
};

type FloorplanRow = {
  id: string;
  locationId: string;
  name: string;
  version: string;
  width: number;
  height: number;
  isActive: boolean;
};

type FloorplanObjectRow = {
  id: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  label?: string | null;
};

type Props = {
  clubSlug: string;
  tenantId: string;
  initialLocations: LocationRow[];
  canManage: boolean;
};

export function SediClient({ clubSlug, tenantId, initialLocations, canManage }: Props) {
  const [locations, setLocations] = useState<LocationRow[]>(initialLocations);
  const [showLocationForm, setShowLocationForm] = useState(false);
  const [locationName, setLocationName] = useState("");
  const [locationError, setLocationError] = useState<string | null>(null);
  const [locationLoading, setLocationLoading] = useState(false);

  const [selectedLocationId, setSelectedLocationId] = useState<string | null>(null);
  const [floorplans, setFloorplans] = useState<FloorplanRow[]>([]);
  const [floorplansLoading, setFloorplansLoading] = useState(false);
  const [showFloorplanForm, setShowFloorplanForm] = useState(false);
  const [floorplanName, setFloorplanName] = useState("");
  const [floorplanWidth, setFloorplanWidth] = useState(800);
  const [floorplanHeight, setFloorplanHeight] = useState(600);
  const [floorplanError, setFloorplanError] = useState<string | null>(null);
  const [floorplanLoading, setFloorplanLoading] = useState(false);

  const [selectedFloorplanId, setSelectedFloorplanId] = useState<string | null>(null);
  const [objects, setObjects] = useState<FloorplanObjectRow[]>([]);
  const [objectsLoading, setObjectsLoading] = useState(false);
  const [showObjectForm, setShowObjectForm] = useState(false);
  const [objType, setObjType] = useState("table");
  const [objX, setObjX] = useState(100);
  const [objY, setObjY] = useState(100);
  const [objW, setObjW] = useState(80);
  const [objH, setObjH] = useState(80);
  const [objectsSaveLoading, setObjectsSaveLoading] = useState(false);
  const [objectsError, setObjectsError] = useState<string | null>(null);

  const [fpRequests, setFpRequests] = useState<{ id: string; status: string; createdAt: string; locationId: string | null; noteFromUser: string | null }[]>([]);
  const [showRequestForm, setShowRequestForm] = useState(false);
  const [requestLocationId, setRequestLocationId] = useState("");
  const [requestNote, setRequestNote] = useState("");
  const [requestLoading, setRequestLoading] = useState(false);
  const [requestError, setRequestError] = useState<string | null>(null);

  const [locationZones, setLocationZones] = useState<LocationZoneRow[]>([]);
  const [zonesLoading, setZonesLoading] = useState(false);
  const [showZoneForm, setShowZoneForm] = useState(false);
  const [newZoneName, setNewZoneName] = useState("");
  const [zoneMgmtError, setZoneMgmtError] = useState<string | null>(null);
  const [zoneSaving, setZoneSaving] = useState(false);
  const [editingZoneId, setEditingZoneId] = useState<string | null>(null);
  const [editZoneName, setEditZoneName] = useState("");

  useEffect(() => {
    setLocations(initialLocations);
  }, [initialLocations]);

  useEffect(() => {
    fetch(`/api/club/${encodeURIComponent(clubSlug)}/floorplan-requests`, { credentials: "same-origin" })
      .then((r) => r.json())
      .then((d) => { if (d?.ok && Array.isArray(d.data)) setFpRequests(d.data); });
  }, [clubSlug]);

  useEffect(() => {
    if (!selectedLocationId) {
      setFloorplans([]);
      setSelectedFloorplanId(null);
      return;
    }
    setFloorplansLoading(true);
    fetch(`/api/floorplans?locationId=${encodeURIComponent(selectedLocationId)}`, { credentials: "same-origin" })
      .then((res) => res.json())
      .then((data) => {
        if (data?.ok && Array.isArray(data.data)) setFloorplans(data.data);
        else setFloorplans([]);
      })
      .finally(() => setFloorplansLoading(false));
  }, [selectedLocationId]);

  useEffect(() => {
    if (!selectedLocationId) {
      setLocationZones([]);
      setShowZoneForm(false);
      setNewZoneName("");
      setZoneMgmtError(null);
      setEditingZoneId(null);
      setEditZoneName("");
      setZonesLoading(false);
      return;
    }
    setZonesLoading(true);
    setZoneMgmtError(null);
    fetch(`/api/locations/${encodeURIComponent(selectedLocationId)}/zones`, { credentials: "same-origin" })
      .then((res) => res.json())
      .then((data) => {
        if (data?.ok && Array.isArray(data.data?.zones)) setLocationZones(data.data.zones);
        else setLocationZones([]);
      })
      .finally(() => setZonesLoading(false));
  }, [selectedLocationId]);

  useEffect(() => {
    if (!selectedFloorplanId) {
      setObjects([]);
      return;
    }
    setObjectsLoading(true);
    fetch(`/api/floorplans/${selectedFloorplanId}/objects`, { credentials: "same-origin" })
      .then((res) => res.json())
      .then((data) => {
        if (data?.ok && Array.isArray(data.data)) setObjects(data.data);
        else setObjects([]);
      })
      .finally(() => setObjectsLoading(false));
  }, [selectedFloorplanId]);

  async function refetchLocations() {
    const res = await fetch(`/api/locations?tenantId=${encodeURIComponent(tenantId)}`, { credentials: "same-origin" });
    const data = await res.json();
    if (data?.ok && Array.isArray(data.data)) setLocations(data.data);
  }

  function setZoneErrorFromApi(data: { ok?: boolean; error?: string | { code?: string; message?: string } }) {
    const err = data?.error;
    if (typeof err === "object" && err?.message) {
      setZoneMgmtError(err.message);
      return;
    }
    if (typeof err === "string") {
      setZoneMgmtError(err);
      return;
    }
    setZoneMgmtError("Errore");
  }

  async function refetchZonesForSelectedLocation() {
    if (!selectedLocationId) return;
    const res = await fetch(`/api/locations/${encodeURIComponent(selectedLocationId)}/zones`, {
      credentials: "same-origin",
    });
    const data = await res.json();
    if (data?.ok && Array.isArray(data.data?.zones)) setLocationZones(data.data.zones);
  }

  async function handleCreateZone(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedLocationId || !newZoneName.trim()) return;
    setZoneMgmtError(null);
    setZoneSaving(true);
    try {
      const res = await fetch(`/api/locations/${encodeURIComponent(selectedLocationId)}/zones`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newZoneName.trim() }),
        credentials: "same-origin",
      });
      const data = await res.json();
      if (data?.ok) {
        setNewZoneName("");
        setShowZoneForm(false);
        await refetchZonesForSelectedLocation();
        return;
      }
      setZoneErrorFromApi(data);
    } finally {
      setZoneSaving(false);
    }
  }

  async function handleRenameZone(e: React.FormEvent, zoneId: string) {
    e.preventDefault();
    if (!selectedLocationId || !editZoneName.trim()) return;
    setZoneMgmtError(null);
    setZoneSaving(true);
    try {
      const res = await fetch(
        `/api/locations/${encodeURIComponent(selectedLocationId)}/zones/${encodeURIComponent(zoneId)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: editZoneName.trim() }),
          credentials: "same-origin",
        }
      );
      const data = await res.json();
      if (data?.ok) {
        setEditingZoneId(null);
        setEditZoneName("");
        await refetchZonesForSelectedLocation();
        return;
      }
      setZoneErrorFromApi(data);
    } finally {
      setZoneSaving(false);
    }
  }

  async function handleDeleteZone(zoneId: string) {
    if (!selectedLocationId) return;
    if (!window.confirm("Eliminare questa zona? Le prenotazioni esistenti mantengono il testo salvato.")) return;
    setZoneMgmtError(null);
    setZoneSaving(true);
    try {
      const res = await fetch(
        `/api/locations/${encodeURIComponent(selectedLocationId)}/zones/${encodeURIComponent(zoneId)}`,
        { method: "DELETE", credentials: "same-origin" }
      );
      const data = await res.json();
      if (data?.ok) {
        if (editingZoneId === zoneId) {
          setEditingZoneId(null);
          setEditZoneName("");
        }
        await refetchZonesForSelectedLocation();
        return;
      }
      setZoneErrorFromApi(data);
    } finally {
      setZoneSaving(false);
    }
  }

  async function handleCreateLocation(e: React.FormEvent) {
    e.preventDefault();
    setLocationError(null);
    setLocationLoading(true);
    try {
      const res = await fetch("/api/locations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tenantId, name: locationName.trim() }),
        credentials: "same-origin",
      });
      const data = await res.json();
      if (data.ok) {
        await refetchLocations();
        setLocationName("");
        setShowLocationForm(false);
        return;
      }
      setLocationError(data?.error?.message ?? data?.error ?? "Errore");
    } finally {
      setLocationLoading(false);
    }
  }

  async function handleCreateFloorplan(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedLocationId) return;
    setFloorplanError(null);
    setFloorplanLoading(true);
    try {
      const res = await fetch("/api/floorplans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenantId,
          locationId: selectedLocationId,
          name: floorplanName.trim(),
          version: "1",
          width: floorplanWidth,
          height: floorplanHeight,
        }),
        credentials: "same-origin",
      });
      const data = await res.json();
      if (data.ok) {
        const listRes = await fetch(`/api/floorplans?locationId=${encodeURIComponent(selectedLocationId)}`, {
          credentials: "same-origin",
        });
        const listData = await listRes.json();
        if (listData?.ok && Array.isArray(listData.data)) setFloorplans(listData.data);
        setFloorplanName("");
        setShowFloorplanForm(false);
        return;
      }
      setFloorplanError(data?.error?.message ?? data?.error ?? "Errore");
    } finally {
      setFloorplanLoading(false);
    }
  }

  function addObjectLocal() {
    const newObj: FloorplanObjectRow = {
      id: crypto.randomUUID(),
      type: objType,
      x: objX,
      y: objY,
      width: objW,
      height: objH,
      rotation: 0,
    };
    setObjects((prev) => [...prev, newObj]);
    setShowObjectForm(false);
  }

  async function saveObjects() {
    if (!selectedFloorplanId) return;
    setObjectsError(null);
    setObjectsSaveLoading(true);
    try {
      const payload = objects.map((o) => ({
        id: o.id,
        type: o.type,
        x: o.x,
        y: o.y,
        width: o.width,
        height: o.height,
        rotation: o.rotation ?? 0,
        label: o.label ?? null,
        metaJson: null,
      }));
      const res = await fetch(`/api/floorplans/${selectedFloorplanId}/objects`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        credentials: "same-origin",
      });
      const data = await res.json();
      if (data.ok && Array.isArray(data.data)) {
        setObjects(data.data);
        return;
      }
      setObjectsError(data?.error?.message ?? data?.error ?? "Errore nel salvataggio");
    } finally {
      setObjectsSaveLoading(false);
    }
  }

  return (
    <div className={styles.sectionStack}>
      {/* Locations */}
      <section>
        <h2 className={styles.cardTitle} style={{ marginBottom: "var(--space-3)" }}>
          Sedi
        </h2>
        <ul className={styles.navList} style={{ maxWidth: "28rem" }}>
          {locations.map((loc) => (
            <li key={loc.id} style={{ marginBottom: "var(--space-1)" }}>
              <button
                type="button"
                className={styles.navLink}
                style={{
                  width: "100%",
                  textAlign: "left",
                  border: "none",
                  cursor: "pointer",
                  background: selectedLocationId === loc.id ? "rgba(245, 185, 33, 0.08)" : "transparent",
                  color: selectedLocationId === loc.id ? "var(--accent)" : "var(--muted)",
                }}
                onClick={() => {
                  setSelectedLocationId(loc.id);
                  setSelectedFloorplanId(null);
                }}
              >
                {loc.name}
                {loc.kind ? ` (${loc.kind})` : ""}
              </button>
            </li>
          ))}
        </ul>
        {canManage && (
          <>
            {!showLocationForm ? (
              <button
                type="button"
                className={styles.pageCta}
                style={{ marginTop: "var(--space-3)" }}
                onClick={() => setShowLocationForm(true)}
              >
                <span aria-hidden style={{ fontSize: 16, lineHeight: 1, fontWeight: 700 }}>＋</span>
                <span>Nuova sede</span>
              </button>
            ) : (
              <form onSubmit={handleCreateLocation} className={styles.formStack} style={{ marginTop: "var(--space-3)", maxWidth: "28rem" }}>
                <div className={styles.field}>
                  <label className={styles.fieldLabel} htmlFor="location-name">
                    Nome sede
                  </label>
                  <input
                    id="location-name"
                    type="text"
                    className={styles.fieldInput}
                    value={locationName}
                    onChange={(e) => setLocationName(e.target.value)}
                    placeholder="es. Sala principale"
                    required
                    minLength={2}
                    maxLength={120}
                    autoFocus
                  />
                </div>
                {locationError && (
                  <p style={{ color: "#f8b4b4", fontSize: 13, margin: 0 }}>{locationError}</p>
                )}
                <div style={{ display: "flex", gap: "var(--space-2)" }}>
                  <button type="submit" className={styles.pageCta} disabled={locationLoading}>
                    {locationLoading ? "…" : "Crea sede"}
                  </button>
                  <button
                    type="button"
                    className={styles.btnGhost}
                    onClick={() => {
                      setShowLocationForm(false);
                      setLocationError(null);
                    }}
                  >
                    Annulla
                  </button>
                </div>
              </form>
            )}
          </>
        )}
      </section>

      {selectedLocationId ? (
        <section style={{ marginTop: "var(--space-8)" }}>
          <h2 className={styles.cardTitle} style={{ marginBottom: "var(--space-3)" }}>
            Zone · {locations.find((l) => l.id === selectedLocationId)?.name ?? "Sede"}
          </h2>
          {zonesLoading ? (
            <p className={styles.pageDesc}>Caricamento…</p>
          ) : locationZones.length === 0 ? (
            <p className={styles.pageDesc} style={{ marginBottom: "var(--space-3)" }}>
              Nessuna zona ancora definita.
            </p>
          ) : (
            <ul style={{ listStyle: "none", padding: 0, margin: 0, maxWidth: "32rem" }}>
              {locationZones.map((z) => (
                <li
                  key={z.id}
                  style={{
                    padding: "var(--space-2) var(--space-3)",
                    background: "var(--surface)",
                    borderRadius: "var(--r-m)",
                    marginBottom: "var(--space-2)",
                    fontSize: 14,
                  }}
                >
                  {editingZoneId === z.id ? (
                    <form
                      onSubmit={(e) => handleRenameZone(e, z.id)}
                      className={styles.formStack}
                      style={{ gap: "var(--space-2)" }}
                    >
                      <input
                        type="text"
                        className={styles.fieldInput}
                        value={editZoneName}
                        onChange={(e) => setEditZoneName(e.target.value)}
                        required
                        minLength={1}
                        maxLength={120}
                        autoFocus
                      />
                      <div style={{ display: "flex", gap: "var(--space-2)", flexWrap: "wrap" }}>
                        <button
                          type="submit"
                          className={styles.pageCta}
                          disabled={zoneSaving}
                          style={{ padding: "6px 12px", fontSize: 12.5 }}
                        >
                          Salva
                        </button>
                        <button
                          type="button"
                          className={styles.btnGhost}
                          disabled={zoneSaving}
                          onClick={() => {
                            setEditingZoneId(null);
                            setEditZoneName("");
                            setZoneMgmtError(null);
                          }}
                          style={{ padding: "6px 12px", fontSize: 12.5 }}
                        >
                          Annulla
                        </button>
                      </div>
                    </form>
                  ) : (
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: "var(--space-3)",
                        flexWrap: "wrap",
                      }}
                    >
                      <span style={{ color: "var(--text)" }}>{z.name}</span>
                      {canManage ? (
                        <div style={{ display: "flex", gap: "var(--space-2)" }}>
                          <button
                            type="button"
                            className={styles.btnGhost}
                            disabled={zoneSaving}
                            onClick={() => {
                              setZoneMgmtError(null);
                              setEditingZoneId(z.id);
                              setEditZoneName(z.name);
                            }}
                            style={{ padding: "6px 12px", fontSize: 12.5 }}
                          >
                            Rinomina
                          </button>
                          <button
                            type="button"
                            className={styles.btnGhost}
                            disabled={zoneSaving}
                            onClick={() => void handleDeleteZone(z.id)}
                            style={{ padding: "6px 12px", fontSize: 12.5 }}
                          >
                            Elimina
                          </button>
                        </div>
                      ) : null}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
          {canManage ? (
            !showZoneForm ? (
              <button
                type="button"
                className={styles.pageCta}
                style={{ marginTop: "var(--space-3)" }}
                onClick={() => {
                  setZoneMgmtError(null);
                  setShowZoneForm(true);
                }}
              >
                <span aria-hidden style={{ fontSize: 16, lineHeight: 1, fontWeight: 700 }}>＋</span>
                <span>Nuova zona</span>
              </button>
            ) : (
              <form
                onSubmit={handleCreateZone}
                className={styles.formStack}
                style={{ marginTop: "var(--space-3)", maxWidth: "28rem" }}
              >
                <div className={styles.field}>
                  <label className={styles.fieldLabel} htmlFor="new-zone-name">
                    Nome zona
                  </label>
                  <input
                    id="new-zone-name"
                    type="text"
                    className={styles.fieldInput}
                    value={newZoneName}
                    onChange={(e) => setNewZoneName(e.target.value)}
                    placeholder="es. Privé"
                    required
                    minLength={1}
                    maxLength={120}
                    autoFocus
                  />
                </div>
                {zoneMgmtError ? (
                  <p style={{ color: "#f8b4b4", fontSize: 13, margin: 0 }}>{zoneMgmtError}</p>
                ) : null}
                <div style={{ display: "flex", gap: "var(--space-2)" }}>
                  <button type="submit" className={styles.pageCta} disabled={zoneSaving}>
                    {zoneSaving ? "…" : "Aggiungi"}
                  </button>
                  <button
                    type="button"
                    className={styles.btnGhost}
                    disabled={zoneSaving}
                    onClick={() => {
                      setShowZoneForm(false);
                      setNewZoneName("");
                      setZoneMgmtError(null);
                    }}
                  >
                    Annulla
                  </button>
                </div>
              </form>
            )
          ) : null}
          {canManage && !showZoneForm && zoneMgmtError ? (
            <p style={{ color: "var(--error, #f87171)", fontSize: 14, marginTop: "var(--space-2)" }}>
              {zoneMgmtError}
            </p>
          ) : null}
        </section>
      ) : null}

      {/* Floorplan requests: spostate nella pagina Piantine come modale "Richiedi piantina".
          Bloccato qui per non duplicare l'azione. */}
      {false && canManage && (
        <section style={{ marginTop: "var(--space-8)" }}>
          <h2 className={styles.cardTitle} style={{ marginBottom: "var(--space-3)" }}>
            Richieste piantina
          </h2>
          <p className={styles.pageDesc} style={{ marginBottom: "var(--space-3)" }}>
            Puoi richiedere una piantina al team Tavò. Dopo la revisione potrà essere assegnato un template e verrà creata una piantina per la sede indicata.
          </p>
          {fpRequests.length > 0 && (
            <ul style={{ listStyle: "none", padding: 0, margin: "var(--space-2) 0" }}>
              {fpRequests.map((r) => (
                <li key={r.id} style={{ padding: "var(--space-2) var(--space-3)", background: "var(--surface)", borderRadius: "var(--r-m)", marginBottom: "var(--space-2)", fontSize: 14 }}>
                  {r.status} — {r.locationId ? locations.find((l) => l.id === r.locationId)?.name ?? r.locationId : "Nessuna sede"} — {new Date(r.createdAt).toLocaleDateString()}
                </li>
              ))}
            </ul>
          )}
          {!showRequestForm ? (
            <button type="button" className="btn small" onClick={() => setShowRequestForm(true)}>
              Richiedi piantina
            </button>
          ) : (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setRequestError(null);
                setRequestLoading(true);
                try {
                  const res = await fetch(`/api/club/${encodeURIComponent(clubSlug)}/floorplan-requests`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      locationId: requestLocationId || undefined,
                      noteFromUser: requestNote.trim() || undefined,
                    }),
                    credentials: "same-origin",
                  });
                  const data = await res.json();
                  if (data?.ok) {
                    setFpRequests((prev) => [data.data, ...prev]);
                    setShowRequestForm(false);
                    setRequestLocationId("");
                    setRequestNote("");
                  } else {
                    setRequestError(data?.error?.message ?? data?.error ?? "Errore");
                  }
                } finally {
                  setRequestLoading(false);
                }
              }}
              className={styles.formStack}
              style={{ marginTop: "var(--space-3)", maxWidth: "28rem" }}
            >
              <div className={styles.field}>
                <label className={styles.fieldLabel}>Sede (opzionale)</label>
                <select
                  className={styles.fieldSelect}
                  value={requestLocationId}
                  onChange={(e) => setRequestLocationId(e.target.value)}
                >
                  <option value="">Nessuna / da definire</option>
                  {locations.map((loc) => (
                    <option key={loc.id} value={loc.id}>{loc.name}</option>
                  ))}
                </select>
              </div>
              <div className={styles.field}>
                <label className={styles.fieldLabel}>Note</label>
                <textarea
                  className={styles.fieldTextarea}
                  value={requestNote}
                  onChange={(e) => setRequestNote(e.target.value)}
                  rows={2}
                  placeholder="Indicazioni per il team Tavò..."
                />
              </div>
              {requestError && <p style={{ color: "var(--error, #f87171)", fontSize: 14 }}>{requestError}</p>}
              <div style={{ display: "flex", gap: "var(--space-3)" }}>
                <button type="submit" className="btn primary" disabled={requestLoading}>
                  {requestLoading ? "Invio…" : "Invia richiesta"}
                </button>
                <button type="button" className="btn small" onClick={() => setShowRequestForm(false)}>
                  Annulla
                </button>
              </div>
            </form>
          )}
        </section>
      )}

      {/* STEP A: piantine gestite dal platform admin (club: solo visualizzazione) */}
      {false && selectedLocationId && (
        <section style={{ marginTop: "var(--space-8)" }}>
          <h2 className={styles.cardTitle} style={{ marginBottom: "var(--space-3)" }}>
            Piantine
          </h2>
          {floorplansLoading ? (
            <p className={styles.pageDesc}>Caricamento…</p>
          ) : (
            <>
              <ul className={styles.navList} style={{ maxWidth: "28rem" }}>
                {floorplans.map((fp) => (
                  <li key={fp.id} style={{ marginBottom: "var(--space-1)" }}>
                    <button
                      type="button"
                      className={styles.navLink}
                      style={{
                        width: "100%",
                        textAlign: "left",
                        border: "none",
                        cursor: "pointer",
                        background: selectedFloorplanId === fp.id ? "rgba(245, 185, 33, 0.08)" : "transparent",
                        color: selectedFloorplanId === fp.id ? "var(--accent)" : "var(--muted)",
                      }}
                      onClick={() => setSelectedFloorplanId(fp.id)}
                    >
                      {fp.name} (v{fp.version}) — {fp.width}×{fp.height}
                    </button>
                  </li>
                ))}
              </ul>
              {canManage && (
                <>
                  {!showFloorplanForm ? (
                    <button
                      type="button"
                      className="btn small"
                      style={{ marginTop: "var(--space-3)" }}
                      onClick={() => setShowFloorplanForm(true)}
                    >
                      Aggiungi piantina
                    </button>
                  ) : (
                    <form
                      onSubmit={handleCreateFloorplan}
                      className={styles.formStack}
                      style={{ marginTop: "var(--space-3)" }}
                    >
                      <div className={styles.field}>
                        <label className={styles.fieldLabel} htmlFor="floorplan-name">
                          Nome piantina
                        </label>
                        <input
                          id="floorplan-name"
                          type="text"
                          className={styles.fieldInput}
                          value={floorplanName}
                          onChange={(e) => setFloorplanName(e.target.value)}
                          placeholder="es. Layout venerdì"
                          required
                        />
                      </div>
                      <div style={{ display: "flex", gap: "var(--space-4)" }}>
                        <div className={styles.field}>
                          <label className={styles.fieldLabel} htmlFor="floorplan-width">
                            Larghezza
                          </label>
                          <input
                            id="floorplan-width"
                            type="number"
                            className={styles.fieldInput}
                            value={floorplanWidth}
                            onChange={(e) => setFloorplanWidth(Number(e.target.value) || 800)}
                            min={1}
                            max={10000}
                          />
                        </div>
                        <div className={styles.field}>
                          <label className={styles.fieldLabel} htmlFor="floorplan-height">
                            Altezza
                          </label>
                          <input
                            id="floorplan-height"
                            type="number"
                            className={styles.fieldInput}
                            value={floorplanHeight}
                            onChange={(e) => setFloorplanHeight(Number(e.target.value) || 600)}
                            min={1}
                            max={10000}
                          />
                        </div>
                      </div>
                      {floorplanError && (
                        <p style={{ color: "var(--error, #f87171)", fontSize: 14 }}>{floorplanError}</p>
                      )}
                      <div style={{ display: "flex", gap: "var(--space-3)" }}>
                        <button type="submit" className="btn primary" disabled={floorplanLoading}>
                          {floorplanLoading ? "Creazione…" : "Crea piantina"}
                        </button>
                        <button
                          type="button"
                          className="btn small"
                          onClick={() => {
                            setShowFloorplanForm(false);
                            setFloorplanError(null);
                          }}
                        >
                          Annulla
                        </button>
                      </div>
                    </form>
                  )}
                </>
              )}
            </>
          )}
        </section>
      )}

      {/* STEP A: oggetti piantina gestiti dal platform admin (club: solo visualizzazione) */}
      {false && selectedFloorplanId && (
        <section style={{ marginTop: "var(--space-8)" }}>
          <h2 className={styles.cardTitle} style={{ marginBottom: "var(--space-3)" }}>
            Oggetti sulla piantina
          </h2>
          {objectsLoading ? (
            <p className={styles.pageDesc}>Caricamento…</p>
          ) : (
            <>
              <p className={styles.pageDesc}>
                Gli oggetti definiscono gli elementi sulla piantina (tavoli, bar, palco, ecc.). Aggiungi oggetti e salva per aggiornare la piantina.
              </p>
              <ul style={{ listStyle: "none", padding: 0, margin: "var(--space-3) 0" }}>
                {objects.map((o) => (
                  <li
                    key={o.id}
                    style={{
                      padding: "var(--space-2) var(--space-3)",
                      background: "var(--surface)",
                      borderRadius: "var(--r-m)",
                      marginBottom: "var(--space-2)",
                      fontSize: 14,
                    }}
                  >
                    {o.type} — posizione ({o.x}, {o.y}), {o.width}×{o.height}
                  </li>
                ))}
              </ul>
              {canManage && (
                <>
                  {!showObjectForm ? (
                    <div style={{ display: "flex", gap: "var(--space-3)", flexWrap: "wrap" }}>
                      <button
                        type="button"
                        className="btn small"
                        onClick={() => setShowObjectForm(true)}
                      >
                        Aggiungi oggetto
                      </button>
                      <button
                        type="button"
                        className="btn primary"
                        disabled={objectsSaveLoading}
                        onClick={saveObjects}
                      >
                        {objectsSaveLoading ? "Salvataggio…" : "Salva oggetti"}
                      </button>
                    </div>
                  ) : (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        addObjectLocal();
                      }}
                      className={styles.formStack}
                      style={{ marginTop: "var(--space-3)", maxWidth: "24rem" }}
                    >
                      <div className={styles.field}>
                        <label className={styles.fieldLabel}>Tipo</label>
                        <select
                          className={styles.fieldSelect}
                          value={objType}
                          onChange={(e) => setObjType(e.target.value)}
                        >
                          <option value="table">Tavolo</option>
                          <option value="bar">Bar</option>
                          <option value="stage">Palco</option>
                          <option value="sofa">Divano</option>
                          <option value="label">Etichetta</option>
                          <option value="other">Altro</option>
                        </select>
                      </div>
                      <div style={{ display: "flex", gap: "var(--space-4)" }}>
                        <div className={styles.field}>
                          <label className={styles.fieldLabel}>X</label>
                          <input
                            type="number"
                            className={styles.fieldInput}
                            value={objX}
                            onChange={(e) => setObjX(Number(e.target.value) || 0)}
                          />
                        </div>
                        <div className={styles.field}>
                          <label className={styles.fieldLabel}>Y</label>
                          <input
                            type="number"
                            className={styles.fieldInput}
                            value={objY}
                            onChange={(e) => setObjY(Number(e.target.value) || 0)}
                          />
                        </div>
                        <div className={styles.field}>
                          <label className={styles.fieldLabel}>Larghezza</label>
                          <input
                            type="number"
                            className={styles.fieldInput}
                            value={objW}
                            onChange={(e) => setObjW(Number(e.target.value) || 50)}
                            min={1}
                          />
                        </div>
                        <div className={styles.field}>
                          <label className={styles.fieldLabel}>Altezza</label>
                          <input
                            type="number"
                            className={styles.fieldInput}
                            value={objH}
                            onChange={(e) => setObjH(Number(e.target.value) || 50)}
                            min={1}
                          />
                        </div>
                      </div>
                      <div style={{ display: "flex", gap: "var(--space-3)" }}>
                        <button type="submit" className="btn primary">
                          Aggiungi
                        </button>
                        <button
                          type="button"
                          className="btn small"
                          onClick={() => setShowObjectForm(false)}
                        >
                          Annulla
                        </button>
                      </div>
                    </form>
                  )}
                  {objectsError && (
                    <p style={{ color: "var(--error, #f87171)", fontSize: 14, marginTop: "var(--space-2)" }}>
                      {objectsError}
                    </p>
                  )}
                </>
              )}
            </>
          )}
        </section>
      )}
    </div>
  );
}
