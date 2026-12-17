-- 0036 (17/12/2026, mission m25-population) : population d'une carte (« 185% »).
-- ADDITIF : colonne NULLABLE sans défaut — les lignes existantes valent NULL
-- (= pas de population affichée). Aucun UPDATE, aucun DROP.
-- Texte libre court (1–20 caractères, lib/map-population.ts) : l'auteur écrit
-- « 185% », « 200 % », « default »… — pas de format imposé.
-- Idempotence : deploy/vps/apply-0036.sh saute l'ALTER si la colonne existe.
ALTER TABLE `maps` ADD `population` text;
