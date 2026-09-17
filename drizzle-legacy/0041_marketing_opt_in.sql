-- 0041 — Marketing opt-in
--
-- users.marketing_opt_in_at  : timestamp del consenso (null = mai optato).
-- pending_users.marketing_opt_in : booleano 0/1 espresso al signup, propagato
--                                  all'utente in /api/auth/email/verify.

ALTER TABLE `users` ADD `marketing_opt_in_at` integer;
--> statement-breakpoint
ALTER TABLE `pending_users` ADD `marketing_opt_in` integer DEFAULT 0 NOT NULL;
