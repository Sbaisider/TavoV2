"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import styles from "../auth.module.css";
import OAuthButtons from "../components/OAuthButtons";
import PasswordInput from "../components/PasswordInput";

const OAUTH_ERROR_MESSAGES: Record<string, string> = {
  USER_CANCELLED: "Hai annullato l'accesso. Riprova quando vuoi.",
  PROVIDER_NOT_CONFIGURED: "Questo provider non è ancora attivo. Contattaci se ti serve.",
  PROVIDER_EMAIL_UNVERIFIED:
    "Il provider non ha verificato la tua email. Verificala prima di accedere con questo metodo.",
  EMAIL_NOT_VERIFIED:
    "Esiste già un account con questa email non ancora verificato. Verifica l'email tramite il link che ti abbiamo inviato.",
  ACCOUNT_DISABLED: "Account disabilitato.",
  INVALID_STATE: "Sessione di accesso scaduta. Riprova.",
  STATE_EXPIRED: "Sessione di accesso scaduta. Riprova.",
  PROVIDER_MISMATCH: "Provider non corrispondente. Riprova.",
  EXCHANGE_FAILED: "Errore nello scambio token col provider. Riprova.",
  MISSING_PARAMS: "Parametri mancanti dalla risposta del provider.",
  OAUTH_LOGIN_FAILED: "Errore nell'accesso OAuth. Riprova.",
  UNKNOWN_PROVIDER: "Provider non riconosciuto.",
  VALIDATION_ERROR: "Dati ricevuti dal provider non validi.",
};

export default function AccediClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [verifiedSuccess, setVerifiedSuccess] = useState(false);
  const [passwordResetSuccess, setPasswordResetSuccess] = useState(false);
  const [emailNotVerified, setEmailNotVerified] = useState(false);
  const [resendLoading, setResendLoading] = useState(false);
  const [resendSent, setResendSent] = useState(false);
  const [oauthError, setOauthError] = useState<string | null>(null);

  useEffect(() => {
    if (searchParams.get("verified") === "1") setVerifiedSuccess(true);
    if (searchParams.get("password_reset") === "1") setPasswordResetSuccess(true);
    const oauthErr = searchParams.get("oauth_error");
    if (oauthErr) {
      setOauthError(OAUTH_ERROR_MESSAGES[oauthErr] || "Errore nell'accesso OAuth.");
    }
  }, [searchParams]);

  const [step, setStep] = useState<"credentials" | "2fa">("credentials");
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState<string | null>(null);
  const [codeLoading, setCodeLoading] = useState(false);
  const [useRecovery, setUseRecovery] = useState(false);
  const [recoveryCode, setRecoveryCode] = useState("");

  // Se OAuth ha richiesto 2FA, attiva subito lo step 2FA con il challengeId.
  useEffect(() => {
    const oauth2fa = searchParams.get("oauth_2fa");
    if (oauth2fa) {
      setChallengeId(oauth2fa);
      setStep("2fa");
    }
  }, [searchParams]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setEmailNotVerified(false);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, rememberMe }),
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
      // Se presente un `next` relativo e sicuro (es. /inviti?token=...), torna lì
      // dopo il login invece del redirect di default deciso dal server.
      const nextParam = searchParams.get("next");
      const safeNext =
        nextParam && nextParam.startsWith("/") && !nextParam.startsWith("//") ? nextParam : null;
      const redirectTo = safeNext || json.data?.redirectTo || "/";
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
      const body = useRecovery
        ? { challengeId, recoveryCode: recoveryCode.trim() }
        : { challengeId, code: code.trim() };
      const res = await fetch("/api/auth/2fa/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        credentials: "include",
      });
      const json = await res.json();
      if (!json.ok) {
        const msg = json.error?.message ?? json.error ?? "Codice non valido";
        setCodeError(msg);
        return;
      }
      // Se presente un `next` relativo e sicuro (es. /inviti?token=...), torna lì
      // dopo il login invece del redirect di default deciso dal server.
      const nextParam = searchParams.get("next");
      const safeNext =
        nextParam && nextParam.startsWith("/") && !nextParam.startsWith("//") ? nextParam : null;
      const redirectTo = safeNext || json.data?.redirectTo || "/";
      router.push(redirectTo);
      router.refresh();
    } catch {
      setCodeError("Errore di connessione");
    } finally {
      setCodeLoading(false);
    }
  }

  if (step === "2fa") {
    const canSubmit = useRecovery ? recoveryCode.trim().length >= 8 : code.length === 6;
    return (
      <>
        <h1 className={`h1 ${styles.title}`}>
          {useRecovery ? "Codice di backup" : "Codice a 6 cifre"}
        </h1>
        <p className={`lead ${styles.subtitle}`}>
          {useRecovery
            ? "Inserisci uno dei codici di backup salvati. Ogni codice è utilizzabile una sola volta."
            : "Inserisci il codice generato dalla tua app di autenticazione."}
        </p>
        <form onSubmit={handle2FASubmit} className={styles.form}>
          <div className={styles.field}>
            <label htmlFor="code" className={styles.label}>
              {useRecovery ? "Codice di backup" : "Codice"}
            </label>
            {useRecovery ? (
              <input
                id="code"
                type="text"
                autoComplete="off"
                value={recoveryCode}
                onChange={(e) => setRecoveryCode(e.target.value.toUpperCase().slice(0, 16))}
                className={styles.input}
                placeholder="XXXX-XXXX"
                maxLength={16}
                required
                style={{ fontFamily: "ui-monospace, monospace", letterSpacing: "0.05em" }}
              />
            ) : (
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
            )}
          </div>
          {codeError && (
            <div role="alert" className={styles.errorBox}>
              {codeError}
            </div>
          )}
          <button type="submit" className={styles.submitBtn} disabled={codeLoading || !canSubmit}>
            {codeLoading ? "Verifica…" : "Verifica"}
          </button>
        </form>
        <button
          type="button"
          onClick={() => {
            setUseRecovery((v) => !v);
            setCode("");
            setRecoveryCode("");
            setCodeError(null);
          }}
          className={styles.backToCredentials}
          style={{ marginTop: "var(--space-3)" }}
        >
          {useRecovery
            ? "← Usa il codice dell'app authenticator"
            : "Hai perso l'app? Usa un codice di backup →"}
        </button>
        <button
          type="button"
          onClick={() => {
            setStep("credentials");
            setChallengeId(null);
            setCode("");
            setRecoveryCode("");
            setUseRecovery(false);
            setCodeError(null);
          }}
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
      {passwordResetSuccess && (
        <div role="status" className={styles.successBox}>
          Password aggiornata. Accedi con la nuova password.
        </div>
      )}
      {oauthError && (
        <div role="alert" className={styles.errorBox} style={{ marginBottom: "var(--space-4)" }}>
          {oauthError}
        </div>
      )}
      <h1 className={`h1 ${styles.title}`}>Accedi</h1>

      <OAuthButtons intent="login" />

      <div className={styles.divider}>oppure con email</div>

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
          <PasswordInput
            id="password"
            value={password}
            onChange={setPassword}
            autoComplete="current-password"
            required
          />
        </div>
        <div className={styles.loginRowMeta}>
          <label className={styles.checkboxRowInline}>
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
              className={styles.checkbox}
            />
            <span className={styles.checkboxLabelInline}>Ricordami</span>
          </label>
          <Link href="/password/dimenticata" className={styles.forgotLinkInline}>
            Password dimenticata?
          </Link>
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
