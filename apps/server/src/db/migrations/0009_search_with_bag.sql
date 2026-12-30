ALTER TABLE "price_queries" DROP CONSTRAINT "price_queries_search_unique";--> statement-breakpoint
ALTER TABLE "price_queries" ADD COLUMN "with_bag" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "price_queries" ADD CONSTRAINT "price_queries_search_unique" UNIQUE NULLS NOT DISTINCT("origin","destination","depart_date","return_date","direct_only","with_bag","adults");