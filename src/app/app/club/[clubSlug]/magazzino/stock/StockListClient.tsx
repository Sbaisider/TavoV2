"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import styles from "../../../club.module.css";
import type { LoadListRow } from "@/repos/stock-loads.repo";

type ProductLite = {
  id: string;
  name: string;
  category: string;
  volumeLabel: string | null;
  defaultPriceCents: number;
};

type CategoryLite = { id: string; name: string };
type VolumeLite = { id: string; label: string };

type Props = {
  clubSlug: string;
  canEdit: boolean;
  initialLoads: LoadListRow[];
  products: ProductLite[];
  categories: CategoryLite[];
  volumes: VolumeLite[];
};

type NewProductSubForm = {
  name: string;
  category: string;
  volumeLabel: string;
};

type LineForm = {
  uid: string;
  /** "existing" se l'utente ha scelto un prodotto dal catalogo, "new" se vuole crearlo inline. */
  kind: "existing" | "new";
  /** id del prodotto scelto quando kind="existing". Sentinel "__NEW__" mai persistito. */
  productId: string;
  newProduct: NewProductSubForm;
  quantity: string;
};

type LoadForm = {
  supplierName: string;
  documentRef: string;
  notes: string;
  lines: LineForm[];
};

function emptyNewProduct(): NewProductSubForm {
  return { name: "", category: "", volumeLabel: "" };
}

function newLine(initial?: Partial<LineForm>): LineForm {
  return {
    uid: crypto.randomUUID(),
    kind: "existing",
    productId: initial?.productId ?? "",
    newProduct: initial?.newProduct ?? emptyNewProduct(),
    quantity: initial?.quantity ?? "1",
  };
}

function emptyLoadForm(firstProductId: string): LoadForm {
  return {
    supplierName: "",
    documentRef: "",
    notes: "",
    lines: [newLine({ productId: firstProductId })],
  };
}

function summarizeItems(items: { name: string; quantity: number }[]): string {
  const MAX_VISIBLE = 3;
  if (items.length === 0) return "—";
  const visible = items.slice(0, MAX_VISIBLE).map((i) => i.name).join(" · ");
  if (items.length > MAX_VISIBLE) {
    return `${visible} · +${items.length - MAX_VISIBLE} altri`;
  }
  return visible;
}

function fullItemsTitle(items: { name: string; quantity: number }[]): string {
  return items.map((i) => i.name).join("\n");
}

function formatDate(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleString("it-IT", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

const NEW_PRODUCT_SENTINEL = "__NEW__";

export function StockListClient({
  clubSlug,
  canEdit,
  initialLoads,
  products,
  categories,
  volumes,
}: Props) {
  const [loads, setLoads] = useState<LoadListRow[]>(initialLoads);
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState<LoadForm>(() => emptyLoadForm(products[0]?.id ?? ""));
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [dateFilter, setDateFilter] = useState("");

  // Eliminazione carico
  const [deleteTarget, setDeleteTarget] = useState<LoadListRow | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Filtra carichi: testo (fornitore/bolla/autore) + data specifica.
  const filteredLoads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return loads.filter((l) => {
      if (q) {
        const supplier = (l.supplierName ?? "").toLowerCase();
        const doc = (l.documentRef ?? "").toLowerCase();
        const author = (l.creatorDisplayName ?? "").toLowerCase();
        const productsBlob = l.items.map((i) => i.name).join(" ").toLowerCase();
        if (
          !supplier.includes(q) &&
          !doc.includes(q) &&
          !author.includes(q) &&
          !productsBlob.includes(q)
        ) {
          return false;
        }
      }
      if (dateFilter) {
        const loadDate = l.createdAt.slice(0, 10);
        if (loadDate !== dateFilter) return false;
      }
      return true;
    });
  }, [loads, searchQuery, dateFilter]);

  const hasActiveFilter = Boolean(searchQuery.trim() || dateFilter);

  useEffect(() => {
    if (!showModal && !deleteTarget) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setShowModal(false);
        setDeleteTarget(null);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [showModal, deleteTarget]);

  const refetch = useCallback(async () => {
    const res = await fetch(`/api/club/${clubSlug}/stock-loads`, {
      credentials: "include",
      cache: "no-store",
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.ok && Array.isArray(json.data)) {
      setLoads(json.data as LoadListRow[]);
    }
  }, [clubSlug]);

  function openNewLoad() {
    setForm(emptyLoadForm(products[0]?.id ?? ""));
    setFormError(null);
    setShowModal(true);
  }

  function closeModal() {
    setShowModal(false);
    setFormError(null);
  }

  async function handleDeleteConfirm() {
    if (!deleteTarget) return;
    setDeleteError(null);
    setSubmitting(true);
    try {
      const res = await fetch(`/api/club/${clubSlug}/stock-loads/${deleteTarget.id}`, {
        method: "DELETE",
        credentials: "include",
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        const msg =
          (typeof json?.error?.message === "string" ? json.error.message : null) ??
          "Errore durante l'eliminazione";
        setDeleteError(msg);
        return;
      }
      await refetch();
      setDeleteTarget(null);
    } finally {
      setSubmitting(false);
    }
  }

  function updateLine(uid: string, patch: Partial<LineForm>) {
    setForm((f) => ({
      ...f,
      lines: f.lines.map((l) => (l.uid === uid ? { ...l, ...patch } : l)),
    }));
  }

  function updateNewProduct(uid: string, patch: Partial<NewProductSubForm>) {
    setForm((f) => ({
      ...f,
      lines: f.lines.map((l) =>
        l.uid === uid ? { ...l, newProduct: { ...l.newProduct, ...patch } } : l
      ),
    }));
  }

  function addLine() {
    setForm((f) => ({
      ...f,
      lines: [...f.lines, newLine({ productId: products[0]?.id ?? "" })],
    }));
  }

  function removeLine(uid: string) {
    setForm((f) => ({ ...f, lines: f.lines.filter((l) => l.uid !== uid) }));
  }

  function handleProductSelect(uid: string, value: string) {
    if (value === NEW_PRODUCT_SENTINEL) {
      updateLine(uid, { kind: "new", productId: "" });
    } else {
      updateLine(uid, { kind: "existing", productId: value });
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    if (form.lines.length === 0) {
      setFormError("Aggiungi almeno una riga");
      return;
    }

    // Validazione client + costruzione payload
    const payloadLines: Array<
      | { kind: "existing"; productId: string; quantity: number }
      | {
          kind: "new";
          newProduct: {
            name: string;
            category: string;
            volumeLabel: string | null;
          };
          quantity: number;
        }
    > = [];

    for (let i = 0; i < form.lines.length; i++) {
      const line = form.lines[i];
      const lineLabel = `Riga ${i + 1}`;
      const qty = Number.parseInt(line.quantity, 10);
      if (!Number.isFinite(qty) || qty < 1) {
        setFormError(`${lineLabel}: quantità deve essere intero ≥ 1`);
        return;
      }
      if (line.kind === "existing") {
        if (!line.productId) {
          setFormError(`${lineLabel}: seleziona un prodotto`);
          return;
        }
        payloadLines.push({ kind: "existing", productId: line.productId, quantity: qty });
      } else {
        const np = line.newProduct;
        const name = np.name.trim();
        if (name.length === 0) {
          setFormError(`${lineLabel}: nome del nuovo prodotto obbligatorio`);
          return;
        }
        if (!np.category) {
          setFormError(`${lineLabel}: categoria del nuovo prodotto obbligatoria`);
          return;
        }
        payloadLines.push({
          kind: "new",
          newProduct: {
            name,
            category: np.category,
            volumeLabel: np.volumeLabel.trim() || null,
          },
          quantity: qty,
        });
      }
    }

    const payload = {
      supplierName: form.supplierName.trim() || null,
      documentRef: form.documentRef.trim() || null,
      notes: form.notes.trim() || null,
      lines: payloadLines,
    };

    setSubmitting(true);
    try {
      const res = await fetch(`/api/club/${clubSlug}/stock-loads`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        const msg =
          (typeof json?.error?.message === "string" ? json.error.message : null) ??
          "Errore durante il salvataggio del carico";
        setFormError(msg);
        return;
      }
      await refetch();
      setShowModal(false);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section>
      <header className={styles.catalogoHeader}>
        <div className={styles.catalogoActions}>
          <input
            type="search"
            className={styles.searchInput}
            placeholder="Cerca per fornitore, bolla, prodotto, autore…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            aria-label="Cerca nei carichi"
          />
          <input
            type="date"
            className={styles.dateInput}
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            aria-label="Filtra per data"
          />
          {canEdit ? (
            <button
              type="button"
              className={`${styles.btnPrimary} ${styles.btnLg}`}
              onClick={openNewLoad}
            >
              + Nuovo carico
            </button>
          ) : null}
        </div>
      </header>

      {loads.length === 0 ? (
        <div className={styles.emptyState}>
          <p>Nessun carico registrato.</p>
        </div>
      ) : filteredLoads.length === 0 ? (
        <div className={styles.emptyState}>
          <p>
            {hasActiveFilter
              ? "Nessun carico corrisponde ai filtri attivi."
              : "Nessun carico registrato."}
          </p>
        </div>
      ) : (
        <div className={styles.tableWrap}>
          <table className={styles.dataTable}>
            <thead>
              <tr>
                <th>Data</th>
                <th>Fornitore</th>
                <th>N. bolla</th>
                <th>Prodotti</th>
                <th className={styles.tdRight}>Qt. totale</th>
                <th>Caricato da</th>
                {canEdit ? <th aria-label="Azioni" /> : null}
              </tr>
            </thead>
            <tbody>
              {filteredLoads.map((l) => (
                <tr key={l.id}>
                  <td>{formatDate(l.createdAt)}</td>
                  <td>{l.supplierName ?? "—"}</td>
                  <td>{l.documentRef ?? "—"}</td>
                  <td className={styles.loadItemsCell} title={fullItemsTitle(l.items)}>
                    {summarizeItems(l.items)}
                  </td>
                  <td className={styles.tdRight}>{l.totalQuantity}</td>
                  <td>{l.creatorDisplayName}</td>
                  {canEdit ? (
                    <td className={styles.tdActions}>
                      <button
                        type="button"
                        className={styles.btnGhostDanger}
                        onClick={() => {
                          setDeleteError(null);
                          setDeleteTarget(l);
                        }}
                      >
                        Elimina
                      </button>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Modale Elimina carico */}
      {deleteTarget ? (
        <div
          className={styles.modalBackdrop}
          onClick={() => setDeleteTarget(null)}
          role="presentation"
        >
          <div
            className={styles.modal}
            role="dialog"
            aria-modal="true"
            aria-label="Conferma eliminazione carico"
            onClick={(e) => e.stopPropagation()}
          >
            <div className={styles.modalHead}>
              <h2>Elimina carico</h2>
              <button
                type="button"
                className={styles.modalClose}
                onClick={() => setDeleteTarget(null)}
                aria-label="Chiudi"
              >
                ×
              </button>
            </div>
            <div className={styles.modalBody}>
              <p>
                Eliminare il carico del <strong>{formatDate(deleteTarget.createdAt)}</strong>
                {deleteTarget.supplierName ? <> ({deleteTarget.supplierName})</> : null}? Le quantità verranno scalate dal magazzino centrale.
              </p>
              {deleteError ? <p className={styles.modalError}>{deleteError}</p> : null}
            </div>
            <div className={styles.modalFoot}>
              <button
                type="button"
                className={styles.btnSecondary}
                onClick={() => setDeleteTarget(null)}
                disabled={submitting}
              >
                Annulla
              </button>
              <button
                type="button"
                className={styles.btnReject}
                onClick={handleDeleteConfirm}
                disabled={submitting}
                autoFocus
              >
                {submitting ? "Eliminazione…" : "Elimina"}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Modale Nuovo carico */}
      {showModal ? (
        <div className={styles.modalBackdrop} onClick={closeModal} role="presentation">
          <div
            className={`${styles.modal} ${styles.modalLg}`}
            role="dialog"
            aria-modal="true"
            aria-label="Nuovo carico bolla"
            onClick={(e) => e.stopPropagation()}
          >
            <div className={styles.modalHead}>
              <h2>Nuovo carico</h2>
              <button type="button" className={styles.modalClose} onClick={closeModal} aria-label="Chiudi">
                ×
              </button>
            </div>
            <form onSubmit={handleSubmit}>
              <div className={styles.modalBody}>
                <div className={styles.modalFieldRow}>
                  <label className={styles.modalField}>
                    <span className={styles.modalFieldLabel}>Fornitore (opzionale)</span>
                    <input
                      type="text"
                      className={styles.modalFieldInput}
                      value={form.supplierName}
                      onChange={(e) => setForm((f) => ({ ...f, supplierName: e.target.value }))}
                      maxLength={120}
                    />
                  </label>
                  <label className={styles.modalField}>
                    <span className={styles.modalFieldLabel}>N. bolla (opzionale)</span>
                    <input
                      type="text"
                      className={styles.modalFieldInput}
                      value={form.documentRef}
                      onChange={(e) => setForm((f) => ({ ...f, documentRef: e.target.value }))}
                      maxLength={60}
                    />
                  </label>
                </div>

                <div className={styles.stockLinesSection}>
                  <div className={styles.stockLinesHeader}>
                    <span className={styles.modalFieldLabel}>Prodotti caricati</span>
                  </div>

                  {form.lines.map((line, idx) => {
                    const isNew = line.kind === "new";
                    return (
                      <div key={line.uid} className={styles.stockLineRow}>
                        <div className={styles.stockLineMain}>
                          <label className={styles.stockLineProduct}>
                            <span className={styles.stockLineLabel}>Prodotto #{idx + 1}</span>
                            <select
                              className={styles.modalFieldSelect}
                              value={isNew ? NEW_PRODUCT_SENTINEL : line.productId}
                              onChange={(e) => handleProductSelect(line.uid, e.target.value)}
                            >
                              <option value="" disabled>
                                Seleziona prodotto…
                              </option>
                              {products.map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.name}
                                  {p.volumeLabel ? ` · ${p.volumeLabel}` : ""}
                                </option>
                              ))}
                              <option value={NEW_PRODUCT_SENTINEL}>+ Crea nuovo prodotto…</option>
                            </select>
                          </label>
                          <label className={styles.stockLineQty}>
                            <span className={styles.stockLineLabel}>Quantità</span>
                            <input
                              type="text"
                              inputMode="numeric"
                              pattern="[0-9]*"
                              className={styles.modalFieldInput}
                              value={line.quantity}
                              onChange={(e) => updateLine(line.uid, { quantity: e.target.value })}
                              required
                            />
                          </label>
                          {form.lines.length > 1 ? (
                            <button
                              type="button"
                              className={styles.stockLineRemove}
                              onClick={() => removeLine(line.uid)}
                              aria-label="Rimuovi riga"
                            >
                              ×
                            </button>
                          ) : null}
                        </div>

                        {isNew ? (
                          <div className={styles.stockNewProductCard}>
                            <div className={styles.modalFieldRow}>
                              <label className={styles.modalField}>
                                <span className={styles.modalFieldLabel}>Nome</span>
                                <input
                                  type="text"
                                  className={styles.modalFieldInput}
                                  value={line.newProduct.name}
                                  onChange={(e) =>
                                    updateNewProduct(line.uid, { name: e.target.value })
                                  }
                                  maxLength={120}
                                  required
                                />
                              </label>
                              <label className={styles.modalField}>
                                <span className={styles.modalFieldLabel}>Categoria</span>
                                <select
                                  className={styles.modalFieldSelect}
                                  value={line.newProduct.category}
                                  onChange={(e) =>
                                    updateNewProduct(line.uid, { category: e.target.value })
                                  }
                                  required
                                >
                                  <option value="" disabled>
                                    Seleziona…
                                  </option>
                                  {categories.map((c) => (
                                    <option key={c.id} value={c.name}>
                                      {c.name}
                                    </option>
                                  ))}
                                </select>
                              </label>
                            </div>
                            <label className={styles.modalField}>
                              <span className={styles.modalFieldLabel}>Litraggio</span>
                              <select
                                className={styles.modalFieldSelect}
                                value={line.newProduct.volumeLabel}
                                onChange={(e) =>
                                  updateNewProduct(line.uid, { volumeLabel: e.target.value })
                                }
                              >
                                <option value="">— Nessuno —</option>
                                {volumes.map((v) => (
                                  <option key={v.id} value={v.label}>
                                    {v.label}
                                  </option>
                                ))}
                              </select>
                            </label>
                          </div>
                        ) : null}
                      </div>
                    );
                  })}

                  <button type="button" className={styles.btnSecondary} onClick={addLine}>
                    + Aggiungi riga
                  </button>
                </div>

                <label className={styles.modalField}>
                  <span className={styles.modalFieldLabel}>Note (opzionale)</span>
                  <textarea
                    className={styles.modalFieldTextarea}
                    value={form.notes}
                    onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                    maxLength={1000}
                    rows={2}
                  />
                </label>

                {formError ? <p className={styles.modalError}>{formError}</p> : null}
              </div>
              <div className={styles.modalFoot}>
                <button type="button" className={styles.btnSecondary} onClick={closeModal} disabled={submitting}>
                  Annulla
                </button>
                <button type="submit" className={styles.btnPrimary} disabled={submitting}>
                  {submitting ? "Salvataggio…" : "Salva carico"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </section>
  );
}
