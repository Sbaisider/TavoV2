"use client";

/**
 * Live floorplan view for active event (Step 8). Read-only canvas with table status colors.
 * Click table to edit live status/details (owner, manager, cassa). No drag/resize.
 */

import React, { useCallback, useState } from "react";
import type { FloorplanObject } from "@/db/schema";
import type { VenueTable } from "@/db/schema";

export type LiveRow = {
  id: string;
  venueTableId: string;
  liveStatus: "FREE" | "RESERVED" | "ACTIVE";
  peopleCount: number;
  payersCount: number;
  paymentSummary: string | null;
  prName: string | null;
  notes: string | null;
};

type Props = {
  clubSlug: string;
  eventId: string;
  floorplan: { id: string; width: number; height: number };
  objects: FloorplanObject[];
  tables: VenueTable[];
  liveRows: LiveRow[];
  canEditLive: boolean;
  onLiveUpdated?: (row: LiveRow) => void;
};

const STATUS_COLORS: Record<"FREE" | "RESERVED" | "ACTIVE", string> = {
  FREE: "rgba(34, 197, 94, 0.4)",
  RESERVED: "rgba(245, 158, 11, 0.5)",
  ACTIVE: "rgba(212, 175, 55, 0.5)",
};

export function LiveFloorplanView({
  clubSlug,
  eventId,
  floorplan,
  objects,
  tables,
  liveRows,
  canEditLive,
  onLiveUpdated,
}: Props) {
  const tableByObjectId = new Map<string, VenueTable>(
    tables.filter((t) => t.floorplanObjectId).map((t) => [t.floorplanObjectId!, t])
  );
  const liveByVenueTableId = new Map<string, LiveRow>(liveRows.map((r) => [r.venueTableId, r]));

  const tableObjects = objects.filter((o) => o.type === "TABLE" && tableByObjectId.has(o.id));
  const otherObjects = objects.filter((o) => o.type !== "TABLE" || !tableByObjectId.has(o.id));

  const [selectedVenueTableId, setSelectedVenueTableId] = useState<string | null>(null);
  const [zoom] = useState(1);

  const getLiveForTable = useCallback(
    (venueTableId: string): LiveRow => {
      const row = liveByVenueTableId.get(venueTableId);
      if (row) return row;
      return {
        id: "",
        venueTableId,
        liveStatus: "FREE",
        peopleCount: 0,
        payersCount: 0,
        paymentSummary: null,
        prName: null,
        notes: null,
      };
    },
    [liveByVenueTableId]
  );

  const selectedTable = selectedVenueTableId
    ? tables.find((t) => t.id === selectedVenueTableId)
    : null;
  const selectedLive = selectedVenueTableId ? getLiveForTable(selectedVenueTableId) : null;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)" }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: "var(--space-4)",
          flexWrap: "wrap",
        }}
      >
        <div
          className="small"
          style={{
            display: "flex",
            gap: "var(--space-4)",
            alignItems: "center",
            color: "var(--muted)",
          }}
          aria-label="Legenda stato tavoli"
        >
          <span style={{ fontWeight: 600, color: "var(--text)" }}>Stato:</span>
          <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span
              style={{
                width: 12,
                height: 12,
                borderRadius: 4,
                background: STATUS_COLORS.FREE,
                border: "1px solid var(--line)",
              }}
            />
            Libero
          </span>
          <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span
              style={{
                width: 12,
                height: 12,
                borderRadius: 4,
                background: STATUS_COLORS.RESERVED,
                border: "1px solid var(--line)",
              }}
            />
            Prenotato
          </span>
          <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span
              style={{
                width: 12,
                height: 12,
                borderRadius: 4,
                background: STATUS_COLORS.ACTIVE,
                border: "1px solid var(--line)",
              }}
            />
            Occupato
          </span>
        </div>
      </div>

      <div
        style={{
          minHeight: 320,
          overflow: "auto",
          background: "var(--surface)",
          border: "1px solid var(--line)",
          borderRadius: "var(--r-m)",
        }}
      >
        <svg
          width={floorplan.width * zoom}
          height={floorplan.height * zoom}
          style={{ display: "block" }}
        >
          <rect
            x={0}
            y={0}
            width={floorplan.width}
            height={floorplan.height}
            fill="#1a1d2e"
            stroke="var(--line)"
            strokeWidth={1}
          />
          {otherObjects.map((o) => (
            <g key={o.id} transform={`translate(${o.x}, ${o.y}) rotate(${o.rotation})`}>
              <rect
                x={0}
                y={0}
                width={o.width}
                height={o.height}
                fill="rgba(255,255,255,0.06)"
                stroke="var(--muted)"
                strokeWidth={1}
                strokeDasharray="4 4"
              />
              {(o.type === "LABEL" || o.type === "TABLE") && (
                <text x={4} y={o.height / 2 + 4} fill="var(--muted)" fontSize={12}>
                  {o.type === "LABEL" ? o.label ?? "" : ""}
                </text>
              )}
            </g>
          ))}
          {tableObjects.map((o) => {
            const vt = tableByObjectId.get(o.id)!;
            const live = getLiveForTable(vt.id);
            const isSelected = selectedVenueTableId === vt.id;
            const fill = STATUS_COLORS[live.liveStatus];
            const stroke = isSelected ? "var(--accent)" : "var(--line)";
            return (
              <g
                key={o.id}
                transform={`translate(${o.x}, ${o.y}) rotate(${o.rotation})`}
                style={{ cursor: canEditLive ? "pointer" : "default" }}
                onClick={() => canEditLive && setSelectedVenueTableId(vt.id)}
                role="button"
                aria-label={`Tavolo ${vt.code}, ${live.liveStatus}`}
                tabIndex={canEditLive ? 0 : undefined}
                onKeyDown={(e) => {
                  if (canEditLive && (e.key === "Enter" || e.key === " ")) {
                    e.preventDefault();
                    setSelectedVenueTableId(vt.id);
                  }
                }}
              >
                <rect
                  x={0}
                  y={0}
                  width={o.width}
                  height={o.height}
                  fill={fill}
                  stroke={stroke}
                  strokeWidth={isSelected ? 2 : 1}
                />
                <text x={4} y={o.height / 2 + 4} fill="var(--text)" fontSize={12}>
                  {vt.code}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {canEditLive && selectedTable && selectedLive && (
        <LiveTableEditPanel
          clubSlug={clubSlug}
          eventId={eventId}
          venueTableId={selectedTable.id}
          tableCode={selectedTable.code}
          live={selectedLive}
          onClose={() => setSelectedVenueTableId(null)}
          onSaved={(row) => {
            setSelectedVenueTableId(null);
            onLiveUpdated?.(row);
          }}
        />
      )}
    </div>
  );
}

type EditPanelProps = {
  clubSlug: string;
  eventId: string;
  venueTableId: string;
  tableCode: string;
  live: LiveRow;
  onClose: () => void;
  onSaved: (row: LiveRow) => void;
};

function LiveTableEditPanel({
  clubSlug,
  eventId,
  venueTableId,
  tableCode,
  live,
  onClose,
  onSaved,
}: EditPanelProps) {
  const [liveStatus, setLiveStatus] = useState<"FREE" | "RESERVED" | "ACTIVE">(live.liveStatus);
  const [peopleCount, setPeopleCount] = useState(String(live.peopleCount));
  const [payersCount, setPayersCount] = useState(String(live.payersCount));
  const [paymentSummary, setPaymentSummary] = useState(live.paymentSummary ?? "");
  const [prName, setPrName] = useState(live.prName ?? "");
  const [notes, setNotes] = useState(live.notes ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const res = await fetch(
        `/api/club/${encodeURIComponent(clubSlug)}/live-tables/${encodeURIComponent(venueTableId)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            eventId,
            liveStatus,
            peopleCount: peopleCount.trim() === "" ? 0 : Math.max(0, parseInt(peopleCount, 10) || 0),
            payersCount: payersCount.trim() === "" ? 0 : Math.max(0, parseInt(payersCount, 10) || 0),
            paymentSummary: paymentSummary.trim() || null,
            prName: prName.trim() || null,
            notes: notes.trim() || null,
          }),
          credentials: "same-origin",
        }
      );
      const data = await res.json();
      if (data?.ok && data?.data) {
        onSaved(data.data);
        return;
      }
      const err = data?.error;
      setError(
        typeof err === "object" && err?.message
          ? err.message
          : typeof err === "string"
            ? err
            : "Errore salvataggio"
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="card"
      style={{
        padding: "var(--space-4)",
        maxWidth: 360,
      }}
    >
      <h3 style={{ marginBottom: "var(--space-3)", fontSize: "1rem" }}>
        Tavolo {tableCode}
      </h3>
      <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "var(--space-3)" }}>
        <div>
          <label className="small" style={{ display: "block", marginBottom: 4, color: "var(--muted)" }}>
            Stato
          </label>
          <select
            value={liveStatus}
            onChange={(e) => setLiveStatus(e.target.value as "FREE" | "RESERVED" | "ACTIVE")}
            style={{
              width: "100%",
              padding: "var(--space-2) var(--space-3)",
              borderRadius: 999,
              border: "1px solid var(--line)",
              background: "var(--bg-elev)",
              color: "var(--text)",
            }}
          >
            <option value="FREE">Libero</option>
            <option value="RESERVED">Prenotato</option>
            <option value="ACTIVE">Occupato</option>
          </select>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "var(--space-3)" }}>
          <div>
            <label className="small" style={{ display: "block", marginBottom: 4, color: "var(--muted)" }}>
              Persone
            </label>
            <input
              type="number"
              min={0}
              value={peopleCount}
              onChange={(e) => setPeopleCount(e.target.value)}
              style={{
                width: "100%",
                padding: "var(--space-2) var(--space-3)",
                borderRadius: 999,
                border: "1px solid var(--line)",
                background: "var(--bg-elev)",
                color: "var(--text)",
              }}
            />
          </div>
          <div>
            <label className="small" style={{ display: "block", marginBottom: 4, color: "var(--muted)" }}>
              Paganti
            </label>
            <input
              type="number"
              min={0}
              value={payersCount}
              onChange={(e) => setPayersCount(e.target.value)}
              style={{
                width: "100%",
                padding: "var(--space-2) var(--space-3)",
                borderRadius: 999,
                border: "1px solid var(--line)",
                background: "var(--bg-elev)",
                color: "var(--text)",
              }}
            />
          </div>
        </div>
        <div>
          <label className="small" style={{ display: "block", marginBottom: 4, color: "var(--muted)" }}>
            Riepilogo pagamento
          </label>
          <input
            type="text"
            value={paymentSummary}
            onChange={(e) => setPaymentSummary(e.target.value)}
            placeholder="es. contanti, carta, misto"
            style={{
              width: "100%",
              padding: "var(--space-2) var(--space-3)",
              borderRadius: 999,
              border: "1px solid var(--line)",
              background: "var(--bg-elev)",
              color: "var(--text)",
            }}
          />
        </div>
        <div>
          <label className="small" style={{ display: "block", marginBottom: 4, color: "var(--muted)" }}>
            Nome PR
          </label>
          <input
            type="text"
            value={prName}
            onChange={(e) => setPrName(e.target.value)}
            placeholder="Nome PR"
            style={{
              width: "100%",
              padding: "var(--space-2) var(--space-3)",
              borderRadius: 999,
              border: "1px solid var(--line)",
              background: "var(--bg-elev)",
              color: "var(--text)",
            }}
          />
        </div>
        <div>
          <label className="small" style={{ display: "block", marginBottom: 4, color: "var(--muted)" }}>
            Note
          </label>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Note"
            style={{
              width: "100%",
              padding: "var(--space-2) var(--space-3)",
              borderRadius: 999,
              border: "1px solid var(--line)",
              background: "var(--bg-elev)",
              color: "var(--text)",
            }}
          />
        </div>
        {error && (
          <p style={{ color: "var(--danger, #e74c3c)", fontSize: 14 }}>{error}</p>
        )}
        <div style={{ display: "flex", gap: "var(--space-2)", marginTop: "var(--space-2)" }}>
          <button type="button" className="btn small" onClick={onClose}>
            Chiudi
          </button>
          <button type="submit" className="btn primary" disabled={saving}>
            {saving ? "Salvataggio…" : "Salva"}
          </button>
        </div>
      </form>
    </div>
  );
}
