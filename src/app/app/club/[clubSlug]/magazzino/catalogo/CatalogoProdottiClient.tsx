"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import styles from "@/modules/club/ui/club.module.css";
import type { Product } from "@/db/schema";
import { showClubToast } from "@/lib/club-toast";

type CategoryLite = { id: string; name: string };
type VolumeLite = { id: string; label: string };
type ZoneQuantity = {
  zoneId: string;
  zoneName: string;
  isMainWarehouse: boolean;
  quantity: number;
};

type ZoneLite = { zoneId: string; zoneName: string; isMainWarehouse: boolean };

type Props = {
  clubSlug: string;
  canEdit: boolean;
  initialProducts: Product[];
  totalsByProduct: Record<string, number>;
  /**
   * Breakdown delle quantità per (prodotto → zone). Magazzino centrale per primo,
   * poi le altre zone. Contiene solo le zone in cui il prodotto ha una riga stock;
   * le zone "mai toccate" dal prodotto vengono mostrate a 0 nel modale Info
   * usando `allZones` come riferimento completo.
   */
  zonesByProduct: Record<string, ZoneQuantity[]>;
  /** Lista completa delle zone del tenant (centrale + fisiche), ordinata centrale-prima. */
  allZones: ZoneLite[];
  categories: CategoryLite[];
  volumes: VolumeLite[];
};

type FormState = {
  name: string;
  category: string;
  volumeLabel: string;
  /** Stringa (per via dell'input HTML); vuota = null = prodotto singolo. */
  packSize: string;
  description: string;
  notes: string;
};

type FormModal = { mode: "edit"; product: Product };

const EMPTY_FORM: FormState = {
  name: "",
  category: "",
  volumeLabel: "",
  packSize: "",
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
  zonesByProduct,
  allZones,
  categories,
  volumes,
}: Props) {
  const [products, setProducts] = useState<Product[]>(initialProducts);
  const [totals, setTotals] = useState<Record<string, number>>(totalsByProduct);
  // Breakdown per zona: snapshot iniziale; come per `totals` non si aggiorna live
  // (cambia solo con carichi/smistamenti — visibile dopo reload pagina).
  const [zones] = useState<Record<string, ZoneQuantity[]>>(zonesByProduct);
  // Target del modale "Info quantità per zona".
  const [infoTarget, setInfoTarget] = useState<Product | null>(null);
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
    if (!formModal && !archiveTarget && !deleteTarget && !infoTarget) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        if (formModal) closeFormModal();
        setArchiveTarget(null);
        setDeleteTarget(null);
        setInfoTarget(null);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [formModal, archiveTarget, deleteTarget, infoTarget]);

  const visibleProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      // Toggle "Mostra archiviati": ON = SOLO archiviati, OFF = SOLO attivi.
      if (showArchived ? p.active : !p.active) return false;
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
      packSize: p.packSize != null ? String(p.packSize) : "",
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
    // packSize: stringa vuota → null (prodotto singolo). Numero positivo → int. Altro → errore inline.
    let packSizeValue: number | null = null;
    const packTrim = form.packSize.trim();
    if (packTrim.length > 0) {
      const n = Number(packTrim);
      if (!Number.isInteger(n) || n < 1 || n > 10_000) {
        setFormError("Pezzi per cassa: inserisci un numero intero tra 1 e 10000 (oppure lascia vuoto)");
        return;
      }
      packSizeValue = n;
    }

    const payload = {
      name: trimmedName,
      category: form.category,
      description: form.description.trim() || null,
      volumeLabel: form.volumeLabel.trim() || null,
      packSize: packSizeValue,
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
      let savedProduct = json.data as Product;

      // Gestione immagine: priorità nuovo file > rimozione esplicita > nessuna azione.
      // La response del POST/DELETE image ritorna il prodotto aggiornato con imageUrl
      // → la usiamo per aggiornare lo state locale senza refetch.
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
          // Sincronizzo comunque i text fields (savedProduct dal PATCH), senza imageUrl.
          setProducts((prev) => prev.map((p) => (p.id === savedProduct.id ? savedProduct : p)));
          return;
        }
        savedProduct = upJson.data as Product;
      } else if (removeExistingImage) {
        const delRes = await fetch(
          `/api/club/${clubSlug}/products/${savedProduct.id}/image`,
          { method: "DELETE", credentials: "include" }
        );
        const delJson = await delRes.json().catch(() => null);
        if (delRes.ok && delJson?.ok) {
          savedProduct = delJson.data as Product;
        }
      }

      // Optimistic update: rimpiazzo SOLO il prodotto modificato nello state, niente refetch.
      setProducts((prev) => prev.map((p) => (p.id === savedProduct.id ? savedProduct : p)));
      closeFormModal();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleArchiveConfirm() {
    if (!archiveTarget) return;
    const target = archiveTarget;
    // Optimistic: chiudo subito il modale e applico active=false localmente.
    setArchiveError(null);
    setArchiveTarget(null);
    setProducts((prev) => prev.map((p) => (p.id === target.id ? { ...p, active: false } : p)));

    const res = await fetch(
      `/api/club/${clubSlug}/products/${target.id}/archive`,
      { method: "POST", credentials: "include" }
    );
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.ok) {
      // Rollback + toast errore
      setProducts((prev) => prev.map((p) => (p.id === target.id ? { ...p, active: true } : p)));
      const msg =
        (typeof json?.error?.message === "string" ? json.error.message : null) ??
        "Errore durante l'archiviazione";
      showClubToast(msg, { variant: "warning" });
    }
  }

  async function handleDeleteConfirm() {
    if (!deleteTarget) return;
    const target = deleteTarget;
    // Optimistic: chiudo subito il modale e rimuovo il prodotto dallo state.
    setDeleteError(null);
    setDeleteTarget(null);
    setProducts((prev) => prev.filter((p) => p.id !== target.id));

    const res = await fetch(`/api/club/${clubSlug}/products/${target.id}`, {
      method: "DELETE",
      credentials: "include",
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.ok) {
      // Rollback: ri-inserisco il prodotto nello state + toast errore.
      setProducts((prev) => {
        if (prev.some((p) => p.id === target.id)) return prev;
        return [...prev, target].sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
      });
      const msg =
        (typeof json?.error?.message === "string" ? json.error.message : null) ??
        "Errore durante l'eliminazione";
      showClubToast(msg, { variant: "warning" });
    }
  }

  async function handleRestore(p: Product) {
    // Optimistic: imposto subito active=true.
    setRestoreError(null);
    setProducts((prev) => prev.map((x) => (x.id === p.id ? { ...x, active: true } : x)));

    const res = await fetch(
      `/api/club/${clubSlug}/products/${p.id}/restore`,
      { method: "POST", credentials: "include" }
    );
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.ok) {
      // Rollback + errore inline (rimane il pattern attuale per il ripristino).
      setProducts((prev) => prev.map((x) => (x.id === p.id ? { ...x, active: false } : x)));
      const msg =
        (typeof json?.error?.message === "string" ? json.error.message : null) ??
        "Errore durante il ripristino";
      setRestoreError({ id: p.id, message: msg });
    }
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
                <th className={styles.tdRight}>Totale</th>
                <th className={styles.tdRight}>Magazzino Centrale</th>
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
                  <td className={styles.tdRight}>
                    {(zones[p.id] ?? []).find((z) => z.isMainWarehouse)?.quantity ?? 0}
                  </td>
                  <td>
                    {p.active ? (
                      <span className={styles.badgeActive}>Attivo</span>
                    ) : (
                      <span className={styles.badgeArchived}>Archiviato</span>
                    )}
                  </td>
                  {canEdit ? (
                    <td className={styles.tdActions}>
                      <button
                        type="button"
                        className={styles.btnSecondary}
                        onClick={() => setInfoTarget(p)}
                      >
                        Info
                      </button>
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
            className={`${styles.modal} ${styles.modalLg}`}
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
              <div className={styles.modalBodyGrid}>
                {/* Image uploader — occupa entrambe le colonne */}
                <div className={`${styles.modalField} ${styles.modalFieldFull}`}>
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

                {/* NOME e PEZZI PER CASSA affiancati: la grid li mette su 2 colonne su desktop. */}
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
                  <span className={styles.modalFieldLabel}>Pezzi per cassa (opz.)</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    className={styles.modalFieldInput}
                    placeholder="Es. 24"
                    value={form.packSize}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, packSize: e.target.value.replace(/[^\d]/g, "") }))
                    }
                    maxLength={5}
                    title="Vuoto = singolo. Es. 24 per Red Bull in cassa: quando una bolla arriva in CT, il magazzino calcola quantità × pezzi per cassa."
                  />
                </label>

                {/* Categoria e Litraggio: 2 colonne automatiche su desktop. */}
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

                <label className={`${styles.modalField} ${styles.modalFieldFull}`}>
                  <span className={styles.modalFieldLabel}>Descrizione (visibile al cliente)</span>
                  <textarea
                    className={styles.modalFieldTextarea}
                    value={form.description}
                    onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                    maxLength={500}
                    rows={2}
                  />
                </label>

                <label className={`${styles.modalField} ${styles.modalFieldFull}`}>
                  <span className={styles.modalFieldLabel}>Note (solo gestionali)</span>
                  <textarea
                    className={styles.modalFieldTextarea}
                    value={form.notes}
                    onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                    maxLength={1000}
                    rows={2}
                  />
                </label>

                {formError ? <p className={`${styles.modalError} ${styles.modalFieldFull}`}>{formError}</p> : null}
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

      {/* Modale Info quantità: totale + Magazzino centrale + tutte le altre zone (0 se mai toccate) */}
      {infoTarget ? (() => {
        const productZones = zones[infoTarget.id] ?? [];
        const qtyByZoneId = new Map<string, number>();
        for (const z of productZones) qtyByZoneId.set(z.zoneId, z.quantity);
        // Per ogni zona del tenant: se il prodotto ha una riga stock prendo la quantità,
        // altrimenti 0 (zona "mai toccata" da questo prodotto).
        const breakdown = allZones.map((z) => ({
          zoneId: z.zoneId,
          zoneName: z.isMainWarehouse ? "Magazzino centrale" : z.zoneName,
          isMainWarehouse: z.isMainWarehouse,
          quantity: qtyByZoneId.get(z.zoneId) ?? 0,
        }));
        const total = totals[infoTarget.id] ?? 0;
        return (
          <div
            className={styles.modalBackdrop}
            onClick={() => setInfoTarget(null)}
            role="presentation"
          >
            <div
              className={styles.modal}
              role="dialog"
              aria-modal="true"
              aria-label="Info quantità prodotto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className={styles.modalHead}>
                <h2>{infoTarget.name}</h2>
                <button
                  type="button"
                  className={styles.modalClose}
                  onClick={() => setInfoTarget(null)}
                  aria-label="Chiudi"
                >
                  ×
                </button>
              </div>
              <div className={styles.modalBody}>
                <div className={styles.infoTotalRow}>
                  <span className={styles.infoTotalLabel}>Quantità totale</span>
                  <span className={styles.infoTotalValue}>{total}</span>
                </div>
                <ul className={styles.infoBreakdownList}>
                  {breakdown.map((z) => (
                    <li key={z.zoneId} className={styles.infoBreakdownItem}>
                      <span className={styles.infoBreakdownZone}>{z.zoneName}</span>
                      <span className={styles.infoBreakdownValue}>{z.quantity}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className={styles.modalFoot}>
                <button
                  type="button"
                  className={styles.btnSecondary}
                  onClick={() => setInfoTarget(null)}
                >
                  Chiudi
                </button>
              </div>
            </div>
          </div>
        );
      })() : null}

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
