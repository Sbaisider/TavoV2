"use client";

/**
 * Floorplan: live mode (stato per serata) o struttura (`structureOnly`: solo layout/configurazione tavoli).
 * In live, click apre il pannello modifica; in struttura, solo consultazione. No drag/resize.
 */

import React, { useCallback, useEffect, useState } from "react";
import type { FloorplanObject } from "@/db/schema";
import type { VenueTable } from "@/db/schema";
import { LiveTableEditPanel, type LiveRow } from "./LiveTableEditPanel";

export type { LiveRow };

type Props = {
  clubSlug: string;
  /** Serata aperta richiesta per modificare lo stato live; null = solo struttura (nessun PATCH). */
  eventId: string | null;
  floorplan: { id: string; width: number; height: number };
  objects: FloorplanObject[];
  tables: VenueTable[];
  liveRows: LiveRow[];
  canEditLive: boolean;
  /** Nessun overlay stato live: solo geometria/codici tavolo (es. senza serata aperta). */
  structureOnly?: boolean;
  onLiveUpdated?: (row: LiveRow) => void;
};

const STATUS_COLORS: Record<"FREE" | "RESERVED" | "ACTIVE", string> = {
  FREE: "rgba(34, 197, 94, 0.4)",
  RESERVED: "rgba(245, 158, 11, 0.5)",
  ACTIVE: "rgba(212, 175, 55, 0.5)",
};

const STRUCTURE_FILL = "rgba(148, 163, 184, 0.22)";

export function LiveFloorplanView({
  clubSlug,
  eventId,
  floorplan,
  objects,
  tables,
  liveRows,
  canEditLive,
  structureOnly = false,
  onLiveUpdated,
}: Props) {
  const interactiveLive = canEditLive && !structureOnly;

  useEffect(() => {
    if (structureOnly) setSelectedVenueTableId(null);
  }, [structureOnly]);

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
        {!structureOnly ? (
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
        ) : (
          <span className="small" style={{ color: "var(--muted)" }}>
            Configurazione tavoli sulla piantina: posizione e codice. Capacità e zona sono nell’elenco struttura della
            pagina; i riquadri usano un colore neutro (solo layout, non indicatori operativi).
          </span>
        )}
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
            const isSelected = !structureOnly && selectedVenueTableId === vt.id;
            const fill = structureOnly ? STRUCTURE_FILL : STATUS_COLORS[live.liveStatus];
            const stroke = isSelected ? "var(--accent)" : "var(--line)";
            const structureTitleParts = [
              `Tavolo ${vt.code}`,
              vt.capacity != null ? `capacità ${vt.capacity}` : null,
              vt.zone?.trim() ? `zona ${vt.zone.trim()}` : null,
            ].filter(Boolean);
            const structureTitle = structureTitleParts.join(" · ");
            return (
              <g
                key={o.id}
                transform={`translate(${o.x}, ${o.y}) rotate(${o.rotation})`}
                style={{ cursor: interactiveLive ? "pointer" : "default" }}
                onClick={() => interactiveLive && setSelectedVenueTableId(vt.id)}
                role={interactiveLive ? "button" : undefined}
                aria-label={
                  structureOnly
                    ? structureTitle
                    : `Tavolo ${vt.code}, ${live.liveStatus}`
                }
                {...(structureOnly ? { title: structureTitle } : {})}
                tabIndex={interactiveLive ? 0 : undefined}
                onKeyDown={(e) => {
                  if (interactiveLive && (e.key === "Enter" || e.key === " ")) {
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

      {interactiveLive && eventId && selectedTable && selectedLive && (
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
