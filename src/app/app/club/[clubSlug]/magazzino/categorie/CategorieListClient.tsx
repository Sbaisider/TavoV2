"use client";

import { useEffect, useState } from "react";
import styles from "@/modules/club/ui/club.module.css";
import type { ProductCategoryRow } from "@/db/schema";
import { showClubToast } from "@/lib/club-toast";

type Props = {
  clubSlug: string;
  canEdit: boolean;
  initialCategories: ProductCategoryRow[];
};

type FormModal =
  | { mode: "create" }
  | { mode: "edit"; category: ProductCategoryRow };

export function CategorieListClient({ clubSlug, canEdit, initialCategories }: Props) {
  const [categories, setCategories] = useState<ProductCategoryRow[]>(initialCategories);
  const [formModal, setFormModal] = useState<FormModal | null>(null);
  const [form, setForm] = useState<{ name: string }>({ name: "" });
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ProductCategoryRow | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    if (!formModal && !deleteTarget) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setFormModal(null);
        setDeleteTarget(null);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [formModal, deleteTarget]);

  function openCreate() {
    setForm({ name: "" });
    setFormError(null);
    setFormModal({ mode: "create" });
  }
  function openEdit(c: ProductCategoryRow) {
    setForm({ name: c.name });
    setFormError(null);
    setFormModal({ mode: "edit", category: c });
  }
  function closeModal() {
    setFormModal(null);
    setFormError(null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!formModal) return;
    setFormError(null);
    const trimmed = form.name.trim();
    if (!trimmed) {
      setFormError("Il nome è obbligatorio");
      return;
    }
    if (trimmed.length > 40) {
      setFormError("Il nome non può superare 40 caratteri");
      return;
    }

    const isCreate = formModal.mode === "create";
    setSubmitting(true);
    try {
      const res = await fetch(
        isCreate
          ? `/api/club/${clubSlug}/product-categories`
          : `/api/club/${clubSlug}/product-categories/${formModal.category.id}`,
        {
          method: isCreate ? "POST" : "PATCH",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ name: trimmed }),
        }
      );
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        const msg = (typeof json?.error?.message === "string" ? json.error.message : null) ?? "Errore";
        setFormError(msg);
        return;
      }
      // La response ritorna la categoria creata/aggiornata: applico locale senza refetch.
      const saved = json.data as ProductCategoryRow;
      setCategories((prev) => {
        if (isCreate) {
          return [...prev, saved].sort((a, b) => a.name.localeCompare(b.name));
        }
        return prev
          .map((c) => (c.id === saved.id ? saved : c))
          .sort((a, b) => a.name.localeCompare(b.name));
      });
      setFormModal(null);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeleteConfirm() {
    if (!deleteTarget) return;
    const target = deleteTarget;
    // Optimistic: chiudo subito il modale e rimuovo la categoria dalla lista.
    setDeleteError(null);
    setDeleteTarget(null);
    setCategories((prev) => prev.filter((c) => c.id !== target.id));

    const res = await fetch(`/api/club/${clubSlug}/product-categories/${target.id}`, {
      method: "DELETE",
      credentials: "include",
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.ok) {
      // Rollback: ri-inserisco la categoria. Riapro il modale con l'errore (es. "in uso").
      setCategories((prev) => {
        if (prev.some((c) => c.id === target.id)) return prev;
        return [...prev, target].sort((a, b) => a.name.localeCompare(b.name));
      });
      const msg = (typeof json?.error?.message === "string" ? json.error.message : null) ?? "Errore";
      setDeleteTarget(target);
      setDeleteError(msg);
      showClubToast(msg, { variant: "warning" });
    }
  }

  return (
    <section>
      <header className={styles.catalogoHeader}>
        <div className={styles.catalogoActions}>
          {canEdit ? (
            <button type="button" className={styles.btnPrimary} onClick={openCreate}>
              + Nuova categoria
            </button>
          ) : null}
        </div>
      </header>

      {categories.length === 0 ? (
        <div className={styles.emptyState}>
          <p>Nessuna categoria configurata.</p>
        </div>
      ) : (
        <div className={styles.tableWrap}>
          <table className={styles.dataTable}>
            <thead>
              <tr>
                <th>Nome</th>
                {canEdit ? <th aria-label="Azioni" /> : null}
              </tr>
            </thead>
            <tbody>
              {categories.map((c) => (
                <tr key={c.id}>
                  <td>{c.name}</td>
                  {canEdit ? (
                    <td className={styles.tdActions}>
                      <button type="button" className={styles.btnSecondary} onClick={() => openEdit(c)}>
                        Modifica
                      </button>
                      <button
                        type="button"
                        className={styles.btnGhostDanger}
                        onClick={() => {
                          setDeleteError(null);
                          setDeleteTarget(c);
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

      {deleteTarget ? (
        <div className={styles.modalBackdrop} onClick={() => setDeleteTarget(null)} role="presentation">
          <div className={styles.modal} role="dialog" aria-modal="true" aria-label="Elimina categoria" onClick={(e) => e.stopPropagation()}>
            <div className={styles.modalHead}>
              <h2>Elimina categoria</h2>
              <button type="button" className={styles.modalClose} onClick={() => setDeleteTarget(null)} aria-label="Chiudi">×</button>
            </div>
            <div className={styles.modalBody}>
              <p>
                Eliminare <strong>«{deleteTarget.name}»</strong>? L'operazione è definitiva.
              </p>
              {deleteError ? <p className={styles.modalError}>{deleteError}</p> : null}
            </div>
            <div className={styles.modalFoot}>
              <button type="button" className={styles.btnSecondary} onClick={() => setDeleteTarget(null)} disabled={submitting}>
                Annulla
              </button>
              <button type="button" className={styles.btnReject} onClick={handleDeleteConfirm} disabled={submitting} autoFocus>
                {submitting ? "Eliminazione…" : "Elimina"}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {formModal ? (
        <div className={styles.modalBackdrop} onClick={closeModal} role="presentation">
          <div className={styles.modal} role="dialog" aria-modal="true" aria-label={formModal.mode === "create" ? "Nuova categoria" : "Modifica categoria"} onClick={(e) => e.stopPropagation()}>
            <div className={styles.modalHead}>
              <h2>{formModal.mode === "create" ? "Nuova categoria" : "Modifica categoria"}</h2>
              <button type="button" className={styles.modalClose} onClick={closeModal} aria-label="Chiudi">×</button>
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
                    maxLength={40}
                    required
                  />
                </label>
                {formError ? <p className={styles.modalError}>{formError}</p> : null}
              </div>
              <div className={styles.modalFoot}>
                <button type="button" className={styles.btnSecondary} onClick={closeModal} disabled={submitting}>
                  Annulla
                </button>
                <button type="submit" className={styles.btnPrimary} disabled={submitting}>
                  {submitting ? "Salvataggio…" : formModal.mode === "create" ? "Crea categoria" : "Salva modifiche"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </section>
  );
}
