"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import styles from "../admin.module.css";

export type AffiliationRequest = {
  id: string;
  clubName: string | null;
  city: string | null;
  address: string | null;
  instagram: string | null;
  contactPhone: string | null;
  noteFromUser: string | null;
  createdAt: string;
  requestedByEmail?: string | null;
};

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleDateString("it-IT", {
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

function IconInfo() {
  // "i" di info — gambetta come <rect> filled per leggibilità a qualsiasi scala.
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="12" cy="12" r="9.5" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="12" cy="8" r="1.25" fill="currentColor" />
      <rect x="11" y="10.75" width="2" height="6.75" rx="1" fill="currentColor" />
    </svg>
  );
}

function IconCheck() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M5 12.5l4.5 4.5L19 7.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function IconX() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export function AffiliationRow({ req }: { req: AffiliationRequest }) {
  const router = useRouter();
  const [loading, setLoading] = useState<"approve" | "reject" | null>(null);
  const [open, setOpen] = useState(false);

  async function handleApprove() {
    setLoading("approve");
    try {
      const res = await fetch(`/api/admin/affiliations/${req.id}/approve`, {
        method: "POST",
        credentials: "include",
      });
      if (res.ok) router.refresh();
    } finally {
      setLoading(null);
    }
  }

  async function handleReject() {
    setLoading("reject");
    try {
      const res = await fetch(`/api/admin/affiliations/${req.id}/reject`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
        credentials: "include",
      });
      if (res.ok) router.refresh();
    } finally {
      setLoading(null);
    }
  }

  // ESC per chiudere il modale
  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  // Lock scroll body quando modale aperto
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  return (
    <>
      <tr>
        <td className={styles.tdStrong}>{req.clubName ?? "—"}</td>
        <td>{req.city ?? "—"}</td>
        <td className={styles.tdMono}>{req.requestedByEmail ?? "—"}</td>
        <td className={styles.tdMuted}>{formatDate(req.createdAt)}</td>
        <td>
          <div className={styles.rowActions}>
            <button
              type="button"
              className={`${styles.btnGhost} ${styles.btnIconOnly}`}
              onClick={() => setOpen(true)}
              aria-label={`Più info su ${req.clubName ?? "richiesta"}`}
              title="Più info"
            >
              <IconInfo />
            </button>
            <button
              type="button"
              className={styles.btnApprove}
              onClick={handleApprove}
              disabled={loading !== null}
            >
              <IconCheck />
              <span>{loading === "approve" ? "…" : "Approva"}</span>
            </button>
            <button
              type="button"
              className={styles.btnReject}
              onClick={handleReject}
              disabled={loading !== null}
            >
              <IconX />
              <span>{loading === "reject" ? "…" : "Rifiuta"}</span>
            </button>
          </div>
        </td>
      </tr>

      {open && (
        <DetailsModal req={req} onClose={() => setOpen(false)} onApprove={handleApprove} onReject={handleReject} loading={loading} />
      )}
    </>
  );
}

function DetailsModal({
  req,
  onClose,
  onApprove,
  onReject,
  loading,
}: {
  req: AffiliationRequest;
  onClose: () => void;
  onApprove: () => void;
  onReject: () => void;
  loading: "approve" | "reject" | null;
}) {
  return (
    <div className={styles.modalBackdrop} onClick={onClose} role="presentation">
      <div
        className={styles.modal}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`mod-title-${req.id}`}
      >
        <div className={styles.modalHead}>
          <div>
            <h3 id={`mod-title-${req.id}`} className={styles.modalTitle}>
              {req.clubName ?? "Richiesta affiliazione"}
            </h3>
            <p className={styles.modalSub}>Richiesta di affiliazione</p>
          </div>
          <button type="button" className={styles.modalClose} onClick={onClose} aria-label="Chiudi">
            <IconX />
          </button>
        </div>

        <div className={styles.modalBody}>
          <DetailRow label="Locale" value={req.clubName} />
          <DetailRow label="Città" value={req.city} />
          <DetailRow label="Indirizzo" value={req.address} />
          <DetailRow label="Instagram" value={req.instagram} />
          <DetailRow label="Telefono" value={req.contactPhone} />
          <DetailRow label="Email richiedente" value={req.requestedByEmail} mono />
          <DetailRow label="Data richiesta" value={formatDate(req.createdAt)} />

          <div className={styles.detailMessage}>
            <div className={styles.detailMessageLabel}>Messaggio del richiedente</div>
            <div className={styles.detailMessageBody}>
              {req.noteFromUser?.trim() ? req.noteFromUser : <span className={styles.detailMessageEmpty}>Nessun messaggio</span>}
            </div>
          </div>
        </div>

        <div className={styles.modalFoot}>
          <button type="button" className={styles.btnGhost} onClick={onClose}>
            Chiudi
          </button>
          <button
            type="button"
            className={styles.btnReject}
            onClick={onReject}
            disabled={loading !== null}
          >
            <IconX />
            <span>{loading === "reject" ? "…" : "Rifiuta"}</span>
          </button>
          <button
            type="button"
            className={styles.btnApprove}
            onClick={onApprove}
            disabled={loading !== null}
          >
            <IconCheck />
            <span>{loading === "approve" ? "…" : "Approva"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

function DetailRow({ label, value, mono = false }: { label: string; value: string | null | undefined; mono?: boolean }) {
  return (
    <div className={styles.detailRow}>
      <div className={styles.detailLabel}>{label}</div>
      <div className={`${styles.detailValue}${mono ? " " + styles.detailValueMono : ""}`}>
        {value?.trim() ? value : <span className={styles.detailValueEmpty}>—</span>}
      </div>
    </div>
  );
}
