-- 0028 (10/12/2026) : type de mod libre (option « Autre » de l'éditeur).
-- ADDITIVE, sans backfill : kind_custom TEXT NOT NULL DEFAULT '' ; renseigné
-- uniquement quand body.kind = 'other' (texte d'auteur, affiché tel quel).
-- Idempotence : deploy/vps/apply-0028.sh saute l'ALTER si la colonne existe.
ALTER TABLE `community_mods` ADD `kind_custom` text DEFAULT '' NOT NULL;
