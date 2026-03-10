"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import styles from "./club.module.css";

const navItems = [
  { href: "/app/club", label: "Dashboard" },
  { href: "/app/club/layout-request", label: "Richiesta piantina" },
] as const;

export function ClubNav() {
  const pathname = usePathname();

  return (
    <nav className={styles.sidebar} aria-label="Area locale">
      <ul className={styles.navList}>
        {navItems.map(({ href, label }) => {
          const isActive = href === "/app/club" ? pathname === href : pathname.startsWith(href);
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
