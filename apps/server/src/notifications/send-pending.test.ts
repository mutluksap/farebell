import { randomUUID } from "node:crypto";
import { asc, eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { alerts, emailUsage, notifications, priceQueries, priceSnapshots, user } from "../db/schema.ts";
import { APP_URL, createTestDatabase, describeWithDb, inDays, SECRET, testLeg } from "../test-server.ts";
import { type EmailMessage, EmailRefusedError, type SendEmail } from "./email.ts";
import { countEmail } from "./quota.ts";
import { sendPending } from "./send-pending.ts";

describeWithDb("sendPending", () => {
  let database: Awaited<ReturnType<typeof createTestDatabase>>;
  let mails: (EmailMessage & { key: string })[];
  let answers: (string | Error)[]; // the last one is repeated
  const env = { APP_URL, BETTER_AUTH_SECRET: SECRET, EMAIL_DAILY_LIMIT: 100, EMAIL_RESERVED_FOR_AUTH: 20 };

  beforeAll(async () => void (database = await createTestDatabase()));
  afterAll(() => database.drop());
  beforeEach(async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mails = [];
    answers = ["message-id"];
    for (const table of [user, priceQueries, emailUsage]) await database.db.delete(table);
  });
  afterEach(() => vi.restoreAllMocks());

  const sendEmail: SendEmail = async (message, key) => {
    mails.push({ ...message, key: key! });
    const answer = answers.length > 1 ? answers.shift()! : answers[0]!;
    if (answer instanceof Error) throw answer;
    return answer;
  };
  const send = (changes: Partial<typeof env> = {}) =>
    sendPending({ db: database.db, pool: database.pool, env: { ...env, ...changes }, sendEmail });

  const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000);
  const addUser = async (name: string, values: Partial<typeof user.$inferInsert> = {}) => {
    const [row] = await database.db.insert(user).values({ name, email: `${name}@example.com`, ...values }).returning();
    return row!.id;
  };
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
    const [row] = await database.db
      .insert(notifications)
      .values({
        alertId: alert.id,
        userId: alert.userId,
        type: "PRICE_DROP",
        priceTotal: 4500,
        previousPrice: 5000,
        source: "enuygun",
        bookingUrl: "https://enuygun.example/book",
        dedupeKey: randomUUID(),
        createdAt: hoursAgo(0.01),
        ...values,
      })
      .returning();
    return row!.id;
  };
  const load = async (id: string) => (await database.db.select().from(notifications).where(eq(notifications.id, id)))[0]!;
  /** The destinations in each mail. */
  const routes = () => mails.map(({ text }) => [...text.matchAll(/→ .+\((\w{3})\)$/gm)].map(([, code]) => code).join(" "));
  const states = async () => {
    const rows = await database.db.select().from(notifications).orderBy(asc(notifications.createdAt));
    return rows.map(({ status, attempts, error }) => [status, attempts, error]);
  };

  it("sends a drop once, however often it runs", async () => {
    const id = await addNews(await addAlert(await addUser("ayse")));
    expect(await send()).toEqual({ sent: 1, failed: 0, stopped: null });
    expect(await send()).toEqual({ sent: 0, failed: 0, stopped: null });

    expect(mails).toHaveLength(1);
    expect(mails[0]).toMatchObject({ to: "ayse@example.com", key: expect.any(String) });
    expect(await load(id)).toMatchObject({ status: "sent", attempts: 1, providerMessageId: "message-id", error: null });
    expect((await load(id)).sentAt).not.toBeNull();
    expect(await database.db.select().from(emailUsage)).toMatchObject([{ authCount: 0, alertCount: 1 }]);
  });

  it("tells the times of the flight with that price, not of the next one", async () => {
    const alert = await addAlert(await addUser("ayse"));
    const createdAt = hoursAgo(1);
    await addNews(alert, { createdAt });
    const other = await addAlert(alert.userId, "AMS");
    const fare = { queryId: alert.queryId, totalPrice: 4500, currency: "TRY", flightNumbers: ["VF57"], transfers: 0, sourceRef: {} };
    await database.db.insert(priceSnapshots).values([
      { ...fare, source: "enuygun", observedAt: createdAt, legs: [testLeg] },
      { ...fare, source: "kiwi", observedAt: createdAt, legs: [{ ...testLeg, departsAt: "2027-03-17T06:00" }] },
      { ...fare, queryId: other.queryId, source: "enuygun", observedAt: createdAt, legs: [{ ...testLeg, departsAt: "2027-03-17T09:00" }] },
      { ...fare, source: "enuygun", observedAt: hoursAgo(0), legs: [{ ...testLeg, departsAt: "2027-03-17T23:00" }] },
    ]);
    expect(await send()).toMatchObject({ sent: 1 });
    expect(mails[0]!.text.match(/^Gidiş.*/gm)).toEqual(["Gidiş SAW 11:35 → BER 12:40"]);
  });

  it("does not send twice when two runs overlap", async () => {
    await addNews(await addAlert(await addUser("ayse")));
    const results = await Promise.all([send(), send()]);
    expect(results.map(({ sent }) => sent).sort()).toEqual([0, 1]);
    expect(mails).toHaveLength(1);
  });

  it("puts the news of a user in one mail, apart from other users", async () => {
    const [ayse, bora] = [await addUser("ayse"), await addUser("bora")];
    await addNews(await addAlert(ayse, "BER"), { createdAt: hoursAgo(3) });
    await addNews(await addAlert(bora, "AMS"), { createdAt: hoursAgo(2) });
    await addNews(await addAlert(ayse, "FRA"), { createdAt: hoursAgo(1) });
    expect(await send()).toMatchObject({ sent: 2 });
    expect(mails.map(({ to }) => to)).toEqual(["ayse@example.com", "bora@example.com"]);
    expect(routes()).toEqual(["BER FRA", "AMS"]);
  });

  it("tells only the newest price of an alert", async () => {
    const alert = await addAlert(await addUser("ayse"));
    await addNews(alert, { priceTotal: 4800, createdAt: hoursAgo(5) });
    await addNews(alert, { priceTotal: 4600, createdAt: hoursAgo(1) });
    expect(await send()).toMatchObject({ sent: 1 });
    expect(mails[0]!.text).toContain("₺4.600");
    expect(mails[0]!.text).not.toContain("₺4.800");
    expect(await states()).toEqual([
      ["failed", 0, "newer_price"],
      ["sent", 1, null],
    ]);
  });

  it.each([
    ["the user switched mails off", { emailAlertsEnabled: false }, {}, {}, "emails_off"],
    ["the alert is paused", {}, { status: "paused" }, {}, "alert_stopped"],
    ["the alert watches another flight now", {}, { createdAt: hoursAgo(1) }, { createdAt: hoursAgo(2) }, "search_changed"],
    ["the target is lower now", {}, { targetPriceTotal: 4000 }, {}, "target_changed"],
    ["it waited for two days", {}, {}, { createdAt: hoursAgo(49) }, "too_old"],
  ] as const)("sends nothing when %s", async (_, owner, alert, news, reason) => {
    await addNews(await addAlert(await addUser("ayse", owner), "BER", alert), news);
    expect(await send()).toEqual({ sent: 0, failed: 0, stopped: null });
    expect(mails).toHaveLength(0);
    expect(await states()).toEqual([["failed", 0, reason]]);
  });

  it("goes on after a failed mail and tries it again in the next run", async () => {
    await addNews(await addAlert(await addUser("ayse"), "BER"), { createdAt: hoursAgo(2) });
    await addNews(await addAlert(await addUser("bora"), "AMS"), { createdAt: hoursAgo(1) });
    answers = [new EmailRefusedError(403, "validation_error"), "message-id"];
    expect(await send()).toEqual({ sent: 1, failed: 1, stopped: null });
    expect(await states()).toEqual([
      ["pending", 1, "validation_error"],
      ["sent", 1, null],
    ]);
    expect(vi.mocked(console.error).mock.calls.join()).not.toContain("ayse@");

    expect(await send()).toMatchObject({ sent: 1 });
    expect((await states())[0]).toEqual(["sent", 2, null]);
    // The first request was refused, so its key says nothing about the second one.
    expect(mails[2]!.key).not.toBe(mails[0]!.key);
  });

  it("repeats a mail whose answer was lost with the same key, and sends newer news apart from it", async () => {
    const ayse = await addUser("ayse");
    const stopped = await addAlert(ayse, "BER");
    await addNews(stopped, { createdAt: hoursAgo(4) });
    await addNews(await addAlert(ayse, "AMS"), { createdAt: hoursAgo(3) });
    await addNews(await addAlert(ayse, "MUC"), { createdAt: hoursAgo(2) });
    answers = [new Error("timeout"), new EmailRefusedError(429, "rate_limit_exceeded"), "message-id"];
    await send();
    // The mail did arrive, and its link was used.
    await database.db.update(alerts).set({ status: "paused" }).where(eq(alerts.id, stopped.id));
    await send();
    await addNews(await addAlert(ayse, "FRA"), { createdAt: hoursAgo(1) });
    expect(await send()).toMatchObject({ sent: 2 });

    const [first, second, third, newer] = mails;
    expect([second!.key, third!.key]).toEqual([first!.key, first!.key]);
    expect(newer!.key).not.toBe(first!.key);
    expect(routes()).toEqual(["BER AMS MUC", "AMS MUC", "AMS MUC", "FRA"]);
  });

  it("gives up a mail that may have arrived before Resend forgets its key", async () => {
    await addNews(await addAlert(await addUser("ayse")), { createdAt: hoursAgo(24), emailKey: "used", attempts: 1 });
    expect(await send()).toMatchObject({ sent: 0 });
    expect(await states()).toEqual([["failed", 1, "too_old"]]);
  });

  it("stops at its share of the daily quota and goes on the next day", async () => {
    for (const [name, code] of [["ayse", "BER"], ["bora", "AMS"], ["cem", "FRA"]] as const) {
      await addNews(await addAlert(await addUser(name), code));
    }
    const small = { EMAIL_DAILY_LIMIT: 4, EMAIL_RESERVED_FOR_AUTH: 2 };
    expect(await send(small)).toEqual({ sent: 2, failed: 0, stopped: "daily_share_used" });
    expect(await send(small)).toEqual({ sent: 0, failed: 0, stopped: "daily_share_used" });

    await database.db.update(emailUsage).set({ day: "2020-01-01" });
    expect(await send(small)).toEqual({ sent: 1, failed: 0, stopped: null });
    expect(new Set(mails.map(({ to }) => to)).size).toBe(3);
  });

  it("leaves more room when verification mails need more than their share", async () => {
    await addNews(await addAlert(await addUser("ayse")));
    for (let i = 0; i < 4; i++) await countEmail(database.db, "authCount");
    expect(await send({ EMAIL_DAILY_LIMIT: 4, EMAIL_RESERVED_FOR_AUTH: 2 })).toMatchObject({ sent: 0, stopped: "daily_share_used" });
    expect(await send({ EMAIL_DAILY_LIMIT: 5, EMAIL_RESERVED_FOR_AUTH: 2 })).toMatchObject({ sent: 1 });
  });

  it("stops when Resend says the quota is over, and sends the rest in one mail later", async () => {
    const ayse = await addUser("ayse");
    await addNews(await addAlert(ayse, "BER"), { createdAt: hoursAgo(3) });
    await addNews(await addAlert(await addUser("bora"), "AMS"), { createdAt: hoursAgo(2) });
    answers = [new EmailRefusedError(429, "daily_quota_exceeded"), "message-id"];
    expect(await send()).toEqual({ sent: 0, failed: 0, stopped: "daily_quota_exceeded" });
    expect(mails).toHaveLength(1);

    await addNews(await addAlert(ayse, "FRA"), { createdAt: hoursAgo(1) });
    expect(await send()).toMatchObject({ sent: 2 });
    expect(routes()).toEqual(["BER", "BER FRA", "AMS"]);
  });
});
