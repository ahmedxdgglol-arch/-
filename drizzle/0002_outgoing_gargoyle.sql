CREATE TABLE `studio_skills` (
	`id` varchar(64) NOT NULL,
	`userId` int NOT NULL,
	`name` varchar(180) NOT NULL,
	`category` varchar(64) NOT NULL,
	`content` text NOT NULL,
	`active` int NOT NULL DEFAULT 1,
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `studio_skills_id` PRIMARY KEY(`id`)
);
