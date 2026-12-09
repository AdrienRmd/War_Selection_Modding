-- 0021 (09/12/2026) : Discord SEUL — purge des anciens comptes email/mot de passe.
-- Migration de DONNÉES (schéma inchangé). Comptes visés : users.discord_id IS NULL
-- (prérequis : 0020 appliquée). users est supprimée EN DERNIER : chaque
-- instruction recalcule le même ensemble d'ids, et toute ré-exécution est un
-- no-op (0 ligne). Les maps local_seed* (owner hors users) et les community_mods
-- sans propriétaire (owner_id NULL) ne sont jamais visés (NULL IN (...) = faux).
-- Exécution en prod : deploy/vps/apply-0021.sh (backup + DRY_RUN + purge R2).
DELETE FROM `reviews` WHERE `map_id` IN (SELECT `id` FROM `maps` WHERE `owner_id` IN (SELECT `id` FROM `users` WHERE `discord_id` IS NULL));--> statement-breakpoint
DELETE FROM `maps` WHERE `owner_id` IN (SELECT `id` FROM `users` WHERE `discord_id` IS NULL);--> statement-breakpoint
DELETE FROM `mod_reviews` WHERE `mod_id` IN (SELECT `id` FROM `community_mods` WHERE `owner_id` IN (SELECT `id` FROM `users` WHERE `discord_id` IS NULL));--> statement-breakpoint
DELETE FROM `community_mods` WHERE `owner_id` IN (SELECT `id` FROM `users` WHERE `discord_id` IS NULL);--> statement-breakpoint
DELETE FROM `creator_links` WHERE `creator_id` IN (SELECT `id` FROM `creators` WHERE `user_id` IN (SELECT `id` FROM `users` WHERE `discord_id` IS NULL));--> statement-breakpoint
DELETE FROM `creator_items` WHERE `creator_id` IN (SELECT `id` FROM `creators` WHERE `user_id` IN (SELECT `id` FROM `users` WHERE `discord_id` IS NULL));--> statement-breakpoint
DELETE FROM `creators` WHERE `user_id` IN (SELECT `id` FROM `users` WHERE `discord_id` IS NULL);--> statement-breakpoint
DELETE FROM `replay_feedback` WHERE `user_id` IN (SELECT `id` FROM `users` WHERE `discord_id` IS NULL) OR `user_id` NOT IN (SELECT `id` FROM `users`);--> statement-breakpoint
DELETE FROM `sessions` WHERE `user_id` IN (SELECT `id` FROM `users` WHERE `discord_id` IS NULL);--> statement-breakpoint
DELETE FROM `oauth_states` WHERE `mode` != 'login';--> statement-breakpoint
DELETE FROM `auth_attempts` WHERE `attempt_key` LIKE 'email:%';--> statement-breakpoint
DELETE FROM `users` WHERE `discord_id` IS NULL;
