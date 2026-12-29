import { type Alert, DEFAULT_MIN_DROP_PERCENT, NEARBY_DAYS, type NearbyDates, todayInIstanbul } from "@flight-radar/shared";
import { and, asc, desc, eq, exists, gte, inArray, isNull, lt, not, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { Db } from "../db/client.ts";
import { alerts, priceQueries, priceSnapshots } from "../db/schema.ts";
import { toFare } from "./fare.ts";

const MINUTE = 60_000;
// Six more searches for each alert, so only a few times a day. A little less than 6 hours and 1 hour,
// because the hourly job does not reach a search at the same minute every time.
const CHECK_AGAIN_MS = 330 * MINUTE;
const RETRY_MS = 50 * MINUTE;
/** An older price says little about today's. */
const FRESH_MS = 24 * 60 * MINUTE;

const own = alias(priceQueries, "own");
const near = priceQueries;

/** `near` is the search `own` moved by a few days. Both dates move, so the stay is as long as before. */
const isNearby = () =>
  and(
    eq(near.origin, own.origin),
    eq(near.destination, own.destination),
    eq(near.directOnly, own.directOnly),
    eq(near.adults, own.adults),
    sql`abs(${near.departDate} - ${own.departDate}) between 1 and ${NEARBY_DAYS}`,
    sql`${near.returnDate} is not distinct from ${own.returnDate} + (${near.departDate} - ${own.departDate})`,
    gte(near.departDate, todayInIstanbul()),
  );

/**
 * The searches around active alerts with flexible dates, or around this one, that are due for a check.
 * Creates the missing ones. Searches that have an active alert of their own are left to the hourly job.
 */
export async function findDueNearby(db: Db, limit: number, alertId?: string): Promise<string[]> {
  const flexible = and(eq(alerts.status, "active"), alerts.flexibleDates, alertId ? eq(alerts.id, alertId) : undefined);
  // In a fixed order, so that two of these at the same time cannot block each other.
  await db.execute(sql`
    insert into price_queries (origin, destination, depart_date, return_date, direct_only, adults)
    select distinct own.origin, own.destination, own.depart_date + days, own.return_date + days, own.direct_only, own.adults
    from ${alerts}
    join price_queries own on own.id = ${alerts.queryId}
    cross join generate_series(${-NEARBY_DAYS}::int, ${NEARBY_DAYS}::int) days
    where ${flexible} and days <> 0 and own.depart_date + days >= ${todayInIstanbul()}::date
    order by 1, 2, 3, 4, 5, 6
    on conflict do nothing`);

  const now = Date.now();
  const watched = db
    .select({ one: sql`1` })
    .from(alerts)
    .where(and(eq(alerts.queryId, near.id), eq(alerts.status, "active")));
  const wanted = db
    .select({ one: sql`1` })
    .from(alerts)
    .innerJoin(own, eq(own.id, alerts.queryId))
    .where(and(flexible, isNearby()));
  const due = await db
    .select({ id: near.id })
    .from(near)
    .where(
      and(
        exists(wanted),
        not(exists(watched)),
        or(
          isNull(near.lastCheckedAt),
          lt(near.lastCheckedAt, new Date(now - CHECK_AGAIN_MS)),
          and(inArray(near.lastStatus, ["error", "busy"]), lt(near.lastCheckedAt, new Date(now - RETRY_MS))),
        ),
      ),
    )
    .orderBy(sql`${near.lastCheckedAt} asc nulls first`, asc(near.departDate), asc(near.id))
    .limit(limit);
  return due.map(({ id }) => id);
}

/** Fills `nearby` of the alerts that have flexible dates. */
export async function addNearby(db: Db, list: Alert[]): Promise<Alert[]> {
  const ids = list.filter((alert) => alert.flexibleDates).map((alert) => alert.id);
  if (ids.length === 0) return list;

  const since = new Date(Date.now() - FRESH_MS);
  const latest = db
    .select()
    .from(priceSnapshots)
    .where(and(eq(priceSnapshots.queryId, near.id), gte(priceSnapshots.observedAt, since)))
    .orderBy(desc(priceSnapshots.observedAt), asc(priceSnapshots.totalPrice))
    .limit(1)
    .as("latest");
  const rows = await db
    .select()
    .from(alerts)
    .innerJoin(own, eq(own.id, alerts.queryId))
    .innerJoin(near, isNearby())
    .leftJoinLateral(latest, sql`true`)
    .where(inArray(alerts.id, ids));

  return list.map((alert) =>
    alert.flexibleDates ? { ...alert, nearby: nearbyOf(alert, rows.filter((row) => row.alerts.id === alert.id), since) } : alert,
  );
}

interface Row {
  price_queries: typeof priceQueries.$inferSelect;
  latest: typeof priceSnapshots.$inferSelect | null;
}

function nearbyOf(alert: Alert, rows: Row[], since: Date): NearbyDates {
  let limit = Infinity;
  if (alert.lastStatus !== "no_flights") {
    // Without the alert's own price nobody knows what is cheaper.
    if (!alert.latestFare) return { status: alert.lastCheckedAt === null ? "searching" : "incomplete", fares: [] };
    limit = alert.latestFare.totalPrice * (1 - DEFAULT_MIN_DROP_PERCENT / 100);
  }
  const fares = rows
    .flatMap(({ price_queries: { departDate, returnDate, lastStatus }, latest }) =>
      latest && lastStatus !== "no_flights" && latest.totalPrice <= limit ? [{ ...toFare(latest), departDate, returnDate }] : [],
    )
    .sort((a, b) => a.totalPrice - b.totalPrice || (a.departDate < b.departDate ? -1 : 1));

  const unchecked = ({ price_queries: search }: Row) => search.lastCheckedAt === null || search.lastCheckedAt < since;
  const failed = ({ price_queries: search, latest }: Row) => !latest && search.lastStatus !== "no_flights";
  const status = rows.length === 0 || rows.some(unchecked) ? "searching" : rows.some(failed) ? "incomplete" : "complete";
  return { status, fares };
}
