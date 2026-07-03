"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import clubStyles from "@/app/app/club/club.module.css";
import serateDash from "@/app/app/club/[clubSlug]/serate/SerateList.module.css";
import {
  SerataReservationFormBody,
  SerataReservationModalPaymentAside,
} from "@/app/app/club/[clubSlug]/serate/[eventId]/SerataReservationFormBody";
import type { SerataReservationFormTableOption } from "@/app/app/club/[clubSlug]/serate/[eventId]/SerataReservationFormBody";
import { liveRowPropsSyncKey, type LiveRow } from "@/lib/live-row";
import { buildPaymentSummaryForLiveFromReservation } from "@/lib/reservation-live-display";
import { parsePaxPaymentMethodsFromJson, type PaxPaymentMethod } from "@/lib/pax-payment";
import { parsePaxPaidFromJson } from "@/lib/pax-paid";
import { useBodyScrollLock } from "@/lib/body-scroll-lock";
import { clubMutationFailure, clubMutationSuccessNotify } from "@/lib/club-mutation-handlers";
import type { OptimisticTelemetryContext } from "@/lib/optimistic-write-telemetry";

const UV_MODAL_SOURCE = "UnifiedVenueTableModal" as const;
const UV_CTX_RES_PATCH: OptimisticTelemetryContext = {
  entityType: "reservation",
  source: UV_MODAL_SOURCE,
  routePath: "PATCH /api/club/.../reservations/[id] (details)",
};
const UV_CTX_RES_STATUS: OptimisticTelemetryContext = {
  entityType: "reservation",
  source: UV_MODAL_SOURCE,
  routePath: "PATCH /api/club/.../reservations/[id] (status)",
};
const UV_CTX_LIVE_PATCH: OptimisticTelemetryContext = {
  entityType: "live_table",
  source: UV_MODAL_SOURCE,
  routePath: "PATCH /api/club/.../live-tables/[venueTableId]",
};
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
  paxPaidJson?: string | null;
  status?: string;
  integrityState?: "VALID" | "INVALID";
  integrityIssues?: string[];
  /** Per abilitare «Crea ordine» (solo prenotazioni operative). */
  operationalMatter?: "ACTIVE" | "CANCELLED" | "HISTORICAL";
  /** `table_reservations.updated_at` — obbligatorio per PATCH con guard ottimistica (Task 5.4). */
  updatedAt: string;
};

type BaseProps = {
  open: boolean;
  onClose: () => void;
  clubSlug: string;
  eventId: string;
  tables: SerataReservationFormTableOption[];
  /** Zone della sede serata (nomi), per select nel form. */
  locationZoneNames?: string[];
  /** Se valorizzato, select zona disabilitata con messaggio (es. serata senza sede). */
  zoneConfigHint?: string | null;
  /** Solo con serata in stato `open` si mostra il controllo Stato nel modale. */
  serataIsOpen: boolean;
  /** Apre il flusso ordine (POST `from-serata`) nel contesto Serate; tipicamente chiude questo modale nel parent. */
  onRequestCreateOrder?: (reservationId: string) => void;
};

export type UnifiedVenueTableModalProps = BaseProps & {
  mode: "reservation";
  reservation: UnifiedVenueReservationPayload | null;
  /** POST nuova prenotazione da tavolo libero (piantina / senza posizione): stesso form della lista. */
  reservationCreateFromLiveRow: LiveRow | null;
  /**
   * Solo `event_table_live` senza `table_reservations`: stessa UI degli altri casi; salvataggio PATCH live-tables.
   * Mutuamente esclusivo con `reservation` e `reservationCreateFromLiveRow` (impostato dal parent).
   */
  venueLiveWalkInRow: LiveRow | null;
  /** Se false e `venueLiveWalkInRow` è valorizzato, il primario Salva è disabilitato. */
  canEditLiveWalkIn?: boolean;
  onSavedReservation: (row: UnifiedVenueReservationPayload) => void;
  /** Dopo DELETE prenotazione riuscita (solo con `reservation` valorizzato). */
  onDeletedReservation?: (reservationId: string) => void;
  onCreatedFromLiveRow?: (row: LiveRow) => void;
  onVenueLiveWalkInSaved?: (row: LiveRow) => void;
  notifyLiveSync: () => void;
};

function liveStatusToReservationStatus(ls: "FREE" | "RESERVED" | "ACTIVE"): "RESERVED" | "SEATED" | "CANCELLED" {
  if (ls === "FREE") return "CANCELLED";
  if (ls === "ACTIVE") return "SEATED";
  return "RESERVED";
}

type ReservationListStatus = "RESERVED" | "SEATED" | "NO_SHOW" | "CANCELLED";

function normalizeListReservationStatus(status: string | undefined): ReservationListStatus {
  if (status === "SEATED") return "SEATED";
  if (status === "NO_SHOW") return "NO_SHOW";
  if (status === "CANCELLED") return "CANCELLED";
  return "RESERVED";
}

/** Fallback quando la lista completa non è ancora in memoria: campi prenotazione dalla riga live. */
export function reservationPayloadFromLiveRow(live: LiveRow): UnifiedVenueReservationPayload | null {
  if (!live.reservationId || !live.venueTableId) return null;
  const pax = Math.max(0, Math.floor(live.peopleCount));
  return {
    id: live.reservationId,
    venueTableId: live.venueTableId,
    guestName: live.guestName,
    pax,
    notes: live.notes,
    prName: live.prName,
    zone: live.zone ?? null,
    paxPaymentJson: live.paxPaymentJson ?? null,
    paxPricesJson: live.paxPricesJson ?? null,
    paxPaidJson: live.paxPaidJson ?? null,
    status: live.reservationStatus === "SEATED" ? "SEATED" : "RESERVED",
    updatedAt: live.reservationUpdatedAt ?? "",
  };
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
  if (live.venueTableId) {
    return rows.find((r) => r.venueTableId === live.venueTableId) ?? null;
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
  const [paxPaid, setPaxPaid] = useState<boolean[]>([]);
  const [bulkAllPrice, setBulkAllPrice] = useState("");
  const [notes, setNotes] = useState("");
  const [prName, setPrName] = useState("");
  const [zone, setZone] = useState("");
  const [venueTableId, setVenueTableId] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [deletingReservation, setDeletingReservation] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [liveStatus, setLiveStatus] = useState<"FREE" | "RESERVED" | "ACTIVE">("FREE");
  const [reservationListStatus, setReservationListStatus] = useState<ReservationListStatus>("RESERVED");

  useEffect(() => setMounted(true), []);

  useBodyScrollLock(props.open);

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
    setPaxPaid((prev) => {
      const next = prev.slice(0, nextPax);
      while (next.length < nextPax) next.push(false);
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

  const reservationCreateFromLiveRow = props.reservationCreateFromLiveRow;
  const venueLiveWalkInRow = props.venueLiveWalkInRow;

  const reservationCreateMode =
    !props.reservation &&
    reservationCreateFromLiveRow != null &&
    reservationCreateFromLiveRow.tableKind === "structural";

  const venueWalkInMode =
    venueLiveWalkInRow != null && venueLiveWalkInRow.tableKind === "structural";
  const canEditLiveWalkIn = props.canEditLiveWalkIn ?? true;

  useEffect(() => {
    if (!props.open) {
      setDeletingReservation(false);
      return;
    }
    setError(null);
    if (props.reservation) {
      const r = props.reservation;
      setVenueTableId(r.venueTableId);
      setGuestName(r.guestName ?? "");
      setPax(r.pax > 0 ? String(r.pax) : "");
      setPaxPaymentMethods(parsePaxPaymentsFromReservation(r.paxPaymentJson, r.pax));
      setPaxPrices(parsePaxPricesFromReservation(r.paxPricesJson, r.pax));
      setPaxPaid(parsePaxPaidFromJson(r.paxPaidJson ?? null, r.pax));
      setBulkAllPrice("");
      setNotes(r.notes ?? "");
      setPrName(r.prName ?? "");
      setZone(r.zone ?? "");
      setReservationListStatus(normalizeListReservationStatus(r.status));
      return;
    }
    if (reservationCreateFromLiveRow?.tableKind === "structural") {
      const live = reservationCreateFromLiveRow;
      setLiveStatus(live.liveStatus);
      const suggestDefaultPax =
        !live.reservationId && live.liveStatus === "FREE" && live.peopleCount === 0;
      const effectivePax = suggestDefaultPax ? 1 : Math.max(0, live.peopleCount);
      setPax(String(effectivePax));
      setGuestName(live.guestName ?? "");
      setNotes(live.notes ?? "");
      setPrName(live.prName ?? "");
      setZone(live.zone ?? "");
      setVenueTableId(live.venueTableId ?? "");
      setBulkAllPrice("");
      setPaxPaymentMethods(parsePaxPaymentMethodsFromJson(null, effectivePax));
      setPaxPrices(parsePaxPricesFromReservation(null, effectivePax));
      setPaxPaid(parsePaxPaidFromJson(null, effectivePax));
      return;
    }
    if (venueLiveWalkInRow?.tableKind === "structural") {
      const live = venueLiveWalkInRow;
      setLiveStatus(live.liveStatus);
      const suggestDefaultPax =
        !live.reservationId && live.liveStatus === "FREE" && live.peopleCount === 0;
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
        setPaxPaid(parsePaxPaidFromJson(live.paxPaidJson ?? null, effectivePax));
      } else {
        setPaxPaymentMethods(parsePaxPaymentMethodsFromJson(null, effectivePax));
        setPaxPrices(parsePaxPricesFromReservation(null, effectivePax));
        setPaxPaid(parsePaxPaidFromJson(null, effectivePax));
      }
    }
  }, [
    props.open,
    props.reservation?.id,
    props.reservation?.updatedAt,
    props.reservation?.paxPaidJson,
    reservationCreateFromLiveRow ? liveRowPropsSyncKey(reservationCreateFromLiveRow) : "",
    venueLiveWalkInRow ? liveRowPropsSyncKey(venueLiveWalkInRow) : "",
  ]);

  useEffect(() => {
    if (!props.open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !submitting && !deletingReservation) {
        e.preventDefault();
        props.onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [props.open, props.onClose, submitting, deletingReservation]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (deletingReservation) return;
    if (!venueTableId.trim()) return;
    setError(null);
    setSubmitting(true);

    const methods = paxPaymentMethods.slice(0, paxNumForForm) as PaxPaymentMethod[];
    const payJson = paxNumForForm > 0 ? JSON.stringify(methods) : null;
    const pricesJson = paxNumForForm > 0 ? JSON.stringify(paxPrices.slice(0, paxNumForForm)) : null;
    const paymentSummary = buildPaymentSummaryForLiveFromReservation(paxNumForForm, payJson, pricesJson);
    const payers = paxNumForForm;

    try {
      if (props.reservation) {
        const r = props.reservation;
          const payload = {
            venueTableId: venueTableId.trim(),
            expectedUpdatedAt: r.updatedAt,
            guestName: guestName.trim() || null,
            pax: paxNumForForm,
            notes: notes.trim() || null,
            prName: prName.trim() || null,
            zone: zone.trim() || null,
            paxPaymentMethods: paxNumForForm > 0 ? methods : undefined,
            paxPrices: paxNumForForm > 0 ? paxPrices.slice(0, paxNumForForm) : undefined,
            paxPaid: paxNumForForm > 0 ? paxPaid.slice(0, paxNumForForm) : undefined,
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
            const fail = clubMutationFailure(data, props.eventId, UV_CTX_RES_PATCH, "Errore durante il salvataggio");
            setError(fail.message);
            return;
          }
          clubMutationSuccessNotify(data, UV_CTX_RES_PATCH);
          const initialSt = normalizeListReservationStatus(r.status);
          let reservationToken = (data.data as UnifiedVenueReservationPayload).updatedAt;
          if (reservationListStatus !== initialSt) {
            const resSt = await fetch(
              `/api/club/${encodeURIComponent(props.clubSlug)}/reservations/${encodeURIComponent(r.id)}`,
              {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  status: reservationListStatus,
                  expectedUpdatedAt: reservationToken,
                }),
                credentials: "same-origin",
              }
            );
            const dataSt = await resSt.json();
            if (!dataSt?.ok) {
              const failSt = clubMutationFailure(
                dataSt,
                props.eventId,
                UV_CTX_RES_STATUS,
                "Aggiornamento stato non riuscito"
              );
              setError(failSt.message);
              return;
            }
            clubMutationSuccessNotify(dataSt, UV_CTX_RES_STATUS);
            const stData = dataSt.data as UnifiedVenueReservationPayload | undefined;
            if (stData?.updatedAt) reservationToken = stData.updatedAt;
          }
          let updated = data.data as UnifiedVenueReservationPayload;
          if (reservationListStatus !== initialSt) {
            // NO_SHOW e CANCELLED rendono la riga non operativa (matter CANCELLED): allinea il merge locale
            // così la card si aggiorna subito senza attendere il refresh. La riga apre il modal solo se ACTIVE
            // (integrità VALID), quindi per gli stati terminali il matter corretto è "CANCELLED".
            const becomesNonOperative =
              reservationListStatus === "NO_SHOW" || reservationListStatus === "CANCELLED";
            updated = {
              ...updated,
              status: reservationListStatus,
              updatedAt: reservationToken,
              ...(becomesNonOperative ? { operationalMatter: "CANCELLED" as const } : {}),
            };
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

      if (
        reservationCreateFromLiveRow?.tableKind === "structural" &&
        reservationCreateFromLiveRow.venueTableId
      ) {
          const live = reservationCreateFromLiveRow;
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
              venueTableId: venueTableId.trim(),
              guestName: guestName.trim(),
              pax: paxNumForForm,
              notes: notes.trim() || null,
              prName: prName.trim() || null,
              zone: zone.trim() || null,
              paxPaymentMethods: paxNumForForm > 0 ? methods : undefined,
              paxPrices: paxNumForForm > 0 ? paxPrices.slice(0, paxNumForForm) : undefined,
              paxPaid: paxNumForForm > 0 ? paxPaid.slice(0, paxNumForForm) : undefined,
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
                  : "Creazione prenotazione non riuscita"
            );
            return;
          }
          const created = data.data as UnifiedVenueReservationPayload;
          props.onSavedReservation({
            ...created,
            integrityState: created.integrityState ?? "VALID",
            integrityIssues: created.integrityIssues ?? [],
          });
          props.notifyLiveSync();
          router.refresh();
          const row = await fetchLiveRowAfterSave(props.clubSlug, props.eventId, live);
          if (row) props.onCreatedFromLiveRow?.(row);
          props.onClose();
          return;
      }

      if (venueLiveWalkInRow?.tableKind === "structural") {
        const live = venueLiveWalkInRow;
        const venueId = live.venueTableId;
        if (!venueId) return;
        const patchUrl = `/api/club/${encodeURIComponent(props.clubSlug)}/live-tables/${encodeURIComponent(venueId)}`;

        if (live.reservationId) {
          const resExp = live.reservationUpdatedAt?.trim();
          if (!resExp) {
            setError("Dati prenotazione non aggiornati: ricarica la serata e riprova.");
            return;
          }
          const resPatch = await fetch(
            `/api/club/${encodeURIComponent(props.clubSlug)}/reservations/${encodeURIComponent(live.reservationId)}`,
            {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                venueTableId: live.venueTableId,
                expectedUpdatedAt: resExp,
                guestName: guestName.trim() || null,
                pax: paxNumForForm,
                notes: notes.trim() || null,
                prName: prName.trim() || null,
                zone: zone.trim() || null,
                paxPaymentMethods: paxNumForForm > 0 ? methods : [],
                paxPrices: paxNumForForm > 0 ? paxPrices.slice(0, paxNumForForm) : [],
                paxPaid: paxNumForForm > 0 ? paxPaid.slice(0, paxNumForForm) : [],
              }),
              credentials: "same-origin",
            }
          );
          const dataPatch = await resPatch.json();
          if (!dataPatch?.ok) {
            const failP = clubMutationFailure(
              dataPatch,
              props.eventId,
              UV_CTX_RES_PATCH,
              "Aggiornamento prenotazione non riuscito"
            );
            setError(failP.message);
            return;
          }
          clubMutationSuccessNotify(dataPatch, UV_CTX_RES_PATCH);
          let resTok = (dataPatch.data as { updatedAt?: string } | undefined)?.updatedAt ?? resExp;
          const targetStatus = liveStatusToReservationStatus(liveStatus);
          const curSt = live.reservationStatus ?? "";
          if (targetStatus !== curSt) {
            const resSt = await fetch(
              `/api/club/${encodeURIComponent(props.clubSlug)}/reservations/${encodeURIComponent(live.reservationId)}`,
              {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ status: targetStatus, expectedUpdatedAt: resTok }),
                credentials: "same-origin",
              }
            );
            const dataSt = await resSt.json();
            if (!dataSt?.ok) {
              const failWst = clubMutationFailure(
                dataSt,
                props.eventId,
                UV_CTX_RES_STATUS,
                "Aggiornamento stato non riuscito"
              );
              setError(failWst.message);
              return;
            }
            clubMutationSuccessNotify(dataSt, UV_CTX_RES_STATUS);
            const stRow = dataSt.data as { updatedAt?: string } | undefined;
            if (stRow?.updatedAt) resTok = stRow.updatedAt;
          }
          const rowFresh = await fetchLiveRowAfterSave(props.clubSlug, props.eventId, live);
          const liveTok = rowFresh?.updatedAt ?? live.updatedAt;
          if (!liveTok?.trim()) {
            setError("Stato tavolo non aggiornato: ricarica la serata e riprova.");
            return;
          }
          const resLiveWalk = await fetch(patchUrl, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              eventId: props.eventId,
              payersCount: payers,
              expectedUpdatedAt: liveTok,
            }),
            credentials: "same-origin",
          });
          const liveWalkJson = await resLiveWalk.json();
          if (!liveWalkJson?.ok || !liveWalkJson?.data) {
            const failLw = clubMutationFailure(
              liveWalkJson,
              props.eventId,
              UV_CTX_LIVE_PATCH,
              "Aggiornamento stato tavolo non riuscito."
            );
            setError(failLw.message);
            return;
          }
          clubMutationSuccessNotify(liveWalkJson, UV_CTX_LIVE_PATCH);
          const row = (liveWalkJson.data as LiveRow) ?? rowFresh;
          props.notifyLiveSync();
          router.refresh();
          if (row) props.onVenueLiveWalkInSaved?.(row);
          props.onClose();
          return;
        }

        const liveTokWalk = live.updatedAt?.trim();
        if (!liveTokWalk) {
          setError("Stato tavolo non disponibile: ricarica la serata e riprova.");
          return;
        }
        const res = await fetch(patchUrl, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            eventId: props.eventId,
            expectedUpdatedAt: liveTokWalk,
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
          const failW = clubMutationFailure(data, props.eventId, UV_CTX_LIVE_PATCH, "Errore salvataggio");
          setError(failW.message);
          return;
        }
        clubMutationSuccessNotify(data, UV_CTX_LIVE_PATCH);
        props.onVenueLiveWalkInSaved?.(data.data as LiveRow);
        props.notifyLiveSync();
        router.refresh();
        props.onClose();
        return;
      }
    } catch {
      setError("Errore di rete o server non raggiungibile.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteReservation = async () => {
    const r = props.reservation;
    if (!r?.id || deletingReservation || submitting) return;
    if (!window.confirm("Eliminare questa prenotazione? L’operazione non è reversibile.")) {
      return;
    }
    setError(null);
    setDeletingReservation(true);
    try {
      const res = await fetch(
        `/api/club/${encodeURIComponent(props.clubSlug)}/reservations/${encodeURIComponent(r.id)}`,
        { method: "DELETE", credentials: "same-origin" }
      );
      const data = await res.json();
      if (!data?.ok) {
        const err = data?.error;
        setError(
          typeof err === "object" && err?.message
            ? err.message
            : typeof err === "string"
              ? err
              : "Errore durante l’eliminazione"
        );
        return;
      }
      props.onDeletedReservation?.(r.id);
      props.notifyLiveSync();
      router.refresh();
      props.onClose();
    } catch {
      setError("Errore di rete o server non raggiungibile.");
    } finally {
      setDeletingReservation(false);
    }
  };

  const handleBackdropMouseDown = (ev: React.MouseEvent) => {
    if (ev.target !== ev.currentTarget || submitting || deletingReservation) return;
    props.onClose();
  };

  if (!mounted || !props.open) return null;

  if (!props.reservation && !reservationCreateFromLiveRow && !venueLiveWalkInRow) return null;

  const tableCode = props.reservation
    ? props.tables.find((t) => t.id === props.reservation!.venueTableId)?.code ??
      props.reservation!.venueTableId
    : reservationCreateFromLiveRow
      ? reservationCreateFromLiveRow.displayCode
      : venueLiveWalkInRow
        ? venueLiveWalkInRow.displayCode
        : "";

  const title = reservationCreateMode
    ? `Nuova prenotazione · Tavolo ${tableCode}`
    : `Modifica prenotazione · Tavolo ${tableCode}`;

  const submitLabel = reservationCreateMode ? "Crea prenotazione" : "Salva";

  const statusFieldId = props.reservation ? "unified-venue-res-status" : "unified-venue-live-status";

  const showStatusControl =
    props.serataIsOpen && (Boolean(props.reservation) || venueWalkInMode);

  const leftColumnTop = showStatusControl
    ? props.reservation
      ? (
          <div className={clubStyles.field}>
            <label className={clubStyles.serataFieldLabel} htmlFor={statusFieldId}>
              Stato
            </label>
            <select
              id={statusFieldId}
              className={clubStyles.fieldSelect}
              value={reservationListStatus}
              onChange={(e) => setReservationListStatus(e.target.value as ReservationListStatus)}
            >
              <option value="RESERVED">Prenotato</option>
              <option value="SEATED">Arrivato</option>
              <option value="NO_SHOW">No-show</option>
              <option value="CANCELLED">Annullata</option>
            </select>
          </div>
        )
      : venueWalkInMode
        ? (
            <div className={clubStyles.field}>
              <label className={clubStyles.serataFieldLabel} htmlFor={statusFieldId}>
                Stato
              </label>
              <select
                id={statusFieldId}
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
        : null
    : null;

  const lockedCode = venueWalkInMode ? tableCode : undefined;
  const reservationEditPaymentAside = Boolean(props.reservation) || reservationCreateMode;
  const showPaymentAside = reservationEditPaymentAside && paxNumForForm > 0;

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
        overscrollBehavior: "contain",
      }}
      onWheel={(ev) => {
        if (ev.target === ev.currentTarget) ev.preventDefault();
      }}
      onMouseDown={handleBackdropMouseDown}
    >
      <div
        style={{
          display: "flex",
          flexDirection: "row",
          flexWrap: "wrap",
          alignItems: "flex-start",
          justifyContent: "center",
          gap: "var(--space-2)",
          maxWidth: "min(92rem, 100%)",
          width: "100%",
          boxSizing: "border-box",
        }}
        onMouseDown={(e) => e.stopPropagation()}
      >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="unified-venue-table-modal-title"
        className={`${clubStyles.card} ${clubStyles.serataEventDetailCard} ${clubStyles.serataReservationShell} ${clubStyles.serataModalDarkScroll}`}
        style={{
          width: "100%",
          maxWidth: showPaymentAside ? "min(40rem, 100%)" : "min(52rem, 100%)",
          flex: showPaymentAside ? "1 1 20rem" : "1 1 52rem",
          maxHeight: "min(90vh, 720px)",
          overflowY: "auto",
          overscrollBehavior: "contain",
          position: "relative",
          margin: showPaymentAside ? 0 : "auto",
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
          <span className={serateDash.cellActions} style={{ flexShrink: 0 }}>
            <button
              type="button"
              className={`btn small ${serateDash.actNeutral}`}
              aria-label="Chiudi"
              disabled={submitting || deletingReservation}
              onClick={props.onClose}
            >
              ✕
            </button>
          </span>
        </div>
        <SerataReservationFormBody
          modalLayout
          modalPaymentAside={reservationEditPaymentAside}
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
          onPaxInputChange={(v) => setPax(v)}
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
          paxPaid={paxPaid}
          setPaxPaid={setPaxPaid}
          notes={notes}
          setNotes={setNotes}
          locationZoneNames={props.locationZoneNames ?? []}
          zoneConfigHint={props.zoneConfigHint ?? null}
          error={error}
          submitting={submitting}
          onSubmit={(ev) => void handleSubmit(ev)}
          submitLabel={submitLabel}
          primarySubmitDisabled={Boolean(
            deletingReservation ||
              (reservationCreateMode && (!guestName.trim() || paxNumForForm <= 0)) ||
              (venueWalkInMode && !canEditLiveWalkIn)
          )}
          extraActions={
            <>
              {/* «Ordini» — apre la lista degli ordini del tavolo (Ondata 2A).
                  Visibile sempre (anche a serata chiusa) per consentire visione
                  storico ordini. La creazione di nuovi ordini dentro il modale
                  lista resta gated su serataIsOpen. */}
              {props.reservation &&
              props.reservation.operationalMatter === "ACTIVE" &&
              props.onRequestCreateOrder ? (
                <button
                  type="button"
                  className={`btn small ${serateDash.actNeutral}`}
                  disabled={submitting || deletingReservation}
                  onClick={() => {
                    props.onRequestCreateOrder?.(props.reservation!.id);
                    props.onClose();
                  }}
                >
                  Ordini
                </button>
              ) : null}
              {props.reservation ? (
                <button
                  type="button"
                  className={`btn small ${serateDash.actDanger}`}
                  disabled={submitting || deletingReservation}
                  onClick={() => void handleDeleteReservation()}
                >
                  {deletingReservation ? "Eliminazione…" : "Elimina prenotazione"}
                </button>
              ) : null}
              <button
                type="button"
                className={`btn small ${serateDash.actNeutral}`}
                disabled={submitting || deletingReservation}
                onClick={props.onClose}
              >
                Annulla
              </button>
            </>
          }
        />
      </div>
      {showPaymentAside ? (
        <aside
          aria-label="Pagamento per pax"
          className={`${clubStyles.card} ${clubStyles.serataEventDetailCard} ${clubStyles.serataReservationShell} ${clubStyles.serataModalDarkScroll}`}
          style={{
            // Allineato al form prenotazione (vedi modal sopra): stesso flex-basis e max-width
            flex: "1 1 20rem",
            maxWidth: "min(40rem, 100%)",
            width: "100%",
            maxHeight: "min(90vh, 720px)",
            overflowY: "auto",
            overscrollBehavior: "contain",
            position: "relative",
            margin: 0,
          }}
          onMouseDown={(e) => e.stopPropagation()}
        >
          <SerataReservationModalPaymentAside
            idPrefix="unified-venue-modal"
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
            paxPaid={paxPaid}
            setPaxPaid={setPaxPaid}
            submitting={submitting}
            fieldsetHeightFull={false}
            paymentListMaxHeight={false}
          />
        </aside>
      ) : null}
      </div>
    </div>,
    document.body
  );
}
