import styles from "../../../club.module.css";

type Props = { params: Promise<{ clubSlug: string }> };

export default async function CambusaStoricoOrdiniPage({ params }: Props) {
  await params;

  return (
    <main className={styles.main}>
      <h1 className={styles.pageTitle}>Storico ordini</h1>
      <p className={styles.pageDesc}>
        Consultazione storico ordini (in implementazione). Stesso dominio dati degli ordini serata, separato solo per
        navigazione e filtri temporali.
      </p>
    </main>
  );
}
