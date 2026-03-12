"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { getSpaceSwitchHref } from "@/lib/space-switch";
import styles from "./club.module.css";

type ClubItem = { slug: string; name: string };

type Props = { clubSlug: string; clubName: string };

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
    <div ref={containerRef} style={{ position: "relative" }}>
      <button
        type="button"
        className="btn small"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="true"
        aria-controls="club-space-switcher-menu"
        id="club-space-switcher-button"
        style={{ fontWeight: 600 }}
      >
        {clubName}
      </button>
      {open && (
        <div
          id="club-space-switcher-menu"
          role="menu"
          aria-labelledby="club-space-switcher-button"
          style={{
            position: "absolute",
            top: "100%",
            left: 0,
            marginTop: "var(--space-2)",
            minWidth: "max(200px, 100%)",
            background: "var(--bg-elev)",
            border: "1px solid var(--line)",
            borderRadius: "var(--r-s)",
            boxShadow: "var(--shadow-1)",
            padding: "var(--space-2)",
            zIndex: 50,
          }}
        >
          <Link
            href={getSpaceSwitchHref(pathname ?? "", { type: "personal" })}
            role="menuitem"
            className="nav-link small"
            style={{
              display: "block",
              padding: "var(--space-2) var(--space-3)",
              borderRadius: "var(--r-s)",
            }}
            onClick={() => setOpen(false)}
          >
            Spazio personale
          </Link>
          {loading ? (
            <div
              role="status"
              aria-live="polite"
              style={{
                padding: "var(--space-2) var(--space-3)",
                color: "var(--muted)",
                fontSize: "13.5px",
              }}
            >
              Caricamento…
            </div>
          ) : (
            otherClubs.map((c) => (
              <Link
                key={c.slug}
                href={getSpaceSwitchHref(pathname ?? "", { type: "club", slug: c.slug })}
                role="menuitem"
                className="nav-link small"
                style={{
                  display: "block",
                  padding: "var(--space-2) var(--space-3)",
                  borderRadius: "var(--r-s)",
                }}
                onClick={() => setOpen(false)}
              >
                {c.name}
              </Link>
            ))
          )}
        </div>
      )}
    </div>
  );
}
