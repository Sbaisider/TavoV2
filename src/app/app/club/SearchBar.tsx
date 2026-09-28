"use client";

import { useEffect, useRef, useState } from "react";
import styles from "@/modules/club/ui/club.module.css";

/**
 * Global search ⌘K — placeholder UI.
 * Wired to keyboard shortcut (Cmd/Ctrl+K). Command palette logic
 * to be implemented later (search tavoli, ordini, eventi, sedi).
 */
export function SearchBar() {
  const [open, setOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const isMod = e.metaKey || e.ctrlKey;
      if (isMod && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen(true);
        // Focus next tick after the input is rendered
        setTimeout(() => inputRef.current?.focus(), 0);
      }
      if (e.key === "Escape") setOpen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <button
      type="button"
      className={styles.searchTrigger}
      onClick={() => {
        setOpen(true);
        setTimeout(() => inputRef.current?.focus(), 0);
      }}
      aria-label="Cerca tavoli, ordini, eventi"
      title="Cerca (⌘K)"
    >
      <svg
        width="14"
        height="14"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        aria-hidden
      >
        <circle cx="11" cy="11" r="7" />
        <path d="M21 21l-4.3-4.3" strokeLinecap="round" />
      </svg>
      <span className={styles.searchPlaceholder}>
        {open ? (
          <input
            ref={inputRef}
            type="text"
            className={styles.searchInput}
            placeholder="Cerca…"
            onBlur={() => setOpen(false)}
          />
        ) : (
          <span className={styles.searchHint}>Cerca tavolo, ordine…</span>
        )}
      </span>
      <kbd className={styles.searchKbd} aria-hidden>
        ⌘K
      </kbd>
    </button>
  );
}
