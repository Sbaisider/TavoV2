-- 0032 — table_reservations: PR, zona, pagamento per pax (JSON)
ALTER TABLE `table_reservations` ADD `pr_name` TEXT;
--> statement-breakpoint
ALTER TABLE `table_reservations` ADD `zone` TEXT;
--> statement-breakpoint
ALTER TABLE `table_reservations` ADD `pax_payment_json` TEXT;
