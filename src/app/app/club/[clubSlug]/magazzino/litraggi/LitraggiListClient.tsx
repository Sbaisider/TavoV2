"use client";

import { useEffect, useState } from "react";
import styles from "@/modules/club/ui/club.module.css";
import type { ProductVolume } from "@/db/schema";
import { showClubToast } from "@/lib/club-toast";

type Props = {
  clubSlug: string;
  canEdit: boolean;
  initialVolumes: ProductVolume[];
};

type FormModal =
  | { mode: "create" }
  | { mode: "edit"; volume: ProductVolume };

export function LitraggiListClient({ clubSlug, canEdit, initialVolumes }: Props) {
  const [volumes, setVolumes] = useState<ProductVolume[]>(initialVolumes);
  const [formModal, setFormModal] = useState<FormModal | null>(null);
  const [form, setForm] = useState<{ label: string }>({ label: "" });
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ProductVolume | null>(null);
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
    setForm({ label: "" });
    setFormError(null);
    setFormModal({ mode: "create" });
  }
  function openEdit(v: ProductVolume) {
    setForm({ label: v.label });
    setFormError(null);
    setFormModal({ mode: "edit", volume: v });
  }
  function closeModal() {
    setFormModal(null);
    setFormError(null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!formModal) return;
    setFormError(null);
    const trimmed = form.label.trim();
    if (!trimmed) {
      setFormError("Il litraggio è obbligatorio");
      return;
    }
    if (trimmed.length > 40) {
      setFormError("Non può superare 40 caratteri");
      return;
    }

    const isCreate = formModal.mode === "create";
    setSubmitting(true);
    try {
      const res = await fetch(
        isCreate
          ? `/api/club/${clubSlug}/product-volumes`
          : `/api/club/${clubSlug}/product-volumes/${formModal.volume.id}`,
        {
          method: isCreate ? "POST" : "PATCH",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ label: trimmed }),
        }
      );
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        const msg = (typeof json?.error?.message === "string" ? json.error.message : null) ?? "Errore";
        setFormError(msg);
        return;
      }
      // Aggiorno lo state locale dalla response (saved) senza refetch.
      const saved = json.data as ProductVolume;
      setVolumes((prev) => {
        if (isCreate) {
          return [...prev, saved].sort((a, b) => a.label.localeCompare(b.label));
        }
        return prev
          .map((v) => (v.id === saved.id ? saved : v))
          .sort((a, b) => a.label.localeCompare(b.label));
      });
      setFormModal(null);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeleteConfirm() {
    if (!deleteTarget) return;
    const target = deleteTarget;
    // Optimistic: chiudo subito il modale e rimuovo dalla lista.
    setDeleteError(null);
    setDeleteTarget(null);
    setVolumes((prev) => prev.filter((v) => v.id !== target.id));

    const res = await fetch(`/api/club/${clubSlug}/product-volumes/${target.id}`, {
      method: "DELETE",
      credentials: "include",
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.ok) {
      // Rollback: re-inserisco + riapro modale con errore (es. "in uso").
      setVolumes((prev) => {
        if (prev.some((v) => v.id === target.id)) return prev;
        return [...prev, target].sort((a, b) => a.label.localeCompare(b.label));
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
              + Nuovo litraggio
            </button>
          ) : null}
        </div>
      </header>

      {volumes.length === 0 ? (
        <div className={styles.emptyState}>
          <p>Nessun litraggio configurato.</p>
        </div>
      ) : (
        <div className={styles.tableWrap}>
          <table className={styles.dataTable}>
            <thead>
              <tr>
                <th>Litraggio</th>
                {canEdit ? <th aria-label="Azioni" /> : null}
              </tr>
            </thead>
            <tbody>
              {volumes.map((v) => (
                <tr key={v.id}>
                  <td>{v.label}</td>
                  {canEdit ? (
                    <td className={styles.tdActions}>
                      <button type="button" className={styles.btnSecondary} onClick={() => openEdit(v)}>
                        Modifica
                      </button>
                      <button
                        type="button"
                        className={styles.btnGhostDanger}
                        onClick={() => {
                          setDeleteError(null);
                          setDeleteTarget(v);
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
          <div className={styles.modal} role="dialog" aria-modal="true" aria-label="Elimina litraggio" onClick={(e) => e.stopPropagation()}>
            <div className={styles.modalHead}>
              <h2>Elimina litraggio</h2>
              <button type="button" className={styles.modalClose} onClick={() => setDeleteTarget(null)} aria-label="Chiudi">×</button>
            </div>
            <div className={styles.modalBody}>
              <p>
                Eliminare <strong>«{deleteTarget.label}»</strong>? L'operazione è definitiva.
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
          <div className={styles.modal} role="dialog" aria-modal="true" aria-label={formModal.mode === "create" ? "Nuovo litraggio" : "Modifica litraggio"} onClick={(e) => e.stopPropagation()}>
            <div className={styles.modalHead}>
              <h2>{formModal.mode === "create" ? "Nuovo litraggio" : "Modifica litraggio"}</h2>
              <button type="button" className={styles.modalClose} onClick={closeModal} aria-label="Chiudi">×</button>
            </div>
            <form onSubmit={handleSubmit}>
              <div className={styles.modalBody}>
                <label className={styles.modalField}>
                  <span className={styles.modalFieldLabel}>Litraggio / formato</span>
                  <input
                    type="text"
                    className={styles.modalFieldInput}
                    placeholder="0,7L · 750ml · 33cl"
                    value={form.label}
                    onChange={(e) => setForm((f) => ({ ...f, label: e.target.value }))}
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
                  {submitting ? "Salvataggio…" : formModal.mode === "create" ? "Crea litraggio" : "Salva modifiche"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </section>
  );
}
