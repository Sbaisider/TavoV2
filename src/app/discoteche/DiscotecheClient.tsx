"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import styles from "./discoteche.module.css";

type Club = {
  id: string;
  slug: string;
  displayName: string;
  logoAssetId: string | null;
  isPublished: boolean;
  createdAt: string;
};

type SortMode = "name-asc" | "name-desc" | "recent" | "oldest";

function monogram(name: string): string {
  const t = name.trim();
  if (!t) return "?";
  return t[0]!.toUpperCase();
}

function formatListedDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString("it-IT", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  } catch {
    return "";
  }
}

export function DiscotecheClient() {
  const [clubs, setClubs] = useState<Club[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<SortMode>("name-asc");
  useEffect(() => {
    let cancelled = false;
    fetch("/api/public/clubs?limit=200")
      .then((res) => res.json())
      .then((json) => {
        if (cancelled) return;
        if (json.ok && json.data?.clubs) setClubs(json.data.clubs as Club[]);
        else setClubs([]);
      })
      .catch(() => {
        if (!cancelled) setClubs([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();

    let rows = clubs.filter((c) => {
      if (needle) {
        const hay = `${c.displayName} ${c.slug}`.toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });

    const sorted = [...rows];
    switch (sort) {
      case "name-desc":
        sorted.sort((a, b) => b.displayName.localeCompare(a.displayName, "it"));
        break;
      case "recent":
        sorted.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        break;
      case "oldest":
        sorted.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
        break;
      default:
        sorted.sort((a, b) => a.displayName.localeCompare(b.displayName, "it"));
    }
    return sorted;
  }, [clubs, q, sort]);

  function resetFilters() {
    setQ("");
    setSort("name-asc");
  }

  const filtersActive = q.trim() !== "" || sort !== "name-asc";

  return (
    <>
      <div className={styles.shell}>
        {!loading && clubs.length > 0 ? (
          <div className={styles.toolbarStrip}>
            <div className={styles.toolbar}>
              <div className={styles.searchWrap}>
                <label className={styles.fieldLabel} htmlFor="discoteche-search">
                  Cerca
                </label>
                <input
                  id="discoteche-search"
                  type="search"
                  className={styles.search}
                  placeholder="Nome club o parte dello slug…"
                  value={q}
                  autoComplete="off"
                  onChange={(e) => setQ(e.target.value)}
                />
              </div>
              <div className={styles.controlGroup}>
                <label className={styles.fieldLabel} htmlFor="discoteche-sort">
                  Ordina
                </label>
                <select
                  id="discoteche-sort"
                  className={styles.select}
                  value={sort}
                  onChange={(e) => setSort(e.target.value as SortMode)}
                >
                  <option value="name-asc">Nome A → Z</option>
                  <option value="name-desc">Nome Z → A</option>
                  <option value="recent">Più recenti in piattaforma</option>
                  <option value="oldest">Meno recenti in piattaforma</option>
                </select>
              </div>
            </div>
          </div>
        ) : null}

        <header className={styles.header}>
          <div className={styles.headerMain}>
            <p className={styles.kicker}>Vetrina Tavò</p>
            <h1 className={styles.title}>Discoteche affiliate</h1>
            <p className={styles.lead}>Scopri i club su Tavò e le loro liste PR.</p>
          </div>
          {!loading ? (
            <div className={styles.headerAside}>
              <span className={styles.stat}>
                {clubs.length === 0
                  ? "Nessun locale pubblicato"
                  : clubs.length === 1
                    ? "1 locale"
                    : `${clubs.length} locali`}
              </span>
              {clubs.length > 0 ? (
                <span className={styles.badge}>
                  {filtered.length === 1 ? "1 in elenco" : `${filtered.length} in elenco`}
                </span>
              ) : null}
            </div>
          ) : null}
        </header>

        <div className={styles.body}>
          {loading ? (
            <>
              <p className={styles.loading} role="status">
                Caricamento elenco…
              </p>
              <div className={styles.skeletonGrid} aria-hidden>
                {[1, 2, 3, 4, 5, 6].map((i) => (
                  <div key={i} className={styles.skeletonCard} />
                ))}
              </div>
            </>
          ) : clubs.length === 0 ? (
            <div className={styles.empty}>
              <p className={styles.emptyTitle}>Nessun club pubblicato</p>
              <p className={styles.emptyText}>Torna più tardi per vedere i locali affiliati su Tavò.</p>
            </div>
          ) : (
            <>
              {filtered.length > 0 && filtered.length < clubs.length ? (
                <p className={styles.hint}>
                  Mostrando {filtered.length} di {clubs.length} locali.
                  {filtersActive ? (
                    <>
                      {" "}
                      <button type="button" className={styles.resetBtn} onClick={resetFilters}>
                        Reimposta filtri
                      </button>
                    </>
                  ) : null}
                </p>
              ) : null}

              {filtered.length === 0 ? (
                <div className={styles.empty}>
                  <p className={styles.emptyTitle}>Nessun risultato</p>
                  <p className={styles.emptyText}>
                    Prova con altri termini di ricerca o cambia il periodo.
                  </p>
                  <button type="button" className={styles.resetBtn} onClick={resetFilters}>
                    Reimposta filtri
                  </button>
                </div>
              ) : (
                <ul className={styles.grid}>
                  {filtered.map((club) => (
                    <li key={club.id} className={styles.gridItem}>
                      <Link href={`/discoteche/${club.slug}`} className={styles.card}>
                        <div className={styles.cardTop}>
                          <span className={styles.monogram} aria-hidden>
                            {monogram(club.displayName)}
                          </span>
                          <div style={{ minWidth: 0 }}>
                            <h2 className={styles.cardTitle}>{club.displayName}</h2>
                            <p className={styles.cardMeta}>
                              In piattaforma dal {formatListedDate(club.createdAt)}
                            </p>
                          </div>
                        </div>
                        <div className={styles.cardFoot}>
                          <span className={styles.cta}>Dettagli e liste PR</span>
                          <span className={styles.arrow} aria-hidden>
                            →
                          </span>
                        </div>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
      </div>
    </>
  );
}
