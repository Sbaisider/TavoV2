"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

type Props =
  | { state: "no-token" }
  | { state: "ready"; token: string; userEmail: string };

const cardStyle: React.CSSProperties = {
  maxWidth: "32rem",
  margin: "10vh auto 0",
  padding: "var(--space-6, 24px)",
  border: "1px solid var(--line, #2a2a2a)",
  borderRadius: "var(--r-l, 16px)",
  background: "var(--surface, #161616)",
  textAlign: "center",
};

export function InvitiClient(props: Props) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  if (props.state === "no-token") {
    return (
      <div style={cardStyle}>
        <h1 style={{ marginTop: 0 }}>Invito non valido</h1>
        <p style={{ color: "var(--muted, #999)" }}>
          Il link non contiene un token valido. Controlla di aver aperto il link completo ricevuto via email.
        </p>
        <Link href="/app">Vai all&apos;area personale</Link>
      </div>
    );
  }

  async function handleAccept() {
    if (props.state !== "ready") return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/invites/accept", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: props.token }),
        credentials: "include",
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.ok) {
        setDone(true);
        const slug = json.data?.tenantSlug as string | null;
        // Breve attesa per mostrare il successo, poi vai al club (o all'area personale).
        router.push(slug ? `/app/club/${slug}` : "/app");
        router.refresh();
        return;
      }
      const err = json?.error;
      setError(typeof err === "object" && err?.message ? err.message : typeof err === "string" ? err : "Impossibile accettare l'invito.");
    } catch {
      setError("Errore di connessione.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={cardStyle}>
      <h1 style={{ marginTop: 0 }}>Accetta l&apos;invito</h1>
      <p style={{ color: "var(--muted, #999)" }}>
        Stai per unirti a un club su Tavò con l&apos;account <strong>{props.userEmail}</strong>.
      </p>
      <p style={{ color: "var(--muted, #999)", fontSize: 13 }}>
        L&apos;invito deve corrispondere a questo indirizzo email ed essere già verificato.
      </p>
      {error ? <p style={{ color: "#f8b4b4" }}>{error}</p> : null}
      <button
        type="button"
        onClick={handleAccept}
        disabled={loading || done}
        style={{
          marginTop: "var(--space-4, 16px)",
          padding: "10px 20px",
          borderRadius: "var(--r-m, 10px)",
          border: "none",
          background: "var(--accent, #f5b921)",
          color: "#1a1a1a",
          fontWeight: 600,
          cursor: loading || done ? "default" : "pointer",
        }}
      >
        {done ? "Fatto, reindirizzo…" : loading ? "Accettazione…" : "Accetta invito"}
      </button>
    </div>
  );
}
