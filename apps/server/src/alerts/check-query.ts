import type { QueryStatus } from "@flight-radar/shared";
import { and, asc, eq, gte, isNull, lt, lte, min, or } from "drizzle-orm";
import type { Db } from "../db/client.ts";
import { alerts, notifications, priceQueries, priceSnapshots } from "../db/schema.ts";
import { type Fare, type FlightPriceProvider, ProviderBusyError } from "../providers/provider.ts";
import { decide, type Decision, type PriceAt, RAISE_AFTER_MS } from "./price-rules.ts";

export interface CheckOptions {
  db: Db;
  providers: FlightPriceProvider[];
  minDropPercent: number;
}

export interface CheckResult {
  status: QueryStatus;
  /** How often the providers were asked: 1, and one more for each answer that needed a second look. */
  searches: number;
  notifications: number;
}

type AlertRow = typeof alerts.$inferSelect;
type Confirmed = { fare: Fare; bookingUrl: string };

// The period of the rules and a day before it, to know the price it began with.
const HISTORY_MS = RAISE_AFTER_MS + 24 * 60 * 60 * 1000;

/**
 * Section 5 of the plan, steps 5 to 8, for one search: asks the providers, searches again before
 * any notification, and records everything in one transaction. Providers that are busy are added to
 * `busy` and not asked again.
 */
export async function checkQuery(options: CheckOptions, queryId: string, busy = new Set<string>()): Promise<CheckResult> {
  const { db, providers, minDropPercent } = options;
  const [query] = await db.select().from(priceQueries).where(eq(priceQueries.id, queryId));
  if (!query) throw new Error("Unknown search");

  // Taken before the search: alerts created while it runs wait for their own.
  const observedAt = new Date();
  const ask = async <T>(provider: FlightPriceProvider, request: () => Promise<T>): Promise<T | undefined> => {
    if (busy.has(provider.name)) return undefined;
    try {
      return await request();
    } catch (error) {
      if (error instanceof ProviderBusyError) busy.add(provider.name);
      console.error(`${provider.name} request failed: ${String(error)}`);
      return undefined;
    }
  };

  const askAll = () => Promise.all(providers.map((provider) => ask(provider, () => provider.findCheapest(query))));

  let answers = await askAll();
  let searches = 1;
  // A failed search can also look like "no flights" (docs/fiyat-kaynagi.md), so one such answer is not enough.
  if (query.lastStatus !== "no_flights" && answers.includes(null) && !answers.some(Boolean)) {
    searches++;
    answers = await askAll();
  }
  const allAnswered = answers.every((answer) => answer !== undefined);
  let fares = answers.filter((answer) => answer != null);
  // The first price waits until no provider can have a lower one, which would later look like a drop.
  let complete = allAnswered;
  const failure = (): QueryStatus => (providers.some(({ name }) => busy.has(name)) ? "busy" : "error");
  let status: QueryStatus = fares.length > 0 ? "ok" : allAnswered ? "no_flights" : failure();

  const history = await loadHistory(db, queryId, observedAt);
  const decideFor = (alert: AlertRow, price: number): Decision =>
    decide({
      target: alert.targetPriceTotal,
      reference: alert.referencePrice === null ? null : { price: alert.referencePrice, at: alert.referenceSetAt! },
      price,
      history: history.filter(({ at }) => at >= alert.createdAt),
      now: observedAt,
      minDropPercent,
    });
  const watching = and(eq(alerts.queryId, queryId), lte(alerts.createdAt, observedAt));

  let confirmed: Confirmed | undefined;
  if (fares.length > 0) {
    const cheapest = cheapestOf(fares);
    const rows = await db.select().from(alerts).where(and(watching, eq(alerts.status, "active")));
    const notifies = (price: number) => rows.some((alert) => decideFor(alert, price).notify);
    if (notifies(cheapest.totalPrice)) {
      // A price can move 3% for a single answer, so it has to hold in a new session. Only that answer counts:
      // without one nothing is recorded, or the next run would find the drop already in the history.
      searches++;
      const provider = providers.find(({ name }) => name === cheapest.source)!;
      const fare = await ask(provider, async () => {
        await provider.close();
        return provider.findCheapest(query);
      });
      if (fare) {
        complete &&= fares.every((other) => other === cheapest || other.totalPrice >= fare.totalPrice);
        if (notifies(fare.totalPrice)) {
          // A link that fails must not cost the notification.
          const link = await ask(provider, () => provider.getBookingUrl(fare));
          confirmed = { fare, bookingUrl: link ?? fare.sourceRef.searchUrl };
        }
      } else status = failure();
      fares = fare ? [fare] : [];
    }
  }

  const sent = await db.transaction(async (tx) => {
    let count = 0;
    if (fares.length > 0) {
      const price = cheapestOf(fares).totalPrice;
      await tx.insert(priceSnapshots).values(fares.map((fare) => ({ ...fare, queryId, observedAt })));

      // Read again and locked: an edit or another check may have changed them during the search.
      for (const alert of await tx.select().from(alerts).where(watching).orderBy(asc(alerts.id)).for("update")) {
        const change: Partial<AlertRow> = {};
        if (alert.startPrice === null && complete) change.startPrice = price;

        const { notify, reference } = decideFor(alert, price);
        // Without a confirmation the alert changed meanwhile, and the next check decides.
        const decided = notify ? confirmed : alert.referencePrice !== null || complete;
        if (alert.status === "active" && decided) {
          change.referencePrice = reference?.price ?? null;
          change.referenceSetAt = reference?.at ?? null;
        }
        if (alert.status === "active" && notify && confirmed) {
          count++;
          if (notify.type === "TARGET_REACHED") change.lastTargetNotifiedAt = observedAt;
          await tx.insert(notifications).values({
            alertId: alert.id,
            userId: alert.userId,
            ...notify,
            priceTotal: price,
            source: confirmed.fare.source,
            bookingUrl: confirmed.bookingUrl,
            dedupeKey: `${alert.id}:${observedAt.toISOString()}`,
            createdAt: observedAt,
          });
        }
        if (Object.keys(change).length > 0) await tx.update(alerts).set(change).where(eq(alerts.id, alert.id));
      }
    }
    // Two checks can overlap, the later one wins.
    const notNewer = or(isNull(priceQueries.lastCheckedAt), lte(priceQueries.lastCheckedAt, observedAt));
    await tx
      .update(priceQueries)
      .set({ lastCheckedAt: observedAt, lastStatus: status })
      .where(and(eq(priceQueries.id, queryId), notNewer));
    return count;
  });
  return { status, searches, notifications: sent };
}

const cheapestOf = (fares: Fare[]): Fare => fares.reduce((a, b) => (b.totalPrice < a.totalPrice ? b : a));

/** The cheapest price of each earlier check. */
async function loadHistory(db: Db, queryId: string, now: Date): Promise<PriceAt[]> {
  const { observedAt, totalPrice } = priceSnapshots;
  const since = new Date(now.getTime() - HISTORY_MS);
  const rows = await db
    .select({ at: observedAt, price: min(totalPrice).mapWith(totalPrice) })
    .from(priceSnapshots)
    .where(and(eq(priceSnapshots.queryId, queryId), gte(observedAt, since), lt(observedAt, now)))
    .groupBy(observedAt)
    .orderBy(asc(observedAt));
  return rows.map(({ at, price }) => ({ at, price: price! }));
}
