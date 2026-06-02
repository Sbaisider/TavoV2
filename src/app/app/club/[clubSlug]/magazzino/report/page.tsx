import { notFound } from "next/navigation";
import styles from "../../../club.module.css";
import { requireSession } from "@/lib/auth";
import { requireMembership } from "@/lib/rbac";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as warehouseReports from "@/services/warehouse-reports.service";
import * as productsRepo from "@/repos/products.repo";
import { MagazzinoTabsNav } from "../MagazzinoTabsNav";
import { ReportListClient } from "./ReportListClient";

type Props = { params: Promise<{ clubSlug: string }> };

export default async function MagazzinoReportPage({ params }: Props) {
  const { clubSlug } = await params;
  const session = await requireSession();
  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) notFound();
  const ctx = await requireMembership(tenant.id, session);
  if (!ctx) notFound();

  // Fetch parallelo: consumi 30gg default + slow movers 30gg default + valore inventario
  // + lista prodotti per il dropdown filtro consumi.
  const [consumption, slowMovers, inventory, products] = await Promise.all([
    warehouseReports.getConsumptionByPeriod(tenant.id, { groupBy: "day" }),
    warehouseReports.getSlowMovers(tenant.id, { daysSinceLastSale: 30 }),
    warehouseReports.getInventoryValue(tenant.id),
    productsRepo.listByTenantId(tenant.id, { activeOnly: true }),
  ]);

  const productsLite = products.map((p) => ({
    id: p.id,
    name: p.name,
    volumeLabel: p.volumeLabel,
  }));

  return (
    <main className={styles.main}>
      <h1 className={styles.pageTitle}>Magazzino</h1>
      <MagazzinoTabsNav clubSlug={clubSlug} />
      <div className={styles.clubTabContent}>
        <ReportListClient
          clubSlug={clubSlug}
          initialConsumption={consumption}
          initialSlowMovers={slowMovers}
          initialInventory={inventory}
          products={productsLite}
        />
      </div>
    </main>
  );
}
