"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import styles from "../../../../club.module.css";
import type { WarehouseZone } from "@/db/schema";
import type { StockWithProduct } from "@/repos/warehouse-stock.repo";
import { PRODUCT_CATEGORY_LABELS, type ProductCategory } from "@/lib/products/categories";

type Props = {
  clubSlug: string;
  canEdit: boolean;
  zone: WarehouseZone;
  initialStock: StockWithProduct[];
  initialMainStock: StockWithProduct[];
};

export function ZoneDetailClient({
  clubSlug,
  canEdit,
  zone,
  initialStock,
  initialMainStock,
}: Props) {
  const [stock, setStock] = useState<StockWithProduct[]>(initialStock);
  const [mainStock, setMainStock] = useState<StockWithProduct[]>(initialMainStock);
  const [transferModal, setTransferModal] = useState<boolean>(false);
  const [transferForm, setTransferForm] = useState<{ productId: string; quantity: string }>({
    productId: "",
    quantity: "1",
  });
  const [defaultModal, setDefaultModal] = useState<StockWithProduct | null>(null);
  const [defaultValue, setDefaultValue] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // ESC chiude qualunque modale
  useEffect(() => {
    if (!transferModal && !defaultModal) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setTransferModal(false);
        setDefaultModal(null);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [transferModal, defaultModal]);

  const refetchZone = useCallback(async () => {
    const [zoneRes, mainRes] = await Promise.all([
      fetch(`/api/club/${clubSlug}/warehouse-zones/${zone.id}`, {
        credentials: "include",
        cache: "no-store",
      }),
      fetch(`/api/club/${clubSlug}/warehouse-main`, {
        credentials: "include",
        cache: "no-store",
      }),
    ]);
    const zJson = await zoneRes.json().catch(() => null);
    const mJson = await mainRes.json().catch(() => null);
    if (zoneRes.ok && zJson?.ok && zJson.data?.stock) {
      setStock(zJson.data.stock as StockWithProduct[]);
    }
    if (mainRes.ok && mJson?.ok && mJson.data?.stock) {
      setMainStock(mJson.data.stock as StockWithProduct[]);
    }
  }, [clubSlug, zone.id]);

  // Prodotti disponibili nel centrale (con disponibilità > 0)
  const availableInMain = useMemo(
    () => mainStock.filter((s) => s.quantity - s.qtyReserved > 0 && s.productActive),
    [mainStock]
  );

  function openTransfer() {
    setTransferForm({
      productId: availableInMain[0]?.productId ?? "",
      quantity: "1",
    });
    setError(null);
    setTransferModal(true);
  }

  function openDefault(row: StockWithProduct) {
    setDefaultValue(row.defaultQuantity != null ? String(row.defaultQuantity) : "");
    setError(null);
    setDefaultModal(row);
  }

  async function handleTransferSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!transferForm.productId) {
      setError("Seleziona un prodotto");
      return;
    }
    const qty = Number.parseInt(transferForm.quantity, 10);
    if (!Number.isFinite(qty) || qty < 1) {
      setError("Quantità deve essere un intero ≥ 1");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(
        `/api/club/${clubSlug}/warehouse-zones/${zone.id}/transfer`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ productId: transferForm.productId, quantity: qty }),
        }
      );
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        const baseMsg = typeof json?.error?.message === "string" ? json.error.message : null;
        const avail = json?.error?.details?.available;
        const msg = avail !== undefined
          ? `${baseMsg ?? "Stock insufficiente"} (disponibili in magazzino centrale: ${avail})`
          : baseMsg ?? "Errore durante lo smistamento";
        setError(msg);
        return;
      }
      await refetchZone();
      setTransferModal(false);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDefaultSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!defaultModal) return;
    setError(null);

    let payloadValue: number | null = null;
    const trimmed = defaultValue.trim();
    if (trimmed === "") {
      payloadValue = null;
    } else {
      const n = Number.parseInt(trimmed, 10);
      if (!Number.isFinite(n) || n < 0) {
        setError("Default deve essere intero ≥ 0 (o vuoto per rimuoverlo)");
        return;
      }
      payloadValue = n;
    }

    setSubmitting(true);
    try {
      const res = await fetch(
        `/api/club/${clubSlug}/warehouse-zones/${zone.id}/stock/${defaultModal.productId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ defaultQuantity: payloadValue }),
        }
      );
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        const msg = typeof json?.error?.message === "string" ? json.error.message : "Errore";
        setError(msg);
        return;
      }
      await refetchZone();
      setDefaultModal(null);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section>
      <header className={styles.zoneDetailHeader}>
        <div>
          <Link href={`/app/club/${clubSlug}/magazzino/zone`} className={styles.backLink}>
            ← Tutte le zone
          </Link>
          <h2 className={styles.zoneDetailTitle}>{zone.name}</h2>
          <div className={styles.zoneDetailMeta}>
            {zone.activeForOrders ? (
              <span className={styles.badgeActive}>Attiva per ordini</span>
            ) : (
              <span className={styles.badgeArchived}>Non attiva per ordini</span>
            )}
          </div>
        </div>
        <div className={styles.catalogoActions}>
          {canEdit ? (
            <button
              type="button"
              className={styles.btnPrimary}
              onClick={openTransfer}
              disabled={availableInMain.length === 0}
              title={
                availableInMain.length === 0
                  ? "Nessun prodotto disponibile nel magazzino centrale"
                  : undefined
              }
            >
              + Aggiungi dal magazzino
            </button>
          ) : null}
        </div>
      </header>

      {stock.length === 0 ? (
        <div className={styles.emptyState}>
          <p>Nessun prodotto in questa zona.</p>
          {canEdit && availableInMain.length > 0 ? (
            <button type="button" className={styles.btnPrimary} onClick={openTransfer}>
              Smista il primo prodotto dal magazzino centrale
            </button>
          ) : null}
        </div>
      ) : (
        <div className={styles.tableWrap}>
          <table className={styles.dataTable}>
            <thead>
              <tr>
                <th className={styles.thThumb} aria-label="Foto" />
                <th>Prodotto</th>
                <th>Litraggio</th>
                <th>Categoria</th>
                <th className={styles.tdRight}>Quantità</th>
                <th className={styles.tdRight}>Impegnati</th>
                <th className={styles.tdRight}>Default</th>
                {canEdit ? <th aria-label="Azioni" /> : null}
              </tr>
            </thead>
            <tbody>
              {stock.map((s) => (
                <tr key={s.id}>
                  <td className={styles.tdThumb}>
                    {s.productImageUrl ? (
                      <img src={s.productImageUrl} alt="" className={styles.productThumb} />
                    ) : (
                      <span className={styles.productThumbPlaceholder} aria-hidden>—</span>
                    )}
                  </td>
                  <td>
                    <div className={styles.cellPrimary}>{s.productName}</div>
                  </td>
                  <td>{s.productVolumeLabel ?? "—"}</td>
                  <td>
                    {PRODUCT_CATEGORY_LABELS[s.productCategory as ProductCategory] ??
                      s.productCategory}
                  </td>
                  <td className={styles.tdRight}>{s.quantity}</td>
                  <td className={styles.tdRight}>
                    {s.qtyReserved > 0 ? (
                      <span className={styles.subtleNum}>{s.qtyReserved}</span>
                    ) : (
                      <span className={styles.subtleNum}>—</span>
                    )}
                  </td>
                  <td className={styles.tdRight}>
                    {s.defaultQuantity != null ? s.defaultQuantity : "—"}
                  </td>
                  {canEdit ? (
                    <td className={styles.tdActions}>
                      <button
                        type="button"
                        className={styles.btnSecondary}
                        onClick={() => openDefault(s)}
                      >
                        Default
                      </button>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Modale smistamento dal magazzino centrale */}
      {transferModal ? (
        <div
          className={styles.modalBackdrop}
          onClick={() => setTransferModal(false)}
          role="presentation"
        >
          <div
            className={styles.modal}
            role="dialog"
            aria-modal="true"
            aria-label="Smistamento dal magazzino centrale"
            onClick={(e) => e.stopPropagation()}
          >
            <div className={styles.modalHead}>
              <h2>Aggiungi a {zone.name}</h2>
              <button
                type="button"
                className={styles.modalClose}
                onClick={() => setTransferModal(false)}
                aria-label="Chiudi"
              >
                ×
              </button>
            </div>
            <form onSubmit={handleTransferSubmit}>
              <div className={styles.modalBody}>
                <p className={styles.formHint}>
                  Trasferisce unità dal <strong>magazzino centrale</strong> a questa zona.
                </p>
                <label className={styles.modalField}>
                  <span className={styles.modalFieldLabel}>Prodotto</span>
                  <select
                    className={styles.modalFieldSelect}
                    value={transferForm.productId}
                    onChange={(e) =>
                      setTransferForm((f) => ({ ...f, productId: e.target.value }))
                    }
                    required
                  >
                    {availableInMain.length === 0 ? (
                      <option value="">Nessun prodotto nel magazzino centrale</option>
                    ) : (
                      availableInMain.map((m) => {
                        const avail = m.quantity - m.qtyReserved;
                        return (
                          <option key={m.productId} value={m.productId}>
                            {m.productName}
                            {m.productVolumeLabel ? ` · ${m.productVolumeLabel}` : ""} (disp. {avail})
                          </option>
                        );
                      })
                    )}
                  </select>
                </label>
                <label className={styles.modalField}>
                  <span className={styles.modalFieldLabel}>Quantità da spostare</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    className={styles.modalFieldInput}
                    value={transferForm.quantity}
                    onChange={(e) =>
                      setTransferForm((f) => ({ ...f, quantity: e.target.value }))
                    }
                    required
                  />
                </label>
                {error ? <p className={styles.modalError}>{error}</p> : null}
              </div>
              <div className={styles.modalFoot}>
                <button
                  type="button"
                  className={styles.btnSecondary}
                  onClick={() => setTransferModal(false)}
                  disabled={submitting}
                >
                  Annulla
                </button>
                <button type="submit" className={styles.btnPrimary} disabled={submitting}>
                  {submitting ? "Smistamento…" : "Sposta"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Modale modifica default_quantity */}
      {defaultModal ? (
        <div
          className={styles.modalBackdrop}
          onClick={() => setDefaultModal(null)}
          role="presentation"
        >
          <div
            className={styles.modal}
            role="dialog"
            aria-modal="true"
            aria-label="Modifica quantità di default"
            onClick={(e) => e.stopPropagation()}
          >
            <div className={styles.modalHead}>
              <h2>Quantità default</h2>
              <button
                type="button"
                className={styles.modalClose}
                onClick={() => setDefaultModal(null)}
                aria-label="Chiudi"
              >
                ×
              </button>
            </div>
            <form onSubmit={handleDefaultSubmit}>
              <div className={styles.modalBody}>
                <p className={styles.formHint}>
                  Quantità "target" da tenere in zona <strong>{zone.name}</strong> per{" "}
                  <strong>{defaultModal.productName}</strong>. Lascia vuoto per rimuoverla.
                </p>
                <label className={styles.modalField}>
                  <span className={styles.modalFieldLabel}>Default</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    className={styles.modalFieldInput}
                    value={defaultValue}
                    onChange={(e) => setDefaultValue(e.target.value)}
                    autoFocus
                    placeholder="—"
                  />
                </label>
                {error ? <p className={styles.modalError}>{error}</p> : null}
              </div>
              <div className={styles.modalFoot}>
                <button
                  type="button"
                  className={styles.btnSecondary}
                  onClick={() => setDefaultModal(null)}
                  disabled={submitting}
                >
                  Annulla
                </button>
                <button type="submit" className={styles.btnPrimary} disabled={submitting}>
                  {submitting ? "Salvataggio…" : "Salva"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </section>
  );
}
