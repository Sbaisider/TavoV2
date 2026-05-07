"use client";

import type { ReactElement } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import styles from "./account.module.css";

const SECTIONS: {
  href: string;
  label: string;
  desc: string;
  Icon: () => ReactElement;
}[] = [
  {
    href: "/app/account",
    label: "Profilo",
    desc: "Nome, telefono, email",
    Icon: IconUser,
  },
  {
    href: "/app/account/sicurezza",
    label: "Sicurezza",
    desc: "Password, 2FA, accessi",
    Icon: IconShield,
  },
  {
    href: "/app/account/notifiche",
    label: "Notifiche",
    desc: "Email e push",
    Icon: IconBell,
  },
  {
    href: "/app/account/aspetto",
    label: "Aspetto",
    desc: "Densità interfaccia",
    Icon: IconSliders,
  },
  {
    href: "/app/account/locali",
    label: "Locali e ruoli",
    desc: "Tenant collegati",
    Icon: IconBuildings,
  },
  {
    href: "/app/account/privacy",
    label: "Privacy e dati",
    desc: "Esporta o elimina",
    Icon: IconLock,
  },
];

export default function AccountSidebar() {
  const pathname = usePathname() ?? "";

  function isActive(href: string): boolean {
    if (href === "/app/account") return pathname === "/app/account";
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
              <span className={styles.sidebarItemBody}>
                <span className={styles.sidebarItemLabel}>{s.label}</span>
                <span className={styles.sidebarItemDesc}>{s.desc}</span>
              </span>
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
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="12" cy="9" r="3.5" stroke="currentColor" strokeWidth="1.5" />
      <path d="M5.5 19.5c1-3.2 3.8-5.2 6.5-5.2s5.5 2 6.5 5.2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function IconShield() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M12 22s8-4.35 8-11V5l-8-3-8 3v6c0 6.65 8 11 8 11z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  );
}

function IconBell() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M12 22a2.5 2.5 0 0 0 2.45-2h-4.9A2.5 2.5 0 0 0 12 22z" fill="currentColor" opacity="0.45" />
      <path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function IconSliders() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M4 6h12M4 12h7M4 18h16" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="18" cy="6" r="2" stroke="currentColor" strokeWidth="1.4" />
      <circle cx="13" cy="12" r="2" stroke="currentColor" strokeWidth="1.4" />
      <circle cx="8" cy="18" r="2" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}

function IconBuildings() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M3 21V8l7-3v16" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M10 21V11l11-3v13" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M14 12h3M14 16h3M6 12h1M6 16h1" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

function IconLock() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
      <rect x="4" y="11" width="16" height="10" rx="2" stroke="currentColor" strokeWidth="1.5" />
      <path d="M8 11V7a4 4 0 018 0v4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}
