import styles from "@/modules/club/ui/club.module.css";
import loadingStyles from "./loading.module.css";

/**
 * Loading skeleton globale dell'area club. Next.js lo mostra istantaneamente
 * come fallback Suspense durante la navigazione tra sub-route (Magazzino → Ordini,
 * Serate → Tavoli, ecc.) mentre il server component carica i dati.
 *
 * Copertura: tutti i sub-route sotto `[clubSlug]/*` (Next.js cerca il loading.tsx
 * più vicino in alto nell'albero dei segment). Le pagine con loading.tsx più
 * specifici lo sovrascrivono solo per quel ramo.
 *
 * Stile: titolo placeholder + tab nav placeholder + righe table placeholder.
 * Pattern shimmer leggero coerente col design system v2 (warm-dark).
 */
export default function ClubLoading() {
  return (
    <main className={styles.main} aria-busy="true" aria-label="Caricamento pagina">
      {/* Titolo pagina */}
      <div className={`${loadingStyles.skel} ${loadingStyles.skelTitle}`} aria-hidden />

      {/* Tab nav placeholder (per le pagine con tab tipo Magazzino, Ordini, Piantine) */}
      <div className={loadingStyles.tabsRow} aria-hidden>
        <span className={`${loadingStyles.skel} ${loadingStyles.skelTab}`} />
        <span className={`${loadingStyles.skel} ${loadingStyles.skelTab}`} />
        <span className={`${loadingStyles.skel} ${loadingStyles.skelTab}`} />
      </div>

      {/* Toolbar / header con bottoni */}
      <div className={loadingStyles.toolbar} aria-hidden>
        <span className={`${loadingStyles.skel} ${loadingStyles.skelInput}`} />
        <span className={`${loadingStyles.skel} ${loadingStyles.skelBtn}`} />
      </div>

      {/* Tabella placeholder (6 righe) */}
      <div className={loadingStyles.tableWrap} aria-hidden>
        <div className={`${loadingStyles.skel} ${loadingStyles.skelTableHead}`} />
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div key={i} className={`${loadingStyles.skel} ${loadingStyles.skelTableRow}`} />
        ))}
      </div>
    </main>
  );
}
