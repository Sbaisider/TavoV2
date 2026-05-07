import Link from "next/link";
import { requireSession } from "@/lib/auth";
import * as userTenantsRepo from "@/repos/userTenants.repo";
import * as tenantsRepo from "@/repos/tenants.repo";
import styles from "./app.module.css";

type SpaceItem = { slug: string; name: string; type: string };

/* ============================================================ Icons */

function IconUser() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="12" cy="9" r="3.6" stroke="currentColor" strokeWidth="1.5" />
      <path
        d="M5 19.5c1.1-3.4 4-5.5 7-5.5s5.9 2.1 7 5.5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

function IconDiscoBall() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="12" cy="12" r="8.4" stroke="currentColor" strokeWidth="1.4" />
      <ellipse cx="12" cy="12" rx="8.4" ry="2.85" stroke="currentColor" strokeWidth="1.15" />
      <ellipse cx="12" cy="12" rx="2.85" ry="8.4" stroke="currentColor" strokeWidth="1.15" />
      <path d="M3.6 12h16.8" stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" />
      <path d="M12 3.6v16.8" stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" opacity="0.4" />
      <circle cx="9.2" cy="8.6" r="0.95" fill="currentColor" opacity="0.55" />
      <circle cx="14.8" cy="9.4" r="0.7" fill="currentColor" opacity="0.5" />
      <circle cx="11.2" cy="14.5" r="0.75" fill="currentColor" opacity="0.45" />
    </svg>
  );
}

function IconAffiliate() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M12 2l3 5.5 6 .5-4.5 4 1.5 6.5L12 16l-6 2.5L7.5 12 3 7.5l6-.5L12 2z"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function IconArrowRight() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M5 12h14M13 5l7 7-7 7" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/* ============================================================ Page */

export default async function AppHubPage() {
  const session = await requireSession();
  const memberships = await userTenantsRepo.findAllByUserId(session.uid);
  const spaces: SpaceItem[] = [];
  for (const m of memberships) {
    const tenant = await tenantsRepo.findById(m.tenantId);
    if (tenant) spaces.push({ slug: tenant.slug, name: tenant.name, type: tenant.type ?? "club" });
  }
  const clubs = spaces.filter((s) => s.type === "club");
  const primaryClub = clubs[0] ?? null;
  const otherClubs = clubs.slice(1);

  return (
    <main className={styles.page}>
      <section className={styles.splitHero} aria-label="Scegli dove andare">
        {/* ============== Sinistra: Customer Area ============== */}
        <div className={styles.splitArea} data-variant="personal">
          <Link
            href="/app/personal"
            className={styles.splitAreaCover}
            aria-label="Vai alla Customer Area"
          />
          <div className={styles.splitContent}>
            <span className={styles.splitEyebrow}>
              <span className={styles.splitEyebrowDot} aria-hidden />
              Profilo personale
            </span>
            <span className={styles.splitIcon} aria-hidden>
              <IconUser />
            </span>
            <h2 className={styles.splitTitle}>Customer Area</h2>
            <p className={styles.splitLead}>
              Notifiche, vetrina discoteche e strumenti collegati al tuo account personale.
            </p>
            <span className={styles.splitCta}>
              Entra
              <span className={styles.splitCtaArrow} aria-hidden>
                <IconArrowRight />
              </span>
            </span>
          </div>
        </div>

        {/* ============== Destra: Locale o Affiliazione ============== */}
        {primaryClub ? (
          <div className={styles.splitArea} data-variant="club">
            <Link
              href={`/app/club/${primaryClub.slug}`}
              className={styles.splitAreaCover}
              aria-label={`Apri ${primaryClub.name}`}
            />
            <div className={styles.splitContent}>
              <span className={styles.splitEyebrow}>
                <span className={styles.splitEyebrowDot} aria-hidden />
                Operativo locale
              </span>
              <span className={styles.splitIcon} aria-hidden>
                <IconDiscoBall />
              </span>
              <h2 className={styles.splitTitle}>{primaryClub.name}</h2>
              <p className={styles.splitLead}>
                Dashboard, serate, tavoli, liste PR e tutti gli strumenti per il tuo team.
              </p>
              <span className={styles.splitCta}>
                Apri locale
                <span className={styles.splitCtaArrow} aria-hidden>
                  <IconArrowRight />
                </span>
              </span>
              {otherClubs.length > 0 ? (
                <div className={styles.splitSubList} aria-label="Altri locali">
                  {otherClubs.map((c) => (
                    <Link
                      key={c.slug}
                      href={`/app/club/${c.slug}`}
                      className={styles.splitSubItem}
                    >
                      <IconDiscoBall />
                      <span>{c.name}</span>
                      <span className={styles.splitSubItemArrow} aria-hidden>
                        →
                      </span>
                    </Link>
                  ))}
                </div>
              ) : null}
            </div>
          </div>
        ) : (
          <div className={styles.splitArea} data-variant="club">
            <Link
              href="/app/affiliazione"
              className={styles.splitAreaCover}
              aria-label="Richiedi affiliazione del tuo locale"
            />
            <div className={styles.splitContent}>
              <span className={styles.splitEyebrow}>
                <span className={styles.splitEyebrowDot} aria-hidden />
                Affilia il tuo locale
              </span>
              <span className={styles.splitIcon} aria-hidden>
                <IconAffiliate />
              </span>
              <h2 className={styles.splitTitle}>Apri il tuo locale</h2>
              <p className={styles.splitLead}>
                Gestisci la tua discoteca con Tavò: invia la richiesta di affiliazione e una volta
                approvata avrai accesso a dashboard, serate, tavoli e liste PR.
              </p>
              <span className={styles.splitCta}>
                Richiedi affiliazione
                <span className={styles.splitCtaArrow} aria-hidden>
                  <IconArrowRight />
                </span>
              </span>
            </div>
          </div>
        )}
      </section>
    </main>
  );
}
