import Image from "next/image";
import Link from "next/link";
import styles from "./app.module.css";

export default function AppHubPage() {
  return (
    <main className={styles.page}>
      {/* Hero */}
      <section className={`section ${styles.heroSection}`} aria-labelledby="hub-title">
        <div className="container">
          <div className={styles.heroCenter}>
            <Image
              src="/brand/tavo-logo.png"
              alt="Tavò"
              width={100}
              height={100}
              className={styles.heroLogo}
            />
            <h1 id="hub-title" className="h1">
              Il tuo spazio Tavò
            </h1>
            <p className="lead" style={{ marginTop: "var(--space-4)", maxWidth: "32rem", marginLeft: "auto", marginRight: "auto" }}>
              La tua area personale sulla piattaforma nightlife. Richiedi l’affiliazione del tuo locale per sbloccare, dopo l’approvazione, gli strumenti dedicati alla gestione del venue.
            </p>
          </div>
        </div>
      </section>

      {/* Content cards */}
      <section className="section-sm">
        <div className="container">
          <div className={styles.cardGrid}>
            <article className={`card panel ${styles.card}`}>
              <h2 className="h2" style={{ fontSize: "clamp(18px, 2vw, 22px)" }}>
                Il tuo spazio Tavò
              </h2>
              <p className="small" style={{ marginTop: "var(--space-3)" }}>
                Qui trovi il tuo account Tavò: richieste di affiliazione e, dopo l’approvazione, accesso agli strumenti per eventi, liste PR e gestione del locale.
              </p>
            </article>

            <article className={`card panel ${styles.card}`}>
              <h2 className="h2" style={{ fontSize: "clamp(18px, 2vw, 22px)" }}>
                Richiedi affiliazione
              </h2>
              <p className="small" style={{ marginTop: "var(--space-3)" }}>
                Hai un locale e vuoi gestirlo su Tavò? Richiedi l’affiliazione. Una volta approvata, avrai accesso agli strumenti di gestione eventi, liste PR e richieste di accesso.
              </p>
              <Link href="/app/affiliazione" className="btn btn-primary" style={{ marginTop: "var(--space-4)", display: "inline-flex" }}>
                Richiedi affiliazione
              </Link>
            </article>

            <article className={`card panel ${styles.card}`}>
              <h2 className="h2" style={{ fontSize: "clamp(18px, 2vw, 22px)" }}>
                Cosa potrai fare
              </h2>
              <ul className="small" style={{ marginTop: "var(--space-3)", paddingLeft: "var(--space-6)", color: "var(--muted)" }}>
                <li>Scoprire locali e eventi pubblici</li>
                <li>Richiedere l’accesso alle liste PR</li>
                <li>Proporre l’affiliazione del tuo locale</li>
                <li>Gestire richieste e affiliazioni da un’unica inbox</li>
              </ul>
            </article>

            <article className={`card panel ${styles.card}`}>
              <h2 className="h2" style={{ fontSize: "clamp(18px, 2vw, 22px)", color: "var(--muted)" }}>
                In arrivo
              </h2>
              <p className="small" style={{ marginTop: "var(--space-3)" }}>
                Stiamo lavorando per portarti altre funzionalità: esplorazione club e eventi da qui, notifiche e aggiornamenti.
              </p>
            </article>
          </div>
        </div>
      </section>
    </main>
  );
}
