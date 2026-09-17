-- 0058 — Auth hardening
--
-- users.tokens_valid_after  : session revocation per JWT stateless. Le sessioni con
--                             iat(ms) < tokens_valid_after vengono rifiutate dai guard
--                             node-side. Bumpato su reset/cambio password, disable 2FA,
--                             cancellazione account → invalida i cookie già emessi.
-- users.last_totp_step      : anti-replay TOTP. Ultimo timestep (epoch/30s) consumato;
--                             un codice con step <= last_totp_step viene rifiutato.
-- auth_challenges.remember_me : "Ricordami" propagato dal login allo step 2FA.
-- auth_challenges.method      : metodo iniziale (password / oauth_*) per login_history.
-- oauth_states.remember_me    : "Ricordami" propagato da /start al /callback OAuth.

ALTER TABLE `users` ADD `tokens_valid_after` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `users` ADD `last_totp_step` integer;
--> statement-breakpoint
ALTER TABLE `auth_challenges` ADD `remember_me` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `auth_challenges` ADD `method` text;
--> statement-breakpoint
ALTER TABLE `oauth_states` ADD `remember_me` integer DEFAULT 0 NOT NULL;
