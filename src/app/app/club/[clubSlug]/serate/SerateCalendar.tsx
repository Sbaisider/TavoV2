"use client";

import { useMemo, useState } from "react";
import Link from "next/link";

/**
 * Vista calendario mensile delle serate (B.12). Riceve gli eventi GIÀ
 * filtrati dal parent (i filtri di lista valgono anche qui). Ogni serata è
 * un chip cliccabile → pagina dettaglio. Lun-dom, navigazione mese.
 */

type CalendarEvent = {
  id: string;
  name: string;
  dateStart: string;
  status: string;
};

const STATUS_CHIP: Record<string, { bg: string; color: string }> = {
  draft: { bg: "color-mix(in srgb, var(--muted) 25%, transparent)", color: "var(--muted)" },
  scheduled: { bg: "color-mix(in srgb, var(--accent) 18%, transparent)", color: "var(--accent)" },
  open: { bg: "rgba(34, 197, 94, 0.18)", color: "#86efac" },
  closed: { bg: "rgba(100, 116, 139, 0.32)", color: "var(--muted)" },
  cancelled: { bg: "rgba(239, 68, 68, 0.20)", color: "#fca5a5" },
};

const WEEKDAYS_IT = ["Lun", "Mar", "Mer", "Gio", "Ven", "Sab", "Dom"];

/** Chiave YYYY-MM-DD in ora locale (le serate vivono in Europe/Rome come il client). */
function dayKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** Celle del mese: dal lunedì della settimana del 1° al domenica dell'ultima. */
function buildMonthCells(monthAnchor: Date): Date[] {
  const first = new Date(monthAnchor.getFullYear(), monthAnchor.getMonth(), 1);
  // getDay(): 0=dom..6=sab → offset dal lunedì.
  const offset = (first.getDay() + 6) % 7;
  const start = new Date(first);
  start.setDate(first.getDate() - offset);

  const cells: Date[] = [];
  const cursor = new Date(start);
  // 6 settimane coprono ogni mese possibile; taglio l'ultima se interamente fuori mese.
  for (let i = 0; i < 42; i++) {
    cells.push(new Date(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }
  const lastWeek = cells.slice(35);
  if (lastWeek.every((d) => d.getMonth() !== monthAnchor.getMonth())) {
    return cells.slice(0, 35);
  }
  return cells;
}

export function SerateCalendar({
  clubSlug,
  events,
}: {
  clubSlug: string;
  events: CalendarEvent[];
}) {
  const [monthAnchor, setMonthAnchor] = useState(() => {
    const n = new Date();
    return new Date(n.getFullYear(), n.getMonth(), 1);
  });

  const eventsByDay = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    for (const ev of events) {
      const key = dayKey(new Date(ev.dateStart));
      const list = map.get(key) ?? [];
      list.push(ev);
      map.set(key, list);
    }
    return map;
  }, [events]);

  const cells = useMemo(() => buildMonthCells(monthAnchor), [monthAnchor]);
  const todayKey = dayKey(new Date());
  const monthLabel = monthAnchor.toLocaleDateString("it-IT", { month: "long", year: "numeric" });

  function shiftMonth(delta: number) {
    setMonthAnchor((m) => new Date(m.getFullYear(), m.getMonth() + delta, 1));
  }

  const navBtnStyle = {
    background: "var(--bg-elev)",
    color: "var(--text)",
    border: "1px solid var(--line)",
    borderRadius: "var(--r-s)",
    padding: "var(--space-1) var(--space-3)",
    cursor: "pointer",
    fontSize: 14,
  } as const;

  return (
    <div style={{ border: "1px solid var(--line)", borderRadius: "var(--r-m)", overflow: "hidden" }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "var(--space-3) var(--space-4)",
          background: "var(--bg-elev)",
          borderBottom: "1px solid var(--line)",
        }}
      >
        <span style={{ fontWeight: 700, textTransform: "capitalize" }}>{monthLabel}</span>
        <span style={{ display: "inline-flex", gap: "var(--space-2)" }}>
          <button type="button" style={navBtnStyle} onClick={() => shiftMonth(-1)} aria-label="Mese precedente">
            ←
          </button>
          <button
            type="button"
            style={navBtnStyle}
            onClick={() => {
              const n = new Date();
              setMonthAnchor(new Date(n.getFullYear(), n.getMonth(), 1));
            }}
          >
            Oggi
          </button>
          <button type="button" style={navBtnStyle} onClick={() => shiftMonth(1)} aria-label="Mese successivo">
            →
          </button>
        </span>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)" }}>
        {WEEKDAYS_IT.map((w) => (
          <div
            key={w}
            style={{
              padding: "var(--space-2)",
              textAlign: "center",
              fontSize: 12,
              fontWeight: 600,
              color: "var(--muted)",
              borderBottom: "1px solid var(--line)",
            }}
          >
            {w}
          </div>
        ))}
        {cells.map((d) => {
          const key = dayKey(d);
          const inMonth = d.getMonth() === monthAnchor.getMonth();
          const dayEvents = eventsByDay.get(key) ?? [];
          return (
            <div
              key={key}
              style={{
                minHeight: 96,
                padding: "var(--space-1) var(--space-2)",
                borderBottom: "1px solid var(--line)",
                borderRight: "1px solid var(--line)",
                opacity: inMonth ? 1 : 0.38,
                background: key === todayKey ? "color-mix(in srgb, var(--accent) 6%, transparent)" : undefined,
              }}
            >
              <div
                style={{
                  fontSize: 12,
                  fontWeight: key === todayKey ? 700 : 500,
                  color: key === todayKey ? "var(--accent)" : "var(--muted)",
                  marginBottom: 4,
                }}
              >
                {d.getDate()}
              </div>
              {dayEvents.map((ev) => {
                const chip = STATUS_CHIP[ev.status] ?? STATUS_CHIP.draft!;
                return (
                  <Link
                    key={ev.id}
                    href={`/app/club/${clubSlug}/serate/${ev.id}`}
                    title={ev.name}
                    style={{
                      display: "block",
                      fontSize: 12,
                      fontWeight: 600,
                      padding: "2px 6px",
                      marginBottom: 3,
                      borderRadius: 6,
                      background: chip.bg,
                      color: chip.color,
                      textDecoration: "none",
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                  >
                    {ev.name}
                  </Link>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}
