"use client";

import { useState, useId, useEffect, type FormEvent } from "react";
import Link from "next/link";
import Image from "next/image";
import { useSearchParams } from "next/navigation";

export default function LoginPage() {
  const searchParams = useSearchParams();
  const [username, setU] = useState("");
  const [password, setP] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [pendingEmail, setPendingEmail] = useState<string | null>(null); // per reinvio

  // Gestisci reason parameter
  useEffect(() => {
    const reason = searchParams?.get("reason");
    if (reason === "invalid_token") {
      setError("Sessione scaduta o invalida. Effettua nuovamente il login.");
    } else if (reason === "no_session") {
      setError("Accesso richiesto. Effettua il login per continuare.");
    }
  }, [searchParams]);

  const uidUser = useId();
  const uidPass = useId();

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (loading) return;

    setError(null);
    setPendingEmail(null);
    setLoading(true);

    try {
      const r = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: username.trim(), password }),
      });

      const j = await r.json();

      // errore lato server / login fallito
      if (!r.ok || !j?.ok) {
        // troppi tentativi (rate limit)
        if (j?.error === "TOO_MANY_ATTEMPTS" && j?.retryAfter) {
          const sec = Number(j.retryAfter) || 0;
          setError(
            `Troppi tentativi di accesso. Riprova tra ${sec} secondi.`
          );
          return;
        }

        if (j?.error === "EMAIL_NOT_VERIFIED") {
          setPendingEmail(j?.email || null);
          setError(
            "Devi confermare l’email. Controlla la posta oppure reinvia la mail."
          );
        } else {
          setError(
            humanizeError(j?.error) ||
              j?.error?.message ||
              "Credenziali non valide"
          );
        }
        return;
      }

      // 2FA ATTIVA → step 2
      if (j.need2FA && j.twofaToken) {
        // salviamo il token temporaneo solo in sessionStorage
        sessionStorage.setItem("tavo_twofa_token", j.twofaToken as string);
        window.location.href = "/console/2fa";
        return;
      }

      // Login normale (no 2FA): vai al dispatcher /console
      window.location.href = "/console";
    } catch {
      setError("Connessione non disponibile");
    } finally {
      setLoading(false);
    }
  }

  async function resendVerify() {
    if (!pendingEmail) return;
    try {
      await fetch("/api/auth/resend-verify", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: pendingEmail }),
      });
      alert("Ti abbiamo rinviato la mail di verifica.");
    } catch {
      alert("Errore nel reinvio. Riprova più tardi.");
    }
  }

  return (
    <main>
      <div className="disco-bg" aria-hidden>
        <div className="layer" />
        <div className="flare" />
      </div>

      {/* HEADER */}
      <header className="site-header">
        <div className="container navbar">
          <div className="nav-right">
            <Link href="/" className="nav-link">
              Torna alla home
            </Link>
            <Link href="/tenants/register" className="nav-btn">
              Registrati
            </Link>
          </div>

          <details className="nav-mobile">
            <summary aria-label="Menu">
              <span className="burger">
                <i />
                <i />
                <i />
              </span>
            </summary>
            <div className="overlay" aria-hidden />
            <div className="drawer glass">
              <Link href="/" className="nav-link">
                Torna alla home
              </Link>
              <Link
                href="/tenants/register"
                className="btn btn-primary"
                style={{ justifyContent: "center" }}
              >
                Registrati
              </Link>
            </div>
          </details>
        </div>
      </header>

      {/* HERO */}
      <section className="hero" style={{ padding: "80px 0 40px" }}>
        <div className="hero-bg" aria-hidden />
        <div className="container" style={{ textAlign: "center" }}>
          <Image
            src="/tavo-logo.png"
            alt=""
            width={100}
            height={100}
            className="hero-logo"
          />
          <h1 className="h1" style={{ marginBottom: 0 }}>
            Accedi
          </h1>
          <p className="lead" style={{ margin: 0 }}>
            Entra nella console Tavò
          </p>
        </div>

        <div className="container">
          <div className="glass auth-card">
            <form
              onSubmit={onSubmit}
              className="form-grid"
              noValidate
              aria-describedby={error ? "login-error" : undefined}
            >
              <div className="stack-sm">
                <label className="field" htmlFor={uidUser}>
                  <span className="label">Username o email</span>
                  <input
                    id={uidUser}
                    name="username"
                    className="input"
                    value={username}
                    onChange={(e) => setU(e.target.value)}
                    autoComplete="username"
                    placeholder="es. admin"
                    required
                  />
                </label>

                <label className="field" htmlFor={uidPass}>
                  <span className="label">Password</span>
                  <input
                    id={uidPass}
                    name="password"
                    type="password"
                    className="input"
                    value={password}
                    onChange={(e) => setP(e.target.value)}
                    autoComplete="current-password"
                    placeholder="••••••••"
                    required
                    aria-invalid={!!error}
                  />
                </label>

                {error && (
                  <p
                    id="login-error"
                    className="helper error"
                    role="alert"
                    style={{ marginTop: 4 }}
                  >
                    {error}
                  </p>
                )}

                {pendingEmail && (
                  <button
                    type="button"
                    className="btn"
                    onClick={resendVerify}
                    style={{ width: "100%", justifyContent: "center" }}
                  >
                    Reinvia mail di verifica
                  </button>
                )}

                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={loading || !username.trim() || !password}
                  aria-busy={loading}
                  style={{ width: "100%", justifyContent: "center" }}
                >
                  {loading ? "Accesso..." : "Accedi"}
                </button>

                <p
                  className="helper"
                  style={{ textAlign: "center", marginTop: 8 }}
                >
                  Problemi di accesso?{" "}
                  <a href="mailto:tavo.tech.night@gmail.com">
                    info@tavoclub.it
                  </a>
                </p>

                <p
                  className="helper"
                  style={{ textAlign: "center", marginTop: 4 }}
                >
                  Sei una discoteca?{" "}
                  <Link href="/tenants/register">Registrati qui</Link>
                </p>

                <p
                  className="helper"
                  style={{ textAlign: "center", marginTop: 8 }}
                >
                  <Link href="/hub">Area clienti</Link>
                </p>
              </div>
            </form>
          </div>
        </div>
      </section>
    </main>
  );
}

function humanizeError(code?: unknown): string | null {
  if (typeof code !== "string") return null;
  switch (code) {
    case "MISSING_CREDENTIALS":
      return "Inserisci username e password.";
    case "INVALID_LOGIN":
      return "Credenziali non valide.";
    case "EMAIL_NOT_VERIFIED":
      return "Devi confermare l’email.";
    case "NETWORK_ERROR":
      return "Problema di rete. Riprova.";
    default:
      return null;
  }
}
