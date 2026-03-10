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

export function ClubsPreview() {
  const [clubs, setClubs] = useState<Club[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/public/clubs?limit=6")
      .then((res) => res.json())
      .then((json) => {
        if (json.ok && json.data?.clubs) setClubs(json.data.clubs);
        else setClubs([]);
      })
      .catch(() => setClubs([]))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <section className="section-sm">
        <div className="container">
          <h2 className="h2 stack">Discoteche affiliate</h2>
          <p className="small" style={{ marginTop: "var(--space-4)", color: "var(--muted)" }}>
            Caricamento…
          </p>
        </div>
      </section>
    );
  }

  if (clubs.length === 0) return null;

  return (
    <section className="section-sm">
      <div className="container">
        <h2 className="h2 stack">Discoteche affiliate</h2>
        <p className="small" style={{ marginTop: "var(--space-2)", color: "var(--muted)" }}>
          Scopri i club su Tavò e richiedi l&apos;accesso alle liste PR
        </p>
        <div
          className="grid-3"
          style={{ gap: "var(--space-6)", marginTop: "var(--space-6)" }}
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
                Vedi dettagli →
              </p>
            </Link>
          ))}
        </div>
        <div style={{ marginTop: "var(--space-6)", textAlign: "center" }}>
          <Link href="/discoteche" className="btn">
            Vedi tutte
          </Link>
        </div>
      </div>
    </section>
  );
}
