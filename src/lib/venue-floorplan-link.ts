import type { FloorplanObject } from "@/db/schema";
import type { VenueTable } from "@/db/schema";

/**
 * True se il tavolo è già agganciato a un oggetto piantina, oppure esiste un oggetto TABLE
 * sulla stessa piantina la cui etichetta coincide con il codice/nome del tavolo (link legacy senza FK).
 */
export function isVenueTablePlacedOnFloorplan(
  t: VenueTable,
  floorplanId: string,
  floorplanObjects: FloorplanObject[]
): boolean {
  if (t.floorplanObjectId != null) return true;
  if (t.floorplanId !== floorplanId) return false;
  const code = t.code?.trim() ?? "";
  const name = t.name?.trim() ?? "";
  return floorplanObjects.some(
    (o) =>
      o.type === "TABLE" &&
      (o.label?.trim() === code || (name.length > 0 && o.label?.trim() === name))
  );
}

/**
 * Mappa `floorplan_objects.id` → `VenueTable` per il render live: include FK diretta
 * e abbinamento per etichetta TABLE ↔ codice tavolo sulla stessa piantina.
 */
export function buildVenueTableByFloorplanObjectId(
  tables: VenueTable[],
  floorplanId: string,
  objects: FloorplanObject[]
): Map<string, VenueTable> {
  const m = new Map<string, VenueTable>();
  for (const t of tables) {
    if (t.floorplanObjectId) m.set(t.floorplanObjectId, t);
  }
  for (const o of objects) {
    if (o.type !== "TABLE" || m.has(o.id)) continue;
    const match = tables.find(
      (t) =>
        t.floorplanId === floorplanId &&
        !t.floorplanObjectId &&
        (o.label?.trim() === t.code?.trim() ||
          (t.name?.trim() && o.label?.trim() === t.name.trim()))
    );
    if (match) m.set(o.id, match);
  }
  return m;
}
