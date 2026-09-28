CREATE TABLE `ai_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`user_id` text,
	`module` text NOT NULL,
	`task` text NOT NULL,
	`prompt_version` integer NOT NULL,
	`sensitivity` text NOT NULL,
	`provider` text,
	`model` text,
	`status` text NOT NULL,
	`error_code` text,
	`input_hash` text NOT NULL,
	`input_bytes` integer NOT NULL,
	`tokens_in` integer,
	`tokens_out` integer,
	`tokens_cache_read` integer,
	`tokens_cache_write` integer,
	`cost_micros` integer,
	`latency_ms` integer,
	`attempt` integer DEFAULT 1 NOT NULL,
	`request_id` text NOT NULL,
	`idempotency_key` text,
	`output_json` text,
	`output_hash` text,
	`created_at` text NOT NULL,
	`created_by` text,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "ai_requests_output_only_public" CHECK(output_json IS NULL OR sensitivity = 'public')
);
--> statement-breakpoint
CREATE INDEX `ai_requests_tenant_created_idx` ON `ai_requests` (`tenant_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `ai_requests_tenant_task_created_idx` ON `ai_requests` (`tenant_id`,`task`,`created_at`);--> statement-breakpoint
CREATE TABLE `tenant_ai_settings` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`ai_enabled` integer DEFAULT true NOT NULL,
	`allow_external_confidential` integer DEFAULT false NOT NULL,
	`external_consent_at` text,
	`external_consent_by` text,
	`monthly_budget_cents` integer,
	`budget_mode` text DEFAULT 'hard' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`created_by` text,
	`updated_by` text,
	`deleted_at` text,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`external_consent_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`updated_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tenant_ai_settings_tenant_udx` ON `tenant_ai_settings` (`tenant_id`);
--> statement-breakpoint
-- Seed idempotente (TS-2.1): il piano pilot nasce con l'AI abilitata e un
-- budget mensile di default di 50 EUR (5000 centesimi), modificabile
-- dall'admin per tenant via tenant_ai_settings.
INSERT INTO plan_features (id, plan_id, feature_key, enabled, limit_value, created_at, updated_at)
SELECT 'pf-pilot-ai-enabled', p.id, 'ai.enabled', 1, NULL, strftime('%Y-%m-%dT%H:%M:%fZ','now'), strftime('%Y-%m-%dT%H:%M:%fZ','now')
FROM plans p WHERE p.code = 'pilot'
AND NOT EXISTS (SELECT 1 FROM plan_features f WHERE f.plan_id = p.id AND f.feature_key = 'ai.enabled');
--> statement-breakpoint
INSERT INTO plan_features (id, plan_id, feature_key, enabled, limit_value, created_at, updated_at)
SELECT 'pf-pilot-ai-anthropic', p.id, 'ai.provider.anthropic', 1, NULL, strftime('%Y-%m-%dT%H:%M:%fZ','now'), strftime('%Y-%m-%dT%H:%M:%fZ','now')
FROM plans p WHERE p.code = 'pilot'
AND NOT EXISTS (SELECT 1 FROM plan_features f WHERE f.plan_id = p.id AND f.feature_key = 'ai.provider.anthropic');
--> statement-breakpoint
INSERT INTO plan_features (id, plan_id, feature_key, enabled, limit_value, created_at, updated_at)
SELECT 'pf-pilot-ai-budget', p.id, 'ai.monthly_budget_cents', 1, 5000, strftime('%Y-%m-%dT%H:%M:%fZ','now'), strftime('%Y-%m-%dT%H:%M:%fZ','now')
FROM plans p WHERE p.code = 'pilot'
AND NOT EXISTS (SELECT 1 FROM plan_features f WHERE f.plan_id = p.id AND f.feature_key = 'ai.monthly_budget_cents');
