ALTER TABLE "events" ADD COLUMN "description" text;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "event_type" text;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "start_at" timestamp;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "end_at" timestamp;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "cover_image" text;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "options" jsonb;