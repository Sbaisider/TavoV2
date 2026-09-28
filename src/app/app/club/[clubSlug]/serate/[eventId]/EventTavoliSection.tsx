"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { useBodyScrollLock } from "@/lib/body-scroll-lock";
import { SERATA_LIVE_SYNC, SERATA_RESERVATIONS_SYNC, type SerataSyncDetail } from "@/lib/serata-sync-events";
import styles from "@/modules/club/ui/club.module.css";
import serateDash from "@/modules/club/reservations/ui/SerateList.module.css";
import cardStyles from "./SerataReservationRow.module.css";
import {
  UnifiedVenueTableModal,
  type UnifiedVenueReservationPayload,
} from "@/components/floor-plan/UnifiedVenueTableModal";
import {
  SerataReservationFormBody,
  SerataReservationModalPaymentAside,
} from "@/modules/club/reservations/ui/SerataReservationFormBody";
import { parsePaxFromInput, type PaxPaymentMethod } from "@/modules/club/reservations/ui/serataReservationFormShared";
import { sumPaxPricesFromReservationJson } from "@/lib/pax-prices-total";
import { countPaxPaidFromJson } from "@/lib/pax-paid";
import { TableOrdersListModal } from "@/components/orders/TableOrdersListModal";

function reservationStatusLabel(status: string): string {
  if (status === "RESERVED") return "Prenotato";
  if (status === "SEATED") return "Arrivato";
  if (status === "NO_SHOW") return "No-show";
  if (status === "CANCELLED") return "Annullata";
  if (status === "FREE") return "Libero";
  return status;
}

/** Etichetta del badge "non operativa" che distingue no-show da annullata (matter è CANCELLED per entrambi). */
function nonOperativeCancelledLabel(status: string): string {
  return status === "NO_SHOW" ? "No-show — non operativa" : "Annullata — non operativa";
}

const elencoIconSvgProps = {
  width: 18,
  height: 18,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.5,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true as const,
};

function ElencoIconTable() {
  return (
    <svg {...elencoIconSvgProps}>
      <rect x="3" y="4" width="18" height="15" rx="2" />
      <path d="M3 10h18M10 4v15" />
    </svg>
  );
}

function ElencoIconVenue() {
  return (
    <svg {...elencoIconSvgProps}>
      <path d="M12 21s7-4.5 7-11a7 7 0 1 0-14 0c0 6.5 7 11 7 11z" />
      <circle cx="12" cy="10" r="2.5" />
    </svg>
  );
}

/** Silhouette PR / referente (testa + spalle, stile icona utente classica). */
function ElencoIconPrUser() {
  return (
    <svg {...elencoIconSvgProps}>
      <circle cx="12" cy="8" r="3.5" />
      <path d="M5.5 20.5v-.5a4.5 4.5 0 0 1 4.5-4.5h5a4.5 4.5 0 0 1 4.5 4.5v.5" />
    </svg>
  );
}

function ElencoIconPayment() {
  return (
    <svg {...elencoIconSvgProps}>
      <rect x="2" y="5" width="20" height="14" rx="2" />
      <path d="M2 10h20" />
      <path d="M6 15h4" />
    </svg>
  );
}

function ElencoIconTotal() {
  return (
    <svg {...elencoIconSvgProps}>
      <circle cx="9.5" cy="14" r="5.5" />
      <circle cx="14.5" cy="10" r="5.5" />
    </svg>
  );
}

function ElencoIconAlert() {
  return (
    <svg {...elencoIconSvgProps}>
      <path d="M12 9v4M12 17h.01" />
      <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
    </svg>
  );
}

const fmtEur = (n: number) =>
  n.toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * Blocco denaro della card prenotazione (mini-conto). Budget e Consumato non vanno
 * MAI sommati: l'incasso del tavolo = max(budget, consumato) (regola pavimento tavolo).
 * Con entrambe le voci presenti mostra il conto + riga "Da incassare" + chip over-budget;
 * con una sola voce mostra una riga singola (nessun rischio di somma).
 */
function MoneyBlock({
  priceTotal,
  ordersTotalEur,
}: {
  priceTotal: number | null;
  ordersTotalEur: number;
}) {
  const hasBudget = priceTotal != null && priceTotal > 0;
  const hasOrders = ordersTotalEur > 0;
  if (!hasBudget && !hasOrders) return null;

  if (hasBudget && hasOrders) {
    const budget = priceTotal as number;
    const consumo = ordersTotalEur;
    const incasso = Math.max(budget, consumo);
    const over = consumo > budget ? consumo - budget : 0;
    return (
      <div className={cardStyles.miniConto}>
        <div className={cardStyles.miniContoRow}>
          <span className={cardStyles.miniContoLabel}>Budget tavolo</span>
          <span className={cardStyles.miniContoValue}>€ {fmtEur(budget)}</span>
        </div>
        <div className={cardStyles.miniContoRow}>
          <span className={cardStyles.miniContoLabel}>Consumato</span>
          <span className={cardStyles.miniContoValue}>€ {fmtEur(consumo)}</span>
        </div>
        <div className={cardStyles.miniContoTotalRow}>
          <span className={cardStyles.miniContoTotalLabel}>Da incassare</span>
          <span className={cardStyles.miniContoTotalRight}>
            {over > 0 ? (
              <span className={cardStyles.overBudgetChip}>+{fmtEur(over)} oltre budget</span>
            ) : null}
            <span className={cardStyles.miniContoTotalValue}>€ {fmtEur(incasso)}</span>
          </span>
        </div>
      </div>
    );
  }

  // Una sola voce: riga singola, niente totale (nessuna ambiguità di somma).
  const soloLabel = hasBudget ? "Prezzo tavolo" : "Consumato";
  const soloValue = hasBudget ? (priceTotal as number) : ordersTotalEur;
  return (
    <div className={cardStyles.miniConto}>
      <div className={cardStyles.miniContoSoloRow}>
        <span className={cardStyles.miniContoTotalLabel}>{soloLabel}</span>
        <span className={cardStyles.miniContoSoloValue}>€ {fmtEur(soloValue)}</span>
      </div>
    </div>
  );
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
  paxPaidJson?: string | null;
  /** `table_reservations.updated_at` — richiesto per PATCH con guard ottimistica (Task 5.4). */
  updatedAt: string;
  integrityState?: "VALID" | "INVALID";
  integrityIssues?: string[];
  operationalMatter?: "ACTIVE" | "CANCELLED" | "HISTORICAL";
};

function reservationToUnifiedModalPayload(r: Reservation): UnifiedVenueReservationPayload {
  return {
    id: r.id,
    venueTableId: r.venueTableId,
    guestName: r.guestName,
    pax: r.pax,
    notes: r.notes,
    prName: r.prName ?? null,
    zone: r.zone ?? null,
    paxPaymentJson: r.paxPaymentJson ?? null,
    paxPricesJson: r.paxPricesJson ?? null,
    paxPaidJson: r.paxPaidJson ?? null,
    status: r.status,
    integrityState: r.integrityState,
    integrityIssues: r.integrityIssues,
    operationalMatter: r.operationalMatter,
    updatedAt: r.updatedAt,
  };
}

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
  /** Solo vista «Elenco» (e pagina solo elenco): info prenotazione in blocchi verticali separati da linee. */
  elencoStackedLayout?: boolean;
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
  /**
   * TS-0.1: la ricevuta cover espone importi e metodo di pagamento — il link si
   * mostra solo ai ruoli che possono scaricarla (FINANCE_READ_ROLES + cassa);
   * il gate vero resta comunque sul server (route receipt).
   */
  canDownloadReceipt?: boolean;
  /** Serata in stato `open`: il modale modifica prenotazione mostra il controllo Stato. */
  serataIsOpen: boolean;
  /**
   * Ondata 2A (2026-06-01): conteggio ordini per ogni prenotazione del tavolo.
   * Map<reservationId, count>. Usato per il badge "Ordini (N)" sulle righe.
   * Default vuoto se non fornito (badge mostrerà "0" o solo "Ordini").
   */
  ordersByReservation?: Record<string, number>;
  /**
   * Somma totali (centesimi) degli ordini committati (INVIATO/LETTO/TERMINATO) per
   * prenotazione. Map<reservationId, totalCents>. Mostrata sulla card come consumato
   * reale, distinto dal prezzo prenotazione (prezzi paganti). Default vuoto.
   */
  orderTotalByReservation?: Record<string, number>;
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
  elencoStackedLayout = false,
  reservationsIntegritySummary,
  initialReservations,
  ordersByReservation,
  orderTotalByReservation,
  tables,
  canManage,
  canDownloadReceipt = false,
  serataIsOpen,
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
  const [paxPaid, setPaxPaid] = useState<boolean[]>([]);
  const [bulkAllPrice, setBulkAllPrice] = useState("");
  const [notes, setNotes] = useState("");
  const [prName, setPrName] = useState("");
  const [zone, setZone] = useState("");
  const [venueTableId, setVenueTableId] = useState("");
  const [editingReservation, setEditingReservation] = useState<UnifiedVenueReservationPayload | null>(
    null
  );
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [modalMounted, setModalMounted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  // Ondata 2A: modale lista ordini per tavolo. Sostituisce il flow diretto
  // "Crea ordine" → composer su prenotazione. Tutti gli entry-point (Elenco,
  // Piantina, modale modifica prenotazione) convergono qui.
  const [tableOrdersModal, setTableOrdersModal] = useState<{
    reservationId: string;
    tableLabel: string;
  } | null>(null);
  // Contatore ordini per reservation_id: letto DIRETTAMENTE dalla prop server-side.
  // La prop resta fresca perché il modale chiama `router.refresh()` ad ogni cambiamento
  // (ricalcolo del count dalla DB). Niente state locale: uno useState inizializzato una
  // sola volta dalla prop resterebbe fermo dopo il refresh (badge stale). Coerente con la
  // decisione 2026-06-01 di NON bumpare il contatore in modo ottimistico.
  const orderCountByRes = ordersByReservation ?? {};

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

  const showCreatePaymentAside = paxNumForForm > 0;

  function resetCreateForm() {
    setGuestName("");
    setPax("");
    setPaxPaymentMethods([]);
    setPaxPrices([]);
    setPaxPaid([]);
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

  /** T3 — marca l'intero cover come incassato (paxPaid tutti true) via guard ottimistica. */
  async function handleMarkReservationPaid(r: Reservation) {
    setActionError(null);
    if (!window.confirm("Segnare l'intero cover come incassato per questa prenotazione?")) {
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch(
        `/api/club/${encodeURIComponent(clubSlug)}/reservations/${encodeURIComponent(r.id)}/mark-paid`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({ expectedUpdatedAt: r.updatedAt }),
        }
      );
      const data = await res.json();
      if (data?.ok) {
        const updated = data.data as { paxPaidJson?: string | null; updatedAt: string };
        setReservations((prev) =>
          prev.map((x) =>
            x.id === r.id
              ? { ...x, paxPaidJson: updated.paxPaidJson ?? x.paxPaidJson, updatedAt: updated.updatedAt }
              : x
          )
        );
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
            : "Errore nel segnare il pagamento";
      setActionError(msg);
    } finally {
      setSubmitting(false);
    }
  }

  function renderReservationRow(r: Reservation) {
    const paySummary = formatPaxPaymentsSummary(r.paxPaymentJson, r.pax);
    const paidFragment =
      r.pax > 0 ? `${countPaxPaidFromJson(r.paxPaidJson ?? null, r.pax)}/${r.pax} pagato` : null;
    const paymentDisplay = [paySummary, paidFragment].filter(Boolean).join(" · ") || null;
    const priceTotal = sumPaxPricesFromReservationJson(r.paxPricesJson ?? null, r.pax);
    // Consumato reale: somma ordini committati del tavolo (in EUR), 0 se nessuno.
    const ordersTotalEur = (orderTotalByReservation?.[r.id] ?? 0) / 100;
    const statusLabel = reservationStatusLabel(r.status);
    const tableCode = tables.find((t) => t.id === r.venueTableId)?.code ?? r.venueTableId;
    const rootTone =
      r.status === "RESERVED"
        ? cardStyles.rootReserved
        : r.status === "SEATED"
          ? cardStyles.rootSeated
          : cardStyles.rootNeutral;
    const accentRailTone =
      r.status === "RESERVED"
        ? cardStyles.accentRailReserved
        : r.status === "SEATED"
          ? cardStyles.accentRailSeated
          : cardStyles.accentRailNeutral;
    const tierWrap = cardStyles.tierFlat;
    return (
      <li
        key={r.id}
        className={`${cardStyles.root} ${rootTone} ${elencoStackedLayout ? cardStyles.rootElenco : ""}`}
      >
        <div aria-hidden className={`${cardStyles.accentRail} ${accentRailTone}`} />
        <div className={`${cardStyles.row} ${elencoStackedLayout ? "" : cardStyles.rowStacked}`}>
          <div
            className={`${cardStyles.main} ${elencoStackedLayout ? cardStyles.mainElenco : ""}`}
          >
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
            {elencoStackedLayout ? (
              <div className={cardStyles.elencoHStrip}>
                <div className={cardStyles.elencoHSeg}>
                  <span className={cardStyles.elencoIconWrap}>
                    <ElencoIconTable />
                  </span>
                  <div className={cardStyles.elencoSegBody}>
                    <div className={`${cardStyles.primaryBlock} ${cardStyles.primaryBlockElenco}`}>
                      <span className={cardStyles.primaryPrefix}>Tavolo</span>
                      <span className={cardStyles.tableCode}>{tableCode}</span>
                      {r.guestName ? (
                        <>
                          <span className={cardStyles.softSep} aria-hidden>
                            ·
                          </span>
                          <span className={cardStyles.guestName}>{r.guestName}</span>
                        </>
                      ) : null}
                      {r.pax > 0 ? (
                        <>
                          <span className={cardStyles.softSep} aria-hidden>
                            ·
                          </span>
                          <span className={cardStyles.paxVal}>{r.pax} pax</span>
                        </>
                      ) : null}
                    </div>
                  </div>
                </div>
                {r.prName ? (
                  <div className={cardStyles.elencoHSeg}>
                    <span className={cardStyles.elencoIconWrap}>
                      <ElencoIconPrUser />
                    </span>
                    <div className={cardStyles.elencoSegBody}>
                      <div className={`${cardStyles.secondaryRow} ${cardStyles.secondaryRowElenco}`}>
                        <span className={cardStyles.secondaryPair}>
                          <span className={cardStyles.secondaryLabel}>PR</span>
                          <span className={cardStyles.secondaryValue}>{r.prName}</span>
                        </span>
                      </div>
                    </div>
                  </div>
                ) : null}
                {r.zone ? (
                  <div className={cardStyles.elencoHSeg}>
                    <span className={cardStyles.elencoIconWrap}>
                      <ElencoIconVenue />
                    </span>
                    <div className={cardStyles.elencoSegBody}>
                      <div className={`${cardStyles.secondaryRow} ${cardStyles.secondaryRowElenco}`}>
                        <span className={cardStyles.secondaryPair}>
                          <span className={cardStyles.secondaryLabel}>Zona</span>
                          <span className={cardStyles.secondaryValue}>{r.zone}</span>
                        </span>
                      </div>
                    </div>
                  </div>
                ) : null}
                {paymentDisplay ? (
                  <div className={cardStyles.elencoHSeg}>
                    <span className={cardStyles.elencoIconWrap}>
                      <ElencoIconPayment />
                    </span>
                    <div className={cardStyles.elencoSegBody}>
                      <div className={`${cardStyles.paymentRow} ${cardStyles.paymentRowElencoH}`}>
                        <span className={cardStyles.paymentLabel}>Pagamento pax</span>
                        <span className={cardStyles.paymentValue}>{paymentDisplay}</span>
                      </div>
                    </div>
                  </div>
                ) : null}
                {priceTotal != null || ordersTotalEur > 0 ? (
                  <div className={cardStyles.elencoHSeg}>
                    <span className={cardStyles.elencoIconWrap}>
                      <ElencoIconTotal />
                    </span>
                    <div className={cardStyles.elencoSegBody}>
                      <MoneyBlock priceTotal={priceTotal} ordersTotalEur={ordersTotalEur} />
                    </div>
                  </div>
                ) : null}
                {(r.operationalMatter === "HISTORICAL" || r.operationalMatter === "CANCELLED") && (
                  <div className={cardStyles.elencoHSeg}>
                    <span className={cardStyles.elencoIconWrap}>
                      <ElencoIconAlert />
                    </span>
                    <div className={cardStyles.elencoSegBody}>
                      <div className={cardStyles.warnStack}>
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
                            {nonOperativeCancelledLabel(r.status)}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <>
                <div className={tierWrap}>
                  <div className={cardStyles.primaryBlock}>
                    <span className={cardStyles.primaryPrefix}>Tavolo</span>
                    <span className={cardStyles.tableCode}>{tableCode}</span>
                    {r.guestName ? (
                      <>
                        <span className={cardStyles.softSep} aria-hidden>
                          ·
                        </span>
                        <span className={cardStyles.guestName}>{r.guestName}</span>
                      </>
                    ) : null}
                    {r.pax > 0 ? (
                      <>
                        <span className={cardStyles.softSep} aria-hidden>
                          ·
                        </span>
                        <span className={cardStyles.paxVal}>{r.pax} pax</span>
                      </>
                    ) : null}
                  </div>
                </div>
                {r.prName || r.zone || paymentDisplay ? (
                  <div className={cardStyles.metaGroup}>
                    {r.prName || r.zone ? (
                      <div className={cardStyles.secondaryRow}>
                        {r.prName ? (
                          <span className={cardStyles.secondaryPair}>
                            <span className={cardStyles.secondaryLabel}>PR</span>
                            <span className={cardStyles.secondaryValue}>{r.prName}</span>
                          </span>
                        ) : null}
                        {r.prName && r.zone ? (
                          <span className={cardStyles.softSep} aria-hidden>
                            ·
                          </span>
                        ) : null}
                        {r.zone ? (
                          <span className={cardStyles.secondaryPair}>
                            <span className={cardStyles.secondaryLabel}>Zona</span>
                            <span className={cardStyles.secondaryValue}>{r.zone}</span>
                          </span>
                        ) : null}
                      </div>
                    ) : null}
                    {paymentDisplay ? (
                      <div className={cardStyles.paymentRow}>
                        <span className={cardStyles.paymentLabel}>Pagamento pax</span>
                        <span className={cardStyles.paymentValue}>{paymentDisplay}</span>
                      </div>
                    ) : null}
                  </div>
                ) : null}
                {priceTotal != null || ordersTotalEur > 0 ? (
                  <div className={cardStyles.moneyFooter}>
                    <MoneyBlock priceTotal={priceTotal} ordersTotalEur={ordersTotalEur} />
                  </div>
                ) : null}
                {(r.operationalMatter === "HISTORICAL" || r.operationalMatter === "CANCELLED") && (
                  <div className={tierWrap}>
                    <>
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
                          {nonOperativeCancelledLabel(r.status)}
                        </span>
                      )}
                    </>
                  </div>
                )}
              </>
            )}
          </div>
          {(r.operationalMatter === "ACTIVE" || canManage) && (
            <div className={`${cardStyles.actions} ${elencoStackedLayout ? "" : cardStyles.actionsBar}`}>
              <span className={serateDash.cellActions}>
                {/* Ondata 2A (2026-06-01): «Ordini (N)» sostituisce «Crea ordine».
                    Visibile sempre (anche serata chiusa) per consentire visione
                    storico ordini del tavolo. La creazione di nuovi ordini dentro
                    il modale resta gated su serataIsOpen. */}
                {r.operationalMatter === "ACTIVE" ? (
                  <button
                    type="button"
                    className={`btn small ${serateDash.actNeutral}`}
                    onClick={() => {
                      setActionError(null);
                      const guest = r.guestName?.trim();
                      const tableLabel = `Tavolo ${tableCode}${guest ? ` · ${guest}` : ""}`;
                      setTableOrdersModal({ reservationId: r.id, tableLabel });
                    }}
                  >
                    Ordini
                    {(() => {
                      const n = orderCountByRes[r.id] ?? 0;
                      return n > 0 ? ` (${n})` : "";
                    })()}
                  </button>
                ) : null}
                {/* T2 — ricevuta PDF del cover (read-only). Download via Content-Disposition.
                    TS-0.1: visibile solo ai ruoli finanza + cassa (server: 403 per gli altri). */}
                {canDownloadReceipt && (
                  <a
                    className={`btn small ${serateDash.actNeutral}`}
                    href={`/api/club/${encodeURIComponent(clubSlug)}/reservations/${encodeURIComponent(r.id)}/receipt`}
                    download
                  >
                    Ricevuta
                  </a>
                )}
                {canManage ? (
                  <>
                    {/* T3 — segna l'intero cover come incassato (solo serata aperta). */}
                    {r.operationalMatter === "ACTIVE" && serataIsOpen && (
                      <button
                        type="button"
                        className={`btn small ${serateDash.actNeutral}`}
                        onClick={() => void handleMarkReservationPaid(r)}
                        disabled={submitting}
                      >
                        Segna pagato
                      </button>
                    )}
                    {r.operationalMatter === "ACTIVE" && (
                      <button
                        type="button"
                        className={`btn small ${serateDash.actPrimary}`}
                        onClick={() => {
                          setActionError(null);
                          setEditingReservation(reservationToUnifiedModalPayload(r));
                        }}
                        disabled={submitting}
                      >
                        Modifica
                      </button>
                    )}
                    <button
                      type="button"
                      className={`btn small ${serateDash.actDanger} ${cardStyles.dangerSpacer}`}
                      onClick={() => void handleDeleteReservation(r.id)}
                      disabled={submitting}
                    >
                      Elimina
                    </button>
                  </>
                ) : null}
              </span>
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
      paxPaid: paxNum > 0 ? paxPaid.slice(0, paxNum) : undefined,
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
          <span className={serateDash.cellActions}>
            <button
              type="button"
              className={`btn small ${serateDash.actNeutral}`}
              onClick={() => {
                setError(null);
                resetCreateForm();
                setCreateModalOpen(true);
              }}
            >
              Nuova prenotazione
            </button>
          </span>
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
              overscrollBehavior: "contain",
            }}
            onWheel={(ev) => {
              if (ev.target === ev.currentTarget) ev.preventDefault();
            }}
            onMouseDown={(ev) => {
              if (ev.target === ev.currentTarget && !submitting) closeCreateModal();
            }}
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
                aria-labelledby="event-tavoli-new-modal-title"
                className={`${styles.card} ${styles.serataEventDetailCard} ${styles.serataReservationShell} ${styles.serataModalDarkScroll}`}
                style={{
                  width: "100%",
                  maxWidth: showCreatePaymentAside ? "min(40rem, 100%)" : "min(52rem, 100%)",
                  flex: showCreatePaymentAside ? "1 1 20rem" : "1 1 52rem",
                  maxHeight: "min(90vh, 720px)",
                  overflowY: "auto",
                  overscrollBehavior: "contain",
                  position: "relative",
                  margin: showCreatePaymentAside ? 0 : "auto",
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
                  <span className={serateDash.cellActions} style={{ flexShrink: 0 }}>
                    <button
                      type="button"
                      className={`btn small ${serateDash.actNeutral}`}
                      aria-label="Chiudi"
                      disabled={submitting}
                      onClick={closeCreateModal}
                    >
                      ✕
                    </button>
                  </span>
                </div>
                <SerataReservationFormBody
                  modalLayout
                  modalPaymentAside={showCreatePaymentAside}
                  idPrefix="event-tavoli-new"
                  tablesSortedForSelect={tablesSortedForSelect}
                  venueTableId={venueTableId}
                  setVenueTableId={setVenueTableId}
                  clienteFieldLabel="Nome prenotazione / ospite"
                  guestName={guestName}
                  setGuestName={setGuestName}
                  locationZoneNames={locationZoneNames}
                  zoneConfigHint={zoneConfigHint}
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
                  error={error}
                  submitting={submitting}
                  onSubmit={handleSubmitReservation}
                  submitLabel="Crea prenotazione"
                  extraActions={
                    <button
                      type="button"
                      className={`btn small ${serateDash.actNeutral}`}
                      disabled={submitting}
                      onClick={closeCreateModal}
                    >
                      Annulla
                    </button>
                  }
                />
              </div>
              {showCreatePaymentAside ? (
                <aside
                  aria-label="Pagamento per pax"
                  className={`${styles.card} ${styles.serataEventDetailCard} ${styles.serataReservationShell} ${styles.serataModalDarkScroll}`}
                  style={{
                    // Allineato al form prenotazione: stesso flex-basis e max-width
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
                    idPrefix="event-tavoli-new"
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
        serataIsOpen={serataIsOpen}
        locationZoneNames={locationZoneNames}
        zoneConfigHint={zoneConfigHint}
        onRequestCreateOrder={(rid) => {
          // Ondata 2A: apre la lista ordini del tavolo (non più POST diretta bozza).
          const res = reservations.find((x) => x.id === rid);
          const tbl = tables.find((t) => t.id === res?.venueTableId);
          const guest = res?.guestName?.trim();
          const tableLabel = `Tavolo ${tbl?.code ?? "—"}${guest ? ` · ${guest}` : ""}`;
          setEditingReservation(null);
          setTableOrdersModal({ reservationId: rid, tableLabel });
        }}
        onClose={() => setEditingReservation(null)}
        onSavedReservation={(updated) => {
          setReservations((prev) =>
            prev.map((x) =>
              x.id === updated.id
                ? {
                    ...x,
                    guestName: updated.guestName,
                    pax: updated.pax,
                    notes: updated.notes,
                    prName: updated.prName ?? null,
                    zone: updated.zone ?? null,
                    paxPaymentJson: updated.paxPaymentJson ?? null,
                    paxPricesJson: updated.paxPricesJson ?? null,
                    paxPaidJson: updated.paxPaidJson ?? null,
                    status: updated.status ?? x.status,
                    updatedAt: updated.updatedAt,
                    integrityState: updated.integrityState ?? x.integrityState ?? "VALID",
                    integrityIssues: updated.integrityIssues ?? x.integrityIssues ?? [],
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
      {/* Ondata 2A: modale lista ordini per tavolo (bottone "Ordini (N)" sopra). */}
      {modalMounted && tableOrdersModal ? (
        <TableOrdersListModal
          open
          onClose={() => setTableOrdersModal(null)}
          clubSlug={clubSlug}
          eventId={eventId}
          reservationId={tableOrdersModal.reservationId}
          tableLabel={tableOrdersModal.tableLabel}
          serataIsOpen={serataIsOpen}
          eventLocationId={reservationsIntegritySummary?.eventLocationId ?? null}
          onChange={() => {
            // Bug fix 2026-06-01: niente bumping ottimistico del contatore.
            // `onChange` viene chiamata dal composer per OGNI transizione di stato
            // (setZone, addItem, send, markRead, markDone, cancel, …), non solo
            // alla creazione di un nuovo ordine. Bumpare +1 ogni volta portava
            // "Ordini (5)" quando in realtà ce ne sono 2. Affidiamoci solo al
            // `router.refresh()` che ricalcola il count server-side dalla DB.
            router.refresh();
          }}
        />
      ) : null}
    </>
  );
}
