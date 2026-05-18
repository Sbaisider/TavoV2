"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useRef } from "react";
import styles from "../../club.module.css";

type Props = { clubSlug: string };

type TabId = "catalogo" | "zone" | "stock" | "categorie" | "litraggi";

const TABS: Array<{ id: TabId; label: string; segment: string }> = [
  { id: "catalogo", label: "Catalogo", segment: "catalogo" },
  { id: "zone", label: "Zone", segment: "zone" },
  { id: "stock", label: "Stock", segment: "stock" },
  { id: "categorie", label: "Categorie", segment: "categorie" },
  { id: "litraggi", label: "Litraggi", segment: "litraggi" },
];

/**
 * Tab nav per il modulo Magazzino: Catalogo / Zone / Stock.
 * Pattern allineato a OrdiniTabsNav: route segmenti distinti (no query param),
 * underline amber via `.clubTab::after` (vedi `club.module.css`).
 */
export function MagazzinoTabsNav({ clubSlug }: Props) {
  const pathname = usePathname();
  const router = useRouter();
  const prefetchedRef = useRef<Set<string>>(new Set());
  const prefetchOnHover = useCallback(
    (href: string) => () => {
      if (prefetchedRef.current.has(href)) return;
      prefetchedRef.current.add(href);
      router.prefetch(href);
    },
    [router]
  );

  return (
    <nav className={styles.clubTabs} aria-label="Sezioni Magazzino">
      {TABS.map((t) => {
        const href = `/app/club/${clubSlug}/magazzino/${t.segment}`;
        const active = pathname?.startsWith(href) ?? false;
        return (
          <Link
            key={t.id}
            href={href}
            className={`${styles.clubTab} ${active ? styles.clubTabActive : ""}`}
            aria-current={active ? "page" : undefined}
            onMouseEnter={prefetchOnHover(href)}
            onFocus={prefetchOnHover(href)}
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
