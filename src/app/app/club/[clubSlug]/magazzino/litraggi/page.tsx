import { notFound } from "next/navigation";
import styles from "@/modules/club/ui/club.module.css";
import { requireSession } from "@/lib/auth";
import { requireMembership } from "@/lib/rbac";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as taxonomies from "@/services/product-taxonomies.service";
import { MagazzinoTabsNav } from "../MagazzinoTabsNav";
import { LitraggiListClient } from "./LitraggiListClient";

type Props = { params: Promise<{ clubSlug: string }> };

const WRITE_ROLES = new Set(["owner", "admin", "manager"]);

export default async function MagazzinoLitraggiPage({ params }: Props) {
  const { clubSlug } = await params;
  const session = await requireSession();
  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) notFound();
  const ctx = await requireMembership(tenant.id, session);
  if (!ctx) notFound();

  const canEdit = WRITE_ROLES.has(ctx.membership.role);
  const volumes = await taxonomies.listVolumes(tenant.id);

  return (
    <main className={styles.main}>
      <h1 className={styles.pageTitle}>Magazzino</h1>
      <MagazzinoTabsNav clubSlug={clubSlug} />
      <div className={styles.clubTabContent}>
        <LitraggiListClient
          clubSlug={clubSlug}
          canEdit={canEdit}
          initialVolumes={volumes}
        />
      </div>
    </main>
  );
}
