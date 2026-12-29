import { fileURLToPath } from "node:url";
import { todayInIstanbul } from "@flight-radar/shared";
import { and, asc, eq, exists, inArray, lt, ne, sql } from "drizzle-orm";
import type pg from "pg";
import { type CheckOptions, checkQuery } from "../alerts/check-query.ts";
import { findDueNearby } from "../alerts/nearby.ts";
import { takeLock } from "../db/advisory-lock.ts";
import { createDb } from "../db/client.ts";
import { alerts, priceQueries } from "../db/schema.ts";
import { loadJobEnv } from "../env.ts";
import { describeError } from "../log.ts";
import { createEmailSender } from "../notifications/email.ts";
import { createPushSender } from "../notifications/push.ts";
import { sendPending } from "../notifications/send-pending.ts";
import { sendPushes } from "../notifications/send-pushes.ts";
import { createProviders } from "../providers/create-providers.ts";

export interface RunSummary {
  queries: number;
  nearby: number; // how many of them were for flexible dates
  searches: number; // for each provider, second looks included
  ok: number;
  noFlights: number;
  errors: number;
  busy: number;
  notifications: number;
  stopped: string[]; // providers that answered service_busy
}

interface RunOptions extends CheckOptions {
  pool: pg.Pool;
  maxQueries: number;
  maxMinutes?: number;
}

/** Section 5 of the plan. Returns null when another run is still going. */
export async function checkPrices({ pool, maxQueries, maxMinutes = 50, ...options }: RunOptions): Promise<RunSummary | null> {
  const unlock = await takeLock(pool, "check-prices", false);
  if (!unlock) return null;
  try {
    return await run(options, maxQueries, Date.now() + maxMinutes * 60_000);
  } finally {
    await Promise.all(options.providers.map((provider) => provider.close()));
    await unlock();
  }
}

async function run(options: CheckOptions, maxQueries: number, endAt: number): Promise<RunSummary> {
  const { db, providers } = options;
  const past = db.select({ id: priceQueries.id }).from(priceQueries).where(lt(priceQueries.departDate, todayInIstanbul()));
  await db
    .update(alerts)
    .set({ status: "expired" })
    .where(and(ne(alerts.status, "expired"), inArray(alerts.queryId, past)));

  const activeAlerts = db
    .select({ one: sql`1` })
    .from(alerts)
    .where(and(eq(alerts.queryId, priceQueries.id), eq(alerts.status, "active")));
  const watched = await db
    .select({ id: priceQueries.id })
    .from(priceQueries)
    .where(exists(activeAlerts))
    .orderBy(sql`${priceQueries.lastCheckedAt} asc nulls first`, asc(priceQueries.id))
    .limit(maxQueries);

  const summary: RunSummary = { queries: 0, nearby: 0, searches: 0, ok: 0, noFlights: 0, errors: 0, busy: 0, notifications: 0, stopped: [] };
  const counters = { ok: "ok", no_flights: "noFlights", error: "errors", busy: "busy" } as const;
  const busy = new Set<string>();
  const checkAll = async (ids: string[]) => {
    for (const id of ids) {
      if (summary.searches >= maxQueries || Date.now() >= endAt || busy.size === providers.length) break;
      summary.queries++;
      try {
        const result = await checkQuery(options, id, busy);
        summary[counters[result.status]]++;
        summary.searches += result.searches;
        summary.notifications += result.notifications;
      } catch (error) {
        summary.searches++;
        summary.errors++;
        console.error(`Price check failed: ${describeError(error)}`);
      }
    }
  };

  await checkAll(watched.map(({ id }) => id));
  const before = summary.queries;
  await checkAll(await findDueNearby(db, maxQueries)); // with what is left of the limit
  summary.nearby = summary.queries - before;
  return { ...summary, stopped: [...busy] };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const started = Date.now();
  let failed = false;
  // Railway skips the next runs while this process lives, so it must end even when something hangs.
  setTimeout(() => {
    console.error("Price run took too long");
    process.exit(1);
  }, 58 * 60_000);
  try {
    const env = loadJobEnv();
    const { pool, db } = createDb(env.DATABASE_URL);
    const summary = await checkPrices({
      db,
      pool,
      providers: createProviders(env, pool),
      maxQueries: env.MAX_QUERIES_PER_RUN,
      minDropPercent: env.MIN_DROP_PERCENT,
    });
    // One that fails must not stop the other, and the summary still tells how the price checks went.
    const attempt = async <T>(what: string, send: () => Promise<T>): Promise<T | null> => {
      try {
        return summary && (await send());
      } catch (error) {
        failed = true;
        console.error(`Sending ${what} failed: ${describeError(error)}`);
        return null;
      }
    };
    const [pushes, emails] = await Promise.all([
      attempt("push messages", () => sendPushes({ db, pool, sendPush: createPushSender(env) })),
      attempt("emails", () => sendPending({ db, pool, env, sendEmail: createEmailSender(env) })),
    ]);
    await pool.end();
    const seconds = Math.round((Date.now() - started) / 1000);
    const result = summary ? { message: "Prices checked", ...summary, pushes, emails, seconds } : { message: "Another run is still going" };
    console.log(JSON.stringify(result));
  } catch (error) {
    failed = true;
    console.error(`Price run failed: ${describeError(error)}`);
  }
  process.exit(failed ? 1 : 0);
}
