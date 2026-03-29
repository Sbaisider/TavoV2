import { notFound } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { requireMembership } from "@/lib/rbac";
import { FLOORPLAN_CONFIG_ROLES } from "@/lib/session";
import { getWorkingEventForTenant } from "@/lib/active-event";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as locationsRepo from "@/repos/locations.repo";
import * as venueTablesRepo from "@/repos/venue-tables.repo";
import * as tableReservationsRepo from "@/repos/table-reservations.repo";
import * as floorplansRepo from "@/repos/floorplans.repo";
import { TavoliClient } from "./TavoliClient";
import styles from "../../club.module.css";

type Props = { params: Promise<{ clubSlug: string }> };

/** No silent `locations[0]` fallback: wrong sede would hide the assigned floorplan. */
async function resolveTavoliStructureLocationId(
  tenantId: string,
  tenantLocations: Awaited<ReturnType<typeof locationsRepo.listByTenantId>>,
  activeEventLocationId: string | null
): Promise<string | null> {
  const ev = activeEventLocationId?.trim() || null;
  if (ev) return ev;
  if (tenantLocations.length === 1) return tenantLocations[0]!.id;
  const withActiveFloorplan: string[] = [];
  for (const loc of tenantLocations) {
    const fps = await floorplansRepo.listByLocationId(loc.id);
    if (fps.some((f) => f.tenantId === tenantId && f.isActive)) {
      withActiveFloorplan.push(loc.id);
    }
  }
  if (withActiveFloorplan.length === 1) return withActiveFloorplan[0]!;
  return null;
}

export default async function TavoliPage({ params }: Props) {
  const { clubSlug } = await params;
  const session = await requireSession();
  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) notFound();

  const ctx = await requireMembership(tenant.id, session);
  if (!ctx) notFound();

  const workingEvent = await getWorkingEventForTenant(tenant.id);
  const tenantLocations = await locationsRepo.listByTenantId(tenant.id);
  const structureLocationId = await resolveTavoliStructureLocationId(
    tenant.id,
    tenantLocations,
    workingEvent?.locationId?.trim() || null
  );

  const canManageVenueTables = FLOORPLAN_CONFIG_ROLES.includes(
    ctx.membership.role as (typeof FLOORPLAN_CONFIG_ROLES)[number]
  );

  /** Tutti i `venue_tables` del tenant (ogni sede + senza sede), così l’elenco non resta vuoto se la sede non è risolta. */
  const tables = await venueTablesRepo.listByTenantId(tenant.id);
  const reservationCountByTableId: Record<string, number> = {};
  if (tables.length > 0) {
    const counts = await tableReservationsRepo.countByVenueTableIds(tables.map((t) => t.id));
    for (const t of tables) {
      reservationCountByTableId[t.id] = counts.get(t.id) ?? 0;
    }
  }

  return (
    <>
      <h1 className={`h1 ${styles.pageTitle}`}>Tavoli</h1>
      {workingEvent ? (
        <p className={styles.pageDesc}>
          {workingEvent.status === "scheduled" ? (
            <>
              Serata <strong>programmata</strong> ({workingEvent.name}): puoi preparare prenotazioni e stato tavoli
              prima dell’apertura in sala. Stessi dati dopo il passaggio a serata aperta.
            </>
          ) : (
            <>
              Prenotazioni e stato live per la serata aperta: <strong>{workingEvent.name}</strong>
            </>
          )}
        </p>
      ) : (
        <p className={styles.pageDesc}>
          Struttura e disposizione dei tavoli della sede. Programma o apri una serata da Serate per gestire
          prenotazioni e stato live sui tavoli standard.
        </p>
      )}
      {!workingEvent && tenantLocations.length > 1 && !structureLocationId ? (
        <p className={styles.pageDesc}>
          Più sedi attive: programma o apri una serata sulla sede da gestire, oppure assicurati che una sola sede abbia
          una piantina attiva per poter usare questa pagina senza contesto serata.
        </p>
      ) : null}
      <TavoliClient
        tenantId={tenant.id}
        reservationCountByTableId={reservationCountByTableId}
        tables={tables}
        canManageVenueTables={canManageVenueTables}
      />
    </>
  );
}
