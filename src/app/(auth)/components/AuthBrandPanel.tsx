"use client";

import styles from "../auth.module.css";

/**
 * Pannello di branding per le pagine auth (Accedi / Registrati / Verifica email).
 * Mostra particelle animate amber (orbite atomiche) + logo Tavò centrale.
 * Le particelle sono contenute al pannello (non position:fixed come in AmbientBackground).
 *
 * Su mobile il pannello si trasforma in una header bar compatta (gestito via CSS).
 */
export default function AuthBrandPanel() {
  return (
    <aside className={styles.brandPanel} aria-hidden>
      {/* Sfondo particelle — contenuto al pannello */}
      <div className={styles.brandAmbient}>
        <div className={styles.brandCore} />

        <div className={`${styles.brandOrbit} ${styles.brandOrbit1}`}>
          <span className={`${styles.brandParticle} ${styles.brandParticleA}`} />
          <span className={`${styles.brandParticle} ${styles.brandParticleB}`} />
        </div>
        <div className={`${styles.brandOrbit} ${styles.brandOrbit2}`}>
          <span className={`${styles.brandParticle} ${styles.brandParticleA}`} />
        </div>
        <div className={`${styles.brandOrbit} ${styles.brandOrbit3}`}>
          <span className={`${styles.brandParticle} ${styles.brandParticleA}`} />
          <span className={`${styles.brandParticle} ${styles.brandParticleB}`} />
        </div>
        <div className={`${styles.brandOrbit} ${styles.brandOrbit4}`}>
          <span className={`${styles.brandParticle} ${styles.brandParticleA}`} />
        </div>
        <div className={`${styles.brandOrbit} ${styles.brandOrbit5}`}>
          <span className={`${styles.brandParticle} ${styles.brandParticleA}`} />
          <span className={`${styles.brandParticle} ${styles.brandParticleB}`} />
        </div>

        <div className={styles.brandVignette} />
      </div>

      {/* Contenuto centrale: logo + wordmark */}
      <div className={styles.brandCenter}>
        <img
          src="/brand/tavo-logo.png"
          alt=""
          aria-hidden
          className={styles.brandLogoMark}
        />
        <h2 className={styles.brandWordmark}>Tavò</h2>
        <p className={styles.brandTagline}>
          Il sistema operativo della tua discoteca.
        </p>
      </div>
    </aside>
  );
}
