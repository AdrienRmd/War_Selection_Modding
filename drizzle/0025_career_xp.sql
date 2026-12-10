ALTER TABLE `replay_player_games` ADD `xp` integer;--> statement-breakpoint
ALTER TABLE `replay_player_games` ADD `xp_v` integer;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `player_career` (
	`player_name` text PRIMARY KEY NOT NULL,
	`xp` integer DEFAULT 0 NOT NULL,
	`games` integer DEFAULT 0 NOT NULL,
	`shared` integer DEFAULT 0 NOT NULL,
	`xp_v` integer DEFAULT 0 NOT NULL,
	`updated_at` text NOT NULL
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_player_career_xp` ON `player_career` (`xp`);
