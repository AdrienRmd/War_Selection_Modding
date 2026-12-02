CREATE TABLE `steam_meta` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `steam_monthly` (
	`month` text PRIMARY KEY NOT NULL,
	`avg_players_x10` integer NOT NULL,
	`gain_x10` integer,
	`gain_pct_x100` integer,
	`peak` integer NOT NULL,
	`source` text DEFAULT 'seed' NOT NULL
);
--> statement-breakpoint
CREATE TABLE `steam_samples` (
	`ts` integer PRIMARY KEY NOT NULL,
	`players` integer NOT NULL,
	`source` text DEFAULT 'api' NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_steam_samples_source_ts` ON `steam_samples` (`source`,`ts`);