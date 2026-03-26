"use client";

import { useState, useEffect, useCallback } from "react";
import type { FloorplanLayoutJson, FloorplanLayoutObject } from "@/lib/floorplan-layout-schema";
import styles from "../../../admin.module.css";

type LayoutMeta = {
  id: string;
  tenantId: string;
  version: number;
  status: string;
  name: string;
  layoutJson: string;
};

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
type FloorplanLayoutObjectUpdates = Partial<DistributiveOmit<FloorplanLayoutObject, "id" | "type">>;

const OBJECT_TYPE_COLORS: Record<string, string> = {
  table: "rgba(34, 197, 94, 0.4)",
  bar: "rgba(59, 130, 246, 0.4)",
  dancefloor: "rgba(168, 85, 247, 0.4)",
  dj_console: "rgba(236, 72, 153, 0.4)",
  prive: "rgba(234, 179, 8, 0.4)",
  entrance: "rgba(20, 184, 166, 0.4)",
  wall: "rgba(107, 114, 128, 0.5)",
  text: "rgba(156, 163, 175, 0.4)",
  area_block: "rgba(75, 85, 99, 0.4)",
};

export function FloorplanLayoutEditorClient({ layoutId }: { layoutId: string }) {
  const [layoutMeta, setLayoutMeta] = useState<LayoutMeta | null>(null);
  const [layout, setLayout] = useState<FloorplanLayoutJson | null>(null);
  const [selectedObjectId, setSelectedObjectId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "success" | "error">("idle");
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    if (!layoutId) return;
    fetch(`/api/admin/floorplans/${layoutId}`, { credentials: "same-origin" })
      .then((r) => r.json())
      .then((data) => {
        if (!data?.ok || !data?.data) {
          setLoadError(data?.error?.message ?? data?.error ?? "Layout non trovato");
          return;
        }
        const row = data.data as LayoutMeta & { layoutJson: string };
        if (row.status !== "draft") {
          setLoadError("Solo i layout in bozza possono essere modificati.");
          return;
        }
        setLayoutMeta({
          id: row.id,
          tenantId: row.tenantId,
          version: row.version,
          status: row.status,
          name: row.name,
          layoutJson: row.layoutJson,
        });
        try {
          const parsed = JSON.parse(row.layoutJson) as FloorplanLayoutJson;
          setLayout(parsed);
        } catch {
          setLoadError("Layout JSON non valido.");
        }
      })
      .catch(() => setLoadError("Errore di rete."))
      .finally(() => setLoading(false));
  }, [layoutId]);

  const updateObject = useCallback(
    (objectId: string, updates: FloorplanLayoutObjectUpdates) => {
      setLayout((prev) => {
        if (!prev) return prev;
        const nextObjects = prev.objects.map((obj) => (obj.id === objectId ? { ...obj, ...updates } : obj));
        return {
          ...prev,
          objects: nextObjects,
        };
      });
    },
    []
  );

  const handleSave = useCallback(() => {
    if (!layout || !layoutId) return;
    setSaveError(null);
    setSaveStatus("saving");
    fetch(`/api/admin/floorplans/${layoutId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ layoutJson: layout }),
      credentials: "same-origin",
    })
      .then((r) => r.json())
      .then((data) => {
        if (data?.ok) {
          setSaveStatus("success");
          setTimeout(() => setSaveStatus("idle"), 2000);
        } else {
          setSaveStatus("error");
          setSaveError(data?.error?.message ?? data?.error ?? "Salvataggio fallito");
        }
      })
      .catch(() => {
        setSaveStatus("error");
        setSaveError("Errore di rete.");
      });
  }, [layoutId, layout]);

  if (loading) return <p className={styles.pageDesc}>Caricamento…</p>;
  if (loadError || !layout || !layoutMeta)
    return (
      <p className={styles.pageDesc} style={{ color: "var(--error, #f87171)" }}>
        {loadError ?? "Layout non trovato"}
      </p>
    );

  const { meta } = layout;
  const canvasW = meta?.canvas?.width ?? 1600;
  const canvasH = meta?.canvas?.height ?? 900;
  const bgValue = meta?.background?.value ?? "#f6f1e8";
  const selectedObject = layout.objects.find((o) => o.id === selectedObjectId);

  return (
    <div style={{ display: "flex", gap: "var(--space-6)", minHeight: 560, alignItems: "stretch" }}>
      <div style={{ flex: 1, display: "flex", flexDirection: "column", minWidth: 0 }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "var(--space-4)",
            marginBottom: "var(--space-4)",
          }}
        >
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleSave}
            disabled={saveStatus === "saving"}
          >
            {saveStatus === "saving" ? "Salvataggio…" : "Salva bozza"}
          </button>
          {saveStatus === "success" && (
            <span style={{ fontSize: 14, color: "var(--success, #22c55e)" }}>Salvato.</span>
          )}
          {saveStatus === "error" && saveError && (
            <span style={{ fontSize: 14, color: "var(--error, #f87171)" }}>{saveError}</span>
          )}
          <span className={styles.pageDesc} style={{ margin: 0 }}>
            v{layoutMeta.version} · {layoutMeta.name}
          </span>
        </div>
        <div
          style={{
            flex: 1,
            overflow: "auto",
            border: "1px solid var(--line)",
            borderRadius: "var(--r-l)",
            background: "var(--bg-elev)",
          }}
        >
          <div
            style={{
              position: "relative",
              width: canvasW,
              height: canvasH,
              minWidth: canvasW,
              minHeight: canvasH,
              background: meta?.background?.type === "color" ? bgValue : "#f6f1e8",
            }}
          >
            {layout.objects.map((obj) => {
              const w = "w" in obj && typeof obj.w === "number" ? obj.w : 80;
              const h = "h" in obj && typeof obj.h === "number" ? obj.h : 80;
              const isSelected = obj.id === selectedObjectId;
              const fill = OBJECT_TYPE_COLORS[obj.type] ?? "rgba(100, 116, 139, 0.4)";
              const label = "label" in obj ? (obj.label ?? obj.type) : obj.type;
              return (
                <div
                  key={obj.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => setSelectedObjectId(obj.id)}
                  onKeyDown={(e) => e.key === "Enter" && setSelectedObjectId(obj.id)}
                  style={{
                    position: "absolute",
                    left: obj.x,
                    top: obj.y,
                    width: w,
                    height: h,
                    transform: `rotate(${obj.rotation ?? 0}deg)`,
                    backgroundColor: fill,
                    border: isSelected ? "3px solid var(--accent)" : "1px solid rgba(0,0,0,0.2)",
                    borderRadius: obj.type === "table" && "shape" in obj && obj.shape === "round" ? "50%" : "var(--r-s)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: 12,
                    fontWeight: 600,
                    color: "var(--text)",
                    cursor: "pointer",
                    boxSizing: "border-box",
                  }}
                  aria-label={`Oggetto ${label}`}
                >
                  {label}
                </div>
              );
            })}
          </div>
        </div>
      </div>
      <aside
        style={{
          width: 280,
          flexShrink: 0,
          border: "1px solid var(--line)",
          borderRadius: "var(--r-l)",
          padding: "var(--space-4)",
          background: "var(--surface)",
        }}
      >
        <h2 className={styles.fieldLabel} style={{ marginTop: 0, marginBottom: "var(--space-4)" }}>
          Proprietà
        </h2>
        {selectedObject ? (
          <PropertiesForm
            obj={selectedObject}
            zones={layout.zones}
            onChange={(updates) => updateObject(selectedObject.id, updates)}
          />
        ) : (
          <p className={styles.pageDesc} style={{ margin: 0 }}>
            Seleziona un oggetto sul canvas.
          </p>
        )}
      </aside>
    </div>
  );
}

function PropertiesForm({
  obj,
  zones,
  onChange,
}: {
  obj: FloorplanLayoutObject;
  zones: { id: string; name: string }[];
  onChange: (updates: FloorplanLayoutObjectUpdates) => void;
}) {
  const isTable = obj.type === "table";

  return (
    <div className={styles.field} style={{ gap: "var(--space-3)" }}>
      <div className={styles.field}>
        <label className={styles.fieldLabel}>id</label>
        <input
          type="text"
          className={styles.fieldInput}
          value={obj.id}
          readOnly
          aria-readonly
        />
      </div>
      <div className={styles.field}>
        <label className={styles.fieldLabel}>type</label>
        <input
          type="text"
          className={styles.fieldInput}
          value={obj.type}
          readOnly
          aria-readonly
        />
      </div>
      <div className={styles.field}>
        <label className={styles.fieldLabel}>x</label>
        <input
          type="number"
          className={styles.fieldInput}
          value={typeof obj.x === "number" ? obj.x : ""}
          onChange={(e) => onChange({ x: Number(e.target.value) || 0 })}
        />
      </div>
      <div className={styles.field}>
        <label className={styles.fieldLabel}>y</label>
        <input
          type="number"
          className={styles.fieldInput}
          value={typeof obj.y === "number" ? obj.y : ""}
          onChange={(e) => onChange({ y: Number(e.target.value) || 0 })}
        />
      </div>
      {"w" in obj && (
        <div className={styles.field}>
          <label className={styles.fieldLabel}>width (w)</label>
          <input
            type="number"
            className={styles.fieldInput}
            value={typeof obj.w === "number" ? obj.w : ""}
            onChange={(e) => onChange({ w: Number(e.target.value) || 80 })}
          />
        </div>
      )}
      {"h" in obj && (
        <div className={styles.field}>
          <label className={styles.fieldLabel}>height (h)</label>
          <input
            type="number"
            className={styles.fieldInput}
            value={typeof obj.h === "number" ? obj.h : ""}
            onChange={(e) => onChange({ h: Number(e.target.value) || 80 })}
          />
        </div>
      )}
      <div className={styles.field}>
        <label className={styles.fieldLabel}>rotation</label>
        <input
          type="number"
          className={styles.fieldInput}
          value={obj.rotation ?? 0}
          onChange={(e) => onChange({ rotation: Number(e.target.value) || 0 })}
        />
      </div>
      {"label" in obj && (
        <div className={styles.field}>
          <label className={styles.fieldLabel}>label</label>
          <input
            type="text"
            className={styles.fieldInput}
            value={obj.label ?? ""}
            onChange={(e) => onChange({ label: e.target.value })}
          />
        </div>
      )}
      {isTable && "capacity" in obj && (
        <div className={styles.field}>
          <label className={styles.fieldLabel}>capacity</label>
          <input
            type="number"
            className={styles.fieldInput}
            min={1}
            value={obj.capacity ?? 1}
            onChange={(e) => onChange({ capacity: Math.max(1, Number(e.target.value) || 1) })}
          />
        </div>
      )}
      {isTable && "shape" in obj && (
        <div className={styles.field}>
          <label className={styles.fieldLabel}>shape</label>
          <select
            className={styles.fieldInput}
            value={obj.shape}
            onChange={(e) =>
              onChange({
                shape: e.target.value as "square" | "rect" | "round",
              })
            }
          >
            <option value="square">square</option>
            <option value="rect">rect</option>
            <option value="round">round</option>
          </select>
        </div>
      )}
      {isTable && "zoneId" in obj && (
        <div className={styles.field}>
          <label className={styles.fieldLabel}>zoneId</label>
          <select
            className={styles.fieldInput}
            value={obj.zoneId ?? ""}
            onChange={(e) => onChange({ zoneId: e.target.value || undefined })}
          >
            <option value="">—</option>
            {zones.map((z) => (
              <option key={z.id} value={z.id}>
                {z.name}
              </option>
            ))}
          </select>
        </div>
      )}
    </div>
  );
}
