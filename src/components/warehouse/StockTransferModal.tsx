"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import styles from "./StockTransferModal.module.css";
import type { WarehouseZone } from "@/db/schema";
import { transferStock } from "@/lib/warehouse/transfer-client";

/** Riga stock leggera per popolare il dropdown prodotto + calcolare disponibilità. */
type StockRow = {
  productId: string;
  productName: string;
  productVolumeLabel: string | null;
  productActive: boolean;
  quantity: number;
  qtyReserved: number;
  available: number;
};

/**
 * Modale Trasferimento generico zona → zona. 3 modalità di apertura:
 *
 * 1. **free** (no prefill): FROM, prodotto e TO tutti scelti dall'utente.
 *    Usata da StockListClient (toolbar "+ Trasferimento").
 *
 * 2. **outbound** (prefill kind="outbound"): FROM + prodotto bloccati,
 *    l'utente sceglie solo TO + quantità.
 *    Usata da ZoneDetailClient (bottone "Trasferisci" su una riga).
 *
 * 3. **inbound** (prefill kind="inbound"): TO + prodotto bloccati,
 *    l'utente sceglie solo FROM + quantità.
 *    Usata da AlertListClient (bottone "Rifornisci" su una riga in alert).
 */

export type StockTransferModalProps = {
  open: boolean;
  clubSlug: string;
  prefill?:
    | {
        kind: "outbound";
        fromZoneId: string;
        productId: string;
        productName: string;
        productVolumeLabel: string | null;
        maxAvailable: number;
      }
    | {
        kind: "inbound";
        toZoneId: string;
        productId: string;
        productName: string;
        productVolumeLabel: string | null;
      };
  onClose: () => void;
  onSuccess?: (args: {
    fromZoneId: string;
    toZoneId: string;
    productId: string;
    quantity: number;
  }) => void;
};

type Phase = "loading" | "ready" | "error";

export function StockTransferModal({
  open,
  clubSlug,
  prefill,
  onClose,
  onSuccess,
}: StockTransferModalProps) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const [phase, setPhase] = useState<Phase>("loading");
  const [phaseError, setPhaseError] = useState<string | null>(null);
  const [zones, setZones] = useState<WarehouseZone[]>([]);

  const initFromZone = prefill?.kind === "outbound" ? prefill.fromZoneId : "";
  const initToZone = prefill?.kind === "inbound" ? prefill.toZoneId : "";
  const initProductId = prefill ? prefill.productId : "";

  const [fromZoneId, setFromZoneId] = useState<string>(initFromZone);
  const [toZoneId, setToZoneId] = useState<string>(initToZone);
  const [productId, setProductId] = useState<string>(initProductId);
  const [quantity, setQuantity] = useState<string>("1");

  const [stockFrom, setStockFrom] = useState<StockRow[] | null>(null);
  const [loadingStock, setLoadingStock] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setSubmitting(false);
    setFromZoneId(prefill?.kind === "outbound" ? prefill.fromZoneId : "");
    setToZoneId(prefill?.kind === "inbound" ? prefill.toZoneId : "");
    setProductId(prefill ? prefill.productId : "");
    setQuantity("1");
    setStockFrom(null);
  }, [open, prefill]);

  // Fetch zone all'apertura
  useEffect(() => {
    if (!open) return;
    let aborted = false;
    setPhase("loading");
    setPhaseError(null);
    (async () => {
      try {
        const res = await fetch(`/api/club/${clubSlug}/warehouse-zones?includeMain=1`, {
          credentials: "include",
          cache: "no-store",
        });
        const json = await res.json().catch(() => null);
        if (aborted) return;
        if (!res.ok || !json?.ok || !Array.isArray(json.data)) {
          setPhase("error");
          setPhaseError("Impossibile caricare le zone");
          return;
        }
        setZones(json.data as WarehouseZone[]);
        setPhase("ready");
      } catch {
        if (aborted) return;
        setPhase("error");
        setPhaseError("Errore di rete nel caricamento zone");
      }
    })();
    return () => {
      aborted = true;
    };
  }, [open, clubSlug]);

  // Fetch stock della FROM (solo free/inbound; outbound usa maxAvailable del prefill)
  useEffect(() => {
    if (!open) return;
    if (prefill?.kind === "outbound") {
      setStockFrom(null);
      return;
    }
    if (!fromZoneId) {
      setStockFrom(null);
      return;
    }
    let aborted = false;
    setLoadingStock(true);
    (async () => {
      try {
        const res = await fetch(
          `/api/club/${clubSlug}/warehouse-stock?zoneId=${encodeURIComponent(fromZoneId)}`,
          { credentials: "include", cache: "no-store" }
        );
        const json = await res.json().catch(() => null);
        if (aborted) return;
        if (!res.ok || !json?.ok || !Array.isArray(json.data)) {
          setStockFrom([]);
          return;
        }
        const rows = (json.data as Array<Record<string, unknown>>)
          .map((r) => ({
            productId: String(r.productId),
            productName: String(r.productName),
            productVolumeLabel:
              typeof r.volumeLabel === "string" || r.volumeLabel === null
                ? (r.volumeLabel as string | null)
                : null,
            productActive: true,
            quantity: Number(r.quantity) || 0,
            qtyReserved: Number(r.qtyReserved) || 0,
            available: Number(r.available) || 0,
          }))
          .filter((r) => r.available > 0);
        setStockFrom(rows);
        if (!prefill && !rows.some((r) => r.productId === productId)) {
          setProductId(rows[0]?.productId ?? "");
        }
      } catch {
        if (aborted) return;
        setStockFrom([]);
      } finally {
        if (!aborted) setLoadingStock(false);
      }
    })();
    return () => {
      aborted = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, clubSlug, fromZoneId, prefill]);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape" && !submitting) onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, submitting, onClose]);

  const fromZones = useMemo(() => {
    if (prefill?.kind === "inbound" && toZoneId) {
      const to = zones.find((z) => z.id === toZoneId);
      if (!to) return [];
      return zones.filter((z) => z.id !== toZoneId && z.locationId === to.locationId);
    }
    return zones;
  }, [zones, prefill, toZoneId]);

  const toZones = useMemo(() => {
    if (prefill?.kind === "inbound") return [] as WarehouseZone[];
    if (!fromZoneId) return [] as WarehouseZone[];
    const from = zones.find((z) => z.id === fromZoneId);
    if (!from) return [];
    return zones.filter((z) => z.id !== fromZoneId && z.locationId === from.locationId);
  }, [zones, fromZoneId, prefill]);

  const availableInFrom = useMemo(() => {
    if (prefill?.kind === "outbound") return prefill.maxAvailable;
    if (!stockFrom || !productId) return null;
    const row = stockFrom.find((r) => r.productId === productId);
    return row?.available ?? 0;
  }, [prefill, stockFrom, productId]);

  const qtyParsed = Number.parseInt(quantity, 10);
  const qtyValid =
    Number.isFinite(qtyParsed) &&
    qtyParsed >= 1 &&
    (availableInFrom == null || qtyParsed <= availableInFrom);
  const canSubmit =
    !submitting &&
    fromZoneId.length > 0 &&
    toZoneId.length > 0 &&
    productId.length > 0 &&
    qtyValid &&
    fromZoneId !== toZoneId;

  const handleSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!canSubmit) return;
      setError(null);
      setSubmitting(true);
      const result = await transferStock(clubSlug, {
        fromZoneId,
        toZoneId,
        productId,
        quantity: qtyParsed,
      });
      if (!result.ok) {
        const avail = result.details?.available;
        const msg =
          typeof avail === "number"
            ? `${result.message} (disponibili: ${avail})`
            : result.message;
        setError(msg);
        setSubmitting(false);
        return;
      }
      onSuccess?.({ fromZoneId, toZoneId, productId, quantity: qtyParsed });
      setSubmitting(false);
      onClose();
    },
    [canSubmit, clubSlug, fromZoneId, toZoneId, productId, qtyParsed, onSuccess, onClose]
  );

  if (!open || !mounted) return null;

  const isOutbound = prefill?.kind === "outbound";
  const isInbound = prefill?.kind === "inbound";
  const productLockedName = prefill
    ? `${prefill.productName}${prefill.productVolumeLabel ? ` · ${prefill.productVolumeLabel}` : ""}`
    : "";

  return createPortal(
    <div className={styles.backdrop} role="presentation">
      <div
        className={styles.modal}
        role="dialog"
        aria-modal="true"
        aria-label="Trasferimento stock"
        onClick={(e) => e.stopPropagation()}
      >
        <div className={styles.head}>
          <h2 className={styles.title}>
            {isInbound
              ? "Rifornisci da un'altra zona"
              : isOutbound
                ? "Trasferisci da questa zona"
                : "Nuovo trasferimento"}
          </h2>
          <button
            type="button"
            className={styles.closeBtn}
            onClick={onClose}
            disabled={submitting}
            aria-label="Chiudi"
          >
            ×
          </button>
        </div>

        {phase === "loading" ? (
          <div className={styles.body}>
            <div className={styles.loading}>Caricamento zone…</div>
          </div>
        ) : phase === "error" ? (
          <>
            <div className={styles.body}>
              <p className={styles.error}>{phaseError ?? "Errore caricamento"}</p>
            </div>
            <div className={styles.foot}>
              <button type="button" className={styles.btnSecondary} onClick={onClose}>
                Chiudi
              </button>
            </div>
          </>
        ) : (
          <form onSubmit={handleSubmit} style={{ display: "contents" }}>
            <div className={styles.body}>
              <label className={styles.field}>
                <span className={styles.fieldLabel}>Da (zona di origine)</span>
                <select
                  className={styles.select}
                  value={fromZoneId}
                  onChange={(e) => {
                    setFromZoneId(e.target.value);
                    if (!isInbound) setToZoneId("");
                  }}
                  disabled={isOutbound || submitting}
                  required
                >
                  {!isOutbound && (
                    <option value="">
                      {isInbound && !toZoneId ? "Caricamento…" : "— Seleziona zona —"}
                    </option>
                  )}
                  {fromZones.map((z) => (
                    <option key={z.id} value={z.id}>
                      {z.name}
                      {z.isMainWarehouse ? " (centrale)" : ""}
                    </option>
                  ))}
                </select>
              </label>

              <label className={styles.field}>
                <span className={styles.fieldLabel}>Prodotto</span>
                {prefill ? (
                  <input
                    type="text"
                    className={styles.input}
                    value={productLockedName}
                    disabled
                    readOnly
                  />
                ) : (
                  <select
                    className={styles.select}
                    value={productId}
                    onChange={(e) => setProductId(e.target.value)}
                    disabled={!fromZoneId || loadingStock || submitting}
                    required
                  >
                    {!fromZoneId ? (
                      <option value="">Seleziona prima una zona</option>
                    ) : loadingStock ? (
                      <option value="">Caricamento stock…</option>
                    ) : !stockFrom || stockFrom.length === 0 ? (
                      <option value="">Nessun prodotto disponibile in questa zona</option>
                    ) : (
                      <>
                        <option value="">— Seleziona prodotto —</option>
                        {stockFrom.map((r) => (
                          <option key={r.productId} value={r.productId}>
                            {r.productName}
                            {r.productVolumeLabel ? ` · ${r.productVolumeLabel}` : ""} (disp. {r.available})
                          </option>
                        ))}
                      </>
                    )}
                  </select>
                )}
              </label>

              <label className={styles.field}>
                <span className={styles.fieldLabel}>A (zona di destinazione)</span>
                <select
                  className={styles.select}
                  value={toZoneId}
                  onChange={(e) => setToZoneId(e.target.value)}
                  disabled={isInbound || !fromZoneId || submitting}
                  required
                >
                  {isInbound ? (
                    (() => {
                      const to = zones.find((z) => z.id === toZoneId);
                      return to ? (
                        <option value={to.id}>
                          {to.name}
                          {to.isMainWarehouse ? " (centrale)" : ""}
                        </option>
                      ) : (
                        <option value="">Caricamento…</option>
                      );
                    })()
                  ) : !fromZoneId ? (
                    <option value="">Seleziona prima una zona di origine</option>
                  ) : toZones.length === 0 ? (
                    <option value="">Nessun'altra zona disponibile in questa sede</option>
                  ) : (
                    <>
                      <option value="">— Seleziona zona —</option>
                      {toZones.map((z) => (
                        <option key={z.id} value={z.id}>
                          {z.name}
                          {z.isMainWarehouse ? " (centrale)" : ""}
                        </option>
                      ))}
                    </>
                  )}
                </select>
              </label>

              <label className={styles.field}>
                <span className={styles.fieldLabel}>Quantità (pezzi)</span>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  className={styles.input}
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  disabled={submitting}
                  required
                />
                {availableInFrom != null ? (
                  <p
                    className={`${styles.hint} ${
                      qtyParsed > availableInFrom ? styles.hintWarning : ""
                    }`}
                  >
                    Disponibile in origine:{" "}
                    <span className={styles.hintEmphasis}>{availableInFrom}</span>
                    {qtyParsed > availableInFrom ? " — quantità eccede il disponibile" : ""}
                  </p>
                ) : null}
              </label>

              {error ? <p className={styles.error}>{error}</p> : null}
            </div>

            <div className={styles.foot}>
              <button
                type="button"
                className={styles.btnSecondary}
                onClick={onClose}
                disabled={submitting}
              >
                Annulla
              </button>
              <button type="submit" className={styles.btnPrimary} disabled={!canSubmit}>
                {submitting
                  ? isInbound
                    ? "Rifornimento…"
                    : "Trasferimento…"
                  : isInbound
                    ? "Rifornisci"
                    : "Trasferisci"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>,
    document.body
  );
}
