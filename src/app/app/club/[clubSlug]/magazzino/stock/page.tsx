import styles from "../../../club.module.css";
import { MagazzinoTabsNav } from "../MagazzinoTabsNav";

type Props = { params: Promise<{ clubSlug: string }> };

export default async function MagazzinoStockPage({ params }: Props) {
  const { clubSlug } = await params;
  return (
    <main className={styles.main}>
      <h1 className={styles.pageTitle}>Magazzino</h1>
      <MagazzinoTabsNav clubSlug={clubSlug} />
      <div className={styles.clubTabContent} />
    </main>
  );
}
