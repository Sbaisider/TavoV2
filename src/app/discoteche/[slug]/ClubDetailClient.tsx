"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";

type Club = {
  id: string;
  slug: string;
  displayName: string;
  logoAssetId: string | null;
  isPublished: boolean;
  createdAt: string;
};

type PrList = {
  id: string;
  name: string;
  visibility: string;
  eventId: string;
  createdAt: string;
};

type Signup = { id: string; prListId: string; userId: string; status: string; createdAt: string };

type Props = { club: Club; prLists: PrList[] };

export function ClubDetailClient({ club, prLists }: Props) {
  const router = useRouter();
  const [isLoggedIn, setIsLoggedIn] = useState<boolean | null>(null);
  const [signups, setSignups] = useState<Record<string, Signup | null>>({});
  const [joining, setJoining] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/auth/me", { credentials: "include" })
      .then((res) => res.json())
      .then((json) => {
        const ok = json.ok && json.data;
        setIsLoggedIn(!!ok);
        if (ok && prLists.length > 0) {
          return Promise.all(
            prLists.map((pr) =>
              fetch(`/api/pr-lists/${pr.id}/me`, { credentials: "include" })
                .then((r) => r.json())
                .then((j) => (j.ok && j.data?.signup ? j.data.signup : null))
            )
          );
        }
        return [];
      })
      .then((results) => {
        if (Array.isArray(results) && results.length === prLists.length) {
          const map: Record<string, Signup | null> = {};
          prLists.forEach((pr, i) => {
            map[pr.id] = results[i];
          });
          setSignups(map);
        }
      })
      .catch(() => setIsLoggedIn(false));
  }, [prLists]);

  async function handleJoin(prListId: string) {
    if (isLoggedIn === false) {
      router.push(`/accedi?next=${encodeURIComponent(`/discoteche/${club.slug}`)}`);
      return;
    }
    if (!isLoggedIn) return;
    setJoining(prListId);
    try {
      const res = await fetch(`/api/pr-lists/${prListId}/join`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pax: 1 }),
        credentials: "include",
      });
      const json = await res.json();
      if (json.ok && json.data?.signup) {
        setSignups((prev) => ({ ...prev, [prListId]: json.data.signup }));
      }
    } finally {
      setJoining(null);
    }
  }

  return (
    <section>
      {prLists.length === 0 ? (
        <p className="small" style={{ color: "var(--muted)" }}>
          Nessuna lista PR attiva al momento.
        </p>
      ) : (
        <div className="stack" style={{ gap: "var(--space-4)" }}>
          <h2 className="h2" style={{ fontSize: "1rem" }}>Liste PR</h2>
          <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
            {prLists.map((pr) => {
              const signup = signups[pr.id];
              const isInList = !!signup;
              const loading = joining === pr.id;
              return (
                <li
                  key={pr.id}
                  className="card panel"
                  style={{ padding: "var(--space-4)", marginBottom: "var(--space-3)" }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span className="small" style={{ fontWeight: 600 }}>{pr.name}</span>
                    {isInList ? (
                      <span className="small" style={{ color: "var(--muted)" }}>
                        In lista
                      </span>
                    ) : (
                      <button
                        type="button"
                        className="btn small"
                        disabled={loading || isLoggedIn === null}
                        onClick={() => handleJoin(pr.id)}
                      >
                        {loading ? "…" : "Entra in lista"}
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}
