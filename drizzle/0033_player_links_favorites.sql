-- 0033 (16/12/2026) : liaison compte ↔ joueur et favoris joueurs.
-- ADDITIF, aucune réécriture de données existantes, JAMAIS de DROP :
--   - user_player_links : AU PLUS un joueur lié par compte (PK user_id) ;
--     remplaçable (upsert) et supprimable (déliaison) par le titulaire ;
--   - user_player_favorites : favoris privés d'un compte (PK composite
--     user_id + player_name : pas de doublon possible).
-- Identité d'un joueur = replay_player_games.player_name / player_career.
-- player_name (chaîne EXACTE, casse et Unicode inclus — ex. « 甜酱、咸酱 »).
-- Pas de FK vers player_career : un joueur absent d'un rebuild ne doit pas
-- faire perdre la liaison ; l'existence est vérifiée à l'écriture.
-- ON DELETE cascade vers users (+ purge explicite dans DELETE /api/account).
-- Le code tolère l'absence des tables (lecture ⇒ vide, écriture ⇒ 503
-- « migration requise ») : appliquer 0033 avant OU après le restart.
-- Idempotence : CREATE … IF NOT EXISTS uniquement (deploy/vps/apply-0033.sh).
CREATE TABLE IF NOT EXISTS `user_player_links` (
	`user_id` text PRIMARY KEY NOT NULL,
	`player_name` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `user_player_favorites` (
	`user_id` text NOT NULL,
	`player_name` text NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `player_name`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_user_player_favorites_user_created` ON `user_player_favorites` (`user_id`,`created_at`);
