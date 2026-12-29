import { asc, eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { alerts, priceQueries, user } from "../db/schema.ts";
import { ProviderBusyError } from "../providers/provider.ts";
import { createTestDatabase, describeWithDb, fakeProvider, inDays } from "../test-server.ts";
import { checkPrices } from "./check-prices.ts";

describeWithDb("checkPrices", () => {
  let database: Awaited<ReturnType<typeof createTestDatabase>>;
  let userId: string;
  let one: ReturnType<typeof fakeProvider>;

  beforeAll(async () => {
    database = await createTestDatabase();
    const [owner] = await database.db.insert(user).values({ name: "Ayşe", email: "ayse@example.com" }).returning();
    userId = owner!.id;
  });
  afterAll(() => database.drop());
  beforeEach(async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    one = fakeProvider("one", [5000]);
    await database.db.delete(alerts);
    await database.db.delete(priceQueries);
  });
  afterEach(() => vi.restoreAllMocks());

  /** A search with one alert for each of the given changes. */
  const addSearch = async (
    destination: string,
    search: Partial<typeof priceQueries.$inferInsert> = {},
    ...changes: Partial<typeof alerts.$inferInsert>[]
  ) => {
    const [query] = await database.db
      .insert(priceQueries)
      .values({ origin: "IST", destination, departDate: inDays(60), directOnly: false, adults: 1, ...search })
      .returning();
    for (const change of changes.length ? changes : [{}]) {
      await database.db.insert(alerts).values({ userId, queryId: query!.id, createdAt: new Date(Date.now() - 1000), ...change });
    }
    return query!.id;
  };
  const options = () => ({ db: database.db, pool: database.pool, providers: [one], maxQueries: 300, minDropPercent: 2 });
  const run = (providers = [one], maxQueries = 300) => checkPrices({ ...options(), providers, maxQueries });
  const searched = () => one.searches.map((query) => query.destination);
  const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000);

  it("searches once for all alerts of a search, the longest unchecked first", async () => {
    await addSearch("BER", { lastCheckedAt: minutesAgo(60) }, {}, {}, {});
    await addSearch("AMS", { lastCheckedAt: minutesAgo(120) });
    await addSearch("FRA");
    expect(await run()).toEqual({
      queries: 3,
      nearby: 0,
      searches: 3,
      ok: 3,
      noFlights: 0,
      errors: 0,
      busy: 0,
      notifications: 0,
      stopped: [],
    });
    expect(searched()).toEqual(["FRA", "AMS", "BER"]);
    expect(one.closed).toBe(1);
  });

  it("expires past alerts and leaves paused ones alone", async () => {
    await addSearch("BER", { departDate: inDays(-1) }, { status: "active" }, { status: "paused" });
    await addSearch("AMS", { departDate: inDays(0) });
    await addSearch("FRA", {}, { status: "paused" });
    await run();
    expect(searched()).toEqual(["AMS"]);
    const rows = await database.db
      .select({ destination: priceQueries.destination, status: alerts.status })
      .from(alerts)
      .innerJoin(priceQueries, eq(alerts.queryId, priceQueries.id))
      .orderBy(asc(priceQueries.destination));
    expect(rows.map((row) => `${row.destination} ${row.status}`)).toEqual([
      "AMS active",
      "BER expired",
      "BER expired",
      "FRA paused",
    ]);
  });

  it("counts second searches in the limit but always finishes a started search", async () => {
    await addSearch("BER", { lastCheckedAt: minutesAgo(9) }, { targetPriceTotal: 6000 });
    await addSearch("AMS", { lastCheckedAt: minutesAgo(8) }, { targetPriceTotal: 6000 });
    await addSearch("FRA", { lastCheckedAt: minutesAgo(7) });
    expect(await run([one], 3)).toMatchObject({ queries: 2, searches: 4, notifications: 2 });
    expect(searched()).toEqual(["BER", "BER", "AMS", "AMS"]);
  });

  it("looks at the days around flexible alerts last, with what is left of the limit", async () => {
    await addSearch("BER", { lastCheckedAt: minutesAgo(9) }, { flexibleDates: true, targetPriceTotal: 6000 });
    await addSearch("AMS", { lastCheckedAt: minutesAgo(8) });
    expect(await run([one], 5)).toMatchObject({ queries: 4, nearby: 2, searches: 5, notifications: 1 });
    expect(searched()).toEqual(["BER", "BER", "AMS", "BER", "BER"]);

    one.searches = [];
    expect(await run()).toMatchObject({ queries: 6, nearby: 4, notifications: 0 });
    expect(await run()).toMatchObject({ queries: 2, nearby: 0 });
  });

  it("goes on after a failed search", async () => {
    await addSearch("BER", { lastCheckedAt: minutesAgo(9) });
    await addSearch("AMS", { lastCheckedAt: minutesAgo(8) });
    one.answers = [new Error("down"), 5000];
    expect(await run()).toMatchObject({ queries: 2, ok: 1, errors: 1 });
  });

  it("stops a busy provider for the rest of the run, and the run when none is left", async () => {
    for (const code of ["BER", "AMS", "FRA"]) await addSearch(code);
    one.answers = [new ProviderBusyError("service_busy")];
    const two = fakeProvider("two", [5000]);
    expect(await run([one, two])).toMatchObject({ queries: 3, ok: 3, stopped: ["one"] });
    expect([one.searches.length, two.searches.length]).toEqual([1, 3]);

    one.searches = [];
    expect(await run()).toMatchObject({ queries: 1, busy: 1, stopped: ["one"] });
    expect(one.searches).toHaveLength(1);
  });

  it("begins the next run where the busy one ended", async () => {
    await addSearch("BER", { lastCheckedAt: minutesAgo(9) });
    await addSearch("AMS", { lastCheckedAt: minutesAgo(8) });
    await addSearch("FRA", { lastCheckedAt: minutesAgo(7) });
    one.answers = [5000, new ProviderBusyError("service_busy"), 5000];
    await run();
    await run();
    expect(searched()).toEqual(["BER", "AMS", "FRA", "BER", "AMS"]);
  });

  it("starts no search after its time is over", async () => {
    await addSearch("BER");
    expect(await checkPrices({ ...options(), maxMinutes: 0 })).toMatchObject({ queries: 0 });
  });

  it("does not run twice at the same time", async () => {
    await addSearch("BER");
    let release = () => {};
    const search = one.findCheapest;
    const searching = new Promise<void>((started) => {
      one.findCheapest = async (query) => {
        started();
        await new Promise<void>((resolve) => (release = resolve));
        return search(query);
      };
    });
    const first = run();
    await searching;
    expect(await run([fakeProvider("two", [5000])])).toBeNull();
    release();
    expect(await first).toMatchObject({ queries: 1, ok: 1 });
    one.findCheapest = search;
    expect(await run()).toMatchObject({ queries: 1 });
  });
});
