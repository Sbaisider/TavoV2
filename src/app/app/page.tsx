import Image from "next/image";
import Link from "next/link";
import { requireSession } from "@/lib/auth";
import * as userTenantsRepo from "@/repos/userTenants.repo";
import * as tenantsRepo from "@/repos/tenants.repo";
import styles from "./app.module.css";

type SpaceItem = { slug: string; name: string; type: string };

export default async function AppHubPage() {
  const session = await requireSession();
  const memberships = await userTenantsRepo.findAllByUserId(session.uid);
  const spaces: SpaceItem[] = [];
  for (const m of memberships) {
    const tenant = await tenantsRepo.findById(m.tenantId);
    if (tenant) spaces.push({ slug: tenant.slug, name: tenant.name, type: tenant.type ?? "club" });
  }
  const clubs = spaces.filter((s) => s.type === "club");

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

      {/* Spaces: personal + clubs */}
      <section className="section-sm" aria-labelledby="spaces-title">
        <div className="container">
          <h2 id="spaces-title" className="h2" style={{ marginBottom: "var(--space-4)" }}>
            I tuoi spazi
          </h2>
          <div className={styles.cardGrid}>
            <Link
              href="/app/personal"
              className={`card panel ${styles.card}`}
              style={{ textDecoration: "none", color: "inherit" }}
            >
              <h3 className="h2" style={{ fontSize: "clamp(18px, 2vw, 22px)" }}>
                Spazio personale
              </h3>
              <p className="small" style={{ marginTop: "var(--space-3)" }}>
                Il tuo account Tavò, richieste di affiliazione, notifiche e accesso ai locali.
              </p>
              <span className="nav-link" style={{ marginTop: "auto", fontWeight: 600 }}>
                Apri spazio personale →
              </span>
            </Link>
            {clubs.map((club) => (
              <Link
                key={club.slug}
                href={`/app/club/${club.slug}`}
                className={`card panel ${styles.card}`}
                style={{ textDecoration: "none", color: "inherit" }}
              >
                <h3 className="h2" style={{ fontSize: "clamp(18px, 2vw, 22px)" }}>
                  {club.name}
                </h3>
                <p className="small" style={{ marginTop: "var(--space-3)" }}>
                  Area operativa del locale: dashboard, richiesta piantina e strumenti di gestione.
                </p>
                <span className="nav-link" style={{ marginTop: "auto", fontWeight: 600 }}>
                  Apri locale →
                </span>
              </Link>
            ))}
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
