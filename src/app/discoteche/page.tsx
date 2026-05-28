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
            <h1 id="disc-title" className={home.heroTitle}>
              Discoteche su Tavò.
            </h1>
          </div>
        </div>
      </section>

      <section className="section-sm" style={{ paddingTop: 0 }}>
        <div className={`container ${styles.containerWide}`}>
          <DiscotecheClient />
        </div>
      </section>
    </>
  );
}
