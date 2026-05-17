import { notFound } from "next/navigation";
import styles from "../../../club.module.css";
import { requireSession } from "@/lib/auth";
import { requireMembership } from "@/lib/rbac";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as productsService from "@/services/products.service";
import * as warehouseStockRepo from "@/repos/warehouse-stock.repo";
import * as taxonomies from "@/services/product-taxonomies.service";
import { MagazzinoTabsNav } from "../MagazzinoTabsNav";
import { CatalogoProdottiClient } from "./CatalogoProdottiClient";

type Props = { params: Promise<{ clubSlug: string }> };

const WRITE_ROLES = new Set(["owner", "admin", "manager"]);

export default async function MagazzinoCatalogoPage({ params }: Props) {
  const { clubSlug } = await params;
  const session = await requireSession();
  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) notFound();
  const ctx = await requireMembership(tenant.id, session);
  if (!ctx) notFound();

  const canEdit = WRITE_ROLES.has(ctx.membership.role);

  // Carichiamo TUTTI (inclusi archiviati) + totali stock + categorie e litraggi attivi.
  const [products, totalsMap, categories, volumes] = await Promise.all([
    productsService.listProducts(tenant.id, { activeOnly: false }),
    warehouseStockRepo.getTotalQuantitiesByTenant(tenant.id),
    taxonomies.listCategories(tenant.id, { activeOnly: true }),
    taxonomies.listVolumes(tenant.id, { activeOnly: true }),
  ]);

  const totalsByProduct: Record<string, number> = {};
  for (const [pid, qty] of totalsMap) totalsByProduct[pid] = qty;

  return (
    <main className={styles.main}>
      <h1 className={styles.pageTitle}>Magazzino</h1>
      <MagazzinoTabsNav clubSlug={clubSlug} />
      <div className={styles.clubTabContent}>
        <CatalogoProdottiClient
          clubSlug={clubSlug}
          canEdit={canEdit}
          initialProducts={products}
          totalsByProduct={totalsByProduct}
          categories={categories.map((c) => ({ id: c.id, name: c.name }))}
          volumes={volumes.map((v) => ({ id: v.id, label: v.label }))}
        />
      </div>
    </main>
  );
}
