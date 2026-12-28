CREATE TABLE "price_queries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"origin" text NOT NULL,
	"destination" text NOT NULL,
	"depart_date" date NOT NULL,
	"return_date" date,
	"direct_only" boolean NOT NULL,
	"adults" smallint NOT NULL,
	"last_checked_at" timestamp with time zone,
	"last_status" text,
	CONSTRAINT "price_queries_search_unique" UNIQUE NULLS NOT DISTINCT("origin","destination","depart_date","return_date","direct_only","adults"),
	CONSTRAINT "price_queries_adults_check" CHECK ("price_queries"."adults" between 1 and 9)
);
