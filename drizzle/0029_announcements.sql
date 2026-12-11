-- 0029 (11/12/2026) : annonces du site, rédigées depuis /admin et affichées
-- sur l'accueil à la place du bloc « REPLAY » (repli sur ce bloc si aucune
-- annonce publiée). Purement ADDITIF : aucune table existante modifiée.
-- level : 'info' | 'important' ; published : 0/1 ; author_id = users.id
-- de l'admin (texte libre, pas de FK : l'annonce survit au compte).
-- Idempotence : CREATE … IF NOT EXISTS (deploy/vps/apply-0029.sh).
CREATE TABLE IF NOT EXISTS `announcements` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`body` text NOT NULL,
	`level` text NOT NULL DEFAULT 'info',
	`published` integer NOT NULL DEFAULT 0,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`author_id` text NOT NULL
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_announcements_published` ON `announcements` (`published`,`created_at`);
