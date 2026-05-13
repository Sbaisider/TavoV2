import Link from "next/link";
import { requireSession } from "@/lib/auth";
import { DiscotecheClient } from "@/app/discoteche/DiscotecheClient";
import styles from "../../app.module.css";

export const metadata = {
  title: "Vetrina discoteche — Tavò",
  description: "Scopri i locali su Tavò dalla tua Customer Area.",
};

/**
 * Vetrina discoteche dentro la Customer Area: stesso elenco pubblico
 * (DiscotecheClient fetch-a `/api/public/clubs`), ma rimane nello shell
 * autenticato (AppHeader sopra, back link verso /app/personal sotto).
 */
export default async function VetrinaInCustomerAreaPage() {
  await requireSession();

  return (
    <main className={styles.personalPage}>
      <div className={styles.personalHalo} aria-hidden />
      <div className={styles.personalContainer} style={{ maxWidth: 1240 }}>
        <Link href="/app/personal" className={styles.personalBackLink}>
          <span aria-hidden>←</span> Torna alla Customer Area
        </Link>

        <div className={styles.vetrinaInner}>
          <DiscotecheClient />
        </div>
      </div>
    </main>
  );
}
