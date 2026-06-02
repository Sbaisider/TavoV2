import Link from "next/link";
import { Logo } from "@/ui/brand/Logo";
import { HomeDashboardDemo } from "@/app/components/HomeDashboardDemo";
import { ModulesPlayground } from "@/app/components/ModulesPlayground";
import { AmbientBackground } from "@/app/components/AmbientBackground";
import styles from "./home.module.css";

export default function HomePage() {
  return (
    <div className={styles.shell}>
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
        <section className={styles.hero} aria-labelledby="hero-title">
          <div className="container">
            <div className={styles.heroInner}>
              <span className={styles.heroEyebrow}>
                <span className={styles.heroEyebrowDot} aria-hidden />
                Sistema operativo per la nightlife
              </span>

              <h1 id="hero-title" className={styles.heroTitle}>
                La serata gestita
                <br />
                come un prodotto.
              </h1>

              <p className={styles.heroLead}>
                Niente fogli Excel passati su WhatsApp, niente &laquo;te lo confermo dopo&raquo;,
                niente tavoli prenotati due volte. Tavò unisce eventi, liste PR, tavoli, ordini
                e magazzino in un&apos;unica console multi-tenant.
              </p>

              <div className={styles.heroCtas}>
                <Link href="/registrati" className="btn-cta btn-cta-primary">
                  Affilia il tuo locale →
                </Link>
                <Link href="/discoteche" className="btn-cta">
                  Esplora le discoteche
                </Link>
              </div>
            </div>
          </div>
        </section>

        <section className={styles.demoSection} aria-label="Anteprima Tavò">
          <HomeDashboardDemo />
        </section>

        <section id="cosa-ha" className="section-sm">
          <div className="container">
            <div className={styles.compareSectionHead}>
              <h2 className={styles.compareTitle}>Servizi</h2>
            </div>

            <ModulesPlayground />
            <p className={styles.demoCaption}>
              Questa è una rappresentazione fittizia dei servizi erogati.
            </p>
          </div>
        </section>
        <section id="per-chi" className="section-sm">
          <div className="container">
            <div className={styles.sectionHead}>
              <span className={styles.sectionHeadEyebrow}>Per chi è</span>
              <h2 className={styles.sectionHeadTitle}>Tre lati, una piattaforma</h2>
            </div>

            <div className="grid-3">
              <div className={styles.personaCard}>
                <div className={styles.personaIcon} aria-hidden>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 21v-2a4 4 0 014-4h8a4 4 0 014 4v2"/></svg>
                </div>
                <h3 className={styles.personaTitle}>Cliente</h3>
                <ul className={styles.personaList}>
                  <li><span className={styles.personaListDot} aria-hidden />Cerca club ed eventi pubblici</li>
                  <li><span className={styles.personaListDot} aria-hidden />Richiede l&apos;ingresso in lista PR</li>
                  <li><span className={styles.personaListDot} aria-hidden />Riceve conferma diretta dallo staff</li>
                </ul>
              </div>

              <div className={styles.personaCard}>
                <div className={styles.personaIcon} aria-hidden>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h11"/></svg>
                </div>
                <h3 className={styles.personaTitle}>Staff &amp; PR</h3>
                <ul className={styles.personaList}>
                  <li><span className={styles.personaListDot} aria-hidden />Gestisce la propria lista per evento</li>
                  <li><span className={styles.personaListDot} aria-hidden />Conferma o rifiuta richieste in tempo reale</li>
                  <li><span className={styles.personaListDot} aria-hidden />Vede solo ciò che il ruolo permette</li>
                </ul>
              </div>

              <div className={styles.personaCard}>
                <div className={styles.personaIcon} aria-hidden>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M3 7l9-4 9 4v13H3z"/><path d="M8 20v-7h8v7"/><path d="M8 13h8"/></svg>
                </div>
                <h3 className={styles.personaTitle}>Owner / Manager</h3>
                <ul className={styles.personaList}>
                  <li><span className={styles.personaListDot} aria-hidden />Pubblica eventi, formati, liste PR</li>
                  <li><span className={styles.personaListDot} aria-hidden />Vede live tavoli, ordini, ingressi</li>
                  <li><span className={styles.personaListDot} aria-hidden />Controlla ruoli, permessi e dati del proprio club</li>
                </ul>
              </div>
            </div>
          </div>
        </section>

        <section className="section-sm">
          <div className="container">
            <div className={styles.sectionHead}>
              <span className={styles.sectionHeadEyebrow}>Dove gira</span>
              <h2 className={styles.sectionHeadTitle}>Web oggi. Tutto il resto in arrivo.</h2>
            </div>

            <div className={styles.platformRow}>
              <div className={`${styles.platformChip} ${styles.platformChipActive}`}>
                <span className={styles.platformDot} aria-hidden />
                Web
                <span className={styles.platformStatus}>Disponibile</span>
              </div>
              <div className={styles.platformChip}>
                <span className={styles.platformDotIdle} aria-hidden />
                Desktop
                <span className={styles.platformStatusIdle}>In arrivo</span>
              </div>
              <div className={styles.platformChip}>
                <span className={styles.platformDotIdle} aria-hidden />
                iOS
                <span className={styles.platformStatusIdle}>In arrivo</span>
              </div>
              <div className={styles.platformChip}>
                <span className={styles.platformDotIdle} aria-hidden />
                Android
                <span className={styles.platformStatusIdle}>In arrivo</span>
              </div>
            </div>
          </div>
        </section>

        <section className="section-sm">
          <div className="container">
            <div className={styles.ctaCard}>
              <span className={styles.sectionHeadEyebrow} style={{ marginBottom: 8 }}>
                Pronto?
              </span>
              <h2 className={styles.ctaTitle}>
                Smetti di rincorrere la serata. Inizia a gestirla.
              </h2>
              <p className={styles.ctaLead}>
                Affilia il tuo locale o esplora chi è già su Tavò. La registrazione
                è gratuita; la richiesta passa dal team prima di approvarla.
              </p>
              <div className={styles.heroCtas} style={{ marginTop: "var(--space-6)" }}>
                <Link href="/registrati" className="btn-cta btn-cta-primary">
                  Affilia il tuo locale →
                </Link>
              </div>
            </div>
          </div>
        </section>

        <footer className={styles.footer}>
          <div className="container">
            <div className={styles.footerGrid}>
              <div className={styles.footerBrand}>
                <div className={styles.footerBrandRow}>
                  <img
                    src="/brand/tavo-logo.png"
                    alt=""
                    aria-hidden
                    className={styles.footerLogoMark}
                  />
                  <Logo size={84} variant="text" />
                </div>
                <p className={styles.footerTagline}>
                  Sistema operativo per la nightlife. Eventi, liste PR, tavoli e
                  cambusa in un&apos;unica console.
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
                <span className={styles.footerLinkMuted}>P.IVA · in registrazione</span>
              </div>
            </div>

            <div className={styles.footerBottom}>
              <span className={styles.footerCopy}>© {new Date().getFullYear()} Tavò · Tutti i diritti riservati</span>
              <span className={styles.footerVersion}>v0.9 · build dev</span>
            </div>
          </div>
        </footer>
      </main>
    </div>
  );
}
