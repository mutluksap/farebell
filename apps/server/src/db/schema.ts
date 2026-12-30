import { ALERT_STATUSES, type FlightLeg, NOTIFICATION_TYPES, QUERY_STATUSES } from "@flight-radar/shared";
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  customType,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { user } from "./auth-schema.ts";

export * from "./auth-schema.ts";

const bytea = customType<{ data: Buffer }>({ dataType: () => "bytea" });
const money = (name: string) => numeric(name, { precision: 12, scale: 2, mode: "number" });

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
    withBag: boolean("with_bag").notNull().default(false),
    adults: smallint().notNull(),
    lastCheckedAt: timestamp("last_checked_at", { withTimezone: true }),
    lastStatus: text("last_status", { enum: QUERY_STATUSES }),
  },
  (table) => [
    unique("price_queries_search_unique")
      .on(table.origin, table.destination, table.departDate, table.returnDate, table.directOnly, table.withBag, table.adults)
      .nullsNotDistinct(),
    check("price_queries_adults_check", sql`${table.adults} between 1 and 9`),
  ],
);

export const alerts = pgTable(
  "alerts",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    queryId: uuid("query_id")
      .notNull()
      .references(() => priceQueries.id),
    targetPriceTotal: money("target_price_total"),
    startPrice: money("start_price"),
    referencePrice: money("reference_price"),
    referenceSetAt: timestamp("reference_set_at", { withTimezone: true }),
    lastTargetNotifiedAt: timestamp("last_target_notified_at", { withTimezone: true }),
    status: text({ enum: ALERT_STATUSES }).notNull().default("active"),
    flexibleDates: boolean("flexible_dates").notNull().default(false),
    // Set by the app like `observed_at`: the first check starts within a millisecond and must not look older.
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  },
  (table) => [index("alerts_user_id_idx").on(table.userId), index("alerts_query_id_idx").on(table.queryId)],
);

// The cheapest fare of each provider. Rows of the same check share `observed_at`.
export const priceSnapshots = pgTable(
  "price_snapshots",
  {
    id: uuid().primaryKey().defaultRandom(),
    queryId: uuid("query_id")
      .notNull()
      .references(() => priceQueries.id, { onDelete: "cascade" }),
    source: text().notNull(),
    totalPrice: money("total_price").notNull(),
    currency: text().notNull(),
    airline: text(),
    flightNumbers: text("flight_numbers").array().notNull(),
    legs: jsonb().$type<FlightLeg[]>().notNull().default([]),
    transfers: smallint().notNull(),
    sourceRef: jsonb("source_ref").$type<Record<string, unknown>>().notNull(),
    observedAt: timestamp("observed_at", { withTimezone: true }).notNull(),
  },
  (table) => [index("price_snapshots_query_id_observed_at_idx").on(table.queryId, table.observedAt.desc().nullsFirst())],
);

/**
 * News for the user and its history. The price check adds rows. send-pending.ts mails them, which
 * is what `status` and most columns are about, and send-pushes.ts sends them to phones.
 */
export const notifications = pgTable(
  "notifications",
  {
    id: uuid().primaryKey().defaultRandom(),
    alertId: uuid("alert_id")
      .notNull()
      .references(() => alerts.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    type: text({ enum: NOTIFICATION_TYPES }).notNull(),
    priceTotal: money("price_total").notNull(),
    previousPrice: money("previous_price"),
    source: text().notNull(),
    bookingUrl: text("booking_url").notNull(),
    status: text({ enum: ["pending", "sent", "failed"] }).notNull().default("pending"),
    attempts: smallint().notNull().default(0),
    // Shared by the rows of a mail that may have gone out. Sending it again with this key is safe.
    emailKey: text("email_key"),
    providerMessageId: text("provider_message_id"),
    error: text(),
    dedupeKey: text("dedupe_key").notNull().unique(),
    // Set to `observed_at` of the price, so that an alert can be compared with both in the same way.
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    pushedAt: timestamp("pushed_at", { withTimezone: true }),
  },
  (table) => [index("notifications_alert_id_idx").on(table.alertId), index("notifications_user_id_idx").on(table.userId)],
);

/** Browsers and phones that show notifications. The endpoint is as good as a password, keep it out of the logs. */
export const pushDevices = pgTable(
  "push_devices",
  {
    endpoint: text().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    p256dh: text().notNull(),
    auth: text().notNull(),
    // Set by the app, to compare it with `created_at` of the notifications.
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  },
  (table) => [index("push_devices_user_id_idx").on(table.userId)],
);

/** Photos that users have uploaded. Not in `user`, because that row is read with every request. */
export const userPhotos = pgTable("user_photos", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  jpeg: bytea().notNull(),
});

/** Mails sent on a day in UTC, to stay within the daily quota of Resend. */
export const emailUsage = pgTable("email_usage", {
  day: date().primaryKey(),
  authCount: integer("auth_count").notNull().default(0),
  alertCount: integer("alert_count").notNull().default(0),
});
