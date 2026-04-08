"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

export type RuntimeVenueHoverPayload = {
  code: string;
  guest: string;
  pax: number;
  pr: string;
  /** Totale da `pax_prices_json` se presente; altrimenti "—". */
  totalDisplay: string;
  /** Es. "10/15 pagato" da `pax_paid_json`; null se non applicabile. */
  paidDisplay: string | null;
};

type Props = {
  payload: RuntimeVenueHoverPayload;
  clientX: number;
  clientY: number;
};

const EST_W = 240;
const EST_H = 130;

/**
 * Mini riepilogo hover per tavoli runtime mappa live; posizione clampata alla viewport.
 */
export function RuntimeVenueHoverTooltip({ payload, clientX, clientY }: Props) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState({ left: 0, top: 0 });

  useLayoutEffect(() => {
    const el = ref.current;
    const margin = 10;
    const offset = 14;
    let left = clientX + offset;
    let top = clientY + offset;
    if (typeof window !== "undefined") {
      const w = el ? el.offsetWidth : EST_W;
      const h = el ? el.offsetHeight : EST_H;
      if (left + w > window.innerWidth - margin) left = clientX - w - offset;
      if (top + h > window.innerHeight - margin) top = clientY - h - offset;
      left = Math.min(window.innerWidth - w - margin, Math.max(margin, left));
      top = Math.min(window.innerHeight - h - margin, Math.max(margin, top));
    }
    setPos({ left, top });
  }, [clientX, clientY, payload]);

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      ref={ref}
      role="tooltip"
      style={{
        position: "fixed",
        left: pos.left,
        top: pos.top,
        zIndex: 950,
        maxWidth: EST_W,
        padding: "8px 10px",
        borderRadius: 8,
        background: "color-mix(in srgb, var(--surface, #1e293b) 96%, #000)",
        border: "1px solid var(--line, #334155)",
        boxShadow: "0 8px 24px rgba(0,0,0,0.35)",
        fontSize: 12,
        lineHeight: 1.45,
        color: "var(--text, #f1f5f9)",
        pointerEvents: "none",
        userSelect: "none",
      }}
    >
      <div style={{ fontWeight: 700, marginBottom: 4 }}>{payload.code}</div>
      <div style={{ color: "var(--muted, #94a3b8)" }}>
        Cliente: <span style={{ color: "var(--text)" }}>{payload.guest}</span>
      </div>
      <div style={{ color: "var(--muted, #94a3b8)" }}>
        Pax: <span style={{ color: "var(--text)" }}>{payload.pax}</span>
        {" · "}
        PR: <span style={{ color: "var(--text)" }}>{payload.pr}</span>
      </div>
      {payload.paidDisplay ? (
        <div style={{ color: "var(--muted, #94a3b8)" }}>
          Pagato: <span style={{ color: "var(--text)" }}>{payload.paidDisplay}</span>
        </div>
      ) : null}
      <div style={{ color: "var(--muted, #94a3b8)" }}>
        Totale: <span style={{ color: "var(--text)" }}>{payload.totalDisplay}</span>
      </div>
    </div>,
    document.body
  );
}
