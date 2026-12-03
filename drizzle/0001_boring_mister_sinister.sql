CREATE TABLE `evolution_changelog` (
	`id` varchar(64) NOT NULL,
	`userId` int NOT NULL,
	`title` varchar(200) NOT NULL,
	`reason` text NOT NULL,
	`changes` text NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `evolution_changelog_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `evolution_rules` (
	`id` varchar(64) NOT NULL,
	`userId` int NOT NULL,
	`text` text NOT NULL,
	`source` text,
	`active` int NOT NULL DEFAULT 1,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `evolution_rules_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `studio_profiles` (
	`id` varchar(64) NOT NULL,
	`userId` int NOT NULL,
	`name` varchar(160) NOT NULL,
	`config` text NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `studio_profiles_id` PRIMARY KEY(`id`)
);
