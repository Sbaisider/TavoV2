"use client";

import { useEffect, useState } from "react";
import styles from "../account.module.css";

type Props = {
  initial: {
    emailVerified: boolean;
    totpEnabled: boolean;
    isOauthOnly: boolean;
  };
};

type OAuthAccount = {
  id: string;
  provider: "google" | "apple" | "microsoft";
  email: string | null;
  createdAt: number;
  lastUsedAt: number | null;
};

type LoginEntry = {
  id: string;
  loggedInAt: number;
  method: string;
  success: boolean;
  ipAddress: string | null;
  userAgent: string | null;
};

const PROVIDER_LABEL: Record<OAuthAccount["provider"], string> = {
  google: "Google",
  apple: "Apple",
  microsoft: "Microsoft",
};

export default function SicurezzaClient({ initial }: Props) {
  const [emailVerified] = useState(initial.emailVerified);
  const [totpEnabled, setTotpEnabled] = useState(initial.totpEnabled);
  const isOauthOnly = initial.isOauthOnly;

  /* ---------------- Password change ---------------- */
  const [currentPwd, setCurrentPwd] = useState("");
  const [newPwd, setNewPwd] = useState("");
  const [confirmPwd, setConfirmPwd] = useState("");
  const [pwdSaving, setPwdSaving] = useState(false);
  const [pwdError, setPwdError] = useState<string | null>(null);
  const [pwdOk, setPwdOk] = useState(false);

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setPwdError(null);
    setPwdOk(false);
    if (newPwd !== confirmPwd) {
      setPwdError("Le due nuove password non coincidono.");
      return;
    }
    if (newPwd.length < 8) {
      setPwdError("La nuova password deve avere almeno 8 caratteri.");
      return;
    }
    setPwdSaving(true);
    try {
      const res = await fetch("/api/auth/password/change", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ currentPassword: currentPwd, newPassword: newPwd }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        setPwdError(json?.error?.message ?? "Errore nel cambio password");
        return;
      }
      setPwdOk(true);
      setCurrentPwd("");
      setNewPwd("");
      setConfirmPwd("");
    } catch {
      setPwdError("Errore di connessione");
    } finally {
      setPwdSaving(false);
    }
  }

  /* ---------------- 2FA setup/disable ---------------- */
  const [twoFAMode, setTwoFAMode] = useState<"idle" | "enable" | "disable">("idle");
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [totpCode, setTotpCode] = useState("");
  const [totpError, setTotpError] = useState<string | null>(null);
  const [totpLoading, setTotpLoading] = useState(false);

  async function handle2FASetup() {
    setTotpError(null);
    setQrDataUrl(null);
    try {
      const res = await fetch("/api/auth/2fa/setup", { credentials: "include" });
      const json = await res.json();
      if (!json.ok) {
        if (json.error?.code === "EMAIL_NOT_VERIFIED") {
          setTotpError("Verifica prima il tuo indirizzo email.");
          return;
        }
        setTotpError(json.error?.message ?? "Errore");
        return;
      }
      setQrDataUrl(json.data.qrDataUrl);
      setTwoFAMode("enable");
    } catch {
      setTotpError("Errore di connessione");
    }
  }

  async function handle2FAEnable() {
    if (totpCode.length !== 6) {
      setTotpError("Inserisci il codice a 6 cifre.");
      return;
    }
    setTotpLoading(true);
    setTotpError(null);
    try {
      const res = await fetch("/api/auth/2fa/enable", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ code: totpCode.trim() }),
      });
      const json = await res.json();
      if (!json.ok) {
        setTotpError(json.error?.message ?? "Codice non valido");
        return;
      }
      setTotpEnabled(true);
      setTwoFAMode("idle");
      setQrDataUrl(null);
      setTotpCode("");
    } catch {
      setTotpError("Errore di connessione");
    } finally {
      setTotpLoading(false);
    }
  }

  async function handle2FADisable() {
    if (totpCode.length !== 6) {
      setTotpError("Inserisci il codice a 6 cifre.");
      return;
    }
    setTotpLoading(true);
    setTotpError(null);
    try {
      const res = await fetch("/api/auth/2fa/disable", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ code: totpCode.trim() }),
      });
      const json = await res.json();
      if (!json.ok) {
        setTotpError(json.error?.message ?? "Codice non valido");
        return;
      }
      setTotpEnabled(false);
      setTwoFAMode("idle");
      setTotpCode("");
    } catch {
      setTotpError("Errore di connessione");
    } finally {
      setTotpLoading(false);
    }
  }

  /* ---------------- Recovery codes ---------------- */
  const [recoveryCount, setRecoveryCount] = useState<number | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [recoveryLoading, setRecoveryLoading] = useState(false);
  const [recoveryError, setRecoveryError] = useState<string | null>(null);

  useEffect(() => {
    if (!totpEnabled) {
      setRecoveryCount(null);
      return;
    }
    let cancelled = false;
    fetch("/api/me/2fa/recovery-codes", { credentials: "include" })
      .then((r) => r.json())
      .then((j) => {
        if (cancelled) return;
        if (j?.ok && typeof j.data?.remaining === "number") setRecoveryCount(j.data.remaining);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [totpEnabled]);

  async function generateRecoveryCodes() {
    if (!confirm("Generare nuovi codici di backup? I codici esistenti saranno invalidati.")) return;
    setRecoveryLoading(true);
    setRecoveryError(null);
    try {
      const res = await fetch("/api/me/2fa/recovery-codes", {
        method: "POST",
        credentials: "include",
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        setRecoveryError(json?.error?.message ?? "Errore nella generazione");
        return;
      }
      setRecoveryCodes(json.data.codes as string[]);
      setRecoveryCount(json.data.codes.length);
    } catch {
      setRecoveryError("Errore di connessione");
    } finally {
      setRecoveryLoading(false);
    }
  }

  function copyRecoveryCodes() {
    if (!recoveryCodes) return;
    navigator.clipboard?.writeText(recoveryCodes.join("\n")).catch(() => {});
  }

  function downloadRecoveryCodes() {
    if (!recoveryCodes) return;
    const text = `Codici di backup Tavò\nGenerati il ${new Date().toLocaleString("it-IT")}\n\n${recoveryCodes.join("\n")}\n\nConserva questi codici in un posto sicuro. Ogni codice è monouso. Quando li avrai usati tutti, rigenerali da Account → Sicurezza.\n`;
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `tavo-recovery-codes-${Date.now()}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  }

  /* ---------------- Login history ---------------- */
  const [loginHistory, setLoginHistory] = useState<LoginEntry[]>([]);
  const [loginHistoryLoading, setLoginHistoryLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/me/login-history?limit=10", { credentials: "include" })
      .then((r) => r.json())
      .then((j) => {
        if (cancelled) return;
        if (j?.ok && Array.isArray(j.data?.entries)) setLoginHistory(j.data.entries);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoginHistoryLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  /* ---------------- OAuth providers ---------------- */
  const [providers, setProviders] = useState<OAuthAccount[]>([]);
  const [providersLoading, setProvidersLoading] = useState(true);
  const [providerError, setProviderError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/me/oauth-accounts", { credentials: "include" })
      .then((r) => r.json())
      .then((j) => {
        if (cancelled) return;
        if (j?.ok && j?.data?.accounts) setProviders(j.data.accounts);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setProvidersLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function unlinkProvider(id: string) {
    if (!confirm("Vuoi davvero scollegare questo provider?")) return;
    setProviderError(null);
    try {
      const res = await fetch(`/api/me/oauth-accounts/${encodeURIComponent(id)}`, {
        method: "DELETE",
        credentials: "include",
      });
      const json = await res.json();
      if (!res.ok || !json?.ok) {
        setProviderError(json?.error?.message ?? "Errore nello scollegamento");
        return;
      }
      setProviders((p) => p.filter((a) => a.id !== id));
    } catch {
      setProviderError("Errore di connessione");
    }
  }

  const allProviders: OAuthAccount["provider"][] = ["google", "apple", "microsoft"];

  return (
    <>
      <header className={styles.contentHeader}>
        <span className={styles.contentEyebrow}>Sicurezza</span>
        <h1 className={styles.contentTitle}>Sicurezza dell&apos;account</h1>
        <p className={styles.contentLead}>
          Password, autenticazione a due fattori, codici di backup, provider OAuth e storico accessi. Tieni il tuo account al sicuro.
        </p>
      </header>

      {/* ============== Cambio password ============== */}
      <section className={styles.card}>
        <div className={styles.cardHead}>
          <div>
            <h2 className={styles.cardTitle}>Password</h2>
            <p className={styles.cardDesc}>
              {isOauthOnly
                ? "Hai effettuato l'accesso solo via OAuth. Imposta una password tramite il flusso 'Password dimenticata' per usare anche email + password."
                : "Cambia la password che usi per accedere via email."}
            </p>
          </div>
        </div>

        {!isOauthOnly && (
          <form onSubmit={handleChangePassword} noValidate style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)" }}>
            <div className={styles.field}>
              <label htmlFor="currentPwd" className={styles.label}>
                Password attuale
              </label>
              <input
                id="currentPwd"
                type="password"
                autoComplete="current-password"
                value={currentPwd}
                onChange={(e) => setCurrentPwd(e.target.value)}
                className={styles.input}
                required
              />
            </div>
            <div className={styles.fieldRow}>
              <div className={styles.field}>
                <label htmlFor="newPwd" className={styles.label}>
                  Nuova password
                </label>
                <input
                  id="newPwd"
                  type="password"
                  autoComplete="new-password"
                  value={newPwd}
                  onChange={(e) => setNewPwd(e.target.value)}
                  className={styles.input}
                  minLength={8}
                  required
                />
              </div>
              <div className={styles.field}>
                <label htmlFor="confirmPwd" className={styles.label}>
                  Conferma nuova password
                </label>
                <input
                  id="confirmPwd"
                  type="password"
                  autoComplete="new-password"
                  value={confirmPwd}
                  onChange={(e) => setConfirmPwd(e.target.value)}
                  className={styles.input}
                  minLength={8}
                  required
                />
              </div>
            </div>
            {pwdError && <div role="alert" className={styles.fieldErrorBox}>{pwdError}</div>}
            {pwdOk && <div role="status" className={styles.fieldOkBox}>Password aggiornata.</div>}
            <div className={styles.actionsRow}>
              <button type="submit" className={styles.btnPrimary} disabled={pwdSaving || !currentPwd || !newPwd || !confirmPwd}>
                {pwdSaving ? "Aggiornamento…" : "Aggiorna password"}
              </button>
            </div>
          </form>
        )}
      </section>

      {/* ============== 2FA ============== */}
      <section className={styles.card}>
        <div className={styles.cardHead}>
          <div>
            <h2 className={styles.cardTitle}>Autenticazione a due fattori (2FA)</h2>
            <p className={styles.cardDesc}>
              {totpEnabled
                ? "2FA attiva: ad ogni accesso ti verrà chiesto un codice a 6 cifre dalla tua app authenticator."
                : "Aggiungi un secondo fattore di sicurezza tramite app authenticator (Google Authenticator, Authy, 1Password)."}
            </p>
          </div>
          <span className={`${styles.profileBadge} ${totpEnabled ? styles.profileBadgeOk : ""}`}>
            <span className={styles.profileBadgeDot} />
            {totpEnabled ? "Attiva" : "Non attiva"}
          </span>
        </div>

        {!emailVerified && (
          <p className={styles.fieldHint}>Verifica prima il tuo indirizzo email per attivare la 2FA.</p>
        )}

        {totpEnabled ? (
          twoFAMode === "disable" ? (
            <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-3)" }}>
              <div className={styles.field}>
                <label htmlFor="totpDisable" className={styles.label}>
                  Codice a 6 cifre dalla tua app authenticator
                </label>
                <input
                  id="totpDisable"
                  type="text"
                  inputMode="numeric"
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  className={styles.input}
                  placeholder="000000"
                  maxLength={6}
                  autoComplete="one-time-code"
                />
              </div>
              {totpError && <div role="alert" className={styles.fieldErrorBox}>{totpError}</div>}
              <div className={styles.actionsRow}>
                <button type="button" onClick={handle2FADisable} className={styles.btnDanger} disabled={totpLoading || totpCode.length !== 6}>
                  {totpLoading ? "Verifica…" : "Disattiva 2FA"}
                </button>
                <button type="button" className={styles.btnSecondary} onClick={() => { setTwoFAMode("idle"); setTotpCode(""); setTotpError(null); }}>
                  Annulla
                </button>
              </div>
            </div>
          ) : (
            <div className={styles.actionsRow}>
              <button type="button" className={styles.btnSecondary} onClick={() => { setTwoFAMode("disable"); setTotpError(null); }}>
                Disattiva 2FA
              </button>
            </div>
          )
        ) : twoFAMode === "enable" && qrDataUrl ? (
          <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-3)" }}>
            <p className={styles.fieldHint}>
              Scansiona il QR con la tua app authenticator e inserisci il codice a 6 cifre.
            </p>
            <img src={qrDataUrl} alt="QR code 2FA" width={180} height={180} style={{ background: "#fff", padding: 8, borderRadius: 8, alignSelf: "flex-start" }} />
            <div className={styles.field}>
              <label htmlFor="totpEnable" className={styles.label}>
                Codice a 6 cifre
              </label>
              <input
                id="totpEnable"
                type="text"
                inputMode="numeric"
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                className={styles.input}
                placeholder="000000"
                maxLength={6}
                autoComplete="one-time-code"
              />
            </div>
            {totpError && <div role="alert" className={styles.fieldErrorBox}>{totpError}</div>}
            <div className={styles.actionsRow}>
              <button type="button" className={styles.btnPrimary} onClick={handle2FAEnable} disabled={totpLoading || totpCode.length !== 6}>
                {totpLoading ? "Verifica…" : "Attiva 2FA"}
              </button>
              <button type="button" className={styles.btnSecondary} onClick={() => { setTwoFAMode("idle"); setTotpCode(""); setQrDataUrl(null); setTotpError(null); }}>
                Annulla
              </button>
            </div>
          </div>
        ) : (
          <>
            {totpError && <div role="alert" className={styles.fieldErrorBox}>{totpError}</div>}
            <div className={styles.actionsRow}>
              <button type="button" className={styles.btnPrimary} onClick={handle2FASetup} disabled={!emailVerified}>
                Attiva 2FA
              </button>
            </div>
          </>
        )}
      </section>

      {/* ============== Recovery codes 2FA ============== */}
      {totpEnabled && (
        <section className={styles.card}>
          <div className={styles.cardHead}>
            <div>
              <h2 className={styles.cardTitle}>Codici di backup</h2>
              <p className={styles.cardDesc}>
                Codici monouso per accedere se perdi l&apos;app authenticator. Generane 10, salvali in un posto sicuro
                (gestore password o stampa) e usali al posto del codice TOTP durante il login.
              </p>
            </div>
            {recoveryCount !== null && (
              <span className={`${styles.profileBadge} ${recoveryCount > 3 ? styles.profileBadgeOk : styles.profileBadgeWarn}`}>
                <span className={styles.profileBadgeDot} />
                {recoveryCount}/10 ancora validi
              </span>
            )}
          </div>

          {recoveryCodes ? (
            <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-3)" }}>
              <div className={styles.fieldOkBox}>
                <strong style={{ color: "var(--text)" }}>Salva subito questi codici.</strong> Non potrai più vederli dopo aver chiuso o ricaricato la pagina. Ogni codice è utilizzabile una sola volta.
              </div>
              <div className={styles.recoveryCodesGrid}>
                {recoveryCodes.map((c) => (
                  <code key={c} className={styles.recoveryCodeChip}>{c}</code>
                ))}
              </div>
              <div className={styles.actionsRow}>
                <button type="button" className={styles.btnSecondary} onClick={copyRecoveryCodes}>
                  Copia tutti
                </button>
                <button type="button" className={styles.btnSecondary} onClick={downloadRecoveryCodes}>
                  Scarica .txt
                </button>
                <button type="button" className={styles.btnSecondary} onClick={() => setRecoveryCodes(null)}>
                  Ho salvato i codici
                </button>
              </div>
            </div>
          ) : (
            <>
              {recoveryError && <div role="alert" className={styles.fieldErrorBox}>{recoveryError}</div>}
              <div className={styles.actionsRow}>
                <button type="button" className={styles.btnPrimary} onClick={generateRecoveryCodes} disabled={recoveryLoading}>
                  {recoveryLoading ? "Generazione…" : recoveryCount && recoveryCount > 0 ? "Rigenera codici" : "Genera codici di backup"}
                </button>
                {recoveryCount === 0 && (
                  <span className={styles.fieldHint} style={{ color: "#f8b4b4" }}>
                    Hai esaurito tutti i codici. Rigenerali per non perdere accesso in caso di perdita dell&apos;app TOTP.
                  </span>
                )}
              </div>
            </>
          )}
        </section>
      )}

      {/* ============== Login history ============== */}
      <section className={styles.card}>
        <div className={styles.cardHead}>
          <div>
            <h2 className={styles.cardTitle}>Accessi recenti</h2>
            <p className={styles.cardDesc}>
              Ultimi 10 accessi al tuo account. Se vedi un login che non riconosci, cambia subito la password e attiva 2FA.
            </p>
          </div>
        </div>

        {loginHistoryLoading ? (
          <p className={styles.fieldHint}>Caricamento…</p>
        ) : loginHistory.length === 0 ? (
          <p className={styles.fieldHint}>Nessun accesso registrato (lo storico parte da oggi).</p>
        ) : (
          <div className={styles.loginHistoryList}>
            {loginHistory.map((entry) => (
              <div key={entry.id} className={styles.loginHistoryRow}>
                <div className={styles.loginHistoryMeta}>
                  <span className={styles.loginHistoryDate}>{formatDate(entry.loggedInAt)}</span>
                  <span className={styles.loginHistoryMethod}>{formatMethod(entry.method)}</span>
                </div>
                <div className={styles.loginHistoryDetails}>
                  {entry.ipAddress && <span>{entry.ipAddress}</span>}
                  {entry.userAgent && (
                    <span className={styles.loginHistoryUa} title={entry.userAgent}>
                      {shortUa(entry.userAgent)}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* ============== OAuth Providers ============== */}
      <section className={styles.card}>
        <div className={styles.cardHead}>
          <div>
            <h2 className={styles.cardTitle}>Provider OAuth collegati</h2>
            <p className={styles.cardDesc}>
              Accedi con un click usando Google, Apple o Microsoft. Puoi collegare e scollegare i provider quando vuoi.
            </p>
          </div>
        </div>

        {providerError && <div role="alert" className={styles.fieldErrorBox}>{providerError}</div>}

        {providersLoading ? (
          <p className={styles.fieldHint}>Caricamento…</p>
        ) : (
          <div className={styles.providersList}>
            {allProviders.map((p) => {
              const linked = providers.find((a) => a.provider === p);
              return (
                <div key={p} className={styles.providerRow}>
                  <span className={styles.providerIcon} aria-hidden>
                    <ProviderIcon provider={p} />
                  </span>
                  <div className={styles.providerBody}>
                    <span className={styles.providerName}>{PROVIDER_LABEL[p]}</span>
                    {linked ? (
                      <span className={styles.providerEmail} title={linked.email ?? ""}>
                        {linked.email ?? "Collegato"}
                      </span>
                    ) : (
                      <span className={styles.providerNotLinked}>Non collegato</span>
                    )}
                  </div>
                  <div className={styles.providerActions}>
                    {linked ? (
                      <button
                        type="button"
                        className={styles.providerLinkBtn}
                        onClick={() => unlinkProvider(linked.id)}
                      >
                        Scollega
                      </button>
                    ) : (
                      <a
                        href={`/api/auth/oauth/${p}/start?intent=login&redirect=/app/account/sicurezza`}
                        className={styles.providerLinkBtn}
                      >
                        Collega
                      </a>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </>
  );
}

/* ============================================================ Helpers ============================================================ */

function formatDate(ms: number): string {
  try {
    return new Date(ms).toLocaleString("it-IT", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return new Date(ms).toISOString();
  }
}

function formatMethod(method: string): string {
  switch (method) {
    case "password":
      return "Email + password";
    case "oauth_google":
      return "Google";
    case "oauth_apple":
      return "Apple";
    case "oauth_microsoft":
      return "Microsoft";
    case "recovery_code":
      return "Codice di backup";
    default:
      return method;
  }
}

function shortUa(ua: string): string {
  // Parsing minimo: estraggo browser + OS in modo leggibile
  const isMobile = /Mobile|Android|iPhone|iPad/.test(ua);
  let browser = "Browser";
  if (/Edg\//.test(ua)) browser = "Edge";
  else if (/Chrome\//.test(ua)) browser = "Chrome";
  else if (/Firefox\//.test(ua)) browser = "Firefox";
  else if (/Safari\//.test(ua) && !/Chrome\//.test(ua)) browser = "Safari";
  let os = "—";
  if (/Windows/.test(ua)) os = "Windows";
  else if (/Mac OS X|Macintosh/.test(ua)) os = "macOS";
  else if (/Android/.test(ua)) os = "Android";
  else if (/iPhone|iPad|iOS/.test(ua)) os = "iOS";
  else if (/Linux/.test(ua)) os = "Linux";
  return `${browser} · ${os}${isMobile ? " · Mobile" : ""}`;
}

/* ============================================================ ProviderIcon ============================================================ */

function ProviderIcon({ provider }: { provider: OAuthAccount["provider"] }) {
  if (provider === "google") {
    return (
      <svg viewBox="0 0 18 18" aria-hidden>
        <path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.49h4.84a4.14 4.14 0 0 1-1.8 2.71v2.26h2.91c1.7-1.57 2.69-3.88 2.69-6.62z" />
        <path fill="#34A853" d="M9 18c2.43 0 4.47-.81 5.96-2.18l-2.91-2.26c-.81.54-1.84.86-3.05.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A8.99 8.99 0 0 0 9 18z" />
        <path fill="#FBBC04" d="M3.97 10.71A5.41 5.41 0 0 1 3.68 9c0-.59.1-1.17.29-1.71V4.96H.96A8.99 8.99 0 0 0 0 9c0 1.45.35 2.82.96 4.04l3.01-2.33z" />
        <path fill="#EA4335" d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.58A8.99 8.99 0 0 0 9 0 8.99 8.99 0 0 0 .96 4.96l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58z" />
      </svg>
    );
  }
  if (provider === "apple") {
    return (
      <svg viewBox="0 0 18 18" fill="currentColor" aria-hidden style={{ color: "var(--text)" }}>
        <path d="M14.32 9.51c-.02-2.05 1.67-3.04 1.75-3.09-.95-1.39-2.43-1.58-2.96-1.6-1.26-.13-2.46.74-3.1.74-.65 0-1.63-.72-2.69-.7-1.38.02-2.66.8-3.37 2.04-1.44 2.49-.37 6.18 1.03 8.21.69.99 1.5 2.1 2.57 2.06 1.04-.04 1.43-.66 2.68-.66s1.6.66 2.69.64c1.11-.02 1.82-1 2.5-1.99.79-1.14 1.11-2.25 1.13-2.31-.03-.01-2.16-.83-2.18-3.29zM12.4 3.34c.57-.69.96-1.65.85-2.61-.83.04-1.83.55-2.42 1.24-.53.61-.99 1.59-.87 2.53.93.07 1.87-.47 2.44-1.16z" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 18 18" aria-hidden>
      <rect x="1" y="1" width="7.5" height="7.5" fill="#F25022" />
      <rect x="9.5" y="1" width="7.5" height="7.5" fill="#7FBA00" />
      <rect x="1" y="9.5" width="7.5" height="7.5" fill="#00A4EF" />
      <rect x="9.5" y="9.5" width="7.5" height="7.5" fill="#FFB900" />
    </svg>
  );
}
