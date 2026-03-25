"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import styles from "./admin.module.css";

const navItems = [
  { href: "/app/admin", label: "Panoramica piattaforma" },
  { href: "/app/admin/affiliations", label: "Richieste di affiliazione" },
  { href: "/app/admin/floorplan-requests", label: "Richieste piantina" },
  { href: "/app/admin/floorplan-templates", label: "Template piantine" },
  { href: "/app/admin/floorplans", label: "Layout piantine" },
  { href: "/app/admin/floorplan-assignments", label: "Assegnazioni layout" },
  { href: "/app/admin/layout-requests", label: "Layout (legacy)" },
  { href: "/app/admin/clubs", label: "Club" },
  { href: "/app/admin/users", label: "Utenti" },
] as const;

export function AdminNav() {
  const pathname = usePathname();

  return (
    <nav className={styles.sidebar} aria-label="Amministrazione piattaforma">
      <ul className={styles.navList}>
        {navItems.map(({ href, label }) => {
          const isActive = href === "/app/admin" ? pathname === href : pathname.startsWith(href);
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
