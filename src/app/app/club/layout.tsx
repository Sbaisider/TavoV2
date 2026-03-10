import Link from "next/link";
import { ClubNav } from "./ClubNav";
import styles from "./club.module.css";

export default function ClubLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={styles.clubShell}>
      <header className={styles.clubHeader}>
        <div className={styles.clubHeaderLeft}>
          <Link href="/app" className="nav-link" style={{ fontWeight: 700, fontSize: "1.1rem" }}>
            Tavò
          </Link>
          <span className={styles.clubBadge}>Spazio affiliato</span>
        </div>
        <Link href="/app" className="btn small">
          Torna all’area personale
        </Link>
      </header>
      <div className={styles.clubBody}>
        <ClubNav />
        <div className={styles.main}>{children}</div>
      </div>
    </div>
  );
}
