import { DiscotecheClient } from "./DiscotecheClient";
import home from "@/app/home.module.css";
import styles from "./discoteche.module.css";

export const metadata = {
  title: "Discoteche affiliate — Tavò",
  description: "Scopri i club affiliati a Tavò",
};

export default function DiscotechePage() {
  return (
    <>
      <section className={home.hero} aria-labelledby="disc-title">
        <div className="container">
          <div className={home.heroInner}>
            <span className={home.heroEyebrow}>
              <span className={home.heroEyebrowDot} aria-hidden />
              Directory pubblica
            </span>
            <h1 id="disc-title" className={home.heroTitle}>
              Discoteche su Tavò.
            </h1>
            <p className={home.heroLead}>
              I club affiliati. Esplora locali ed eventi pubblici, cerca per data,
              entra nelle loro liste PR.
            </p>
          </div>
        </div>
      </section>

      <section className="section-sm">
        <div className={`container ${styles.containerWide}`}>
          <DiscotecheClient />
        </div>
      </section>
    </>
  );
}
