import Link from "next/link";
import { AdminNav } from "./AdminNav";
import styles from "./admin.module.css";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={styles.adminShell}>
      <header className={styles.adminHeader}>
        <div className={styles.adminHeaderLeft}>
          <Link href="/app" className="nav-link" style={{ fontWeight: 700, fontSize: "1.1rem" }}>
            Tavò
          </Link>
          <span className={styles.adminBadge}>Area amministrativa</span>
        </div>
        <Link href="/app" className="btn small">
          Torna all’area personale
        </Link>
      </header>
      <div className={styles.adminBody}>
        <AdminNav />
        <div className={styles.main}>{children}</div>
      </div>
    </div>
  );
}
