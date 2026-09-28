"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import styles from "./admin.module.css";

/* ============================================================
 * Icone SVG inline — coerenti con il resto del progetto
 * (vedi AccountSidebar.tsx). 18x18, stroke=currentColor, fill=none.
 * ============================================================ */

function IconDashboard() {
  return (
    <svg className={styles.navIcon} viewBox="0 0 24 24" fill="none" aria-hidden>
      <rect x="3.5" y="3.5" width="7" height="9" rx="1.5" stroke="currentColor" strokeWidth="1.5" />
      <rect x="3.5" y="14.5" width="7" height="6" rx="1.5" stroke="currentColor" strokeWidth="1.5" />
      <rect x="13.5" y="3.5" width="7" height="6" rx="1.5" stroke="currentColor" strokeWidth="1.5" />
      <rect x="13.5" y="11.5" width="7" height="9" rx="1.5" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

function IconHandshake() {
  // Richieste di affiliazione = accordo / handshake
  return (
    <svg className={styles.navIcon} viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M3 13l3-3 3 1 3-3 4 4-3 3-2-1-2 2-2-1-2 1-2-3z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M14 8l3-3 4 4-3 3" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  );
}

function IconMap() {
  // Richieste piantina
  return (
    <svg className={styles.navIcon} viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2V6z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M9 4v16M15 6v16" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

function IconClipboardCheck() {
  // Assegnazioni layout
  return (
    <svg className={styles.navIcon} viewBox="0 0 24 24" fill="none" aria-hidden>
      <rect x="5" y="4" width="14" height="17" rx="2" stroke="currentColor" strokeWidth="1.5" />
      <path d="M9 3h6v3H9z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M9 13l2.5 2.5L16 11" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function IconBuildings() {
  // Club
  return (
    <svg className={styles.navIcon} viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M3 21V8l7-3v16" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M10 21V11l11-3v13" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M14 12h3M14 16h3M6 12h1M6 16h1" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

function IconUsers() {
  // Utenti
  return (
    <svg className={styles.navIcon} viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="9" cy="9" r="3.5" stroke="currentColor" strokeWidth="1.5" />
      <path d="M3 19c1-3 3.4-4.6 6-4.6S14 16 15 19" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="17" cy="8" r="2.5" stroke="currentColor" strokeWidth="1.5" />
      <path d="M15.5 13.4c1.5 0.3 3.6 1.6 4.5 4.6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function IconDisco() {
  // Link di uscita verso l'hub /app (i propri locali)
  return (
    <svg className={styles.navIcon} viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="12" cy="12" r="8.4" stroke="currentColor" strokeWidth="1.4" />
      <ellipse cx="12" cy="12" rx="8.4" ry="2.85" stroke="currentColor" strokeWidth="1.15" />
      <path d="M12 3.6v16.8" stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" opacity="0.4" />
    </svg>
  );
}

function IconLogout() {
  return (
    <svg className={styles.navIcon} viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M14 4h4a2 2 0 012 2v12a2 2 0 01-2 2h-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M10 16l-4-4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M6 12h11" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

type NavItem = {
  href: string;
  label: string;
  icon: () => ReactNode;
};

const navItems: NavItem[] = [
  { href: "/app/admin", label: "Panoramica", icon: IconDashboard },
  { href: "/app/admin/affiliations", label: "Richieste di affiliazione", icon: IconHandshake },
  { href: "/app/admin/piantine", label: "Piantine", icon: IconMap },
  { href: "/app/admin/tenants", label: "Tenant", icon: IconBuildings },
  { href: "/app/admin/users", label: "Utenti", icon: IconUsers },
];

export function AdminNav() {
  const pathname = usePathname();
  const router = useRouter();
  const [loggingOut, setLoggingOut] = useState(false);

  async function handleLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      const res = await fetch("/api/auth/logout", { method: "POST", credentials: "include" });
      if (res.ok) router.push("/accedi");
      else window.location.href = "/accedi";
    } catch {
      window.location.href = "/accedi";
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <nav className={styles.sidebar} aria-label="Amministrazione piattaforma">
      <div className={styles.sidebarInner}>
        <ul className={styles.navList}>
          {navItems.map(({ href, label, icon: Icon }) => {
            const isActive = href === "/app/admin" ? pathname === href : pathname.startsWith(href);
            return (
              <li key={href} className={styles.navItem}>
                <Link href={href} className={`${styles.navLink} ${isActive ? styles.navLinkActive : ""}`}>
                  <Icon />
                  <span>{label}</span>
                </Link>
              </li>
            );
          })}
        </ul>

        <div className={styles.sidebarFoot}>
          <Link href="/app" className={styles.navLink}>
            <IconDisco />
            <span>I miei locali</span>
          </Link>
          <button
            type="button"
            className={styles.logoutBtn}
            onClick={handleLogout}
            disabled={loggingOut}
            aria-busy={loggingOut}
          >
            <IconLogout />
            <span>{loggingOut ? "Uscita…" : "Esci"}</span>
          </button>
        </div>
      </div>
    </nav>
  );
}
