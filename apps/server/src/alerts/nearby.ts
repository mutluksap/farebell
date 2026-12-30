import { addDays, type Alert, FRESH_PRICE_MS, NEARBY_DAYS, type NearbyDate, todayInIstanbul } from "@flight-radar/shared";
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

const own = alias(priceQueries, "own");
const near = priceQueries;

/** `near` is the search `own` moved by a few days. Both dates move, so the stay is as long as before. */
const isNearby = () =>
  and(
    eq(near.origin, own.origin),
    eq(near.destination, own.destination),
    eq(near.directOnly, own.directOnly),
    eq(near.withBag, own.withBag),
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
    insert into price_queries (origin, destination, depart_date, return_date, direct_only, with_bag, adults)
    select distinct own.origin, own.destination, own.depart_date + days, own.return_date + days, own.direct_only, own.with_bag, own.adults
    from ${alerts}
    join price_queries own on own.id = ${alerts.queryId}
    cross join generate_series(${-NEARBY_DAYS}::int, ${NEARBY_DAYS}::int) days
    where ${flexible} and days <> 0 and own.depart_date + days >= ${todayInIstanbul()}::date
    order by 1, 2, 3, 4, 5, 6, 7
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

/** Fills `nearbyDates` of the alerts that have flexible dates. */
export async function addNearby(db: Db, list: Alert[]): Promise<Alert[]> {
  const ids = list.filter((alert) => alert.flexibleDates).map((alert) => alert.id);
  if (ids.length === 0) return list;

  const since = new Date(Date.now() - FRESH_PRICE_MS);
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
    alert.flexibleDates ? { ...alert, nearbyDates: datesOf(alert, rows.filter((row) => row.alerts.id === alert.id), since) } : alert,
  );
}

interface Row {
  price_queries: typeof priceQueries.$inferSelect;
  latest: typeof priceSnapshots.$inferSelect | null;
}

function datesOf({ departDate, returnDate }: Alert, rows: Row[], since: Date): NearbyDate[] {
  const today = todayInIstanbul();
  return Array.from({ length: 2 * NEARBY_DAYS + 1 }, (_, i) => i - NEARBY_DAYS)
    .filter((days) => days !== 0 && addDays(departDate, days) >= today)
    .map((days) => {
      const date = addDays(departDate, days);
      const row = rows.find(({ price_queries: search }) => search.departDate === date);
      return { departDate: date, returnDate: returnDate && addDays(returnDate, days), ...resultOf(row, since) };
    });
}

function resultOf(row: Row | undefined, since: Date): Pick<NearbyDate, "status" | "fare"> {
  const { lastCheckedAt, lastStatus } = row?.price_queries ?? {};
  if (!lastCheckedAt || lastCheckedAt < since) return { status: "searching", fare: null };
  if (lastStatus === "no_flights") return { status: "no_flights", fare: null };
  return row?.latest ? { status: "found", fare: toFare(row.latest) } : { status: "failed", fare: null };
}
