"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import styles from "@/modules/club/ui/club.module.css";

export type CalendarEvent = {
  id: string;
  name: string;
  dateStart: string;
  dateEnd: string;
  status: "scheduled" | "open" | string;
  formatName: string | null;
};

const WEEKDAYS_IT = ["Lun", "Mar", "Mer", "Gio", "Ven", "Sab", "Dom"];

function startOfMonth(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), 1, 0, 0, 0, 0);
}
function endOfMonth(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth() + 1, 0, 23, 59, 59, 999);
}
function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}
function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0);
}

/** Lun=0 ... Dom=6 (settimana italiana) */
function isoWeekday(d: Date): number {
  const js = d.getDay(); // Dom=0..Sab=6
  return (js + 6) % 7;
}

function formatMonthLabel(d: Date): string {
  return d.toLocaleDateString("it-IT", { month: "long", year: "numeric" });
}

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

export function ClubCalendar({ events, clubSlug }: { events: CalendarEvent[]; clubSlug: string }) {
  const router = useRouter();
  const [anchor, setAnchor] = useState<Date>(() => {
    const t = new Date();
    return new Date(t.getFullYear(), t.getMonth(), 1, 0, 0, 0, 0);
  });
  const [selectedDayIso, setSelectedDayIso] = useState<string | null>(null);

  const today = useMemo(() => startOfDay(new Date()), []);

  // Costruisci la matrice 7×6 giorni (settimana lun-dom)
  const grid = useMemo(() => {
    const first = startOfMonth(anchor);
    const last = endOfMonth(anchor);
    const leading = isoWeekday(first);
    const gridStart = new Date(first);
    gridStart.setDate(first.getDate() - leading);

    const cells: { date: Date; inMonth: boolean }[] = [];
    for (let i = 0; i < 42; i++) {
      const d = new Date(gridStart);
      d.setDate(gridStart.getDate() + i);
      cells.push({
        date: d,
        inMonth: d.getMonth() === first.getMonth() && d.getFullYear() === first.getFullYear(),
      });
    }
    return { cells, first, last };
  }, [anchor]);

  // Index eventi per giorno (YYYY-MM-DD)
  const eventsByDay = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    for (const ev of events) {
      try {
        const d = new Date(ev.dateStart);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
        const arr = map.get(key) ?? [];
        arr.push(ev);
        map.set(key, arr);
      } catch {
        /* skip */
      }
    }
    return map;
  }, [events]);

  function dayKey(d: Date): string {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  function handleDayClick(key: string, dayEvents: CalendarEvent[]) {
    if (dayEvents.length === 0) {
      // Nessuna serata: click no-op (non apre niente)
      return;
    }
    if (dayEvents.length === 1) {
      // Una sola serata: apri direttamente il dettaglio
      router.push(`/app/club/${clubSlug}/serate/${dayEvents[0]!.id}`);
      return;
    }
    // Più serate stesso giorno: apri il pannello in basso per scegliere
    setSelectedDayIso((cur) => (cur === key ? null : key));
  }

  function goPrev() {
    setAnchor(new Date(anchor.getFullYear(), anchor.getMonth() - 1, 1));
    setSelectedDayIso(null);
  }
  function goNext() {
    setAnchor(new Date(anchor.getFullYear(), anchor.getMonth() + 1, 1));
    setSelectedDayIso(null);
  }
  function goToday() {
    const t = new Date();
    setAnchor(new Date(t.getFullYear(), t.getMonth(), 1));
    setSelectedDayIso(null);
  }

  const selectedEvents = selectedDayIso ? eventsByDay.get(selectedDayIso) ?? [] : [];

  return (
    <section className={styles.calendarRoot} aria-label="Calendario serate">
      <header className={styles.calendarHeader}>
        <div className={styles.calendarHeaderLeft}>
          <h2 className={styles.calendarTitle}>Calendario serate</h2>
          <span className={styles.calendarMonth}>{formatMonthLabel(anchor)}</span>
        </div>
        <div className={styles.calendarNav}>
          <button type="button" className={styles.calNavBtn} onClick={goPrev} aria-label="Mese precedente">
            ‹
          </button>
          <button type="button" className={styles.calTodayBtn} onClick={goToday}>
            Oggi
          </button>
          <button type="button" className={styles.calNavBtn} onClick={goNext} aria-label="Mese successivo">
            ›
          </button>
        </div>
      </header>

      <div className={styles.calWeekdays} aria-hidden>
        {WEEKDAYS_IT.map((w) => (
          <span key={w} className={styles.calWeekday}>
            {w}
          </span>
        ))}
      </div>

      <div className={styles.calGrid} role="grid">
        {grid.cells.map(({ date, inMonth }) => {
          const key = dayKey(date);
          const dayEvents = eventsByDay.get(key) ?? [];
          const isToday = sameDay(date, today);
          const isSelected = selectedDayIso === key;
          return (
            <button
              type="button"
              key={key + (inMonth ? "" : "-x")}
              className={[
                styles.calCell,
                !inMonth ? styles.calCellOut : "",
                isToday ? styles.calCellToday : "",
                isSelected ? styles.calCellSelected : "",
                dayEvents.length > 0 ? styles.calCellHasEvents : styles.calCellNoEvents,
              ]
                .filter(Boolean)
                .join(" ")}
              onClick={() => handleDayClick(key, dayEvents)}
              disabled={dayEvents.length === 0}
              aria-pressed={isSelected}
              aria-label={`${date.toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric" })}${
                dayEvents.length > 0 ? ` — ${dayEvents.length} serate` : ""
              }`}
            >
              <span className={styles.calCellNum}>{date.getDate()}</span>
              {dayEvents.length > 0 ? (
                <span className={styles.calCellChips}>
                  {dayEvents.slice(0, 1).map((ev) => {
                    const fmt = ev.formatName?.trim() || "Nessun Format";
                    return (
                      <span
                        key={ev.id}
                        className={styles.calChip}
                        data-status={ev.status}
                        title={`${ev.name} · ${fmt}`}
                      >
                        <span className={styles.calChipName}>{ev.name}</span>
                        <span
                          className={`${styles.calChipFormat}${ev.formatName?.trim() ? "" : " " + styles.calChipFormatEmpty}`}
                        >
                          {fmt}
                        </span>
                      </span>
                    );
                  })}
                  {dayEvents.length > 1 ? (
                    <span className={styles.calChipMore}>+{dayEvents.length - 1}</span>
                  ) : null}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {selectedDayIso ? (
        <div className={styles.calDayPanel}>
          <div className={styles.calDayPanelHead}>
            <span className={styles.calDayPanelDate}>
              {new Date(selectedDayIso + "T00:00:00").toLocaleDateString("it-IT", {
                weekday: "long",
                day: "numeric",
                month: "long",
                year: "numeric",
              })}
            </span>
            <button
              type="button"
              className={styles.calDayPanelClose}
              onClick={() => setSelectedDayIso(null)}
              aria-label="Chiudi dettaglio giorno"
            >
              ✕
            </button>
          </div>
          {selectedEvents.length === 0 ? (
            <p className={styles.calDayEmpty}>Nessuna serata programmata in questa data.</p>
          ) : (
            <ul className={styles.calDayList}>
              {selectedEvents.map((ev) => {
                const fmt = ev.formatName?.trim() || "Nessun Format";
                const isEmpty = !ev.formatName?.trim();
                return (
                  <li key={ev.id}>
                    <Link
                      href={`/app/club/${clubSlug}/serate/${ev.id}`}
                      className={styles.calDayItem}
                    >
                      <span className={styles.calDayItemTime}>{formatTime(ev.dateStart)}</span>
                      <span className={styles.calDayItemBody}>
                        <span className={styles.calDayItemName}>{ev.name}</span>
                        <span
                          className={`${styles.calDayItemFormat}${isEmpty ? " " + styles.calDayItemFormatEmpty : ""}`}
                        >
                          {fmt}
                        </span>
                      </span>
                      <span className={styles.calDayItemStatus} data-status={ev.status}>
                        {ev.status === "open" ? "Aperta" : "Programmata"}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : null}
    </section>
  );
}
