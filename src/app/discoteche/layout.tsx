import Link from "next/link";
import { Logo } from "@/ui/brand/Logo";
import { AmbientBackground } from "@/app/components/AmbientBackground";
import home from "@/app/home.module.css";

export default function DiscotecheLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={home.shell}>
      <AmbientBackground />

      <header className="site-header">
        <nav className="navbar">
          <Link
            href="/"
            className="nav-link"
            aria-label="Tavò home"
            style={{ display: "inline-flex", alignItems: "center", gap: 8, color: "var(--text)" }}
          >
            <img
              src="/brand/tavo-logo.png"
              alt=""
              aria-hidden
              style={{ width: 20, height: "auto", display: "block" }}
            />
            <Logo size={72} variant="text" />
          </Link>
          <div className="nav-center">
            <Link href="/servizi" className="nav-link">Servizi</Link>
            <Link href="/discoteche" className="nav-link" style={{ color: "var(--text)" }}>Discoteche</Link>
            <Link href="/prezzi" className="nav-link">Prezzi</Link>
          </div>
          <div className="nav-right" style={{ display: "inline-flex", alignItems: "center", gap: "var(--space-3)" }}>
            <Link href="/registrati" className="nav-link">Registrati</Link>
            <Link href="/accedi" className="nav-btn">Accedi</Link>
          </div>
        </nav>
      </header>

      <main className={home.page}>
        {children}

        <footer className={home.footer}>
          <div className="container">
            <div className={home.footerGrid}>
              <div className={home.footerBrand}>
                <div className={home.footerBrandRow}>
                  <img src="/brand/tavo-logo.png" alt="" aria-hidden className={home.footerLogoMark} />
                  <Logo size={84} variant="text" />
                </div>
                <p className={home.footerTagline}>
                  Sistema operativo per la nightlife. Eventi, liste PR, tavoli e cambusa in un&apos;unica console.
                </p>
                <div className={home.footerStatus}>
                  <span className={home.footerStatusDot} aria-hidden />
                  Tutti i sistemi operativi
                </div>
              </div>
              <div className={home.footerCol}>
                <h4 className={home.footerColTitle}>Prodotto</h4>
                <Link href="/servizi" className={home.footerLink}>Servizi</Link>
                <Link href="/prezzi" className={home.footerLink}>Prezzi</Link>
                <Link href="/discoteche" className={home.footerLink}>Discoteche</Link>
                <Link href="/registrati" className={home.footerLink}>Affilia il tuo locale</Link>
              </div>
              <div className={home.footerCol}>
                <h4 className={home.footerColTitle}>Account</h4>
                <Link href="/accedi" className={home.footerLink}>Accedi</Link>
                <Link href="/registrati" className={home.footerLink}>Registrati</Link>
                <Link href="/impostazioni/aspetto" className={home.footerLink}>Impostazioni</Link>
              </div>
              <div className={home.footerCol}>
                <h4 className={home.footerColTitle}>Contatti</h4>
                <a href="mailto:info@tavoclub.it" className={home.footerLink}>info@tavoclub.it</a>
                <span className={home.footerLinkMuted}>Roma, Italia</span>
              </div>
            </div>
            <div className={home.footerBottom}>
              <span className={home.footerCopy}>© {new Date().getFullYear()} Tavò · Tutti i diritti riservati</span>
              <span className={home.footerVersion}>v0.9 · build dev</span>
            </div>
          </div>
        </footer>
      </main>
    </div>
  );
}
