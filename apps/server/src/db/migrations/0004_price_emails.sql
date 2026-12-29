CREATE TABLE "email_usage" (
	"day" date PRIMARY KEY NOT NULL,
	"auth_count" integer DEFAULT 0 NOT NULL,
	"alert_count" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "email_key" text;