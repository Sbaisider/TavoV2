import Link from "next/link";
import styles from "../../../club.module.css";

type Props = { params: Promise<{ clubSlug: string }> };

function OrdiniTabsNav({ clubSlug, active }: { clubSlug: string; active: "serata" | "storico" }) {
  return (
    <nav className={styles.clubTabs} aria-label="Sezioni Ordini">
      <Link
        href={`/app/club/${clubSlug}/cambusa/ordini-serata`}
        className={`${styles.clubTab} ${active === "serata" ? styles.clubTabActive : ""}`}
        aria-current={active === "serata" ? "page" : undefined}
      >
        Ordini serata
      </Link>
      <Link
        href={`/app/club/${clubSlug}/cambusa/storico-ordini`}
        className={`${styles.clubTab} ${active === "storico" ? styles.clubTabActive : ""}`}
        aria-current={active === "storico" ? "page" : undefined}
      >
        Storico ordini
      </Link>
    </nav>
  );
}

export default async function CambusaStoricoOrdiniPage({ params }: Props) {
  const { clubSlug } = await params;

  return (
    <main className={styles.main}>
      <h1 className={styles.pageTitle}>Ordini</h1>
      <OrdiniTabsNav clubSlug={clubSlug} active="storico" />
      <div className={styles.clubTabContent}>
        <p className={styles.pageDesc}>
          Consultazione storico ordini (in implementazione). Stesso dominio dati degli ordini serata, separato solo per
          filtri temporali.
        </p>
      </div>
    </main>
  );
}
