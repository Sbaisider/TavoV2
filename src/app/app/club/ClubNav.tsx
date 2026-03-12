"use client";

import Link from "next/link";
import { usePathname, useParams } from "next/navigation";
import styles from "./club.module.css";

export function ClubNav() {
  const pathname = usePathname();
  const params = useParams();
  const clubSlug = params?.clubSlug as string | undefined;

  const dashboardHref = clubSlug ? `/app/club/${clubSlug}` : "/app/club";
  const layoutRequestHref = clubSlug ? `/app/club/${clubSlug}/layout-request` : "/app/club/layout-request";
  const serateHref = clubSlug ? `/app/club/${clubSlug}/serate` : "/app/club";
  const sediHref = clubSlug ? `/app/club/${clubSlug}/sedi` : "/app/club";
  const piantineHref = clubSlug ? `/app/club/${clubSlug}/piantine` : "/app/club";
  const tavoliHref = clubSlug ? `/app/club/${clubSlug}/tavoli` : "/app/club";

  const navItems = [
    { href: dashboardHref, label: "Dashboard" },
    { href: serateHref, label: "Serate" },
    { href: tavoliHref, label: "Tavoli" },
    { href: sediHref, label: "Sedi" },
    { href: piantineHref, label: "Piantine" },
    { href: layoutRequestHref, label: "Richiesta piantina" },
  ] as const;

  return (
    <nav className={styles.sidebar} aria-label="Area locale">
      <ul className={styles.navList}>
        {navItems.map(({ href, label }) => {
          const isActive =
            href === dashboardHref
              ? pathname === href
              : pathname.startsWith(href);
          return (
            <li key={href} className={styles.navItem}>
              <Link
                href={href}
                className={`${styles.navLink} ${isActive ? styles.navLinkActive : ""}`}
              >
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
