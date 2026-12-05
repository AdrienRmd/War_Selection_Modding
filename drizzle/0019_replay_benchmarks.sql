CREATE TABLE IF NOT EXISTS `replay_benchmarks` (
	`mode` text NOT NULL,
	`season` text NOT NULL,
	`metric` text NOT NULL,
	`n` integer DEFAULT 0 NOT NULL,
	`p10` real DEFAULT 0 NOT NULL,
	`p25` real DEFAULT 0 NOT NULL,
	`p50` real DEFAULT 0 NOT NULL,
	`p75` real DEFAULT 0 NOT NULL,
	`p90` real DEFAULT 0 NOT NULL,
	`p95` real DEFAULT 0 NOT NULL,
	`p99` real DEFAULT 0 NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `pk_replay_benchmarks` ON `replay_benchmarks` (`mode`,`season`,`metric`);