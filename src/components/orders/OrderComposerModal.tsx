"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import styles from "./OrderComposerModal.module.css";
import {
  fetchZonesForOrders,
  fetchStockForZone,
  fetchOrderDetail,
  setOrderZone,
  addOrderItem,
  updateOrderItem,
  removeOrderItem,
  sendOrder,
  markOrderRead,
  markOrderDone,
  cancelOrder,
  type ZoneLite,
  type StockProductRow,
  type OrderDetail,
  type OrderItemRow,
} from "@/lib/orders/composer-client";
import { useIdempotencyKey } from "@/lib/client/use-idempotency-key";

export type OrderComposerModalProps = {
  open: boolean;
  onClose: () => void;
  /** Refresh lista ordini dopo invio/annullo/done. */
  onChange?: () => void;
  clubSlug: string;
  orderId: string;
  /** Location della serata: filtra le zone disponibili. Se null mostra tutte le zone del tenant. */
  eventLocationId?: string | null;
  /**
   * Se true, dopo qualsiasi transizione di stato (send/markRead/markDone/cancel)
   * il modale chiama anche `onClose()` oltre a `onChange()`. Default false per
   * backward compat con gli usi esistenti (composer resta aperto dopo Invia).
   * Ondata 2A (2026-06-01): impostato a true dal TableOrdersListModal così
   * l'utente torna alla lista ordini del tavolo dopo aver mandato un ordine.
   */
  autoCloseOnTransition?: boolean;
  /**
   * Se true, nasconde i bottoni "Segna letto" e "Segna consegnato" dalla footer.
   * Decisione di prodotto 2026-06-01: dalla pagina Serate il cameriere crea
   * e invia ordini; le transizioni operative (letto/consegnato) si fanno solo
   * dalla pagina gestionale Ordini → Ordini serata, dove vive il banco/cassa.
   */
  hideMarkActions?: boolean;
};

type Phase = "loading" | "ready" | "error";
type ActionPhase = "idle" | "submitting";

const STATUS_LABELS: Record<OrderDetail["order"]["status"], string> = {
  BOZZA: "Bozza",
  INVIATO: "Inviato",
  LETTO: "Letto",
  TERMINATO: "Terminato",
  ANNULLATO: "Annullato",
};

const STATUS_CLASSES: Record<OrderDetail["order"]["status"], string> = {
  BOZZA: styles.statusDraft,
  INVIATO: styles.statusSent,
  LETTO: styles.statusRead,
  TERMINATO: styles.statusDone,
  ANNULLATO: styles.statusCancelled,
};

function formatEur(cents: number): string {
  return (cents / 100).toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function OrderComposerModal({
  open,
  onClose,
  onChange,
  clubSlug,
  orderId,
  eventLocationId,
  autoCloseOnTransition = false,
  hideMarkActions = false,
}: OrderComposerModalProps) {
  const [mounted, setMounted] = useState(false);

  /**
   * Helper centralizzato: chiamato dopo ogni transizione di stato.
   * - Sempre: notifica parent via onChange()
   * - Se autoCloseOnTransition=true (Ondata 2A flusso da TableOrdersListModal):
   *   chiude anche il modale così l'utente torna alla lista ordini del tavolo.
   */
  const notifyChange = useCallback(() => {
    onChange?.();
    if (autoCloseOnTransition) onClose();
  }, [onChange, onClose, autoCloseOnTransition]);
  useEffect(() => setMounted(true), []);

  const [phase, setPhase] = useState<Phase>("loading");
  const [phaseError, setPhaseError] = useState<string | null>(null);
  const [actionPhase, setActionPhase] = useState<ActionPhase>("idle");
  const [topError, setTopError] = useState<string | null>(null);

  // Coda FIFO per serializzare le mutation server-side: i click rapidi optimistic
  // partono tutti subito lato UI, ma le POST verso il server si processano IN ORDINE.
  // Previene "VERSION_CONFLICT" da network race (POST N+1 che arriva al server
  // PRIMA della POST N) — il pattern ricreava il bug "Versione obsoleta" che
  // vedevi cliccando rapidamente più prodotti.
  const pendingChainRef = useRef<Promise<unknown>>(Promise.resolve());
  function enqueueMutation<T>(fn: () => Promise<T>): Promise<T> {
    const next = pendingChainRef.current.then(() => fn());
    pendingChainRef.current = next.catch(() => {});
    return next;
  }

  // HC1/HC2 idempotenza lato client (header Idempotency-Key → src/lib/idempotency.ts).
  //
  // Aggiunta riga (HC1): chiave NUOVA per ogni tap. Due tap distinti = due righe (è il
  // comportamento voluto: la version optimistic avanza a ogni aggiunta). La chiave serve
  // solo a deduplicare il REPLAY della STESSA richiesta (resubmit del browser, retry del
  // transport): stesso request → stesso header → il server riconosce il replay e non
  // inserisce un duplicato. Non sopprime un secondo tap legittimo.
  //
  // Transizioni di stato (HC2): un intento ciascuna (l'ordine è uno solo nel modale).
  // Stessa chiave finché non riesce → un doppio tap / retry dopo risposta persa riusa la
  // chiave e ottiene il primo esito invece di un 409 fuorviante. Reset alla riuscita.
  const sendIdem = useIdempotencyKey();
  const readIdem = useIdempotencyKey();
  const doneIdem = useIdempotencyKey();

  const [detail, setDetail] = useState<OrderDetail | null>(null);
  const [zones, setZones] = useState<ZoneLite[]>([]);
  const [stock, setStock] = useState<StockProductRow[]>([]);

  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<string>("");

  // Modal Annulla con motivo
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelError, setCancelError] = useState<string | null>(null);

  // Dialog in-app di conferma invio oltre budget (tetto morbido).
  const [overBudgetConfirmOpen, setOverBudgetConfirmOpen] = useState(false);

  const refetchInFlightRef = useRef(false);

  // ESC chiude (a meno che non sia attivo il submodale cancel)
  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      if (overBudgetConfirmOpen) {
        setOverBudgetConfirmOpen(false);
        return;
      }
      if (cancelOpen) {
        setCancelOpen(false);
        setCancelError(null);
        return;
      }
      if (actionPhase !== "submitting") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, cancelOpen, overBudgetConfirmOpen, actionPhase, onClose]);

  const loadOrder = useCallback(async () => {
    if (refetchInFlightRef.current) return;
    refetchInFlightRef.current = true;
    setPhase("loading");
    setPhaseError(null);
    try {
      // Parallelizzo i fetch: detail e zones sono indipendenti tra loro, vanno in
      // Promise.all. Lo stock dipende da detail.zoneId quindi parte dopo (lazy:
      // se la bozza è appena creata senza zona, lo stock fetch viene saltato).
      const [detailRes, zonesRes] = await Promise.all([
        fetchOrderDetail(clubSlug, orderId),
        fetchZonesForOrders(clubSlug, eventLocationId ?? undefined),
      ]);

      if (!detailRes.ok) {
        setPhaseError(detailRes.message);
        setPhase("error");
        return;
      }
      setDetail(detailRes.data);
      if (zonesRes.ok) setZones(zonesRes.data);

      if (detailRes.data.order.zoneId) {
        const stockRes = await fetchStockForZone(clubSlug, detailRes.data.order.zoneId);
        if (stockRes.ok) setStock(stockRes.data);
      } else {
        setStock([]);
      }

      setPhase("ready");
    } finally {
      refetchInFlightRef.current = false;
    }
  }, [clubSlug, orderId, eventLocationId]);

  useEffect(() => {
    if (!open) return;
    setSearchQuery("");
    setCategoryFilter("");
    setTopError(null);
    setCancelOpen(false);
    setCancelReason("");
    void loadOrder();
  }, [open, loadOrder]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const r of stock) set.add(r.productCategory);
    return Array.from(set).sort();
  }, [stock]);

  const filteredStock = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return stock.filter((r) => {
      if (categoryFilter && r.productCategory !== categoryFilter) return false;
      if (q) {
        const name = r.productName.toLowerCase();
        const cat = r.productCategory.toLowerCase();
        const vol = (r.productVolumeLabel ?? "").toLowerCase();
        if (!name.includes(q) && !cat.includes(q) && !vol.includes(q)) return false;
      }
      return true;
    });
  }, [stock, searchQuery, categoryFilter]);

  // --- Mutazioni ---

  // --- Editing righe: optimistic UI ---
  // Pattern: aggiorno subito lo state locale, faccio la POST in background.
  // Su successo (response include newVersion/totalCents) sincronizzo. Su errore
  // faccio rollback locale e mostro il messaggio. Niente refetch full → click
  // responsivi e immediati anche su rete lenta.
  //
  // Race condition: 2 click molto ravvicinati (<100ms) possono triggerare
  // VERSION_CONFLICT lato server perché entrambe partono con la stessa version.
  // In quel caso: loadOrder() per riallinearsi (l'utente vede il dato giusto).

  async function handleSetZone(newZoneId: string) {
    if (!detail) return;
    if (newZoneId === detail.order.zoneId) return;
    const prevZoneId = detail.order.zoneId;
    const prevVersion = detail.order.version;
    // Optimistic: aggiorno zona localmente; il dropdown stock si svuoterà finché non risponde fetchStockForZone.
    setDetail((d) =>
      d ? { ...d, order: { ...d.order, zoneId: newZoneId, version: d.order.version + 1 } } : d
    );
    setStock([]);
    setTopError(null);
    const res = await enqueueMutation(() => setOrderZone(clubSlug, orderId, newZoneId, prevVersion));
    if (!res.ok) {
      // Rollback
      setDetail((d) =>
        d ? { ...d, order: { ...d.order, zoneId: prevZoneId, version: prevVersion } } : d
      );
      setTopError(res.message);
      if (res.code === "VERSION_CONFLICT") await loadOrder();
      return;
    }
    // Sincronizzo version (in caso il server l'abbia gestito diversamente) e carico lo stock della nuova zona.
    setDetail((d) =>
      d ? { ...d, order: { ...d.order, version: res.data.newVersion } } : d
    );
    const stockRes = await fetchStockForZone(clubSlug, newZoneId);
    if (stockRes.ok) setStock(stockRes.data);
  }

  async function handleAddItem(product: StockProductRow) {
    if (!detail) return;
    // Se esiste già una riga per questo prodotto → invece di creare un duplicato,
    // incremento di 1 la quantità della riga esistente. UX: 1 click sul prodotto
    // = "+1" che si vede subito nella tabella destra.
    const existingItem = detail.items.find((i) => i.productId === product.productId);
    if (existingItem) {
      await handleUpdateItemQuantity(existingItem.id, existingItem.quantity + 1);
      return;
    }

    // Nuova riga: optimistic insert
    const prevVersion = detail.order.version;
    const tempId = `tmp-${Math.random().toString(36).slice(2)}`;
    const optimisticItem: OrderItemRow = {
      id: tempId,
      orderId: detail.order.id,
      productId: product.productId,
      nameSnapshot: product.productName,
      unitPriceCentsSnapshot: product.defaultPriceCents,
      quantity: 1,
      notes: null,
      createdAt: new Date().toISOString(),
    };
    setDetail((d) =>
      d
        ? {
            ...d,
            order: {
              ...d.order,
              version: d.order.version + 1,
              totalCents: d.order.totalCents + product.defaultPriceCents,
            },
            items: [...d.items, optimisticItem],
          }
        : d
    );
    setTopError(null);
    const res = await enqueueMutation(() =>
      addOrderItem(
        clubSlug,
        orderId,
        {
          productId: product.productId,
          quantity: 1,
          expectedVersion: prevVersion,
        },
        crypto.randomUUID()
      )
    );
    if (!res.ok) {
      // Rollback
      setDetail((d) =>
        d
          ? {
              ...d,
              order: {
                ...d.order,
                version: prevVersion,
                totalCents: d.order.totalCents - product.defaultPriceCents,
              },
              items: d.items.filter((i) => i.id !== tempId),
            }
          : d
      );
      setTopError(res.message);
      if (res.code === "VERSION_CONFLICT") await loadOrder();
      return;
    }
    // Sincronizzo: rimpiazzo tempId con itemId reale + aggiorno totale/version dal server (autoritativo).
    setDetail((d) =>
      d
        ? {
            ...d,
            order: { ...d.order, version: res.data.newVersion, totalCents: res.data.totalCents },
            items: d.items.map((i) => (i.id === tempId ? { ...i, id: res.data.itemId } : i)),
          }
        : d
    );
  }

  async function handleUpdateItemQuantity(itemId: string, quantity: number) {
    if (!detail) return;
    if (!Number.isInteger(quantity) || quantity < 1) return;
    const prevVersion = detail.order.version;
    const item = detail.items.find((i) => i.id === itemId);
    if (!item) return;
    const oldQty = item.quantity;
    const deltaCents = (quantity - oldQty) * item.unitPriceCentsSnapshot;
    // Optimistic: aggiorno quantità e totale subito.
    setDetail((d) =>
      d
        ? {
            ...d,
            order: {
              ...d.order,
              version: d.order.version + 1,
              totalCents: d.order.totalCents + deltaCents,
            },
            items: d.items.map((i) => (i.id === itemId ? { ...i, quantity } : i)),
          }
        : d
    );
    setTopError(null);
    const res = await enqueueMutation(() =>
      updateOrderItem(clubSlug, orderId, itemId, {
        quantity,
        expectedVersion: prevVersion,
      })
    );
    if (!res.ok) {
      // Rollback
      setDetail((d) =>
        d
          ? {
              ...d,
              order: {
                ...d.order,
                version: prevVersion,
                totalCents: d.order.totalCents - deltaCents,
              },
              items: d.items.map((i) => (i.id === itemId ? { ...i, quantity: oldQty } : i)),
            }
          : d
      );
      setTopError(res.message);
      if (res.code === "VERSION_CONFLICT") await loadOrder();
      return;
    }
    // Sincronizzo con totalCents/version del server (autoritativo).
    setDetail((d) =>
      d ? { ...d, order: { ...d.order, version: res.data.newVersion, totalCents: res.data.totalCents } } : d
    );
  }

  async function handleRemoveItem(itemId: string) {
    if (!detail) return;
    const prevVersion = detail.order.version;
    const item = detail.items.find((i) => i.id === itemId);
    if (!item) return;
    const removedSubtotal = item.quantity * item.unitPriceCentsSnapshot;
    // Optimistic remove.
    setDetail((d) =>
      d
        ? {
            ...d,
            order: {
              ...d.order,
              version: d.order.version + 1,
              totalCents: d.order.totalCents - removedSubtotal,
            },
            items: d.items.filter((i) => i.id !== itemId),
          }
        : d
    );
    setTopError(null);
    const res = await enqueueMutation(() => removeOrderItem(clubSlug, orderId, itemId, prevVersion));
    if (!res.ok) {
      // Rollback: ri-inserisco l'item al posto originale.
      setDetail((d) =>
        d
          ? {
              ...d,
              order: {
                ...d.order,
                version: prevVersion,
                totalCents: d.order.totalCents + removedSubtotal,
              },
              items: [...d.items, item].sort((a, b) =>
                a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0
              ),
            }
          : d
      );
      setTopError(res.message);
      if (res.code === "VERSION_CONFLICT") await loadOrder();
      return;
    }
    setDetail((d) =>
      d ? { ...d, order: { ...d.order, version: res.data.newVersion, totalCents: res.data.totalCents } } : d
    );
  }

  // --- Transizioni stato: optimistic UI ---
  // Cambio status + version locali subito, POST in background, rollback su errore.
  // STOCK_INSUFFICIENT è eccezione: serve refetch per vedere lo stock vero della zona.

  function applyOptimisticStatus(newStatus: OrderDetail["order"]["status"], cancelledReason: string | null = null) {
    if (!detail) return { prevStatus: null, prevVersion: 0, prevCancelledReason: null };
    const prevStatus = detail.order.status;
    const prevVersion = detail.order.version;
    const prevCancelledReason = detail.order.cancelledReason;
    const now = new Date().toISOString();
    setDetail((d) =>
      d
        ? {
            ...d,
            order: {
              ...d.order,
              status: newStatus,
              version: d.order.version + 1,
              statusChangedAt: now,
              cancelledReason: cancelledReason ?? d.order.cancelledReason,
            },
          }
        : d
    );
    return { prevStatus, prevVersion, prevCancelledReason };
  }

  function rollbackStatus(prevStatus: OrderDetail["order"]["status"] | null, prevVersion: number, prevCancelledReason: string | null) {
    if (!prevStatus) return;
    setDetail((d) =>
      d
        ? {
            ...d,
            order: {
              ...d.order,
              status: prevStatus,
              version: prevVersion,
              cancelledReason: prevCancelledReason,
            },
          }
        : d
    );
  }

  async function handleSend(confirmOverBudget = false) {
    if (!detail) return;
    // Tetto morbido: se il totale supera il budget e non è ancora stato confermato,
    // apri il dialog IN-APP di conferma invece di inviare (niente window.confirm).
    if (isOverBudget && !confirmOverBudget) {
      setOverBudgetConfirmOpen(true);
      return;
    }
    setOverBudgetConfirmOpen(false);
    const { prevStatus, prevVersion, prevCancelledReason } = applyOptimisticStatus("INVIATO");
    setTopError(null);
    // Blocca i bottoni azione durante la mutation in volo (feedback "Invio…" + niente doppio invio).
    setActionPhase("submitting");
    const res = await enqueueMutation(() =>
      sendOrder(clubSlug, orderId, prevVersion, sendIdem.key(), confirmOverBudget)
    );
    setActionPhase("idle");
    if (!res.ok) {
      rollbackStatus(prevStatus, prevVersion, prevCancelledReason);
      // Fallback: il server segnala over-budget (budget lato client non aggiornato).
      // Riapri il dialog in-app di conferma invece di mostrare un errore.
      if (res.code === "OVER_BUDGET" && !confirmOverBudget) {
        setOverBudgetConfirmOpen(true);
        return;
      }
      setTopError(res.message);
      if (res.code === "VERSION_CONFLICT" || res.code === "STOCK_INSUFFICIENT") {
        await loadOrder();
      }
      return;
    }
    sendIdem.reset();
    setDetail((d) =>
      d
        ? {
            ...d,
            order: {
              ...d.order,
              version: res.data.newVersion,
              overBudget: res.data.overBudget,
              overBudgetCents: res.data.overBudgetCents,
            },
          }
        : d
    );
    notifyChange();
  }

  async function handleMarkRead() {
    if (!detail) return;
    const { prevStatus, prevVersion, prevCancelledReason } = applyOptimisticStatus("LETTO");
    setTopError(null);
    setActionPhase("submitting");
    const res = await enqueueMutation(() => markOrderRead(clubSlug, orderId, prevVersion, readIdem.key()));
    setActionPhase("idle");
    if (!res.ok) {
      rollbackStatus(prevStatus, prevVersion, prevCancelledReason);
      setTopError(res.message);
      if (res.code === "VERSION_CONFLICT") await loadOrder();
      return;
    }
    readIdem.reset();
    setDetail((d) => (d ? { ...d, order: { ...d.order, version: res.data.newVersion } } : d));
    notifyChange();
  }

  async function handleMarkDone() {
    if (!detail) return;
    const { prevStatus, prevVersion, prevCancelledReason } = applyOptimisticStatus("TERMINATO");
    setTopError(null);
    setActionPhase("submitting");
    const res = await enqueueMutation(() => markOrderDone(clubSlug, orderId, prevVersion, doneIdem.key()));
    setActionPhase("idle");
    if (!res.ok) {
      rollbackStatus(prevStatus, prevVersion, prevCancelledReason);
      setTopError(res.message);
      if (res.code === "VERSION_CONFLICT") await loadOrder();
      return;
    }
    doneIdem.reset();
    setDetail((d) => (d ? { ...d, order: { ...d.order, version: res.data.newVersion } } : d));
    notifyChange();
  }

  async function handleCancelConfirm() {
    if (!detail) return;
    const reason = cancelReason.trim();
    if (reason.length === 0) {
      setCancelError("Motivo obbligatorio");
      return;
    }
    // Optimistic: chiudo subito il submodale + applico ANNULLATO + reason locale.
    setCancelError(null);
    setCancelOpen(false);
    const { prevStatus, prevVersion, prevCancelledReason } = applyOptimisticStatus("ANNULLATO", reason);

    setActionPhase("submitting");
    const res = await enqueueMutation(() => cancelOrder(clubSlug, orderId, prevVersion, reason));
    setActionPhase("idle");
    if (!res.ok) {
      rollbackStatus(prevStatus, prevVersion, prevCancelledReason);
      setTopError(res.message);
      // Riapro il submodale solo se non è stato un VERSION_CONFLICT (in quel caso refetch).
      if (res.code === "VERSION_CONFLICT") {
        await loadOrder();
      } else {
        setCancelOpen(true);
        setCancelError(res.message);
      }
      return;
    }
    // Server può aver eliminato definitivamente una bozza vuota: chiudo il composer.
    if (res.data.deleted) {
      notifyChange();
      onClose();
      return;
    }
    setDetail((d) => (d ? { ...d, order: { ...d.order, version: res.data.newVersion } } : d));
    notifyChange();
  }

  /**
   * Bozza VUOTA (0 righe) + click "Annulla bozza" → cancellazione immediata
   * SENZA modale motivo. Decisione 2026-05-18: una bozza vuota non lascia
   * traccia ANNULLATA, viene eliminata definitivamente.
   * Bozza CON righe (≥1) → comportamento attuale: apre il submodale motivo.
   */
  async function handleCancelDraftClick() {
    if (!detail) return;
    const isEmpty = detail.items.length === 0;
    if (!isEmpty) {
      setCancelOpen(true);
      return;
    }
    // Vuota → cancel diretto. Reason non richiesta, ma il backend la accetta.
    setTopError(null);
    const prevVersion = detail.order.version;
    setActionPhase("submitting");
    const res = await enqueueMutation(() => cancelOrder(clubSlug, orderId, prevVersion, ""));
    setActionPhase("idle");
    if (!res.ok) {
      setTopError(res.message);
      if (res.code === "VERSION_CONFLICT") await loadOrder();
      return;
    }
    notifyChange();
    onClose();
  }

  if (!mounted || !open) return null;

  const status = detail?.order.status;
  const isEditable = status === "BOZZA";
  const orderType = detail?.order.orderType;
  // "Nuovo ordine" solo se è una BOZZA appena creata (zero righe + zona ancora non scelta).
  // Quando l'utente riapre un ordine esistente (qualunque status, anche BOZZA con righe già aggiunte),
  // il titolo diventa "Ordine" — è già esistente, non nuovo.
  const isFreshlyCreated =
    status === "BOZZA" && !detail?.order.zoneId && (detail?.items.length ?? 0) === 0;
  const baseTitle = isFreshlyCreated ? "Nuovo ordine" : "Ordine";
  const titleSuffix = orderType === "WALKIN" ? " — Walk-in" : "";

  // Budget tavolo (tetto morbido): totale righe vs budget (somma prezzi paganti).
  const orderTotalCents = detail
    ? detail.items.reduce((sum, i) => sum + i.quantity * i.unitPriceCentsSnapshot, 0)
    : 0;
  const budgetCents = detail?.budgetCents ?? null;
  const isOverBudget = budgetCents != null && orderTotalCents > budgetCents;
  const overByCents = budgetCents != null ? Math.max(0, orderTotalCents - budgetCents) : 0;

  return createPortal(
    <div
      role="presentation"
      className={styles.backdrop}
      onPointerDown={(e) => {
        if (e.target === e.currentTarget && actionPhase !== "submitting") onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Composer ordine"
        className={styles.modal}
        onPointerDown={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className={styles.head}>
          <div className={styles.headLeft}>
            <h2 className={styles.title}>
              {baseTitle}
              {titleSuffix}
            </h2>
            {status ? (
              <span className={`${styles.statusBadge} ${STATUS_CLASSES[status]}`}>
                {STATUS_LABELS[status]}
              </span>
            ) : null}
          </div>
          <button
            type="button"
            className={styles.closeBtn}
            onClick={onClose}
            disabled={actionPhase === "submitting"}
            aria-label="Chiudi"
          >
            ×
          </button>
        </div>

        {/* Phase loading / error */}
        {phase === "loading" ? (
          <div className={styles.centeredMessage}>Caricamento ordine…</div>
        ) : phase === "error" ? (
          <div className={styles.centeredMessage}>
            <p className={styles.errorText}>{phaseError ?? "Errore di caricamento"}</p>
            <button type="button" className={styles.btnSecondary} onClick={() => void loadOrder()}>
              Riprova
            </button>
          </div>
        ) : detail ? (
          <>
            {/* Zone selector + top error */}
            <div className={styles.toolbar}>
              <label className={styles.zoneField}>
                <span className={styles.label}>Zona di erogazione</span>
                <select
                  className={styles.select}
                  value={detail.order.zoneId ?? ""}
                  onChange={(e) => void handleSetZone(e.target.value)}
                  disabled={!isEditable}
                >
                  <option value="" disabled>
                    Seleziona zona…
                  </option>
                  {zones.map((z) => (
                    <option key={z.id} value={z.id}>
                      {z.name}
                    </option>
                  ))}
                </select>
              </label>
              {topError ? <p className={styles.errorText}>{topError}</p> : null}
            </div>

            {/* Alert live oltre budget (mentre si compongono le righe in BOZZA). */}
            {isEditable && isOverBudget ? (
              <div className={styles.budgetAlert} role="alert">
                <span className={styles.budgetAlertTitle}>Oltre budget di € {formatEur(overByCents)}</span>
                <span className={styles.budgetAlertBody}>
                  Budget € {formatEur(budgetCents ?? 0)} · totale € {formatEur(orderTotalCents)}
                </span>
              </div>
            ) : null}

            {/* Body: 2 colonne */}
            <div className={styles.body}>
              {/* SINISTRA — Picker prodotti (solo se BOZZA + zona scelta) */}
              <div className={styles.col}>
                <h3 className={styles.colTitle}>Aggiungi prodotti</h3>
                {!detail.order.zoneId ? (
                  <p className={styles.placeholder}>Seleziona prima una zona di erogazione.</p>
                ) : !isEditable ? (
                  <p className={styles.placeholder}>
                    L&apos;ordine non è più in BOZZA: aggiunte non consentite.
                  </p>
                ) : (
                  <>
                    <div className={styles.pickerFilters}>
                      <input
                        type="search"
                        className={styles.input}
                        placeholder="Cerca prodotto…"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                      />
                      <select
                        className={styles.select}
                        value={categoryFilter}
                        onChange={(e) => setCategoryFilter(e.target.value)}
                      >
                        <option value="">Tutte le categorie</option>
                        {categories.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className={styles.pickerList}>
                      {filteredStock.length === 0 ? (
                        <p className={styles.placeholder}>
                          {stock.length === 0
                            ? "Nessun prodotto in questa zona. Smista dal magazzino centrale."
                            : "Nessun prodotto corrisponde ai filtri."}
                        </p>
                      ) : (
                        filteredStock.map((p) => {
                          const sold = p.available <= 0;
                          return (
                            <button
                              key={p.productId}
                              type="button"
                              className={styles.pickerItem}
                              disabled={sold}
                              onClick={() => void handleAddItem(p)}
                            >
                              <div className={styles.pickerItemMain}>
                                <span className={styles.pickerItemName}>
                                  {p.productName}
                                  {p.productVolumeLabel ? (
                                    <span className={styles.pickerItemVolume}> · {p.productVolumeLabel}</span>
                                  ) : null}
                                </span>
                                <span className={styles.pickerItemCat}>{p.productCategory}</span>
                              </div>
                              <div className={styles.pickerItemMeta}>
                                <span className={styles.pickerItemPrice}>
                                  € {formatEur(p.defaultPriceCents)}
                                </span>
                                <span
                                  className={`${styles.pickerItemStock} ${
                                    sold ? styles.pickerItemStockEmpty : ""
                                  }`}
                                >
                                  Disp. {p.available}
                                </span>
                              </div>
                            </button>
                          );
                        })
                      )}
                    </div>
                  </>
                )}
              </div>

              {/* DESTRA — Righe ordine */}
              <div className={styles.col}>
                <h3 className={styles.colTitle}>
                  Righe ordine
                  {detail.items.length > 0 ? (
                    <span className={styles.colTitleCount}>· {detail.items.length}</span>
                  ) : null}
                </h3>
                {detail.items.length === 0 ? (
                  <p className={styles.placeholder}>Nessuna riga. Aggiungi prodotti da sinistra.</p>
                ) : (
                  <ul className={styles.itemsList}>
                    {detail.items.map((it) => (
                      <li key={it.id} className={styles.itemRow}>
                        <div className={styles.itemRowMain}>
                          <span className={styles.itemName}>{it.nameSnapshot}</span>
                          <span className={styles.itemPrice}>
                            € {formatEur(it.unitPriceCentsSnapshot)}
                          </span>
                        </div>
                        <div className={styles.itemRowActions}>
                          <div className={styles.qtyControl}>
                            <button
                              type="button"
                              className={styles.qtyBtn}
                              onClick={() => void handleUpdateItemQuantity(it.id, Math.max(1, it.quantity - 1))}
                              disabled={!isEditable || it.quantity <= 1}
                              aria-label="Diminuisci"
                            >
                              −
                            </button>
                            <span className={styles.qtyValue} aria-label="Quantità">
                              {it.quantity}
                            </span>
                            <button
                              type="button"
                              className={styles.qtyBtn}
                              onClick={() => void handleUpdateItemQuantity(it.id, it.quantity + 1)}
                              disabled={!isEditable}
                              aria-label="Aumenta"
                            >
                              +
                            </button>
                          </div>
                          <span className={styles.itemSubtotal}>
                            € {formatEur(it.quantity * it.unitPriceCentsSnapshot)}
                          </span>
                          {isEditable ? (
                            <button
                              type="button"
                              className={styles.removeBtn}
                              onClick={() => void handleRemoveItem(it.id)}
                              aria-label="Rimuovi"
                            >
                              ×
                            </button>
                          ) : null}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            {/* Footer: totale + azioni */}
            <div className={styles.foot}>
              <div className={styles.totalBox}>
                <span className={styles.totalLabel}>Totale</span>
                {/* Il Totale è derivato SEMPRE dalla somma delle righe visibili
                    (quantity × unitPriceCentsSnapshot), non da order.totalCents.
                    order.totalCents viene riscritto dal server dopo ogni mutazione e,
                    con più aggiunte ottimistiche ancora in coda (FIFO), rifletterebbe
                    solo l'ultima mutazione confermata → sfasamento transitorio tra il
                    Totale in fondo e la somma dei subtotali. Derivandolo dalle righe,
                    footer e righe coincidono sempre. */}
                <span className={styles.totalValue}>
                  € {formatEur(detail.items.reduce((sum, i) => sum + i.quantity * i.unitPriceCentsSnapshot, 0))}
                </span>
                {detail.budgetCents != null
                  ? (() => {
                      const totalCents = detail.items.reduce(
                        (sum, i) => sum + i.quantity * i.unitPriceCentsSnapshot,
                        0
                      );
                      const over = totalCents > detail.budgetCents;
                      const residuoCents = detail.budgetCents - totalCents;
                      return (
                        <span className={over ? styles.budgetHintOver : styles.budgetHint}>
                          Budget € {formatEur(detail.budgetCents)} ·{" "}
                          {over
                            ? `oltre di € ${formatEur(-residuoCents)}`
                            : `residuo € ${formatEur(residuoCents)}`}
                        </span>
                      );
                    })()
                  : null}
              </div>
              <div className={styles.actions}>
                {status === "BOZZA" ? (
                  <>
                    <button
                      type="button"
                      className={styles.btnGhostDanger}
                      onClick={() => void handleCancelDraftClick()}
                      disabled={actionPhase === "submitting"}
                    >
                      Annulla bozza
                    </button>
                    <button
                      type="button"
                      className={styles.btnPrimary}
                      onClick={() => void handleSend()}
                      disabled={
                        actionPhase === "submitting" ||
                        !detail.order.zoneId ||
                        detail.items.length === 0
                      }
                    >
                      {actionPhase === "submitting" ? "Invio…" : "Invia ordine"}
                    </button>
                  </>
                ) : null}
                {status === "INVIATO" ? (
                  <>
                    <button
                      type="button"
                      className={styles.btnGhostDanger}
                      onClick={() => setCancelOpen(true)}
                      disabled={actionPhase === "submitting"}
                    >
                      Annulla
                    </button>
                    {!hideMarkActions ? (
                      <>
                        <button
                          type="button"
                          className={styles.btnSecondary}
                          onClick={() => void handleMarkRead()}
                          disabled={actionPhase === "submitting"}
                        >
                          Segna letto
                        </button>
                        <button
                          type="button"
                          className={styles.btnPrimary}
                          onClick={() => void handleMarkDone()}
                          disabled={actionPhase === "submitting"}
                        >
                          Segna consegnato
                        </button>
                      </>
                    ) : null}
                  </>
                ) : null}
                {status === "LETTO" ? (
                  <>
                    <button
                      type="button"
                      className={styles.btnGhostDanger}
                      onClick={() => setCancelOpen(true)}
                      disabled={actionPhase === "submitting"}
                    >
                      Annulla
                    </button>
                    {!hideMarkActions ? (
                      <button
                        type="button"
                        className={styles.btnPrimary}
                        onClick={() => void handleMarkDone()}
                        disabled={actionPhase === "submitting"}
                      >
                        Segna consegnato
                      </button>
                    ) : null}
                  </>
                ) : null}
                {(status === "TERMINATO" || status === "ANNULLATO") ? (
                  <button type="button" className={styles.btnSecondary} onClick={onClose}>
                    Chiudi
                  </button>
                ) : null}
              </div>
            </div>
          </>
        ) : null}

        {/* Submodale Annulla */}
        {cancelOpen ? (
          <div className={styles.subBackdrop} onPointerDown={(e) => e.target === e.currentTarget && setCancelOpen(false)}>
            <div className={styles.subModal} role="dialog" aria-modal="true" aria-label="Annulla ordine">
              <h3 className={styles.subTitle}>Annulla ordine</h3>
              <p className={styles.subDesc}>
                Inserisci il motivo dell&apos;annullamento. Lo stock impegnato verrà restituito (per ordini INVIATI/LETTI).
              </p>
              <textarea
                className={styles.textarea}
                placeholder="Motivo (obbligatorio)"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                maxLength={500}
                rows={3}
                autoFocus
              />
              {cancelError ? <p className={styles.errorText}>{cancelError}</p> : null}
              <div className={styles.subActions}>
                <button
                  type="button"
                  className={styles.btnSecondary}
                  onClick={() => setCancelOpen(false)}
                  disabled={actionPhase === "submitting"}
                >
                  Indietro
                </button>
                <button
                  type="button"
                  className={styles.btnReject}
                  onClick={() => void handleCancelConfirm()}
                  disabled={actionPhase === "submitting"}
                >
                  {actionPhase === "submitting" ? "Annullamento…" : "Conferma annullo"}
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {/* Submodale conferma invio oltre budget (tetto morbido) */}
        {overBudgetConfirmOpen ? (
          <div
            className={styles.subBackdrop}
            onPointerDown={(e) => e.target === e.currentTarget && setOverBudgetConfirmOpen(false)}
          >
            <div className={styles.subModal} role="dialog" aria-modal="true" aria-label="Conferma invio oltre budget">
              <h3 className={styles.subTitle}>Ordine oltre budget</h3>
              <p className={styles.subDescDanger}>
                Il totale è € {formatEur(orderTotalCents)} su un budget di € {formatEur(budgetCents ?? 0)}: oltre
                di € {formatEur(overByCents)}. Puoi inviare comunque, la differenza verrà segnalata in Ordini
                Serata e andrà saldata in cassa.
              </p>
              <div className={styles.subActions}>
                <button
                  type="button"
                  className={styles.btnSecondary}
                  onClick={() => setOverBudgetConfirmOpen(false)}
                  disabled={actionPhase === "submitting"}
                >
                  Indietro
                </button>
                <button
                  type="button"
                  className={styles.btnPrimary}
                  onClick={() => void handleSend(true)}
                  disabled={actionPhase === "submitting"}
                >
                  {actionPhase === "submitting" ? "Invio…" : "Invia comunque"}
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </div>,
    document.body
  );
}
