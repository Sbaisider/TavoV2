import Link from "next/link";
import { notFound } from "next/navigation";
import styles from "@/modules/club/ui/club.module.css";
import { requireSession } from "@/lib/auth";
import { requireMembership } from "@/lib/rbac";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as productsService from "@/services/products.service";
import * as stockLoadsService from "@/services/stock-loads.service";
import * as warehouseService from "@/services/warehouse.service";
import * as taxonomies from "@/services/product-taxonomies.service";
import { MagazzinoTabsNav } from "../MagazzinoTabsNav";
import { StockListClient } from "./StockListClient";

type Props = { params: Promise<{ clubSlug: string }> };

const WRITE_ROLES = new Set(["owner", "admin", "manager"]);

export default async function MagazzinoStockPage({ params }: Props) {
  const { clubSlug } = await params;
  const session = await requireSession();
  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) notFound();
  const ctx = await requireMembership(tenant.id, session);
  if (!ctx) notFound();

  const canEdit = WRITE_ROLES.has(ctx.membership.role);

  const [loads, productsList, mainResult, categories, volumes] = await Promise.all([
    stockLoadsService.listLoads(tenant.id),
    productsService.listProducts(tenant.id, { activeOnly: true }),
    warehouseService.ensureMainWarehouse(tenant.id),
    taxonomies.listCategories(tenant.id, { activeOnly: true }),
    taxonomies.listVolumes(tenant.id, { activeOnly: true }),
  ]);

  const noLocationAvailable = !mainResult.ok && mainResult.code === "NO_LOCATION_AVAILABLE";

  if (noLocationAvailable) {
    return (
      <main className={styles.main}>
        <h1 className={styles.pageTitle}>Magazzino</h1>
        <MagazzinoTabsNav clubSlug={clubSlug} />
        <div className={styles.clubTabContent}>
          <div className={styles.emptyState}>
            <p>Devi prima creare una sede del club per usare il Magazzino.</p>
            <Link href={`/app/club/${clubSlug}/sedi`} className={styles.btnPrimary}>
              Vai alle Sedi
            </Link>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className={styles.main}>
      <h1 className={styles.pageTitle}>Magazzino</h1>
      <MagazzinoTabsNav clubSlug={clubSlug} />
      <div className={styles.clubTabContent}>
        <StockListClient
          clubSlug={clubSlug}
          canEdit={canEdit}
          initialLoads={loads}
          products={productsList.map((p) => ({
            id: p.id,
            name: p.name,
            category: p.category,
            volumeLabel: p.volumeLabel,
            defaultPriceCents: p.defaultPriceCents,
            packSize: p.packSize,
          }))}
          categories={categories.map((c) => ({ id: c.id, name: c.name }))}
          volumes={volumes.map((v) => ({ id: v.id, label: v.label }))}
        />
      </div>
    </main>
  );
}
