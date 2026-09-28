import { notFound } from "next/navigation";
import styles from "@/modules/club/ui/club.module.css";
import { requireSession } from "@/lib/auth";
import { requireMembership } from "@/lib/rbac";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as stockMovementsService from "@/services/stock-movements.service";
import * as warehouseService from "@/services/warehouse.service";
import * as productsRepo from "@/repos/products.repo";
import { MagazzinoTabsNav } from "../MagazzinoTabsNav";
import { MovimentiListClient } from "./MovimentiListClient";

type Props = { params: Promise<{ clubSlug: string }> };

export default async function MagazzinoMovimentiPage({ params }: Props) {
  const { clubSlug } = await params;
  const session = await requireSession();
  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) notFound();
  const ctx = await requireMembership(tenant.id, session);
  if (!ctx) notFound();

  // Fetch parallelo: movimenti iniziali (no filtri) + zones (incluso centrale per
  // il dropdown filtro) + products (per dropdown filtro). Tutti read-only su questa pagina.
  const [initialMovements, zones, products] = await Promise.all([
    stockMovementsService.listMovements(tenant.id),
    warehouseService.listZones(tenant.id, { includeMainWarehouse: true }),
    productsRepo.listByTenantId(tenant.id),
  ]);

  // Sguardo "lite" sui prodotti per non passare campi pesanti al client.
  const productsLite = products.map((p) => ({
    id: p.id,
    name: p.name,
    volumeLabel: p.volumeLabel,
  }));

  // Sguardo "lite" sulle zone con flag centrale per l'etichetta.
  const zonesLite = zones.map((z) => ({
    id: z.id,
    name: z.name,
    isMainWarehouse: z.isMainWarehouse,
  }));

  return (
    <main className={styles.main}>
      <h1 className={styles.pageTitle}>Magazzino</h1>
      <MagazzinoTabsNav clubSlug={clubSlug} />
      <div className={styles.clubTabContent}>
        <MovimentiListClient
          clubSlug={clubSlug}
          initialMovements={initialMovements}
          zones={zonesLite}
          products={productsLite}
        />
      </div>
    </main>
  );
}
