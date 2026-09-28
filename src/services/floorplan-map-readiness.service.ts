import "server-only";
import * as floorplansRepo from "@/repos/floorplans.repo";
import * as floorplanObjectsRepo from "@/repos/floorplan-objects.repo";
import * as venueTablesRepo from "@/repos/venue-tables.repo";

function normalizeCode(raw: string): string {
  const cleaned = raw.trim().replace(/\s+/g, " ").replace(/[^A-Za-z0-9 _-]/g, "");
  return cleaned || "T";
}

export type FloorplanMapReadinessReason =
  | "NO_ACTIVE_FLOORPLAN"
  | "NO_TABLE_OBJECTS_ON_LAYOUT"
  | "TABLE_OBJECTS_WITHOUT_VENUE_TABLE_LINK"
  | "MANUAL_ORPHAN_TABLES_PRESENT"
  | "DUPLICATE_NORMALIZED_MANUAL_CODES"
  | "VENUE_TABLE_COUNT_MISMATCH";

export type FloorplanMapReadiness = {
  /**
   * Allineamento stretto piantina↔tavoli operativi (1:1 oggetti TABLE↔venue_tables, nessun orfano).
   * Usato per diagnostica UI e per guardrail API (es. blocco creazione manuale quando già coerente).
   * Non deve essere usato per nascondere il canvas: la piantina base è visibile con floorplan attivo anche se false.
   */
  mapEnabled: boolean;
  activeFloorplanId: string | null;
  tableObjectCount: number;
  linkedPairsCount: number;
  venueTableCountAtLocation: number;
  unlinkedManualVenueTableCount: number;
  tableObjectsWithoutVenueTableLinkCount: number;
  duplicateNormalizedManualCodeCount: number;
  duplicateNormalizedManualCodes: string[];
  reasons: FloorplanMapReadinessReason[];
  reasonMessage: string;
};

/**
 * Decide se la vista mappa può essere attiva per la sede: stessi venue_tables della vista tabellare,
 * allineati agli oggetti TABLE della piantina attiva. Se restano tavoli solo-manuali o il mapping non è 1:1, la mappa resta off.
 */
export async function getFloorplanMapReadinessForLocation(
  tenantId: string,
  locationId: string
): Promise<FloorplanMapReadiness> {
  const floorplans = await floorplansRepo.listByLocationId(locationId);
  const active = floorplans.find((f) => f.tenantId === tenantId && f.isActive) ?? null;

  const venueRows = await venueTablesRepo.listByTenantIdAndLocationId(tenantId, locationId);
  const manualRows = venueRows.filter((v) => v.floorplanObjectId == null);
  const unlinkedManualVenueTableCount = manualRows.length;
  const groupedManualCodes = new Map<string, number>();
  for (const row of manualRows) {
    const code = normalizeCode(row.code);
    groupedManualCodes.set(code, (groupedManualCodes.get(code) ?? 0) + 1);
  }
  const duplicateNormalizedManualCodes = [...groupedManualCodes.entries()]
    .filter(([, count]) => count > 1)
    .map(([code]) => code);

  if (!active) {
    return {
      mapEnabled: false,
      activeFloorplanId: null,
      tableObjectCount: 0,
      linkedPairsCount: 0,
      venueTableCountAtLocation: venueRows.length,
      unlinkedManualVenueTableCount,
      tableObjectsWithoutVenueTableLinkCount: 0,
      duplicateNormalizedManualCodeCount: duplicateNormalizedManualCodes.length,
      duplicateNormalizedManualCodes,
      reasons: ["NO_ACTIVE_FLOORPLAN"],
      reasonMessage: "Nessuna piantina attiva assegnata alla sede della serata.",
    };
  }

  const objects = await floorplanObjectsRepo.listByFloorplanId(active.id);
  const tableObjects = objects.filter((o) => o.type === "TABLE");
  const tableObjectCount = tableObjects.length;

  let linkedPairsCount = 0;
  let tableObjectsWithoutVenueTableLinkCount = 0;
  for (const o of tableObjects) {
    const matches = venueRows.filter(
      (v) =>
        v.floorplanObjectId === o.id && v.floorplanId === active.id && v.locationId === locationId
    );
    if (matches.length === 1) {
      linkedPairsCount += 1;
    } else {
      tableObjectsWithoutVenueTableLinkCount += 1;
    }
  }

  const reasons: FloorplanMapReadinessReason[] = [];
  if (tableObjectCount === 0) reasons.push("NO_TABLE_OBJECTS_ON_LAYOUT");
  if (tableObjectsWithoutVenueTableLinkCount > 0) reasons.push("TABLE_OBJECTS_WITHOUT_VENUE_TABLE_LINK");
  if (unlinkedManualVenueTableCount > 0) reasons.push("MANUAL_ORPHAN_TABLES_PRESENT");
  if (duplicateNormalizedManualCodes.length > 0) reasons.push("DUPLICATE_NORMALIZED_MANUAL_CODES");
  if (venueRows.length !== tableObjectCount) reasons.push("VENUE_TABLE_COUNT_MISMATCH");

  const mapEnabled =
    tableObjectCount > 0 &&
    linkedPairsCount === tableObjectCount &&
    tableObjectsWithoutVenueTableLinkCount === 0 &&
    unlinkedManualVenueTableCount === 0 &&
    venueRows.length === tableObjectCount &&
    duplicateNormalizedManualCodes.length === 0;

  const reasonMessage = mapEnabled
    ? "Readiness completa: mappa attiva sugli stessi tavoli operativi della lista."
    : reasons.length === 0
      ? "Mappa non attiva: readiness incompleta."
      : reasons
          .map((r) => {
            if (r === "NO_TABLE_OBJECTS_ON_LAYOUT") return "La piantina attiva non contiene oggetti TABLE.";
            if (r === "TABLE_OBJECTS_WITHOUT_VENUE_TABLE_LINK")
              return `${tableObjectsWithoutVenueTableLinkCount} oggetti TABLE non hanno un venue_table collegato 1:1.`;
            if (r === "MANUAL_ORPHAN_TABLES_PRESENT")
              return `${unlinkedManualVenueTableCount} tavoli manuali orfani presenti sulla sede.`;
            if (r === "DUPLICATE_NORMALIZED_MANUAL_CODES")
              return `Codici manuali duplicati (normalizzati): ${duplicateNormalizedManualCodes.join(", ")}.`;
            if (r === "VENUE_TABLE_COUNT_MISMATCH")
              return `Conteggio non coerente: venue_tables=${venueRows.length}, TABLE layout=${tableObjectCount}.`;
            return "Readiness incompleta.";
          })
          .join(" ");

  return {
    mapEnabled,
    activeFloorplanId: active.id,
    tableObjectCount,
    linkedPairsCount,
    venueTableCountAtLocation: venueRows.length,
    unlinkedManualVenueTableCount,
    tableObjectsWithoutVenueTableLinkCount,
    duplicateNormalizedManualCodeCount: duplicateNormalizedManualCodes.length,
    duplicateNormalizedManualCodes,
    reasons,
    reasonMessage,
  };
}
