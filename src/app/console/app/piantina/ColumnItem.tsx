"use client";

import React, { useCallback, useRef, useState } from "react";
import type { Obstacle } from "./types";
import { SAFE_MARGIN } from "./types";

type ColumnItemProps = {
  obstacle: Obstacle;
  mapWidth: number;
  mapHeight: number;
  onUpdate: (id: string, patch: Partial<Obstacle>) => void;
  onDelete: (id: string) => void;
};

export default function ColumnItem({
  obstacle,
  mapWidth,
  mapHeight,
  onUpdate,
  onDelete,
}: ColumnItemProps) {
  const [dragging, setDragging] = useState(false);
  const dragStart = useRef<{ x: number; y: number; startX: number; startY: number } | null>(null);

  const clamp = useCallback(
    (x: number, y: number) => {
      const minX = SAFE_MARGIN;
      const minY = SAFE_MARGIN;
      const maxX = mapWidth - SAFE_MARGIN - obstacle.width;
      const maxY = mapHeight - SAFE_MARGIN - obstacle.height;
      const nx = Math.max(minX, Math.min(maxX, x));
      const ny = Math.max(minY, Math.min(maxY, y));
      return { x: nx, y: ny };
    },
    [mapWidth, mapHeight, obstacle.width, obstacle.height]
  );

  const handlePointerDown = useCallback(
    (e: React.PointerEvent) => {
      if ((e.target as HTMLElement).closest("[data-column-action]")) return;
      if (e.button !== 0) return;
      e.preventDefault();
      setDragging(true);
      dragStart.current = {
        x: obstacle.x,
        y: obstacle.y,
        startX: e.clientX,
        startY: e.clientY,
      };
      (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    },
    [obstacle.x, obstacle.y]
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
      onUpdate(obstacle.id, { x, y });
    },
    [dragging, clamp, obstacle.id, onUpdate]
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
        const { x, y } = clamp(obstacle.x, obstacle.y);
        onUpdate(obstacle.id, { x, y });
      }
      (e.target as HTMLElement).releasePointerCapture?.(e.pointerId);
      setDragging(false);
      dragStart.current = null;
    },
    [dragging, obstacle, clamp, onUpdate]
  );

  const handleDelete = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      e.preventDefault();
      onDelete(obstacle.id);
    },
    [obstacle.id, onDelete]
  );

  return (
    <div
      role="button"
      tabIndex={0}
      data-column-id={obstacle.id}
      style={{
        position: "absolute",
        left: obstacle.x,
        top: obstacle.y,
        width: obstacle.width,
        height: obstacle.height,
        cursor: dragging ? "grabbing" : "grab",
        border: "1px solid var(--line)",
        borderRadius: "var(--r-m)",
        background: "rgba(40, 42, 60, 0.95)",
        boxShadow: "var(--shadow-1)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        boxSizing: "border-box",
        outline: "none",
      }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onPointerLeave={handlePointerUp}
      onContextMenu={(e) => e.preventDefault()}
    >
      <span style={{ fontSize: 10, color: "var(--muted)", opacity: 0.7 }}>Colonna</span>
      <button
        type="button"
        data-column-action
        aria-label="Elimina colonna"
        className="table-action-btn table-action-btn--danger"
        onClick={handleDelete}
        style={{
          position: "absolute",
          top: 4,
          right: 4,
          width: 18,
          height: 18,
          fontSize: 12,
        }}
      >
        ×
      </button>
    </div>
  );
}
