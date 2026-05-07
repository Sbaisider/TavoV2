import Link from "next/link";
import { Logo } from "@/ui/brand/Logo";
import { ClubsPreview } from "@/app/components/ClubsPreview";
import styles from "./home.module.css";

export default function HomePage() {
  return (
    <div className={styles.shell}>
      <div className={styles.bgGlow}>
        <span className={styles.bgGlowGlobe} aria-hidden />
      </div>

      <header className="site-header">
        <nav className="navbar">
          <Link href="/" className="nav-link" aria-label="Tavò home">
            <Logo size={100} variant="mark" />
          </Link>
          <div className="nav-center">
            <a href="#come-funziona" className="nav-link">
              Come funziona
            </a>
            <Link href="/discoteche" className="nav-link">
              Discoteche
            </Link>
            <a href="#faq" className="nav-link">
              FAQ
            </a>
          </div>
          <div className={`${styles.ctaGroup} nav-right`}>
            <Link href="/registrati" className="btn">
              Registrati
            </Link>
            <Link href="/accedi" className="nav-btn">
              Accedi
            </Link>
          </div>
        </nav>
      </header>

      <main className={styles.page}>
        {/* Hero */}
        <section className="section" aria-labelledby="hero-title">
          <div className={`container ${styles.heroInner}`}>
            <div className={styles.heroCenter}>
              <img
                src="/brand/tavo-logo.png"
                alt="Tavò"
                style={{ display: "block", marginLeft: "auto", marginRight: "auto", marginBottom: "16px", width: "100px", height: "auto" }}
              />
              <h1 id="hero-title" className="h1">
                Tavò
              </h1>
              <p className="lead" style={{ marginTop: "var(--space-6)" }}>
                Il sistema operativo per la nightlife: eventi, liste PR, richieste di accesso e affiliazione in un’unica piattaforma. Per i club e per chi li vive.
              </p>
              <div className="glass" style={{ maxWidth: "36rem", marginTop: "var(--space-8)", marginLeft: "auto", marginRight: "auto" }}>
                <ul style={{ margin: 0, paddingLeft: "var(--space-6)", color: "var(--muted)" }}>
                  <p>I club gestiscono richieste e affiliazioni da un’unica inbox</p>
                  <p>Richiedi accesso alle liste PR</p>
                  <p>Scopri locali e eventi pubblici</p>
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* How it works */}
        <section id="come-funziona" className="section-sm">
          <div className="container">
            <h2 className="h2 stack">Come funziona</h2>
            <div className="grid-3" style={{ marginTop: "var(--space-8)" }}>
              <article className={`card panel ${styles.stepCard}`}>
                <div className={styles.stepCardContent}>
                  <span className="small" style={{ color: "var(--accent)", fontWeight: 600 }}>1</span>
                  <h3 className="h2" style={{ fontSize: "clamp(18px, 2vw, 22px)", marginTop: "var(--space-2)" }}>Scopri</h3>
                  <p className="small" style={{ marginTop: "var(--space-3)" }}>
                    Sfoglia i club pubblici e gli eventi in vetrina. Nessun account richiesto per esplorare.
                  </p>
                </div>
              </article>
              <article className={`card panel ${styles.stepCard}`}>
                <div className={styles.stepCardContent}>
                  <span className="small" style={{ color: "var(--accent)", fontWeight: 600 }}>2</span>
                  <h3 className="h2" style={{ fontSize: "clamp(18px, 2vw, 22px)", marginTop: "var(--space-2)" }}>Richiedi</h3>
                  <p className="small" style={{ marginTop: "var(--space-3)" }}>
                    Entra in lista PR per un evento o chiedi di affiliare il tuo locale / entrare nello staff. Niente accesso automatico.
                  </p>
                </div>
              </article>
              <article className={`card panel ${styles.stepCard}`}>
                <div className={styles.stepCardContent}>
                  <span className="small" style={{ color: "var(--accent)", fontWeight: 600 }}>3</span>
                  <h3 className="h2" style={{ fontSize: "clamp(18px, 2vw, 22px)", marginTop: "var(--space-2)" }}>Conferma</h3>
                  <p className="small" style={{ marginTop: "var(--space-3)" }}>
                    Lo staff approva o rifiuta. Una volta confermato, hai accesso o il tuo club è su Tavò.
                  </p>
                </div>
              </article>
            </div>
          </div>
        </section>

        {/* Discoteche affiliate preview */}
        <ClubsPreview />

        {/* Personas: Customers vs Clubs */}
        <section id="per-club" className="section">
          <div className="container">
            <h2 className="h2 stack">Per te</h2>
            <div className="grid-2" style={{ marginTop: "var(--space-6)" }}>
              <div className="panel stack">
                <h3 className="h2" style={{ fontSize: "clamp(18px, 2vw, 24px)", color: "var(--text)" }}>
                  Chi vive la nightlife
                </h3>
                <ul>
                  <li>Scoprire club e eventi pubblici</li>
                  <li>Richiedere l’ingresso in lista PR per un evento</li>
                  <li>Proporre l’affiliazione del proprio locale a Tavò</li>
                  <li>Chiedere di entrare nello staff di un club già su Tavò</li>
                </ul>
              </div>
              <div className="panel stack">
                <h3 className="h2" style={{ fontSize: "clamp(18px, 2vw, 24px)", color: "var(--text)" }}>
                  Club e staff
                </h3>
                <ul>
                  <li>Pubblicare eventi e liste PR (pubbliche o solo su invito)</li>
                  <li>Gestione prive e magazzino</li>
                  <li>Gestione richieste di affiliazione e di ingresso nello staff</li>
                  <li>Controllo per ruoli (owner, admin, manager, staff) e isolamento tra tenant</li>
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="section-sm">
          <div className="container">
            <h2 className="h2 stack" style={{ textAlign: "center" }}>Domande frequenti</h2>
            <div className={`faq stack ${styles.faqWrap}`} style={{ marginTop: "var(--space-6)" }}>
              <details>
                <summary>Cos’è Tavò?</summary>
                <p>Tavò è una piattaforma per la nightlife: permette ai club di pubblicare eventi e liste PR e ai clienti di scoprirli, richiedere l’accesso e ottenere conferma dallo staff.</p>
              </details>
              <details>
                <summary>Devo registrarmi per vedere gli eventi?</summary>
                <p>No. La vetrina di club e eventi pubblici è consultabile senza account. Per richiedere l’ingresso in lista PR o per i club per gestire le richieste serve invece accedere.</p>
              </details>
              <details>
                <summary>Come faccio ad affiliare il mio locale?</summary>
                <p>Dopo l’accesso puoi inviare una richiesta di affiliazione (nome locale, contatti, ecc.). Il team la esamina e, in caso di approvazione, il tuo club viene creato su Tavò con te come owner.</p>
              </details>
              <details>
                <summary>Come funziona l’accesso allo staff di un club?</summary>
                <p>Puoi chiedere di entrare nello staff di un club già presente su Tavò. Un admin o il owner del club approva o rifiuta la richiesta e assegna un ruolo (es. staff, manager).</p>
              </details>
              <details>
                <summary>I miei dati sono separati da quelli di altri club?</summary>
                <p>Sì. Ogni club è un tenant isolato: eventi, liste PR e membri dello staff sono visibili e gestibili solo nel proprio contesto.</p>
              </details>
            </div>
          </div>
        </section>

        {/* Footer */}
        <footer className="section-sm" style={{ borderTop: "1px solid var(--line)" }}>
          <div className="container">
            <div className="stack" style={{ alignItems: "center", textAlign: "center" }}>
              <Logo size={80} variant="mark" />
              <p className="small">
                Sistema operativo per la nightlife
              </p>
              <div className={styles.footerLinks}>
              <a href="#come-funziona" className="nav-link small">Come funziona</a>
              <a href="#faq" className="nav-link small">FAQ</a>
              <Link href="/discoteche" className="nav-link small">Discoteche</Link>
                <Link href="/accedi" className="nav-link small">Accedi</Link>
              </div>
            </div>
          </div>
        </footer>
      </main>
    </div>
  );
}
