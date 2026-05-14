"use client";

import { useMemo, useState } from "react";
import styles from "../admin.module.css";

export type UserRow = {
  id: string;
  displayName: string;
  email: string;
  clubName: string | null;
  emailVerifiedAt: number | null;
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

export function AdminUsersList({ items }: { items: UserRow[] }) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortKey>("newest");

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    let out = items;
    if (q) {
      out = out.filter(
        (r) =>
          r.displayName.toLowerCase().includes(q) ||
          r.email.toLowerCase().includes(q) ||
          (r.clubName ?? "").toLowerCase().includes(q)
      );
    }
    const sorted = [...out];
    sorted.sort((a, b) => {
      if (sort === "az") {
        return (a.displayName || a.email).localeCompare(b.displayName || b.email, "it");
      }
      const ta = new Date(a.createdAt).getTime();
      const tb = new Date(b.createdAt).getTime();
      return sort === "newest" ? tb - ta : ta - tb;
    });
    return sorted;
  }, [items, query, sort]);

  return (
    <>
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
            placeholder="Cerca per nome, email o club…"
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
          {visible.length} {visible.length === 1 ? "risultato" : "risultati"}
        </span>
      </div>

      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>Nome</th>
              <th>Email</th>
              <th>Club collegato</th>
              <th>Verificato</th>
              <th>Data registrazione</th>
            </tr>
          </thead>
          <tbody>
            {visible.length === 0 ? (
              <tr>
                <td colSpan={5} className={styles.emptyState}>
                  {items.length === 0
                    ? "Nessun utente registrato."
                    : "Nessun risultato per la ricerca."}
                </td>
              </tr>
            ) : (
              visible.map((u) => (
                <tr key={u.id}>
                  <td className={styles.tdStrong}>{u.displayName || "—"}</td>
                  <td className={styles.tdMono}>{u.email}</td>
                  <td>{u.clubName ?? "—"}</td>
                  <td>{u.emailVerifiedAt ? "Sì" : "No"}</td>
                  <td className={styles.tdMuted}>{formatDate(u.createdAt)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}
