import Link from "next/link";
import { Logo } from "@/ui/brand/Logo";
import { AmbientBackground } from "@/app/components/AmbientBackground";
import { isPrivilegedViewer } from "@/lib/preview";
import styles from "../home.module.css";

export const metadata = {
  title: "Contatti — Tavò",
  description: "Come raggiungerci via email.",
};

const CONTACTS = {
  email: "info@tavoclub.it",
} as const;

export default async function ContattiPage() {
  const isPriv = await isPrivilegedViewer();
  return (
    <div className={styles.shell}>
      <AmbientBackground />

      <PublicHeader currentPath="/contatti" />

      <main className={styles.page}>
        <section className={styles.hero} aria-labelledby="contatti-title">
          <div className="container">
            <div className={styles.heroInner}>
              <span className={styles.heroEyebrow}>
                <span className={styles.heroEyebrowDot} aria-hidden />
                Contatti
              </span>
              <h1 id="contatti-title" className={styles.heroTitle}>
                Parliamone.
              </h1>
              <p className={styles.heroLead}>
                Tavò è ancora in fase di sviluppo. Scrivici se vuoi affiliare
                il tuo locale, capire come funziona o semplicemente sapere
                quando sarà pronto.
              </p>
            </div>
          </div>
        </section>

        <section className="section-sm" aria-label="Recapiti">
          <div className="container">
            <div style={{ maxWidth: 420, margin: "0 auto" }}>
              <article className={styles.personaCard}>
                <div className={styles.personaIcon} aria-hidden>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="3" y="5" width="18" height="14" rx="2" />
                    <path d="m3 7 9 6 9-6" />
                  </svg>
                </div>
                <h3 className={styles.personaTitle}>Email</h3>
                <ul className={styles.personaList}>
                  <li>
                    <a href={`mailto:${CONTACTS.email}`} className="nav-link" style={{ color: "var(--text)" }}>
                      {CONTACTS.email}
                    </a>
                  </li>
                </ul>
              </article>
            </div>
          </div>
        </section>

        {isPriv ? <PublicFooter /> : null}
      </main>
    </div>
  );
}

/* ─────────── Nav + footer pubblici slim ───────────
 * Estratti come componenti locali per ora; quando il gestionale sarà
 * pronto e tutte le rotte torneranno pubbliche, vale la pena promuoverli
 * a `@/app/components/PublicHeader.tsx` e PublicFooter e riusarli su
 * home + servizi + contatti. Per il soft launch, copie locali bastano. */

function PublicHeader({ currentPath }: { currentPath: string }) {
  return (
    <header className="site-header">
      <nav className="navbar">
        <Link
          href="/"
          className="nav-link"
          aria-label="Tavò home"
          style={{ display: "inline-flex", alignItems: "center", gap: 8, color: "var(--text)" }}
        >
          <img src="/brand/tavo-logo.png" alt="" aria-hidden style={{ width: 20, height: "auto", display: "block" }} />
          <Logo size={72} variant="text" />
        </Link>
        <div className="nav-center">
          <Link
            href="/servizi"
            className="nav-link"
            style={currentPath === "/servizi" ? { color: "var(--text)" } : undefined}
          >
            Servizi
          </Link>
          <Link
            href="/contatti"
            className="nav-link"
            style={currentPath === "/contatti" ? { color: "var(--text)" } : undefined}
          >
            Contatti
          </Link>
        </div>
        <div className="nav-right" aria-hidden />
      </nav>
    </header>
  );
}

function PublicFooter() {
  return (
    <footer className={styles.footer}>
      <div className="container">
        <div className={styles.footerGrid}>
          <div className={styles.footerBrand}>
            <div className={styles.footerBrandRow}>
              <img src="/brand/tavo-logo.png" alt="" aria-hidden className={styles.footerLogoMark} />
              <Logo size={84} variant="text" />
            </div>
            <p className={styles.footerTagline}>
              Sistema operativo per la nightlife. Eventi, liste PR, tavoli e cambusa in un&apos;unica console.
            </p>
            <div className={styles.footerStatus}>
              <span className={styles.footerStatusDot} aria-hidden />
              Tutti i sistemi operativi
            </div>
          </div>

          <div className={styles.footerCol}>
            <h4 className={styles.footerColTitle}>Prodotto</h4>
            <Link href="/servizi" className={styles.footerLink}>Servizi</Link>
            <Link href="/contatti" className={styles.footerLink}>Contatti</Link>
          </div>

          <div className={styles.footerCol}>
            <h4 className={styles.footerColTitle}>Legale</h4>
            <Link href="/privacy" className={styles.footerLink}>Privacy</Link>
            <Link href="/termini" className={styles.footerLink}>Termini</Link>
          </div>

          <div className={styles.footerCol}>
            <h4 className={styles.footerColTitle}>Contatti</h4>
            <a href={`mailto:${CONTACTS.email}`} className={styles.footerLink}>{CONTACTS.email}</a>
          </div>
        </div>

        <div className={styles.footerBottom}>
          <span className={styles.footerCopy}>© {new Date().getFullYear()} Tavò · Tutti i diritti riservati</span>
          <span className={styles.footerVersion}>v0.9 · build dev</span>
        </div>
      </div>
    </footer>
  );
}
