import type { ReactElement } from "react";
import Link from "next/link";
import { requireSession } from "@/lib/auth";
import * as userTenantsRepo from "@/repos/userTenants.repo";
import * as tenantsRepo from "@/repos/tenants.repo";
import styles from "../app.module.css";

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

function IconBell() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M12 22a2.5 2.5 0 0 0 2.45-2h-4.9A2.5 2.5 0 0 0 12 22z"
        fill="currentColor"
        opacity="0.35"
      />
      <path
        d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function IconExploreClubs() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.4" />
      <path
        d="M12 7l1.8 4.2L18 13l-4.2 1.8L12 19l-1.8-4.2L6 13l4.2-1.8L12 7z"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
    </svg>
  );
}

type ActionItem = {
  href: string;
  title: string;
  desc: string;
  Icon: () => ReactElement;
};

/**
 * Customer area landing (ex spazio personale).
 * Accessible to all authenticated users; does not require a personal tenant.
 */
export default async function PersonalWorkspacePage() {
  const session = await requireSession();
  const memberships = await userTenantsRepo.findAllByUserId(session.uid);
  let hasClub = false;
  for (const m of memberships) {
    const tenant = await tenantsRepo.findById(m.tenantId);
    if (tenant?.type === "club") {
      hasClub = true;
      break;
    }
  }

  const actions: ActionItem[] = [];

  if (!hasClub) {
    actions.push({
      href: "/app/affiliazione",
      title: "Richiedi affiliazione",
      desc: "Collega il tuo locale a Tavò e ottieni gli strumenti di gestione dopo l'approvazione.",
      Icon: IconAffiliate,
    });
  }

  actions.push(
    {
      href: "/app/notifiche",
      title: "Notifiche",
      desc: "Messaggi, aggiornamenti e richieste legate al tuo account e ai locali.",
      Icon: IconBell,
    },
    {
      href: "/discoteche",
      title: "Esplora discoteche",
      desc: "Scopri i club su Tavò, eventi in vetrina e profili pubblici.",
      Icon: IconExploreClubs,
    }
  );

  return (
    <main className={styles.page}>
      <section className={`section ${styles.personalSection}`}>
        <div className="container">
          <div className={styles.personalInner}>
            <Link href="/app" className={styles.personalBack}>
              <span aria-hidden>←</span>
              Torna all&apos;hub
            </Link>

            <header className={styles.personalIntro}>
              <p className={styles.heroKicker}>Area cliente</p>
              <h1 className={styles.personalTitle}>Customer Area</h1>
            </header>

            <div className={styles.personalPanel}>
              <div className={styles.personalPanelAccent} aria-hidden />
              <ul className={styles.personalActionList}>
                {actions.map(({ href, title, desc, Icon }) => (
                  <li key={href}>
                    <Link href={href} className={styles.personalActionLink}>
                      <span className={styles.personalActionIcon} aria-hidden>
                        <Icon />
                      </span>
                      <span className={styles.personalActionBody}>
                        <p className={styles.personalActionTitle}>{title}</p>
                        <p className={styles.personalActionDesc}>{desc}</p>
                      </span>
                      <span className={styles.personalActionChevron} aria-hidden>
                        →
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
