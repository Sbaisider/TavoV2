"use client";

import Link from "next/link";
import styles from "./personal.module.css";
import { PersonalNav } from "./PersonalNav";
import { NotificationBell } from "../NotificationBell";
import { ShellAccountMenu } from "../ShellAccountMenu";

/**
 * Shell della Customer Area: header sticky (logo Tavò + campanella + menu account)
 * + sidebar fissa a sinistra + main a destra. Stesso pattern di /app/club/[clubSlug].
 */
export function PersonalShell({ children }: { children: React.ReactNode }) {
  return (
    <div className={styles.personalShell}>
      <header className={styles.personalHeader}>
        <div className={styles.personalHeaderLeft}>
          <Link href="/app" className={styles.personalBrand} aria-label="Tavò home">
            <img src="/brand/tavo-logo.png" alt="" aria-hidden className={styles.personalBrandLogo} />
            <span className={styles.personalBrandText}>Tavò</span>
          </Link>
          <span className={styles.personalBadge}>Customer Area</span>
        </div>
        <div className={styles.personalHeaderRight}>
          <NotificationBell />
          <ShellAccountMenu menuIdPrefix="app" />
        </div>
      </header>
      <div className={styles.personalBody}>
        <PersonalNav />
        <main className={styles.personalMain}>{children}</main>
      </div>
    </div>
  );
}
