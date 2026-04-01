"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { CSSProperties } from "react";
import { SERATA_LIVE_SYNC, SERATA_RESERVATIONS_SYNC, type SerataSyncDetail } from "@/lib/serata-sync-events";
import styles from "../../../club.module.css";

function paxPayToggleStyle(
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

/** Stessi gradienti e bordo tratteggiato delle chip mappa live (foto riferimento RESERVED / ACTIVE). */
const SERATA_RESERVATION_LIST_ROW_RESERVED: Pick<CSSProperties, "background" | "border"> = {
  background: "linear-gradient(165deg, rgba(154, 52, 18, 0.88) 0%, rgba(91, 33, 14, 0.94) 100%)",
  border: "1px dashed rgba(251, 146, 60, 0.48)",
};

const SERATA_RESERVATION_LIST_ROW_SEATED: Pick<CSSProperties, "background" | "border"> = {
  background: "linear-gradient(165deg, rgba(113, 63, 18, 0.9) 0%, rgba(69, 26, 3, 0.95) 100%)",
  border: "1px dashed rgba(250, 204, 21, 0.5)",
};

type PaxPaymentMethod = "carta" | "contanti";

type Reservation = {
  id: string;
  eventId: string;
  venueTableId: string;
  guestName: string | null;
  pax: number;
  status: string;
  notes: string | null;
  prName?: string | null;
  zone?: string | null;
  paxPaymentJson?: string | null;
  paxPricesJson?: string | null;
  integrityState?: "VALID" | "INVALID";
  integrityIssues?: string[];
  operationalMatter?: "ACTIVE" | "CANCELLED" | "HISTORICAL";
};

type Table = {
  id: string;
  code: string;
  name: string | null;
  capacity: number | null;
  /** Allineato a `venue_tables.sort_order` quando presente. */
  sortOrder?: number;
};

type Props = {
  clubSlug: string;
  eventId: string;
  reservationsIntegritySummary?: {
    eventLocationId: string | null;
    validCount: number;
    invalidCount: number;
    historicalReservationCount?: number;
    operationalActiveReservationCount?: number;
    cancelledReservationCount?: number;
    venueTableIdsWithOperationalHold?: string[];
  } | null;
  initialReservations: Reservation[];
  tables: Table[];
  canManage: boolean;
};

function formatPaxPaymentsSummary(
  json: string | null | undefined,
  pax: number
): string | null {
  if (!json || pax <= 0) return null;
  try {
    const arr = JSON.parse(json) as unknown;
    if (!Array.isArray(arr)) return null;
    let carta = 0;
    let contanti = 0;
    for (const x of arr) {
      if (x === "carta") carta++;
      else if (x === "contanti") contanti++;
    }
    const parts: string[] = [];
    if (carta) parts.push(`carta ×${carta}`);
    if (contanti) parts.push(`contanti ×${contanti}`);
    return parts.length ? parts.join(", ") : null;
  } catch {
    return null;
  }
}

function parsePaxFromInput(raw: string): number {
  if (!raw.trim()) return 0;
  const n = parseInt(raw, 10);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function parsePaxPaymentsFromReservation(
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

function parsePaxPricesFromReservation(json: string | null | undefined, pax: number): number[] {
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

function formatPaxPricesTotalSummary(json: string | null | undefined, pax: number): string | null {
  if (!json || pax <= 0) return null;
  try {
    const arr = JSON.parse(json) as unknown;
    if (!Array.isArray(arr)) return null;
    let sum = 0;
    for (let i = 0; i < Math.min(pax, arr.length); i++) {
      const v = arr[i];
      const n = typeof v === "number" ? v : Number(v);
      if (Number.isFinite(n) && n > 0) sum += n;
    }
    if (sum <= 0) return null;
    return `Tot. € ${sum.toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  } catch {
    return null;
  }
}

export function EventTavoliSection({
  clubSlug,
  eventId,
  reservationsIntegritySummary,
  initialReservations,
  tables,
  canManage,
}: Props) {
  const router = useRouter();
  const [reservations, setReservations] = useState<Reservation[]>(initialReservations);

  useEffect(() => {
    setReservations(initialReservations);
  }, [initialReservations]);

  useEffect(() => {
    async function refetchReservationsFromApi() {
      try {
        const res = await fetch(
          `/api/club/${encodeURIComponent(clubSlug)}/reservations?eventId=${encodeURIComponent(eventId)}`,
          { credentials: "same-origin" }
        );
        const json = await res.json();
        if (json?.ok && json?.data?.reservations && Array.isArray(json.data.reservations)) {
          setReservations(json.data.reservations);
        }
      } catch {
        /* ignore */
      }
    }
    const onReservationsSync = (e: Event) => {
      const ce = e as CustomEvent<SerataSyncDetail>;
      if (ce.detail?.eventId !== eventId) return;
      void refetchReservationsFromApi();
    };
    window.addEventListener(SERATA_RESERVATIONS_SYNC, onReservationsSync);
    return () => window.removeEventListener(SERATA_RESERVATIONS_SYNC, onReservationsSync);
  }, [clubSlug, eventId]);

  function notifyLiveSync() {
    window.dispatchEvent(new CustomEvent<SerataSyncDetail>(SERATA_LIVE_SYNC, { detail: { eventId } }));
  }
  const [guestName, setGuestName] = useState("");
  const [pax, setPax] = useState("");
  const [paxPaymentMethods, setPaxPaymentMethods] = useState<PaxPaymentMethod[]>([]);
  const [paxPrices, setPaxPrices] = useState<number[]>([]);
  const [bulkAllPrice, setBulkAllPrice] = useState("");
  const [notes, setNotes] = useState("");
  const [prName, setPrName] = useState("");
  const [zone, setZone] = useState("");
  const [venueTableId, setVenueTableId] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const tablesSortedForSelect = useMemo(
    () =>
      [...tables].sort(
        (a, b) =>
          (a.sortOrder ?? 0) - (b.sortOrder ?? 0) ||
          a.code.localeCompare(b.code, "it", { numeric: true })
      ),
    [tables]
  );

  function syncPaxArraysLength(nextPax: number) {
    setPaxPaymentMethods((prev) => {
      const next = prev.slice(0, nextPax);
      while (next.length < nextPax) {
        next.push("contanti");
      }
      return next;
    });
    setPaxPrices((prev) => {
      const next = prev.slice(0, nextPax);
      while (next.length < nextPax) {
        next.push(0);
      }
      return next;
    });
  }

  const paxNumForForm = parsePaxFromInput(pax);

  function setAllPaxPayment(method: PaxPaymentMethod) {
    const n = paxNumForForm;
    if (n <= 0) return;
    setPaxPaymentMethods(Array.from({ length: n }, () => method));
  }

  function applyBulkPriceToAllPax() {
    const n = paxNumForForm;
    if (n <= 0) return;
    const raw = bulkAllPrice.trim().replace(",", ".");
    const v = parseFloat(raw);
    if (!Number.isFinite(v) || v < 0) return;
    const rounded = Math.round(v * 100) / 100;
    setPaxPrices(Array.from({ length: n }, () => rounded));
  }

  const paxPaymentCartaCount =
    paxNumForForm > 0
      ? paxPaymentMethods.slice(0, paxNumForForm).filter((m) => m === "carta").length
      : 0;
  const paxPaymentContantiCount = paxNumForForm - paxPaymentCartaCount;

  const paxPricesSubtotal =
    paxNumForForm > 0
      ? paxPrices.slice(0, paxNumForForm).reduce((a, b) => a + (Number.isFinite(b) ? b : 0), 0)
      : 0;

  function resetCreateForm() {
    setGuestName("");
    setPax("");
    setPaxPaymentMethods([]);
    setPaxPrices([]);
    setBulkAllPrice("");
    setNotes("");
    setPrName("");
    setZone("");
    setVenueTableId("");
    setEditingId(null);
  }

  function beginEdit(r: Reservation) {
    setActionError(null);
    setError(null);
    setEditingId(r.id);
    setVenueTableId(r.venueTableId);
    setGuestName(r.guestName ?? "");
    setPax(r.pax > 0 ? String(r.pax) : "");
    setPaxPaymentMethods(parsePaxPaymentsFromReservation(r.paxPaymentJson, r.pax));
    setPaxPrices(parsePaxPricesFromReservation(r.paxPricesJson, r.pax));
    setBulkAllPrice("");
    setNotes(r.notes ?? "");
    setPrName(r.prName ?? "");
    setZone(r.zone ?? "");
  }

  async function handleDeleteReservation(id: string) {
    setActionError(null);
    if (!window.confirm("Eliminare questa prenotazione? L’operazione non è reversibile.")) {
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch(
        `/api/club/${encodeURIComponent(clubSlug)}/reservations/${encodeURIComponent(id)}`,
        { method: "DELETE", credentials: "same-origin" }
      );
      const data = await res.json();
      if (data?.ok) {
        setReservations((prev) => prev.filter((x) => x.id !== id));
        if (editingId === id) resetCreateForm();
        notifyLiveSync();
        router.refresh();
        return;
      }
      const err = data?.error;
      const msg =
        typeof err === "object" && err?.message
          ? err.message
          : typeof err === "string"
            ? err
            : "Errore durante l’eliminazione";
      setActionError(msg);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmitReservation(e: React.FormEvent) {
    e.preventDefault();
    if (!venueTableId.trim()) return;
    setError(null);
    setActionError(null);
    setSubmitting(true);
    const paxNum = parsePaxFromInput(pax);
    const payload = {
      venueTableId: venueTableId.trim(),
      guestName: guestName.trim() || null,
      pax: paxNum,
      notes: notes.trim() || null,
      prName: prName.trim() || null,
      zone: zone.trim() || null,
      paxPaymentMethods: paxNum > 0 ? paxPaymentMethods.slice(0, paxNum) : undefined,
      paxPrices: paxNum > 0 ? paxPrices.slice(0, paxNum) : undefined,
    };
    try {
      if (editingId) {
        const res = await fetch(
          `/api/club/${encodeURIComponent(clubSlug)}/reservations/${encodeURIComponent(editingId)}`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
            credentials: "same-origin",
          }
        );
        const data = await res.json();
        if (data?.ok && data?.data) {
          const updated = data.data as Reservation;
          setReservations((prev) =>
            prev.map((x) =>
              x.id === editingId
                ? {
                    ...updated,
                    integrityState: updated.integrityState ?? "VALID",
                    integrityIssues: updated.integrityIssues ?? [],
                  }
                : x
            )
          );
          resetCreateForm();
          router.refresh();
          return;
        }
        const err = data?.error;
        const msg =
          typeof err === "object" && err?.message
            ? err.message
            : typeof err === "string"
              ? err
              : "Errore durante il salvataggio";
        setError(msg);
        return;
      }

      const res = await fetch(`/api/club/${encodeURIComponent(clubSlug)}/reservations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...payload,
          eventId,
        }),
        credentials: "same-origin",
      });
      const data = await res.json();
      if (data?.ok && data?.data) {
        const created = data.data as Reservation;
        setReservations((prev) => [
          ...prev,
          {
            ...created,
            integrityState: created.integrityState ?? "VALID",
            integrityIssues: created.integrityIssues ?? [],
          },
        ]);
        resetCreateForm();
        notifyLiveSync();
        router.refresh();
        return;
      }
      const err = data?.error;
      const msg =
        typeof err === "object" && err?.message
          ? err.message
          : typeof err === "string"
            ? err
            : "Errore durante la creazione";
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section aria-labelledby="tavoli-heading" style={{ marginTop: "var(--space-8)" }}>
      <h2 id="tavoli-heading" className={styles.cardTitle} style={{ marginBottom: "var(--space-4)", fontSize: "1.1rem" }}>
        Tavoli e prenotazioni
      </h2>
      {reservationsIntegritySummary &&
        (reservationsIntegritySummary.historicalReservationCount ??
          reservationsIntegritySummary.invalidCount) > 0 && (
        <p
          className={styles.pageDesc}
          style={{
            marginBottom: "var(--space-3)",
            padding: "var(--space-2) var(--space-3)",
            borderRadius: "var(--r-m)",
            background: "color-mix(in srgb, var(--error, #f87171) 12%, transparent)",
            color: "var(--error, #f87171)",
          }}
        >
          Attenzione:{" "}
          {reservationsIntegritySummary.historicalReservationCount ??
            reservationsIntegritySummary.invalidCount}{" "}
          prenotazione/i con operationalMatter HISTORICAL (non operative).
        </p>
      )}
      {reservations.length === 0 ? (
        <p className={styles.pageDesc}>Nessuna prenotazione per questa serata.</p>
      ) : (
        <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
          {reservations.map((r) => {
            const paySummary = formatPaxPaymentsSummary(r.paxPaymentJson, r.pax);
            const priceTotalSummary = formatPaxPricesTotalSummary(r.paxPricesJson, r.pax);
            const isEditingRow = editingId === r.id;
            const statusListColors =
              r.status === "SEATED"
                ? SERATA_RESERVATION_LIST_ROW_SEATED
                : r.status === "RESERVED"
                  ? SERATA_RESERVATION_LIST_ROW_RESERVED
                  : { background: "var(--surface)", border: undefined };
            return (
            <li
              key={r.id}
              style={{
                padding: "var(--space-2) var(--space-3)",
                background: statusListColors.background,
                borderRadius: "var(--r-m)",
                marginBottom: "var(--space-2)",
                fontSize: 14,
                border: isEditingRow
                  ? "1px solid color-mix(in srgb, var(--accent, #60a5fa) 45%, transparent)"
                  : statusListColors.border,
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "flex-start",
                  gap: "var(--space-3)",
                }}
              >
                <div style={{ minWidth: 0 }}>
                  Tavolo {tables.find((t) => t.id === r.venueTableId)?.code ?? r.venueTableId}
                  {r.guestName ? ` — ${r.guestName}` : ""}
                  {r.pax > 0 ? ` (${r.pax} pax)` : ""}
                  {r.prName ? (
                    <span style={{ color: "var(--muted)", marginLeft: "var(--space-2)" }}>
                      PR: {r.prName}
                    </span>
                  ) : null}
                  {r.zone ? (
                    <span style={{ color: "var(--muted)", marginLeft: "var(--space-2)" }}>
                      Zona: {r.zone}
                    </span>
                  ) : null}
                  {paySummary ? (
                    <span style={{ display: "block", marginTop: "var(--space-1)", color: "var(--muted)", fontSize: 13 }}>
                      Pagamento pax: {paySummary}
                    </span>
                  ) : null}
                  <span style={{ color: "var(--muted)", marginLeft: "var(--space-2)" }}>
                    {r.status === "SEATED" ? "ACTIVE" : r.status}
                  </span>
                  {r.operationalMatter === "HISTORICAL" && (
                    <span
                      style={{
                        display: "block",
                        marginTop: "var(--space-1)",
                        fontSize: 12,
                        color: "var(--error, #f87171)",
                      }}
                      title={(r.integrityIssues ?? []).join(", ")}
                    >
                      operationalMatter HISTORICAL — non operativa
                    </span>
                  )}
                  {r.operationalMatter === "CANCELLED" && (
                    <span
                      style={{
                        display: "block",
                        marginTop: "var(--space-1)",
                        fontSize: 12,
                        color: "var(--muted)",
                      }}
                    >
                      operationalMatter CANCELLED — non operativa
                    </span>
                  )}
                </div>
                {canManage && (
                  <div
                    style={{
                      display: "flex",
                      flexShrink: 0,
                      gap: "var(--space-1)",
                      flexWrap: "wrap",
                      justifyContent: "flex-end",
                    }}
                  >
                    {r.operationalMatter === "ACTIVE" && (
                      <button
                        type="button"
                        className="btn"
                        style={{ height: 40, minHeight: 40, fontSize: 13, padding: "0 14px" }}
                        onClick={() => beginEdit(r)}
                        disabled={submitting}
                      >
                        Modifica
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn"
                      style={{
                        height: 40,
                        minHeight: 40,
                        fontSize: 13,
                        padding: "0 14px",
                        color: "var(--error, #f87171)",
                        borderColor: "color-mix(in srgb, var(--error, #f87171) 35%, var(--line))",
                      }}
                      onClick={() => void handleDeleteReservation(r.id)}
                      disabled={submitting}
                    >
                      Elimina
                    </button>
                  </div>
                )}
              </div>
            </li>
            );
          })}
        </ul>
      )}
      {actionError && (
        <p style={{ color: "var(--error, #ef4444)", fontSize: 14, marginTop: "var(--space-2)" }}>
          {actionError}
        </p>
      )}

      {canManage && tables.length > 0 && (
        <div
          className={`${styles.card} ${styles.serataEventDetailCard} ${styles.serataReservationShell}`}
        >
          <h3 className={styles.serataReservationHead}>
            {editingId ? "Modifica prenotazione" : "Nuova prenotazione"}
          </h3>
          <form
            onSubmit={handleSubmitReservation}
            className={styles.formStack}
            style={{
              maxWidth: paxNumForForm > 8 ? "min(36rem, 100%)" : "100%",
              marginTop: 0,
            }}
          >
            <div className={styles.field}>
              <label className={styles.serataFieldLabel} htmlFor="event-tavoli-table">
                Tavolo
              </label>
              <select
                id="event-tavoli-table"
                className={styles.fieldSelect}
                value={venueTableId}
                onChange={(e) => setVenueTableId(e.target.value)}
                required
              >
                <option value="">Seleziona tavolo</option>
                {tablesSortedForSelect.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.code}
                    {t.name ? ` — ${t.name}` : ""}
                  </option>
                ))}
              </select>
            </div>
            <div className={styles.field}>
              <label className={styles.serataFieldLabel} htmlFor="event-tavoli-guest">
                Cliente
              </label>
              <input
                id="event-tavoli-guest"
                type="text"
                className={styles.fieldInput}
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                placeholder="Nome cliente"
              />
            </div>
            <div className={styles.field}>
              <label className={styles.serataFieldLabel} htmlFor="event-tavoli-zone">
                Zona
              </label>
              <input
                id="event-tavoli-zone"
                type="text"
                className={styles.fieldInput}
                value={zone}
                onChange={(e) => setZone(e.target.value)}
                placeholder="In che zona si trova"
                autoComplete="off"
              />
            </div>
            <div className={styles.field}>
              <label className={styles.serataFieldLabel} htmlFor="event-tavoli-pr">
                Nome PR
              </label>
              <input
                id="event-tavoli-pr"
                type="text"
                className={styles.fieldInput}
                value={prName}
                onChange={(e) => setPrName(e.target.value)}
                placeholder="Nome PR"
                autoComplete="off"
              />
            </div>
            <div className={styles.field}>
              <label className={styles.serataFieldLabel} htmlFor="event-tavoli-pax">
                Pax
              </label>
              <input
                id="event-tavoli-pax"
                type="number"
                min={0}
                className={styles.fieldInput}
                value={pax}
                onChange={(e) => {
                  const v = e.target.value;
                  setPax(v);
                  syncPaxArraysLength(parsePaxFromInput(v));
                }}
                placeholder="0"
              />
            </div>
            {paxNumForForm > 0 && (
              <fieldset
                style={{
                  border: "1px solid color-mix(in srgb, var(--muted) 35%, transparent)",
                  borderRadius: "var(--r-m)",
                  padding: "var(--space-3)",
                  margin: 0,
                }}
              >
                <legend className={styles.serataFieldLabel} style={{ padding: "0 var(--space-1)" }}>
                  Pagamento per pax
                </legend>
                <div style={{ marginBottom: "var(--space-3)" }}>
                  <p className={styles.pageDesc} style={{ margin: "0 0 6px", fontSize: 12 }}>
                    {paxPaymentCartaCount} carta · {paxPaymentContantiCount} contanti
                  </p>
                  <p
                    style={{
                      margin: 0,
                      fontSize: "1.05rem",
                      fontWeight: 700,
                      letterSpacing: "0.02em",
                    }}
                  >
                    Prezzo totale:{" "}
                    {paxPricesSubtotal.toLocaleString("it-IT", {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}{" "}
                    €
                  </p>
                </div>
                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    alignItems: "center",
                    gap: "var(--space-2)",
                    marginBottom: "var(--space-2)",
                  }}
                >
                  <span style={{ fontSize: 12, color: "var(--muted)", fontWeight: 600 }}>
                    Metodo per tutti:
                  </span>
                  <div style={{ display: "flex", gap: 6, minWidth: 0, flex: "1 1 200px", maxWidth: 280 }}>
                    <button
                      type="button"
                      aria-pressed={paxPaymentContantiCount === paxNumForForm && paxNumForForm > 0}
                      style={paxPayToggleStyle("contanti", paxPaymentContantiCount === paxNumForForm && paxNumForForm > 0)}
                      onClick={() => setAllPaxPayment("contanti")}
                      disabled={submitting}
                    >
                      💵 Contanti
                    </button>
                    <button
                      type="button"
                      aria-pressed={paxPaymentCartaCount === paxNumForForm && paxNumForForm > 0}
                      style={paxPayToggleStyle("carta", paxPaymentCartaCount === paxNumForForm && paxNumForForm > 0)}
                      onClick={() => setAllPaxPayment("carta")}
                      disabled={submitting}
                    >
                      💳 Carta
                    </button>
                  </div>
                </div>
                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    alignItems: "center",
                    gap: "var(--space-2)",
                    marginBottom: "var(--space-3)",
                  }}
                >
                  <label
                    htmlFor="event-tavoli-unit-price"
                    style={{ fontSize: 12, color: "var(--muted)", fontWeight: 600 }}
                  >
                    Prezzo unitario per tutti (€)
                  </label>
                  <input
                    id="event-tavoli-unit-price"
                    type="text"
                    inputMode="decimal"
                    className={styles.fieldInput}
                    value={bulkAllPrice}
                    onChange={(e) => setBulkAllPrice(e.target.value)}
                    placeholder="es. 25,00"
                    autoComplete="off"
                    style={{ maxWidth: "7.5rem", fontSize: 13, padding: "6px 10px", minHeight: 36 }}
                  />
                  <button
                    type="button"
                    className="btn"
                    style={{ height: 36, minHeight: 36, fontSize: 12, padding: "0 14px" }}
                    onClick={applyBulkPriceToAllPax}
                    disabled={submitting || paxNumForForm <= 0}
                  >
                    Applica a tutti
                  </button>
                </div>
                <div
                  style={{
                    maxHeight: "min(260px, 42vh)",
                    overflowY: "auto",
                    overflowX: "hidden",
                    padding: "var(--space-2)",
                    borderRadius: "var(--r-m)",
                    background: "color-mix(in srgb, var(--surface) 65%, transparent)",
                  }}
                >
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fill, minmax(8.25rem, 1fr))",
                      gap: "var(--space-2)",
                      alignItems: "stretch",
                    }}
                  >
                    {Array.from({ length: paxNumForForm }, (_, i) => {
                      const method = paxPaymentMethods[i] ?? "contanti";
                      return (
                      <div key={i} style={{ display: "flex", flexDirection: "column", gap: 6, minWidth: 0 }}>
                        <span
                          style={{
                            fontSize: 11,
                            color: "var(--muted)",
                            fontWeight: 600,
                            letterSpacing: "0.02em",
                          }}
                        >
                          #{i + 1}
                        </span>
                        <div
                          role="group"
                          aria-label={`Pagamento pax ${i + 1}`}
                          style={{ display: "flex", gap: 6, width: "100%" }}
                        >
                          <button
                            type="button"
                            id={`event-tavoli-pax-pay-c-${i}`}
                            aria-label={`Pax ${i + 1}: contanti`}
                            title="Contanti"
                            aria-pressed={method === "contanti"}
                            style={paxPayToggleStyle("contanti", method === "contanti", true)}
                            onClick={() => {
                              setPaxPaymentMethods((prev) => {
                                const next = [...prev];
                                while (next.length <= i) next.push("contanti");
                                next[i] = "contanti";
                                return next;
                              });
                            }}
                            disabled={submitting}
                          >
                            💵
                          </button>
                          <button
                            type="button"
                            id={`event-tavoli-pax-pay-k-${i}`}
                            aria-label={`Pax ${i + 1}: carta`}
                            title="Carta"
                            aria-pressed={method === "carta"}
                            style={paxPayToggleStyle("carta", method === "carta", true)}
                            onClick={() => {
                              setPaxPaymentMethods((prev) => {
                                const next = [...prev];
                                while (next.length <= i) next.push("contanti");
                                next[i] = "carta";
                                return next;
                              });
                            }}
                            disabled={submitting}
                          >
                            💳
                          </button>
                        </div>
                        <input
                          id={`event-tavoli-pax-price-${i}`}
                          type="number"
                          min={0}
                          step={0.01}
                          className={styles.fieldInput}
                          aria-label={`Importo € pax ${i + 1}`}
                          placeholder="€"
                          value={paxPrices[i] ?? 0}
                          onChange={(e) => {
                            const raw = e.target.value;
                            const v = raw === "" ? 0 : parseFloat(raw);
                            setPaxPrices((prev) => {
                              const next = [...prev];
                              while (next.length <= i) next.push(0);
                              next[i] =
                                Number.isFinite(v) && v >= 0 ? Math.round(v * 100) / 100 : 0;
                              return next;
                            });
                          }}
                          style={{
                            fontSize: 12,
                            padding: "6px 8px",
                            minHeight: 34,
                            width: "100%",
                          }}
                        />
                      </div>
                      );
                    })}
                  </div>
                </div>
              </fieldset>
            )}
            <div className={styles.field}>
              <label className={styles.serataFieldLabel} htmlFor="event-tavoli-notes">
                Note
              </label>
              <input
                id="event-tavoli-notes"
                type="text"
                className={styles.fieldInput}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Note"
              />
            </div>
            {error && (
              <p style={{ color: "var(--error, #ef4444)", fontSize: 14 }}>{error}</p>
            )}
            <div style={{ display: "flex", gap: "var(--space-2)", flexWrap: "wrap" }}>
              <button type="submit" className="btn btn-primary" disabled={submitting}>
                {submitting ? "Salvataggio…" : editingId ? "Salva modifiche" : "Crea prenotazione"}
              </button>
              {editingId ? (
                <button
                  type="button"
                  className="btn"
                  style={{ height: 46, fontSize: "0.95rem" }}
                  disabled={submitting}
                  onClick={() => {
                    setError(null);
                    resetCreateForm();
                  }}
                >
                  Annulla
                </button>
              ) : null}
            </div>
          </form>
        </div>
      )}
    </section>
  );
}
