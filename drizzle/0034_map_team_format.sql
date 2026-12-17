-- 0034 (17/12/2026, m14-mapformat) : format des équipes d'une carte (« 6vs6 »).
-- ADDITIF : colonne NULLABLE sans défaut — les lignes existantes valent NULL
-- (= pas de format affiché). Aucun UPDATE, aucun DROP.
-- Forme stockée canonique `XvsX` avec 2×X = maps.players (lib/team-format.ts).
-- Idempotence : deploy/vps/apply-0034.sh saute l'ALTER si la colonne existe.
ALTER TABLE `maps` ADD `team_format` text;
