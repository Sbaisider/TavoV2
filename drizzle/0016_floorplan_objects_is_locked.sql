-- Add is_locked to floorplan_objects (template-derived = locked, club-added = unlocked)
ALTER TABLE "floorplan_objects" ADD COLUMN "is_locked" integer DEFAULT 0 NOT NULL;
