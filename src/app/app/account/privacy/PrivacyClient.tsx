"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import styles from "../account.module.css";

type AuditEntry = {
  action: string;
  entityType: string;
  entityId: string | null;
  createdAt: string;
};

const ACTION_LABELS: Record<string, string> = {
  "auth.login": "Accesso effettuato",
  "auth.logout": "Disconnessione",
  "auth.password_changed": "Password modificata",
  "auth.email_changed": "Email modificata",
  "auth.email_change_requested": "Richiesta cambio email",
  "auth.2fa_enabled": "2FA attivata",
  "auth.2fa_disabled": "2FA disattivata",
  "auth.recovery_codes_regenerated": "Codici di backup rigenerati",
  "auth.oauth_linked": "Provider OAuth collegato",
  "auth.oauth_unlinked": "Provider OAuth scollegato",
  "auth.profile_updated": "Profilo aggiornato",
  "auth.account_exported": "Dati esportati",
  "auth.account_deleted": "Account eliminato",
};

function formatAuditAction(action: string): string {
  return ACTION_LABELS[action] ?? action;
}

function formatAuditDate(iso: string): string {
  try {
    return new Date(iso).toLocaleString("it-IT", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

export default function PrivacyClient({ isOauthOnly }: { isOauthOnly: boolean }) {
  const router = useRouter();

  /* ---------------- Audit log personale ---------------- */
  const [auditEntries, setAuditEntries] = useState<AuditEntry[]>([]);
  const [auditLoading, setAuditLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/me/audit-log?limit=50", { credentials: "include" })
      .then((r) => r.json())
      .then((j) => {
        if (cancelled) return;
        if (j?.ok && Array.isArray(j.data?.entries)) setAuditEntries(j.data.entries);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setAuditLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  /* ---------------- Export ---------------- */
  function handleExport() {
    // Trigger download via window.location: il browser scarica direttamente.
    window.location.href = "/api/me/export";
  }

  /* ---------------- Delete account ---------------- */
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmText, setConfirmText] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleDelete() {
    setError(null);
    if (confirmText.trim().toUpperCase() !== "ELIMINA") {
      setError("Scrivi ELIMINA per confermare.");
      return;
    }
    setDeleting(true);
    try {
      const res = await fetch("/api/me/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ password: isOauthOnly ? undefined : password }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        setError(json?.error?.message ?? "Errore nell'eliminazione");
        return;
      }
      // Logout + redirect home
      router.push("/");
      router.refresh();
    } catch {
      setError("Errore di connessione");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <>
      <header className={styles.contentHeader}>
        <span className={styles.contentEyebrow}>Privacy e dati</span>
        <h1 className={styles.contentTitle}>Privacy e gestione dei tuoi dati</h1>
        <p className={styles.contentLead}>
          Esporta i tuoi dati in formato JSON o elimina l&apos;account in modo definitivo.
          L&apos;eliminazione disabilita il tuo accesso e nasconde i dati personali; per richieste GDPR scrivi a info@tavoclub.it.
        </p>
      </header>

      {/* Export */}
      <section className={styles.card}>
        <div className={styles.cardHead}>
          <div>
            <h2 className={styles.cardTitle}>Esporta i tuoi dati</h2>
            <p className={styles.cardDesc}>
              Scarica un file JSON con il tuo profilo, le memberships e i provider OAuth collegati.
              Non include la password (che non è leggibile né da te né da noi).
            </p>
          </div>
        </div>
        <div className={styles.actionsRow}>
          <button type="button" className={styles.btnSecondary} onClick={handleExport}>
            Scarica i miei dati (.json)
          </button>
        </div>
      </section>

      {/* Audit log personale */}
      <section className={styles.card}>
        <div className={styles.cardHead}>
          <div>
            <h2 className={styles.cardTitle}>Le tue ultime azioni</h2>
            <p className={styles.cardDesc}>
              Storico delle ultime 50 azioni eseguite con il tuo account (modifiche profilo, sicurezza, OAuth, accessi).
              Trasparente per GDPR e utile per debug.
            </p>
          </div>
        </div>

        {auditLoading ? (
          <p className={styles.fieldHint}>Caricamento…</p>
        ) : auditEntries.length === 0 ? (
          <p className={styles.fieldHint}>
            Nessuna azione registrata. Lo storico inizia da ora — modifiche al profilo e accessi compariranno qui.
          </p>
        ) : (
          <div className={styles.auditList}>
            {auditEntries.map((e, i) => (
              <div key={`${e.createdAt}-${i}`} className={styles.auditRow}>
                <span className={styles.auditAction}>{formatAuditAction(e.action)}</span>
                <span className={styles.auditMeta}>{formatAuditDate(e.createdAt)}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Danger zone */}
      <section className={`${styles.card} ${styles.dangerCard}`}>
        <div className={styles.cardHead}>
          <div>
            <h2 className={styles.cardTitle}>Elimina account</h2>
            <p className={styles.cardDesc}>
              Disabilita l&apos;account in modo permanente. Non potrai più accedere e i tuoi dati personali saranno
              nascosti. Le righe storiche (ordini, membership) restano per integrità contabile e di audit.
              Per cancellazione hard contattaci.
            </p>
          </div>
        </div>

        {!confirmOpen ? (
          <div className={styles.actionsRow}>
            <button type="button" className={styles.btnDanger} onClick={() => setConfirmOpen(true)}>
              Voglio eliminare il mio account
            </button>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-3)" }}>
            {!isOauthOnly && (
              <div className={styles.field}>
                <label htmlFor="confirmPwd" className={styles.label}>
                  Conferma con la tua password
                </label>
                <input
                  id="confirmPwd"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className={styles.input}
                  required
                />
              </div>
            )}
            <div className={styles.field}>
              <label htmlFor="confirmText" className={styles.label}>
                Scrivi <strong style={{ color: "var(--text)" }}>ELIMINA</strong> per confermare
              </label>
              <input
                id="confirmText"
                type="text"
                value={confirmText}
                onChange={(e) => setConfirmText(e.target.value)}
                className={styles.input}
                placeholder="ELIMINA"
                autoComplete="off"
              />
            </div>
            {error && <div role="alert" className={styles.fieldErrorBox}>{error}</div>}
            <div className={styles.actionsRow}>
              <button
                type="button"
                className={styles.btnDanger}
                onClick={handleDelete}
                disabled={deleting || (!isOauthOnly && !password) || confirmText.trim().toUpperCase() !== "ELIMINA"}
              >
                {deleting ? "Eliminazione…" : "Elimina definitivamente"}
              </button>
              <button
                type="button"
                className={styles.btnSecondary}
                onClick={() => {
                  setConfirmOpen(false);
                  setPassword("");
                  setConfirmText("");
                  setError(null);
                }}
              >
                Annulla
              </button>
            </div>
          </div>
        )}
      </section>
    </>
  );
}
