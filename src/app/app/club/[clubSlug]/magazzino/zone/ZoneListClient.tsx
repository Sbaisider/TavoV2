"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import styles from "@/modules/club/ui/club.module.css";
import type { WarehouseZone } from "@/db/schema";

type LocationLite = { id: string; name: string };

type Props = {
  clubSlug: string;
  canEdit: boolean;
  initialZones: WarehouseZone[];
  locations: LocationLite[];
  noLocationAvailable: boolean;
};

type FormModal =
  | { mode: "create" }
  | { mode: "edit"; zone: WarehouseZone };

type FormState = {
  locationId: string;
  name: string;
  activeForOrders: boolean;
  sortOrder: string;
};

export function ZoneListClient({
  clubSlug,
  canEdit,
  initialZones,
  locations,
  noLocationAvailable,
}: Props) {
  const [zones, setZones] = useState<WarehouseZone[]>(initialZones);
  const [formModal, setFormModal] = useState<FormModal | null>(null);
  const [form, setForm] = useState<FormState>({
    locationId: locations[0]?.id ?? "",
    name: "",
    activeForOrders: true,
    sortOrder: "0",
  });
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<WarehouseZone | null>(null);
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

  const refetch = useCallback(async () => {
    const res = await fetch(`/api/club/${clubSlug}/warehouse-zones`, {
      credentials: "include",
      cache: "no-store",
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.ok && Array.isArray(json.data)) {
      setZones(json.data as WarehouseZone[]);
    }
  }, [clubSlug]);

  function openCreate() {
    setForm({
      locationId: locations[0]?.id ?? "",
      name: "",
      activeForOrders: true,
      sortOrder: "0",
    });
    setFormError(null);
    setFormModal({ mode: "create" });
  }

  function openEdit(z: WarehouseZone) {
    setForm({
      locationId: z.locationId,
      name: z.name,
      activeForOrders: z.activeForOrders,
      sortOrder: String(z.sortOrder),
    });
    setFormError(null);
    setFormModal({ mode: "edit", zone: z });
  }

  function closeModal() {
    setFormModal(null);
    setFormError(null);
  }

  async function handleDeleteConfirm() {
    if (!deleteTarget) return;
    setDeleteError(null);
    setSubmitting(true);
    try {
      const res = await fetch(
        `/api/club/${clubSlug}/warehouse-zones/${deleteTarget.id}`,
        { method: "DELETE", credentials: "include" }
      );
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        const baseMsg = typeof json?.error?.message === "string" ? json.error.message : null;
        const msg = baseMsg ?? "Errore durante l'eliminazione";
        setDeleteError(msg);
        return;
      }
      await refetch();
      setDeleteTarget(null);
    } finally {
      setSubmitting(false);
    }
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
    if (trimmedName.length > 50) {
      setFormError("Il nome non può superare 50 caratteri");
      return;
    }
    const sortOrderNum = Number.parseInt(form.sortOrder, 10);
    if (!Number.isFinite(sortOrderNum)) {
      setFormError("Ordine deve essere un numero intero");
      return;
    }
    if (formModal.mode === "create" && !form.locationId) {
      setFormError("Scegli una sede");
      return;
    }

    setSubmitting(true);
    try {
      const isCreate = formModal.mode === "create";
      const url = isCreate
        ? `/api/club/${clubSlug}/warehouse-zones`
        : `/api/club/${clubSlug}/warehouse-zones/${formModal.zone.id}`;
      const payload = isCreate
        ? {
            locationId: form.locationId,
            name: trimmedName,
            activeForOrders: form.activeForOrders,
            sortOrder: sortOrderNum,
          }
        : {
            name: trimmedName,
            activeForOrders: form.activeForOrders,
            sortOrder: sortOrderNum,
          };
      const res = await fetch(url, {
        method: isCreate ? "POST" : "PATCH",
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

  const locationById = new Map(locations.map((l) => [l.id, l.name]));

  if (noLocationAvailable) {
    return (
      <div className={styles.emptyState}>
        <p>Devi prima creare una sede del club per usare il Magazzino.</p>
        <Link href={`/app/club/${clubSlug}/sedi`} className={styles.btnPrimary}>
          Vai alle Sedi
        </Link>
      </div>
    );
  }

  return (
    <section>
      <header className={styles.catalogoHeader}>
        <div className={styles.catalogoActions}>
          {canEdit ? (
            <button type="button" className={styles.btnPrimary} onClick={openCreate}>
              + Nuova zona
            </button>
          ) : null}
        </div>
      </header>

      {zones.length === 0 ? (
        <div className={styles.emptyState}>
          <p>Nessuna zona configurata.</p>
        </div>
      ) : (
        <div className={styles.tableWrap}>
          <table className={styles.dataTable}>
            <thead>
              <tr>
                <th>Nome</th>
                <th>Vendita serata</th>
                {canEdit ? <th aria-label="Azioni" /> : null}
              </tr>
            </thead>
            <tbody>
              {zones.map((z) => (
                <tr key={z.id}>
                  <td>
                    <Link
                      href={`/app/club/${clubSlug}/magazzino/zone/${z.id}`}
                      className={styles.cellLink}
                    >
                      {z.name}
                    </Link>
                  </td>
                  <td>
                    {z.activeForOrders ? (
                      <span className={styles.badgeActive}>Attiva</span>
                    ) : (
                      <span className={styles.badgeArchived}>Non attiva</span>
                    )}
                  </td>
                  {canEdit ? (
                    <td className={styles.tdActions}>
                      <Link
                        href={`/app/club/${clubSlug}/magazzino/zone/${z.id}`}
                        className={styles.btnSecondary}
                      >
                        Apri
                      </Link>
                      <button type="button" className={styles.btnSecondary} onClick={() => openEdit(z)}>
                        Modifica
                      </button>
                      <button
                        type="button"
                        className={styles.btnGhostDanger}
                        onClick={() => {
                          setDeleteError(null);
                          setDeleteTarget(z);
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

      {/* Modale conferma eliminazione zona */}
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
            aria-label="Conferma eliminazione zona"
            onClick={(e) => e.stopPropagation()}
          >
            <div className={styles.modalHead}>
              <h2>Elimina zona</h2>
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

      {/* Modale crea/modifica zona */}
      {formModal ? (
        <div className={styles.modalBackdrop} onClick={closeModal} role="presentation">
          <div
            className={styles.modal}
            role="dialog"
            aria-modal="true"
            aria-label={formModal.mode === "create" ? "Nuova zona" : "Modifica zona"}
            onClick={(e) => e.stopPropagation()}
          >
            <div className={styles.modalHead}>
              <h2>{formModal.mode === "create" ? "Nuova zona" : "Modifica zona"}</h2>
              <button type="button" className={styles.modalClose} onClick={closeModal} aria-label="Chiudi">
                ×
              </button>
            </div>
            <form onSubmit={handleSubmit}>
              <div className={styles.modalBody}>
                {/* Sede: mostrata solo se il club ha più di una sede.
                    Con una sola sede viene auto-selezionata in stato form senza UI. */}
                {formModal.mode === "create" && locations.length > 1 ? (
                  <label className={styles.modalField}>
                    <span className={styles.modalFieldLabel}>Sede</span>
                    <select
                      className={styles.modalFieldSelect}
                      value={form.locationId}
                      onChange={(e) => setForm((f) => ({ ...f, locationId: e.target.value }))}
                      required
                    >
                      {locations.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.name}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}

                <label className={styles.modalField}>
                  <span className={styles.modalFieldLabel}>Nome zona</span>
                  <input
                    type="text"
                    className={styles.modalFieldInput}
                    value={form.name}
                    onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                    autoFocus
                    maxLength={50}
                    required
                  />
                </label>

                <label className={styles.modalField}>
                  <span className={styles.modalFieldLabel}>Vendita in serata</span>
                  <button
                    type="button"
                    className={`${styles.toggleBtn} ${form.activeForOrders ? styles.toggleBtnActive : ""}`}
                    aria-pressed={form.activeForOrders}
                    onClick={() => setForm((f) => ({ ...f, activeForOrders: !f.activeForOrders }))}
                  >
                    {form.activeForOrders ? "Attiva" : "Non attiva"}
                  </button>
                </label>

                <label className={styles.modalField}>
                  <span className={styles.modalFieldLabel}>Posizione in lista</span>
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
                  {submitting ? "Salvataggio…" : formModal.mode === "create" ? "Crea zona" : "Salva modifiche"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </section>
  );
}
