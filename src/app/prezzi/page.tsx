import Link from "next/link";
import { Logo } from "@/ui/brand/Logo";
import { AmbientBackground } from "@/app/components/AmbientBackground";
import styles from "../home.module.css";

type Plan = {
  nome: string;
  prezzo: string;
  periodo: string;
  desc: string;
  features: string[];
  featured?: boolean;
  cta: string;
};

const PIANI: Plan[] = [
  {
    nome: "Starter",
    prezzo: "TBD",
    periodo: "/ mese",
    desc: "Per locali piccoli che vogliono partire ordinati.",
    features: [
      "Tavoli e ordini in tempo reale",
      "Liste PR per evento",
      "1 sede, fino a 3 utenti staff",
      "Supporto email",
    ],
    cta: "Inizia gratis",
  },
  {
    nome: "Pro",
    prezzo: "TBD",
    periodo: "/ mese",
    desc: "Per club che fanno serate ogni settimana.",
    features: [
      "Tutto di Starter",
      "Sedi multiple e piantina personalizzata",
      "RBAC granulare + 2FA",
      "Ordini, magazzino, bar",
      "Audit log completo",
    ],
    featured: true,
    cta: "Affilia il tuo locale",
  },
  {
    nome: "Enterprise",
    prezzo: "Su richiesta",
    periodo: "",
    desc: "Per gruppi e catene con esigenze su misura.",
    features: [
      "Tutto di Pro",
      "SSO, SLA dedicato, onboarding assistito",
      "API e integrazioni custom",
      "Account manager dedicato",
    ],
    cta: "Contattaci",
  },
];

export default function PrezziPage() {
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
            <Link href="/servizi" className="nav-link">Servizi</Link>
            <Link href="/discoteche" className="nav-link">Discoteche</Link>
            <Link href="/prezzi" className="nav-link" style={{ color: "var(--text)" }}>Prezzi</Link>
          </div>
          <div className="nav-right" style={{ display: "inline-flex", alignItems: "center", gap: "var(--space-3)" }}>
            <Link href="/registrati" className="nav-link">Registrati</Link>
            <Link href="/accedi" className="nav-btn">Accedi</Link>
          </div>
        </nav>
      </header>

      <main className={styles.page}>
        <section className={styles.hero} aria-labelledby="prez-title">
          <div className="container">
            <div className={styles.heroInner}>
              <span className={styles.heroEyebrow}>
                <span className={styles.heroEyebrowDot} aria-hidden />
                Prezzi indicativi
              </span>
              <h1 id="prez-title" className={styles.heroTitle}>Trasparenti<br />come la serata.</h1>
              <p className={styles.heroLead}>
                I piani sono ancora in definizione: Tavò è in sviluppo attivo. Qui sotto la
                struttura indicativa. Le tariffe finali saranno annunciate al rilascio v1.0.
              </p>
            </div>
          </div>
        </section>

        <section className="section-sm">
          <div className="container">
            <div className={styles.pricingGrid}>
              {PIANI.map((p) => (
                <div
                  key={p.nome}
                  className={`${styles.pricingCard} ${p.featured ? styles.pricingCardFeatured : ""}`}
                >
                  {p.featured && <span className={styles.compareBadge}>Più scelto</span>}
                  <div className={styles.pricingHead}>
                    <h3 className={styles.pricingName}>{p.nome}</h3>
                    <p className={styles.pricingDesc}>{p.desc}</p>
                  </div>
                  <div className={styles.pricingPriceRow}>
                    <span className={styles.pricingPrice}>{p.prezzo}</span>
                    {p.periodo && <span className={styles.pricingPeriod}>{p.periodo}</span>}
                  </div>
                  <ul className={styles.pricingList}>
                    {p.features.map((f) => (
                      <li key={f}>
                        <span className={styles.pricingCheck} aria-hidden>
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><polyline points="4 12 10 18 20 6"/></svg>
                        </span>
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                  <Link
                    href={p.nome === "Enterprise" ? "mailto:info@tavoclub.it" : "/registrati"}
                    className={`btn-cta ${p.featured ? "btn-cta-primary" : ""}`}
                    style={{ width: "100%" }}
                  >
                    {p.cta}
                  </Link>
                </div>
              ))}
            </div>

            <p className={styles.pricingNote}>
              <span className={styles.heroEyebrowDot} aria-hidden style={{ display: "inline-block", marginRight: 8, verticalAlign: "middle" }} />
              <strong style={{ color: "var(--text)", fontWeight: 500 }}>TBD</strong> = valore non ancora deciso. Comunicheremo le tariffe finali per email a chi è registrato prima del rilascio v1.0.
            </p>
          </div>
        </section>

        <section className="section-sm">
          <div className="container">
            <div className={styles.ctaCard}>
              <span className={styles.sectionHeadEyebrow} style={{ marginBottom: 8 }}>Domande?</span>
              <h2 className={styles.ctaTitle}>Vuoi essere fra i primi.</h2>
              <p className={styles.ctaLead}>
                Affilia il tuo locale ora: la registrazione è gratuita e ti garantisci
                tariffe early-access quando i piani saranno definiti.
              </p>
              <div className={styles.heroCtas} style={{ marginTop: "var(--space-6)" }}>
                <Link href="/registrati" className="btn-cta btn-cta-primary">Affilia il tuo locale →</Link>
                <Link href="/servizi" className="btn-cta">Vedi i servizi</Link>
              </div>
            </div>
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
