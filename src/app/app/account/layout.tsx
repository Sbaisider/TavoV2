import type { ReactNode } from "react";
import { requireSession } from "@/lib/auth";
import AccountSidebar from "./AccountSidebar";
import styles from "./account.module.css";

/**
 * Layout area Account: sidebar fissa a sinistra (desktop) /
 * tabs orizzontali scrollabili (mobile).
 * Tutte le sotto-pagine ricevono la sidebar gratuitamente.
 */
export default async function AccountLayout({ children }: { children: ReactNode }) {
  await requireSession();

  return (
    <main className={styles.accountPage}>
      <div className={styles.accountContainer}>
        <AccountSidebar />
        <div className={styles.accountContent}>{children}</div>
      </div>
    </main>
  );
}
