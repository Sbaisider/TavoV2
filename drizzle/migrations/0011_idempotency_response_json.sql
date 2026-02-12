-- 0011_idempotency_response_json.sql
-- idempotency_keys: (tenant_id, route, key) unique; response_body stores cached response JSON; created_at.
-- OCR commit: if idempotencyKey exists, return stored response_body; else compute, store, return.
COMMENT ON COLUMN "idempotency_keys"."response_body" IS 'Cached response JSON (response_json semantics)';
