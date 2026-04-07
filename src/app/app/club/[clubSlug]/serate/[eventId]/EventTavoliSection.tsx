"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { useBodyScrollLock } from "@/lib/body-scroll-lock";
import { SERATA_LIVE_SYNC, SERATA_RESERVATIONS_SYNC, type SerataSyncDetail } from "@/lib/serata-sync-events";
import styles from "../../../club.module.css";
import cardStyles from "./SerataReservationRow.module.css";
import { UnifiedVenueTableModal } from "@/components/floor-plan/UnifiedVenueTableModal";
import { SerataReservationFormBody } from "./SerataReservationFormBody";
import { parsePaxFromInput, type PaxPaymentMethod } from "./serataReservationFormShared";
import { sumPaxPricesFromReservationJson } from "@/lib/pax-prices-total";

function reservationStatusLabel(status: string): string {
  if (status === "RESERVED") return "Prenotato";
  if (status === "SEATED") return "Arrivato";
  if (status === "FREE") return "Libero";
  return status;
}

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

function reservationTableCode(tables: Table[], venueTableId: string): string {
  return tables.find((t) => t.id === venueTableId)?.code ?? venueTableId;
}

function groupReservationsByZoneKey(
  reservations: Reservation[],
  tables: Table[]
): { heading: string; items: Reservation[] }[] {
  const groups = new Map<string, Reservation[]>();
  for (const r of reservations) {
    const raw = r.zone?.trim() ?? "";
    const key = raw.length > 0 ? raw : "__none__";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(r);
  }
  const keys = [...groups.keys()]
    .filter((k) => k !== "__none__")
    .sort((a, b) => a.localeCompare(b, "it", { numeric: true }));
  if (groups.has("__none__")) keys.push("__none__");
  for (const k of keys) {
    groups.get(k)!.sort((a, b) =>
      reservationTableCode(tables, a.venueTableId).localeCompare(
        reservationTableCode(tables, b.venueTableId),
        "it",
        { numeric: true }
      )
    );
  }
  return keys.map((k) => ({
    heading: k === "__none__" ? "Senza zona" : k,
    items: groups.get(k)!,
  }));
}

type Props = {
  clubSlug: string;
  eventId: string;
  /** Nomi zona dalla sede serata (Sedi). */
  locationZoneNames?: string[];
  /** Messaggio se la serata non ha sede (select zona disabilitata). */
  zoneConfigHint?: string | null;
  /** Solo con vista «Elenco»: raggruppa la lista per zona. */
  groupReservationsByZone?: boolean;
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

export function EventTavoliSection({
  clubSlug,
  eventId,
  locationZoneNames = [],
  zoneConfigHint = null,
  groupReservationsByZone = false,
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
  const [editingReservation, setEditingReservation] = useState<Reservation | null>(null);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [modalMounted, setModalMounted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => setModalMounted(true), []);
  useBodyScrollLock(createModalOpen);

  useEffect(() => {
    if (!createModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !submitting) {
        e.preventDefault();
        setCreateModalOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [createModalOpen, submitting]);

  const tablesSortedForSelect = useMemo(
    () =>
      [...tables].sort(
        (a, b) =>
          (a.sortOrder ?? 0) - (b.sortOrder ?? 0) ||
          a.code.localeCompare(b.code, "it", { numeric: true })
      ),
    [tables]
  );

  const zoneGroups = useMemo(
    () => (groupReservationsByZone ? groupReservationsByZoneKey(reservations, tables) : null),
    [groupReservationsByZone, reservations, tables]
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
        if (editingReservation?.id === id) setEditingReservation(null);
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

  function renderReservationRow(r: Reservation) {
    const paySummary = formatPaxPaymentsSummary(r.paxPaymentJson, r.pax);
    const priceTotal = sumPaxPricesFromReservationJson(r.paxPricesJson ?? null, r.pax);
    const statusLabel = reservationStatusLabel(r.status);
    const tableCode = tables.find((t) => t.id === r.venueTableId)?.code ?? r.venueTableId;
    const rootTone =
      r.status === "RESERVED"
        ? cardStyles.rootReserved
        : r.status === "SEATED"
          ? cardStyles.rootSeated
          : cardStyles.rootNeutral;
    const dataStatus =
      r.status === "RESERVED" ? "reserved" : r.status === "SEATED" ? "seated" : "other";
    const accentRailTone =
      r.status === "RESERVED"
        ? cardStyles.accentRailReserved
        : r.status === "SEATED"
          ? cardStyles.accentRailSeated
          : cardStyles.accentRailNeutral;
    return (
      <li
        key={r.id}
        className={`${cardStyles.root} ${rootTone}`}
        data-status={dataStatus}
      >
        <div aria-hidden className={`${cardStyles.accentRail} ${accentRailTone}`} />
        <div aria-hidden className={cardStyles.watermarkWrap}>
          <span className={cardStyles.watermarkText}>{statusLabel}</span>
        </div>
        <div className={cardStyles.row}>
          <div className={cardStyles.main}>
            <span
              style={{
                position: "absolute",
                width: 1,
                height: 1,
                padding: 0,
                margin: -1,
                overflow: "hidden",
                clip: "rect(0, 0, 0, 0)",
                whiteSpace: "nowrap",
                border: 0,
              }}
            >
              Stato prenotazione: {statusLabel}
            </span>
            <div className={cardStyles.primaryLine}>
              Tavolo <span className={cardStyles.tableCode}>{tableCode}</span>
              {r.guestName ? ` — ${r.guestName}` : ""}
              {r.pax > 0 ? ` (${r.pax} pax)` : ""}
              {r.prName ? (
                <span className={cardStyles.metaInline}>PR: {r.prName}</span>
              ) : null}
              {r.zone ? (
                <span className={cardStyles.metaInline}>Zona: {r.zone}</span>
              ) : null}
            </div>
            {paySummary ? <span className={cardStyles.paymentLine}>Pagamento pax: {paySummary}</span> : null}
            {priceTotal != null ? (
              <span className={cardStyles.priceLine}>
                Prezzo totale: €{" "}
                {priceTotal.toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
            ) : null}
            {r.operationalMatter === "HISTORICAL" && (
              <span
                className={cardStyles.warnLine}
                style={{ color: "var(--error, #f87171)" }}
                title={(r.integrityIssues ?? []).join(", ")}
              >
                operationalMatter HISTORICAL — non operativa
              </span>
            )}
            {r.operationalMatter === "CANCELLED" && (
              <span className={cardStyles.warnLine} style={{ color: "var(--muted)" }}>
                operationalMatter CANCELLED — non operativa
              </span>
            )}
          </div>
          {canManage && (
            <div className={cardStyles.actions}>
              {r.operationalMatter === "ACTIVE" && (
                <button
                  type="button"
                  className={cardStyles.btnTech}
                  onClick={() => {
                    setActionError(null);
                    setEditingReservation(r);
                  }}
                  disabled={submitting}
                >
                  Modifica
                </button>
              )}
              <button
                type="button"
                className={`${cardStyles.btnTech} ${cardStyles.btnTechDanger}`}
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
  }

  async function handleSubmitReservation(e: FormEvent) {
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
        setCreateModalOpen(false);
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

  function closeCreateModal() {
    if (submitting) return;
    setCreateModalOpen(false);
  }

  return (
    <>
      <section
        aria-labelledby="tavoli-heading"
        style={{
          marginTop: "var(--space-8)",
          ...(editingReservation
            ? { pointerEvents: "none" as const, userSelect: "none" as const }
            : {}),
        }}
      >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "var(--space-3)",
          flexWrap: "wrap",
          marginBottom: "var(--space-4)",
        }}
      >
        <h2 id="tavoli-heading" className={styles.cardTitle} style={{ margin: 0, fontSize: "1.1rem" }}>
          Tavoli e prenotazioni
        </h2>
        {canManage && tables.length > 0 ? (
          <button
            type="button"
            className="btn btn-primary"
            style={{
              minHeight: 44,
              padding: "0 var(--space-4)",
              fontSize: "0.95rem",
              fontWeight: 600,
              boxShadow: "0 0 24px color-mix(in srgb, var(--accent) 28%, transparent)",
            }}
            onClick={() => {
              setError(null);
              setCreateModalOpen(true);
            }}
          >
            Nuova prenotazione
          </button>
        ) : null}
      </div>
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
      ) : groupReservationsByZone && zoneGroups ? (
        <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-6)" }}>
          {zoneGroups.map((g) => (
            <div key={g.heading}>
              <h3
                className={styles.serataFieldLabel}
                style={{
                  margin: "0 0 var(--space-2)",
                  fontSize: "0.72rem",
                  letterSpacing: "0.08em",
                  color: "var(--accent)",
                }}
              >
                {g.heading}
              </h3>
              <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>{g.items.map((r) => renderReservationRow(r))}</ul>
            </div>
          ))}
        </div>
      ) : (
        <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
          {reservations.map((r) => renderReservationRow(r))}
        </ul>
      )}
      {actionError && (
        <p style={{ color: "var(--error, #ef4444)", fontSize: 14, marginTop: "var(--space-2)" }}>
          {actionError}
        </p>
      )}

      </section>
      {modalMounted &&
        createModalOpen &&
        createPortal(
          <div
            role="presentation"
            style={{
              position: "fixed",
              inset: 0,
              zIndex: 1000,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: "var(--space-4)",
              background: "rgba(0, 0, 0, 0.55)",
              boxSizing: "border-box",
            }}
            onMouseDown={(ev) => {
              if (ev.target === ev.currentTarget && !submitting) closeCreateModal();
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="event-tavoli-new-modal-title"
              className={`${styles.card} ${styles.serataEventDetailCard} ${styles.serataReservationShell}`}
              style={{
                width: "100%",
                maxWidth: "min(52rem, 100%)",
                maxHeight: "min(90vh, 720px)",
                overflowY: "auto",
                position: "relative",
                margin: "auto",
              }}
              onMouseDown={(e) => e.stopPropagation()}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "flex-start",
                  justifyContent: "space-between",
                  gap: "var(--space-3)",
                  marginBottom: "var(--space-4)",
                  paddingBottom: "var(--space-3)",
                  borderBottom: "1px solid color-mix(in srgb, var(--line) 70%, transparent)",
                }}
              >
                <h3
                  id="event-tavoli-new-modal-title"
                  className={styles.serataReservationHead}
                  style={{ margin: 0, flex: 1 }}
                >
                  Nuova prenotazione
                </h3>
                <button
                  type="button"
                  className="btn small"
                  aria-label="Chiudi"
                  disabled={submitting}
                  onClick={closeCreateModal}
                  style={{ flexShrink: 0 }}
                >
                  ✕
                </button>
              </div>
              <SerataReservationFormBody
                modalLayout
                idPrefix="event-tavoli-new"
                tablesSortedForSelect={tablesSortedForSelect}
                venueTableId={venueTableId}
                setVenueTableId={setVenueTableId}
                clienteFieldLabel="Nome prenotazione / ospite"
                guestName={guestName}
                setGuestName={setGuestName}
                zone={zone}
                setZone={setZone}
                prName={prName}
                setPrName={setPrName}
                pax={pax}
                onPaxInputChange={(v) => {
                  setPax(v);
                  syncPaxArraysLength(parsePaxFromInput(v));
                }}
                paxNumForForm={paxNumForForm}
                paxPaymentMethods={paxPaymentMethods}
                setPaxPaymentMethods={setPaxPaymentMethods}
                paxPrices={paxPrices}
                setPaxPrices={setPaxPrices}
                bulkAllPrice={bulkAllPrice}
                setBulkAllPrice={setBulkAllPrice}
                setAllPaxPayment={setAllPaxPayment}
                applyBulkPriceToAllPax={applyBulkPriceToAllPax}
                paxPaymentCartaCount={paxPaymentCartaCount}
                paxPaymentContantiCount={paxPaymentContantiCount}
                paxPricesSubtotal={paxPricesSubtotal}
                notes={notes}
                setNotes={setNotes}
                error={error}
                submitting={submitting}
                onSubmit={handleSubmitReservation}
                submitLabel="Crea prenotazione"
                extraActions={
                  <button
                    type="button"
                    className="btn"
                    style={{ height: 46, fontSize: "0.95rem" }}
                    disabled={submitting}
                    onClick={closeCreateModal}
                  >
                    Annulla
                  </button>
                }
              />
            </div>
          </div>,
          document.body
        )}
      <UnifiedVenueTableModal
        mode="reservation"
        open={editingReservation != null}
        reservation={editingReservation}
        reservationCreateFromLiveRow={null}
        venueLiveWalkInRow={null}
        clubSlug={clubSlug}
        eventId={eventId}
        tables={tables}
        locationZoneNames={locationZoneNames}
        zoneConfigHint={zoneConfigHint}
        onClose={() => setEditingReservation(null)}
        onSavedReservation={(updated) => {
          setReservations((prev) =>
            prev.map((x) =>
              x.id === updated.id
                ? {
                    ...(updated as Reservation),
                    integrityState: updated.integrityState ?? "VALID",
                    integrityIssues: updated.integrityIssues ?? [],
                  }
                : x
            )
          );
        }}
        onDeletedReservation={(id) => {
          setReservations((prev) => prev.filter((x) => x.id !== id));
          setEditingReservation(null);
        }}
        notifyLiveSync={notifyLiveSync}
      />
    </>
  );
}
