-- Migration 0049 — stock_movements (Step 17, 2026-06-01)
--
-- Feed unico di tutti i cambiamenti netti allo stock fisico di magazzino.
-- 4 tipi di movimento, sempre con quantity POSITIVA (≥ 1). Il segno della
-- variazione è derivato da from_zone_id / to_zone_id:
--
--   LOAD            : from=NULL, to=zonaX        → entra in zonaX (+quantity)
--   TRANSFER        : from=zonaA, to=zonaB       → esce da A, entra in B (-/+)
--   ORDER_CONSUMED  : from=zonaX, to=NULL        → esce da zonaX (-quantity)
--   ADJUSTMENT +N   : from=NULL, to=zonaX        → aggiunge in zonaX
--   ADJUSTMENT -N   : from=zonaX, to=NULL        → toglie da zonaX
--
-- Vincoli CHECK enforced a DB. source_type/source_id tracciano il documento
-- sorgente (LOAD → stock_loads.id, ORDER_CONSUMED → event_orders.id, NULL altrove).
-- reason valorizzata SOLO per ADJUSTMENT, lista chiusa.

CREATE TABLE IF NOT EXISTS stock_movements (
  id TEXT PRIMARY KEY NOT NULL,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  type TEXT NOT NULL,
  product_id TEXT NOT NULL REFERENCES products(id),
  from_zone_id TEXT REFERENCES warehouse_zones(id),
  to_zone_id TEXT REFERENCES warehouse_zones(id),
  quantity INTEGER NOT NULL,
  reason TEXT,
  note TEXT,
  source_type TEXT,
  source_id TEXT,
  actor_user_id TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  CHECK (type IN ('LOAD','TRANSFER','ORDER_CONSUMED','ADJUSTMENT')),
  CHECK (quantity >= 1),
  CHECK (from_zone_id IS NOT NULL OR to_zone_id IS NOT NULL),
  CHECK (
    (type = 'LOAD'           AND from_zone_id IS NULL     AND to_zone_id IS NOT NULL) OR
    (type = 'ORDER_CONSUMED' AND from_zone_id IS NOT NULL AND to_zone_id IS NULL)     OR
    (type = 'TRANSFER'       AND from_zone_id IS NOT NULL AND to_zone_id IS NOT NULL AND from_zone_id <> to_zone_id) OR
    (type = 'ADJUSTMENT'     AND ((from_zone_id IS NOT NULL AND to_zone_id IS NULL) OR (from_zone_id IS NULL AND to_zone_id IS NOT NULL)))
  ),
  CHECK (reason IS NULL OR reason IN ('ROTTURA','INVENTARIO','OMAGGIO','ERRORE_CARICO','ALTRO'))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS stock_movements_tenant_created_idx ON stock_movements (tenant_id, created_at DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS stock_movements_product_idx ON stock_movements (tenant_id, product_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS stock_movements_from_zone_idx ON stock_movements (tenant_id, from_zone_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS stock_movements_to_zone_idx ON stock_movements (tenant_id, to_zone_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS stock_movements_type_idx ON stock_movements (tenant_id, type);
