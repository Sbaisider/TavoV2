"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import styles from "../../../club.module.css";
import type { Product } from "@/db/schema";

type CategoryLite = { id: string; name: string };
type VolumeLite = { id: string; label: string };

type Props = {
  clubSlug: string;
  canEdit: boolean;
  initialProducts: Product[];
  totalsByProduct: Record<string, number>;
  categories: CategoryLite[];
  volumes: VolumeLite[];
};

type FormState = {
  name: string;
  category: string;
  volumeLabel: string;
  description: string;
  notes: string;
};

type FormModal = { mode: "edit"; product: Product };

const EMPTY_FORM: FormState = {
  name: "",
  category: "",
  volumeLabel: "",
  description: "",
  notes: "",
};

const ACCEPTED_IMAGE_MIME = "image/jpeg,image/png,image/webp";
const MAX_IMAGE_SIZE_BYTES = 2 * 1024 * 1024;

export function CatalogoProdottiClient({
  clubSlug,
  canEdit,
  initialProducts,
  totalsByProduct,
  categories,
  volumes,
}: Props) {
  const [products, setProducts] = useState<Product[]>(initialProducts);
  const [totals, setTotals] = useState<Record<string, number>>(totalsByProduct);
  const [showArchived, setShowArchived] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<string>("");
  const [volumeFilter, setVolumeFilter] = useState<string>("");
  const [formModal, setFormModal] = useState<FormModal | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<Product | null>(null);
  const [archiveError, setArchiveError] = useState<string | null>(null);
  const [restoreError, setRestoreError] = useState<{ id: string; message: string } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Stato foto prodotto (separato da `form` per gestione file/preview)
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);
  const [existingImageUrl, setExistingImageUrl] = useState<string | null>(null);
  const [removeExistingImage, setRemoveExistingImage] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Cleanup object URL al destructure / al cambio
  useEffect(() => {
    return () => {
      if (imagePreviewUrl) URL.revokeObjectURL(imagePreviewUrl);
    };
  }, [imagePreviewUrl]);

  // ESC chiude qualunque modale
  useEffect(() => {
    if (!formModal && !archiveTarget && !deleteTarget) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        if (formModal) closeFormModal();
        setArchiveTarget(null);
        setDeleteTarget(null);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formModal, archiveTarget, deleteTarget]);

  const visibleProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      if (!showArchived && !p.active) return false;
      if (categoryFilter && p.category !== categoryFilter) return false;
      if (volumeFilter && p.volumeLabel !== volumeFilter) return false;
      if (q) {
        const name = p.name.toLowerCase();
        const cat = p.category.toLowerCase();
        const desc = (p.description ?? "").toLowerCase();
        const vol = (p.volumeLabel ?? "").toLowerCase();
        if (!name.includes(q) && !cat.includes(q) && !desc.includes(q) && !vol.includes(q)) {
          return false;
        }
      }
      return true;
    });
  }, [products, showArchived, searchQuery, categoryFilter, volumeFilter]);

  const hasActiveFilter = Boolean(searchQuery.trim() || categoryFilter || volumeFilter);

  const refetch = useCallback(async () => {
    const res = await fetch(
      `/api/club/${clubSlug}/products?includeArchived=1`,
      { credentials: "include", cache: "no-store" }
    );
    const json = await res.json().catch(() => null);
    if (res.ok && json?.ok && Array.isArray(json.data)) {
      setProducts(json.data as Product[]);
    }
    // Aggiorna anche i totali stock (un nuovo prodotto avrà 0, un archiviato resta com'è).
    // Per ora endpoint dedicato non esiste: i totali iniziali bastano (cambiano solo con carichi/smistamenti
    // → effetto visibile dopo reload pagina, comportamento accettabile per MVP).
  }, [clubSlug]);

  function clearImageState() {
    if (imagePreviewUrl) URL.revokeObjectURL(imagePreviewUrl);
    setImageFile(null);
    setImagePreviewUrl(null);
    setExistingImageUrl(null);
    setRemoveExistingImage(false);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function openEdit(p: Product) {
    setForm({
      name: p.name,
      category: p.category,
      volumeLabel: p.volumeLabel ?? "",
      description: p.description ?? "",
      notes: p.notes ?? "",
    });
    setFormError(null);
    clearImageState();
    setExistingImageUrl(p.imageUrl ?? null);
    setFormModal({ mode: "edit", product: p });
  }

  function closeFormModal() {
    setFormModal(null);
    setFormError(null);
    clearImageState();
  }

  function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setFormError("Formato non supportato (consentiti: JPG, PNG, WebP)");
      e.target.value = "";
      return;
    }
    if (file.size > MAX_IMAGE_SIZE_BYTES) {
      setFormError("Immagine troppo grande (max 2 MB)");
      e.target.value = "";
      return;
    }
    if (imagePreviewUrl) URL.revokeObjectURL(imagePreviewUrl);
    setImageFile(file);
    setImagePreviewUrl(URL.createObjectURL(file));
    setRemoveExistingImage(false);
    setFormError(null);
  }

  function handleRemoveImage() {
    if (imagePreviewUrl) URL.revokeObjectURL(imagePreviewUrl);
    setImageFile(null);
    setImagePreviewUrl(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
    if (existingImageUrl) setRemoveExistingImage(true);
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
    const payload = {
      name: trimmedName,
      category: form.category,
      description: form.description.trim() || null,
      volumeLabel: form.volumeLabel.trim() || null,
      notes: form.notes.trim() || null,
    };

    setSubmitting(true);
    try {
      const res = await fetch(
        `/api/club/${clubSlug}/products/${formModal.product.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify(payload),
        }
      );
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        const msg =
          (typeof json?.error?.message === "string" ? json.error.message : null) ??
          "Errore durante il salvataggio";
        setFormError(msg);
        return;
      }
      const savedProduct = json.data as Product;

      // Gestione immagine: priorità nuovo file > rimozione esplicita > nessuna azione
      if (imageFile) {
        const fd = new FormData();
        fd.append("file", imageFile);
        const upRes = await fetch(
          `/api/club/${clubSlug}/products/${savedProduct.id}/image`,
          { method: "POST", credentials: "include", body: fd }
        );
        const upJson = await upRes.json().catch(() => null);
        if (!upRes.ok || !upJson?.ok) {
          const msg =
            (typeof upJson?.error?.message === "string" ? upJson.error.message : null) ??
            "Prodotto salvato, ma upload immagine fallito";
          setFormError(msg);
          await refetch();
          return;
        }
      } else if (removeExistingImage) {
        await fetch(
          `/api/club/${clubSlug}/products/${savedProduct.id}/image`,
          { method: "DELETE", credentials: "include" }
        );
      }

      await refetch();
      closeFormModal();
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

  async function handleDeleteConfirm() {
    if (!deleteTarget) return;
    setDeleteError(null);
    setSubmitting(true);
    try {
      const res = await fetch(`/api/club/${clubSlug}/products/${deleteTarget.id}`, {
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

  // URL da mostrare nel preview img: file nuovo > esistente (se non rimosso) > null
  const displayImageUrl = imagePreviewUrl ?? (removeExistingImage ? null : existingImageUrl);

  return (
    <section>
      <header className={styles.catalogoHeader}>
        <div className={styles.catalogoActions}>
          <input
            type="search"
            className={styles.searchInput}
            placeholder="Cerca per nome, categoria, descrizione…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            aria-label="Cerca nel catalogo"
          />
          <select
            className={styles.dateInput}
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filtra per categoria"
          >
            <option value="">Tutte le categorie</option>
            {categories.map((c) => (
              <option key={c.id} value={c.name}>
                {c.name}
              </option>
            ))}
          </select>
          <select
            className={styles.dateInput}
            value={volumeFilter}
            onChange={(e) => setVolumeFilter(e.target.value)}
            aria-label="Filtra per litraggio"
          >
            <option value="">Tutti i litraggi</option>
            {volumes.map((v) => (
              <option key={v.id} value={v.label}>
                {v.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            className={`${styles.toggleBtn} ${showArchived ? styles.toggleBtnActive : ""}`}
            aria-pressed={showArchived}
            onClick={() => setShowArchived((v) => !v)}
          >
            Mostra archiviati
          </button>
        </div>
      </header>

      {visibleProducts.length === 0 ? (
        <div className={styles.emptyState}>
          <p>
            {hasActiveFilter
              ? "Nessun prodotto corrisponde ai filtri attivi."
              : showArchived
                ? "Nessun prodotto nel catalogo."
                : "Nessun prodotto attivo nel catalogo."}
          </p>
        </div>
      ) : (
        <div className={styles.tableWrap}>
          <table className={styles.dataTable}>
            <thead>
              <tr>
                <th className={styles.thThumb} aria-label="Foto" />
                <th>Nome</th>
                <th>Litraggio</th>
                <th>Categoria</th>
                <th className={styles.tdRight}>Quantità</th>
                <th>Stato</th>
                {canEdit ? <th aria-label="Azioni" /> : null}
              </tr>
            </thead>
            <tbody>
              {visibleProducts.map((p) => (
                <tr key={p.id} className={p.active ? "" : styles.rowArchived}>
                  <td className={styles.tdThumb}>
                    {p.imageUrl ? (
                      <img src={p.imageUrl} alt="" className={styles.productThumb} />
                    ) : (
                      <span className={styles.productThumbPlaceholder} aria-hidden>—</span>
                    )}
                  </td>
                  <td>
                    <div className={styles.cellPrimary}>{p.name}</div>
                    {p.description ? (
                      <div className={styles.cellSecondary}>{p.description}</div>
                    ) : null}
                  </td>
                  <td>{p.volumeLabel ?? "—"}</td>
                  <td>{p.category}</td>
                  <td className={styles.tdRight}>{totals[p.id] ?? 0}</td>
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
                          className={styles.btnSecondary}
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
                      <button
                        type="button"
                        className={styles.btnGhostDanger}
                        onClick={() => {
                          setDeleteError(null);
                          setDeleteTarget(p);
                        }}
                      >
                        Elimina
                      </button>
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
        <div className={styles.modalBackdrop} onClick={closeFormModal} role="presentation">
          <div
            className={styles.modal}
            role="dialog"
            aria-modal="true"
            aria-label="Modifica prodotto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className={styles.modalHead}>
              <h2>Modifica prodotto</h2>
              <button type="button" className={styles.modalClose} onClick={closeFormModal} aria-label="Chiudi">
                ×
              </button>
            </div>
            <form onSubmit={handleSubmit}>
              <div className={styles.modalBody}>
                {/* Image uploader */}
                <div className={styles.modalField}>
                  <span className={styles.modalFieldLabel}>Foto prodotto</span>
                  <div className={styles.imageUploader}>
                    <div className={styles.imageUploaderPreview}>
                      {displayImageUrl ? (
                        <img src={displayImageUrl} alt="" />
                      ) : (
                        <span className={styles.imageUploaderEmpty}>Nessuna foto</span>
                      )}
                    </div>
                    <div className={styles.imageUploaderActions}>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept={ACCEPTED_IMAGE_MIME}
                        onChange={handleFileSelect}
                        className={styles.imageUploaderInput}
                        id="catalogo-image-input"
                      />
                      <label htmlFor="catalogo-image-input" className={styles.btnSecondary}>
                        {displayImageUrl ? "Cambia immagine" : "Carica immagine"}
                      </label>
                      {displayImageUrl ? (
                        <button type="button" className={styles.btnGhostDanger} onClick={handleRemoveImage}>
                          Rimuovi
                        </button>
                      ) : null}
                    </div>
                    <small className={styles.formHint}>JPG, PNG o WebP — max 2 MB</small>
                  </div>
                </div>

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

                <div className={styles.modalFieldRow}>
                  <label className={styles.modalField}>
                    <span className={styles.modalFieldLabel}>Categoria</span>
                    <select
                      className={styles.modalFieldSelect}
                      value={form.category}
                      onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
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
                      {/* Se il prodotto ha una categoria non più nella lista attiva, la mostro come "rimossa". */}
                      {form.category && !categories.some((c) => c.name === form.category) ? (
                        <option value={form.category}>{form.category} (rimossa)</option>
                      ) : null}
                    </select>
                  </label>
                  <label className={styles.modalField}>
                    <span className={styles.modalFieldLabel}>Litraggio / formato</span>
                    <select
                      className={styles.modalFieldSelect}
                      value={form.volumeLabel}
                      onChange={(e) => setForm((f) => ({ ...f, volumeLabel: e.target.value }))}
                    >
                      <option value="">— Nessuno —</option>
                      {volumes.map((v) => (
                        <option key={v.id} value={v.label}>
                          {v.label}
                        </option>
                      ))}
                      {/* Se il prodotto ha un litraggio non più nella lista attiva, lo mostro come "rimosso". */}
                      {form.volumeLabel &&
                      !volumes.some((v) => v.label === form.volumeLabel) ? (
                        <option value={form.volumeLabel}>
                          {form.volumeLabel} (rimosso)
                        </option>
                      ) : null}
                    </select>
                  </label>
                </div>


                <label className={styles.modalField}>
                  <span className={styles.modalFieldLabel}>Descrizione (visibile al cliente)</span>
                  <textarea
                    className={styles.modalFieldTextarea}
                    value={form.description}
                    onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                    maxLength={500}
                    rows={2}
                  />
                </label>

                <label className={styles.modalField}>
                  <span className={styles.modalFieldLabel}>Note (solo gestionali)</span>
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
                <button type="button" className={styles.btnSecondary} onClick={closeFormModal} disabled={submitting}>
                  Annulla
                </button>
                <button type="submit" className={styles.btnPrimary} disabled={submitting}>
                  {submitting ? "Salvataggio…" : "Salva modifiche"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Modale conferma elimina prodotto */}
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
            aria-label="Elimina prodotto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className={styles.modalHead}>
              <h2>Elimina prodotto</h2>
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
                Eliminare <strong>«{deleteTarget.name}»</strong>? L'operazione è definitiva.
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
