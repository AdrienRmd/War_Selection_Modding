CREATE TABLE IF NOT EXISTS `featured_items` (
	`target_type` text NOT NULL,
	`target_id` text NOT NULL,
	`rank` integer NOT NULL,
	`featured_at` text NOT NULL,
	`featured_by` text,
	PRIMARY KEY(`target_type`, `target_id`)
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_featured_items_rank` ON `featured_items` (`target_type`,`rank`);
