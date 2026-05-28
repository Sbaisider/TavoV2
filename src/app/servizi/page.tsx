import Link from "next/link";
import { Logo } from "@/ui/brand/Logo";
import { AmbientBackground } from "@/app/components/AmbientBackground";
import { ServiziBook } from "@/app/components/ServiziBook";
import { isPrivilegedViewer } from "@/lib/preview";
import styles from "../home.module.css";

export const metadata = {
  title: "Servizi — Tavò",
  description: "Catalogo dei servizi erogati da Tavò.",
};

export default async function ServiziPage() {
  const isPriv = await isPrivilegedViewer();
  return (
    <div className={styles.shell}>
      <AmbientBackground />

      <header className="site-header">
        <nav className="navbar">
          <Link href="/" className="nav-link" aria-label="Tavò home" style={{ display: "inline-flex", alignItems: "center", gap: 8, color: "var(--text)" }}>
            <img src="/brand/tavo-logo.png" alt="" aria-hidden style={{ width: 20, height: "auto", display: "block" }} />
            <Logo size={72} variant="text" />
          </Link>
          <div className="nav-center">
            <Link href="/servizi" className="nav-link" style={{ color: "var(--text)" }}>Servizi</Link>
            <Link href="/contatti" className="nav-link">Contatti</Link>
          </div>
          <div className="nav-right" aria-hidden />
        </nav>
      </header>

      <main className={styles.page}>
        <section className={styles.hero}>
          <div className="container">
            <div className={styles.heroInner}>
              <h1 className={styles.heroTitle}>Tutti i servizi erogati</h1>
            </div>
          </div>
        </section>

        <section style={{ padding: "0 0 var(--space-12)" }}>
          <div className="container">
            <ServiziBook />
          </div>
        </section>

        {isPriv ? <Footer /> : null}
      </main>
    </div>
  );
}

function Footer() {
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
            <a href="mailto:info@tavoclub.it" className={styles.footerLink}>info@tavoclub.it</a>
            <span className={styles.footerLinkMuted}>Roma, Italia</span>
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
