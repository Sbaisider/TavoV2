import styles from "../home.module.css";

/**
 * Ambient background — orbite atomiche illuminate.
 * 5 orbite ellittiche con particelle luminose amber che girano e respirano.
 * Pure CSS animations, GPU-friendly (transform/opacity only). Pointer-events none.
 */
export function AmbientBackground() {
  return (
    <div className={styles.ambient} aria-hidden>
      <div className={styles.ambientCore} />

      <div className={`${styles.orbit} ${styles.orbit1}`}>
        <span className={`${styles.particle} ${styles.particleA}`} />
        <span className={`${styles.particle} ${styles.particleB}`} />
      </div>

      <div className={`${styles.orbit} ${styles.orbit2}`}>
        <span className={`${styles.particle} ${styles.particleA}`} />
      </div>

      <div className={`${styles.orbit} ${styles.orbit3}`}>
        <span className={`${styles.particle} ${styles.particleA}`} />
        <span className={`${styles.particle} ${styles.particleB}`} />
      </div>

      <div className={`${styles.orbit} ${styles.orbit4}`}>
        <span className={`${styles.particle} ${styles.particleA}`} />
      </div>

      <div className={`${styles.orbit} ${styles.orbit5}`}>
        <span className={`${styles.particle} ${styles.particleA}`} />
        <span className={`${styles.particle} ${styles.particleB}`} />
      </div>

      <div className={styles.ambientVignette} />
    </div>
  );
}
