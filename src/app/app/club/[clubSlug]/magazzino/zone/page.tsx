import { notFound } from "next/navigation";
import styles from "@/modules/club/ui/club.module.css";
import { requireSession } from "@/lib/auth";
import { requireMembership } from "@/lib/rbac";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as locationsRepo from "@/repos/locations.repo";
import * as warehouseService from "@/services/warehouse.service";
import { MagazzinoTabsNav } from "../MagazzinoTabsNav";
import { ZoneListClient } from "./ZoneListClient";

type Props = { params: Promise<{ clubSlug: string }> };

const WRITE_ROLES = new Set(["owner", "admin", "manager"]);

export default async function MagazzinoZonePage({ params }: Props) {
  const { clubSlug } = await params;
  const session = await requireSession();
  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) notFound();
  const ctx = await requireMembership(tenant.id, session);
  if (!ctx) notFound();

  const canEdit = WRITE_ROLES.has(ctx.membership.role);

  // Auto-crea magazzino centrale al primo accesso (idempotente).
  // Se il tenant non ha sedi, salta — il client mostrerà un avviso.
  const mainResult = await warehouseService.ensureMainWarehouse(tenant.id);
  const noLocationAvailable = !mainResult.ok && mainResult.code === "NO_LOCATION_AVAILABLE";

  const [zones, locations] = await Promise.all([
    warehouseService.listZones(tenant.id),
    locationsRepo.listByTenantId(tenant.id),
  ]);

  return (
    <main className={styles.main}>
      <h1 className={styles.pageTitle}>Magazzino</h1>
      <MagazzinoTabsNav clubSlug={clubSlug} />
      <div className={styles.clubTabContent}>
        <ZoneListClient
          clubSlug={clubSlug}
          canEdit={canEdit}
          initialZones={zones}
          locations={locations.map((l) => ({ id: l.id, name: l.name }))}
          noLocationAvailable={noLocationAvailable}
        />
      </div>
    </main>
  );
}
