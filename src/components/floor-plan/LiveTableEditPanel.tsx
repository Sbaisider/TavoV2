"use client";

import React, { useEffect, useMemo, useState } from "react";
import type { CSSProperties } from "react";
import { liveRowPropsSyncKey, type LiveRow } from "@/lib/live-row";
import { buildPaymentSummaryForLiveFromReservation } from "@/lib/reservation-live-display";
import { parsePaxPaymentMethodsFromJson, type PaxPaymentMethod } from "@/lib/pax-payment";
import { countPaxPaidInFlags, parsePaxPaidFromJson } from "@/lib/pax-paid";
import styles from "../../app/app/club/club.module.css";
import serateDash from "@/app/app/club/[clubSlug]/serate/SerateList.module.css";
import { buildZoneSelectRows, zoneSelectShouldDisable } from "@/lib/location-zones-ui";
import { PaxPaidCheckbox } from "@/app/app/club/[clubSlug]/serate/[eventId]/SerataReservationFormBody";
import { clubMutationFailure, clubMutationSuccessNotify } from "@/lib/club-mutation-handlers";
import type { OptimisticTelemetryContext } from "@/lib/optimistic-write-telemetry";

export type { LiveRow };

const LTP_SOURCE = "LiveTableEditPanel" as const;
const LTP_CTX_RES_PATCH: OptimisticTelemetryContext = {
  entityType: "reservation",
  source: LTP_SOURCE,
  routePath: "PATCH /api/club/.../reservations/[id] (details)",
};
const LTP_CTX_RES_STATUS: OptimisticTelemetryContext = {
  entityType: "reservation",
  source: LTP_SOURCE,
  routePath: "PATCH /api/club/.../reservations/[id] (status)",
};
const LTP_CTX_LIVE_PATCH: OptimisticTelemetryContext = {
  entityType: "live_table",
  source: LTP_SOURCE,
  routePath: "PATCH /api/club/.../live-tables/[id] (core)",
};
const LTP_CTX_LIVE_MAP: OptimisticTelemetryContext = {
  entityType: "live_table",
  source: LTP_SOURCE,
  routePath: "PATCH /api/club/.../live-tables/[id] (map)",
};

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

type Props = {
  clubSlug: string;
  eventId: string;
  live: LiveRow;
  /** Ruoli che possono creare prenotazioni (form tabellare); usato per «nuova prenotazione» su tavolo libero. */
  canManageReservations?: boolean;
  onExtraMapChanged?: () => void;
  onClose: () => void;
  onSaved: (row: LiveRow) => void;
  /** Solo tavoli sede: select zona da configurazione sede. */
  locationZoneNames?: string[];
  zoneConfigHint?: string | null;
  /** Solo con serata `open` si mostra il select Stato live. */
  serataIsOpen: boolean;
};

function strOrEmpty(v: number | null | undefined): string {
  if (v == null) return "";
  return String(v);
}

function parsePaxPricesFromJson(json: string | null | undefined, pax: number): number[] {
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

function liveStatusToReservationStatus(
  ls: "FREE" | "RESERVED" | "ACTIVE"
): "RESERVED" | "SEATED" | "CANCELLED" {
  if (ls === "FREE") return "CANCELLED";
  if (ls === "ACTIVE") return "SEATED";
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
  if (live.venueTableId) {
    return rows.find((r) => r.venueTableId === live.venueTableId) ?? null;
  }
  return null;
}

export function LiveTableEditPanel({
  clubSlug,
  eventId,
  live,
  canManageReservations = false,
  onExtraMapChanged,
  onClose,
  onSaved,
  locationZoneNames = [],
  zoneConfigHint = null,
  serataIsOpen,
}: Props) {
  const [liveStatus, setLiveStatus] = useState<"FREE" | "RESERVED" | "ACTIVE">(live.liveStatus);
  const [peopleCount, setPeopleCount] = useState(String(live.peopleCount));
  const [prName, setPrName] = useState(live.prName ?? "");
  const [notes, setNotes] = useState(live.notes ?? "");
  const [guestName, setGuestName] = useState(live.guestName ?? "");
  const [zone, setZone] = useState(live.zone ?? "");
  const [paxPaymentMethods, setPaxPaymentMethods] = useState<PaxPaymentMethod[]>([]);
  const [paxPrices, setPaxPrices] = useState<number[]>([]);
  const [paxPaid, setPaxPaid] = useState<boolean[]>([]);
  const [bulkAllPrice, setBulkAllPrice] = useState("");
  const [mapX, setMapX] = useState("");
  const [mapY, setMapY] = useState("");
  const [mapW, setMapW] = useState("");
  const [mapH, setMapH] = useState("");
  const [mapRot, setMapRot] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  async function handleDeleteExtraTable() {
    if (live.tableKind !== "live_event" || !live.venueTableId) return;
    if (
      typeof window !== "undefined" &&
      !window.confirm(`Eliminare il tavolo extra "${live.displayCode}"? L'operazione non è reversibile.`)
    ) {
      return;
    }
    setError(null);
    setDeleting(true);
    try {
      const res = await fetch(
        `/api/club/${encodeURIComponent(clubSlug)}/live-tables/${encodeURIComponent(live.venueTableId)}`,
        { method: "DELETE", credentials: "same-origin" }
      );
      const data = await res.json();
      if (data?.ok) {
        onExtraMapChanged?.();
        onClose();
        return;
      }
      const err = data?.error;
      setError(
        typeof err === "object" && err?.message
          ? err.message
          : typeof err === "string"
            ? err
            : "Eliminazione non riuscita"
      );
    } finally {
      setDeleting(false);
    }
  }

  const paxNum = useMemo(() => {
    const n = parseInt(peopleCount, 10);
    return Number.isFinite(n) && n >= 0 ? n : 0;
  }, [peopleCount]);

  const createVenueReservationMode =
    live.tableKind === "structural" &&
    Boolean(live.venueTableId) &&
    !live.reservationId &&
    live.liveStatus === "FREE" &&
    canManageReservations;

  /** Dipendenza su valori server, non sull’identità dell’oggetto `live` (evita reset a ogni render/polling). */
  const liveSyncKey = liveRowPropsSyncKey(live);

  useEffect(() => {
    setLiveStatus(live.liveStatus);
     const suggestDefaultPax =
      live.tableKind === "structural" &&
      !live.reservationId &&
      live.liveStatus === "FREE" &&
      live.peopleCount === 0 &&
      canManageReservations;
    const effectivePax = suggestDefaultPax ? 1 : Math.max(0, live.peopleCount);
    setPeopleCount(String(effectivePax));
    setPrName(live.prName ?? "");
    setNotes(live.notes ?? "");
    setGuestName(live.guestName ?? "");
    setZone(live.zone ?? "");
    const p = effectivePax;
    if (live.tableKind === "structural" && live.reservationId) {
      setPaxPaymentMethods(parsePaxPaymentMethodsFromJson(live.paxPaymentJson ?? null, p));
      setPaxPrices(parsePaxPricesFromJson(live.paxPricesJson ?? null, p));
      setPaxPaid(parsePaxPaidFromJson(live.paxPaidJson ?? null, p));
    } else if (live.tableKind === "structural") {
      setPaxPaymentMethods(parsePaxPaymentMethodsFromJson(null, p));
      setPaxPrices(parsePaxPricesFromJson(null, p));
      setPaxPaid(parsePaxPaidFromJson(null, p));
    } else {
      setPaxPaymentMethods(parsePaxPaymentMethodsFromJson(null, p));
      setPaxPrices(parsePaxPricesFromJson(null, p));
      setPaxPaid(parsePaxPaidFromJson(null, p));
    }
  }, [liveSyncKey, canManageReservations]);

  useEffect(() => {
    setPaxPaymentMethods((prev) => {
      const next = prev.slice(0, paxNum);
      while (next.length < paxNum) next.push("contanti");
      return next;
    });
    setPaxPrices((prev) => {
      const next = prev.slice(0, paxNum);
      while (next.length < paxNum) next.push(0);
      return next;
    });
    setPaxPaid((prev) => {
      const next = prev.slice(0, paxNum);
      while (next.length < paxNum) next.push(false);
      return next;
    });
  }, [paxNum]);

  const paxPaymentCartaCount =
    paxNum > 0 ? paxPaymentMethods.slice(0, paxNum).filter((m) => m === "carta").length : 0;
  const paxPaymentContantiCount = paxNum - paxPaymentCartaCount;

  const paxPricesSubtotal =
    paxNum > 0
      ? paxPrices.slice(0, paxNum).reduce((a, b) => a + (Number.isFinite(b) ? b : 0), 0)
      : 0;

  const derivedPaymentSummary = useMemo(() => {
    if (paxNum <= 0) return null;
    const json = JSON.stringify(paxPaymentMethods.slice(0, paxNum));
    return buildPaymentSummaryForLiveFromReservation(
      paxNum,
      json,
      JSON.stringify(paxPrices.slice(0, paxNum))
    );
  }, [paxNum, paxPaymentMethods, paxPrices]);

  function applyBulkPriceToAllPax() {
    if (paxNum <= 0) return;
    const raw = bulkAllPrice.trim().replace(",", ".");
    const v = parseFloat(raw);
    if (!Number.isFinite(v) || v < 0) return;
    const rounded = Math.round(v * 100) / 100;
    setPaxPrices(Array.from({ length: paxNum }, () => rounded));
  }

  useEffect(() => {
    if (live.tableKind !== "live_event") {
      setMapX("");
      setMapY("");
      setMapW("");
      setMapH("");
      setMapRot("");
      return;
    }
    setMapX(strOrEmpty(live.mapCanvasX));
    setMapY(strOrEmpty(live.mapCanvasY));
    setMapW(strOrEmpty(live.mapCanvasW));
    setMapH(strOrEmpty(live.mapCanvasH));
    setMapRot(strOrEmpty(live.mapCanvasRotation ?? 0));
  }, [
    live.tableKind,
    live.mapCanvasX,
    live.mapCanvasY,
    live.mapCanvasW,
    live.mapCanvasH,
    live.mapCanvasRotation,
  ]);

  const patchUrl =
    live.venueTableId != null
      ? `/api/club/${encodeURIComponent(clubSlug)}/live-tables/${encodeURIComponent(live.venueTableId)}`
      : null;

  const parseOptInt = (s: string): number | null => {
    const t = s.trim();
    if (t === "") return null;
    const n = parseInt(t, 10);
    return Number.isFinite(n) ? n : null;
  };

  function setAllPaxPayment(method: PaxPaymentMethod) {
    if (paxNum <= 0) return;
    setPaxPaymentMethods(Array.from({ length: paxNum }, () => method));
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const methods = paxPaymentMethods.slice(0, paxNum);
    const payJson = paxNum > 0 ? JSON.stringify(methods) : null;
    const pricesJson = paxNum > 0 ? JSON.stringify(paxPrices.slice(0, paxNum)) : null;
    const paymentSummary = buildPaymentSummaryForLiveFromReservation(paxNum, payJson, pricesJson);
    const payers = paxNum;

    if (createVenueReservationMode && live.venueTableId) {
      if (!guestName.trim()) {
        setError("Indica il nome cliente per creare la prenotazione.");
        return;
      }
      if (paxNum <= 0) {
        setError("Indica almeno 1 pax per la prenotazione.");
        return;
      }
      setSaving(true);
      try {
        const res = await fetch(`/api/club/${encodeURIComponent(clubSlug)}/reservations`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            eventId,
            venueTableId: live.venueTableId,
            guestName: guestName.trim(),
            pax: paxNum,
            notes: notes.trim() || null,
            prName: prName.trim() || null,
            zone: zone.trim() || null,
            paxPaymentMethods: paxNum > 0 ? methods : undefined,
            paxPrices: paxNum > 0 ? paxPrices.slice(0, paxNum) : undefined,
            paxPaid: paxNum > 0 ? paxPaid.slice(0, paxNum) : undefined,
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
        const row = await fetchLiveRowAfterSave(clubSlug, eventId, live);
        if (row) onSaved(row);
        else onClose();
        return;
      } finally {
        setSaving(false);
      }
    }

    if (!patchUrl) {
      setError("Dati tavolo non validi");
      return;
    }

    setSaving(true);
    try {
      if (live.tableKind === "structural" && live.venueTableId && live.reservationId) {
        const resExp = live.reservationUpdatedAt?.trim();
        if (!resExp) {
          setError("Dati prenotazione non aggiornati: ricarica la serata e riprova.");
          return;
        }
        const resPatch = await fetch(
          `/api/club/${encodeURIComponent(clubSlug)}/reservations/${encodeURIComponent(live.reservationId)}`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              venueTableId: live.venueTableId,
              expectedUpdatedAt: resExp,
              guestName: guestName.trim() || null,
              pax: paxNum,
              notes: notes.trim() || null,
              prName: prName.trim() || null,
              zone: zone.trim() || null,
              paxPaymentMethods: paxNum > 0 ? methods : [],
              paxPrices: paxNum > 0 ? paxPrices.slice(0, paxNum) : [],
              paxPaid: paxNum > 0 ? paxPaid.slice(0, paxNum) : [],
            }),
            credentials: "same-origin",
          }
        );
        const dataPatch = await resPatch.json();
        if (!dataPatch?.ok) {
          const failP = clubMutationFailure(
            dataPatch,
            eventId,
            LTP_CTX_RES_PATCH,
            "Aggiornamento prenotazione non riuscito"
          );
          setError(failP.message);
          return;
        }
        clubMutationSuccessNotify(dataPatch, LTP_CTX_RES_PATCH);

        let resTok =
          (dataPatch.data as { updatedAt?: string } | undefined)?.updatedAt ?? resExp;
        const targetStatus = liveStatusToReservationStatus(liveStatus);
        const curSt = live.reservationStatus ?? "";
        if (targetStatus !== curSt) {
          const resSt = await fetch(
            `/api/club/${encodeURIComponent(clubSlug)}/reservations/${encodeURIComponent(live.reservationId)}`,
            {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ status: targetStatus, expectedUpdatedAt: resTok }),
              credentials: "same-origin",
            }
          );
          const dataSt = await resSt.json();
          if (!dataSt?.ok) {
            const failS = clubMutationFailure(
              dataSt,
              eventId,
              LTP_CTX_RES_STATUS,
              "Aggiornamento stato non riuscito"
            );
            setError(failS.message);
            return;
          }
          clubMutationSuccessNotify(dataSt, LTP_CTX_RES_STATUS);
          const stRow = dataSt.data as { updatedAt?: string } | undefined;
          if (stRow?.updatedAt) resTok = stRow.updatedAt;
        }

        const rowFresh = await fetchLiveRowAfterSave(clubSlug, eventId, live);
        const liveTok = rowFresh?.updatedAt ?? live.updatedAt;
        if (!liveTok?.trim()) {
          setError("Stato tavolo non aggiornato: ricarica la serata e riprova.");
          return;
        }
        const resLiveP = await fetch(patchUrl, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ eventId, payersCount: payers, expectedUpdatedAt: liveTok }),
          credentials: "same-origin",
        });
        const livePJson = await resLiveP.json();
        if (!livePJson?.ok || !livePJson?.data) {
          const failL = clubMutationFailure(
            livePJson,
            eventId,
            LTP_CTX_LIVE_PATCH,
            "Aggiornamento stato tavolo non riuscito."
          );
          setError(failL.message);
          return;
        }
        clubMutationSuccessNotify(livePJson, LTP_CTX_LIVE_PATCH);

        const row = (livePJson.data as LiveRow) ?? rowFresh;
        if (row) onSaved(row);
        else onClose();
        return;
      }

      const liveTokOp = live.updatedAt?.trim();
      if (!liveTokOp) {
        setError("Stato tavolo non disponibile: ricarica la serata e riprova.");
        return;
      }
      const res = await fetch(patchUrl, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventId,
          expectedUpdatedAt: liveTokOp,
          liveStatus,
          peopleCount: paxNum,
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
        const failD = clubMutationFailure(data, eventId, LTP_CTX_LIVE_PATCH, "Errore salvataggio");
        setError(failD.message);
        return;
      }
      clubMutationSuccessNotify(data, LTP_CTX_LIVE_PATCH);

      if (live.tableKind === "live_event") {
        const mx = parseOptInt(mapX);
        const my = parseOptInt(mapY);
        const mw = parseOptInt(mapW);
        const mh = parseOptInt(mapH);
        const mrot = parseOptInt(mapRot);
        const mapTok = (data.data as LiveRow | undefined)?.updatedAt?.trim();
        if (!mapTok) {
          setError("Stato tavolo non disponibile dopo il salvataggio. Ricarica.");
          return;
        }
        const mapBody =
          mx != null && my != null
            ? {
                eventId,
                expectedUpdatedAt: mapTok,
                mapCanvasX: mx,
                mapCanvasY: my,
                mapCanvasW: mw ?? 48,
                mapCanvasH: mh ?? 36,
                mapCanvasRotation: mrot ?? 0,
              }
            : {
                eventId,
                expectedUpdatedAt: mapTok,
                mapCanvasX: null,
                mapCanvasY: null,
                mapCanvasW: null,
                mapCanvasH: null,
                mapCanvasRotation: null,
              };
        const res2 = await fetch(patchUrl, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(mapBody),
          credentials: "same-origin",
        });
        const mapData = await res2.json();
        if (!mapData?.ok || !mapData?.data) {
          const failM = clubMutationFailure(
            mapData,
            eventId,
            LTP_CTX_LIVE_MAP,
            "Stato live salvato; aggiornamento posizione mappa non riuscito."
          );
          setError(failM.message);
          onSaved(data.data as LiveRow);
          return;
        }
        clubMutationSuccessNotify(mapData, LTP_CTX_LIVE_MAP);
        onExtraMapChanged?.();
        onSaved(mapData.data as LiveRow);
        return;
      }

      onSaved(data.data as LiveRow);
    } finally {
      setSaving(false);
    }
  };

  const title =
    live.tableKind === "live_event"
      ? `Tavolo extra · ${live.displayCode}`
      : createVenueReservationMode
        ? `Nuova prenotazione · ${live.displayCode}`
        : `Tavolo ${live.displayCode}`;

  const showStructuredPayments =
    live.tableKind === "structural" || live.tableKind === "live_event";

  const venueZoneRows =
    live.tableKind === "structural" ? buildZoneSelectRows(locationZoneNames, zone) : [];
  const venueZoneSelectDisabled =
    live.tableKind === "structural" &&
    (zoneConfigHint != null || zoneSelectShouldDisable(locationZoneNames, zone));
  const venueZoneHelp =
    live.tableKind === "structural"
      ? (zoneConfigHint ??
        (venueZoneSelectDisabled
          ? "Nessuna zona configurata per questa sede. Aggiungile da Sedi → seleziona la sede."
          : null))
      : null;

  const selectLikeStyle: CSSProperties = {
    width: "100%",
    padding: "var(--space-2) var(--space-3)",
    borderRadius: 999,
    border: "1px solid var(--line)",
    background: "var(--bg-elev)",
    color: "var(--text)",
  };

  return (
    <div
      className="card"
      style={{
        padding: "var(--space-4)",
        maxWidth: "min(36rem, 100%)",
      }}
    >
      <h3 id="live-table-edit-heading" style={{ marginBottom: "var(--space-3)", fontSize: "1rem" }}>
        {title}
      </h3>
      <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "var(--space-3)" }}>
        {serataIsOpen && !createVenueReservationMode && (
          <div>
            <label className="small" style={{ display: "block", marginBottom: 4, color: "var(--muted)" }}>
              Stato
            </label>
            <select
              value={liveStatus}
              onChange={(e) => setLiveStatus(e.target.value as "FREE" | "RESERVED" | "ACTIVE")}
              style={{
                width: "100%",
                padding: "var(--space-2) var(--space-3)",
                borderRadius: 999,
                border: "1px solid var(--line)",
                background: "var(--bg-elev)",
                color: "var(--text)",
              }}
            >
              <option value="FREE">Libero</option>
              <option value="RESERVED">Prenotato</option>
              <option value="ACTIVE">Arrivato</option>
            </select>
          </div>
        )}
        {createVenueReservationMode && (
          <p className="small" style={{ color: "var(--muted)", margin: 0 }}>
            Verrà creato un record prenotazione come in &quot;Tavoli e prenotazioni&quot; e aggiornato lo stato live.
          </p>
        )}

        <div>
          <label className="small" style={{ display: "block", marginBottom: 4, color: "var(--muted)" }}>
            Nome prenotazione / ospite
          </label>
          <input
            type="text"
            value={guestName}
            onChange={(e) => setGuestName(e.target.value)}
            placeholder="Cliente"
            className={styles.fieldInput}
            style={{
              width: "100%",
              padding: "var(--space-2) var(--space-3)",
              borderRadius: 999,
              border: "1px solid var(--line)",
              background: "var(--bg-elev)",
              color: "var(--text)",
            }}
          />
        </div>
        <div>
          <label className="small" style={{ display: "block", marginBottom: 4, color: "var(--muted)" }}>
            Zona
          </label>
          {live.tableKind === "structural" ? (
            <>
              <select
                value={zone}
                onChange={(e) => setZone(e.target.value)}
                disabled={venueZoneSelectDisabled}
                style={selectLikeStyle}
              >
                <option value="">— Nessuna zona —</option>
                {venueZoneRows.map((r) => (
                  <option key={`${r.value}-${r.label}`} value={r.value}>
                    {r.label}
                  </option>
                ))}
              </select>
              {venueZoneHelp ? (
                <p className="small" style={{ marginTop: 6, color: "var(--muted)" }}>
                  {venueZoneHelp}
                </p>
              ) : null}
            </>
          ) : (
            <input
              type="text"
              value={zone}
              onChange={(e) => setZone(e.target.value)}
              placeholder="Zona"
              autoComplete="off"
              className={styles.fieldInput}
              style={selectLikeStyle}
            />
          )}
        </div>
        <div>
          <label className="small" style={{ display: "block", marginBottom: 4, color: "var(--muted)" }}>
            Nome PR
          </label>
          <input
            type="text"
            value={prName}
            onChange={(e) => setPrName(e.target.value)}
            placeholder="Nome PR"
            className={styles.fieldInput}
            style={{
              width: "100%",
              padding: "var(--space-2) var(--space-3)",
              borderRadius: 999,
              border: "1px solid var(--line)",
              background: "var(--bg-elev)",
              color: "var(--text)",
            }}
          />
        </div>
        <div>
          <label className="small" style={{ display: "block", marginBottom: 4, color: "var(--muted)" }}>
            Pax
          </label>
          <input
            type="number"
            min={0}
            value={peopleCount}
            onChange={(e) => setPeopleCount(e.target.value)}
            className={styles.fieldInput}
            style={{
              width: "100%",
              padding: "var(--space-2) var(--space-3)",
              borderRadius: 999,
              border: "1px solid var(--line)",
              background: "var(--bg-elev)",
              color: "var(--text)",
            }}
          />
        </div>

        {showStructuredPayments && paxNum > 0 && (
          <fieldset
            style={{
              border: "1px solid color-mix(in srgb, var(--muted) 35%, transparent)",
              borderRadius: "var(--r-m)",
              padding: "var(--space-3)",
              margin: 0,
            }}
          >
            <legend className="small" style={{ padding: "0 var(--space-1)", fontWeight: 600, color: "var(--muted)" }}>
              Pagamento per pax
            </legend>
            <div style={{ marginBottom: "var(--space-3)" }}>
              <p className="small" style={{ margin: "0 0 6px", fontSize: 12, color: "var(--muted)" }}>
                {paxPaymentCartaCount} carta · {paxPaymentContantiCount} contanti
              </p>
              <p className="small" style={{ margin: "0 0 8px", fontSize: 12, color: "var(--muted)" }}>
                {countPaxPaidInFlags(paxPaid.slice(0, paxNum))}/{paxNum} pagato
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
              <span style={{ fontSize: 12, color: "var(--muted)", fontWeight: 600 }}>Metodo per tutti:</span>
              <div style={{ display: "flex", gap: 6, minWidth: 0, flex: "1 1 200px", maxWidth: 280 }}>
                <button
                  type="button"
                  aria-pressed={paxPaymentContantiCount === paxNum && paxNum > 0}
                  style={paxPayToggleStyle("contanti", paxPaymentContantiCount === paxNum && paxNum > 0)}
                  onClick={() => setAllPaxPayment("contanti")}
                  disabled={saving}
                >
                  💵 Contanti
                </button>
                <button
                  type="button"
                  aria-pressed={paxPaymentCartaCount === paxNum && paxNum > 0}
                  style={paxPayToggleStyle("carta", paxPaymentCartaCount === paxNum && paxNum > 0)}
                  onClick={() => setAllPaxPayment("carta")}
                  disabled={saving}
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
                htmlFor="live-table-edit-bulk-unit"
                style={{ fontSize: 12, color: "var(--muted)", fontWeight: 600 }}
              >
                Prezzo unitario per tutti (€)
              </label>
              <input
                id="live-table-edit-bulk-unit"
                type="text"
                inputMode="decimal"
                className={styles.fieldInput}
                value={bulkAllPrice}
                onChange={(e) => setBulkAllPrice(e.target.value)}
                placeholder="es. 25,00"
                autoComplete="off"
                disabled={saving}
                style={{ maxWidth: "7.5rem", fontSize: 13, padding: "6px 10px", minHeight: 36 }}
              />
              <span className={serateDash.cellActions}>
                <button
                  type="button"
                  className={`btn small ${serateDash.actNeutral}`}
                  onClick={applyBulkPriceToAllPax}
                  disabled={saving || paxNum <= 0}
                >
                  Applica a tutti
                </button>
              </span>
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
                {Array.from({ length: paxNum }, (_, i) => {
                  const method = paxPaymentMethods[i] ?? "contanti";
                  return (
                    <div key={i} style={{ display: "flex", flexDirection: "column", gap: 6, minWidth: 0 }}>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: "var(--space-2)",
                          minWidth: 0,
                          width: "100%",
                        }}
                      >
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
                        <PaxPaidCheckbox
                          idPrefix="live-table-edit"
                          index={i}
                          paxPaid={paxPaid}
                          setPaxPaid={setPaxPaid}
                          submitting={saving}
                        />
                      </div>
                      <div
                        role="group"
                        aria-label={`Pagamento pax ${i + 1}`}
                        style={{ display: "flex", gap: 6, width: "100%" }}
                      >
                        <button
                          type="button"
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
                          disabled={saving}
                        >
                          💵
                        </button>
                        <button
                          type="button"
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
                          disabled={saving}
                        >
                          💳
                        </button>
                      </div>
                      <input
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
                        disabled={saving}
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
            {derivedPaymentSummary ? (
              <p className="small" style={{ marginTop: 12, marginBottom: 0, color: "var(--muted)" }}>
                <span style={{ fontWeight: 600, color: "var(--text)" }}>Sintesi su stato live: </span>
                {derivedPaymentSummary}
              </p>
            ) : null}
          </fieldset>
        )}
        {showStructuredPayments && paxNum <= 0 && (
          <p className="small" style={{ margin: 0, color: "var(--muted)" }}>
            Imposta il numero di pax per vedere contanti/carta e importo per ospite.
          </p>
        )}

        <div>
          <label className="small" style={{ display: "block", marginBottom: 4, color: "var(--muted)" }}>
            Note
          </label>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Note"
            style={{
              width: "100%",
              padding: "var(--space-2) var(--space-3)",
              borderRadius: 999,
              border: "1px solid var(--line)",
              background: "var(--bg-elev)",
              color: "var(--text)",
            }}
          />
        </div>

        {live.tableKind === "live_event" && (
          <div
            style={{
              paddingTop: "var(--space-2)",
              borderTop: "1px solid var(--line)",
            }}
          >
            <p className="small" style={{ marginBottom: "var(--space-2)", color: "var(--muted)" }}>
              Posizione su mappa serata (px canvas piantina; non modifica la piantina standard). Lascia vuoto per
              togliere dall’overlay. Trascina il riquadro tratteggiato sulla mappa per spostare.
            </p>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "var(--space-2)" }}>
              <div>
                <label className="small" style={{ display: "block", marginBottom: 4, color: "var(--muted)" }}>
                  X
                </label>
                <input
                  value={mapX}
                  onChange={(e) => setMapX(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "var(--space-2) var(--space-3)",
                    borderRadius: 999,
                    border: "1px solid var(--line)",
                    background: "var(--bg-elev)",
                    color: "var(--text)",
                  }}
                />
              </div>
              <div>
                <label className="small" style={{ display: "block", marginBottom: 4, color: "var(--muted)" }}>
                  Y
                </label>
                <input
                  value={mapY}
                  onChange={(e) => setMapY(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "var(--space-2) var(--space-3)",
                    borderRadius: 999,
                    border: "1px solid var(--line)",
                    background: "var(--bg-elev)",
                    color: "var(--text)",
                  }}
                />
              </div>
              <div>
                <label className="small" style={{ display: "block", marginBottom: 4, color: "var(--muted)" }}>
                  Larghezza
                </label>
                <input
                  value={mapW}
                  onChange={(e) => setMapW(e.target.value)}
                  placeholder="48"
                  style={{
                    width: "100%",
                    padding: "var(--space-2) var(--space-3)",
                    borderRadius: 999,
                    border: "1px solid var(--line)",
                    background: "var(--bg-elev)",
                    color: "var(--text)",
                  }}
                />
              </div>
              <div>
                <label className="small" style={{ display: "block", marginBottom: 4, color: "var(--muted)" }}>
                  Altezza
                </label>
                <input
                  value={mapH}
                  onChange={(e) => setMapH(e.target.value)}
                  placeholder="36"
                  style={{
                    width: "100%",
                    padding: "var(--space-2) var(--space-3)",
                    borderRadius: 999,
                    border: "1px solid var(--line)",
                    background: "var(--bg-elev)",
                    color: "var(--text)",
                  }}
                />
              </div>
              <div style={{ gridColumn: "1 / -1" }}>
                <label className="small" style={{ display: "block", marginBottom: 4, color: "var(--muted)" }}>
                  Rotazione (gradi)
                </label>
                <input
                  value={mapRot}
                  onChange={(e) => setMapRot(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "var(--space-2) var(--space-3)",
                    borderRadius: 999,
                    border: "1px solid var(--line)",
                    background: "var(--bg-elev)",
                    color: "var(--text)",
                  }}
                />
              </div>
            </div>
          </div>
        )}

        {error && <p style={{ color: "var(--danger, #e74c3c)", fontSize: 14 }}>{error}</p>}
        <div style={{ marginTop: "var(--space-2)" }}>
          <span className={`${serateDash.cellActions} ${serateDash.cellActionsInlineStart}`}>
            <button type="button" className={`btn small ${serateDash.actNeutral}`} onClick={onClose}>
              Chiudi
            </button>
            {live.tableKind === "live_event" ? (
              <button
                type="button"
                className={`btn small ${serateDash.actDanger}`}
                onClick={handleDeleteExtraTable}
                disabled={saving || deleting}
              >
                {deleting ? "Eliminazione…" : "Elimina tavolo"}
              </button>
            ) : null}
            <button
              type="submit"
              className={`btn small ${serateDash.actPrimary}`}
              disabled={
                saving ||
                (createVenueReservationMode && !canManageReservations) ||
                (createVenueReservationMode && (!guestName.trim() || paxNum <= 0))
              }
            >
              {saving ? "Salvataggio…" : createVenueReservationMode ? "Crea prenotazione" : "Salva"}
            </button>
          </span>
        </div>
      </form>
    </div>
  );
}
