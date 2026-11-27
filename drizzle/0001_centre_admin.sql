CREATE TABLE `centre_admins` (`email` text PRIMARY KEY NOT NULL, `centre` text NOT NULL);
--> statement-breakpoint
CREATE TABLE `centre_documents` (`id` text PRIMARY KEY NOT NULL, `centre` text NOT NULL, `category` text NOT NULL, `title` text NOT NULL, `report_date` text NOT NULL, `extension` text NOT NULL, `created_at` text NOT NULL);
--> statement-breakpoint
CREATE INDEX `centre_documents_order` ON `centre_documents` (`created_at`, `id`);
--> statement-breakpoint
CREATE INDEX `centre_documents_centre_order` ON `centre_documents` (`centre`, `created_at`, `id`);
