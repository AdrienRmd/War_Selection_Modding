-- 0031 (12/12/2026) : rôles des comptes (membre / modérateur / administration
-- / fondateur) + journal d'audit des changements de rôle.
-- ADDITIF :
--   - users.role TEXT NOT NULL DEFAULT 'member' (toutes les lignes existantes
--     prennent 'member' — AUCUN UPDATE de données : le rang fondateur vient
--     de la variable ADMIN_EMAILS, cf. lib/roles.ts). NB : db/schema.ts
--     déclarait déjà un `role` … mais sur la table creators (0005), jamais sur
--     users : cette colonne est nouvelle.
--   - user_role_events : une ligne par changement (acteur, ancien → nouveau).
-- Le code tolère l'absence de la colonne (session → member, ADMIN_EMAILS
-- prime ; la page Joueurs répond « migration requise ») : appliquer 0031
-- avant OU après le restart.
-- Idempotence : deploy/vps/apply-0031.sh saute l'ALTER si la colonne existe ;
-- CREATE … IF NOT EXISTS pour la table et l'index.
ALTER TABLE `users` ADD `role` text DEFAULT 'member' NOT NULL;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `user_role_events` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`actor_id` text NOT NULL,
	`old_role` text NOT NULL,
	`new_role` text NOT NULL,
	`created_at` text NOT NULL
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_user_role_events_user` ON `user_role_events` (`user_id`,`created_at`);
