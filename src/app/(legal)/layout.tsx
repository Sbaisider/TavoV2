import Link from "next/link";
import { Logo } from "@/ui/brand/Logo";
import styles from "../home.module.css";
import legalStyles from "./legal.module.css";

/**
 * Layout pagine legali (/termini, /privacy):
 * - Top bar minimalista coerente con la home
 * - Container stretto per leggibilita' (60ch)
 * - Stesso warm-dark + halo amber del resto del sito pubblico
 */
export default function LegalLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={styles.shell}>
      <div className={styles.bgGlow}>
        <span className={styles.bgGlowGlobe} aria-hidden />
      </div>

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
            <Link href="/discoteche" className="nav-link">Discoteche</Link>
            <Link href="/prezzi" className="nav-link">Prezzi</Link>
          </div>
          <div className="nav-right" style={{ display: "inline-flex", alignItems: "center", gap: "var(--space-3)" }}>
            <Link href="/registrati" className="nav-link">Registrati</Link>
            <Link href="/accedi" className="nav-btn">Accedi</Link>
          </div>
        </nav>
      </header>

      <main className={legalStyles.legalMain}>
        <div className={legalStyles.legalContainer}>{children}</div>
      </main>
    </div>
  );
}
