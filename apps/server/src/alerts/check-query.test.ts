import { randomUUID } from "node:crypto";
import { setTimeout } from "node:timers/promises";
import { asc, eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { alerts, notifications, priceQueries, priceSnapshots, user } from "../db/schema.ts";
import { ProviderBusyError } from "../providers/provider.ts";
import { createTestDatabase, describeWithDb, fakeProvider, inDays } from "../test-server.ts";
import { checkQuery } from "./check-query.ts";

describeWithDb("checkQuery", () => {
  let database: Awaited<ReturnType<typeof createTestDatabase>>;
  let queryId: string;
  let one: ReturnType<typeof fakeProvider>;
  let two: ReturnType<typeof fakeProvider>;

  beforeAll(async () => void (database = await createTestDatabase()));
  afterAll(() => database.drop());
  beforeEach(async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    [one, two] = [fakeProvider("one"), fakeProvider("two")];
    await database.db.delete(user);
    await database.db.delete(priceQueries);
    const [query] = await database.db
      .insert(priceQueries)
      .values({ origin: "IST", destination: "BER", departDate: inDays(60), returnDate: null, directOnly: false, adults: 2 })
      .returning();
    queryId = query!.id;
  });
  afterEach(() => vi.restoreAllMocks());

  const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000);
  const addAlert = async (values: Partial<typeof alerts.$inferInsert> = {}) => {
    const [owner] = await database.db
      .insert(user)
      .values({ name: "Ayşe", email: `${randomUUID()}@example.com` })
      .returning();
    const [alert] = await database.db
      .insert(alerts)
      .values({ userId: owner!.id, queryId, createdAt: hoursAgo(500), ...values })
      .returning();
    return alert!;
  };
  const watching = (price: number, hours: number) => ({ referencePrice: price, referenceSetAt: hoursAgo(hours), startPrice: price });
  /** One stored price an hour, from `from` hours ago until an hour ago. */
  const addHistory = (from: number, totalPrice: number) =>
    database.db.insert(priceSnapshots).values(
      Array.from({ length: from }, (_, i) => ({
        queryId,
        source: "one",
        totalPrice,
        currency: "TRY",
        flightNumbers: ["VF57"],
        transfers: 0,
        sourceRef: {},
        observedAt: hoursAgo(from - i),
      })),
    );
  const check = (providers = [one], busy?: Set<string>) =>
    checkQuery({ db: database.db, providers, minDropPercent: 2 }, queryId, busy);
  const reload = async (id: string) => (await database.db.select().from(alerts).where(eq(alerts.id, id)))[0]!;
  const sent = () => database.db.select().from(notifications).orderBy(asc(notifications.createdAt));
  const snapshots = async () =>
    (await database.db.select().from(priceSnapshots).orderBy(asc(priceSnapshots.observedAt))).map((row) => row.totalPrice);

  it("reports a drop that holds in a new session, with the link of that search", async () => {
    const alert = await addAlert(watching(10_000, 5));
    one.answers = [9680, 9700];
    expect(await check()).toEqual({ status: "ok", searches: 2, notifications: 1 });

    expect(one.closed).toBe(1);
    expect(one.searches).toHaveLength(2);
    expect(await sent()).toMatchObject([
      {
        alertId: alert.id,
        userId: alert.userId,
        type: "PRICE_DROP",
        priceTotal: 9700,
        previousPrice: 10_000,
        source: "one",
        bookingUrl: "https://one.example/book/2",
        status: "pending",
      },
    ]);
    const { referencePrice, referenceSetAt, lastTargetNotifiedAt } = await reload(alert.id);
    expect(referencePrice).toBe(9700);
    expect(referenceSetAt!.getTime()).toBeGreaterThan(Date.now() - 60_000);
    expect(lastTargetNotifiedAt).toBeNull();
    expect(await snapshots()).toEqual([9700]);
  });

  it("stays silent when the second search gives the old price", async () => {
    const alert = await addAlert(watching(10_000, 5));
    one.answers = [9680, 10_000];
    expect(await check()).toEqual({ status: "ok", searches: 2, notifications: 0 });
    expect(await sent()).toEqual([]);
    expect(await reload(alert.id)).toEqual(alert);
    expect(await snapshots()).toEqual([10_000]);
  });

  it("searches only once when nothing is to be reported", async () => {
    const alert = await addAlert(watching(10_000, 5));
    one.answers = [9900];
    expect(await check()).toEqual({ status: "ok", searches: 1, notifications: 0 });
    expect(one.searches).toHaveLength(1);
    expect(await reload(alert.id)).toEqual(alert);
  });

  // A first price stored without its verification would break the 24 and 72 hours, and lose the mail.
  it.each([
    ["an error", new Error("down"), "error"],
    ["no flights", null, "error"],
    ["service_busy", new ProviderBusyError("service_busy"), "busy"],
  ])("writes nothing after %s in the second search and reports once in the next run", async (_, second, status) => {
    const dropped = await addAlert(watching(10_000, 5));
    const raised = await addAlert(watching(9750, 80));
    const target = await addAlert({ ...watching(9900, 30), targetPriceTotal: 10_100, lastTargetNotifiedAt: hoursAgo(30) });
    await addHistory(75, 10_400);
    const before = [await reload(dropped.id), await reload(raised.id), await reload(target.id)];

    one.answers = [9600, second];
    expect(await check()).toEqual({ status, searches: 2, notifications: 0 });
    expect(await sent()).toEqual([]);
    expect([await reload(dropped.id), await reload(raised.id), await reload(target.id)]).toEqual(before);
    expect(await snapshots()).toHaveLength(75);

    one.answers = [9600];
    expect(await check()).toMatchObject({ status: "ok", notifications: 3 });
    expect(await check()).toMatchObject({ status: "ok", notifications: 0 });
    const byAlert = Object.fromEntries((await sent()).map((row) => [row.alertId, row]));
    expect(byAlert[dropped.id]).toMatchObject({ type: "PRICE_DROP", previousPrice: 10_000 });
    expect(byAlert[raised.id]).toMatchObject({ type: "PRICE_DROP", previousPrice: 10_400 }); // 72 hours
    expect(byAlert[target.id]).toMatchObject({ type: "TARGET_REACHED", previousPrice: 10_400 }); // 24 hours
  });

  it("reports a reached target in the first check and remembers when", async () => {
    const alert = await addAlert({ targetPriceTotal: 8000 });
    one.answers = [7900];
    expect(await check()).toMatchObject({ notifications: 1 });
    expect(await sent()).toMatchObject([{ type: "TARGET_REACHED", priceTotal: 7900, previousPrice: null }]);
    const saved = await reload(alert.id);
    expect(saved).toMatchObject({ startPrice: 7900, referencePrice: 7900 });
    expect(saved.lastTargetNotifiedAt).toEqual(saved.referenceSetAt);
  });

  it("sends the search page when there is no booking link", async () => {
    await addAlert(watching(10_000, 5));
    one.answers = [9000];
    one.linkError = new Error("no link");
    await check();
    expect(await sent()).toMatchObject([{ bookingUrl: "https://one.example/search" }]);
  });

  it("verifies only the cheapest provider and counts only that answer", async () => {
    await addAlert(watching(10_000, 5));
    one.answers = [9900];
    two.answers = [9000, 9100];
    await check([one, two]);
    expect([one.searches.length, two.searches.length]).toEqual([1, 2]);
    expect(await sent()).toMatchObject([{ source: "two", priceTotal: 9100 }]);
    expect(await snapshots()).toEqual([9100]);
  });

  it("takes the first price only when every provider answered", async () => {
    const alert = await addAlert();
    one.answers = [10_000];
    two.answers = [new Error("down")];
    expect(await check([one, two])).toMatchObject({ status: "ok" });
    expect(await reload(alert.id)).toMatchObject({ startPrice: null, referencePrice: null });
    two.answers = [9000];
    await check([one, two]);
    expect(await reload(alert.id)).toMatchObject({ startPrice: 9000, referencePrice: 9000 });
    expect(await sent()).toEqual([]);
  });

  it("does not notify paused alerts or alerts created during the search", async () => {
    const paused = await addAlert({ ...watching(10_000, 5), status: "paused" });
    const later = await addAlert({ ...watching(10_000, 5), createdAt: new Date(Date.now() + 60_000) });
    one.answers = [9000];
    expect(await check()).toEqual({ status: "ok", searches: 1, notifications: 0 });
    expect(await reload(paused.id)).toEqual(paused);
    expect(await reload(later.id)).toEqual(later);
  });

  it("decides with the alert as it is after the search", async () => {
    const alert = await addAlert(watching(10_000, 5));
    const edited = await addAlert({ targetPriceTotal: 5000 });
    one.answers = [9000];
    const search = one.findCheapest;
    one.findCheapest = async (query) => {
      if (one.searches.length === 1) {
        await database.db.update(alerts).set({ status: "paused" }).where(eq(alerts.id, alert.id));
        await database.db.update(alerts).set({ targetPriceTotal: 9500 }).where(eq(alerts.id, edited.id));
      }
      return search(query);
    };
    expect(await check()).toMatchObject({ searches: 2, notifications: 1 });
    expect(await sent()).toMatchObject([{ alertId: edited.id, type: "TARGET_REACHED" }]);
  });

  it("leaves a target that was edited during the second search to the next check", async () => {
    await addAlert(watching(10_000, 5));
    const edited = await addAlert({ targetPriceTotal: 5000 });
    one.answers = [9000, 10_000]; // not confirmed, so there is no booking link
    const search = one.findCheapest;
    one.findCheapest = async (query) => {
      if (one.searches.length === 1) {
        await database.db.update(alerts).set({ targetPriceTotal: 10_500 }).where(eq(alerts.id, edited.id));
      }
      return search(query);
    };
    expect(await check()).toMatchObject({ searches: 2, notifications: 0 });
    expect(await reload(edited.id)).toMatchObject({ referencePrice: null });
    expect(await check()).toMatchObject({ searches: 2, notifications: 1 });
    expect(await sent()).toMatchObject([{ alertId: edited.id, type: "TARGET_REACHED" }]);
  });

  it("waits for another check that is just recording the same drop", async () => {
    await addAlert(watching(10_000, 5));
    one.answers = [9000];
    let other: Promise<void> | undefined;
    const link = one.getBookingUrl;
    one.getBookingUrl = async (fare) => {
      await new Promise<void>((locked) => {
        other = database.db.transaction(async (tx) => {
          await tx.update(alerts).set({ referencePrice: 9000, referenceSetAt: new Date() });
          locked();
          await setTimeout(150);
        });
      });
      return link(fare);
    };
    expect(await check()).toMatchObject({ searches: 2, notifications: 0 });
    await other;
  });

  it("asks a second time before it believes that there are no flights", async () => {
    one.answers = [null, 9000];
    expect(await check()).toMatchObject({ status: "ok", searches: 2 });
    one.answers = [null];
    expect(await check()).toMatchObject({ status: "no_flights", searches: 2 });
    expect(await check()).toMatchObject({ status: "no_flights", searches: 1 });
    // One price is enough, however often another provider has none.
    two.answers = [9000];
    expect(await check([one, two])).toMatchObject({ status: "ok", searches: 1 });
    expect(await check([one, two])).toMatchObject({ status: "ok", searches: 1 });
  });

  it("takes no first price when the verified one is higher than that of another provider", async () => {
    await addAlert(watching(10_000, 5));
    const alert = await addAlert();
    one.answers = [9900];
    two.answers = [9000, 10_200];
    expect(await check([one, two])).toMatchObject({ searches: 2, notifications: 0 });
    expect(await reload(alert.id)).toMatchObject({ startPrice: null, referencePrice: null });
  });

  it("reports once when two checks run at the same time", async () => {
    const drop = await addAlert(watching(10_000, 5));
    const target = await addAlert({ targetPriceTotal: 9500 });
    one.answers = [9000];
    const search = one.findCheapest;
    one.findCheapest = async (query) => {
      const fare = await search(query);
      const round = Math.ceil(one.searches.length / 2);
      await vi.waitFor(() => expect(one.searches.length).toBeGreaterThanOrEqual(2 * round)); // for the other check
      return fare;
    };
    const results = await Promise.all([check(), check()]);
    expect(results.map((result) => result.searches)).toEqual([2, 2]);
    expect((await sent()).map((row) => row.alertId).sort()).toEqual([drop.id, target.id].sort());
  });

  it("leaves a busy provider alone", async () => {
    const busy = new Set<string>();
    one.answers = [new ProviderBusyError("service_busy")];
    two.answers = [9000];
    expect(await check([one, two], busy)).toMatchObject({ status: "ok" });
    expect(await check([one], busy)).toMatchObject({ status: "busy" });
    expect([...busy]).toEqual(["one"]);
    expect(one.searches).toHaveLength(1);
  });

  it("notes that a provider is busy also when the booking link fails for it", async () => {
    await addAlert(watching(10_000, 5));
    const busy = new Set<string>();
    one.answers = [9000];
    one.linkError = new ProviderBusyError("service_busy");
    expect(await check([one], busy)).toMatchObject({ status: "ok", notifications: 1 });
    expect([...busy]).toEqual(["one"]);
  });
});
