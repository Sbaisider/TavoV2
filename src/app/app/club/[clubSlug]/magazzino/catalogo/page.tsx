import { notFound } from "next/navigation";
import styles from "@/modules/club/ui/club.module.css";
import { requireSession } from "@/lib/auth";
import { requireMembership } from "@/lib/rbac";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as productsService from "@/services/products.service";
import * as warehouseStockRepo from "@/repos/warehouse-stock.repo";
import * as warehouseZonesRepo from "@/repos/warehouse-zones.repo";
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

  // Carichiamo TUTTI (inclusi archiviati) + totali stock + breakdown per zona + tutte le zone + tassonomie attive.
  // `allZones` (con isMainWarehouse) serve al modale "Info" per mostrare ANCHE le zone in cui il
  // prodotto non ha mai avuto stock (riga 0 placeholder).
  const [products, totalsMap, zoneBreakdownMap, allZones, categories, volumes] = await Promise.all([
    productsService.listProducts(tenant.id, { activeOnly: false }),
    warehouseStockRepo.getTotalQuantitiesByTenant(tenant.id),
    warehouseStockRepo.getQuantitiesByProductByZone(tenant.id),
    warehouseZonesRepo.listByTenantId(tenant.id, { includeMainWarehouse: true }),
    taxonomies.listCategories(tenant.id, { activeOnly: true }),
    taxonomies.listVolumes(tenant.id, { activeOnly: true }),
  ]);

  const totalsByProduct: Record<string, number> = {};
  for (const [pid, qty] of totalsMap) totalsByProduct[pid] = qty;

  const zonesByProduct: Record<
    string,
    Array<{ zoneId: string; zoneName: string; isMainWarehouse: boolean; quantity: number }>
  > = {};
  for (const [pid, zones] of zoneBreakdownMap) zonesByProduct[pid] = zones;

  // Ordine zone per il modale: magazzino centrale primo, poi sortOrder/nome (già garantito dal repo).
  const sortedAllZones = [...allZones].sort((a, b) => {
    if (a.isMainWarehouse !== b.isMainWarehouse) return a.isMainWarehouse ? -1 : 1;
    if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
    return a.name.localeCompare(b.name);
  });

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
          zonesByProduct={zonesByProduct}
          allZones={sortedAllZones.map((z) => ({
            zoneId: z.id,
            zoneName: z.name,
            isMainWarehouse: z.isMainWarehouse,
          }))}
          categories={categories.map((c) => ({ id: c.id, name: c.name }))}
          volumes={volumes.map((v) => ({ id: v.id, label: v.label }))}
        />
      </div>
    </main>
  );
}
