# Floorplan layout domain (Step 12A–12B)

Short developer-facing note on how the two floorplan-related domains coexist.

---

## Editorial layout: `floorplan_layouts` + `floorplan_layout_tables`

- **Source of truth:** `floorplan_layouts.layout_json` is the editorial JSON layout (canvas, zones, objects). Only Tavò admin can create, update, publish, or clone layouts.
- **Per-tenant, single published:** One layout can be `published` per tenant at a time; versioning is draft → published → archived.
- **Derived table:** `floorplan_layout_tables` is a normalized projection of **table** objects from the published layout JSON (for querying without parsing JSON). It is synced only on publish and is not used for runtime reservation or live state.

---

## Operational / runtime domain: `floorplans` + `floorplan_objects` + `venue_tables`

- **Role:** These remain the **current operational and runtime-facing** domain. They are per-tenant **and per-location**.
- **Usage today:** Created when a platform admin assigns a floorplan template to a club (approval of a floorplan request). Used by reservations (`table_reservations.venue_table_id`), live table state (`event_table_live.venue_table_id`), capability checks (`canUseFloorplanFeatures`, `canUseFloorplanFeaturesForLocation`), and club APIs (list/duplicate floorplans, list/edit objects, tables).

---

## Relationship and bridge

- The two systems are **separate layers**: editorial template (layout JSON) vs assigned, per-location, runtime structure.
- A **bridge** between them (e.g. using a published `floorplan_layout` to create or update `floorplans` / `venue_tables` for a location, or to drive event snapshots) is **intentionally deferred** and not implemented in Step 12A–12B.
