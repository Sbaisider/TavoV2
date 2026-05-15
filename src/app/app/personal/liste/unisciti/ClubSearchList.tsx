"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import styles from "../../personal.module.css";

export type ClubItem = {
  id: string;
  name: string;
  slug: string;
  city: string | null;
};

export function ClubSearchList({ items }: { items: ClubItem[] }) {
  const [query, setQuery] = useState("");

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (c) => c.name.toLowerCase().includes(q) || (c.city ?? "").toLowerCase().includes(q)
    );
  }, [items, query]);

  return (
    <>
      <div className={styles.searchBarWrap}>
        <span className={styles.searchBarIcon} aria-hidden>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
            <circle cx="11" cy="11" r="6.5" stroke="currentColor" strokeWidth="1.6" />
            <path d="M20 20l-3.5-3.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
        </span>
        <input
          type="search"
          className={styles.searchBarInput}
          placeholder="Cerca una discoteca per nome o città…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Cerca discoteca"
          autoFocus
        />
      </div>

      {visible.length === 0 ? (
        <div className={styles.emptyBox}>
          <p className={styles.emptyTitle}>
            {items.length === 0
              ? "Nessuna discoteca disponibile al momento"
              : "Nessun risultato"}
          </p>
        </div>
      ) : (
        <ul className={styles.clubGrid}>
          {visible.map((c) => (
            <li key={c.id} className={styles.clubCardWrap}>
              <Link href={`/app/personal/liste/unisciti/${c.slug}`} className={styles.clubCard}>
                <div className={styles.clubCardAvatar} aria-hidden>
                  {c.name.charAt(0).toUpperCase()}
                </div>
                <div className={styles.clubCardBody}>
                  <span className={styles.clubCardName}>{c.name}</span>
                  {c.city ? <span className={styles.clubCardCity}>{c.city}</span> : null}
                </div>
                <span className={styles.clubCardArrow} aria-hidden>
                  →
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
