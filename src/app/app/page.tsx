import type { ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { requireSession } from "@/lib/auth";
import * as userTenantsRepo from "@/repos/userTenants.repo";
import * as tenantsRepo from "@/repos/tenants.repo";
import styles from "./app.module.css";

type SpaceItem = { slug: string; name: string; type: string };

function IconUserCard() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="12" cy="9" r="3.5" stroke="currentColor" strokeWidth="1.5" />
      <path
        d="M5.5 19.5c1-3.2 3.8-5.2 6.5-5.2s5.5 2 6.5 5.2"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** Palla da discoteca (stesso tratto dello switcher locale / foto2) */
function IconDiscoBall() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="12" cy="12" r="8.25" stroke="currentColor" strokeWidth="1.4" />
      <ellipse cx="12" cy="12" rx="8.25" ry="2.85" stroke="currentColor" strokeWidth="1.15" />
      <ellipse cx="12" cy="12" rx="2.85" ry="8.25" stroke="currentColor" strokeWidth="1.15" />
      <path d="M3.75 12h16.5" stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" />
      <path
        d="M12 3.75v16.5"
        stroke="currentColor"
        strokeWidth="1.15"
        strokeLinecap="round"
        opacity="0.35"
      />
      <circle cx="9.2" cy="8.6" r="0.9" fill="currentColor" opacity="0.45" />
      <circle cx="14.8" cy="9.4" r="0.65" fill="currentColor" opacity="0.4" />
      <circle cx="11.2" cy="14.5" r="0.7" fill="currentColor" opacity="0.38" />
      <path
        d="M6.5 6.5c2 1.2 3.2 3.4 3.2 5.5"
        stroke="currentColor"
        strokeWidth="0.85"
        strokeLinecap="round"
        opacity="0.35"
      />
    </svg>
  );
}

function IconExplore() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.4" />
      <path d="M12 7l1.8 4.2L18 13l-4.2 1.8L12 19l-1.8-4.2L6 13l4.2-1.8L12 7z" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />
    </svg>
  );
}

function IconListPr() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function IconAffiliate() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M12 2l3 5.5 6 .5-4.5 4 1.5 6.5L12 16l-6 2.5L7.5 12 3 7.5l6-.5L12 2z"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function IconInbox() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v12l-4-3H6L4 18V6z"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
    </svg>
  );
}

const HUB_FEATURES: { icon: ReactNode; title: string; desc: string }[] = [
  { icon: <IconExplore />, title: "Esplora", desc: "Locali ed eventi pubblici dalla vetrina Tavò." },
  { icon: <IconListPr />, title: "Liste PR", desc: "Richiedi accesso alle liste quando il club lo consente." },
  { icon: <IconAffiliate />, title: "Affiliazione", desc: "Invia la richiesta per gestire il tuo venue sulla piattaforma." },
  { icon: <IconInbox />, title: "Tutto in un posto", desc: "Richieste, messaggi e aggiornamenti organizzati per te." },
];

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
      <section className={`section ${styles.heroSection}`} aria-labelledby="hub-title">
        <div className="container">
          <div className={styles.heroCenter}>
            <p className={styles.heroKicker}>Area riservata</p>
            <Image
              src="/brand/tavo-logo.png"
              alt="Tavò"
              width={100}
              height={100}
              className={styles.heroLogo}
              priority
            />
            <h1 id="hub-title" className={styles.heroTitle}>
              Il tuo spazio Tavò
            </h1>
            <p className={styles.heroLead}>
              Il punto d&apos;accesso al nightlife digitale: profilo, notifiche e strumenti per i locali a cui sei
              collegato. Se gestisci un venue, completa l&apos;affiliazione per sbloccare dashboard e gestione
              eventi.
            </p>
          </div>
        </div>
      </section>

      <section className="section-sm" aria-labelledby="spaces-title">
        <div className="container">
          <header className={styles.sectionHead}>
            <p className={styles.sectionEyebrow}>Accessi rapidi</p>
            <h2 id="spaces-title" className={styles.sectionTitle}>
              I tuoi spazi
            </h2>
          </header>
          <div className={styles.cardGrid}>
            <Link href="/app/personal" className={styles.hubCard} data-variant="personal">
              <div className={styles.hubCardTop}>
                <span className={styles.hubCardIcon} aria-hidden>
                  <IconUserCard />
                </span>
                <span className={styles.hubCardBadge}>Profilo</span>
              </div>
              <h3 className={styles.hubCardTitle}>Customer Area</h3>
              <p className={styles.hubCardDesc}>
                Area cliente: notifiche, vetrina discoteche e strumenti collegati al tuo account.
              </p>
              <div className={styles.hubCardFooter}>
                <span className={styles.hubCardCta}>
                  Entra
                  <span className={styles.hubCardCtaArrow} aria-hidden>
                    →
                  </span>
                </span>
              </div>
            </Link>
            {clubs.map((club) => (
              <Link key={club.slug} href={`/app/club/${club.slug}`} className={styles.hubCard} data-variant="club">
                <div className={styles.hubCardTop}>
                  <span className={styles.hubCardIcon} aria-hidden>
                    <IconDiscoBall />
                  </span>
                  <span className={styles.hubCardBadge}>Operativo</span>
                </div>
                <h3 className={styles.hubCardTitle}>{club.name}</h3>
                <p className={styles.hubCardDesc}>
                  Dashboard, richieste piantina, serate, tavoli e strumenti per il team del locale.
                </p>
                <div className={styles.hubCardFooter}>
                  <span className={styles.hubCardCta}>
                    Apri locale
                    <span className={styles.hubCardCtaArrow} aria-hidden>
                      →
                    </span>
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className={`section-sm ${styles.lowerSection}`} aria-label="Azioni e informazioni">
        <div className="container">
          <div className={styles.cardGrid}>
            {clubs.length === 0 ? (
              <article className={styles.panelCard}>
                <div className={styles.panelCardAccent} aria-hidden />
                <h2 className={styles.panelCardTitle}>Richiedi affiliazione</h2>
                <p className={styles.panelCardDesc}>
                  Hai un locale e vuoi gestirlo su Tavò? Invia la richiesta: una volta approvata, avrai accesso a
                  eventi, liste PR e richieste di accesso dai tuoi ospiti.
                </p>
                <Link href="/app/affiliazione" className={`btn btn-primary ${styles.affiliazioneCta}`}>
                  Richiedi affiliazione
                </Link>
              </article>
            ) : null}

            <article className={`${styles.panelCard} ${clubs.length === 0 ? "" : styles.hubFullWidth}`}>
              <div className={styles.panelCardAccent} aria-hidden />
              <h2 className={styles.panelCardTitle}>Cosa puoi fare su Tavò</h2>
              <p className={styles.panelCardDesc} style={{ marginBottom: 0 }}>
                Panoramica delle azioni principali: dalla scoperta alla gestione quotidiana.
              </p>
              <div className={styles.hubFeaturesWrap}>
                <ul className={styles.hubFeaturesGrid}>
                  {HUB_FEATURES.map((f) => (
                    <li key={f.title} className={styles.hubFeatureItem}>
                      <span className={styles.hubFeatureIcon} aria-hidden>
                        {f.icon}
                      </span>
                      <p className={styles.hubFeatureText}>
                        <strong>{f.title}</strong>
                        <span className={styles.hubFeatureDesc}>{f.desc}</span>
                      </p>
                    </li>
                  ))}
                </ul>
              </div>
            </article>

            <article className={`${styles.panelCard} ${styles.panelMuted} ${styles.hubFullWidth}`}>
              <div className={styles.panelCardAccent} aria-hidden />
              <h2 className={styles.panelCardTitle}>In arrivo</h2>
              <p className={styles.sectionMutedNote}>
                Stiamo lavorando su esplorazione club ed eventi integrata nell&apos;hub, notifiche più intelligenti
                e un riepilogo attività ancora più chiaro.
              </p>
              <p className={styles.hubRoadmapBadge}>
                <span className={styles.hubRoadmapDot} aria-hidden />
                Aggiornamenti progressivi — resta sulla piattaforma per le novità
              </p>
            </article>
          </div>
        </div>
      </section>
    </main>
  );
}
