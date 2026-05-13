"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import styles from "./account.module.css";

type InitialUser = {
  id: string;
  email: string;
  displayName: string;
  phone: string | null;
  emailVerifiedAt: number | null;
  totpEnabled: boolean;
  createdAt: string | null;
};

function getInitials(name: string): string {
  if (!name) return "?";
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return (parts[0]?.[0] ?? "").toUpperCase() || "?";
  const first = parts[0]?.[0] ?? "";
  const last = parts[parts.length - 1]?.[0] ?? "";
  return (first + last).toUpperCase();
}

export default function ProfileClient({ initialUser }: { initialUser: InitialUser }) {
  const searchParams = useSearchParams();
  const [displayName, setDisplayName] = useState(initialUser.displayName);
  const [phone, setPhone] = useState(initialUser.phone ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  // Cambio email
  const [emailChangeOpen, setEmailChangeOpen] = useState(false);
  const [newEmail, setNewEmail] = useState("");
  const [emailSaving, setEmailSaving] = useState(false);
  const [emailMessage, setEmailMessage] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  // Banner ritorno da cambio email completato
  const [emailChangedBanner, setEmailChangedBanner] = useState(false);
  useEffect(() => {
    if (searchParams.get("email_changed") === "1") setEmailChangedBanner(true);
  }, [searchParams]);

  // Resend email verifica
  const [resendLoading, setResendLoading] = useState(false);
  const [resendSent, setResendSent] = useState(false);

  const initials = getInitials(displayName);
  const dirty =
    displayName.trim() !== initialUser.displayName.trim() ||
    (phone.trim() || null) !== (initialUser.phone || null);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(false);
    if (!displayName.trim()) {
      setError("Il nome non può essere vuoto.");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/me/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          displayName: displayName.trim(),
          phone: phone.trim() || null,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        setError(json?.error?.message ?? json?.error ?? "Errore nel salvataggio");
        return;
      }
      setSuccess(true);
    } catch {
      setError("Errore di connessione");
    } finally {
      setSaving(false);
    }
  }

  async function handleRequestEmailChange(e: React.FormEvent) {
    e.preventDefault();
    setEmailMessage(null);
    if (!newEmail.trim() || newEmail.trim() === initialUser.email) {
      setEmailMessage({ kind: "err", text: "Inserisci un nuovo indirizzo email diverso da quello attuale." });
      return;
    }
    setEmailSaving(true);
    try {
      const res = await fetch("/api/me/email/request-change", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ newEmail: newEmail.trim().toLowerCase() }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        setEmailMessage({ kind: "err", text: json?.error?.message ?? "Errore nella richiesta" });
        return;
      }
      setEmailMessage({
        kind: "ok",
        text: `Ti abbiamo inviato un link di conferma a ${newEmail.trim().toLowerCase()}. Clicca il link per completare il cambio email (scade in 1 ora).`,
      });
      setNewEmail("");
    } catch {
      setEmailMessage({ kind: "err", text: "Errore di connessione" });
    } finally {
      setEmailSaving(false);
    }
  }

  async function handleResendVerify() {
    if (!initialUser.email) return;
    setResendLoading(true);
    try {
      const res = await fetch("/api/auth/email/resend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ email: initialUser.email }),
      });
      const json = await res.json().catch(() => null);
      if (json?.ok) setResendSent(true);
    } finally {
      setResendLoading(false);
    }
  }

  return (
    <>
      {/* Header sezione */}
      <header className={styles.contentHeader}>
        <span className={styles.contentEyebrow}>Profilo</span>
        <h1 className={styles.contentTitle}>Il tuo profilo</h1>
        <p className={styles.contentLead}>
          Gestisci i tuoi dati personali, l&apos;email registrata e lo stato dell&apos;account.
        </p>
      </header>

      {emailChangedBanner && (
        <div role="status" className={styles.fieldOkBox}>
          Email aggiornata correttamente. Le prossime comunicazioni Tavò arriveranno al nuovo indirizzo.
        </div>
      )}

      {/* Profilo summary card con badge cliccabili */}
      <section className={styles.profileSummary} aria-label="Riepilogo profilo">
        <span className={styles.profileAvatar} aria-hidden>
          {initials}
        </span>
        <div className={styles.profileSummaryText}>
          <span className={styles.profileSummaryName}>{displayName || "—"}</span>
          <span className={styles.profileSummaryEmail}>{initialUser.email}</span>
          <div className={styles.profileSummaryBadges}>
            {initialUser.emailVerifiedAt ? (
              <span className={`${styles.profileBadge} ${styles.profileBadgeOk}`}>
                <span className={styles.profileBadgeDot} />
                Email verificata
              </span>
            ) : (
              <button
                type="button"
                className={`${styles.profileBadge} ${styles.profileBadgeWarn} ${styles.profileBadgeAction}`}
                onClick={handleResendVerify}
                disabled={resendLoading || resendSent}
                title="Click per ricevere un nuovo link di verifica"
              >
                <span className={styles.profileBadgeDot} />
                {resendSent ? "Link inviato" : resendLoading ? "Invio…" : "Email da verificare"}
              </button>
            )}
            {initialUser.totpEnabled ? (
              <span className={`${styles.profileBadge} ${styles.profileBadgeOk}`}>
                <span className={styles.profileBadgeDot} />
                2FA attiva
              </span>
            ) : (
              <Link
                href="/app/account/sicurezza"
                className={`${styles.profileBadge} ${styles.profileBadgeAction}`}
              >
                <span className={styles.profileBadgeDot} />
                Attiva 2FA →
              </Link>
            )}
          </div>
        </div>
      </section>

      {/* Form informazioni personali */}
      <form className={styles.card} onSubmit={handleSave} noValidate>
        <div className={styles.cardHead}>
          <div>
            <h2 className={styles.cardTitle}>Informazioni personali</h2>
            <p className={styles.cardDesc}>I dati sono visibili a te e al team dei locali a cui sei collegato.</p>
          </div>
        </div>

        <div className={styles.fieldRow}>
          <div className={styles.field}>
            <label htmlFor="displayName" className={styles.label}>
              Nome visualizzato
            </label>
            <input
              id="displayName"
              type="text"
              autoComplete="name"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className={styles.input}
              maxLength={80}
              required
            />
          </div>
          <div className={styles.field}>
            <label htmlFor="phone" className={styles.label}>
              Telefono <span style={{ color: "var(--muted)", fontWeight: 400 }}>(facoltativo)</span>
            </label>
            <input
              id="phone"
              type="tel"
              autoComplete="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className={styles.input}
              maxLength={40}
              placeholder="+39 …"
            />
          </div>
        </div>

        {error && <div role="alert" className={styles.fieldErrorBox}>{error}</div>}
        {success && (
          <div role="status" className={styles.fieldOkBox}>
            Profilo aggiornato.
          </div>
        )}

        <div className={styles.actionsRow}>
          <button type="submit" className={styles.btnPrimary} disabled={saving || !dirty}>
            {saving ? "Salvataggio…" : "Salva modifiche"}
          </button>
          {dirty && !saving && (
            <button
              type="button"
              className={styles.btnSecondary}
              onClick={() => {
                setDisplayName(initialUser.displayName);
                setPhone(initialUser.phone ?? "");
                setError(null);
                setSuccess(false);
              }}
            >
              Annulla
            </button>
          )}
        </div>
      </form>

      {/* Cambio email */}
      <section className={styles.card}>
        <div className={styles.cardHead}>
          <div>
            <h2 className={styles.cardTitle}>Indirizzo email</h2>
            <p className={styles.cardDesc}>
              L&apos;email attuale è <strong style={{ color: "var(--text)" }}>{initialUser.email}</strong>.
              Per cambiarla riceverai un link di conferma al nuovo indirizzo.
            </p>
          </div>
        </div>

        {!emailChangeOpen ? (
          <div className={styles.actionsRow}>
            <button
              type="button"
              className={styles.btnSecondary}
              onClick={() => {
                setEmailChangeOpen(true);
                setEmailMessage(null);
              }}
            >
              Cambia email
            </button>
          </div>
        ) : (
          <form onSubmit={handleRequestEmailChange} noValidate style={{ display: "flex", flexDirection: "column", gap: "var(--space-3)" }}>
            <div className={styles.field}>
              <label htmlFor="newEmail" className={styles.label}>
                Nuova email
              </label>
              <input
                id="newEmail"
                type="email"
                autoComplete="off"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                className={styles.input}
                placeholder="nuova@example.com"
                required
              />
              <span className={styles.fieldHint}>
                Il link di verifica arriva al nuovo indirizzo. La modifica diventa effettiva solo dopo la conferma.
              </span>
            </div>
            {emailMessage && (
              <div
                role={emailMessage.kind === "err" ? "alert" : "status"}
                className={emailMessage.kind === "err" ? styles.fieldErrorBox : styles.fieldOkBox}
              >
                {emailMessage.text}
              </div>
            )}
            <div className={styles.actionsRow}>
              <button type="submit" className={styles.btnPrimary} disabled={emailSaving || !newEmail.trim()}>
                {emailSaving ? "Invio…" : "Invia link di conferma"}
              </button>
              <button
                type="button"
                className={styles.btnSecondary}
                onClick={() => {
                  setEmailChangeOpen(false);
                  setNewEmail("");
                  setEmailMessage(null);
                }}
              >
                Annulla
              </button>
            </div>
          </form>
        )}
      </section>
    </>
  );
}
