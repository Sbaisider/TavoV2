import { notFound } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { requireMembership } from "@/lib/rbac";
import {
  RESERVATION_CREATE_ROLES,
  LIVE_TABLE_EDIT_ROLES,
  FLOORPLAN_CONFIG_ROLES,
} from "@/lib/session";
import { getWorkingEventForTenant } from "@/lib/active-event";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as locationsRepo from "@/repos/locations.repo";
import * as reservationsService from "@/services/reservations.service";
import * as venueTablesRepo from "@/repos/venue-tables.repo";
import * as floorplansRepo from "@/repos/floorplans.repo";
import * as floorplanObjectsRepo from "@/repos/floorplan-objects.repo";
import * as liveTableService from "@/services/live-table.service";
import * as eventExtraTablesService from "@/services/event-extra-tables.service";
import {
  canUseFloorplanFeaturesForLocation,
  getFloorplanCapabilityForTenant,
} from "@/services/floorplan-capabilities.service";
import { getFloorplanMapReadinessForLocation } from "@/services/floorplan-map-readiness.service";
import { TavoliClient } from "./TavoliClient";
import { FloorplanCapabilityBanner } from "./FloorplanCapabilityBanner";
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

  const capability = await getFloorplanCapabilityForTenant(tenant.id);
  const workingEvent = await getWorkingEventForTenant(tenant.id);
  const tenantLocations = await locationsRepo.listByTenantId(tenant.id);
  const structureLocationId = await resolveTavoliStructureLocationId(
    tenant.id,
    tenantLocations,
    workingEvent?.locationId?.trim() || null
  );

  const canManage = RESERVATION_CREATE_ROLES.includes(
    ctx.membership.role as (typeof RESERVATION_CREATE_ROLES)[number]
  );
  const canEditLive = LIVE_TABLE_EDIT_ROLES.includes(
    ctx.membership.role as (typeof LIVE_TABLE_EDIT_ROLES)[number]
  );
  const canManageVenueTables = FLOORPLAN_CONFIG_ROLES.includes(
    ctx.membership.role as (typeof FLOORPLAN_CONFIG_ROLES)[number]
  );

  let mapReadiness: Awaited<ReturnType<typeof getFloorplanMapReadinessForLocation>> | null = null;
  let showFloorplanMap = false;
  let tables: Awaited<ReturnType<typeof venueTablesRepo.listByTenantIdAndLocationId>> = [];
  let floorplan: Awaited<ReturnType<typeof floorplansRepo.listByLocationId>>[number] | null = null;
  let floorplanObjects: Awaited<ReturnType<typeof floorplanObjectsRepo.listByFloorplanId>> = [];
  let floorplanTables: Awaited<ReturnType<typeof venueTablesRepo.listByFloorplanId>> = [];
  let hasFloorplanForLocation = false;

  if (structureLocationId) {
    hasFloorplanForLocation = await canUseFloorplanFeaturesForLocation(
      tenant.id,
      structureLocationId
    );
    mapReadiness = await getFloorplanMapReadinessForLocation(tenant.id, structureLocationId);
    showFloorplanMap = mapReadiness.mapEnabled;
    tables = await venueTablesRepo.listByTenantIdAndLocationId(tenant.id, structureLocationId);
    const floorplans = await floorplansRepo.listByLocationId(structureLocationId);
    const fp = floorplans.find((f) => f.tenantId === tenant.id && f.isActive) ?? null;
    floorplan = fp;
    if (fp) {
      floorplanObjects = await floorplanObjectsRepo.listByFloorplanId(fp.id);
      floorplanTables = await venueTablesRepo.listByFloorplanId(fp.id);
    }
  }

  const listResult = workingEvent
    ? await reservationsService.listReservations(tenant.id, workingEvent.id)
    : null;
  const reservations = listResult?.ok ? listResult.reservations : [];
  const reservationsIntegritySummary = listResult?.ok ? listResult.integritySummary : null;

  const liveResult = workingEvent
    ? await liveTableService.getLiveStateForEvent(tenant.id, workingEvent.id)
    : null;
  const initialLiveRows = liveResult?.ok ? liveResult.liveRows : [];

  const extraList = workingEvent
    ? await eventExtraTablesService.listEventExtraTablesForEvent(tenant.id, workingEvent.id)
    : null;
  const eventExtraTables = extraList?.ok ? extraList.tables : [];

  return (
    <>
      <h1 className={`h1 ${styles.pageTitle}`}>
        {workingEvent ? "Tavoli e prenotazioni" : "Tavoli della sede"}
      </h1>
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
      {structureLocationId && !hasFloorplanForLocation && (
        <FloorplanCapabilityBanner state={capability.state} clubSlug={clubSlug} />
      )}
      <TavoliClient
        tenantId={tenant.id}
        clubSlug={clubSlug}
        reservationsIntegritySummary={reservationsIntegritySummary}
        eventId={workingEvent?.id ?? null}
        serataStatus={workingEvent?.status ?? null}
        eventLocationId={structureLocationId}
        initialReservations={reservations}
        tables={tables}
        canManage={canManage}
        canEditLive={canEditLive}
        canManageVenueTables={canManageVenueTables}
        mapReadiness={mapReadiness}
        showFloorplanMap={showFloorplanMap}
        floorplan={
          floorplan
            ? { id: floorplan.id, width: floorplan.width, height: floorplan.height }
            : null
        }
        floorplanObjects={floorplanObjects}
        floorplanTables={floorplanTables}
        initialLiveRows={initialLiveRows}
        eventExtraTables={eventExtraTables}
      />
    </>
  );
}
