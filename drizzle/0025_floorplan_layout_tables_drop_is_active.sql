-- Step 12A-12B hardening: remove unused is_active from floorplan_layout_tables.
-- Column was always true and ambiguous with runtime state; derived table is layout projection only.
ALTER TABLE "floorplan_layout_tables" DROP COLUMN "is_active";
