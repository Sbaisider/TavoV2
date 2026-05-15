"use client";

import Link from "next/link";
import { usePathname, useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import styles from "./club.module.css";
import {
  IconDashboard,
  IconCalendar,
  IconTables,
  IconLocations,
  IconFloorplan,
  IconLayoutRequest,
  IconCambusa,
  IconWarehouse,
  IconAnalytics,
} from "./NavIcons";

function IconLogout() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M14 4h4a2 2 0 012 2v12a2 2 0 01-2 2h-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M10 16l-4-4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M6 12h11" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function NavChevron({ expanded }: { expanded: boolean }) {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden
      style={{
        flexShrink: 0,
        transform: expanded ? "rotate(180deg)" : "rotate(0deg)",
        transition: "transform 0.2s ease",
        opacity: 0.6,
      }}
    >
      <path d="M6 9l6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function ClubNav() {
  const pathname = usePathname();
  const params = useParams();
  const router = useRouter();
  const clubSlug = params?.clubSlug as string | undefined;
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

  const dashboardHref = clubSlug ? `/app/club/${clubSlug}` : "/app/club";
  const serateHref = clubSlug ? `/app/club/${clubSlug}/serate` : "/app/club";
  const sediHref = clubSlug ? `/app/club/${clubSlug}/sedi` : "/app/club";
  const piantineHref = clubSlug ? `/app/club/${clubSlug}/piantine` : "/app/club";
  const tavoliHref = clubSlug ? `/app/club/${clubSlug}/tavoli` : "/app/club";
  const cambusaOrdiniHref = clubSlug ? `/app/club/${clubSlug}/cambusa/ordini-serata` : "/app/club";
  const cambusaStoricoHref = clubSlug ? `/app/club/${clubSlug}/cambusa/storico-ordini` : "/app/club";

  const cambusaPrefix = clubSlug ? `/app/club/${clubSlug}/cambusa` : "";
  const cambusaActive = Boolean(cambusaPrefix && pathname.startsWith(cambusaPrefix));
  const [cambusaExpanded, setCambusaExpanded] = useState(cambusaActive);

  useEffect(() => {
    if (cambusaActive) setCambusaExpanded(true);
  }, [cambusaActive]);

  const operativi = [
    { href: dashboardHref, label: "Dashboard", icon: <IconDashboard /> },
    { href: serateHref, label: "Serate", icon: <IconCalendar /> },
    { href: tavoliHref, label: "Tavoli", icon: <IconTables /> },
  ] as const;

  const struttura = [
    { href: sediHref, label: "Sedi", icon: <IconLocations /> },
    { href: piantineHref, label: "Piantine", icon: <IconFloorplan /> },
  ] as const;

  const cambusaSub = [
    { href: cambusaOrdiniHref, label: "Ordini serata" },
    { href: cambusaStoricoHref, label: "Storico ordini" },
  ] as const;

  const isActive = (href: string) =>
    href === dashboardHref ? pathname === href : pathname.startsWith(href);

  return (
    <nav className={styles.sidebar} aria-label="Area locale">
      <div className={styles.sidebarInner}>
        <ul className={styles.navList}>
          <li className={styles.navSectionLabel}>Operativo</li>

        {operativi.map(({ href, label, icon }) => (
          <li key={href} className={styles.navItem}>
            <Link
              href={href}
              className={`${styles.navLink} ${isActive(href) ? styles.navLinkActive : ""}`}
              aria-current={isActive(href) ? "page" : undefined}
            >
              <span className={styles.navIcon}>{icon}</span>
              <span>{label}</span>
            </Link>
          </li>
        ))}

        {clubSlug ? (
          <li className={styles.navItem}>
            <button
              type="button"
              className={`${styles.navSectionTrigger} ${cambusaActive ? styles.navLinkActive : ""}`}
              aria-expanded={cambusaExpanded}
              aria-controls="club-nav-cambusa-sub"
              id="club-nav-cambusa-heading"
              onClick={() => setCambusaExpanded((v) => !v)}
            >
              <span className={styles.navIcon}>
                <IconCambusa />
              </span>
              <span style={{ flex: 1, textAlign: "left" }}>Ordini</span>
              <NavChevron expanded={cambusaExpanded} />
            </button>
            {cambusaExpanded ? (
              <ul
                id="club-nav-cambusa-sub"
                className={styles.navSubList}
                aria-labelledby="club-nav-cambusa-heading"
              >
                {cambusaSub.map(({ href, label }) => {
                  const active =
                    href === cambusaOrdiniHref
                      ? pathname === href || pathname.startsWith(`${cambusaOrdiniHref}/`)
                      : pathname.startsWith(href);
                  return (
                    <li key={href}>
                      <Link
                        href={href}
                        className={`${styles.navSubLink} ${active ? styles.navSubLinkActive : ""}`}
                        aria-current={active ? "page" : undefined}
                      >
                        {label}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </li>
        ) : null}

        <li className={styles.navItem} aria-disabled="true">
          <span className={`${styles.navLink} ${styles.navLinkDisabled}`}>
            <span className={styles.navIcon}>
              <IconWarehouse />
            </span>
            <span>Magazzino</span>
            <span className={styles.navBadgeSoon}>presto</span>
          </span>
        </li>

        <li className={styles.navItem} aria-disabled="true">
          <span className={`${styles.navLink} ${styles.navLinkDisabled}`}>
            <span className={styles.navIcon}>
              <IconAnalytics />
            </span>
            <span>Analytics</span>
            <span className={styles.navBadgeSoon}>presto</span>
          </span>
        </li>

        <li className={styles.navSectionLabel}>Struttura</li>

          {struttura.map(({ href, label, icon }) => (
            <li key={href} className={styles.navItem}>
              <Link
                href={href}
                className={`${styles.navLink} ${isActive(href) ? styles.navLinkActive : ""}`}
                aria-current={isActive(href) ? "page" : undefined}
              >
                <span className={styles.navIcon}>{icon}</span>
                <span>{label}</span>
              </Link>
            </li>
          ))}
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
