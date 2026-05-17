"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import styles from "../../../club.module.css";
import type { Product } from "@/db/schema";
import {
  PRODUCT_CATEGORIES,
  PRODUCT_CATEGORY_LABELS,
  type ProductCategory,
} from "@/lib/products/categories";

type Props = {
  clubSlug: string;
  canEdit: boolean;
  initialProducts: Product[];
};

type FormState = {
  name: string;
  category: ProductCategory;
  priceEur: string; // input come stringa "12,50" o "12.50", convertito a cents al submit
  sortOrder: string;
};

type FormModal =
  | { mode: "create" }
  | { mode: "edit"; product: Product };

const EMPTY_FORM: FormState = {
  name: "",
  category: "bottiglie",
  priceEur: "",
  sortOrder: "0",
};

function formatPriceFromCents(cents: number): string {
  return (cents / 100).toLocaleString("it-IT", { style: "currency", currency: "EUR" });
}

/** Parse "12,50" or "12.50" or "12" → cents (1250). Restituisce NaN se non valido. */
function parsePriceEurToCents(raw: string): number {
  const normalized = raw.trim().replace(",", ".");
  if (normalized === "") return NaN;
  const num = Number(normalized);
  if (!Number.isFinite(num)) return NaN;
  return Math.round(num * 100);
}

export function CatalogoProdottiClient({ clubSlug, canEdit, initialProducts }: Props) {
  const [products, setProducts] = useState<Product[]>(initialProducts);
  const [showArchived, setShowArchived] = useState(false);
  const [formModal, setFormModal] = useState<FormModal | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<Product | null>(null);
  const [archiveError, setArchiveError] = useState<string | null>(null);
  const [restoreError, setRestoreError] = useState<{ id: string; message: string } | null>(null);

  // ESC chiude qualunque modale
  useEffect(() => {
    if (!formModal && !archiveTarget) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setFormModal(null);
        setArchiveTarget(null);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [formModal, archiveTarget]);

  const visibleProducts = useMemo(
    () => products.filter((p) => showArchived || p.active),
    [products, showArchived]
  );

  const refetch = useCallback(async () => {
    const res = await fetch(
      `/api/club/${clubSlug}/products?includeArchived=1`,
      { credentials: "include", cache: "no-store" }
    );
    const json = await res.json().catch(() => null);
    if (res.ok && json?.ok && Array.isArray(json.data)) {
      setProducts(json.data as Product[]);
    }
  }, [clubSlug]);

  function openCreate() {
    setForm(EMPTY_FORM);
    setFormError(null);
    setFormModal({ mode: "create" });
  }

  function openEdit(p: Product) {
    setForm({
      name: p.name,
      category: (PRODUCT_CATEGORIES as readonly string[]).includes(p.category)
        ? (p.category as ProductCategory)
        : "extra",
      priceEur: (p.defaultPriceCents / 100).toString().replace(".", ","),
      sortOrder: String(p.sortOrder),
    });
    setFormError(null);
    setFormModal({ mode: "edit", product: p });
  }

  function closeModal() {
    setFormModal(null);
    setFormError(null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!formModal) return;
    setFormError(null);

    const trimmedName = form.name.trim();
    if (trimmedName.length === 0) {
      setFormError("Il nome è obbligatorio");
      return;
    }
    if (trimmedName.length > 120) {
      setFormError("Il nome non può superare 120 caratteri");
      return;
    }
    const cents = parsePriceEurToCents(form.priceEur);
    if (!Number.isFinite(cents) || cents < 0) {
      setFormError("Inserisci un prezzo valido (es. 12,50)");
      return;
    }
    const sortOrderNum = Number.parseInt(form.sortOrder, 10);
    if (!Number.isFinite(sortOrderNum)) {
      setFormError("Ordine deve essere un numero intero");
      return;
    }

    const payload = {
      name: trimmedName,
      category: form.category,
      defaultPriceCents: cents,
      sortOrder: sortOrderNum,
    };

    setSubmitting(true);
    try {
      const url =
        formModal.mode === "create"
          ? `/api/club/${clubSlug}/products`
          : `/api/club/${clubSlug}/products/${formModal.product.id}`;
      const method = formModal.mode === "create" ? "POST" : "PATCH";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        const msg =
          (typeof json?.error?.message === "string" ? json.error.message : null) ??
          "Errore durante il salvataggio";
        setFormError(msg);
        return;
      }
      await refetch();
      setFormModal(null);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleArchiveConfirm() {
    if (!archiveTarget) return;
    setArchiveError(null);
    setSubmitting(true);
    try {
      const res = await fetch(
        `/api/club/${clubSlug}/products/${archiveTarget.id}/archive`,
        { method: "POST", credentials: "include" }
      );
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        const msg =
          (typeof json?.error?.message === "string" ? json.error.message : null) ??
          "Errore durante l'archiviazione";
        setArchiveError(msg);
        return;
      }
      await refetch();
      setArchiveTarget(null);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRestore(p: Product) {
    setRestoreError(null);
    const res = await fetch(
      `/api/club/${clubSlug}/products/${p.id}/restore`,
      { method: "POST", credentials: "include" }
    );
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.ok) {
      const msg =
        (typeof json?.error?.message === "string" ? json.error.message : null) ??
        "Errore durante il ripristino";
      setRestoreError({ id: p.id, message: msg });
      return;
    }
    await refetch();
  }

  return (
    <section>
      <header className={styles.catalogoHeader}>
        <div className={styles.catalogoActions}>
          <button
            type="button"
            className={`${styles.toggleBtn} ${showArchived ? styles.toggleBtnActive : ""}`}
            aria-pressed={showArchived}
            onClick={() => setShowArchived((v) => !v)}
          >
            Mostra archiviati
          </button>
          {canEdit ? (
            <button type="button" className={styles.btnPrimary} onClick={openCreate}>
              + Nuovo prodotto
            </button>
          ) : null}
        </div>
      </header>

      {visibleProducts.length === 0 ? (
        <div className={styles.emptyState}>
          <p>Nessun prodotto {showArchived ? "" : "attivo "}nel catalogo.</p>
          {canEdit && !showArchived ? (
            <button type="button" className={styles.btnPrimary} onClick={openCreate}>
              Crea il primo prodotto
            </button>
          ) : null}
        </div>
      ) : (
        <div className={styles.tableWrap}>
          <table className={styles.dataTable}>
            <thead>
              <tr>
                <th>Nome</th>
                <th>Categoria</th>
                <th className={styles.tdRight}>Prezzo</th>
                <th className={styles.tdRight}>Ordine</th>
                <th>Stato</th>
                {canEdit ? <th aria-label="Azioni" /> : null}
              </tr>
            </thead>
            <tbody>
              {visibleProducts.map((p) => (
                <tr key={p.id} className={p.active ? "" : styles.rowArchived}>
                  <td>{p.name}</td>
                  <td>{PRODUCT_CATEGORY_LABELS[p.category as ProductCategory] ?? p.category}</td>
                  <td className={styles.tdRight}>{formatPriceFromCents(p.defaultPriceCents)}</td>
                  <td className={styles.tdRight}>{p.sortOrder}</td>
                  <td>
                    {p.active ? (
                      <span className={styles.badgeActive}>Attivo</span>
                    ) : (
                      <span className={styles.badgeArchived}>Archiviato</span>
                    )}
                  </td>
                  {canEdit ? (
                    <td className={styles.tdActions}>
                      <button type="button" className={styles.btnSecondary} onClick={() => openEdit(p)}>
                        Modifica
                      </button>
                      {p.active ? (
                        <button
                          type="button"
                          className={styles.btnSecondaryDanger}
                          onClick={() => {
                            setArchiveError(null);
                            setArchiveTarget(p);
                          }}
                        >
                          Archivia
                        </button>
                      ) : (
                        <button
                          type="button"
                          className={styles.btnSecondary}
                          onClick={() => handleRestore(p)}
                        >
                          Ripristina
                        </button>
                      )}
                      {restoreError?.id === p.id ? (
                        <span className={styles.inlineError}>{restoreError.message}</span>
                      ) : null}
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Modale crea/modifica */}
      {formModal ? (
        <div className={styles.modalBackdrop} onClick={closeModal} role="presentation">
          <div
            className={styles.modal}
            role="dialog"
            aria-modal="true"
            aria-label={formModal.mode === "create" ? "Nuovo prodotto" : "Modifica prodotto"}
            onClick={(e) => e.stopPropagation()}
          >
            <div className={styles.modalHead}>
              <h2>{formModal.mode === "create" ? "Nuovo prodotto" : "Modifica prodotto"}</h2>
              <button type="button" className={styles.modalClose} onClick={closeModal} aria-label="Chiudi">
                ×
              </button>
            </div>
            <form onSubmit={handleSubmit}>
              <div className={styles.modalBody}>
                <label className={styles.modalField}>
                  <span className={styles.modalFieldLabel}>Nome</span>
                  <input
                    type="text"
                    className={styles.modalFieldInput}
                    value={form.name}
                    onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                    autoFocus
                    maxLength={120}
                    required
                  />
                </label>
                <label className={styles.modalField}>
                  <span className={styles.modalFieldLabel}>Categoria</span>
                  <select
                    className={styles.modalFieldSelect}
                    value={form.category}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, category: e.target.value as ProductCategory }))
                    }
                  >
                    {PRODUCT_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {PRODUCT_CATEGORY_LABELS[c]}
                      </option>
                    ))}
                  </select>
                </label>
                <label className={styles.modalField}>
                  <span className={styles.modalFieldLabel}>Prezzo (€, IVA inclusa)</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    className={styles.modalFieldInput}
                    placeholder="12,50"
                    value={form.priceEur}
                    onChange={(e) => setForm((f) => ({ ...f, priceEur: e.target.value }))}
                    required
                  />
                </label>
                <label className={styles.modalField}>
                  <span className={styles.modalFieldLabel}>Ordine UI (numerico)</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="-?[0-9]*"
                    className={styles.modalFieldInput}
                    value={form.sortOrder}
                    onChange={(e) => setForm((f) => ({ ...f, sortOrder: e.target.value }))}
                  />
                </label>
                {formError ? <p className={styles.modalError}>{formError}</p> : null}
              </div>
              <div className={styles.modalFoot}>
                <button type="button" className={styles.btnSecondary} onClick={closeModal} disabled={submitting}>
                  Annulla
                </button>
                <button type="submit" className={styles.btnPrimary} disabled={submitting}>
                  {submitting ? "Salvataggio…" : formModal.mode === "create" ? "Crea prodotto" : "Salva modifiche"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Modale conferma archive */}
      {archiveTarget ? (
        <div
          className={styles.modalBackdrop}
          onClick={() => setArchiveTarget(null)}
          role="presentation"
        >
          <div
            className={styles.modal}
            role="dialog"
            aria-modal="true"
            aria-label="Conferma archiviazione prodotto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className={styles.modalHead}>
              <h2>Archivia prodotto</h2>
            </div>
            <div className={styles.modalBody}>
              <p>
                Archiviare <strong>«{archiveTarget.name}»</strong>? Il prodotto resterà negli ordini storici ma non
                sarà più disponibile per nuovi ordini. Puoi ripristinarlo in qualunque momento.
              </p>
              {archiveError ? <p className={styles.modalError}>{archiveError}</p> : null}
            </div>
            <div className={styles.modalFoot}>
              <button
                type="button"
                className={styles.btnSecondary}
                onClick={() => setArchiveTarget(null)}
                disabled={submitting}
              >
                Annulla
              </button>
              <button
                type="button"
                className={styles.btnReject}
                onClick={handleArchiveConfirm}
                disabled={submitting}
                autoFocus
              >
                {submitting ? "Archiviazione…" : "Archivia"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
