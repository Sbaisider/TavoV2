"use client";

import { useMemo, useState } from "react";
import styles from "./discoteche.module.css";
import { ItalyMap } from "./ItalyMap";
import { MAP_CLUBS, type MapClub } from "./italy-shape";

/**
 * Trova il "miglior match" per la query nella lista mock.
 * Priorità: nome che inizia con la query → nome che la contiene → città → regione.
 */
function findMatch(q: string, clubs: MapClub[]): MapClub | null {
  const needle = q.trim().toLowerCase();
  if (!needle) return null;
  const byNameStart = clubs.find((c) =>
    c.displayName.toLowerCase().startsWith(needle)
  );
  if (byNameStart) return byNameStart;
  const byNameContains = clubs.find((c) =>
    c.displayName.toLowerCase().includes(needle)
  );
  if (byNameContains) return byNameContains;
  const byCity = clubs.find((c) => c.city.toLowerCase().includes(needle));
  if (byCity) return byCity;
  const byRegion = clubs.find((c) => c.region.toLowerCase().includes(needle));
  return byRegion ?? null;
}

export function DiscotecheClient() {
  const [q, setQ] = useState("");
  const match = useMemo(() => findMatch(q, MAP_CLUBS), [q]);
  const trimmed = q.trim();

  return (
    <>
      <div className={styles.searchBar}>
        <div className={styles.searchInputWrap}>
          <svg
            className={styles.searchIcon}
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden
          >
            <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="1.6" />
            <path
              d="m20 20-3.5-3.5"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
          </svg>
          <input
            type="search"
            className={styles.searchInput}
            placeholder="Cerca un locale, città o regione…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            autoComplete="off"
            aria-label="Cerca un club affiliato"
          />
          {trimmed ? (
            <button
              type="button"
              className={styles.searchClear}
              onClick={() => setQ("")}
              aria-label="Pulisci ricerca"
            >
              ×
            </button>
          ) : null}
        </div>
        {trimmed ? (
          <p
            className={
              match
                ? `${styles.searchStatus} ${styles.searchStatusOk}`
                : `${styles.searchStatus} ${styles.searchStatusEmpty}`
            }
          >
            {match
              ? `Trovato: ${match.displayName} — ${match.city}, ${match.region}`
              : "Nessun club corrisponde alla ricerca"}
          </p>
        ) : null}
      </div>

      <ItalyMap highlightSlug={match?.slug ?? null} />
    </>
  );
}
