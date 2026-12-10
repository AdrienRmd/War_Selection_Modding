CREATE TABLE IF NOT EXISTS `feedback` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`ip_hash` text NOT NULL,
	`author_name` text NOT NULL,
	`kind` text NOT NULL,
	`body` text NOT NULL,
	`locale` text NOT NULL DEFAULT 'fr',
	`image_count` integer NOT NULL DEFAULT 0,
	`status` text NOT NULL DEFAULT 'new',
	`admin_reply` text,
	`admin_replied_at` text
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_feedback_created` ON `feedback` (`created_at`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_feedback_ip` ON `feedback` (`ip_hash`,`created_at`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `feedback_images` (
	`feedback_id` text NOT NULL,
	`n` integer NOT NULL,
	`storage_key` text NOT NULL,
	`content_type` text NOT NULL,
	PRIMARY KEY(`feedback_id`,`n`)
);
