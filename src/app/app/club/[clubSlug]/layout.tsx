import { redirect, notFound } from "next/navigation";
import Link from "next/link";
import { requireSession } from "@/lib/auth";
import { requireMembership } from "@/lib/rbac";
import * as tenantsRepo from "@/repos/tenants.repo";
import { ClubNav } from "../ClubNav";
import { ClubSpaceSwitcher } from "../ClubSpaceSwitcher";
import styles from "../club.module.css";

type Props = {
  children: React.ReactNode;
  params: Promise<{ clubSlug: string }>;
};

/**
 * Slug-based club layout: resolves clubSlug → tenant, requires club type and membership.
 * Renders the same club shell (header + sidebar nav) as before; used for /app/club/[clubSlug]/*.
 */
export default async function ClubSlugLayout({ children, params }: Props) {
  const session = await requireSession();
  const { clubSlug } = await params;

  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) notFound();
  if (tenant.type !== "club") redirect("/app");

  const ctx = await requireMembership(tenant.id, session);
  if (!ctx) redirect("/app");

  return (
    <div className={styles.clubShell}>
      <header className={styles.clubHeader}>
        <div className={styles.clubHeaderLeft}>
          <Link href="/app" className="nav-link" style={{ fontWeight: 700, fontSize: "1.1rem" }}>
            Tavò
          </Link>
          <ClubSpaceSwitcher clubSlug={clubSlug} clubName={tenant.name} />
        </div>
        <Link href="/app" className="btn small">
          Torna all&apos;area personale
        </Link>
      </header>
      <div className={styles.clubBody}>
        <ClubNav />
        <div id="club-app-main" className={styles.main}>
          {children}
        </div>
      </div>
    </div>
  );
}
