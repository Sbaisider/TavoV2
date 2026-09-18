CREATE TABLE `plan_features` (
	`id` text PRIMARY KEY NOT NULL,
	`plan_id` text NOT NULL,
	`feature_key` text NOT NULL,
	`enabled` integer DEFAULT true NOT NULL,
	`limit_value` integer,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`created_by` text,
	`updated_by` text,
	`deleted_at` text,
	FOREIGN KEY (`plan_id`) REFERENCES `plans`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`updated_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `plan_features_plan_feature_udx` ON `plan_features` (`plan_id`,`feature_key`);--> statement-breakpoint
CREATE TABLE `plan_modules` (
	`id` text PRIMARY KEY NOT NULL,
	`plan_id` text NOT NULL,
	`module_key` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`created_by` text,
	`updated_by` text,
	`deleted_at` text,
	FOREIGN KEY (`plan_id`) REFERENCES `plans`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`updated_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `plan_modules_plan_module_udx` ON `plan_modules` (`plan_id`,`module_key`);--> statement-breakpoint
CREATE TABLE `plans` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`name` text NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`created_by` text,
	`updated_by` text,
	`deleted_at` text,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`updated_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `plans_code_udx` ON `plans` (`code`);--> statement-breakpoint
CREATE TABLE `tenant_feature_overrides` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`feature_key` text NOT NULL,
	`enabled` integer,
	`limit_value` integer,
	`reason` text,
	`expires_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`created_by` text,
	`updated_by` text,
	`deleted_at` text,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`updated_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tenant_feature_overrides_tenant_feature_udx` ON `tenant_feature_overrides` (`tenant_id`,`feature_key`);--> statement-breakpoint
CREATE INDEX `tenant_feature_overrides_tenant_idx` ON `tenant_feature_overrides` (`tenant_id`);--> statement-breakpoint
CREATE TABLE `tenant_modules` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`module_key` text NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`activated_at` text,
	`expires_at` text,
	`source` text DEFAULT 'manual' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`created_by` text,
	`updated_by` text,
	`deleted_at` text,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`updated_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tenant_modules_tenant_module_udx` ON `tenant_modules` (`tenant_id`,`module_key`);--> statement-breakpoint
CREATE INDEX `tenant_modules_tenant_idx` ON `tenant_modules` (`tenant_id`);--> statement-breakpoint
-- Seed del piano pilot + backfill dei tenant club (TS-1.1). Tutto idempotente:
-- INSERT ... WHERE NOT EXISTS, id deterministici. Senza questo seed i tenant
-- esistenti perderebbero piantine e OCR al primo controllo di feature.
INSERT INTO plans (id, code, name, active, created_at, updated_at)
SELECT 'plan-pilot', 'pilot', 'Pilot', 1, strftime('%Y-%m-%dT%H:%M:%fZ','now'), strftime('%Y-%m-%dT%H:%M:%fZ','now')
WHERE NOT EXISTS (SELECT 1 FROM plans WHERE code = 'pilot');--> statement-breakpoint
INSERT INTO plan_modules (id, plan_id, module_key, created_at, updated_at)
SELECT 'plan-pilot-mod-' || m.k, 'plan-pilot', m.k, strftime('%Y-%m-%dT%H:%M:%fZ','now'), strftime('%Y-%m-%dT%H:%M:%fZ','now')
FROM (SELECT 'core' AS k UNION ALL SELECT 'club') m
WHERE NOT EXISTS (SELECT 1 FROM plan_modules WHERE plan_id = 'plan-pilot' AND module_key = m.k);--> statement-breakpoint
INSERT INTO plan_features (id, plan_id, feature_key, enabled, limit_value, created_at, updated_at)
SELECT 'plan-pilot-feat-' || f.k, 'plan-pilot', f.k, 1, NULL, strftime('%Y-%m-%dT%H:%M:%fZ','now'), strftime('%Y-%m-%dT%H:%M:%fZ','now')
FROM (SELECT 'club.floorplan' AS k UNION ALL SELECT 'club.ocr_bolle' UNION ALL SELECT 'core.analytics.export') f
WHERE NOT EXISTS (SELECT 1 FROM plan_features WHERE plan_id = 'plan-pilot' AND feature_key = f.k);--> statement-breakpoint
INSERT INTO tenant_modules (id, tenant_id, module_key, status, activated_at, source, created_at, updated_at)
SELECT 'tm-club-' || t.id, t.id, 'club', 'active', strftime('%Y-%m-%dT%H:%M:%fZ','now'), 'manual', strftime('%Y-%m-%dT%H:%M:%fZ','now'), strftime('%Y-%m-%dT%H:%M:%fZ','now')
FROM tenants t
WHERE t.type = 'club'
  AND NOT EXISTS (SELECT 1 FROM tenant_modules tm WHERE tm.tenant_id = t.id AND tm.module_key = 'club');--> statement-breakpoint
INSERT INTO tenant_modules (id, tenant_id, module_key, status, activated_at, source, created_at, updated_at)
SELECT 'tm-core-' || t.id, t.id, 'core', 'active', strftime('%Y-%m-%dT%H:%M:%fZ','now'), 'manual', strftime('%Y-%m-%dT%H:%M:%fZ','now'), strftime('%Y-%m-%dT%H:%M:%fZ','now')
FROM tenants t
WHERE t.type = 'club'
  AND NOT EXISTS (SELECT 1 FROM tenant_modules tm WHERE tm.tenant_id = t.id AND tm.module_key = 'core');--> statement-breakpoint
UPDATE tenants SET plan = 'pilot' WHERE type = 'club' AND plan <> 'pilot';
