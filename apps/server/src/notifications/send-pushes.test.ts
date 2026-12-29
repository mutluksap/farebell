import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { alerts, notifications, priceQueries, pushDevices, user } from "../db/schema.ts";
import { createTestDatabase, describeWithDb, fakePush, inDays } from "../test-server.ts";
import { sendPushes } from "./send-pushes.ts";

describeWithDb("sendPushes", () => {
  let database: Awaited<ReturnType<typeof createTestDatabase>>;
  let push: ReturnType<typeof fakePush>;

  beforeAll(async () => void (database = await createTestDatabase()));
  afterAll(() => database.drop());
  beforeEach(async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    push = fakePush();
    for (const table of [user, priceQueries]) await database.db.delete(table);
  });
  afterEach(() => vi.restoreAllMocks());

  const send = () => sendPushes({ db: database.db, pool: database.pool, sendPush: push.send });
  const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000);
  const addUser = async (name: string, devices: string[], devicesSince = hoursAgo(100)) => {
    const [row] = await database.db.insert(user).values({ name, email: `${name}@example.com` }).returning();
    for (const endpoint of devices) {
      const keys = { p256dh: "B".repeat(87), auth: "a".repeat(22) };
      await database.db.insert(pushDevices).values({ endpoint: urlOf(endpoint), userId: row!.id, ...keys, createdAt: devicesSince });
    }
    return row!.id;
  };
  const urlOf = (name: string) => `https://web.push.apple.com/${name}`;
  const addAlert = async (userId: string, destination = "BER", values: Partial<typeof alerts.$inferInsert> = {}) => {
    const search = { origin: "IST", destination, departDate: inDays(60), directOnly: false, adults: 1 };
    const [query] = await database.db.insert(priceQueries).values(search).returning();
    const [alert] = await database.db
      .insert(alerts)
      .values({ userId, queryId: query!.id, createdAt: hoursAgo(500), ...values })
      .returning();
    return alert!;
  };
  const addNews = async (alert: { id: string; userId: string }, values: Partial<typeof notifications.$inferInsert> = {}) => {
    const news = { type: "PRICE_DROP", priceTotal: 4500, previousPrice: 5000, source: "enuygun" } as const;
    const ids = { alertId: alert.id, userId: alert.userId, dedupeKey: randomUUID(), bookingUrl: "https://enuygun.example/book" };
    const [row] = await database.db
      .insert(notifications)
      .values({ ...news, ...ids, createdAt: hoursAgo(0.01), ...values })
      .returning();
    return row!.id;
  };
  const pushedAt = async (id: string) =>
    (await database.db.select().from(notifications).where(eq(notifications.id, id)))[0]!.pushedAt;
  const sentTo = () => push.messages.map(({ device }) => device.endpoint.split("/").at(-1)).sort();

  it("tells every device of the user once, however often it runs", async () => {
    const alert = await addAlert(await addUser("deniz", ["phone", "laptop"]));
    await addUser("someone", ["stranger"]);
    const id = await addNews(alert);

    expect(await send()).toEqual({ sent: 1, failed: 0 });
    expect(await send()).toEqual({ sent: 0, failed: 0 });
    expect(sentTo()).toEqual(["laptop", "phone"]);
    expect(push.messages[0]!.message).toEqual({
      title: "Fiyat düştü: ₺4.500",
      body: expect.stringMatching(/^İstanbul.* → Berlin.*\n.+\n%10 düştü · Enuygun, \d+ \S+ \d\d:\d\d$/),
      path: `/alarm/${alert.id}`,
      tag: alert.id,
    });
    expect(await pushedAt(id)).toBeInstanceOf(Date);
  });

  it("does not depend on what happened to the mail", async () => {
    const userId = await addUser("deniz", ["phone"]);
    await addNews(await addAlert(userId, "BER"), { status: "failed", error: "emails_off" });
    await addNews(await addAlert(userId, "LHR"), { status: "sent", type: "TARGET_REACHED" });
    expect(await send()).toEqual({ sent: 2, failed: 0 });
    expect(push.messages.map(({ message }) => message.title).sort()).toEqual(["Fiyat düştü: ₺4.500", "Hedef fiyata indi: ₺4.500"]);
  });

  it("sends only the newest news of an alert, and only while it is true", async () => {
    const userId = await addUser("deniz", ["phone"]);
    const twice = await addAlert(userId, "BER");
    await addNews(twice, { priceTotal: 4800, createdAt: hoursAgo(1) });
    await addNews(twice, { priceTotal: 4300 });
    const known = await addAlert(userId, "LHR");
    await addNews(known, { createdAt: hoursAgo(1) }); // failed before, and a newer one went out
    await addNews(known, { pushedAt: hoursAgo(0.01) });
    await addNews(await addAlert(userId, "CDG"), { createdAt: hoursAgo(4) });
    await addNews(await addAlert(userId, "FCO", { status: "paused" }));
    await addNews(await addAlert(userId, "MAD", { targetPriceTotal: 4000 }));
    await addNews(await addAlert(userId, "VIE", { createdAt: new Date() }));

    expect(await send()).toEqual({ sent: 1, failed: 0 });
    expect(push.messages.map(({ message }) => message.title)).toEqual(["Fiyat düştü: ₺4.300"]);
  });

  it("leaves out devices that came after the news", async () => {
    await addNews(await addAlert(await addUser("deniz", ["new"], new Date())), { createdAt: hoursAgo(1) });
    expect(await send()).toEqual({ sent: 0, failed: 0 });
    expect(push.messages).toEqual([]);
  });

  it("forgets a device that is gone and tries again when none was reached", async () => {
    const id = await addNews(await addAlert(await addUser("deniz", ["old", "phone"])));
    push.gone.add(urlOf("old"));
    push.down.add(urlOf("phone"));
    expect(await send()).toEqual({ sent: 0, failed: 1 });
    expect(await pushedAt(id)).toBeNull();
    expect((await database.db.select().from(pushDevices)).map(({ endpoint }) => endpoint)).toEqual([urlOf("phone")]);
    // The log names the service, never the address of the device.
    expect(vi.mocked(console.error).mock.calls).toEqual([["Push message to web.push.apple.com failed: HTTP 503"]]);

    push.down.clear();
    expect(await send()).toEqual({ sent: 1, failed: 0 });
    expect(sentTo()).toEqual(["phone"]);
  });

  it("does not repeat a message whose answer was lost", async () => {
    const id = await addNews(await addAlert(await addUser("deniz", ["phone"])));
    push.silent.add(urlOf("phone"));
    expect(await send()).toEqual({ sent: 0, failed: 1 });
    push.silent.clear();
    expect(await send()).toEqual({ sent: 0, failed: 0 });
    expect(await pushedAt(id)).toBeInstanceOf(Date);
  });

  it("does nothing without keys", async () => {
    await addNews(await addAlert(await addUser("deniz", ["phone"])));
    expect(await sendPushes({ db: database.db, pool: database.pool, sendPush: null })).toBeNull();
  });
});
