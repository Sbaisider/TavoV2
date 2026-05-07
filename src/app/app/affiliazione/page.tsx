"use client";

import { useState, useEffect } from "react";
import Link from "next/link";

type AffiliationStatus = "PENDING" | "APPROVED" | "REJECTED" | null;

export default function AffiliazionePage() {
  const [status, setStatus] = useState<AffiliationStatus>(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const [clubName, setClubName] = useState("");
  const [city, setCity] = useState("");
  const [address, setAddress] = useState("");
  const [instagram, setInstagram] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [noteFromUser, setNoteFromUser] = useState("");
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    function load() {
      fetch("/api/me/affiliation-status", { credentials: "include", cache: "no-store" })
        .then((res) => res.json())
        .then((json) => {
          if (cancelled || !json.ok) return;
          const req = json.data?.request;
          setStatus(req?.status ?? null);
        })
        .finally(() => {
          if (!cancelled) setStatusLoading(false);
        });
    }
    load();
    const onFocus = () => load();
    window.addEventListener("focus", onFocus);
    return () => {
      cancelled = true;
      window.removeEventListener("focus", onFocus);
    };
  }, [success]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!clubName.trim()) {
      setError("Nome del locale è obbligatorio");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/affiliations/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clubName: clubName.trim(),
          city: city.trim() || undefined,
          address: address.trim() || undefined,
          instagram: instagram.trim() || undefined,
          contactPhone: contactPhone.trim() || undefined,
          noteFromUser: noteFromUser.trim() || undefined,
        }),
        credentials: "include",
      });
      const json = await res.json();
      if (json.ok) {
        setSuccess(true);
      } else {
        const msg =
          json.error?.message ??
          (typeof json.error === "string" ? json.error : "Errore nell'invio");
        setError(msg);
      }
    } catch {
      setError("Errore di connessione");
    } finally {
      setLoading(false);
    }
  }

  if (statusLoading) {
    return (
      <main style={{ padding: "var(--space-8)", maxWidth: 480 }}>
        <p className="small" style={{ color: "var(--muted)" }}>Caricamento…</p>
      </main>
    );
  }

  if (status === "PENDING") {
    return (
      <main style={{ padding: "var(--space-8)", maxWidth: 480 }}>
        <div className="panel" style={{ padding: "var(--space-6)" }}>
          <h2 className="h2">Richiesta in revisione</h2>
          <p className="small" style={{ marginTop: "var(--space-3)", color: "var(--muted)" }}>
            La tua richiesta di affiliazione è in revisione. Ti contatteremo quando sarà stata esaminata.
          </p>
          <Link href="/app" className="btn" style={{ marginTop: "var(--space-6)", display: "inline-block" }}>
            Torna alla home
          </Link>
        </div>
      </main>
    );
  }

  if (status === "APPROVED") {
    return (
      <main style={{ padding: "var(--space-8)", maxWidth: 480 }}>
        <div className="panel" style={{ padding: "var(--space-6)" }}>
          <h2 className="h2">Affiliazione approvata</h2>
          <p className="small" style={{ marginTop: "var(--space-3)", color: "var(--muted)" }}>
            La tua richiesta è stata approvata. Puoi accedere agli strumenti del tuo locale dalla home.
          </p>
          <Link href="/app" className="btn" style={{ marginTop: "var(--space-6)", display: "inline-block" }}>
            Vai alla home
          </Link>
        </div>
      </main>
    );
  }

  // status === "REJECTED" or null: show form (user can submit again after rejection)
  return (
    <main style={{ padding: "var(--space-8)", maxWidth: 480 }}>
      <Link href="/app" className="nav-link small" style={{ display: "inline-block", marginBottom: "var(--space-6)" }}>
        ← Torna
      </Link>
      <h1 className="h1">Richiedi affiliazione</h1>
      <p className="small" style={{ marginTop: "var(--space-2)", color: "var(--muted)" }}>
        Compila il modulo per richiedere l&apos;affiliazione del tuo locale a Tavò.
      </p>
      {status === "REJECTED" && (
        <p className="small" style={{ marginTop: "var(--space-4)", padding: "var(--space-3)", background: "rgba(245, 185, 33, 0.1)", borderRadius: "var(--r-m)" }}>
          La tua precedente richiesta è stata rifiutata. Puoi inviare una nuova richiesta. Controlla le <Link href="/app/notifiche" className="nav-link">notifiche</Link> per eventuali dettagli.
        </p>
      )}
      <form onSubmit={handleSubmit} className="stack" style={{ marginTop: "var(--space-6)", gap: "var(--space-4)" }}>
        {error && (
          <div role="alert" style={{ padding: "var(--space-3)", background: "rgba(220, 50, 50, 0.15)", borderRadius: "var(--r-m)", fontSize: 14 }}>
            {error}
          </div>
        )}
        <div>
          <label htmlFor="clubName" className="small" style={{ display: "block", marginBottom: "var(--space-2)", fontWeight: 600 }}>
            Nome del locale *
          </label>
          <input
            id="clubName"
            type="text"
            value={clubName}
            onChange={(e) => setClubName(e.target.value)}
            required
            style={{
              width: "100%",
              padding: "var(--space-3) var(--space-4)",
              fontSize: 16,
              color: "var(--text)",
              background: "var(--surface)",
              border: "1px solid var(--line)",
              borderRadius: "var(--r-m)",
            }}
          />
        </div>
        <div>
          <label htmlFor="city" className="small" style={{ display: "block", marginBottom: "var(--space-2)" }}>
            Città
          </label>
          <input
            id="city"
            type="text"
            value={city}
            onChange={(e) => setCity(e.target.value)}
            style={{
              width: "100%",
              padding: "var(--space-3) var(--space-4)",
              fontSize: 16,
              color: "var(--text)",
              background: "var(--surface)",
              border: "1px solid var(--line)",
              borderRadius: "var(--r-m)",
            }}
          />
        </div>
        <div>
          <label htmlFor="address" className="small" style={{ display: "block", marginBottom: "var(--space-2)" }}>
            Indirizzo
          </label>
          <input
            id="address"
            type="text"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            style={{
              width: "100%",
              padding: "var(--space-3) var(--space-4)",
              fontSize: 16,
              color: "var(--text)",
              background: "var(--surface)",
              border: "1px solid var(--line)",
              borderRadius: "var(--r-m)",
            }}
          />
        </div>
        <div>
          <label htmlFor="instagram" className="small" style={{ display: "block", marginBottom: "var(--space-2)" }}>
            Instagram
          </label>
          <input
            id="instagram"
            type="text"
            value={instagram}
            onChange={(e) => setInstagram(e.target.value)}
            placeholder="@..."
            style={{
              width: "100%",
              padding: "var(--space-3) var(--space-4)",
              fontSize: 16,
              color: "var(--text)",
              background: "var(--surface)",
              border: "1px solid var(--line)",
              borderRadius: "var(--r-m)",
            }}
          />
        </div>
        <div>
          <label htmlFor="contactPhone" className="small" style={{ display: "block", marginBottom: "var(--space-2)" }}>
            Telefono di contatto
          </label>
          <input
            id="contactPhone"
            type="tel"
            value={contactPhone}
            onChange={(e) => setContactPhone(e.target.value)}
            style={{
              width: "100%",
              padding: "var(--space-3) var(--space-4)",
              fontSize: 16,
              color: "var(--text)",
              background: "var(--surface)",
              border: "1px solid var(--line)",
              borderRadius: "var(--r-m)",
            }}
          />
        </div>
        <div>
          <label htmlFor="noteFromUser" className="small" style={{ display: "block", marginBottom: "var(--space-2)" }}>
            Note (opzionale)
          </label>
          <textarea
            id="noteFromUser"
            value={noteFromUser}
            onChange={(e) => setNoteFromUser(e.target.value)}
            rows={3}
            style={{
              width: "100%",
              padding: "var(--space-3) var(--space-4)",
              fontSize: 16,
              color: "var(--text)",
              background: "var(--surface)",
              border: "1px solid var(--line)",
              borderRadius: "var(--r-m)",
              resize: "vertical",
            }}
          />
        </div>
        <button type="submit" className="btn" disabled={loading}>
          {loading ? "Invio…" : "Invia richiesta"}
        </button>
      </form>
    </main>
  );
}
