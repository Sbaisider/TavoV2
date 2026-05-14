"use client";

import { useMemo, useState } from "react";
import styles from "../admin.module.css";

export type ClubRow = {
  id: string;
  name: string;
  city: string | null;
  ownerEmail: string | null;
  status: string;
  createdAt: string;
};

type SortKey = "az" | "newest" | "oldest";

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleDateString("it-IT", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });
  } catch {
    return iso;
  }
}

function statusLabel(s: string): string {
  if (s === "active") return "Attivo";
  if (s === "suspended") return "Sospeso";
  return s;
}

export function AdminClubsList({ items }: { items: ClubRow[] }) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortKey>("newest");

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    let out = items;
    if (q) {
      out = out.filter(
        (r) =>
          r.name.toLowerCase().includes(q) ||
          (r.city ?? "").toLowerCase().includes(q) ||
          (r.ownerEmail ?? "").toLowerCase().includes(q)
      );
    }
    const sorted = [...out];
    sorted.sort((a, b) => {
      if (sort === "az") return a.name.localeCompare(b.name, "it");
      const ta = new Date(a.createdAt).getTime();
      const tb = new Date(b.createdAt).getTime();
      return sort === "newest" ? tb - ta : ta - tb;
    });
    return sorted;
  }, [items, query, sort]);

  return (
    <>
      <Toolbar query={query} setQuery={setQuery} sort={sort} setSort={setSort} count={visible.length} />

      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>Nome locale</th>
              <th>Città</th>
              <th>Proprietario / referente</th>
              <th>Stato</th>
              <th>Data creazione</th>
            </tr>
          </thead>
          <tbody>
            {visible.length === 0 ? (
              <tr>
                <td colSpan={5} className={styles.emptyState}>
                  {items.length === 0
                    ? "Nessun club affiliato. I locali approvati appariranno qui."
                    : "Nessun risultato per la ricerca."}
                </td>
              </tr>
            ) : (
              visible.map((c) => (
                <tr key={c.id}>
                  <td className={styles.tdStrong}>{c.name}</td>
                  <td>{c.city ?? "—"}</td>
                  <td className={styles.tdMono}>{c.ownerEmail ?? "—"}</td>
                  <td>{statusLabel(c.status)}</td>
                  <td className={styles.tdMuted}>{formatDate(c.createdAt)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}

function Toolbar({
  query,
  setQuery,
  sort,
  setSort,
  count,
}: {
  query: string;
  setQuery: (v: string) => void;
  sort: SortKey;
  setSort: (v: SortKey) => void;
  count: number;
}) {
  return (
    <div className={styles.toolbar}>
      <div className={styles.searchWrap}>
        <span className={styles.searchIcon} aria-hidden>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
            <circle cx="11" cy="11" r="6.5" stroke="currentColor" strokeWidth="1.6" />
            <path d="M20 20l-3.5-3.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
        </span>
        <input
          type="search"
          className={styles.searchInput}
          placeholder="Cerca per nome, città o email…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Cerca"
        />
      </div>
      <select
        className={styles.selectInput}
        value={sort}
        onChange={(e) => setSort(e.target.value as SortKey)}
        aria-label="Ordina"
      >
        <option value="newest">Più recente</option>
        <option value="oldest">Meno recente</option>
        <option value="az">A — Z</option>
      </select>
      <span className={styles.countPill}>
        {count} {count === 1 ? "risultato" : "risultati"}
      </span>
    </div>
  );
}
