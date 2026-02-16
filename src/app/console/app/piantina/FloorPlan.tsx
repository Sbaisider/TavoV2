"use client";

import React from "react";
import type { Table, Obstacle } from "./types";
import TableItem from "./TableItem";
import ColumnItem from "./ColumnItem";

const MAP_BORDER = "2px solid rgba(255, 255, 255, 0.12)";

type FloorPlanProps = {
  mapWidth: number;
  mapHeight: number;
  tables: Table[];
  obstacles: Obstacle[];
  selectedTableId: string | null;
  onUpdateTable: (id: string, patch: Partial<Table>) => void;
  onDeleteTable: (id: string) => void;
  onEditTable: (table: Table) => void;
  onUpdateObstacle: (id: string, patch: Partial<Obstacle>) => void;
  onDeleteObstacle: (id: string) => void;
  onMapResize: (width: number, height: number) => void;
};

export default function FloorPlan({
  mapWidth,
  mapHeight,
  tables,
  obstacles,
  selectedTableId,
  onUpdateTable,
  onDeleteTable,
  onEditTable,
  onUpdateObstacle,
  onDeleteObstacle,
}: FloorPlanProps) {
  return (
    <div
      style={{
        width: mapWidth,
        maxWidth: "100%",
        height: mapHeight,
        margin: "0 auto",
        overflow: "hidden",
        borderRadius: "var(--r-xl)",
        border: MAP_BORDER,
        boxShadow: "var(--shadow-1)",
        background: "var(--bg)",
      }}
    >
      <div
        style={{
          position: "relative",
          width: mapWidth,
          height: mapHeight,
          background: "var(--bg)",
          boxSizing: "border-box",
        }}
      >
        {obstacles.map((obs) => (
          <ColumnItem
            key={obs.id}
            obstacle={obs}
            mapWidth={mapWidth}
            mapHeight={mapHeight}
            onUpdate={onUpdateObstacle}
            onDelete={onDeleteObstacle}
          />
        ))}
        {tables.map((table) => (
          <TableItem
            key={table.id}
            table={table}
            mapWidth={mapWidth}
            mapHeight={mapHeight}
            onUpdate={onUpdateTable}
            onDelete={onDeleteTable}
            onEdit={onEditTable}
            selected={selectedTableId === table.id}
          />
        ))}
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 12,
            textAlign: "center",
            fontSize: 14,
            color: "var(--muted)",
            opacity: 0.35,
            pointerEvents: "none",
          }}
        >
          Pista
        </div>
        <div
          style={{
            position: "absolute",
            left: 16,
            bottom: 16,
            fontSize: 12,
            color: "var(--muted)",
            opacity: 0.35,
            pointerEvents: "none",
          }}
        >
          scale
        </div>
        <div
          style={{
            position: "absolute",
            top: 16,
            right: 16,
            fontSize: 12,
            color: "var(--muted)",
            opacity: 0.35,
            pointerEvents: "none",
            writingMode: "vertical-rl",
          }}
        >
          scale
        </div>
      </div>
    </div>
  );
}
