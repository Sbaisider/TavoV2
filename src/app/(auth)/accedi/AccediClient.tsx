"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import styles from "../auth.module.css";

export default function AccediClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [verifiedSuccess, setVerifiedSuccess] = useState(false);
  const [emailNotVerified, setEmailNotVerified] = useState(false);
  const [resendLoading, setResendLoading] = useState(false);
  const [resendSent, setResendSent] = useState(false);

  useEffect(() => {
    if (searchParams.get("verified") === "1") setVerifiedSuccess(true);
  }, [searchParams]);

  const [step, setStep] = useState<"credentials" | "2fa">("credentials");
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState<string | null>(null);
  const [codeLoading, setCodeLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setEmailNotVerified(false);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
        credentials: "include",
      });
      const json = await res.json();
      if (!json.ok) {
        if (res.status === 403 && json.error?.code === "EMAIL_NOT_VERIFIED") {
          setEmailNotVerified(true);
          setError(json.error?.message ?? "Verifica la tua email prima di accedere.");
        } else {
          setError(json.error?.message ?? json.error ?? "Errore di accesso");
        }
        return;
      }
      if (json.data?.twoFactorRequired && json.data?.challengeId) {
        setStep("2fa");
        setChallengeId(json.data.challengeId);
        return;
      }
      const redirectTo = json.data?.redirectTo || "/";
      router.push(redirectTo);
      router.refresh();
    } catch {
      setError("Errore di connessione");
    } finally {
      setLoading(false);
    }
  }

  async function handleResendUnverified() {
    if (!email?.trim()) return;
    setResendLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/email/resend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
        credentials: "include",
      });
      const json = await res.json();
      if (json.ok) setResendSent(true);
      else setError(json.error?.message ?? json.error ?? "Errore nell'invio");
    } catch {
      setError("Errore di connessione");
    } finally {
      setResendLoading(false);
    }
  }

  async function handle2FASubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!challengeId) return;
    setCodeError(null);
    setCodeLoading(true);
    try {
      const res = await fetch("/api/auth/2fa/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ challengeId, code: code.trim() }),
        credentials: "include",
      });
      const json = await res.json();
      if (!json.ok) {
        const msg = json.error?.message ?? json.error ?? "Codice non valido";
        setCodeError(msg);
        return;
      }
      const redirectTo = json.data?.redirectTo || "/";
      router.push(redirectTo);
      router.refresh();
    } catch {
      setCodeError("Errore di connessione");
    } finally {
      setCodeLoading(false);
    }
  }

  if (step === "2fa") {
    return (
      <>
        <h1 className={`h1 ${styles.title}`}>Codice a 6 cifre</h1>
        <p className={`lead ${styles.subtitle}`}>
          Inserisci il codice generato dalla tua app di autenticazione.
        </p>
        <form onSubmit={handle2FASubmit} className={styles.form}>
          <div className={styles.field}>
            <label htmlFor="code" className={styles.label}>
              Codice
            </label>
            <input
              id="code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              className={styles.input}
              placeholder="000000"
              maxLength={6}
              required
            />
          </div>
          {codeError && (
            <div role="alert" className={styles.errorBox}>
              {codeError}
            </div>
          )}
          <button type="submit" className={styles.submitBtn} disabled={codeLoading || code.length !== 6}>
            {codeLoading ? "Verifica…" : "Verifica"}
          </button>
        </form>
        <button
          type="button"
          onClick={() => { setStep("credentials"); setChallengeId(null); setCode(""); setCodeError(null); }}
          className={styles.backToCredentials}
        >
          ← Torna a email e password
        </button>
      </>
    );
  }

  return (
    <>
      {verifiedSuccess && (
        <div role="status" className={styles.successBox}>
          Email verificata. Ora puoi accedere.
        </div>
      )}
      <h1 className={`h1 ${styles.title}`}>Accedi</h1>
      <form onSubmit={handleSubmit} className={styles.form}>
        <div className={styles.field}>
          <label htmlFor="email" className={styles.label}>
            Email
          </label>
          <input
            id="email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={styles.input}
            required
          />
        </div>
        <div className={styles.field}>
          <label htmlFor="password" className={styles.label}>
            Password
          </label>
          <input
            id="password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={styles.input}
            required
          />
        </div>
        {error && (
          <div role="alert" className={styles.errorBox}>
            {error}
          </div>
        )}
        {emailNotVerified && (
          <div style={{ marginTop: "var(--space-2)" }}>
            <p className="small" style={{ marginBottom: "var(--space-2)" }}>
              Non hai ancora verificato l&apos;indirizzo email. Clicca sul link che ti abbiamo inviato oppure richiedi un nuovo link.
            </p>
            <button
              type="button"
              onClick={handleResendUnverified}
              disabled={resendLoading || !email?.trim()}
              className="btn"
              style={{ marginTop: "var(--space-2)" }}
            >
              {resendLoading ? "Invio…" : resendSent ? "Email inviata" : "Invia di nuovo l'email di verifica"}
            </button>
          </div>
        )}
        <button type="submit" className={styles.submitBtn} disabled={loading}>
          {loading ? "Accesso in corso…" : "Accedi"}
        </button>
      </form>
      <p className={styles.footer}>
        Non hai un account?{" "}
        <Link href="/registrati">Registrati</Link>
      </p>
    </>
  );
}
