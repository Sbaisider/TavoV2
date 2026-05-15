import Link from "next/link";
import { requireSession } from "@/lib/auth";
import * as userTenantsRepo from "@/repos/userTenants.repo";
import * as tenantsRepo from "@/repos/tenants.repo";
import { sqliteDb } from "@/db";
import styles from "../app.module.css";
import personalStyles from "./personal.module.css";

/** Dati freschi a ogni render: i contatori riflettono lo stato corrente. */
export const dynamic = "force-dynamic";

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

/* ============================================================ Helpers */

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
 * Conta le liste PR a cui l'utente fa parte (entries con user_id, distinct per pr_list_id).
 */
function countUserLists(userId: string): number {
  try {
    const row = sqliteDb
      .prepare(`SELECT COUNT(DISTINCT pr_list_id) AS n FROM pr_list_entries WHERE user_id = ?`)
      .get(userId) as { n?: number } | undefined;
    return row?.n ?? 0;
  } catch {
    return 0;
  }
}

/**
 * Panoramica Customer Area: hero personalizzato + contatori dati personali
 * (es. numero liste) + eventuale CTA affiliazione se l'utente non ha ancora
 * un club collegato.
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
  const listsCount = countUserLists(session.uid);

  return (
    <div className={styles.personalPage}>
      {/* Halo amber soft decorativo in alto */}
      <div className={styles.personalHalo} aria-hidden />

      <div className={styles.personalContainer}>
        {/* ============== Hero personalizzato ============== */}
        <header className={styles.personalHero}>
          <div className={styles.personalHeroLeft}>
            <span className={styles.personalAvatar} aria-hidden>
              {initials}
            </span>
            <div className={styles.personalHeroText}>
              <h1 className={styles.personalHeroTitle}>
                {greeting}{firstName ? `, ${firstName}` : ""}
              </h1>
            </div>
          </div>
        </header>

        {/* ============== Card dati personali ============== */}
        <section className={personalStyles.statGrid} aria-label="Statistiche personali">
          <Link href="/app/personal/liste" className={personalStyles.statCard}>
            <span className={personalStyles.statCardTitle}>Liste</span>
            <span className={personalStyles.statCardValue}>{listsCount}</span>
            <span className={personalStyles.statCardHint}>Liste a cui fai parte</span>
          </Link>
        </section>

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
    </div>
  );
}
