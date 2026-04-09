import { DiscotecheClient } from "./DiscotecheClient";
import styles from "./discoteche.module.css";

export const metadata = {
  title: "Discoteche affiliate — Tavò",
  description: "Scopri i club affiliati a Tavò",
};

export default function DiscotechePage() {
  return (
    <div className={styles.page}>
      <div className={`container ${styles.containerWide}`}>
        <DiscotecheClient />
      </div>
    </div>
  );
}
