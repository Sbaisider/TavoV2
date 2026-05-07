"use client";

import { useState } from "react";
import Link from "next/link";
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
  const [displayName, setDisplayName] = useState(initialUser.displayName);
  const [phone, setPhone] = useState(initialUser.phone ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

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

  return (
    <>
      {/* Profilo summary card */}
      <header className={styles.contentHeader}>
        <span className={styles.contentEyebrow}>Profilo</span>
        <h1 className={styles.contentTitle}>Il tuo profilo</h1>
        <p className={styles.contentLead}>
          Gestisci i tuoi dati personali, l&apos;email registrata e l&apos;avatar che gli altri vedono nei locali a cui sei collegato.
        </p>
      </header>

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
              <span className={`${styles.profileBadge} ${styles.profileBadgeWarn}`}>
                <span className={styles.profileBadgeDot} />
                Email da verificare
              </span>
            )}
            {initialUser.totpEnabled ? (
              <span className={`${styles.profileBadge} ${styles.profileBadgeOk}`}>
                <span className={styles.profileBadgeDot} />
                2FA attiva
              </span>
            ) : (
              <span className={styles.profileBadge}>2FA non attiva</span>
            )}
          </div>
        </div>
      </section>

      {/* Form profilo */}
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

        <div className={styles.field}>
          <label htmlFor="email" className={styles.label}>
            Email
          </label>
          <input
            id="email"
            type="email"
            value={initialUser.email}
            className={styles.input}
            readOnly
          />
          <span className={styles.fieldHint}>
            Per modificare l&apos;email contatta il supporto. La modifica self-service è in roadmap.
          </span>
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

      {/* Accessi rapidi */}
      <div className={styles.shortcutsGrid}>
        <Link href="/app/account/sicurezza" className={styles.shortcutCard}>
          <span className={styles.shortcutIcon} aria-hidden>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
              <path d="M12 22s8-4.35 8-11V5l-8-3-8 3v6c0 6.65 8 11 8 11z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
            </svg>
          </span>
          <span className={styles.shortcutBody}>
            <span className={styles.shortcutLabel}>Sicurezza</span>
            <span className={styles.shortcutDesc}>Cambia password, attiva 2FA, gestisci provider OAuth.</span>
          </span>
        </Link>
        <Link href="/app/account/notifiche" className={styles.shortcutCard}>
          <span className={styles.shortcutIcon} aria-hidden>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
              <path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
          <span className={styles.shortcutBody}>
            <span className={styles.shortcutLabel}>Notifiche</span>
            <span className={styles.shortcutDesc}>Decidi cosa ricevere via email e in app.</span>
          </span>
        </Link>
        <Link href="/app/account/locali" className={styles.shortcutCard}>
          <span className={styles.shortcutIcon} aria-hidden>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
              <path d="M3 21V8l7-3v16M10 21V11l11-3v13" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
            </svg>
          </span>
          <span className={styles.shortcutBody}>
            <span className={styles.shortcutLabel}>Locali e ruoli</span>
            <span className={styles.shortcutDesc}>I tenant a cui sei collegato e il tuo ruolo.</span>
          </span>
        </Link>
        <Link href="/app/account/privacy" className={styles.shortcutCard}>
          <span className={styles.shortcutIcon} aria-hidden>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
              <rect x="4" y="11" width="16" height="10" rx="2" stroke="currentColor" strokeWidth="1.5" />
              <path d="M8 11V7a4 4 0 018 0v4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
          </span>
          <span className={styles.shortcutBody}>
            <span className={styles.shortcutLabel}>Privacy e dati</span>
            <span className={styles.shortcutDesc}>Esporta i tuoi dati o elimina l&apos;account.</span>
          </span>
        </Link>
      </div>
    </>
  );
}
