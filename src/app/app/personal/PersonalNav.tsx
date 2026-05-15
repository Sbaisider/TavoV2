"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import styles from "./personal.module.css";

/* ============================================================ Icons */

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

function IconList() {
  return (
    <svg className={styles.navIcon} viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M8 6h13M8 12h13M8 18h13" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="4" cy="6" r="1.4" fill="currentColor" />
      <circle cx="4" cy="12" r="1.4" fill="currentColor" />
      <circle cx="4" cy="18" r="1.4" fill="currentColor" />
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
  { href: "/app/personal", label: "Panoramica", icon: IconDashboard },
  { href: "/app/personal/liste", label: "Liste", icon: IconList },
];

export function PersonalNav() {
  const pathname = usePathname();
  const router = useRouter();
  const [loggingOut, setLoggingOut] = useState(false);

  function isActive(href: string): boolean {
    if (href === "/app/personal") return pathname === "/app/personal";
    return pathname === href || pathname.startsWith(href + "/");
  }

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
    <nav className={styles.sidebar} aria-label="Navigazione customer area">
      <div className={styles.sidebarInner}>
        <ul className={styles.navList}>
          {navItems.map(({ href, label, icon: Icon }) => {
            const active = isActive(href);
            return (
              <li key={href} className={styles.navItem}>
                <Link href={href} className={`${styles.navLink} ${active ? styles.navLinkActive : ""}`}>
                  <Icon />
                  <span>{label}</span>
                </Link>
              </li>
            );
          })}
        </ul>

        <div className={styles.sidebarFoot}>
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
