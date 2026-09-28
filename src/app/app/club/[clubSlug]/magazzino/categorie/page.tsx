import { notFound } from "next/navigation";
import styles from "@/modules/club/ui/club.module.css";
import { requireSession } from "@/lib/auth";
import { requireMembership } from "@/lib/rbac";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as taxonomies from "@/services/product-taxonomies.service";
import { MagazzinoTabsNav } from "../MagazzinoTabsNav";
import { CategorieListClient } from "./CategorieListClient";

type Props = { params: Promise<{ clubSlug: string }> };

const WRITE_ROLES = new Set(["owner", "admin", "manager"]);

export default async function MagazzinoCategoriePage({ params }: Props) {
  const { clubSlug } = await params;
  const session = await requireSession();
  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) notFound();
  const ctx = await requireMembership(tenant.id, session);
  if (!ctx) notFound();

  const canEdit = WRITE_ROLES.has(ctx.membership.role);
  const categories = await taxonomies.listCategories(tenant.id);

  return (
    <main className={styles.main}>
      <h1 className={styles.pageTitle}>Magazzino</h1>
      <MagazzinoTabsNav clubSlug={clubSlug} />
      <div className={styles.clubTabContent}>
        <CategorieListClient
          clubSlug={clubSlug}
          canEdit={canEdit}
          initialCategories={categories}
        />
      </div>
    </main>
  );
}
