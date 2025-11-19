"use client";

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";

type CheckRes = { ok: boolean; available?: boolean; message?: string };

export default function SignupPage() {
  // form state
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [pwd, setPwd] = useState("");
  const [pwd2, setPwd2] = useState("");
  const [terms, setTerms] = useState(false);

  // ui
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [hintEmail, setHintEmail] = useState<string | null>(null);
  const [hintUser, setHintUser] = useState<string | null>(null);
  const normalizedUser = useMemo(() => username.trim().toLowerCase(), [username]);

  // chiusura drawer mobile come nel login
  useEffect(() => {
    const details = document.querySelector<HTMLDetailsElement>("details.nav-mobile");
    if (!details) return;
    const close = () => { details.open = false; };
    details.querySelectorAll("a, button, .overlay").forEach(n => n.addEventListener("click", close));
    return () => details.querySelectorAll("a, button, .overlay").forEach(n => n.removeEventListener("click", close));
  }, []);

  // check disponibilità email
  useEffect(() => {
    const t = setTimeout(async () => {
      setHintEmail(null);
      if (!email) return;
      const r = await fetch(`/api/auth/check?email=${encodeURIComponent(email)}`);
      const j: CheckRes = await r.json();
      if (j.ok && j.available === false) setHintEmail("Questa email risulta già in uso");
    }, 400);
    return () => clearTimeout(t);
  }, [email]);

  // check disponibilità username
  useEffect(() => {
    const t = setTimeout(async () => {
      setHintUser(null);
      if (!normalizedUser) return;
      const r = await fetch(`/api/auth/check?username=${encodeURIComponent(normalizedUser)}`);
      const j: CheckRes = await r.json();
      if (j.ok && j.available === false) setHintUser("Username non disponibile");
    }, 400);
    return () => clearTimeout(t);
  }, [normalizedUser]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);

    if (!terms) return setErr("Devi accettare i Termini e l’Informativa privacy.");
    if (pwd !== pwd2) return setErr("Le password non coincidono.");

    setBusy(true);
    try {
      const res = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          username: normalizedUser,
          password: pwd,
        }),
      });
      const j = await res.json();
      if (!res.ok || !j?.ok) throw new Error(j?.error || "Registrazione fallita");

      // in dev: controlla il terminale per il link di verifica (MAIL_DEV_LOG=true)
      // qui ti mando al login (se il backend fa auto-login puoi rimandare a /console)
      window.location.href = "/console/login";
    } catch (e: any) {
      setErr(e?.message || "Errore sconosciuto");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main>
      {/* NAVBAR in vetro — identica al login */}
      <header className="site-header">
        <div className="container navbar">
          <div className="brand">
            <Image src="/tavo-logo.png" width={22} height={22} alt="Tavò" />
            <span>Tavò</span>
          </div>
          <nav className="nav-desktop">
            <Link href="/" className="btn">Torna alla home</Link>
            <Link href="/console/login" className="btn btn-primary">Accedi</Link>
          </nav>
          <details className="nav-mobile">
            <summary aria-label="Menu">
              <span className="burger"><i/><i/><i/></span>
            </summary>
            <div className="overlay" aria-hidden />
            <div className="drawer card">
              <Link className="btn" href="/">Torna alla home</Link>
              <Link className="btn btn-primary" href="/console/login">Accedi</Link>
            </div>
          </details>
        </div>
      </header>

      {/* HERO compatto — identico al login */}
      <section className="hero" style={{ padding: "80px 0 40px" }}>
        <div className="hero-bg" aria-hidden />
        <div className="container" style={{ textAlign: "center" }}>
          <h1 className="h1" style={{ marginBottom: 8 }}>Crea account</h1>
          <p className="lead" style={{ margin: 0 }}>
            Un unico account per gestire discoteche, staff e magazzino.
          </p>
        </div>
      </section>

      {/* CARD form */}
      <section className="section" style={{ paddingTop: 0 }}>
        <div className="container">
          <div className="card auth-card">
            <form onSubmit={onSubmit} className="form-grid" noValidate>
              <div className="stack-sm">
                {/* Email */}
                <label className="field" htmlFor="email">
                  <span className="label">Email</span>
                  <input
                    id="email"
                    name="email"
                    className="input"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    required
                    autoComplete="email"
                  />
                </label>
                {hintEmail && <p className="helper error">{hintEmail}</p>}

                {/* Username */}
                <label className="field" htmlFor="username">
                  <span className="label">Username</span>
                  <input
                    id="username"
                    name="username"
                    className="input"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="es. nightboss"
                    required
                    autoComplete="username"
                  />
                </label>
                {hintUser && <p className="helper error">{hintUser}</p>}

                {/* Password */}
                <label className="field" htmlFor="password">
                  <span className="label">Password</span>
                  <input
                    id="password"
                    name="password"
                    type="password"
                    className="input"
                    value={pwd}
                    onChange={(e) => setPwd(e.target.value)}
                    placeholder="Almeno 8 caratteri"
                    required
                    autoComplete="new-password"
                  />
                </label>

                {/* Conferma */}
                <label className="field" htmlFor="password2">
                  <span className="label">Conferma password</span>
                  <input
                    id="password2"
                    name="password2"
                    type="password"
                    className="input"
                    value={pwd2}
                    onChange={(e) => setPwd2(e.target.value)}
                    placeholder="Ripeti password"
                    required
                    autoComplete="new-password"
                  />
                </label>

                {/* Consensi */}
                <label className="field" style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <input
                    type="checkbox"
                    checked={terms}
                    onChange={(e) => setTerms(e.target.checked)}
                  />
                  <span className="label" style={{ margin: 0 }}>
                    Accetto i <a className="btn" href="#" onClick={(e)=>e.preventDefault()}>Termini</a> e l’{" "}
                    <a className="btn" href="#" onClick={(e)=>e.preventDefault()}>Informativa privacy</a>.
                  </span>
                </label>

                {/* Errori */}
                {err && <p className="helper error" role="alert">{err}</p>}

                {/* Submit */}
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={busy}
                  aria-busy={busy}
                  style={{ width: "100%", justifyContent: "center" }}
                >
                  {busy ? "Creazione..." : "Crea account e accedi"}
                </button>

                <p className="helper" style={{ textAlign: "center", marginTop: 8 }}>
                  Hai già un account? <Link href="/console/login" className="btn">Accedi</Link>
                </p>
              </div>
            </form>
          </div>
        </div>
      </section>

      {/* FOOTER identico */}
      <footer className="site-footer">
        <div className="container" style={{ display: "flex", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <Image src="/tavo-logo.png" width={18} height={18} alt="Tavò" />
            <span>Tavò</span>
          </div>
          <div style={{ color: "var(--muted)" }}>
            © {new Date().getFullYear()} Tavò — Il sistema dietro la notte.
          </div>
        </div>
      </footer>
    </main>
  );
}
