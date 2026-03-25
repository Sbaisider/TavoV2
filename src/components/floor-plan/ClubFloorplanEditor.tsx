"use client";

/**
 * Club floorplan configurator: shows locked structural base + editable operational objects
 * (TABLE, LABEL, OBSTACLE_RECT). venue_tables is source of truth for table data; editor
 * syncs position/size via floorplan_objects and code/capacity via venue_tables.
 */

import React, { useCallback, useRef, useState } from "react";
import type { FloorplanObject } from "@/db/schema";
import type { VenueTable } from "@/db/schema";

const HANDLE_R = 8;
const MIN_SIZE = 20;
const SAFE_MARGIN = 24;

type ObjWithMeta = FloorplanObject & { venueTable?: VenueTable };

type Props = {
  clubSlug: string;
  floorplanId: string;
  tenantId: string;
  width: number;
  height: number;
  initialObjects: FloorplanObject[];
  initialTables: VenueTable[];
  canEdit: boolean;
};

function clamp(x: number, min: number, max: number) {
  return Math.max(min, Math.min(max, x));
}

export function ClubFloorplanEditor({
  clubSlug,
  floorplanId,
  tenantId,
  width,
  height,
  initialObjects,
  initialTables,
  canEdit,
}: Props) {
  const tableByObjectId = new Map<string, VenueTable>(
    initialTables
      .filter((t) => t.floorplanObjectId)
      .map((t) => [t.floorplanObjectId!, t])
  );

  const [lockedObjects] = useState<ObjWithMeta[]>(() =>
    initialObjects.filter((o) => o.isLocked).map((o) => ({ ...o, venueTable: tableByObjectId.get(o.id) }))
  );
  const [unlockedObjects, setUnlockedObjects] = useState<ObjWithMeta[]>(() =>
    initialObjects.filter((o) => !o.isLocked).map((o) => ({ ...o, venueTable: tableByObjectId.get(o.id) }))
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [newTableCodes, setNewTableCodes] = useState<Record<string, string>>({});
  const viewportRef = useRef<HTMLDivElement>(null);

  const allObjects = [...lockedObjects, ...unlockedObjects];

  const getWorld = useCallback(
    (e: { clientX: number; clientY: number }) => {
      const el = viewportRef.current;
      if (!el) return { x: 0, y: 0 };
      const rect = el.getBoundingClientRect();
      return {
        x: (e.clientX - rect.left - pan.x) / zoom,
        y: (e.clientY - rect.top - pan.y) / zoom,
      };
    },
    [pan, zoom]
  );

  const updateUnlocked = useCallback(
    (id: string, patch: Partial<Pick<FloorplanObject, "x" | "y" | "width" | "height" | "rotation" | "label">>) => {
      setUnlockedObjects((prev) =>
        prev.map((o) => {
          if (o.id !== id) return o;
          const w = patch.width ?? o.width;
          const h = patch.height ?? o.height;
          return {
            ...o,
            ...patch,
            width: Math.max(MIN_SIZE, w),
            height: Math.max(MIN_SIZE, h),
            x: patch.x ?? clamp(o.x, SAFE_MARGIN, width - SAFE_MARGIN - (patch.width ?? o.width)),
            y: patch.y ?? clamp(o.y, SAFE_MARGIN, height - SAFE_MARGIN - (patch.height ?? o.height)),
          };
        })
      );
    },
    [width, height]
  );

  const addObject = useCallback(
    (type: "TABLE" | "LABEL" | "OBSTACLE_RECT") => {
      const id = crypto.randomUUID();
      const x = SAFE_MARGIN;
      const y = SAFE_MARGIN;
      const w = type === "LABEL" ? 80 : 60;
      const h = type === "LABEL" ? 24 : 60;
      const newObj: ObjWithMeta = {
        id,
        tenantId: "",
        floorplanId,
        type,
        isLocked: false,
        x,
        y,
        width: w,
        height: h,
        rotation: 0,
        label: type === "LABEL" ? "Etichetta" : null,
        metaJson: null,
        createdAt: "",
        updatedAt: "",
      };
      setUnlockedObjects((prev) => [...prev, newObj]);
      setSelectedId(id);
      if (type === "TABLE") setNewTableCodes((c) => ({ ...c, [id]: "" }));
    },
    [floorplanId]
  );

  const deleteSelected = useCallback(() => {
    if (!selectedId) return;
    setUnlockedObjects((prev) => prev.filter((o) => o.id !== selectedId));
    setSelectedId(null);
  }, [selectedId]);

  const save = useCallback(async () => {
    setSaveError(null);
    setSaving(true);
    try {
      const payload = unlockedObjects.map((o) => ({
        id: o.id,
        type: o.type,
        x: o.x,
        y: o.y,
        width: o.width,
        height: o.height,
        rotation: o.rotation,
        label: o.label,
        metaJson: o.metaJson,
      }));
      const res = await fetch(`/api/floorplans/${floorplanId}/objects`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        credentials: "same-origin",
      });
      const data = await res.json();
      if (!data?.ok) {
        setSaveError(data?.error?.message ?? data?.error ?? "Errore salvataggio");
        return;
      }
      for (const o of unlockedObjects) {
        if (o.type !== "TABLE") continue;
        const existing = tableByObjectId.get(o.id);
        const code = newTableCodes[o.id] ?? existing?.code ?? `T${o.id.slice(0, 6)}`;
        if (existing) {
          await fetch(`/api/tables/${existing.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              code: code.trim() || existing.code,
              floorplanObjectId: o.id,
            }),
            credentials: "same-origin",
          });
        } else {
          await fetch("/api/tables", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              tenantId,
              floorplanId,
              floorplanObjectId: o.id,
              code: code.trim() || "T1",
            }),
            credentials: "same-origin",
          });
        }
      }
    } finally {
      setSaving(false);
    }
  }, [floorplanId, tenantId, unlockedObjects, newTableCodes, tableByObjectId]);

  const interactionRef = useRef<{
    mode: "drag" | "resize";
    id: string;
    start: { x: number; y: number };
    startObj: { x: number; y: number; width: number; height: number };
    handle?: "nw" | "ne" | "sw" | "se";
  } | null>(null);

  const hitTest = useCallback(
    (world: { x: number; y: number }) => {
      for (let i = allObjects.length - 1; i >= 0; i--) {
        const o = allObjects[i];
        const { x, y, width: w, height: h } = o;
        if (world.x >= x && world.x <= x + w && world.y >= y && world.y <= y + h) {
          if (o.isLocked) return { kind: "locked" as const, id: o.id };
          if (selectedId === o.id) {
            const handles: ("nw" | "ne" | "sw" | "se")[] = ["nw", "ne", "sw", "se"];
            const coords: [number, number][] = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
            for (let hi = 0; hi < 4; hi++) {
              const [cx, cy] = coords[hi];
              if (Math.hypot(world.x - cx, world.y - cy) <= HANDLE_R) return { kind: "resize" as const, id: o.id, handle: handles[hi] };
            }
          }
          return { kind: "drag" as const, id: o.id };
        }
      }
      return { kind: "canvas" as const };
    },
    [allObjects, selectedId]
  );

  const handlePointerDown = useCallback(
    (e: React.PointerEvent) => {
      if (!canEdit) return;
      if (e.button !== 0) return;
      const world = getWorld(e);
      const hit = hitTest(world);
      if (hit.kind === "locked") return;
      if (hit.kind === "canvas") {
        setSelectedId(null);
        return;
      }
      if (hit.kind === "resize" && "handle" in hit) {
        const o = allObjects.find((x) => x.id === hit.id);
        if (o) {
          interactionRef.current = { mode: "resize", id: o.id, start: world, startObj: { x: o.x, y: o.y, width: o.width, height: o.height }, handle: hit.handle };
          setSelectedId(o.id);
        }
        e.currentTarget.setPointerCapture(e.pointerId);
        return;
      }
      if (hit.kind === "drag") {
        const o = allObjects.find((x) => x.id === hit.id);
        if (o && !o.isLocked) {
          setSelectedId(o.id);
          interactionRef.current = { mode: "drag", id: o.id, start: world, startObj: { x: o.x, y: o.y, width: o.width, height: o.height } };
        }
        e.currentTarget.setPointerCapture(e.pointerId);
      }
    },
    [getWorld, hitTest, allObjects]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent) => {
      if (!canEdit) return;
      const world = getWorld(e);
      const cur = interactionRef.current;
      if (!cur) return;
      const dx = world.x - cur.start.x;
      const dy = world.y - cur.start.y;
      if (cur.mode === "drag") {
        updateUnlocked(cur.id, {
          x: cur.startObj.x + dx,
          y: cur.startObj.y + dy,
        });
      } else if (cur.mode === "resize" && cur.handle) {
        const { startObj } = cur;
        let x = startObj.x;
        let y = startObj.y;
        let w = startObj.width;
        let h = startObj.height;
        switch (cur.handle) {
          case "se":
            w = Math.max(MIN_SIZE, startObj.width + dx);
            h = Math.max(MIN_SIZE, startObj.height + dy);
            break;
          case "sw":
            x = startObj.x + dx;
            w = Math.max(MIN_SIZE, startObj.width - dx);
            h = Math.max(MIN_SIZE, startObj.height + dy);
            break;
          case "ne":
            y = startObj.y + dy;
            w = Math.max(MIN_SIZE, startObj.width + dx);
            h = Math.max(MIN_SIZE, startObj.height - dy);
            break;
          case "nw":
            x = startObj.x + dx;
            y = startObj.y + dy;
            w = Math.max(MIN_SIZE, startObj.width - dx);
            h = Math.max(MIN_SIZE, startObj.height - dy);
            break;
        }
        updateUnlocked(cur.id, { x, y, width: w, height: h });
      }
    },
    [getWorld, updateUnlocked]
  );

  const handlePointerUp = useCallback((e: React.PointerEvent) => {
    e.currentTarget.releasePointerCapture(e.pointerId);
    interactionRef.current = null;
  }, []);

  const selectedObj = selectedId ? allObjects.find((o) => o.id === selectedId) : null;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)" }}>
      {canEdit && (
        <div style={{ display: "flex", alignItems: "center", gap: "var(--space-3)", flexWrap: "wrap" }}>
          <button type="button" className="btn small" onClick={() => setZoom((z) => Math.max(0.25, z - 0.1))}>−</button>
          <span style={{ minWidth: "3rem" }}>{Math.round(zoom * 100)}%</span>
          <button type="button" className="btn small" onClick={() => setZoom((z) => Math.min(2, z + 0.1))}>+</button>
          <button type="button" className="btn small" onClick={() => addObject("TABLE")}>Tavolo</button>
          <button type="button" className="btn small" onClick={() => addObject("LABEL")}>Etichetta</button>
          <button type="button" className="btn small" onClick={() => addObject("OBSTACLE_RECT")}>Ostacolo</button>
          {selectedId && (
            <button type="button" className="btn small" onClick={deleteSelected} style={{ color: "var(--error)" }}>
              Elimina
            </button>
          )}
          <button type="button" className="btn primary" onClick={save} disabled={saving}>
            {saving ? "Salvataggio…" : "Salva"}
          </button>
          {saveError && <span style={{ color: "var(--error)" }}>{saveError}</span>}
        </div>
      )}

      {selectedObj?.type === "TABLE" && canEdit && (
        <div style={{ padding: "var(--space-2)", background: "var(--surface)", borderRadius: "var(--r-m)", maxWidth: 320 }}>
          <label style={{ display: "block", marginBottom: 4 }}>Codice tavolo</label>
          <input
            type="text"
            value={newTableCodes[selectedObj.id] ?? selectedObj.venueTable?.code ?? ""}
            onChange={(e) => setNewTableCodes((c) => ({ ...c, [selectedObj.id]: e.target.value }))}
            placeholder="es. T1"
            style={{ padding: "var(--space-1) var(--space-2)", width: "100%", marginBottom: "var(--space-2)" }}
          />
        </div>
      )}

      <div
        ref={viewportRef}
        style={{
          flex: 1,
          minHeight: 400,
          overflow: "hidden",
          background: "var(--surface)",
          border: "1px solid var(--line)",
          borderRadius: "var(--r-m)",
          position: "relative",
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onWheel={(e) => {
          if (e.ctrlKey) {
            e.preventDefault();
            setZoom((z) => Math.max(0.25, Math.min(2, z - e.deltaY * 0.002)));
          }
        }}
      >
        <svg width="100%" height="100%" style={{ display: "block" }}>
          <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
            <rect x={0} y={0} width={width} height={height} fill="#1a1d2e" stroke="var(--line)" strokeWidth={1} />
            {allObjects.map((o) => {
              const isSelected = selectedId === o.id;
              const isLocked = o.isLocked;
              const stroke = isLocked ? "var(--muted)" : isSelected ? "var(--accent)" : "var(--line)";
              const fill = o.type === "OBSTACLE_RECT" ? "rgba(248,113,113,0.25)" : o.type === "TABLE" ? "rgba(34,197,94,0.2)" : "rgba(212,175,55,0.2)";
              return (
                <g key={o.id} transform={`translate(${o.x}, ${o.y}) rotate(${o.rotation})`}>
                  <rect
                    x={0}
                    y={0}
                    width={o.width}
                    height={o.height}
                    fill={fill}
                    stroke={stroke}
                    strokeWidth={isSelected ? 2 : 1}
                    strokeDasharray={isLocked ? "4 4" : undefined}
                  />
                  {(o.type === "LABEL" || o.type === "TABLE") && (
                    <text x={4} y={o.height / 2 + 4} fill="var(--text)" fontSize={12}>
                      {o.type === "TABLE" ? (o.venueTable?.code ?? newTableCodes[o.id] ?? "T") : (o.label ?? "")}
                    </text>
                  )}
                  {isSelected && !isLocked && (
                    <>
                      {(["nw", "ne", "sw", "se"] as const).map((h, i) => {
                        const cx = h === "nw" || h === "sw" ? 0 : o.width;
                        const cy = h === "nw" || h === "ne" ? 0 : o.height;
                        return <circle key={h} cx={cx} cy={cy} r={HANDLE_R} fill="var(--accent)" />;
                      })}
                    </>
                  )}
                </g>
              );
            })}
          </g>
        </svg>
      </div>
    </div>
  );
}
