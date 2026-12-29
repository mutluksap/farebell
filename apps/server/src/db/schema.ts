import { QUERY_STATUSES } from "@flight-radar/shared";
import { sql } from "drizzle-orm";
import { boolean, check, date, pgTable, smallint, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";

export * from "./auth-schema.ts";

// One row per distinct search, shared by every alert that watches it.
export const priceQueries = pgTable(
  "price_queries",
  {
    id: uuid().primaryKey().defaultRandom(),
    origin: text().notNull(),
    destination: text().notNull(),
    departDate: date("depart_date").notNull(),
    returnDate: date("return_date"),
    directOnly: boolean("direct_only").notNull(),
    adults: smallint().notNull(),
    lastCheckedAt: timestamp("last_checked_at", { withTimezone: true }),
    lastStatus: text("last_status", { enum: QUERY_STATUSES }),
  },
  (table) => [
    unique("price_queries_search_unique")
      .on(table.origin, table.destination, table.departDate, table.returnDate, table.directOnly, table.adults)
      .nullsNotDistinct(),
    check("price_queries_adults_check", sql`${table.adults} between 1 and 9`),
  ],
);
