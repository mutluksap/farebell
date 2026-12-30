-- "Valizli bilet ara" is gone. Its alerts go on without the bag and start over, as if the user had switched it off:
-- a price without a bag would look like a big drop next to the ones with it.
INSERT INTO "price_queries" ("origin", "destination", "depart_date", "return_date", "direct_only", "adults")
SELECT "origin", "destination", "depart_date", "return_date", "direct_only", "adults" FROM "price_queries" "bag"
WHERE "with_bag" AND EXISTS (SELECT 1 FROM "alerts" WHERE "query_id" = "bag"."id")
ON CONFLICT DO NOTHING;--> statement-breakpoint
UPDATE "alerts" SET "query_id" = "plain"."id", "created_at" = clock_timestamp(), "start_price" = NULL, "reference_price" = NULL, "reference_set_at" = NULL, "last_target_notified_at" = NULL
FROM "price_queries" "bag" JOIN "price_queries" "plain" ON NOT "plain"."with_bag"
  AND ("plain"."origin", "plain"."destination", "plain"."depart_date", "plain"."direct_only", "plain"."adults") = ("bag"."origin", "bag"."destination", "bag"."depart_date", "bag"."direct_only", "bag"."adults")
  AND "plain"."return_date" IS NOT DISTINCT FROM "bag"."return_date"
WHERE "alerts"."query_id" = "bag"."id" AND "bag"."with_bag";--> statement-breakpoint
DELETE FROM "price_queries" WHERE "with_bag";--> statement-breakpoint
ALTER TABLE "price_queries" DROP CONSTRAINT "price_queries_search_unique";--> statement-breakpoint
-- The column stays until the next release: the server that is still running while this one starts reads it.
ALTER TABLE "price_queries" ADD CONSTRAINT "price_queries_search_unique" UNIQUE NULLS NOT DISTINCT("origin","destination","depart_date","return_date","direct_only","adults");
