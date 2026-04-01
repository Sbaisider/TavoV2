"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import clubStyles from "@/app/app/club/club.module.css";
import { SerataReservationFormBody } from "@/app/app/club/[clubSlug]/serate/[eventId]/SerataReservationFormBody";
import type { SerataReservationFormTableOption } from "@/app/app/club/[clubSlug]/serate/[eventId]/SerataReservationFormBody";
import { liveRowPropsSyncKey, type LiveRow } from "@/lib/live-row";
import { buildPaymentSummaryForLiveFromReservation } from "@/lib/reservation-live-display";
import { parsePaxPaymentMethodsFromJson, type PaxPaymentMethod } from "@/lib/pax-payment";
import {
  parsePaxFromInput,
  parsePaxPaymentsFromReservation,
  parsePaxPricesFromReservation,
  type PaxPaymentMethod as SerataPaxMethod,
} from "@/app/app/club/[clubSlug]/serate/[eventId]/serataReservationFormShared";

export type UnifiedVenueReservationPayload = {
  id: string;
  venueTableId: string;
  guestName: string | null;
  pax: number;
  notes: string | null;
  prName?: string | null;
  zone?: string | null;
  paxPaymentJson?: string | null;
  paxPricesJson?: string | null;
  status?: string;
  integrityState?: "VALID" | "INVALID";
  integrityIssues?: string[];
};

type BaseProps = {
  open: boolean;
  onClose: () => void;
  clubSlug: string;
  eventId: string;
  tables: SerataReservationFormTableOption[];
};

export type UnifiedVenueTableModalProps =
  | (BaseProps & {
      mode: "reservation";
      reservation: UnifiedVenueReservationPayload | null;
      onSavedReservation: (row: UnifiedVenueReservationPayload) => void;
      notifyLiveSync: () => void;
    })
  | (BaseProps & {
      mode: "live";
      live: LiveRow | null;
      canManageReservations?: boolean;
      onSavedLive: (row: LiveRow) => void;
    });

function liveStatusToReservationStatus(ls: "FREE" | "RESERVED" | "ACTIVE"): "RESERVED" | "SEATED" | "CANCELLED" {
  if (ls === "FREE") return "CANCELLED";
  if (ls === "ACTIVE") return "SEATED";
  return "RESERVED";
}

function normalizeListReservationStatus(status: string | undefined): "RESERVED" | "SEATED" {
  if (status === "SEATED") return "SEATED";
  return "RESERVED";
}

async function fetchLiveRowAfterSave(
  clubSlug: string,
  eventId: string,
  live: LiveRow
): Promise<LiveRow | null> {
  const liveRes = await fetch(
    `/api/club/${encodeURIComponent(clubSlug)}/live-tables?eventId=${encodeURIComponent(eventId)}`,
    { credentials: "same-origin" }
  );
  const liveData = await liveRes.json();
  const rows = liveData?.data?.liveRows as LiveRow[] | undefined;
  if (!rows) return null;
  if (live.kind === "venue" && live.venueTableId) {
    return rows.find((r) => r.kind === "venue" && r.venueTableId === live.venueTableId) ?? null;
  }
  return null;
}

export function UnifiedVenueTableModal(props: UnifiedVenueTableModalProps) {
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  const [guestName, setGuestName] = useState("");
  const [pax, setPax] = useState("");
  const [paxPaymentMethods, setPaxPaymentMethods] = useState<SerataPaxMethod[]>([]);
  const [paxPrices, setPaxPrices] = useState<number[]>([]);
  const [bulkAllPrice, setBulkAllPrice] = useState("");
  const [notes, setNotes] = useState("");
  const [prName, setPrName] = useState("");
  const [zone, setZone] = useState("");
  const [venueTableId, setVenueTableId] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [liveStatus, setLiveStatus] = useState<"FREE" | "RESERVED" | "ACTIVE">("FREE");
  const [reservationListStatus, setReservationListStatus] = useState<"RESERVED" | "SEATED">("RESERVED");

  useEffect(() => setMounted(true), []);

  const tablesSortedForSelect = useMemo(
    () =>
      [...props.tables].sort(
        (a, b) =>
          (a.sortOrder ?? 0) - (b.sortOrder ?? 0) ||
          a.code.localeCompare(b.code, "it", { numeric: true })
      ),
    [props.tables]
  );

  const syncPaxArraysLength = useCallback((nextPax: number) => {
    setPaxPaymentMethods((prev) => {
      const next = prev.slice(0, nextPax);
      while (next.length < nextPax) next.push("contanti");
      return next;
    });
    setPaxPrices((prev) => {
      const next = prev.slice(0, nextPax);
      while (next.length < nextPax) next.push(0);
      return next;
    });
  }, []);

  const paxNumForForm = parsePaxFromInput(pax);

  const setAllPaxPayment = useCallback(
    (method: SerataPaxMethod) => {
      const n = paxNumForForm;
      if (n <= 0) return;
      setPaxPaymentMethods(Array.from({ length: n }, () => method));
    },
    [paxNumForForm]
  );

  const applyBulkPriceToAllPax = useCallback(() => {
    const n = paxNumForForm;
    if (n <= 0) return;
    const raw = bulkAllPrice.trim().replace(",", ".");
    const v = parseFloat(raw);
    if (!Number.isFinite(v) || v < 0) return;
    const rounded = Math.round(v * 100) / 100;
    setPaxPrices(Array.from({ length: n }, () => rounded));
  }, [bulkAllPrice, paxNumForForm]);

  const paxPaymentCartaCount =
    paxNumForForm > 0
      ? paxPaymentMethods.slice(0, paxNumForForm).filter((m) => m === "carta").length
      : 0;
  const paxPaymentContantiCount = paxNumForForm - paxPaymentCartaCount;
  const paxPricesSubtotal =
    paxNumForForm > 0
      ? paxPrices.slice(0, paxNumForForm).reduce((a, b) => a + (Number.isFinite(b) ? b : 0), 0)
      : 0;

  const payJsonForSummary =
    paxNumForForm > 0 ? JSON.stringify(paxPaymentMethods.slice(0, paxNumForForm)) : null;
  const pricesJsonForSummary =
    paxNumForForm > 0 ? JSON.stringify(paxPrices.slice(0, paxNumForForm)) : null;
  const derivedPaymentSummary =
    props.mode === "live" && paxNumForForm > 0
      ? buildPaymentSummaryForLiveFromReservation(paxNumForForm, payJsonForSummary, pricesJsonForSummary)
      : null;

  const createVenueReservationMode =
    props.mode === "live" &&
    props.live &&
    props.live.kind === "venue" &&
    Boolean(props.live.venueTableId) &&
    !props.live.reservationId &&
    props.live.liveStatus === "FREE" &&
    Boolean(props.canManageReservations);

  useEffect(() => {
    if (!props.open) return;
    setError(null);
    if (props.mode === "reservation" && props.reservation) {
      const r = props.reservation;
      setVenueTableId(r.venueTableId);
      setGuestName(r.guestName ?? "");
      setPax(r.pax > 0 ? String(r.pax) : "");
      setPaxPaymentMethods(parsePaxPaymentsFromReservation(r.paxPaymentJson, r.pax));
      setPaxPrices(parsePaxPricesFromReservation(r.paxPricesJson, r.pax));
      setBulkAllPrice("");
      setNotes(r.notes ?? "");
      setPrName(r.prName ?? "");
      setZone(r.zone ?? "");
      setReservationListStatus(normalizeListReservationStatus(r.status));
      return;
    }
    if (props.mode === "live" && props.live && props.live.kind === "venue") {
      const live = props.live;
      setLiveStatus(live.liveStatus);
      const suggestDefaultPax =
        !live.reservationId &&
        live.liveStatus === "FREE" &&
        live.peopleCount === 0 &&
        props.canManageReservations;
      const effectivePax = suggestDefaultPax ? 1 : Math.max(0, live.peopleCount);
      setPax(String(effectivePax));
      setGuestName(live.guestName ?? "");
      setNotes(live.notes ?? "");
      setPrName(live.prName ?? "");
      setZone(live.zone ?? "");
      setVenueTableId(live.venueTableId ?? "");
      setBulkAllPrice("");
      if (live.reservationId) {
        setPaxPaymentMethods(parsePaxPaymentMethodsFromJson(live.paxPaymentJson ?? null, effectivePax));
        setPaxPrices(parsePaxPricesFromReservation(live.paxPricesJson, effectivePax));
      } else {
        setPaxPaymentMethods(parsePaxPaymentMethodsFromJson(null, effectivePax));
        setPaxPrices(parsePaxPricesFromReservation(null, effectivePax));
      }
    }
  }, [
    props.open,
    props.mode,
    props.mode === "reservation" ? props.reservation?.id : undefined,
    props.mode === "live" && props.live ? liveRowPropsSyncKey(props.live) : "",
    props.mode === "live" ? props.canManageReservations : undefined,
  ]);

  useEffect(() => {
    if (props.mode !== "live" || !props.open) return;
    setPaxPaymentMethods((prev) => {
      const next = prev.slice(0, paxNumForForm);
      while (next.length < paxNumForForm) next.push("contanti");
      return next;
    });
    setPaxPrices((prev) => {
      const next = prev.slice(0, paxNumForForm);
      while (next.length < paxNumForForm) next.push(0);
      return next;
    });
  }, [props.mode, props.open, paxNumForForm]);

  useEffect(() => {
    if (!props.open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !submitting) {
        e.preventDefault();
        props.onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [props.open, props.onClose, submitting]);

  useEffect(() => {
    if (!props.open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [props.open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!venueTableId.trim()) return;
    setError(null);
    setSubmitting(true);

    const methods = paxPaymentMethods.slice(0, paxNumForForm) as PaxPaymentMethod[];
    const payJson = paxNumForForm > 0 ? JSON.stringify(methods) : null;
    const pricesJson = paxNumForForm > 0 ? JSON.stringify(paxPrices.slice(0, paxNumForForm)) : null;
    const paymentSummary = buildPaymentSummaryForLiveFromReservation(paxNumForForm, payJson, pricesJson);
    const payers = paxNumForForm;

    try {
      if (props.mode === "reservation") {
        const r = props.reservation;
        if (!r) return;
        const payload = {
          venueTableId: venueTableId.trim(),
          guestName: guestName.trim() || null,
          pax: paxNumForForm,
          notes: notes.trim() || null,
          prName: prName.trim() || null,
          zone: zone.trim() || null,
          paxPaymentMethods: paxNumForForm > 0 ? methods : undefined,
          paxPrices: paxNumForForm > 0 ? paxPrices.slice(0, paxNumForForm) : undefined,
        };
        const res = await fetch(
          `/api/club/${encodeURIComponent(props.clubSlug)}/reservations/${encodeURIComponent(r.id)}`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
            credentials: "same-origin",
          }
        );
        const data = await res.json();
        if (!data?.ok || !data?.data) {
          const err = data?.error;
          setError(
            typeof err === "object" && err?.message
              ? err.message
              : typeof err === "string"
                ? err
                : "Errore durante il salvataggio"
          );
          return;
        }
        const initialSt = normalizeListReservationStatus(r.status);
        if (reservationListStatus !== initialSt) {
          const resSt = await fetch(
            `/api/club/${encodeURIComponent(props.clubSlug)}/reservations/${encodeURIComponent(r.id)}`,
            {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ status: reservationListStatus }),
              credentials: "same-origin",
            }
          );
          const dataSt = await resSt.json();
          if (!dataSt?.ok) {
            const err = dataSt?.error;
            setError(
              typeof err === "object" && err?.message
                ? err.message
                : typeof err === "string"
                  ? err
                  : "Aggiornamento stato non riuscito"
            );
            return;
          }
        }
        let updated = data.data as UnifiedVenueReservationPayload;
        if (reservationListStatus !== initialSt) {
          updated = { ...updated, status: reservationListStatus };
        }
        props.onSavedReservation({
          ...updated,
          integrityState: updated.integrityState ?? "VALID",
          integrityIssues: updated.integrityIssues ?? [],
        });
        props.notifyLiveSync();
        router.refresh();
        props.onClose();
        return;
      }

      const live = props.live;
      if (!live || live.kind !== "venue" || !live.venueTableId) return;
      const patchUrl = `/api/club/${encodeURIComponent(props.clubSlug)}/live-tables/${encodeURIComponent(live.venueTableId)}`;

      if (createVenueReservationMode) {
        if (!guestName.trim()) {
          setError("Indica il nome cliente per creare la prenotazione.");
          return;
        }
        if (paxNumForForm <= 0) {
          setError("Indica almeno 1 pax per la prenotazione.");
          return;
        }
        const res = await fetch(`/api/club/${encodeURIComponent(props.clubSlug)}/reservations`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            eventId: props.eventId,
            venueTableId: live.venueTableId,
            guestName: guestName.trim(),
            pax: paxNumForForm,
            notes: notes.trim() || null,
            prName: prName.trim() || null,
            zone: zone.trim() || null,
            paxPaymentMethods: paxNumForForm > 0 ? methods : undefined,
            paxPrices: paxNumForForm > 0 ? paxPrices.slice(0, paxNumForForm) : undefined,
          }),
          credentials: "same-origin",
        });
        const data = await res.json();
        if (!data?.ok) {
          const err = data?.error;
          setError(
            typeof err === "object" && err?.message
              ? err.message
              : typeof err === "string"
                ? err
                : "Creazione prenotazione non riuscita"
          );
          return;
        }
        const row = await fetchLiveRowAfterSave(props.clubSlug, props.eventId, live);
        if (row) props.onSavedLive(row);
        else props.onClose();
        return;
      }

      if (live.reservationId) {
        const resPatch = await fetch(
          `/api/club/${encodeURIComponent(props.clubSlug)}/reservations/${encodeURIComponent(live.reservationId)}`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              venueTableId: live.venueTableId,
              guestName: guestName.trim() || null,
              pax: paxNumForForm,
              notes: notes.trim() || null,
              prName: prName.trim() || null,
              zone: zone.trim() || null,
              paxPaymentMethods: paxNumForForm > 0 ? methods : [],
              paxPrices: paxNumForForm > 0 ? paxPrices.slice(0, paxNumForForm) : [],
            }),
            credentials: "same-origin",
          }
        );
        const dataPatch = await resPatch.json();
        if (!dataPatch?.ok) {
          const err = dataPatch?.error;
          setError(
            typeof err === "object" && err?.message
              ? err.message
              : typeof err === "string"
                ? err
                : "Aggiornamento prenotazione non riuscito"
          );
          return;
        }
        const targetStatus = liveStatusToReservationStatus(liveStatus);
        const curSt = live.reservationStatus ?? "";
        if (targetStatus !== curSt) {
          const resSt = await fetch(
            `/api/club/${encodeURIComponent(props.clubSlug)}/reservations/${encodeURIComponent(live.reservationId)}`,
            {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ status: targetStatus }),
              credentials: "same-origin",
            }
          );
          const dataSt = await resSt.json();
          if (!dataSt?.ok) {
            const err = dataSt?.error;
            setError(
              typeof err === "object" && err?.message
                ? err.message
                : typeof err === "string"
                  ? err
                  : "Aggiornamento stato non riuscito"
            );
            return;
          }
        }
        await fetch(patchUrl, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ eventId: props.eventId, payersCount: payers }),
          credentials: "same-origin",
        });
        const row = await fetchLiveRowAfterSave(props.clubSlug, props.eventId, live);
        if (row) props.onSavedLive(row);
        else props.onClose();
        return;
      }

      const res = await fetch(patchUrl, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventId: props.eventId,
          liveStatus,
          peopleCount: paxNumForForm,
          payersCount: payers,
          paymentSummary,
          prName: prName.trim() || null,
          notes: notes.trim() || null,
          guestName: guestName.trim() || null,
        }),
        credentials: "same-origin",
      });
      const data = await res.json();
      if (!data?.ok || !data?.data) {
        const err = data?.error;
        setError(
          typeof err === "object" && err?.message
            ? err.message
            : typeof err === "string"
              ? err
              : "Errore salvataggio"
        );
        return;
      }
      props.onSavedLive(data.data as LiveRow);
    } catch {
      setError("Errore di rete o server non raggiungibile.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleBackdropMouseDown = (ev: React.MouseEvent) => {
    if (ev.target !== ev.currentTarget || submitting) return;
    props.onClose();
  };

  if (!mounted || !props.open) return null;

  if (props.mode === "reservation" && !props.reservation) return null;
  if (props.mode === "live" && (!props.live || props.live.kind !== "venue")) return null;

  const tableCode =
    props.mode === "reservation" && props.reservation
      ? props.tables.find((t) => t.id === props.reservation!.venueTableId)?.code ??
        props.reservation!.venueTableId
      : props.mode === "live" && props.live
        ? props.live.displayCode
        : "";

  const title =
    props.mode === "live" && createVenueReservationMode
      ? `Nuova prenotazione · ${tableCode}`
      : props.mode === "reservation"
        ? `Modifica prenotazione · Tavolo ${tableCode}`
        : `Tavolo ${tableCode}`;

  const submitLabel =
    props.mode === "live" && createVenueReservationMode ? "Crea prenotazione" : "Salva";

  const leftColumnTop =
    props.mode === "reservation" && props.reservation ? (
      <div className={clubStyles.field}>
        <label className={clubStyles.serataFieldLabel} htmlFor="unified-venue-res-status">
          Stato prenotazione
        </label>
        <select
          id="unified-venue-res-status"
          className={clubStyles.fieldSelect}
          value={reservationListStatus}
          onChange={(e) => setReservationListStatus(e.target.value as "RESERVED" | "SEATED")}
        >
          <option value="RESERVED">Prenotato</option>
          <option value="SEATED">Arrivato</option>
        </select>
      </div>
    ) : props.mode === "live" && props.live ? (
      createVenueReservationMode ? (
        <p className={clubStyles.pageDesc} style={{ margin: 0, fontSize: 13 }}>
          Verrà creato un record prenotazione come in &quot;Tavoli e prenotazioni&quot; e aggiornato lo stato live.
        </p>
      ) : (
        <div className={clubStyles.field}>
          <label className={clubStyles.serataFieldLabel} htmlFor="unified-venue-live-status">
            Stato
          </label>
          <select
            id="unified-venue-live-status"
            className={clubStyles.fieldSelect}
            value={liveStatus}
            onChange={(e) => setLiveStatus(e.target.value as "FREE" | "RESERVED" | "ACTIVE")}
          >
            <option value="FREE">Libero</option>
            <option value="RESERVED">Prenotato</option>
            <option value="ACTIVE">Arrivato</option>
          </select>
        </div>
      )
    ) : null;

  const paymentFieldsetFooter =
    props.mode === "live" && derivedPaymentSummary ? (
      <p className={clubStyles.pageDesc} style={{ margin: 0, fontSize: 12, color: "var(--muted)" }}>
        <span style={{ fontWeight: 600, color: "var(--text)" }}>Sintesi su stato live: </span>
        {derivedPaymentSummary}
      </p>
    ) : undefined;

  const lockedCode = props.mode === "live" ? tableCode : undefined;

  return createPortal(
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
      onMouseDown={handleBackdropMouseDown}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="unified-venue-table-modal-title"
        className={`${clubStyles.card} ${clubStyles.serataEventDetailCard} ${clubStyles.serataReservationShell}`}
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
            id="unified-venue-table-modal-title"
            className={clubStyles.serataReservationHead}
            style={{ margin: 0, flex: 1 }}
          >
            {title}
          </h3>
          <button
            type="button"
            className="btn small"
            aria-label="Chiudi"
            disabled={submitting}
            onClick={props.onClose}
            style={{ flexShrink: 0 }}
          >
            ✕
          </button>
        </div>
        <SerataReservationFormBody
          modalLayout
          idPrefix="unified-venue-modal"
          tablesSortedForSelect={tablesSortedForSelect}
          venueTableId={venueTableId}
          setVenueTableId={setVenueTableId}
          lockedVenueTableCode={lockedCode}
          clienteFieldLabel="Nome prenotazione / ospite"
          leftColumnTop={leftColumnTop}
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
          onSubmit={(ev) => void handleSubmit(ev)}
          submitLabel={submitLabel}
          paymentFieldsetFooter={paymentFieldsetFooter}
          primarySubmitDisabled={
            Boolean(
              createVenueReservationMode &&
                (!props.canManageReservations || !guestName.trim() || paxNumForForm <= 0)
            )
          }
          extraActions={
            <button
              type="button"
              className="btn"
              style={{ height: 46, fontSize: "0.95rem" }}
              disabled={submitting}
              onClick={props.onClose}
            >
              Annulla
            </button>
          }
        />
      </div>
    </div>,
    document.body
  );
}
