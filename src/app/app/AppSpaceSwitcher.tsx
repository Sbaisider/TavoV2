"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { getSpaceSwitchHref } from "@/lib/space-switch";

type ClubItem = { slug: string; name: string };

function getLabel(pathname: string | null): string {
  if (pathname === "/app/personal") return "Spazio personale";
  return "I tuoi spazi";
}

export function AppSpaceSwitcher() {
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
        const list = (json.data.memberships as { tenantSlug: string | null; tenantName: string | null; tenantType: string | null }[])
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

  const label = getLabel(pathname ?? null);
  const isPersonalActive = pathname === "/app/personal";

  return (
    <div ref={containerRef} style={{ position: "relative" }}>
      <button
        type="button"
        className="btn small"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="true"
        aria-controls="app-space-switcher-menu"
        id="app-space-switcher-button"
      >
        {label}
      </button>
      {open && (
        <div
          id="app-space-switcher-menu"
          role="menu"
          aria-labelledby="app-space-switcher-button"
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
            href="/app/personal"
            role="menuitem"
            className="nav-link small"
            style={{
              display: "block",
              padding: "var(--space-2) var(--space-3)",
              borderRadius: "var(--r-s)",
              ...(isPersonalActive ? { color: "var(--accent)", fontWeight: 600 } : {}),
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
            clubs.map((c) => (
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
