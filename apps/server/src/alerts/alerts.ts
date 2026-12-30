import {
  type Alert,
  type AlertInput,
  type AlertInputError,
  alertInputError,
  type AlertStatus,
  type AlertUpdate,
  type PricePoint,
  type SentNotification,
  todayInIstanbul,
} from "@flight-radar/shared";
import { and, asc, desc, eq, gte, isNotNull, or, sql } from "drizzle-orm";
import { getAirport, isKnownAirport } from "../airports/airports.ts";
import type { Db } from "../db/client.ts";
import { alerts, notifications, priceQueries, priceSnapshots } from "../db/schema.ts";
import { toFare } from "./fare.ts";
import { addNearby } from "./nearby.ts";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type InputError = AlertInputError | "unknown_airport";

/** `queryId` is set when there is a new search that has no price for this alert yet. */
type Saved = { id: string; queryId?: string } | { error: InputError };

const SEARCH_FIELDS = ["origin", "destination", "departDate", "returnDate", "adults", "directOnly", "withBag"] as const;

/** The user's alerts, newest first, or only the one with this id. */
export async function findAlerts(db: Db, userId: string, id?: string): Promise<Alert[]> {
  const latest = db
    .select()
    .from(priceSnapshots)
    .where(and(eq(priceSnapshots.queryId, alerts.queryId), gte(priceSnapshots.observedAt, alerts.createdAt)))
    .orderBy(desc(priceSnapshots.observedAt), asc(priceSnapshots.totalPrice))
    .limit(1)
    .as("latest");

  const rows = await db
    .select()
    .from(alerts)
    .innerJoin(priceQueries, eq(priceQueries.id, alerts.queryId))
    .leftJoinLateral(latest, sql`true`)
    .where(and(eq(alerts.userId, userId), id ? eq(alerts.id, id) : undefined))
    .orderBy(desc(alerts.createdAt));
  return addNearby(db, rows.map(toAlert));
}

interface Row {
  alerts: typeof alerts.$inferSelect;
  price_queries: typeof priceQueries.$inferSelect;
  latest: typeof priceSnapshots.$inferSelect | null;
}

function toAlert({ alerts: alert, price_queries: query, latest }: Row): Alert {
  const checked = query.lastCheckedAt !== null && query.lastCheckedAt >= alert.createdAt;
  return {
    id: alert.id,
    origin: getAirport(query.origin),
    destination: getAirport(query.destination),
    departDate: query.departDate,
    returnDate: query.returnDate,
    adults: query.adults,
    directOnly: query.directOnly,
    withBag: query.withBag,
    targetPriceTotal: alert.targetPriceTotal,
    status: currentStatus(alert.status, query.departDate),
    createdAt: alert.createdAt.toISOString(),
    startPrice: alert.startPrice,
    latestFare: latest && toFare(latest),
    lastCheckedAt: checked ? query.lastCheckedAt!.toISOString() : null,
    lastStatus: checked ? query.lastStatus : null,
    flexibleDates: alert.flexibleDates,
    nearbyDates: null, // see addNearby
  };
}

/** The hourly job marks past alerts as expired, until it runs the date decides. */
const currentStatus = (stored: AlertStatus, departDate: string): AlertStatus =>
  departDate < todayInIstanbul() ? "expired" : stored;

export async function createAlert(db: Db, userId: string, input: AlertInput): Promise<Saved> {
  const error = inputError(input);
  if (error) return { error };
  return db.transaction(async (tx) => {
    const queryId = await findOrCreateQuery(tx, input);
    const { targetPriceTotal, flexibleDates } = input;
    const [alert] = await tx
      .insert(alerts)
      .values({ userId, queryId, targetPriceTotal, flexibleDates, createdAt: new Date() })
      .returning({ id: alerts.id });
    return { id: alert!.id, queryId };
  });
}

/** Applies the rules written at `alertUpdateSchema`. Returns null when the user has no such alert. */
export async function updateAlert(db: Db, userId: string, id: string, update: AlertUpdate): Promise<Saved | null> {
  return db.transaction(async (tx) => {
    const [alert] = await tx
      .select()
      .from(alerts)
      .where(and(eq(alerts.id, id), eq(alerts.userId, userId)))
      .for("update");
    if (!alert) return null;
    // Not joined above: after waiting for the lock, Postgres would still use the old query row and find nothing.
    const [query] = await tx.select().from(priceQueries).where(eq(priceQueries.id, alert.queryId));

    const { status, ...changes } = update;
    const { targetPriceTotal, flexibleDates } = alert;
    const { origin, destination, departDate, returnDate, adults, directOnly, withBag } = query!;
    const search = { origin, destination, departDate, returnDate, adults, directOnly, withBag };
    const current: AlertInput = { ...search, targetPriceTotal, flexibleDates };
    const next: AlertInput = { ...current, ...changes };

    const onlyPausing = status === "paused" && Object.keys(changes).length === 0;
    const error = onlyPausing ? null : inputError(next);
    if (error) return { error };

    const newSearch = SEARCH_FIELDS.some((field) => next[field] !== current[field]);
    const newTarget = next.targetPriceTotal !== current.targetPriceTotal;
    const queryId = newSearch ? await findOrCreateQuery(tx, next) : undefined;
    await tx
      .update(alerts)
      .set({
        targetPriceTotal: next.targetPriceTotal,
        flexibleDates: next.flexibleDates,
        status: status ?? (currentStatus(alert.status, departDate) === "expired" ? "active" : alert.status),
        ...(newSearch && { queryId, createdAt: new Date(), startPrice: null }),
        ...((newSearch || newTarget) && { referencePrice: null, referenceSetAt: null, lastTargetNotifiedAt: null }),
      })
      .where(eq(alerts.id, id));
    return { id, queryId };
  });
}

export async function deleteAlert(db: Db, userId: string, id: string): Promise<boolean> {
  const deleted = await db
    .delete(alerts)
    .where(and(eq(alerts.id, id), eq(alerts.userId, userId)))
    .returning({ id: alerts.id });
  return deleted.length > 0;
}

export async function findHistory(db: Db, userId: string, id: string): Promise<PricePoint[]> {
  const rows = await db
    .selectDistinctOn([priceSnapshots.observedAt], {
      observedAt: priceSnapshots.observedAt,
      totalPrice: priceSnapshots.totalPrice,
      source: priceSnapshots.source,
    })
    .from(alerts)
    .innerJoin(
      priceSnapshots,
      and(eq(priceSnapshots.queryId, alerts.queryId), gte(priceSnapshots.observedAt, alerts.createdAt)),
    )
    .where(and(eq(alerts.id, id), eq(alerts.userId, userId)))
    .orderBy(asc(priceSnapshots.observedAt), asc(priceSnapshots.totalPrice));
  return rows.map((row) => ({ ...row, observedAt: row.observedAt.toISOString() }));
}

export async function findSentNotifications(db: Db, userId: string, id: string): Promise<SentNotification[]> {
  const { type, priceTotal, previousPrice, source, sentAt, pushedAt } = notifications;
  const rows = await db
    .select({ type, priceTotal, previousPrice, source, sentAt, pushedAt })
    .from(alerts)
    .innerJoin(notifications, and(eq(notifications.alertId, alerts.id), gte(notifications.createdAt, alerts.createdAt)))
    .where(and(eq(alerts.id, id), eq(alerts.userId, userId), or(isNotNull(sentAt), isNotNull(pushedAt))))
    .orderBy(desc(notifications.createdAt));
  return rows.map(({ sentAt, pushedAt, ...row }) => ({
    ...row,
    sentAt: (pushedAt ?? sentAt)!.toISOString(), // the phone comes first, a mail can wait for the quota
    channels: [...(sentAt ? (["email"] as const) : []), ...(pushedAt ? (["push"] as const) : [])],
  }));
}

function inputError(input: AlertInput): InputError | null {
  if (!isKnownAirport(input.origin) || !isKnownAirport(input.destination)) return "unknown_airport";
  return alertInputError(input);
}

async function findOrCreateQuery(tx: Tx, input: AlertInput): Promise<string> {
  const { origin, destination, departDate, returnDate, adults, directOnly, withBag } = input;
  const { origin: o, destination: d, departDate: out, returnDate: back, directOnly: direct, withBag: bag, adults: people } = priceQueries;
  const [query] = await tx
    .insert(priceQueries)
    .values({ origin, destination, departDate, returnDate, adults, directOnly, withBag })
    // Changes nothing, but unlike "do nothing" it returns the id of the existing row.
    .onConflictDoUpdate({ target: [o, d, out, back, direct, bag, people], set: { origin } })
    .returning({ id: priceQueries.id });
  return query!.id;
}
