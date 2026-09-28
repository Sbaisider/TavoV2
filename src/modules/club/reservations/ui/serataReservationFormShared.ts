import type { CSSProperties } from "react";

export type PaxPaymentMethod = "carta" | "contanti";

export function paxPayToggleStyle(
  role: "contanti" | "carta",
  selected: boolean,
  compact?: boolean
): CSSProperties {
  const base: CSSProperties = compact
    ? {
        flex: 1,
        minHeight: 34,
        minWidth: 38,
        fontSize: "1.15rem",
        padding: "4px 6px",
        borderRadius: 8,
        border: "2px solid",
        cursor: "pointer",
        lineHeight: 1,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }
    : {
        flex: 1,
        minHeight: 36,
        fontSize: 11,
        padding: "6px 4px",
        borderRadius: 8,
        border: "2px solid",
        cursor: "pointer",
        fontWeight: 700,
        lineHeight: 1.25,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        gap: 4,
      };
  if (selected) {
    if (role === "contanti") {
      return {
        ...base,
        background: "linear-gradient(180deg, #16a34a 0%, #15803d 100%)",
        borderColor: "#4ade80",
        color: "#f0fdf4",
        boxShadow: "0 0 12px rgba(34, 197, 94, 0.25)",
      };
    }
    return {
      ...base,
      background: "linear-gradient(180deg, #3b82f6 0%, #2563eb 100%)",
      borderColor: "#93c5fd",
      color: "#eff6ff",
      boxShadow: "0 0 12px rgba(59, 130, 246, 0.3)",
    };
  }
  return {
    ...base,
    background: "color-mix(in srgb, var(--surface) 88%, transparent)",
    borderColor: "color-mix(in srgb, var(--muted) 45%, transparent)",
    color: "var(--muted)",
  };
}

export function parsePaxFromInput(raw: string): number {
  if (!raw.trim()) return 0;
  const n = parseInt(raw, 10);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

export function parsePaxPaymentsFromReservation(
  json: string | null | undefined,
  pax: number
): PaxPaymentMethod[] {
  if (pax <= 0) return [];
  if (!json) return Array.from({ length: pax }, () => "contanti" as const);
  try {
    const arr = JSON.parse(json) as unknown;
    if (!Array.isArray(arr)) return Array.from({ length: pax }, () => "contanti" as const);
    const out: PaxPaymentMethod[] = [];
    for (let i = 0; i < pax; i++) {
      const m = arr[i];
      out.push(m === "carta" ? "carta" : "contanti");
    }
    return out;
  } catch {
    return Array.from({ length: pax }, () => "contanti" as const);
  }
}

export function parsePaxPricesFromReservation(json: string | null | undefined, pax: number): number[] {
  if (pax <= 0) return [];
  if (!json) return Array.from({ length: pax }, () => 0);
  try {
    const arr = JSON.parse(json) as unknown;
    if (!Array.isArray(arr)) return Array.from({ length: pax }, () => 0);
    const out: number[] = [];
    for (let i = 0; i < pax; i++) {
      const v = arr[i];
      const n = typeof v === "number" ? v : Number(v);
      out.push(Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : 0);
    }
    return out;
  } catch {
    return Array.from({ length: pax }, () => 0);
  }
}
