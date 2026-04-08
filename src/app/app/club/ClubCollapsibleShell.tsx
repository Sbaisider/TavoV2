"use client";

import Link from "next/link";
import { useCallback, useEffect, useId, useState } from "react";
import { ClubNav } from "./ClubNav";
import { ClubSpaceSwitcher } from "./ClubSpaceSwitcher";
import styles from "./club.module.css";

const STORAGE_KEY = "tavo-club-sidebar-collapsed";

type Props = {
  clubSlug: string;
  clubName: string;
  children: React.ReactNode;
};

export function ClubCollapsibleShell({ clubSlug, clubName, children }: Props) {
  const navRegionId = useId();
  const [collapsed, setCollapsed] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    try {
      if (localStorage.getItem(STORAGE_KEY) === "1") setCollapsed(true);
    } catch {
      /* ignore */
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_KEY, collapsed ? "1" : "0");
    } catch {
      /* ignore */
    }
  }, [collapsed, hydrated]);

  const toggle = useCallback(() => setCollapsed((c) => !c), []);

  return (
    <div className={styles.clubShell}>
      <header className={styles.clubHeader}>
        <div className={styles.clubHeaderLeft}>
          <Link href="/app" className="nav-link" style={{ fontWeight: 700, fontSize: "1.1rem" }}>
            Tavò
          </Link>
          <ClubSpaceSwitcher clubSlug={clubSlug} clubName={clubName} />
          <button
            type="button"
            className={styles.clubSidebarToggle}
            onClick={toggle}
            aria-expanded={!collapsed}
            aria-controls={navRegionId}
            aria-label={collapsed ? "Mostra menu di navigazione" : "Nascondi menu di navigazione"}
            title={collapsed ? "Mostra menu" : "Nascondi menu"}
          >
            <span className={styles.clubSidebarToggleIcon} aria-hidden>
              {collapsed ? (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M9 18l6-6-6-6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              ) : (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M15 18l-6-6 6-6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              )}
            </span>
            <span className={styles.clubSidebarToggleLabel} aria-hidden>
              Menu
            </span>
          </button>
        </div>
        <Link href="/app" className={styles.clubHeaderPill}>
          Torna all&apos;area personale
        </Link>
      </header>
      <div className={styles.clubBody}>
        <div
          id={navRegionId}
          className={`${styles.clubSidebarWrap} ${collapsed ? styles.clubSidebarWrapCollapsed : ""}`}
          {...(collapsed ? { inert: true as const } : {})}
        >
          <ClubNav />
        </div>
        <div id="club-app-main" className={styles.main}>
          {children}
        </div>
      </div>
    </div>
  );
}
