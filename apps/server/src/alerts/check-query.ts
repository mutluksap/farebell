import type { QueryStatus } from "@flight-radar/shared";
import { and, eq, isNull, lte, or } from "drizzle-orm";
import type { Db } from "../db/client.ts";
import { alerts, priceQueries, priceSnapshots } from "../db/schema.ts";
import { describeError } from "../log.ts";
import type { FlightPriceProvider } from "../providers/provider.ts";

/** Asks every provider for one search and records what they answer. */
export async function checkQuery(db: Db, providers: FlightPriceProvider[], queryId: string): Promise<void> {
  const [query] = await db.select().from(priceQueries).where(eq(priceQueries.id, queryId));
  if (!query) return;

  // Taken before the search: alerts created while it runs wait for their own.
  const observedAt = new Date();
  const answers = await Promise.allSettled(providers.map((provider) => provider.findCheapest(query)));
  const fares = answers.flatMap((answer, index) => {
    const source = providers[index]!.name;
    if (answer.status === "rejected") console.error(`${source} search failed: ${describeError(answer.reason)}`);
    return answer.status === "fulfilled" && answer.value ? [{ ...answer.value, source }] : [];
  });
  const allAnswered = answers.every((answer) => answer.status === "fulfilled");
  const status: QueryStatus = fares.length > 0 ? "ok" : allAnswered ? "no_flights" : "error";

  await db.transaction(async (tx) => {
    if (fares.length > 0) {
      await tx.insert(priceSnapshots).values(fares.map((fare) => ({ ...fare, queryId, observedAt })));
    }
    // Without the slower but cheaper provider, a start price would later look like a drop.
    if (fares.length > 0 && allAnswered) {
      await tx
        .update(alerts)
        .set({ startPrice: Math.min(...fares.map((fare) => fare.totalPrice)) })
        .where(and(eq(alerts.queryId, queryId), isNull(alerts.startPrice), lte(alerts.createdAt, observedAt)));
    }
    // Two checks can overlap, the later one wins.
    const notNewer = or(isNull(priceQueries.lastCheckedAt), lte(priceQueries.lastCheckedAt, observedAt));
    await tx
      .update(priceQueries)
      .set({ lastCheckedAt: observedAt, lastStatus: status })
      .where(and(eq(priceQueries.id, queryId), notNewer));
  });
}
