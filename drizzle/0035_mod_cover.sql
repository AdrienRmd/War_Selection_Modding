-- 0035 (17/12/2026, mission m15) : couverture des mods communautaires.
-- ADDITIVE, sans backfill : cover_key / cover_type NULL pour les lignes
-- existantes (mods sans couverture : affichage inchangé). Couverture exigée
-- par l'API pour toute NOUVELLE soumission (et pour la re-soumission d'un mod
-- communautaire qui n'en a pas encore).
-- Numéro 0035 : 0034 est réservé par la lane m14-mapformat (0034_map_team_format).
-- Idempotence : deploy/vps/apply-0035.sh saute chaque ALTER si la colonne existe.
ALTER TABLE `community_mods` ADD `cover_key` text;--> statement-breakpoint
ALTER TABLE `community_mods` ADD `cover_type` text;
