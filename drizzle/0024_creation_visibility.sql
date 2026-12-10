-- 0024 (10/12/2026) : visibilité auteur des créations (cartes + mods).
-- ADDITIVE : 'public' (défaut, comportement historique) ou 'private'
-- (invisible publiquement, visible par le propriétaire et l'admin).
-- Indépendante du statut de modération (pending/approved/rejected/withdrawn).
ALTER TABLE `maps` ADD `visibility` text DEFAULT 'public' NOT NULL;--> statement-breakpoint
ALTER TABLE `community_mods` ADD `visibility` text DEFAULT 'public' NOT NULL;
