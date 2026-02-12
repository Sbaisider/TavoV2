-- 0010_magazzino_production.sql
-- purchase_lines.note, stock_moves.occurred_at

ALTER TABLE "purchase_lines" ADD COLUMN IF NOT EXISTS "note" text;

ALTER TABLE "stock_moves" ADD COLUMN IF NOT EXISTS "occurred_at" timestamp NOT NULL DEFAULT now();
CREATE INDEX IF NOT EXISTS "stock_moves_occurred_at_idx" ON "stock_moves" ("occurred_at");
