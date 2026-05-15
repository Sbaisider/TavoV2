"use client";

import { useState, useEffect } from "react";
import styles from "../admin.module.css";

type RequestRow = {
  id: string;
  tenantId: string;
  tenantName: string | null;
  requestedByUserId: string;
  locationId: string | null;
  noteFromUser: string | null;
  status: string;
  reviewedAt: string | null;
  noteFromAdmin: string | null;
  assignedTemplateId: string | null;
  createdFloorplanId: string | null;
  createdAt: string;
};

type TemplateRow = { id: string; name: string };

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString("it-IT", { day: "2-digit", month: "2-digit", year: "numeric" });
  } catch {
    return iso;
  }
}

function statusLabel(s: string): string {
  if (s === "PENDING") return "In attesa";
  if (s === "APPROVED") return "Approvata";
  if (s === "REJECTED") return "Rifiutata";
  return s;
}

export function FloorplanRequestsListClient() {
  const [requests, setRequests] = useState<RequestRow[]>([]);
  const [templates, setTemplates] = useState<TemplateRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [reviewStatus, setReviewStatus] = useState<"APPROVED" | "REJECTED" | "">("");
  const [reviewNote, setReviewNote] = useState("");
  const [assignTemplateId, setAssignTemplateId] = useState("");
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    Promise.all([
      fetch("/api/admin/floorplan-requests", { credentials: "same-origin" }).then((r) => r.json()),
      // Carica le piantine create (global layouts), non i vecchi template
      fetch("/api/admin/global-floorplan-layouts", { credentials: "same-origin" }).then((r) => r.json()),
    ])
      .then(([reqRes, layoutsRes]) => {
        if (reqRes?.ok && Array.isArray(reqRes.data)) setRequests(reqRes.data);
        if (layoutsRes?.ok && Array.isArray(layoutsRes.data)) {
          setTemplates(layoutsRes.data.map((l: { id: string; name: string }) => ({ id: l.id, name: l.name })));
        }
      })
      .finally(() => setLoading(false));
  }, []);

  // ESC + lock scroll quando modale aperto
  useEffect(() => {
    if (!reviewingId) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") closeModal();
    }
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reviewingId]);

  function openReview(id: string) {
    setReviewingId(id);
    setReviewStatus("");
    setReviewNote("");
    setAssignTemplateId("");
    setReviewError(null);
  }

  function closeModal() {
    setReviewingId(null);
    setReviewError(null);
  }

  async function submitReview() {
    if (!reviewingId || !reviewStatus) return;
    setReviewError(null);
    setSubmitting(true);
    try {
      const res = await fetch(`/api/admin/floorplan-requests/${reviewingId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: reviewStatus,
          noteFromAdmin: reviewNote || null,
          assignedTemplateId: reviewStatus === "APPROVED" && assignTemplateId ? assignTemplateId : null,
        }),
        credentials: "same-origin",
      });
      const data = await res.json();
      if (data?.ok) {
        setRequests((prev) => prev.map((r) => (r.id === reviewingId ? { ...r, ...data.data } : r)));
        closeModal();
      } else {
        setReviewError(data?.error?.message ?? data?.error ?? "Errore");
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) return <p className={styles.pageDesc}>Caricamento…</p>;

  const reviewingRow = reviewingId ? requests.find((r) => r.id === reviewingId) : null;

  return (
    <>
      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>Club</th>
              <th>Note richiedente</th>
              <th>Stato</th>
              <th>Data</th>
              <th className={styles.thActions}>Azioni</th>
            </tr>
          </thead>
          <tbody>
            {requests.length === 0 ? (
              <tr>
                <td colSpan={5} className={styles.emptyState}>
                  Nessuna richiesta piantina.
                </td>
              </tr>
            ) : (
              requests.map((r) => (
                <tr key={r.id}>
                  <td className={styles.tdStrong}>{r.tenantName ?? r.tenantId}</td>
                  <td className={styles.tdMuted}>{r.noteFromUser ?? "—"}</td>
                  <td>{statusLabel(r.status)}</td>
                  <td className={styles.tdMuted}>{formatDate(r.createdAt)}</td>
                  <td>
                    <div className={styles.rowActions}>
                      {r.status === "PENDING" ? (
                        <button
                          type="button"
                          className={styles.btnGhost}
                          onClick={() => openReview(r.id)}
                        >
                          Esamina
                        </button>
                      ) : r.createdFloorplanId ? (
                        <span style={{ fontSize: 12, color: "var(--muted)" }}>Piantina creata</span>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {reviewingId && reviewingRow ? (
        <div className={styles.modalBackdrop} onClick={closeModal} role="presentation">
          <div
            className={styles.modal}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="review-req-title"
          >
            <div className={styles.modalHead}>
              <div>
                <h3 id="review-req-title" className={styles.modalTitle}>
                  Esamina richiesta
                </h3>
                <p className={styles.modalSub}>{reviewingRow.tenantName ?? reviewingRow.tenantId}</p>
              </div>
              <button type="button" className={styles.modalClose} onClick={closeModal} aria-label="Chiudi">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden>
                  <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                </svg>
              </button>
            </div>

            <div className={styles.modalBody}>
              <div className={styles.detailRow}>
                <div className={styles.detailLabel}>Note del richiedente</div>
                <div className={styles.detailValue}>
                  {reviewingRow.noteFromUser?.trim() ? (
                    reviewingRow.noteFromUser
                  ) : (
                    <span className={styles.detailValueEmpty}>—</span>
                  )}
                </div>
              </div>
              <div className={styles.detailRow}>
                <div className={styles.detailLabel}>Data</div>
                <div className={styles.detailValue}>{formatDate(reviewingRow.createdAt)}</div>
              </div>

              <div className={styles.field} style={{ marginTop: "var(--space-3)" }}>
                <label className={styles.fieldLabel} htmlFor="review-status">
                  Esito
                </label>
                <select
                  id="review-status"
                  className={styles.fieldInput}
                  value={reviewStatus}
                  onChange={(e) => setReviewStatus(e.target.value as "APPROVED" | "REJECTED" | "")}
                >
                  <option value="">Seleziona…</option>
                  <option value="APPROVED">Approva</option>
                  <option value="REJECTED">Rifiuta</option>
                </select>
              </div>

              {reviewStatus === "APPROVED" && (
                <div className={styles.field}>
                  <label className={styles.fieldLabel} htmlFor="review-template">
                    Piantina da assegnare (opzionale)
                  </label>
                  <select
                    id="review-template"
                    className={styles.fieldInput}
                    value={assignTemplateId}
                    onChange={(e) => setAssignTemplateId(e.target.value)}
                  >
                    <option value="">Nessuna</option>
                    {templates.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className={styles.field}>
                <label className={styles.fieldLabel} htmlFor="review-note">
                  Note per il club
                </label>
                <textarea
                  id="review-note"
                  className={styles.fieldInput}
                  value={reviewNote}
                  onChange={(e) => setReviewNote(e.target.value)}
                  rows={3}
                />
              </div>

              {reviewError ? (
                <p style={{ color: "#f8b4b4", fontSize: 13, margin: 0 }}>{reviewError}</p>
              ) : null}
            </div>

            <div className={styles.modalFoot}>
              <button type="button" className={styles.btnGhost} onClick={closeModal} disabled={submitting}>
                Annulla
              </button>
              <button
                type="button"
                className={reviewStatus === "REJECTED" ? styles.btnReject : styles.btnApprove}
                onClick={submitReview}
                disabled={!reviewStatus || submitting}
              >
                {submitting ? "…" : reviewStatus === "REJECTED" ? "Rifiuta" : "Approva"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
