import "server-only";
import type { Floorplan } from "@/db/schema";
import type { VenueTable } from "@/db/schema";
import type { Event } from "@/db/schema";

/** Stable API/service error code for cross-location table misuse. */
export const VENUE_TABLE_LOCATION_MISMATCH_CODE = "VENUE_TABLE_LOCATION_MISMATCH" as const;

/** Step 7: another operational hold already exists for the same event + venue table. */
export const VENUE_TABLE_ALREADY_HELD_CODE = "VENUE_TABLE_ALREADY_HELD" as const;

export type OperationalTableAuditRow = {
  id: string;
  code: string;
  name: string | null;
  locationId: string | null;
  floorplanId: string | null;
  floorplanObjectId: string | null;
};

export type OpenEventTablesAudit = {
  event: {
    id: string;
    name: string;
    status: string;
    locationId: string | null;
  } | null;
  location: {
    id: string;
    name: string | null;
  } | null;
  assignedLayout: {
    id: string;
    name: string;
    isActive: boolean;
  } | null;
  operationalTables: {
    count: number;
    rows: OperationalTableAuditRow[];
    idsSorted: string[];
    codesSorted: string[];
  };
  integrity: {
    /** Every listed venue_table row has locationId === event.locationId (when event has location). */
    allTablesMatchEventLocation: boolean;
    /** No duplicate venue_table ids in the operational list for this location. */
    noDuplicateOperationalIds: boolean;
    /** Rows with floorplan_id set reference the active assigned layout when one exists. */
    materializedRowsReferenceAssignedLayout: boolean;
  };
};

function sortCopy<T extends string | number>(arr: T[]): T[] {
  return [...arr].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

/**
 * Step 4A: single coherent audit snapshot for open event + location + assigned layout + operational tables.
 * Caller supplies already-resolved entities (same sources as `/tables/summary`).
 */
export function buildOpenEventTablesAudit(input: {
  openEvent: Event | null;
  locationResolved: { id: string; name: string } | null;
  assignedLayout: Floorplan | null;
  operationalTables: VenueTable[];
}): OpenEventTablesAudit | null {
  if (!input.openEvent) {
    return null;
  }

  const eventLocationId =
    (input.openEvent.locationId || "").trim() || null;

  const rows: OperationalTableAuditRow[] = input.operationalTables.map((t) => ({
    id: t.id,
    code: t.code,
    name: t.name,
    locationId: t.locationId,
    floorplanId: t.floorplanId ?? null,
    floorplanObjectId: t.floorplanObjectId ?? null,
  }));

  const idsSorted = sortCopy(rows.map((r) => r.id));
  const codesSorted = sortCopy(rows.map((r) => r.code));

  const allTablesMatchEventLocation =
    !eventLocationId ||
    rows.every((r) => r.locationId == null || r.locationId === eventLocationId);

  const layoutId = input.assignedLayout?.id ?? null;
  const materializedRowsReferenceAssignedLayout =
    !layoutId ||
    rows
      .filter((r) => r.floorplanId != null)
      .every((r) => r.floorplanId === layoutId);

  const idSet = new Set(rows.map((r) => r.id));
  const noDuplicateOperationalIds = idSet.size === rows.length;

  return {
    event: {
      id: input.openEvent.id,
      name: input.openEvent.name,
      status: input.openEvent.status,
      locationId: eventLocationId,
    },
    location: input.locationResolved
      ? { id: input.locationResolved.id, name: input.locationResolved.name }
      : eventLocationId
        ? { id: eventLocationId, name: null }
        : null,
    assignedLayout: input.assignedLayout
      ? {
          id: input.assignedLayout.id,
          name: input.assignedLayout.name,
          isActive: !!input.assignedLayout.isActive,
        }
      : null,
    operationalTables: {
      count: rows.length,
      rows,
      idsSorted,
      codesSorted,
    },
    integrity: {
      allTablesMatchEventLocation,
      noDuplicateOperationalIds,
      materializedRowsReferenceAssignedLayout,
    },
  };
}
