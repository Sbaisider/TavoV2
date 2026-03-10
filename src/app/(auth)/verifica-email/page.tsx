"use client";

import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import styles from "../auth.module.css";

/** Resend is only triggered by the "Reinvia email" button click, not on mount. */
export default function VerificaEmailPage() {
  const searchParams = useSearchParams();
  const emailParam = searchParams.get("email");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [emailOverride, setEmailOverride] = useState("");
  const email = emailParam ?? emailOverride;

  async function handleResend() {
    if (!email?.trim()) {
      setError("Inserisci la tua email per reinviare il link.");
      return;
    }
    setError(null);
    setSending(true);
    try {
      const res = await fetch("/api/auth/email/resend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
        credentials: "include",
      });
      const json = await res.json();
      if (json.ok) {
        setSent(true);
      } else {
        setError(json.error?.message ?? json.error ?? "Errore nell'invio");
      }
    } catch {
      setError("Errore di connessione");
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      <h1 className={`h1 ${styles.title}`}>Verifica email</h1>
      <p className={`lead ${styles.subtitle}`}>
        Controlla la tua email per completare la registrazione. Clicca sul link che ti abbiamo inviato.
      </p>
      <div className={styles.form}>
        {!emailParam && (
          <div className={styles.field}>
            <label htmlFor="email" className={styles.label}>
              La tua email (per reinviare il link)
            </label>
            <input
              id="email"
              type="email"
              autoComplete="email"
              value={emailOverride}
              onChange={(e) => setEmailOverride(e.target.value)}
              className={styles.input}
              placeholder="nome@esempio.it"
            />
          </div>
        )}
        {sent ? (
          <p className={styles.footer}>
            Email inviata. Controlla la posta (anche in spam).
          </p>
        ) : (
          <>
            {error && (
              <div role="alert" className={styles.errorBox}>
                {error}
              </div>
            )}
            <button
              type="button"
              onClick={handleResend}
              className={styles.submitBtn}
              disabled={sending || !email?.trim()}
            >
              {sending ? "Invio…" : "Reinvia email"}
            </button>
          </>
        )}
      </div>
      <p className={styles.footer} style={{ marginTop: "var(--space-8)" }}>
        <Link href="/accedi">Torna ad Accedi</Link>
      </p>
    </>
  );
}
