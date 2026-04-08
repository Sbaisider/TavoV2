"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { getSpaceSwitchHref } from "@/lib/space-switch";
import styles from "./club.module.css";

type ClubItem = { slug: string; name: string };

type Props = { clubSlug: string; clubName: string };

/** Palla da discoteca stilizzata (stroke, coerente col tema oro / linee) */
function IconDiscoBall({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden
    >
      <circle cx="12" cy="12" r="8.25" stroke="currentColor" strokeWidth="1.4" />
      <ellipse cx="12" cy="12" rx="8.25" ry="2.85" stroke="currentColor" strokeWidth="1.15" />
      <ellipse cx="12" cy="12" rx="2.85" ry="8.25" stroke="currentColor" strokeWidth="1.15" />
      <path d="M3.75 12h16.5" stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" />
      <path
        d="M12 3.75v16.5"
        stroke="currentColor"
        strokeWidth="1.15"
        strokeLinecap="round"
        opacity="0.35"
      />
      <circle cx="9.2" cy="8.6" r="0.9" fill="currentColor" opacity="0.45" />
      <circle cx="14.8" cy="9.4" r="0.65" fill="currentColor" opacity="0.4" />
      <circle cx="11.2" cy="14.5" r="0.7" fill="currentColor" opacity="0.38" />
      <path
        d="M6.5 6.5c2 1.2 3.2 3.4 3.2 5.5"
        stroke="currentColor"
        strokeWidth="0.85"
        strokeLinecap="round"
        opacity="0.35"
      />
    </svg>
  );
}

/** Profilo / account stilizzato */
function IconAccount({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden
    >
      <circle cx="12" cy="9" r="3.35" stroke="currentColor" strokeWidth="1.4" />
      <path
        d="M5.2 19.2c0.85-3.35 3.35-5.45 6.8-5.45s5.95 2.1 6.8 5.45"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

function IconChevronDown({ className }: { className?: string }) {
  return (
    <svg className={className} width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M6 9l6 6 6-6"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * Space switcher for the club layout (spec §4.7).
 * Preserves current section (e.g. /serate, /layout-request) when switching to another club.
 */
export function ClubSpaceSwitcher({ clubSlug, clubName }: Props) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [clubs, setClubs] = useState<ClubItem[]>([]);
  const [loading, setLoading] = useState(true);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/me/memberships", { credentials: "include" });
        if (!res.ok || cancelled) return;
        const json = await res.json();
        if (!json?.ok || !json?.data?.memberships || cancelled) return;
        const list = (
          json.data.memberships as {
            tenantSlug: string | null;
            tenantName: string | null;
            tenantType: string | null;
          }[]
        )
          .filter((m) => m.tenantType === "club" && m.tenantSlug)
          .map((m) => ({ slug: m.tenantSlug!, name: m.tenantName ?? m.tenantSlug! }));
        if (!cancelled) setClubs(list);
      } catch {
        if (!cancelled) setClubs([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const handleClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("click", handleClick);
    return () => document.removeEventListener("click", handleClick);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [open]);

  const otherClubs = clubs.filter((c) => c.slug !== clubSlug);

  return (
    <div ref={containerRef} className={styles.clubSpaceSwitcherRoot}>
      <button
        type="button"
        className={`${styles.clubHeaderPill} ${styles.clubSpaceTrigger} ${open ? styles.clubSpaceTriggerOpen : ""}`}
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-controls="club-space-switcher-menu"
        id="club-space-switcher-button"
      >
        <span className={styles.clubSpaceTriggerIcon} aria-hidden>
          <IconDiscoBall />
        </span>
        <span className={styles.clubSpaceTriggerLabel}>{clubName}</span>
        <span className={styles.clubSpaceTriggerChevron} aria-hidden>
          <IconChevronDown />
        </span>
      </button>
      {open ? (
        <div
          id="club-space-switcher-menu"
          role="menu"
          aria-labelledby="club-space-switcher-button"
          className={styles.clubSpaceMenu}
        >
          <div className={styles.clubSpaceMenuSection}>Cambia spazio</div>
          <Link
            href={getSpaceSwitchHref(pathname ?? "", { type: "personal" })}
            role="menuitem"
            className={styles.clubSpaceMenuItem}
            onClick={() => setOpen(false)}
          >
            <span className={styles.clubSpaceMenuItemIcon}>
              <IconAccount />
            </span>
            <span>Spazio personale</span>
          </Link>

          {loading ? (
            <>
              <div className={styles.clubSpaceMenuDivider} />
              <div className={styles.clubSpaceMenuLoading} role="status" aria-live="polite">
                Caricamento locali…
              </div>
            </>
          ) : otherClubs.length > 0 ? (
            <>
              <div className={styles.clubSpaceMenuDivider} />
              <div className={styles.clubSpaceMenuSection}>Altri locali</div>
              {otherClubs.map((c) => (
                <Link
                  key={c.slug}
                  href={getSpaceSwitchHref(pathname ?? "", { type: "club", slug: c.slug })}
                  role="menuitem"
                  className={styles.clubSpaceMenuItem}
                  onClick={() => setOpen(false)}
                >
                  <span className={styles.clubSpaceMenuItemIcon}>
                    <IconDiscoBall />
                  </span>
                  <span>{c.name}</span>
                </Link>
              ))}
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
