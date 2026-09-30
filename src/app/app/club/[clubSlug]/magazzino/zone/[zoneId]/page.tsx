import { notFound, redirect } from "next/navigation";
import styles from "@/modules/club/ui/club.module.css";
import { requireSession } from "@/lib/auth";
import { requireMembership } from "@/lib/rbac";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as warehouseService from "@/services/warehouse.service";
import * as zoneStandardsService from "@/services/zone-standards.service";
import { MagazzinoTabsNav } from "../../MagazzinoTabsNav";
import { ZoneDetailClient } from "./ZoneDetailClient";

type Props = { params: Promise<{ clubSlug: string; zoneId: string }> };

const WRITE_ROLES = new Set(["owner", "admin", "manager"]);

export default async function MagazzinoZoneDetailPage({ params }: Props) {
  const { clubSlug, zoneId } = await params;
  const session = await requireSession();
  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) notFound();
  const ctx = await requireMembership(tenant.id, session);
  if (!ctx) notFound();

  const canEdit = WRITE_ROLES.has(ctx.membership.role);

  const zoneRes = await warehouseService.getZoneWithStock(tenant.id, zoneId);
  if (!zoneRes.ok) {
    // Zona non trovata → torna alla lista
    redirect(`/app/club/${clubSlug}/magazzino/zone`);
  }

  // Le zone "magazzino centrale" non hanno una pagina di dettaglio dedicata in questo step
  // (lo stock centrale si visualizza dallo Stock — sub-step 4 — e si smista DA qui verso le altre).
  if (zoneRes.data.zone.isMainWarehouse) {
    redirect(`/app/club/${clubSlug}/magazzino/zone`);
  }

  // Recupera anche lo stock del magazzino centrale per popolare il dropdown di smistamento
  const mainRes = await warehouseService.getMainWarehouseStock(tenant.id);
  const mainStock = mainRes.ok ? mainRes.data.stock : [];

  // Standard di zona (TS-2.4 punto 1): quante bottiglie la zona deve avere a inizio serata.
  const standardsRes = await zoneStandardsService.listZoneStandards(tenant.id, zoneId);

  return (
    <main className={styles.main}>
      <h1 className={styles.pageTitle}>Magazzino</h1>
      <MagazzinoTabsNav clubSlug={clubSlug} />
      <div className={styles.clubTabContent}>
        <ZoneDetailClient
          clubSlug={clubSlug}
          canEdit={canEdit}
          zone={zoneRes.data.zone}
          initialStock={zoneRes.data.stock}
          initialMainStock={mainStock}
          initialStandards={standardsRes.ok ? standardsRes.data : []}
        />
      </div>
    </main>
  );
}
