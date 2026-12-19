-- 0038 (19/12/2026, mission dernière-connexion-admin) : « Dernière connexion »
-- dans la table admin /admin/joueurs.
--   users.last_login_at INTEGER NULL : posé à chaque création de session
--     (lib/auth-server.ts createSession — login Discord, seul chemin) ;
--   users.last_seen_at  INTEGER NULL : dernière activité, rafraîchie à la
--     validation d'une session existante au plus toutes les 10 min.
-- Unité : epoch MILLISECONDES (Date.now()), comme users.created_at et
-- sessions.created_at (le backfill en dérive directement).
-- STRICTEMENT ADDITIF : 2 ALTER TABLE … ADD (nullable, sans défaut) + 2
-- UPDATE de backfill qui ne remplissent QUE des valeurs NULL, et seulement
-- pour les comptes ayant encore une session en base (MAX(sessions.created_at)
-- = dernier login connu ; les sessions expirées étant purgées, les autres
-- comptes restent NULL ⇒ cellule vide). Aucun DROP / DELETE / INSERT.
-- Idempotent : ALTER sautés si colonne présente (détection d'état dans
-- deploy/vps/apply-0038.sh) ; UPDATE rejouables (WHERE … IS NULL).
ALTER TABLE `users` ADD `last_login_at` integer;--> statement-breakpoint
ALTER TABLE `users` ADD `last_seen_at` integer;--> statement-breakpoint
UPDATE `users` SET `last_login_at` = (SELECT MAX(`created_at`) FROM `sessions` WHERE `sessions`.`user_id` = `users`.`id`) WHERE `last_login_at` IS NULL AND EXISTS (SELECT 1 FROM `sessions` WHERE `sessions`.`user_id` = `users`.`id`);--> statement-breakpoint
UPDATE `users` SET `last_seen_at` = (SELECT MAX(`created_at`) FROM `sessions` WHERE `sessions`.`user_id` = `users`.`id`) WHERE `last_seen_at` IS NULL AND EXISTS (SELECT 1 FROM `sessions` WHERE `sessions`.`user_id` = `users`.`id`);
