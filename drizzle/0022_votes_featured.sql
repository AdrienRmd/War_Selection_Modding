CREATE TABLE IF NOT EXISTS `votes` (
	`id` text PRIMARY KEY NOT NULL,
	`target_type` text NOT NULL,
	`target_id` text NOT NULL,
	`user_id` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `idx_votes_unique` ON `votes` (`target_type`,`target_id`,`user_id`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_votes_user` ON `votes` (`user_id`,`target_type`);--> statement-breakpoint
ALTER TABLE `creators` ADD `featured_rank` integer;