"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import styles from "../../../club.module.css";
import type { LoadListRow } from "@/repos/stock-loads.repo";
import { runOcrOnFile, type OcrResponse } from "./ocrClient";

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
  products: initialProducts,
  categories,
  volumes,
}: Props) {
  const [loads, setLoads] = useState<LoadListRow[]>(initialLoads);
  // products è in state locale così possiamo aggiornarlo dopo aver creato
  // prodotti inline da "Nuovo carico" senza richiedere un refresh hard della pagina.
  const [products, setProducts] = useState<ProductLite[]>(initialProducts);
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState<LoadForm>(() => emptyLoadForm(products[0]?.id ?? ""));
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [dateFilter, setDateFilter] = useState("");

  // Eliminazione carico
  const [deleteTarget, setDeleteTarget] = useState<LoadListRow | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Stato OCR bolla (dentro modale Nuovo carico)
  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrError, setOcrError] = useState<string | null>(null);
  const ocrFileInputRef = useRef<HTMLInputElement | null>(null);

  // Step del modale "Nuovo carico":
  //   "choose" = schermata iniziale con due card (OCR / Manuale)
  //   "form"   = form classico (compilato a mano o pre-compilato da OCR)
  const [loadModalStep, setLoadModalStep] = useState<"choose" | "form">("choose");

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
    // Ricarica in parallelo carichi + catalogo prodotti. Il catalogo va
    // ricaricato perché un carico può creare nuovi prodotti inline (kind="new")
    // e la dropdown del modale "Nuovo carico" deve mostrarli subito.
    const [loadsRes, productsRes] = await Promise.all([
      fetch(`/api/club/${clubSlug}/stock-loads`, {
        credentials: "include",
        cache: "no-store",
      }),
      fetch(`/api/club/${clubSlug}/products`, {
        credentials: "include",
        cache: "no-store",
      }),
    ]);

    const loadsJson = await loadsRes.json().catch(() => null);
    if (loadsRes.ok && loadsJson?.ok && Array.isArray(loadsJson.data)) {
      setLoads(loadsJson.data as LoadListRow[]);
    }

    const productsJson = await productsRes.json().catch(() => null);
    if (productsRes.ok && productsJson?.ok && Array.isArray(productsJson.data)) {
      const mapped: ProductLite[] = (productsJson.data as Array<Record<string, unknown>>).map(
        (p) => ({
          id: String(p.id),
          name: String(p.name),
          category: String(p.category),
          volumeLabel:
            typeof p.volumeLabel === "string" || p.volumeLabel === null
              ? (p.volumeLabel as string | null)
              : null,
          defaultPriceCents:
            typeof p.defaultPriceCents === "number" ? p.defaultPriceCents : 0,
        })
      );
      setProducts(mapped);
    }
  }, [clubSlug]);

  function openNewLoad() {
    setForm(emptyLoadForm(products[0]?.id ?? ""));
    setFormError(null);
    setOcrError(null);
    setOcrLoading(false);
    setLoadModalStep("choose");
    setShowModal(true);
  }

  function closeModal() {
    setShowModal(false);
    setFormError(null);
    setOcrError(null);
    setOcrLoading(false);
    setLoadModalStep("choose");
  }

  /** Click sulla card "Carica Manualmente" → form vuoto. */
  function chooseManual() {
    setForm(emptyLoadForm(products[0]?.id ?? ""));
    setFormError(null);
    setOcrError(null);
    setLoadModalStep("form");
  }

  /** Click sulla card "Carica tramite OCR" → apre file picker. */
  function chooseOcr() {
    setOcrError(null);
    ocrFileInputRef.current?.click();
  }

  async function handleDeleteConfirm() {
    if (!deleteTarget) return;
    const target = deleteTarget;
    // Optimistic: chiudo subito il modale e rimuovo il carico dalla lista.
    // Nota: lo stock del magazzino centrale tornerà allineato al prossimo refresh
    // della pagina Catalogo/Zone (qui non lo mostriamo, è derivato).
    setDeleteError(null);
    setDeleteTarget(null);
    setLoads((prev) => prev.filter((l) => l.id !== target.id));

    const res = await fetch(`/api/club/${clubSlug}/stock-loads/${target.id}`, {
      method: "DELETE",
      credentials: "include",
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.ok) {
      // Rollback: ri-inserisco il carico nello stato originale (per createdAt DESC).
      setLoads((prev) => {
        if (prev.some((l) => l.id === target.id)) return prev;
        return [...prev, target].sort((a, b) =>
          a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0
        );
      });
      const msg =
        (typeof json?.error?.message === "string" ? json.error.message : null) ??
        "Errore durante l'eliminazione";
      setDeleteError(msg);
      setDeleteTarget(target);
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

  /**
   * Trasforma la risposta OCR (BollaPreview estratta + fuzzy match) in un LoadForm
   * pronto per il modale. Logica per ogni riga estratta:
   *   - matches[i].shouldAutoSelect (score ≥ 80) → kind="existing" con productId del suggested.
   *   - altrimenti → kind="new" col rawName pre-compilato come nome prodotto. L'utente
   *     può poi cambiare in dropdown se trova manualmente il match, oppure compilare
   *     categoria/litraggio per crearlo davvero.
   * Quantità: arrotondata a intero (i form attuali accettano solo interi ≥ 1).
   */
  function applyOcrToForm(ocr: OcrResponse) {
    const newLines: LineForm[] = ocr.extracted.lines.map((line, idx) => {
      const match = ocr.matches[idx];
      const qtyInt = Math.max(1, Math.round(line.quantity));
      const baseQty = qtyInt.toString();
      if (match?.shouldAutoSelect && match.suggested) {
        return newLine({ productId: match.suggested.productId, quantity: baseQty });
      }
      // Nessun auto-match → riga in modalità "nuovo prodotto" con nome pre-compilato
      // dal rawName dell'OCR. L'utente sceglierà categoria/litraggio prima del save.
      return {
        uid: crypto.randomUUID(),
        kind: "new",
        productId: "",
        newProduct: {
          name: line.rawName,
          category: "",
          volumeLabel: "",
        },
        quantity: baseQty,
      } satisfies LineForm;
    });

    setForm({
      supplierName: ocr.extracted.supplierName ?? "",
      documentRef: ocr.extracted.documentRef ?? "",
      notes: "",
      lines: newLines.length > 0 ? newLines : [newLine({ productId: products[0]?.id ?? "" })],
    });
  }

  async function handleOcrFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    // Reset subito l'input così l'utente può ricaricare lo stesso file se necessario.
    e.target.value = "";

    setOcrError(null);
    setOcrLoading(true);
    try {
      const result = await runOcrOnFile({ clubSlug, file });
      if (!result.ok) {
        // OCR fallito → resta sullo step "choose" così l'utente può riprovare o
        // scegliere "Carica manualmente". L'errore è mostrato sotto le card.
        setOcrError(result.message);
        return;
      }
      applyOcrToForm(result.data);
      // Successo → passa al form pre-compilato.
      setLoadModalStep("form");
    } finally {
      setOcrLoading(false);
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
              <h2>
                {loadModalStep === "form" ? (
                  <button
                    type="button"
                    className={styles.modalBackBtn}
                    onClick={() => setLoadModalStep("choose")}
                    aria-label="Torna alla scelta"
                  >
                    ←
                  </button>
                ) : null}
                Nuovo carico
              </h2>
              <button type="button" className={styles.modalClose} onClick={closeModal} aria-label="Chiudi">
                ×
              </button>
            </div>

            {/* Input file hidden — sempre montato, usato dalla card OCR e (in futuro) da altri trigger. */}
            <input
              ref={ocrFileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif,application/pdf"
              onChange={handleOcrFileSelect}
              style={{ display: "none" }}
              aria-hidden
            />

            {loadModalStep === "choose" ? (
              /* Step 1 — scelta del metodo di caricamento */
              <div className={styles.modalBody}>
                <div className={styles.loadChoiceGrid}>
                  <button
                    type="button"
                    className={styles.loadChoiceCard}
                    onClick={chooseOcr}
                    disabled={ocrLoading}
                    aria-busy={ocrLoading}
                  >
                    <div className={styles.loadChoiceIcon} aria-hidden>
                      {ocrLoading ? (
                        <span className={styles.btnOcrSpinner} />
                      ) : (
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" width="32" height="32">
                          <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
                          <circle cx="12" cy="13" r="3.5" />
                        </svg>
                      )}
                    </div>
                    <div className={styles.loadChoiceTitle}>
                      {ocrLoading ? "Sto leggendo la bolla…" : "Carica tramite OCR"}
                    </div>
                    <div className={styles.loadChoiceDesc}>
                      Carica foto o PDF della bolla. I prodotti vengono riconosciuti automaticamente.
                    </div>
                  </button>

                  <button
                    type="button"
                    className={styles.loadChoiceCard}
                    onClick={chooseManual}
                    disabled={ocrLoading}
                  >
                    <div className={styles.loadChoiceIcon} aria-hidden>
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" width="32" height="32">
                        <path d="M12 20h9" />
                        <path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                      </svg>
                    </div>
                    <div className={styles.loadChoiceTitle}>Carica manualmente</div>
                    <div className={styles.loadChoiceDesc}>
                      Inserisci fornitore, numero bolla e i prodotti uno per uno.
                    </div>
                  </button>
                </div>
                {ocrError ? (
                  <p className={styles.modalError} role="alert" style={{ marginTop: "var(--space-3)" }}>
                    {ocrError}
                  </p>
                ) : null}
              </div>
            ) : (
              /* Step 2 — form classico (compilato a mano o pre-popolato da OCR) */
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
            )}
          </div>
        </div>
      ) : null}
    </section>
  );
}
