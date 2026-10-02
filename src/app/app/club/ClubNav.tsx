"use client";

import Link from "next/link";
import { usePathname, useParams, useRouter } from "next/navigation";
import { useCallback, useRef, useState } from "react";
import styles from "@/modules/club/ui/club.module.css";
import {
  IconDashboard,
  IconCalendar,
  IconTables,
  IconLocations,
  IconFloorplan,
  IconCambusa,
  IconWarehouse,
  IconAnalytics,
  IconMenu,
  IconPR,
  IconRoles,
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

function IconTeam() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="9" cy="8" r="3" stroke="currentColor" strokeWidth="1.5" />
      <path d="M3 20c0-3 2.7-5 6-5s6 2 6 5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M16 4.5a3 3 0 010 6M18 20c0-2.4-1-4.2-2.7-5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

export function ClubNav({ isPinOperator = false }: { isPinOperator?: boolean }) {
  const pathname = usePathname();
  const params = useParams();
  const router = useRouter();
  const clubSlug = params?.clubSlug as string | undefined;
  const [loggingOut, setLoggingOut] = useState(false);

  // Operatore su dispositivo (via PIN): "Esci" = blocca il turno e torna alla lock
  // screen del kiosk, NON logout completo verso /accedi.
  async function handleLock() {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await fetch("/api/devices/lock", { method: "POST", credentials: "include" });
    } finally {
      window.location.href = "/dispositivo";
    }
  }

  // Prefetch su hover: appena il mouse passa sopra una voce, Next.js scarica
  // la route in background (RSC + assets). Quando arriva il click, è già cached.
  // Deduplico (Set) per evitare prefetch multipli sulla stessa href durante il
  // mouseEnter su sub-elementi della Link area.
  const prefetchedRef = useRef<Set<string>>(new Set());
  const prefetchOnHover = useCallback(
    (href: string) => () => {
      if (prefetchedRef.current.has(href)) return;
      prefetchedRef.current.add(href);
      router.prefetch(href);
    },
    [router]
  );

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
  // Liste PR (F6): gestione liste serata + check-in ingresso.
  const listeHref = clubSlug ? `/app/club/${clubSlug}/liste` : "/app/club";
  const listePrefix = clubSlug ? `/app/club/${clubSlug}/liste` : "";
  const listeActive = Boolean(listePrefix && pathname.startsWith(listePrefix));

  // Ordini è una sola voce di navigazione: la pagina interna usa tab (Ordini serata / Storico)
  // come Piantine. La voce sidebar punta a Ordini serata (default).
  const cambusaOrdiniHref = clubSlug ? `/app/club/${clubSlug}/cambusa/ordini-serata` : "/app/club";

  const cambusaPrefix = clubSlug ? `/app/club/${clubSlug}/cambusa` : "";
  const cambusaActive = Boolean(cambusaPrefix && pathname.startsWith(cambusaPrefix));

  // Menù (Ondata 2B): voce sidebar separata, tra Ordini e Magazzino (decisione 29
  // in project_ordini_design_decisions). Edita prezzo + foto + descrizione + visibilità.
  const menuHref = clubSlug ? `/app/club/${clubSlug}/menu` : "/app/club";
  const menuPrefix = clubSlug ? `/app/club/${clubSlug}/menu` : "";
  const menuActive = Boolean(menuPrefix && pathname.startsWith(menuPrefix));

  // Magazzino: voce singola in sidebar, pagina interna con tab (Catalogo / Zone / Stock).
  // La voce sidebar punta a Catalogo (default; /magazzino redirect-a /magazzino/catalogo).
  const magazzinoHref = clubSlug ? `/app/club/${clubSlug}/magazzino` : "/app/club";
  const magazzinoPrefix = clubSlug ? `/app/club/${clubSlug}/magazzino` : "";
  const magazzinoActive = Boolean(magazzinoPrefix && pathname.startsWith(magazzinoPrefix));

  // Analytics (F7 v1): KPI serata, top prodotti, breakdown zone.
  const analyticsHref = clubSlug ? `/app/club/${clubSlug}/analytics` : "/app/club";
  const analyticsPrefix = clubSlug ? `/app/club/${clubSlug}/analytics` : "";
  const analyticsActive = Boolean(analyticsPrefix && pathname.startsWith(analyticsPrefix));

  const operativi = [
    { href: dashboardHref, label: "Dashboard", icon: <IconDashboard /> },
    { href: serateHref, label: "Serate", icon: <IconCalendar /> },
    { href: tavoliHref, label: "Tavoli", icon: <IconTables /> },
  ] as const;

  // Audit (F8 I.4): cronologia operazioni, gate approver lato pagina.
  const auditHref = clubSlug ? `/app/club/${clubSlug}/audit` : "/app/club";
  const impostazioniAiHref = clubSlug ? `/app/club/${clubSlug}/impostazioni/ai` : "/app/club";
  // Team (RBAC R6): membri, inviti, ruoli. Gate approver lato pagina.
  const teamHref = clubSlug ? `/app/club/${clubSlug}/team` : "/app/club";
  // Guida in una pagina (feedback pilota 02/10/2026): la serata tipo, con i link.
  const guidaHref = clubSlug ? `/app/club/${clubSlug}/guida` : "/app/club";

  const struttura = [
    { href: sediHref, label: "Sedi", icon: <IconLocations /> },
    { href: piantineHref, label: "Piantine", icon: <IconFloorplan /> },
    { href: teamHref, label: "Team", icon: <IconTeam /> },
    { href: auditHref, label: "Audit", icon: <IconRoles /> },
    { href: impostazioniAiHref, label: "Impostazioni AI", icon: <IconRoles /> },
    { href: guidaHref, label: "Guida", icon: <IconRoles /> },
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
              onMouseEnter={prefetchOnHover(href)}
              onFocus={prefetchOnHover(href)}
            >
              <span className={styles.navIcon}>{icon}</span>
              <span>{label}</span>
            </Link>
          </li>
        ))}

        {clubSlug ? (
          <li className={styles.navItem}>
            <Link
              href={listeHref}
              className={`${styles.navLink} ${listeActive ? styles.navLinkActive : ""}`}
              aria-current={listeActive ? "page" : undefined}
              onMouseEnter={prefetchOnHover(listeHref)}
              onFocus={prefetchOnHover(listeHref)}
            >
              <span className={styles.navIcon}>
                <IconPR />
              </span>
              <span>Liste</span>
            </Link>
          </li>
        ) : null}

        {clubSlug ? (
          <li className={styles.navItem}>
            <Link
              href={cambusaOrdiniHref}
              className={`${styles.navLink} ${cambusaActive ? styles.navLinkActive : ""}`}
              aria-current={cambusaActive ? "page" : undefined}
              onMouseEnter={prefetchOnHover(cambusaOrdiniHref)}
              onFocus={prefetchOnHover(cambusaOrdiniHref)}
            >
              <span className={styles.navIcon}>
                <IconCambusa />
              </span>
              <span>Ordini serata</span>
            </Link>
          </li>
        ) : null}

        {clubSlug ? (
          <li className={styles.navItem}>
            <Link
              href={menuHref}
              className={`${styles.navLink} ${menuActive ? styles.navLinkActive : ""}`}
              aria-current={menuActive ? "page" : undefined}
              onMouseEnter={prefetchOnHover(menuHref)}
              onFocus={prefetchOnHover(menuHref)}
            >
              <span className={styles.navIcon}>
                <IconMenu />
              </span>
              <span>Menù</span>
            </Link>
          </li>
        ) : null}

        {clubSlug ? (
          <li className={styles.navItem}>
            <Link
              href={magazzinoHref}
              className={`${styles.navLink} ${magazzinoActive ? styles.navLinkActive : ""}`}
              aria-current={magazzinoActive ? "page" : undefined}
              onMouseEnter={prefetchOnHover(magazzinoHref)}
              onFocus={prefetchOnHover(magazzinoHref)}
            >
              <span className={styles.navIcon}>
                <IconWarehouse />
              </span>
              <span>Magazzino</span>
            </Link>
          </li>
        ) : null}

        {clubSlug ? (
          <li className={styles.navItem}>
            <Link
              href={analyticsHref}
              className={`${styles.navLink} ${analyticsActive ? styles.navLinkActive : ""}`}
              aria-current={analyticsActive ? "page" : undefined}
              onMouseEnter={prefetchOnHover(analyticsHref)}
              onFocus={prefetchOnHover(analyticsHref)}
            >
              <span className={styles.navIcon}>
                <IconAnalytics />
              </span>
              <span>Analytics</span>
            </Link>
          </li>
        ) : null}

        <li className={styles.navSectionLabel}>Struttura</li>

          {struttura.map(({ href, label, icon }) => (
            <li key={href} className={styles.navItem}>
              <Link
                href={href}
                className={`${styles.navLink} ${isActive(href) ? styles.navLinkActive : ""}`}
                aria-current={isActive(href) ? "page" : undefined}
                onMouseEnter={prefetchOnHover(href)}
                onFocus={prefetchOnHover(href)}
              >
                <span className={styles.navIcon}>{icon}</span>
                <span>{label}</span>
              </Link>
            </li>
          ))}
        </ul>

        <div className={styles.sidebarFoot}>
          {isPinOperator ? (
            <button
              type="button"
              className={styles.logoutBtn}
              onClick={handleLock}
              disabled={loggingOut}
              aria-busy={loggingOut}
            >
              <IconLogout />
              <span>{loggingOut ? "…" : "Cambia operatore"}</span>
            </button>
          ) : (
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
          )}
        </div>
      </div>
    </nav>
  );
}
