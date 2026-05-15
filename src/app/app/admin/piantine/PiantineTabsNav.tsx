"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import styles from "../admin.module.css";

type Tab = "libreria" | "assegnazioni" | "richieste";

const TABS: Array<{ id: Tab; label: string; href: string }> = [
  { id: "libreria", label: "Piantine create", href: "/app/admin/piantine" },
  { id: "assegnazioni", label: "Assegnazioni", href: "/app/admin/piantine?tab=assegnazioni" },
  { id: "richieste", label: "Richieste", href: "/app/admin/piantine?tab=richieste" },
];

/**
 * Client component: legge il tab attivo da useSearchParams() così l'underline
 * giallo si aggiorna istantaneamente al click (il render server-side con
 * searchParams in App Router non sempre re-rendera il componente sul tab change).
 */
export function PiantineTabsNav() {
  const sp = useSearchParams();
  const raw = sp.get("tab");
  const active: Tab =
    raw === "assegnazioni" || raw === "richieste" ? raw : "libreria";

  return (
    <nav className={styles.adminTabs} aria-label="Sezioni piantine">
      {TABS.map((t) => (
        <Link
          key={t.id}
          href={t.href}
          className={`${styles.adminTab} ${active === t.id ? styles.adminTabActive : ""}`}
          aria-current={active === t.id ? "page" : undefined}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
