"use client";

import React, { useCallback, useRef, useState } from "react";
import type { Table } from "./types";
import { totalPaidAmount, paidCount, SAFE_MARGIN } from "./types";

type TableItemProps = {
  table: Table;
  mapWidth: number;
  mapHeight: number;
  onUpdate: (id: string, patch: Partial<Table>) => void;
  onDelete: (id: string) => void;
  onEdit: (table: Table) => void;
  selected: boolean;
};

export default function TableItem({
  table,
  mapWidth,
  mapHeight,
  onUpdate,
  onDelete,
  onEdit,
  selected,
}: TableItemProps) {
  const [dragging, setDragging] = useState(false);
  const itemRef = useRef<HTMLDivElement>(null);
  const dragStart = useRef<{
    x: number;
    y: number;
    startX: number;
    startY: number;
  } | null>(null);

  const paid = paidCount(table.payments);
  const totalPaid = totalPaidAmount(table.payments);

  const clamp = useCallback(
    (x: number, y: number) => {
      const minX = SAFE_MARGIN;
      const minY = SAFE_MARGIN;
      const maxX = mapWidth - SAFE_MARGIN - table.width;
      const maxY = mapHeight - SAFE_MARGIN - table.height;
      const nx = Math.max(minX, Math.min(maxX, x));
      const ny = Math.max(minY, Math.min(maxY, y));
      return { x: nx, y: ny };
    },
    [mapWidth, mapHeight, table.width, table.height]
  );

  const handlePointerDown = useCallback(
    (e: React.PointerEvent) => {
      if ((e.target as HTMLElement).closest("[data-table-action]")) return;
      if (e.button !== 0) return;
      e.preventDefault();
      setDragging(true);
      dragStart.current = {
        x: table.x,
        y: table.y,
        startX: e.clientX,
        startY: e.clientY,
      };
      (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    },
    [table.x, table.y]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent) => {
      if (!dragStart.current || !dragging) return;
      const dx = e.clientX - dragStart.current.startX;
      const dy = e.clientY - dragStart.current.startY;
      const { x, y } = clamp(
        dragStart.current.x + dx,
        dragStart.current.y + dy
      );
      onUpdate(table.id, { x, y });
    },
    [dragging, clamp, table.id, onUpdate]
  );

  const handlePointerUp = useCallback(
    (e: React.PointerEvent) => {
      if (e.button !== 0) {
        dragStart.current = null;
        setDragging(false);
        (e.target as HTMLElement).releasePointerCapture?.(e.pointerId);
        return;
      }
      if (dragging) {
        const { x, y } = clamp(table.x, table.y);
        onUpdate(table.id, { x, y });
      }
      (e.target as HTMLElement).releasePointerCapture?.(e.pointerId);
      setDragging(false);
      dragStart.current = null;
    },
    [dragging, table, clamp, onUpdate]
  );

  const handleDelete = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      e.preventDefault();
      onDelete(table.id);
    },
    [table.id, onDelete]
  );

  return (
    <div
      ref={itemRef}
      role="button"
      tabIndex={0}
      className="table-item"
      data-table-id={table.id}
      style={{
        position: "absolute",
        left: table.x,
        top: table.y,
        width: table.width,
        height: table.height,
        cursor: dragging ? "grabbing" : "grab",
        border: selected ? "2px solid var(--accent)" : "1px solid var(--line)",
        borderRadius: "var(--r-m)",
        background: "linear-gradient(180deg, #1a1d2e 0%, #131628 100%)",
        boxShadow: "var(--shadow-1)",
        display: "flex",
        flexDirection: "column",
        alignItems: "stretch",
        justifyContent: "space-between",
        padding: 6,
        boxSizing: "border-box",
        outline: "none",
      }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onPointerLeave={handlePointerUp}
      onContextMenu={(e) => {
        e.preventDefault();
        if ((e.target as HTMLElement).closest("[data-table-action]")) return;
        onEdit(table);
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 4 }}>
        <span
          style={{
            fontSize: 12,
            fontWeight: 700,
            color: "var(--text)",
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
            flex: 1,
          }}
        >
          {table.name}
        </span>
        <button
          type="button"
          data-table-action
          aria-label="Elimina"
          className="table-action-btn table-action-btn--danger"
          onClick={handleDelete}
        >
          ×
        </button>
      </div>
      <div style={{ fontSize: 10, color: "var(--muted)" }}>
        <span>{paid}/{table.capacity} pagati</span>
        {totalPaid > 0 && (
          <span style={{ marginLeft: 6 }}>€{totalPaid.toFixed(0)}</span>
        )}
      </div>
    </div>
  );
}
