"use client";

import Link from "next/link";
import { ClubAccountMenu } from "./ClubAccountMenu";
import { ClubNav } from "./ClubNav";
import { ClubToastHost } from "./ClubToastHost";
import { NotificationBell } from "../NotificationBell";
import styles from "@/modules/club/ui/club.module.css";

type Props = {
  clubSlug: string;
  clubName: string;
  isPinOperator?: boolean;
  children: React.ReactNode;
};

/**
 * Shell dell'area /app/club/[clubSlug] — pattern coerente con /app/personal:
 * - Altezza fissa 100dvh, scroll solo dentro <main>
 * - Header: logo Tavò + badge "AREA LOCALE — <nome>" + NotificationBell + AccountMenu
 * - Sidebar a sinistra ancorata (con Esci in fondo, vedi ClubNav)
 *
 * Nota: la collapsibilità della sidebar è stata rimossa per allineare il pattern
 * a /app/personal. La sidebar resta sempre visibile su desktop; su <768px puoi
 * reintrodurre un toggle se serve.
 */
export function ClubCollapsibleShell({ clubName, isPinOperator = false, children }: Props) {
  return (
    <div className={styles.clubShell}>
      <header className={styles.clubHeader}>
        <div className={styles.clubHeaderLeft}>
          <Link href="/app" className={styles.clubBrand} aria-label="Tavò home">
            <img src="/brand/tavo-logo.png" alt="" aria-hidden className={styles.clubBrandLogo} />
            <span className={styles.clubBrandText}>Tavò</span>
          </Link>
          <span className={styles.clubBadge} title={clubName}>
            Area locale — {clubName}
          </span>
        </div>
        <div className={styles.clubHeaderRight}>
          <NotificationBell />
          <ClubAccountMenu />
        </div>
      </header>
      <div className={styles.clubBody}>
        <ClubNav isPinOperator={isPinOperator} />
        <div id="club-app-main" className={styles.main}>
          {children}
        </div>
      </div>
      <ClubToastHost />
    </div>
  );
}
