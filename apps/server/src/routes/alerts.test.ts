import type { Alert, AlertInput } from "@flight-radar/shared";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { checkQuery } from "../alerts/check-query.ts";
import { alerts, priceQueries } from "../db/schema.ts";
import type { Fare, FlightPriceProvider } from "../providers/provider.ts";
import { alertInput, describeWithDb, inDays, startTestServer, testLeg, type TestServer } from "../test-server.ts";

describeWithDb("/api/alerts", () => {
  let server: TestServer;
  let ayse: ReturnType<TestServer["browser"]>;
  let bora: ReturnType<TestServer["browser"]>;

  // What each provider answers next: a price, null for no flights or an error.
  const answers: Record<string, number | null | Error> = {};
  const provider = (name: string): FlightPriceProvider => ({
    name,
    findCheapest: async (): Promise<Fare | null> => {
      const answer = answers[name]!;
      if (answer instanceof Error) throw answer;
      if (answer === null) return null;
      const sourceRef = { searchUrl: `https://${name}.example/search`, secretId: 1 };
      const flight = { airline: "AJet", flightNumbers: ["VF57"], legs: [testLeg], transfers: 0 };
      return { totalPrice: answer, currency: "TRY", ...flight, source: name, sourceRef };
    },
    getBookingUrl: async (fare) => fare.sourceRef.searchUrl,
    close: async () => {},
  });
  const providers = [provider("one"), provider("two")];

  beforeAll(async () => {
    server = await startTestServer({}, providers);
    ayse = await server.browser().signUpVerified(server, "ayse@example.com");
    bora = await server.browser().signUpVerified(server, "bora@example.com");
  });
  afterAll(() => server.stop());
  beforeEach(async () => {
    Object.assign(answers, { one: 5000, two: 4800.5 });
    await server.db.delete(alerts);
    await server.db.delete(priceQueries);
  });

  type Browser = typeof ayse;
  const load = async (browser: Browser, id: string): Promise<Alert> => (await browser.get(`/api/alerts/${id}`)).json();
  const checked = (browser: Browser, id: string) =>
    vi.waitFor(async () => {
      const alert = await load(browser, id);
      expect(alert.lastCheckedAt).not.toBeNull();
      return alert;
    });
  /** Creates an alert and waits for its first price. */
  const create = async (browser: Browser, change: Partial<AlertInput> = {}) => {
    const response = await browser.post("/api/alerts", { ...alertInput, ...change });
    expect(response.statusCode).toBe(201);
    return checked(browser, response.json().id);
  };
  const checkAgain = async (id: string) => {
    const [alert] = await server.db.select().from(alerts).where(eq(alerts.id, id));
    await checkQuery({ db: server.db, providers, minDropPercent: 2 }, alert!.queryId);
  };
  const setDeparture = async (id: string, departDate: string) => {
    const [alert] = await server.db.select().from(alerts).where(eq(alerts.id, id));
    await server.db.update(priceQueries).set({ departDate }).where(eq(priceQueries.id, alert!.queryId));
  };

  it("needs a session everywhere", async () => {
    const { id } = await create(ayse);
    const stranger = server.browser();
    const responses = [
      await stranger.get("/api/airports?q=ist"),
      await stranger.get("/api/alerts"),
      await stranger.post("/api/alerts", alertInput),
      await stranger.get(`/api/alerts/${id}`),
      await stranger.patch(`/api/alerts/${id}`, { status: "paused" }),
      await stranger.delete(`/api/alerts/${id}`),
      await stranger.get(`/api/alerts/${id}/history`),
      await stranger.get(`/api/alerts/${id}/notifications`),
    ];
    for (const response of responses) expect([response.statusCode, response.json()]).toEqual([401, { error: "unauthorized" }]);
  });

  it("finds airports", async () => {
    expect((await ayse.get(`/api/airports?q=${encodeURIComponent("münih")}`)).json()[0]).toMatchObject({ code: "MUC", city: "Münih" });
    for (const query of ["", "?q=", "?q=a", `?q=${"a".repeat(51)}`]) {
      const response = await ayse.get(`/api/airports${query}`);
      expect([response.statusCode, response.json()]).toEqual([400, { error: "invalid_input" }]);
    }
  });

  it("creates an alert and looks up its first price right away", async () => {
    const response = await ayse.post("/api/alerts", { ...alertInput, targetPriceTotal: 4000 });
    expect(response.json()).toMatchObject({
      origin: { code: "IST", city: "İstanbul" },
      destination: { code: "BER", city: "Berlin" },
      targetPriceTotal: 4000,
      status: "active",
      startPrice: null,
      latestFare: null,
      lastCheckedAt: null,
      lastStatus: null,
    });

    const alert = await checked(ayse, response.json().id);
    expect(alert).toMatchObject({ startPrice: 4800.5, lastStatus: "ok" });
    expect(alert.latestFare).toEqual({
      totalPrice: 4800.5,
      source: "two",
      airline: "AJet",
      flightNumbers: ["VF57"],
      legs: [testLeg],
      transfers: 0,
      observedAt: alert.lastCheckedAt,
      url: "https://two.example/search",
    });
  });

  it.each([
    [{ origin: "QQQ" }, "unknown_airport"],
    [{ origin: "ISTA", destination: "SAW" }, "same_place"],
    [{ departDate: inDays(-1) }, "departure_in_past"],
    [{ returnDate: inDays(59) }, "return_before_departure"],
    [{ adults: 10 }, "invalid_input"],
    [{ departDate: undefined }, "invalid_input"],
  ])("refuses %j with %s", async (change, error) => {
    const response = await ayse.post("/api/alerts", { ...alertInput, ...change });
    expect([response.statusCode, response.json()]).toEqual([400, { error }]);
    expect((await ayse.get("/api/alerts")).json()).toEqual([]);
  });

  it("hides alerts from other users", async () => {
    const alert = await create(ayse);
    const url = `/api/alerts/${alert.id}`;
    const responses = [
      await bora.get(url),
      await bora.patch(url, { status: "paused" }),
      await bora.patch(url, { destination: "MUC" }),
      await bora.delete(url),
      await bora.get(`${url}/history`),
      await bora.get(`${url}/notifications`),
    ];
    for (const response of responses) expect([response.statusCode, response.json()]).toEqual([404, { error: "not_found" }]);
    expect((await bora.get("/api/alerts")).json()).toEqual([]);
    expect(await load(ayse, alert.id)).toEqual(alert);
  });

  it("answers 404 for ids that are not ids", async () => {
    expect((await ayse.get("/api/alerts/1")).statusCode).toBe(404);
    expect((await ayse.delete("/api/alerts/1'--")).statusCode).toBe(404);
  });

  it("shares one search between equal alerts, whoever owns them", async () => {
    await Promise.all([create(ayse), create(ayse, { targetPriceTotal: 3000 }), create(bora)]);
    expect(await server.db.$count(priceQueries)).toBe(1);

    for (const change of [{ adults: 1 }, { directOnly: true }, { withBag: true }, { returnDate: inDays(70) }, { departDate: inDays(61) }, { origin: "ISTA" }]) {
      await create(bora, change);
    }
    expect(await server.db.$count(priceQueries)).toBe(7);
  });

  it("shows only prices found after the alert was created", async () => {
    const first = await create(ayse);
    answers.two = 4500;
    const response = await bora.post("/api/alerts", alertInput);
    expect(response.json()).toMatchObject({ startPrice: null, latestFare: null, lastCheckedAt: null, lastStatus: null });
    const second = await checked(bora, response.json().id);
    expect(second).toMatchObject({ startPrice: 4500, latestFare: { totalPrice: 4500 } });
    expect((await bora.get(`/api/alerts/${second.id}/history`)).json()).toHaveLength(1);

    expect(await load(ayse, first.id)).toMatchObject({ startPrice: 4800.5, latestFare: { totalPrice: 4500 } });
    const history = (await ayse.get(`/api/alerts/${first.id}/history`)).json();
    expect(history).toMatchObject([
      { totalPrice: 4800.5, source: "two" },
      { totalPrice: 4500, source: "two" },
    ]);
  });

  it("tells of a first price that is already at the target, and shows that until the search changes", async () => {
    server.emails.length = 0;
    const endpoint = "https://web.push.apple.com/ayse";
    await ayse.post("/api/me/push", { endpoint, keys: { p256dh: "B".repeat(87), auth: "a".repeat(22) }, welcome: false });
    const { id } = await create(ayse, { targetPriceTotal: 6000 });
    const url = `/api/alerts/${id}/notifications`;
    const news = { type: "TARGET_REACHED", priceTotal: 4800.5, previousPrice: null, source: "two" };
    const sent = { ...news, sentAt: expect.any(String), channels: ["email", "push"] };
    await vi.waitFor(async () => expect((await ayse.get(url)).json()).toEqual([sent]));
    expect(server.emails.map(({ to }) => to)).toEqual(["ayse@example.com"]);
    expect(server.push.messages.map(({ message }) => message.path)).toEqual([`/alarm/${id}`]);
    await ayse.delete("/api/me/push", { endpoint });

    await ayse.patch(`/api/alerts/${id}`, { departDate: inDays(61), targetPriceTotal: null });
    expect((await ayse.get(url)).json()).toEqual([]);
  });

  it("keeps the last price when a later check finds nothing or fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { id, latestFare } = await create(ayse);
    Object.assign(answers, { one: null, two: null });
    await checkAgain(id);
    expect(await load(ayse, id)).toMatchObject({ lastStatus: "no_flights", latestFare });

    answers.two = new Error("down");
    await checkAgain(id);
    expect(await load(ayse, id)).toMatchObject({ lastStatus: "error", latestFare });
  });

  it("waits for every provider before it sets the start price", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    answers.two = new Error("down");
    const alert = await create(ayse);
    expect(alert).toMatchObject({ lastStatus: "ok", startPrice: null, latestFare: { totalPrice: 5000, source: "one" } });

    answers.two = 4800;
    await checkAgain(alert.id);
    expect((await load(ayse, alert.id)).startPrice).toBe(4800);
  });

  it("does not take the start price from a check that began before the alert", async () => {
    const { id } = await create(ayse);
    const [first] = await server.db.select().from(alerts).where(eq(alerts.id, id));
    const slow: FlightPriceProvider = {
      ...providers[0]!,
      findCheapest: async (query) => {
        await server.db.insert(alerts).values({ userId: first!.userId, queryId: first!.queryId, createdAt: new Date(Date.now() + 1) });
        return providers[0]!.findCheapest(query);
      },
    };
    await checkQuery({ db: server.db, providers: [slow], minDropPercent: 2 }, first!.queryId);

    const [newest]: Alert[] = (await ayse.get("/api/alerts")).json();
    expect(newest).toMatchObject({ startPrice: null, latestFare: null, lastCheckedAt: null });
  });

  it("changes nothing when the form is saved as it was", async () => {
    const alert = await create(ayse, { targetPriceTotal: 4000 });
    const response = await ayse.patch(`/api/alerts/${alert.id}`, { ...alertInput, targetPriceTotal: 4000 });
    expect(response.json()).toEqual(alert);
  });

  it("keeps prices when only the target changes, but starts the notification rules over", async () => {
    const alert = await create(ayse, { targetPriceTotal: 4000 });
    const now = new Date();
    await server.db.update(alerts).set({ referencePrice: 3900, referenceSetAt: now, lastTargetNotifiedAt: now });

    const response = await ayse.patch(`/api/alerts/${alert.id}`, { targetPriceTotal: null });
    expect(response.json()).toEqual({ ...alert, targetPriceTotal: null });
    const [row] = await server.db.select().from(alerts);
    expect(row).toMatchObject({ referencePrice: null, referenceSetAt: null, lastTargetNotifiedAt: null });
  });

  it("creates an alert for an app that does not know the bag yet, and pausing keeps the bag", async () => {
    const old = await ayse.post("/api/alerts", { ...alertInput, withBag: undefined });
    expect([old.statusCode, old.json().withBag]).toEqual([201, false]);
    const { id } = await create(ayse, { withBag: true });
    expect((await ayse.patch(`/api/alerts/${id}`, { status: "paused" })).json()).toMatchObject({ withBag: true, startPrice: 4800.5 });
  });

  it("starts over when the search changes", async () => {
    const alert = await create(ayse, { targetPriceTotal: 4000 });
    answers.two = 3000;
    const response = await ayse.patch(`/api/alerts/${alert.id}`, { destination: "MUC" });
    expect(response.json()).toMatchObject({ destination: { code: "MUC" }, targetPriceTotal: 4000, startPrice: null, latestFare: null });
    expect(response.json().createdAt > alert.createdAt).toBe(true);

    expect(await checked(ayse, alert.id)).toMatchObject({ startPrice: 3000 });
    expect((await ayse.get(`/api/alerts/${alert.id}/history`)).json()).toHaveLength(1);

    const withBag = await ayse.patch(`/api/alerts/${alert.id}`, { withBag: true });
    expect(withBag.json()).toMatchObject({ withBag: true, startPrice: null, latestFare: null });
  });

  it("checks changes together with the stored alert", async () => {
    const { id } = await create(ayse, { returnDate: inDays(65) });
    const url = `/api/alerts/${id}`;
    expect((await ayse.patch(url, { departDate: inDays(66) })).json()).toEqual({ error: "return_before_departure" });
    expect((await ayse.patch(url, { origin: "BER" })).json()).toEqual({ error: "same_place" });
    expect((await ayse.patch(url, { status: "expired" })).json()).toEqual({ error: "invalid_input" });
    expect((await ayse.patch(url, { departDate: inDays(66), returnDate: null })).statusCode).toBe(200);
  });

  it("applies a change that waited for another one", async () => {
    const { id } = await create(ayse);
    const { id: otherId } = await create(ayse, { destination: "MUC" });
    const [other] = await server.db.select().from(alerts).where(eq(alerts.id, otherId));

    const response = await server.db.transaction(async (tx) => {
      await tx.update(alerts).set({ queryId: other!.queryId }).where(eq(alerts.id, id));
      const waiting = ayse.patch(`/api/alerts/${id}`, { targetPriceTotal: 100 });
      await vi.waitFor(async () => {
        const { rows } = await server.db.execute(sql`select 1 from pg_locks where not granted`);
        expect(rows).not.toHaveLength(0);
      });
      return { waiting };
    });
    expect((await response.waiting).json()).toMatchObject({ destination: { code: "MUC" }, targetPriceTotal: 100 });
  });

  it("looks at the days around the trip when the dates are flexible", async () => {
    const { id, nearbyDates } = await create(ayse, { flexibleDates: true });
    expect(nearbyDates).toHaveLength(6);
    await vi.waitFor(async () =>
      expect((await load(ayse, id)).nearbyDates?.map(({ status }) => status)).toEqual(Array(6).fill("found")),
    );
    expect(await server.db.$count(priceQueries)).toBe(7);

    const response = await ayse.patch(`/api/alerts/${id}`, { flexibleDates: false });
    expect(response.json()).toMatchObject({ flexibleDates: false, nearbyDates: null, startPrice: 4800.5 });
  });

  it("begins with nearby days when an old alert becomes flexible", async () => {
    const { id, createdAt } = await create(ayse);
    answers.two = 3000;
    const response = await ayse.patch(`/api/alerts/${id}`, { flexibleDates: true });
    expect(response.json()).toMatchObject({ createdAt, startPrice: 4800.5, nearbyDates: Array(6).fill({ status: "searching" }) });
    await vi.waitFor(async () =>
      expect((await load(ayse, id)).nearbyDates?.map(({ fare }) => fare?.totalPrice)).toEqual(Array(6).fill(3000)),
    );
  });

  it("pauses and resumes", async () => {
    const { id } = await create(ayse);
    expect((await ayse.patch(`/api/alerts/${id}`, { status: "paused" })).json().status).toBe("paused");
    expect((await ayse.patch(`/api/alerts/${id}`, { targetPriceTotal: 100 })).json().status).toBe("paused");
    expect((await ayse.patch(`/api/alerts/${id}`, { status: "active" })).json().status).toBe("active");
  });

  it.each(["active", "paused", "expired"] as const)("expires after the departure day until it gets a new date (stored as %s)", async (status) => {
    const { id } = await create(ayse);
    await setDeparture(id, inDays(0));
    expect((await load(ayse, id)).status).toBe("active");
    await server.db.update(alerts).set({ status });
    await setDeparture(id, inDays(-1));
    expect((await load(ayse, id)).status).toBe("expired");

    expect((await ayse.patch(`/api/alerts/${id}`, { status: "active" })).json()).toEqual({ error: "departure_in_past" });
    expect((await ayse.patch(`/api/alerts/${id}`, { departDate: inDays(5) })).json().status).toBe("active");
  });

  it("deletes", async () => {
    const { id } = await create(ayse);
    expect((await ayse.delete(`/api/alerts/${id}`)).statusCode).toBe(204);
    expect((await ayse.delete(`/api/alerts/${id}`)).statusCode).toBe(404);
    expect((await ayse.get("/api/alerts")).json()).toEqual([]);
  });

  it("lists the newest first", async () => {
    const older = await create(ayse);
    const newer = await create(ayse, { destination: "MUC" });
    const list: Alert[] = (await ayse.get("/api/alerts")).json();
    expect(list).toEqual([newer, older]);
  });
});

describeWithDb("the limit on saving alerts", () => {
  let server: TestServer;
  beforeAll(async () => {
    server = await startTestServer({}, [], 3);
  });
  afterAll(() => server.stop());

  it("counts new and changed alerts of a user together, and nothing else", async () => {
    const ayse = await server.browser().signUpVerified(server, "ayse@example.com");
    const { id } = (await ayse.post("/api/alerts", alertInput)).json();
    expect((await ayse.patch(`/api/alerts/${id}`, { flexibleDates: true })).statusCode).toBe(200);
    expect((await ayse.post("/api/alerts", alertInput)).statusCode).toBe(201);

    for (const refused of [
      await ayse.post("/api/alerts", alertInput),
      await ayse.patch(`/api/alerts/${id}`, { adults: 3 }),
    ]) {
      expect([refused.statusCode, refused.json()]).toEqual([429, { error: "too_many_requests" }]);
      expect(Number(refused.headers["x-retry-after"])).toBeGreaterThan(3500);
    }
    expect((await ayse.get("/api/alerts")).json()).toHaveLength(2);
    expect((await ayse.delete(`/api/alerts/${id}`)).statusCode).toBe(204);

    const bora = await server.browser().signUpVerified(server, "bora@example.com");
    expect((await bora.post("/api/alerts", alertInput)).statusCode).toBe(201);
  });
});
