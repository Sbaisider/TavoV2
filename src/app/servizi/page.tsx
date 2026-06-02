import Link from "next/link";
import { Logo } from "@/ui/brand/Logo";
import { AmbientBackground } from "@/app/components/AmbientBackground";
import { ServiziBook } from "@/app/components/ServiziBook";
import styles from "../home.module.css";

export const metadata = {
  title: "Servizi — Tavò",
  description: "Catalogo dei servizi erogati da Tavò.",
};

export default function ServiziPage() {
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
            <Link href="/discoteche" className="nav-link">Discoteche</Link>
            <Link href="/prezzi" className="nav-link">Prezzi</Link>
          </div>
          <div className="nav-right" style={{ display: "inline-flex", alignItems: "center", gap: "var(--space-3)" }}>
            <Link href="/registrati" className="nav-link">Registrati</Link>
            <Link href="/accedi" className="nav-btn">Accedi</Link>
          </div>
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

        <Footer />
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
            <Link href="/prezzi" className={styles.footerLink}>Prezzi</Link>
            <Link href="/discoteche" className={styles.footerLink}>Discoteche</Link>
            <Link href="/registrati" className={styles.footerLink}>Affilia il tuo locale</Link>
          </div>
          <div className={styles.footerCol}>
            <h4 className={styles.footerColTitle}>Account</h4>
            <Link href="/accedi" className={styles.footerLink}>Accedi</Link>
            <Link href="/registrati" className={styles.footerLink}>Registrati</Link>
            <Link href="/impostazioni/aspetto" className={styles.footerLink}>Impostazioni</Link>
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
