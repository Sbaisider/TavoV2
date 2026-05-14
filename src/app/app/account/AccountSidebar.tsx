"use client";

import type { ReactElement } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import styles from "./account.module.css";

const SECTIONS: {
  href: string;
  label: string;
  Icon: () => ReactElement;
}[] = [
  { href: "/app/account", label: "Profilo", Icon: IconUser },
  { href: "/app/account/sicurezza", label: "Sicurezza", Icon: IconShield },
  { href: "/app/notifiche", label: "Notifiche", Icon: IconInbox },
  { href: "/app/account/notifiche", label: "Preferenze notifiche", Icon: IconBell },
  { href: "/app/account/locali", label: "Locali e ruoli", Icon: IconBuildings },
  { href: "/app/account/privacy", label: "Privacy e dati", Icon: IconLock },
];

export default function AccountSidebar() {
  const pathname = usePathname() ?? "";

  function isActive(href: string): boolean {
    // /app/account è esatto (la home dell'account)
    if (href === "/app/account") return pathname === "/app/account";
    // /app/notifiche è la inbox standalone — match esatto
    if (href === "/app/notifiche") return pathname === "/app/notifiche" || pathname.startsWith("/app/notifiche/");
    // /app/account/notifiche è preferenze — match esatto per non collidere con la inbox
    if (href === "/app/account/notifiche") return pathname === "/app/account/notifiche";
    return pathname === href || pathname.startsWith(href + "/");
  }

  return (
    <aside className={styles.sidebar} aria-label="Sezioni account">
      <div className={styles.sidebarHeader}>
        <Link href="/app" className={styles.sidebarBackLink}>
          <span aria-hidden>←</span> Torna all&apos;hub
        </Link>
        <h2 className={styles.sidebarTitle}>Account</h2>
      </div>
      <nav className={styles.sidebarNav}>
        {SECTIONS.map((s) => {
          const active = isActive(s.href);
          return (
            <Link
              key={s.href}
              href={s.href}
              className={`${styles.sidebarItem} ${active ? styles.sidebarItemActive : ""}`}
              {...(active ? { "aria-current": "page" as const } : {})}
            >
              <span className={styles.sidebarItemIcon} aria-hidden>
                <s.Icon />
              </span>
              <span className={styles.sidebarItemLabel}>{s.label}</span>
            </Link>
          );
        })}
      </nav>
    </aside>
  );
}

/* ============================================================ Icons */

function IconUser() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="12" cy="9" r="3.5" stroke="currentColor" strokeWidth="1.5" />
      <path d="M5.5 19.5c1-3.2 3.8-5.2 6.5-5.2s5.5 2 6.5 5.2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function IconShield() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M12 22s8-4.35 8-11V5l-8-3-8 3v6c0 6.65 8 11 8 11z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  );
}

function IconInbox() {
  // Centro notifiche (inbox): rettangolo + flap apertura, simbolizza ricezione messaggi
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M3 13l3-8h12l3 8" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M3 13h5l1 2h6l1-2h5v6a1 1 0 01-1 1H4a1 1 0 01-1-1v-6z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  );
}

function IconBell() {
  // Preferenze notifiche: campanella outline classica
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M10 20a2 2 0 0 0 4 0" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function IconBuildings() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M3 21V8l7-3v16" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M10 21V11l11-3v13" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M14 12h3M14 16h3M6 12h1M6 16h1" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

function IconLock() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden>
      <rect x="4" y="11" width="16" height="10" rx="2" stroke="currentColor" strokeWidth="1.5" />
      <path d="M8 11V7a4 4 0 018 0v4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}
