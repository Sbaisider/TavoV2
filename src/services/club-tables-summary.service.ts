import "server-only";
import * as tenantsRepo from "@/repos/tenants.repo";
import { getWorkingEventForTenant } from "@/lib/active-event";
import * as locationsRepo from "@/repos/locations.repo";
import * as floorplansRepo from "@/repos/floorplans.repo";
import * as venueTablesRepo from "@/repos/venue-tables.repo";
import {
  buildOpenEventTablesAudit,
  type OpenEventTablesAudit,
  type OperationalTableAuditRow,
} from "@/services/club-tables-audit.service";
import { listReservations } from "@/services/reservations.service";

export type OpenTablesSummary = {
  event: {
    id: string;
    name: string;
    status: string;
    /** Present when serata open exists; null if missing on event row. */
    locationId: string | null;
  } | null;
  location: {
    id: string;
    name: string | null;
  } | null;
  floorplanAssignment: {
    hasAssignedLayout: boolean;
    status: "assigned" | "not_assigned" | "missing_location" | "no_open_event";
    layoutId: string | null;
    layoutName: string | null;
  };
  operationalTables: {
    count: number;
    /** Populated when `includeAudit` is true and there is an open event with a resolvable context. */
    tables?: OperationalTableAuditRow[];
  };
  /**
   * Step 6B / 6.7: snapshot from `listReservations` only (canonical enrichment — no inline operational rules).
   * `null` when there is no open event.
   */
  reservations: {
    operationalActiveReservationCount: number;
    invalidReservationCount: number;
    historicalReservationCount: number;
    cancelledReservationCount: number;
    venueTableIdsWithOperationalHold: string[];
  } | null;
  /**
   * Step 4A: full audit (integrity flags + identifiers). Omitted unless `includeAudit`.
   */
  audit?: OpenEventTablesAudit | null;
};

export type GetOpenTablesSummaryOptions = {
  includeAudit?: boolean;
};

export type GetOpenTablesSummaryForClubResult =
  | { ok: true; summary: OpenTablesSummary }
  | { ok: false; code: "CLUB_NOT_FOUND"; message: string };

async function reservationsSnapshotForEvent(
  tenantId: string,
  eventId: string
): Promise<NonNullable<OpenTablesSummary["reservations"]>> {
  const listed = await listReservations(tenantId, eventId);
  if (!listed.ok) {
    return {
      operationalActiveReservationCount: 0,
      invalidReservationCount: 0,
      historicalReservationCount: 0,
      cancelledReservationCount: 0,
      venueTableIdsWithOperationalHold: [],
    };
  }
  const s = listed.integritySummary;
  return {
    operationalActiveReservationCount: s.operationalActiveReservationCount,
    invalidReservationCount: s.invalidCount,
    historicalReservationCount: s.historicalReservationCount,
    cancelledReservationCount: s.cancelledReservationCount,
    venueTableIdsWithOperationalHold: s.venueTableIdsWithOperationalHold,
  };
}

/**
 * Step 1 + Step 4A summary for /tavoli:
 * open event -> location -> active floorplan assignment -> operational tables count (+ optional audit).
 */
export async function getOpenTablesSummaryForClub(
  clubSlug: string,
  options: GetOpenTablesSummaryOptions = {}
): Promise<GetOpenTablesSummaryForClubResult> {
  const includeAudit = !!options.includeAudit;
  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) {
    return { ok: false, code: "CLUB_NOT_FOUND", message: "Club non trovato" };
  }

  const workingEvent = await getWorkingEventForTenant(tenant.id);
  if (!workingEvent) {
    return {
      ok: true,
      summary: {
        event: null,
        location: null,
        floorplanAssignment: {
          hasAssignedLayout: false,
          status: "no_open_event",
          layoutId: null,
          layoutName: null,
        },
        operationalTables: {
          count: 0,
          ...(includeAudit ? { tables: [] } : {}),
        },
        reservations: null,
        ...(includeAudit ? { audit: null } : {}),
      },
    };
  }

  const eventLocationId = (workingEvent.locationId || "").trim();
  const eventBlock = {
    id: workingEvent.id,
    name: workingEvent.name,
    status: workingEvent.status,
    locationId: eventLocationId || null,
  };

  if (!eventLocationId) {
    const reservations = await reservationsSnapshotForEvent(tenant.id, workingEvent.id);
    return {
      ok: true,
      summary: {
        event: eventBlock,
        location: null,
        floorplanAssignment: {
          hasAssignedLayout: false,
          status: "missing_location",
          layoutId: null,
          layoutName: null,
        },
        operationalTables: {
          count: 0,
          ...(includeAudit ? { tables: [] } : {}),
        },
        reservations,
        ...(includeAudit
          ? {
              audit: buildOpenEventTablesAudit({
                openEvent: workingEvent,
                locationResolved: null,
                assignedLayout: null,
                operationalTables: [],
              }),
            }
          : {}),
      },
    };
  }

  const location = await locationsRepo.getById(eventLocationId);
  if (!location || location.tenantId !== tenant.id) {
    const operationalTables: Awaited<ReturnType<typeof venueTablesRepo.listByTenantIdAndLocationId>> =
      [];
    const reservations = await reservationsSnapshotForEvent(tenant.id, workingEvent.id);
    return {
      ok: true,
      summary: {
        event: eventBlock,
        location: {
          id: eventLocationId,
          name: null,
        },
        floorplanAssignment: {
          hasAssignedLayout: false,
          status: "missing_location",
          layoutId: null,
          layoutName: null,
        },
        operationalTables: {
          count: 0,
          ...(includeAudit ? { tables: [] } : {}),
        },
        reservations,
        ...(includeAudit
          ? {
              audit: buildOpenEventTablesAudit({
                openEvent: workingEvent,
                locationResolved: null,
                assignedLayout: null,
                operationalTables,
              }),
            }
          : {}),
      },
    };
  }

  const floorplans = await floorplansRepo.listByLocationId(location.id);
  const assignedLayout =
    floorplans.find((fp) => fp.tenantId === tenant.id && fp.isActive) ?? null;
  const operationalTables = await venueTablesRepo.listByTenantIdAndLocationId(
    tenant.id,
    location.id
  );

  const audit = includeAudit
    ? buildOpenEventTablesAudit({
        openEvent: workingEvent,
        locationResolved: { id: location.id, name: location.name },
        assignedLayout,
        operationalTables,
      })
    : null;

  const tableRows: OperationalTableAuditRow[] | undefined = includeAudit
    ? operationalTables.map((t) => ({
        id: t.id,
        code: t.code,
        name: t.name,
        locationId: t.locationId,
        floorplanId: t.floorplanId ?? null,
        floorplanObjectId: t.floorplanObjectId ?? null,
      }))
    : undefined;

  const reservations = await reservationsSnapshotForEvent(tenant.id, workingEvent.id);

  return {
    ok: true,
    summary: {
      event: eventBlock,
      location: {
        id: location.id,
        name: location.name,
      },
      floorplanAssignment: {
        hasAssignedLayout: !!assignedLayout,
        status: assignedLayout ? "assigned" : "not_assigned",
        layoutId: assignedLayout?.id ?? null,
        layoutName: assignedLayout?.name ?? null,
      },
      operationalTables: {
        count: operationalTables.length,
        ...(tableRows ? { tables: tableRows } : {}),
      },
      reservations,
      ...(includeAudit ? { audit } : {}),
    },
  };
}
