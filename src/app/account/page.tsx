// src/app/account/page.tsx
/*
TEST MANUALE:
1. Apri /account da anonimo -> redirect a /console/login?returnTo=/account
2. Apri /account da loggato -> mostra sezione "Zona" con input
3. Inserisci city e salva -> feedback "Salvato"
4. Vai su /app -> lista filtrata per city dal profilo
*/
"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

export default function AccountPage() {
  const router = useRouter();
  const [isLoggedIn, setIsLoggedIn] = useState<boolean | null>(null);
  const [city, setCity] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    checkAuth();
  }, []);

  async function checkAuth() {
    try {
      const meRes = await fetch("/api/me", { cache: "no-store" });
      const meJson = await meRes.json();

      if (!meRes.ok || !meJson?.ok) {
        router.push("/console/login?returnTo=/account");
        return;
      }

      setIsLoggedIn(true);
      loadProfile();
    } catch {
      router.push("/console/login?returnTo=/account");
    }
  }

  async function loadProfile() {
    try {
      const res = await fetch("/api/me/profile", { cache: "no-store" });
      const json = await res.json();

      if (res.ok && json?.ok) {
        setCity(json.data?.profile?.city || "");
      }
    } catch (err) {
      console.error("Failed to load profile:", err);
    }
  }

  async function handleSave() {
    try {
      setSaving(true);
      setError(null);
      setSaved(false);

      const res = await fetch("/api/me/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          city: city.trim() || null,
        }),
      });

      const json = await res.json();

      if (!res.ok || !json?.ok) {
        setError(json?.error?.message || "Errore nel salvataggio");
        return;
      }

      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (err) {
      setError("Errore di rete");
    } finally {
      setSaving(false);
    }
  }

  if (isLoggedIn === null) {
    return (
      <div className="container" style={{ padding: 24 }}>
        <p className="helper">Caricamento...</p>
      </div>
    );
  }

  return (
    <div className="container" style={{ padding: 24, maxWidth: 600 }}>
      <div className="stack-lg">
        <header className="stack-sm">
          <h1 className="h1">Account</h1>
          <p className="lead">Gestisci le tue impostazioni</p>
        </header>

        {/* Sezione Zona */}
        <section className="card panel">
          <div className="card-body stack-md">
            <div className="stack-sm">
              <h2 className="h3" style={{ margin: 0 }}>Zona</h2>
              <p className="helper">
                Imposta la tua zona per filtrare discoteche e eventi
              </p>
            </div>

            <div className="stack-sm">
              <label className="label" htmlFor="city-input">
                Città/Zona
              </label>
              <input
                id="city-input"
                type="text"
                placeholder="Es: Milano, Roma..."
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="input"
                style={{ minHeight: "44px" }}
              />
            </div>

            {error && (
              <div className="alert alert-danger" role="alert">
                {error}
              </div>
            )}

            {saved && (
              <div className="alert" style={{ backgroundColor: "var(--success, #d4edda)", color: "var(--success-text, #155724)" }}>
                Salvato
              </div>
            )}

            <button
              onClick={handleSave}
              disabled={saving}
              className="btn btn-primary"
              style={{ minHeight: "44px" }}
            >
              {saving ? "Salvataggio..." : "Salva"}
            </button>
          </div>
        </section>

        {/* Link utili */}
        <div className="stack-sm">
          <Link href="/hub" className="link-btn">
            ← Torna all&apos;hub
          </Link>
          <Link href="/app" className="link-btn">
            Vai all&apos;area clienti →
          </Link>
        </div>
      </div>
    </div>
  );
}
