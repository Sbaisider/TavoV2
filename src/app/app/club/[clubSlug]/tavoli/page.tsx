import { notFound } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { requireMembership } from "@/lib/rbac";
import { RESERVATION_CREATE_ROLES, LIVE_TABLE_EDIT_ROLES } from "@/lib/session";
import { getActiveEventForTenant } from "@/lib/active-event";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as reservationsService from "@/services/reservations.service";
import * as venueTablesRepo from "@/repos/venue-tables.repo";
import * as floorplansRepo from "@/repos/floorplans.repo";
import * as floorplanObjectsRepo from "@/repos/floorplan-objects.repo";
import * as liveTableService from "@/services/live-table.service";
import * as tableRequestsService from "@/services/table-requests.service";
import {
  canUseFloorplanFeaturesForLocation,
  getFloorplanCapabilityForTenant,
} from "@/services/floorplan-capabilities.service";
import { TavoliClient } from "./TavoliClient";
import { TableRequestsClient } from "./TableRequestsClient";
import styles from "../../club.module.css";

type Props = { params: Promise<{ clubSlug: string }> };

export default async function TavoliPage({ params }: Props) {
  const { clubSlug } = await params;
  const session = await requireSession();
  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) notFound();

  const ctx = await requireMembership(tenant.id, session);
  if (!ctx) notFound();

  const capability = await getFloorplanCapabilityForTenant(tenant.id);
  const activeEvent = await getActiveEventForTenant(tenant.id);
  const canManage = RESERVATION_CREATE_ROLES.includes(
    ctx.membership.role as (typeof RESERVATION_CREATE_ROLES)[number]
  );
  const canEditLive = LIVE_TABLE_EDIT_ROLES.includes(
    ctx.membership.role as (typeof LIVE_TABLE_EDIT_ROLES)[number]
  );
  const canManageRequests = ["owner", "manager", "pr"].includes(ctx.membership.role);

  if (!activeEvent) {
    return (
      <>
        <h1 className={`h1 ${styles.pageTitle}`}>Tavoli e prenotazioni</h1>
        <TavoliClient
          clubSlug={clubSlug}
          noActiveEvent={true}
          capabilityState={capability.state}
          eventId={null}
          initialReservations={[]}
          tables={[]}
          canManage={canManage}
          canEditLive={false}
          floorplan={null}
          floorplanObjects={[]}
          floorplanTables={[]}
          initialLiveRows={[]}
        />
      </>
    );
  }

  const hasFloorplanForLocation = await canUseFloorplanFeaturesForLocation(
    tenant.id,
    activeEvent.locationId
  );

  if (!hasFloorplanForLocation) {
    const listResult = await tableRequestsService.listTableRequestsForEvent(
      tenant.id,
      activeEvent.id,
      session.uid,
      ctx.membership.role
    );
    const requests = listResult.ok ? listResult.requests : [];
    const canUpdateRequestStatus = ["owner", "manager", "cassa"].includes(ctx.membership.role);

    return (
      <>
        <h1 className={`h1 ${styles.pageTitle}`}>Tavoli e prenotazioni</h1>
        <p className={styles.pageDesc}>
          Modalità richieste-only per la serata aperta: <strong>{activeEvent.name}</strong>
        </p>
        <TableRequestsClient
          clubSlug={clubSlug}
          eventId={activeEvent.id}
          canManage={canManageRequests}
          canUpdateStatus={canUpdateRequestStatus}
          initialRequests={requests}
        />
      </>
    );
  }

  const listResult = await reservationsService.listReservations(tenant.id, activeEvent.id);
  const reservations = listResult.ok ? listResult.reservations : [];
  const tables = await venueTablesRepo.listByTenantId(tenant.id);

  const floorplans = await floorplansRepo.listByLocationId(activeEvent.locationId);
  const floorplan = floorplans.find((f) => f.isActive) ?? floorplans[0] ?? null;
  const floorplanObjects = floorplan
    ? await floorplanObjectsRepo.listByFloorplanId(floorplan.id)
    : [];
  const floorplanTables = floorplan
    ? await venueTablesRepo.listByFloorplanId(floorplan.id)
    : [];
  const liveResult = await liveTableService.getLiveStateForEvent(tenant.id, activeEvent.id);
  const initialLiveRows = liveResult.ok ? liveResult.liveRows : [];

  return (
    <>
      <h1 className={`h1 ${styles.pageTitle}`}>Tavoli e prenotazioni</h1>
      <p className={styles.pageDesc}>
        Prenotazioni per la serata aperta: <strong>{activeEvent.name}</strong>
      </p>
      <TavoliClient
        clubSlug={clubSlug}
        noActiveEvent={false}
        capabilityState={capability.state}
        eventId={activeEvent.id}
        initialReservations={reservations}
        tables={tables}
        canManage={canManage}
        canEditLive={canEditLive}
        floorplan={
          floorplan
            ? { id: floorplan.id, width: floorplan.width, height: floorplan.height }
            : null
        }
        floorplanObjects={floorplanObjects}
        floorplanTables={floorplanTables}
        initialLiveRows={initialLiveRows}
      />
    </>
  );
}
