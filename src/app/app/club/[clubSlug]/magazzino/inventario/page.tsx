import Link from "next/link";
import { notFound } from "next/navigation";
import styles from "@/modules/club/ui/club.module.css";
import { requireSession } from "@/lib/auth";
import { requireMembership } from "@/lib/rbac";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as warehouseService from "@/services/warehouse.service";
import { MagazzinoTabsNav } from "../MagazzinoTabsNav";
import { InventarioClient } from "./InventarioClient";

type Props = { params: Promise<{ clubSlug: string }> };

const WRITE_ROLES = new Set(["owner", "admin", "manager"]);

/**
 * Inventario conta rapida (TS-2.4 punto 3): il barman conta una zona
 * da PC o telefono in 15 minuti. La page carica le zone lato server,
 * il flusso a step vive nel client.
 */
export default async function MagazzinoInventarioPage({ params }: Props) {
  const { clubSlug } = await params;
  const session = await requireSession();
  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) notFound();
  const ctx = await requireMembership(tenant.id, session);
  if (!ctx) notFound();

  const canEdit = WRITE_ROLES.has(ctx.membership.role);

  // Auto-crea magazzino centrale al primo accesso (idempotente).
  // Se il tenant non ha sedi, mostriamo l'empty state con link alle Sedi.
  const mainResult = await warehouseService.ensureMainWarehouse(tenant.id);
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

  // Il magazzino centrale è contabile come le altre zone.
  const zones = await warehouseService.listZones(tenant.id, { includeMainWarehouse: true });

  return (
    <main className={styles.main}>
      <h1 className={styles.pageTitle}>Magazzino</h1>
      <MagazzinoTabsNav clubSlug={clubSlug} />
      <div className={styles.clubTabContent}>
        <InventarioClient
          clubSlug={clubSlug}
          canEdit={canEdit}
          zones={zones.map((z) => ({
            id: z.id,
            name: z.name,
            isMainWarehouse: z.isMainWarehouse,
          }))}
        />
      </div>
    </main>
  );
}
