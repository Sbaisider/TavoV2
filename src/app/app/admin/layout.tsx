import { requireAdminSession } from "@/lib/admin-guard";
import Link from "next/link";
import { AdminNav } from "./AdminNav";
import styles from "./admin.module.css";

/**
 * Server-side admin guard: /app/admin/* requires platform admin (claim `pa` del JWT,
 * ricontrollata su platform_admins). Middleware also enforces the claim; layout is
 * defense-in-depth with the DB recheck.
 */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireAdminSession();
  return (
    <div className={styles.adminShell}>
      <header className={styles.adminHeader}>
        <div className={styles.adminHeaderLeft}>
          <Link href="/app/admin" className="nav-link" style={{ fontWeight: 700, fontSize: "1.1rem" }}>
            Tavò
          </Link>
          <span className={styles.adminBadge}>Area amministrativa</span>
        </div>
      </header>
      <div className={styles.adminBody}>
        <AdminNav />
        <div className={styles.main}>{children}</div>
      </div>
    </div>
  );
}
