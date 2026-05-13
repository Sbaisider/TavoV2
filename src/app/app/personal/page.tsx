import Link from "next/link";
import { requireSession } from "@/lib/auth";
import * as userTenantsRepo from "@/repos/userTenants.repo";
import * as tenantsRepo from "@/repos/tenants.repo";
import styles from "../app.module.css";

/* ============================================================ Icons */

function IconAffiliate() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M12 2l3 5.5 6 .5-4.5 4 1.5 6.5L12 16l-6 2.5L7.5 12 3 7.5l6-.5L12 2z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
    </svg>
  );
}

function IconArrowRight() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M5 12h14M13 5l7 7-7 7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function IconSparkle() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M12 3l1.8 5.4L19 10l-5.2 1.6L12 17l-1.8-5.4L5 10l5.2-1.6L12 3z" fill="currentColor" opacity="0.85" />
      <path d="M18.5 14l.9 2.6L22 17.5l-2.6.9L18.5 21l-.9-2.6L15 17.5l2.6-.9L18.5 14z" fill="currentColor" opacity="0.55" />
    </svg>
  );
}

/* ============================================================ Page */

function getInitials(name: string): string {
  if (!name) return "?";
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return (parts[0]?.[0] ?? "").toUpperCase() || "?";
  return ((parts[0]?.[0] ?? "") + (parts[parts.length - 1]?.[0] ?? "")).toUpperCase();
}

function getGreeting(): string {
  const h = new Date().getHours();
  if (h < 6) return "Buonanotte";
  if (h < 12) return "Buongiorno";
  if (h < 19) return "Ciao";
  return "Buonasera";
}

/**
 * Customer Area: spazio personale dell'utente.
 * Layout B2C-friendly: hero personalizzato, featured card grande sulla vetrina
 * discoteche, grid secondaria di strumenti.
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

  const firstName = session.name?.split(" ")[0] || null;
  const initials = getInitials(session.name ?? session.email ?? "?");
  const greeting = getGreeting();

  return (
    <main className={styles.personalPage}>
      {/* Halo amber soft decorativo in alto */}
      <div className={styles.personalHalo} aria-hidden />

      <div className={styles.personalContainer}>
        <Link href="/app" className={styles.personalBackLink}>
          <span aria-hidden>←</span> Torna all&apos;hub
        </Link>

        {/* ============== Hero personalizzato ============== */}
        <header className={styles.personalHero}>
          <div className={styles.personalHeroLeft}>
            <span className={styles.personalAvatar} aria-hidden>
              {initials}
            </span>
            <div className={styles.personalHeroText}>
              <span className={styles.personalHeroEyebrow}>
                <IconSparkle />
                <span>Customer Area</span>
              </span>
              <h1 className={styles.personalHeroTitle}>
                {greeting}{firstName ? `, ${firstName}` : ""}
              </h1>
              <p className={styles.personalHeroLead}>
                Cosa vuoi fare oggi?
              </p>
            </div>
          </div>
        </header>

        {/* ============== Featured: Esplora discoteche (hero card) ============== */}
        <Link href="/app/personal/vetrina" className={styles.personalFeatured}>
          <div className={styles.personalFeaturedDecor} aria-hidden>
            <span className={styles.personalFeaturedOrb1} />
            <span className={styles.personalFeaturedOrb2} />
            <span className={styles.personalFeaturedOrb3} />
            <span className={styles.personalFeaturedDot1} />
            <span className={styles.personalFeaturedDot2} />
            <span className={styles.personalFeaturedDot3} />
          </div>
          <div className={styles.personalFeaturedContent}>
            <span className={styles.personalFeaturedBadge}>
              <span className={styles.personalFeaturedBadgeDot} />
              In vetrina
            </span>
            <h2 className={styles.personalFeaturedTitle}>Scopri i locali su Tavò</h2>
            <p className={styles.personalFeaturedLead}>
              Esplora club ed eventi pubblici, salva i tuoi preferiti e segui le serate dei
              locali che ti piacciono di più.
            </p>
            <span className={styles.personalFeaturedCta}>
              Apri la vetrina
              <span className={styles.personalFeaturedCtaArrow} aria-hidden>
                <IconArrowRight />
              </span>
            </span>
          </div>
          <div className={styles.personalFeaturedIcon} aria-hidden>
            <img
              src="/brand/tavo-logo.png"
              alt=""
              className={styles.personalFeaturedLogo}
            />
          </div>
        </Link>

        {/* ============== CTA Affiliazione (solo se no club) ============== */}
        {!hasClub && (
          <Link href="/app/affiliazione" className={styles.personalCtaBanner}>
            <span className={styles.personalCtaBannerIcon} aria-hidden>
              <IconAffiliate />
            </span>
            <div className={styles.personalCtaBannerBody}>
              <span className={styles.personalCtaBannerTitle}>Hai un locale?</span>
              <span className={styles.personalCtaBannerDesc}>
                Affilialo a Tavò: una volta approvato avrai accesso a serate, tavoli, liste PR e cambusa.
              </span>
            </div>
            <span className={styles.personalCtaBannerArrow} aria-hidden>
              <IconArrowRight />
            </span>
          </Link>
        )}

      </div>
    </main>
  );
}
