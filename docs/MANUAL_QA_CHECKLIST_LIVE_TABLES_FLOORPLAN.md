# Tavò Manual QA Checklist — Live Tables + Floorplan Readiness

## Scope

- Single canonical source of truth: `venue_tables` + `event_table_live`
- List view always operational during open event
- Map enabled only when readiness is fully coherent
- No ambiguous automatic mapping

---

## Checklist

- [ ] **List always operational (no floorplan / pending / approved-waiting)**
  - [ ] Open `/app/club/{clubSlug}/tavoli` with open event and no coherent floorplan mapping
  - [ ] Verify table list is visible and editable (live status)
  - [ ] Verify reservations can still be created on location tables
  - [ ] Verify map is not active

- [ ] **Map enabled only with full readiness**
  - [ ] Prepare location with active floorplan and TABLE objects
  - [ ] Ensure every TABLE object has exactly one linked `venue_table` on same location and floorplan
  - [ ] Ensure zero manual orphan tables (`floorplan_object_id IS NULL`) on location
  - [ ] Verify map appears and uses same live states as table list
  - [ ] Edit one table from map, verify list updates same row state
  - [ ] Edit one table from list, verify map updates same row state

- [ ] **Readiness diagnostics visible when map is off**
  - [ ] Open tavoli with assigned floorplan but incomplete mapping
  - [ ] Verify diagnostics show:
    - [ ] count of TABLE objects without linked `venue_table`
    - [ ] count of manual orphan tables
    - [ ] duplicate normalized manual codes (if any)
    - [ ] explicit reason message why map is off

- [ ] **API hard block manual table creation when map readiness is complete**
  - [ ] With map active/coherent, call `POST /api/tables` with `tenantId + locationId + code` (manual create)
  - [ ] Verify `409` with code `TABLE_CREATION_BLOCKED_MAP_ACTIVE`
  - [ ] Verify no new `venue_table` is created

- [ ] **Manual table creation allowed when map is not coherent**
  - [ ] With map off (no active floorplan or incomplete readiness), create table manually from UI/API
  - [ ] Verify creation succeeds and table is available in list + reservations flow

- [ ] **Migration keeps canonical IDs on safe code match**
  - [ ] Precondition: manual table exists with code matching floorplan table code (normalized)
  - [ ] Assign floorplan / trigger sync
  - [ ] Verify same `venue_table.id` is reused (no reservation/live break)
  - [ ] Verify row now has `floorplan_id` and `floorplan_object_id`

- [ ] **No ambiguous automatic mapping**
  - [ ] Precondition: two manual tables whose normalized code collides with one floorplan table code
  - [ ] Trigger sync
  - [ ] Verify no random match is performed
  - [ ] Verify map remains off due to readiness diagnostics until conflict is resolved

- [ ] **Assigned floorplan update (objects changed) triggers safe re-sync**
  - [ ] Edit objects of an active floorplan (`PUT /api/floorplans/:id/objects`)
  - [ ] Verify sync runs and updates/inserts linked rows without creating second source
  - [ ] Verify renamed table updates code/name without breaking live/reservations
  - [ ] Verify removed object behavior:
    - [ ] if row has reservations/live refs, row is detached (kept) not deleted
    - [ ] if row has no refs, row can be deleted
  - [ ] Verify `event_table_live` stale refs are purged safely

- [ ] **Fallback continuity**
  - [ ] With assigned floorplan but incomplete sync/materialization, verify:
    - [ ] list remains fully usable
    - [ ] map remains disabled
    - [ ] operations are not blocked

---

## Pass Criteria

- [ ] No dual system observed (manual vs map) in runtime behavior
- [ ] All live edits are consistent across list/map on the same rows
- [ ] No data loss on sync/resync (reservations/live integrity preserved)
- [ ] Ambiguous mapping never auto-resolves to random table assignments

