"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import styles from "../auth.module.css";
import OAuthButtons from "../components/OAuthButtons";
import PasswordInput from "../components/PasswordInput";

const OAUTH_ERROR_MESSAGES: Record<string, string> = {
  USER_CANCELLED: "Hai annullato la registrazione. Riprova quando vuoi.",
  PROVIDER_NOT_CONFIGURED: "Questo provider non è ancora attivo. Contattaci se ti serve.",
  PROVIDER_EMAIL_UNVERIFIED:
    "Il provider non ha verificato la tua email. Verificala prima di registrarti con questo metodo.",
  ACCOUNT_DISABLED: "Account disabilitato.",
  INVALID_STATE: "Sessione scaduta. Riprova.",
  STATE_EXPIRED: "Sessione scaduta. Riprova.",
  EXCHANGE_FAILED: "Errore nello scambio token col provider. Riprova.",
  MISSING_PARAMS: "Parametri mancanti dalla risposta del provider.",
  OAUTH_LOGIN_FAILED: "Errore nella registrazione OAuth. Riprova.",
  UNKNOWN_PROVIDER: "Provider non riconosciuto.",
};

export default function RegistratiClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const verifyExpired = searchParams.get("error") === "verify_expired";
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [acceptMarketing, setAcceptMarketing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [oauthError, setOauthError] = useState<string | null>(null);

  useEffect(() => {
    const oauthErr = searchParams.get("oauth_error");
    if (oauthErr) {
      setOauthError(OAUTH_ERROR_MESSAGES[oauthErr] || "Errore nella registrazione OAuth.");
    }
  }, [searchParams]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!acceptTerms) {
      setError("Devi accettare i Termini di servizio e la Privacy Policy per continuare.");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName,
          email,
          password,
          acceptTerms,
          acceptMarketing,
        }),
        credentials: "include",
      });
      const text = await res.text();
      let json: any;
      try {
        json = text ? JSON.parse(text) : null;
      } catch (parseErr) {
        if (process.env.NODE_ENV !== "production") {
          console.error("[registrati] Failed to parse register response", {
            status: res.status,
            body: text,
            error: parseErr,
          });
          setError(`Errore del server (HTTP ${res.status})`);
        } else {
          setError("Errore del server");
        }
        return;
      }
      if (process.env.NODE_ENV !== "production") {
        console.log("[registrati] register response", json);
      }
      if (!res.ok || !json?.ok) {
        const msg = json?.error?.message ?? json?.error ?? "Errore di registrazione";
        setError(msg);
        return;
      }
      if (json.data?.status === "PENDING_EMAIL_VERIFICATION") {
        router.push("/verifica-email?email=" + encodeURIComponent(email));
      } else {
        setError("Risposta inaspettata dal server");
        return;
      }
    } catch {
      setError("Errore di connessione");
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      {verifyExpired && (
        <div role="alert" className={styles.errorBox} style={{ marginBottom: "var(--space-4)" }}>
          Il link di verifica non è valido o è scaduto. Registrati di nuovo o richiedi un nuovo link dalla pagina Verifica email.
        </div>
      )}
      {oauthError && (
        <div role="alert" className={styles.errorBox} style={{ marginBottom: "var(--space-4)" }}>
          {oauthError}
        </div>
      )}
      <h1 className={`h1 ${styles.title}`}>Registrati</h1>

      <OAuthButtons intent="register" />

      <div className={styles.divider}>oppure con email</div>

      <form onSubmit={handleSubmit} className={styles.form}>
        <div className={styles.field}>
          <label htmlFor="displayName" className={styles.label}>
            Il tuo nome
          </label>
          <input
            id="displayName"
            type="text"
            autoComplete="name"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            className={styles.input}
            required
          />
        </div>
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
            Password (min. 8 caratteri)
          </label>
          <PasswordInput
            id="password"
            value={password}
            onChange={setPassword}
            autoComplete="new-password"
            minLength={8}
            required
          />
        </div>
        <label className={styles.checkboxRow}>
          <input
            type="checkbox"
            checked={acceptTerms}
            onChange={(e) => setAcceptTerms(e.target.checked)}
            className={styles.checkbox}
            required
          />
          <span className={styles.checkboxLabel}>
            Accetto i{" "}
            <Link href="/termini" target="_blank" rel="noopener noreferrer">
              Termini di servizio
            </Link>{" "}
            e la{" "}
            <Link href="/privacy" target="_blank" rel="noopener noreferrer">
              Privacy Policy
            </Link>
            .
          </span>
        </label>
        <label className={styles.checkboxRow}>
          <input
            type="checkbox"
            checked={acceptMarketing}
            onChange={(e) => setAcceptMarketing(e.target.checked)}
            className={styles.checkbox}
          />
          <span className={styles.checkboxLabel}>
            Voglio ricevere aggiornamenti su novità, offerte e contenuti Tavò (facoltativo).
          </span>
        </label>
        {error && (
          <div role="alert" className={styles.errorBox}>
            {error}
          </div>
        )}
        <button type="submit" className={styles.submitBtn} disabled={loading || !acceptTerms}>
          {loading ? "Registrazione…" : "Registrati"}
        </button>
      </form>
      <p className={styles.footer}>
        Hai già un account?{" "}
        <Link href="/accedi">Accedi</Link>
      </p>
    </>
  );
}
