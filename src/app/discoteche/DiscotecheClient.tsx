"use client";

import { useState, useEffect } from "react";
import Link from "next/link";

type Club = {
  id: string;
  slug: string;
  displayName: string;
  logoAssetId: string | null;
  isPublished: boolean;
  createdAt: string;
};

export function DiscotecheClient() {
  const [clubs, setClubs] = useState<Club[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");

  useEffect(() => {
    const params = new URLSearchParams();
    if (q.trim()) params.set("q", q.trim());
    fetch(`/api/public/clubs?${params.toString()}`)
      .then((res) => res.json())
      .then((json) => {
        if (json.ok && json.data?.clubs) setClubs(json.data.clubs);
        else setClubs([]);
      })
      .catch(() => setClubs([]))
      .finally(() => setLoading(false));
  }, [q]);

  if (loading) {
    return <p className="small" style={{ color: "var(--muted)" }}>Caricamento…</p>;
  }

  return (
    <section>
      <div style={{ marginBottom: "var(--space-6)" }}>
        <input
          type="search"
          placeholder="Cerca club..."
          value={q}
          onChange={(e) => setQ(e.target.value)}
          style={{
            maxWidth: 320,
            width: "100%",
            height: 46,
            padding: "0 var(--space-4)",
            fontSize: "1rem",
            color: "var(--text)",
            background: "var(--surface)",
            border: "1px solid var(--line)",
            borderRadius: "var(--r-m)",
          }}
        />
      </div>
      {clubs.length === 0 ? (
        <p className="small" style={{ color: "var(--muted)" }}>
          Nessun club pubblicato al momento.
        </p>
      ) : (
        <div
          className="grid-3"
          style={{ gap: "var(--space-6)", marginTop: "var(--space-4)" }}
        >
          {clubs.map((club) => (
            <Link
              key={club.id}
              href={`/discoteche/${club.slug}`}
              className="card panel"
              style={{
                padding: "var(--space-6)",
                textDecoration: "none",
                color: "inherit",
                display: "block",
              }}
            >
              <h3 className="h2" style={{ fontSize: "1.125rem" }}>{club.displayName}</h3>
              <p className="small" style={{ marginTop: "var(--space-2)", color: "var(--muted)" }}>
                Vedi dettagli e liste PR →
              </p>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
