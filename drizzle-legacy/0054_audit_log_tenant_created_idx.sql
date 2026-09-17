-- Migration 0054 — indice per il viewer audit log (F8 I.4, 2026-06-12)
--
-- Il viewer legge WHERE tenant_id = ? ORDER BY created_at DESC LIMIT/OFFSET:
-- senza indice è full scan su una tabella che cresce per sempre.

CREATE INDEX IF NOT EXISTS audit_log_tenant_created_idx
  ON audit_log (tenant_id, created_at DESC);
