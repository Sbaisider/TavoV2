"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import styles from "@/app/(auth)/auth.module.css";
import homeStyles from "@/app/home.module.css";

type MeData = {
  user: { id: string; email: string; displayName: string };
  tenant: { id: string; name: string; slug: string };
  role: string;
  emailVerified: boolean;
  totpEnabled: boolean;
};

export default function SicurezzaPage() {
  const router = useRouter();
  const [me, setMe] = useState<MeData | null>(null);
  const [loading, setLoading] = useState(true);
  const [resendLoading, setResendLoading] = useState(false);
  const [resendSent, setResendSent] = useState(false);

  const [twoFAMode, setTwoFAMode] = useState<"idle" | "setup" | "enable" | "disable">("idle");
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [totpCode, setTotpCode] = useState("");
  const [totpError, setTotpError] = useState<string | null>(null);
  const [totpLoading, setTotpLoading] = useState(false);

  useEffect(() => {
    fetch("/api/auth/me", { credentials: "include" })
      .then((res) => res.json())
      .then((json) => {
        if (json.ok && json.data) setMe(json.data);
        else router.replace("/accedi");
      })
      .catch(() => router.replace("/accedi"))
      .finally(() => setLoading(false));
  }, [router]);

  async function handleResend() {
    setResendLoading(true);
    setTotpError(null);
    try {
      const res = await fetch("/api/auth/email/resend", { method: "POST", credentials: "include" });
      const json = await res.json();
      if (json.ok) setResendSent(true);
    } finally {
      setResendLoading(false);
    }
  }

  async function handle2FASetup() {
    setTwoFAMode("setup");
    setTotpError(null);
    setQrDataUrl(null);
    try {
      const res = await fetch("/api/auth/2fa/setup", { credentials: "include" });
      const json = await res.json();
      if (!json.ok) {
        if (json.error?.code === "EMAIL_NOT_VERIFIED") {
          setTotpError("Verifica prima il tuo indirizzo email.");
          setTwoFAMode("idle");
          return;
        }
        setTotpError(json.error?.message ?? "Errore");
        setTwoFAMode("idle");
        return;
      }
      setQrDataUrl(json.data.qrDataUrl);
      setTwoFAMode("enable");
    } catch {
      setTotpError("Errore di connessione");
      setTwoFAMode("idle");
    }
  }

  async function handle2FAEnable() {
    if (!totpCode.trim() || totpCode.length !== 6) {
      setTotpError("Inserisci il codice a 6 cifre.");
      return;
    }
    setTotpLoading(true);
    setTotpError(null);
    try {
      const res = await fetch("/api/auth/2fa/enable", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: totpCode.trim() }),
        credentials: "include",
      });
      const json = await res.json();
      if (!json.ok) {
        setTotpError(json.error?.message ?? "Codice non valido");
        return;
      }
      setTwoFAMode("idle");
      setTotpCode("");
      setQrDataUrl(null);
      if (me) setMe({ ...me, totpEnabled: true });
    } catch {
      setTotpError("Errore di connessione");
    } finally {
      setTotpLoading(false);
    }
  }

  async function handle2FADisable() {
    if (!totpCode.trim() || totpCode.length !== 6) {
      setTotpError("Inserisci il codice a 6 cifre.");
      return;
    }
    setTotpLoading(true);
    setTotpError(null);
    try {
      const res = await fetch("/api/auth/2fa/disable", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: totpCode.trim() }),
        credentials: "include",
      });
      const json = await res.json();
      if (!json.ok) {
        setTotpError(json.error?.message ?? "Codice non valido");
        return;
      }
      setTwoFAMode("idle");
      setTotpCode("");
      if (me) setMe({ ...me, totpEnabled: false });
    } catch {
      setTotpError("Errore di connessione");
    } finally {
      setTotpLoading(false);
    }
  }

  if (loading || !me) {
    return (
      <div className={homeStyles.shell}>
        <main className={homeStyles.page}>
          <div className="container" style={{ paddingTop: "var(--space-12)" }}>
            <p className="lead">Caricamento…</p>
          </div>
        </main>
      </div>
    );
  }

  const canEditSecurity = me.emailVerified;

  return (
    <div className={homeStyles.shell}>
      <div className={homeStyles.bgGlow}>
        <span className={homeStyles.bgGlowGlobe} aria-hidden />
      </div>
      <main className={homeStyles.page}>
        <div className="container" style={{ paddingTop: "var(--space-12)", maxWidth: "560px" }}>
          <Link href="/" className={styles.footer} style={{ display: "inline-block", marginBottom: "var(--space-6)" }}>
            ← Torna alla home
          </Link>
          <h1 className={`h1 ${styles.title}`}>Sicurezza</h1>

          <section className="panel" style={{ marginTop: "var(--space-6)" }}>
            <h2 className="h2" style={{ fontSize: "1.1rem", marginBottom: "var(--space-4)" }}>
              Email
            </h2>
            <p className="small" style={{ marginBottom: "var(--space-3)" }}>
              {me.emailVerified ? "Indirizzo verificato." : "Indirizzo non ancora verificato."}
            </p>
            {!me.emailVerified && (
              <>
                <button
                  type="button"
                  onClick={handleResend}
                  disabled={resendLoading}
                  className="btn btn-primary"
                  style={{ marginTop: "var(--space-2)" }}
                >
                  {resendLoading ? "Invio…" : resendSent ? "Email inviata" : "Invia email di verifica"}
                </button>
                {resendSent && (
                  <p className="small" style={{ marginTop: "var(--space-2)", color: "var(--muted)" }}>
                    Controlla la casella (anche spam).
                  </p>
                )}
              </>
            )}
          </section>

          <section className="panel" style={{ marginTop: "var(--space-6)" }}>
            <h2 className="h2" style={{ fontSize: "1.1rem", marginBottom: "var(--space-4)" }}>
              Autenticazione a due fattori (2FA)
            </h2>
            {!canEditSecurity && (
              <p className="small" style={{ color: "var(--muted)", marginBottom: "var(--space-3)" }}>
                Verifica l&apos;email per attivare o disattivare la 2FA.
              </p>
            )}
            {me.totpEnabled ? (
              <>
                <p className="small" style={{ marginBottom: "var(--space-3)" }}>
                  2FA attiva. Inserisci il codice attuale per disattivarla.
                </p>
                {twoFAMode === "disable" ? (
                  <div className={styles.form}>
                    <div className={styles.field}>
                      <label htmlFor="totp-disable" className={styles.label}>Codice a 6 cifre</label>
                      <input
                        id="totp-disable"
                        type="text"
                        inputMode="numeric"
                        value={totpCode}
                        onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                        className={styles.input}
                        placeholder="000000"
                        maxLength={6}
                      />
                    </div>
                    {totpError && <div role="alert" className={styles.errorBox}>{totpError}</div>}
                    <div style={{ display: "flex", gap: "var(--space-3)", marginTop: "var(--space-2)" }}>
                      <button
                        type="button"
                        onClick={handle2FADisable}
                        disabled={totpLoading || totpCode.length !== 6}
                        className={styles.submitBtn}
                      >
                        {totpLoading ? "Verifica…" : "Disattiva 2FA"}
                      </button>
                      <button
                        type="button"
                        onClick={() => { setTwoFAMode("idle"); setTotpCode(""); setTotpError(null); }}
                        className="btn"
                      >
                        Annulla
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setTwoFAMode("disable")}
                    disabled={!canEditSecurity}
                    className="btn"
                  >
                    Disattiva 2FA
                  </button>
                )}
              </>
            ) : (
              <>
                {twoFAMode === "idle" && (
                  <button
                    type="button"
                    onClick={handle2FASetup}
                    disabled={!canEditSecurity}
                    className="btn btn-primary"
                  >
                    Attiva 2FA
                  </button>
                )}
                {(twoFAMode === "setup" || twoFAMode === "enable") && qrDataUrl && (
                  <div className={styles.form}>
                    <p className="small" style={{ marginBottom: "var(--space-3)" }}>
                      Scansiona il QR con la tua app (Google Authenticator, Authy, ecc.) e inserisci il codice.
                    </p>
                    <div style={{ marginBottom: "var(--space-4)" }}>
                      <img src={qrDataUrl} alt="QR code 2FA" width={200} height={200} />
                    </div>
                    <div className={styles.field}>
                      <label htmlFor="totp-enable" className={styles.label}>Codice a 6 cifre</label>
                      <input
                        id="totp-enable"
                        type="text"
                        inputMode="numeric"
                        value={totpCode}
                        onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                        className={styles.input}
                        placeholder="000000"
                        maxLength={6}
                      />
                    </div>
                    {totpError && <div role="alert" className={styles.errorBox}>{totpError}</div>}
                    <div style={{ display: "flex", gap: "var(--space-3)", marginTop: "var(--space-2)" }}>
                      <button
                        type="button"
                        onClick={handle2FAEnable}
                        disabled={totpLoading || totpCode.length !== 6}
                        className={styles.submitBtn}
                      >
                        {totpLoading ? "Verifica…" : "Attiva 2FA"}
                      </button>
                      <button
                        type="button"
                        onClick={() => { setTwoFAMode("idle"); setTotpCode(""); setQrDataUrl(null); setTotpError(null); }}
                        className="btn"
                      >
                        Annulla
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
