"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function TwoFAPage() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);

    const twofaToken = sessionStorage.getItem("tavo_twofa_token");
    if (!twofaToken) {
      // niente token → torna al login
      router.push("/console/login");
      return;
    }

    setLoading(true);
    try {
      const r = await fetch("/api/auth/2fa/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, twofaToken }),
      });

      const j = await r.json();

      if (!r.ok || !j?.ok) {
        setErr(j?.error || "Errore durante la verifica del codice.");
        setLoading(false);
        return;
      }

      // pulisco il token temporaneo
      sessionStorage.removeItem("tavo_twofa_token");
      router.push("/console");
    } catch {
      setErr("Errore di rete. Riprova.");
      setLoading(false);
    }
  }

  return (
    <main>
      <div className="disco-bg" aria-hidden>
        <div className="layer" />
        <div className="flare" />
      </div>

      <div
        className="container"
        style={{
          paddingTop: 96,
          paddingBottom: 48,
          position: "relative",
          zIndex: 1,
          maxWidth: 520,
        }}
      >
        <section className="card panel">
          <div className="card-body stack-md">
            <header className="stack-xs">
              <h1 className="h3">Verifica in due passaggi</h1>
              <p className="helper">
                Inserisci il codice a 6 cifre generato dalla tua app di
                autenticazione (Google Authenticator, 1Password, ecc.).
              </p>
            </header>

            <form className="stack-sm" onSubmit={handleSubmit}>
              <label className="stack-xs">
                <span className="label">Codice 2FA</span>
                <input
                  className="input"
                  type="text"
                  inputMode="numeric"
                  pattern="\d*"
                  maxLength={6}
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="000000"
                  required
                />
              </label>

              {err && (
                <p className="helper" style={{ color: "#ff6b6b" }}>
                  {err}
                </p>
              )}

              <button
                type="submit"
                className="btn btn-primary"
                disabled={loading}
              >
                {loading ? "Verifico..." : "Conferma"}
              </button>
            </form>

            <p className="helper">
              Non vedi il codice? Torna al{" "}
              <a href="/console/login" className="link-btn">
                login
              </a>{" "}
              e ripeti l’accesso.
            </p>
          </div>
        </section>
      </div>
    </main>
  );
}
