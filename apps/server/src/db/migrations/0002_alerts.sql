CREATE TABLE "alerts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"query_id" uuid NOT NULL,
	"target_price_total" numeric(12, 2),
	"start_price" numeric(12, 2),
	"reference_price" numeric(12, 2),
	"reference_set_at" timestamp with time zone,
	"last_target_notified_at" timestamp with time zone,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "price_snapshots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"query_id" uuid NOT NULL,
	"source" text NOT NULL,
	"total_price" numeric(12, 2) NOT NULL,
	"currency" text NOT NULL,
	"airline" text,
	"flight_numbers" text[] NOT NULL,
	"transfers" smallint NOT NULL,
	"source_ref" jsonb NOT NULL,
	"observed_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "alerts" ADD CONSTRAINT "alerts_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alerts" ADD CONSTRAINT "alerts_query_id_price_queries_id_fk" FOREIGN KEY ("query_id") REFERENCES "public"."price_queries"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "price_snapshots" ADD CONSTRAINT "price_snapshots_query_id_price_queries_id_fk" FOREIGN KEY ("query_id") REFERENCES "public"."price_queries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "alerts_user_id_idx" ON "alerts" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "alerts_query_id_idx" ON "alerts" USING btree ("query_id");--> statement-breakpoint
CREATE INDEX "price_snapshots_query_id_observed_at_idx" ON "price_snapshots" USING btree ("query_id","observed_at" DESC NULLS FIRST);