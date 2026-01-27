CREATE TABLE "ticket_issues" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"ticket_type_id" text NOT NULL,
	"channel" text NOT NULL,
	"status" text DEFAULT 'issued' NOT NULL,
	"serial" text,
	"progressive" integer,
	"qr_token" text,
	"buyer_email" text,
	"buyer_phone" text,
	"payment_method" text,
	"issued_by_user_id" uuid,
	"issued_at" timestamp DEFAULT now() NOT NULL,
	"used_at" timestamp,
	"used_by_user_id" uuid,
	"fiscal_snapshot" jsonb DEFAULT '{}' NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ticket_issues" ADD CONSTRAINT "ticket_issues_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ticket_issues" ADD CONSTRAINT "ticket_issues_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ticket_issues" ADD CONSTRAINT "ticket_issues_issued_by_user_id_users_id_fk" FOREIGN KEY ("issued_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ticket_issues" ADD CONSTRAINT "ticket_issues_used_by_user_id_users_id_fk" FOREIGN KEY ("used_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ticket_issues_tenant_event_idx" ON "ticket_issues" USING btree ("tenant_id","event_id");--> statement-breakpoint
-- Indici unique parziali (dove valori non null)
CREATE UNIQUE INDEX "ticket_issues_event_serial_progressive_idx" ON "ticket_issues" USING btree ("event_id","serial","progressive") WHERE "serial" IS NOT NULL AND "progressive" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "ticket_issues_qr_token_idx" ON "ticket_issues" USING btree ("qr_token") WHERE "qr_token" IS NOT NULL;