import type { Alert } from "@flight-radar/shared";
import { asc, eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { alerts, priceQueries, priceSnapshots, user } from "../db/schema.ts";
import { createTestDatabase, describeWithDb, inDays, testLeg } from "../test-server.ts";
import { findAlerts } from "./alerts.ts";
import { findDueNearby } from "./nearby.ts";

describeWithDb("flexible dates", () => {
  let database: Awaited<ReturnType<typeof createTestDatabase>>;
  let userId: string;

  beforeAll(async () => {
    database = await createTestDatabase();
    const [owner] = await database.db.insert(user).values({ name: "Ayşe", email: "ayse@example.com" }).returning();
    userId = owner!.id;
  });
  afterAll(() => database.drop());
  beforeEach(async () => {
    await database.db.delete(alerts);
    await database.db.delete(priceQueries);
  });

  type Search = typeof priceQueries.$inferInsert;
  const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000);
  const checked = (minutes = 10, lastStatus: Search["lastStatus"] = "ok") => ({ lastCheckedAt: minutesAgo(minutes), lastStatus });
  const addSearch = async (search: Partial<Search> = {}) => {
    const [query] = await database.db
      .insert(priceQueries)
      .values({ origin: "IST", destination: "BER", departDate: inDays(60), returnDate: null, directOnly: false, adults: 1, ...search })
      .returning();
    return query!.id;
  };
  const addAlert = async (queryId: string, values: Partial<typeof alerts.$inferInsert> = {}) => {
    const [alert] = await database.db
      .insert(alerts)
      .values({ userId, queryId, flexibleDates: true, createdAt: minutesAgo(3000), ...values })
      .returning();
    return alert!.id;
  };
  const addPrice = (queryId: string, totalPrice: number, minutes = 10) =>
    database.db.insert(priceSnapshots).values({
      queryId,
      source: "one",
      totalPrice,
      currency: "TRY",
      airline: "AJet",
      flightNumbers: ["VF57"],
      legs: [testLeg],
      transfers: 0,
      sourceRef: { searchUrl: "https://one.example/search", secretId: 1 },
      observedAt: minutesAgo(minutes),
    });
  /** The search of the other days, "3" is three days later. */
  const setNearby = async (days: Record<number, Partial<Search> & { price?: number }>) => {
    for (const [day, { price, ...values }] of Object.entries(days)) {
      const [query] = await database.db
        .update(priceQueries)
        .set({ ...checked(), ...values })
        .where(eq(priceQueries.departDate, inDays(60 + Number(day))))
        .returning();
      if (price) await addPrice(query!.id, price, 10);
    }
  };
  const everyDay = <T>(value: T) => ({ [-3]: value, [-2]: value, [-1]: value, 1: value, 2: value, 3: value });
  const due = async (limit = 300, alertId?: string) => {
    const ids = await findDueNearby(database.db, limit, alertId);
    const rows = await database.db.select().from(priceQueries).orderBy(asc(priceQueries.departDate));
    return rows.filter(({ id }) => ids.includes(id));
  };
  const load = async (id: string): Promise<Alert> => (await findAlerts(database.db, userId, id))[0]!;

  it("looks at three days before and after, with a stay of the same length", async () => {
    await addAlert(await addSearch({ returnDate: inDays(67), directOnly: true, withBag: true, adults: 2 }));
    const rows = await due();
    expect(rows.map(({ departDate, returnDate }) => [departDate, returnDate])).toEqual(
      [-3, -2, -1, 1, 2, 3].map((days) => [inDays(60 + days), inDays(67 + days)]),
    );
    for (const row of rows) expect(row).toMatchObject({ origin: "IST", destination: "BER", directOnly: true, withBag: true, adults: 2 });

    await due();
    expect(await database.db.$count(priceQueries)).toBe(7);
  });

  it("leaves out days that are over, one-way alerts have no return", async () => {
    await addAlert(await addSearch({ departDate: inDays(1) }));
    expect((await due()).map(({ departDate, returnDate }) => [departDate, returnDate])).toEqual(
      [0, 2, 3, 4].map((days) => [inDays(days), null]),
    );
  });

  it("only looks around active alerts that want it", async () => {
    await addAlert(await addSearch(), { flexibleDates: false });
    await addAlert(await addSearch({ destination: "AMS" }), { status: "paused" });
    const id = await addAlert(await addSearch({ destination: "FRA" }));
    const other = await addAlert(await addSearch({ destination: "MUC" }));
    expect(new Set((await due()).map(({ destination }) => destination))).toEqual(new Set(["FRA", "MUC"]));
    expect(new Set((await due(300, id)).map(({ destination }) => destination))).toEqual(new Set(["FRA"]));
    expect(await due(300, other)).toHaveLength(6);
    expect(await due(4)).toHaveLength(4);
  });

  it("looks again after six hours, and after an hour when it failed", async () => {
    await addAlert(await addSearch());
    await due();
    await setNearby({
      [-3]: checked(320),
      [-2]: checked(340),
      [-1]: checked(40, "error"),
      1: checked(55, "error"),
      2: checked(55, "busy"),
      3: checked(55, "no_flights"),
    });
    expect((await due()).map(({ departDate }) => departDate)).toEqual([-2, 1, 2].map((days) => inDays(60 + days)));
  });

  it("leaves a day with an active alert of its own to the hourly check", async () => {
    await addAlert(await addSearch());
    await addAlert(await addSearch({ departDate: inDays(61) }), { flexibleDates: false });
    await addAlert(await addSearch({ departDate: inDays(62) }), { flexibleDates: false, status: "paused" });
    expect((await due()).map(({ departDate }) => departDate)).toEqual([-3, -2, -1, 2, 3].map((days) => inDays(60 + days)));
  });

  it("creates the searches of neighbouring alerts at the same time", async () => {
    const ids = [];
    for (let day = 60; day < 68; day++) ids.push(await addAlert(await addSearch({ departDate: inDays(day) })));
    await Promise.all(ids.map((id) => findDueNearby(database.db, 6, id)));
    expect(await database.db.$count(priceQueries)).toBe(14);
  });

  it("gives the price of every day around the trip, in the order of the calendar", async () => {
    const queryId = await addSearch(checked());
    await addPrice(queryId, 5000);
    const id = await addAlert(queryId);
    await due();
    await setNearby({ [-3]: { price: 4900 }, [-2]: { price: 5000 }, [-1]: { price: 4000 }, 1: { price: 6000 }, 2: { price: 4500 }, 3: { price: 9000 } });
    // Same route on other terms, and a day that is too far away.
    for (const other of [{ adults: 2 }, { directOnly: true }, { withBag: true }, { origin: "SAW" }, { returnDate: inDays(66) }, { departDate: inDays(64) }]) {
      await addPrice(await addSearch({ departDate: inDays(61), ...checked(), ...other }), 100);
    }

    const { nearbyDates } = await load(id);
    expect(nearbyDates?.map(({ departDate, fare }) => [departDate, fare?.totalPrice])).toEqual([
      [inDays(57), 4900],
      [inDays(58), 5000],
      [inDays(59), 4000],
      [inDays(61), 6000],
      [inDays(62), 4500],
      [inDays(63), 9000],
    ]);
    expect(nearbyDates?.[2]).toEqual({
      departDate: inDays(59),
      returnDate: null,
      status: "found",
      fare: {
        totalPrice: 4000,
        source: "one",
        airline: "AJet",
        flightNumbers: ["VF57"],
        legs: [testLeg],
        transfers: 0,
        observedAt: expect.any(String),
        url: "https://one.example/search",
      },
    });
  });

  it("moves the return too, and leaves out days that are over", async () => {
    const id = await addAlert(await addSearch({ departDate: inDays(1), returnDate: inDays(8) }));
    expect((await load(id)).nearbyDates?.map(({ departDate, returnDate }) => [departDate, returnDate])).toEqual(
      [0, 2, 3, 4].map((days) => [inDays(days), inDays(days + 7)]),
    );
  });

  it("says why a day has no price", async () => {
    const id = await addAlert(await addSearch());
    const statuses = async () => (await load(id)).nearbyDates?.map(({ status }) => status);
    expect(await statuses()).toEqual(Array(6).fill("searching")); // no searches yet
    await due();
    expect(await statuses()).toEqual(Array(6).fill("searching"));

    await setNearby({
      [-3]: { ...checked(10, "error"), price: 4000 }, // the price from before still counts
      [-2]: checked(10, "error"),
      [-1]: checked(10, "busy"),
      1: { ...checked(10, "no_flights"), price: 4000 }, // the price from before is gone
      2: checked(25 * 60),
      3: { price: 4000 },
    });
    expect(await statuses()).toEqual(["found", "failed", "failed", "no_flights", "searching", "found"]);
    for (const { status, fare } of (await load(id)).nearbyDates!) expect(fare !== null).toBe(status === "found");

    await database.db.update(alerts).set({ flexibleDates: false });
    expect((await load(id)).nearbyDates).toBeNull();
  });

  it("uses the last price of a day, not one that is older than a day", async () => {
    const id = await addAlert(await addSearch());
    await due();
    await setNearby({ ...everyDay({}), 1: { price: 4800 } });
    const day = async (days: number) =>
      (await database.db.select().from(priceQueries).where(eq(priceQueries.departDate, inDays(60 + days))))[0]!.id;
    await addPrice(await day(1), 3000, 60);
    await addPrice(await day(3), 2000, 25 * 60);
    expect((await load(id)).nearbyDates?.map(({ fare }) => fare?.totalPrice)).toEqual([
      undefined, undefined, undefined, 4800, undefined, undefined,
    ]);
  });
});
