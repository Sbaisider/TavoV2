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

type TemplateRow = { id: string; name: string; status: string };

export function FloorplanRequestsListClient() {
  const [requests, setRequests] = useState<RequestRow[]>([]);
  const [templates, setTemplates] = useState<TemplateRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [reviewStatus, setReviewStatus] = useState<"APPROVED" | "REJECTED" | "">("");
  const [reviewNote, setReviewNote] = useState("");
  const [assignTemplateId, setAssignTemplateId] = useState("");
  const [reviewError, setReviewError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      fetch("/api/admin/floorplan-requests", { credentials: "same-origin" }).then((r) => r.json()),
      fetch("/api/admin/floorplan-templates", { credentials: "same-origin" }).then((r) => r.json()),
    ]).then(([reqRes, tplRes]) => {
      if (reqRes?.ok && Array.isArray(reqRes.data)) setRequests(reqRes.data);
      if (tplRes?.ok && Array.isArray(tplRes.data)) setTemplates(tplRes.data);
    }).finally(() => setLoading(false));
  }, []);

  async function submitReview() {
    if (!reviewingId || !reviewStatus) return;
    setReviewError(null);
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
        setRequests((prev) =>
          prev.map((r) => (r.id === reviewingId ? { ...r, ...data.data } : r))
        );
        setReviewingId(null);
        setReviewStatus("");
        setReviewNote("");
        setAssignTemplateId("");
      } else {
        setReviewError(data?.error?.message ?? data?.error ?? "Errore");
      }
    } finally {}
  }

  if (loading) return <p className={styles.pageDesc}>Caricamento…</p>;

  return (
    <div className={styles.sectionStack}>
      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>Club (tenant)</th>
              <th>Sede</th>
              <th>Note richiedente</th>
              <th>Stato</th>
              <th>Data</th>
              <th>Azioni</th>
            </tr>
          </thead>
          <tbody>
            {requests.length === 0 ? (
              <tr>
                <td colSpan={6} className={styles.emptyState}>
                  Nessuna richiesta piantina.
                </td>
              </tr>
            ) : (
              requests.map((r) => (
                <tr key={r.id}>
                  <td>{r.tenantName ?? r.tenantId}</td>
                  <td>{r.locationId ?? "—"}</td>
                  <td>{r.noteFromUser ?? "—"}</td>
                  <td>{r.status}</td>
                  <td>{new Date(r.createdAt).toLocaleDateString()}</td>
                  <td>
                    {r.status === "PENDING" && (
                      <button
                        type="button"
                        className="btn small"
                        onClick={() => {
                          setReviewingId(r.id);
                          setReviewStatus("");
                          setReviewNote("");
                          setAssignTemplateId("");
                          setReviewError(null);
                        }}
                      >
                        Esamina
                      </button>
                    )}
                    {r.status !== "PENDING" && r.createdFloorplanId && (
                      <span style={{ fontSize: 12, color: "var(--muted)" }}>Piantina creata</span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {reviewingId && (
        <div className={styles.dashboardCard} style={{ maxWidth: "28rem", marginTop: "var(--space-6)" }}>
          <h3 style={{ marginTop: 0 }}>Esamina richiesta</h3>
          <div className={styles.field} style={{ marginTop: "var(--space-3)" }}>
            <label className={styles.fieldLabel}>Esito</label>
            <select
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
            <div className={styles.field} style={{ marginTop: "var(--space-3)" }}>
              <label className={styles.fieldLabel}>Assegna template (opzionale)</label>
              <select
                className={styles.fieldInput}
                value={assignTemplateId}
                onChange={(e) => setAssignTemplateId(e.target.value)}
              >
                <option value="">Nessuno</option>
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </select>
              <span style={{ fontSize: 12, color: "var(--muted)" }}>Se selezioni un template, verrà creata una piantina derivata per il club.</span>
            </div>
          )}
          <div className={styles.field} style={{ marginTop: "var(--space-3)" }}>
            <label className={styles.fieldLabel}>Note (per il club)</label>
            <textarea
              className={styles.fieldInput}
              value={reviewNote}
              onChange={(e) => setReviewNote(e.target.value)}
              rows={2}
            />
          </div>
          {reviewError && <p style={{ color: "var(--error, #f87171)", fontSize: 14 }}>{reviewError}</p>}
          <div style={{ display: "flex", gap: "var(--space-3)", marginTop: "var(--space-4)" }}>
            <button type="button" className="btn primary" onClick={submitReview} disabled={!reviewStatus}>
              Invia
            </button>
            <button type="button" className="btn small" onClick={() => { setReviewingId(null); setReviewError(null); }}>
              Annulla
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
