import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { alerts, priceQueries, user } from "../db/schema.ts";
import { alertInput, createTestDatabase, describeWithDb, inDays } from "../test-server.ts";
import type { EmailMessage } from "./email.ts";
import { createWarnings } from "./warnings.ts";

describeWithDb("warnings to the owner", () => {
  let database: Awaited<ReturnType<typeof createTestDatabase>>;
  let mails: EmailMessage[];
  let keys: (string | undefined)[];
  let mailError: Error | undefined;
  let start: number;

  beforeAll(async () => {
    database = await createTestDatabase();
  });
  afterAll(() => database.drop());
  beforeEach(async () => {
    mails = [];
    keys = [];
    mailError = undefined;
    start = Date.now();
    await database.db.delete(alerts);
    await database.db.delete(priceQueries);
    await database.db.delete(user);
  });

  const create = (to: string | undefined = "owner@example.com") =>
    createWarnings({
      appUrl: "https://app.example",
      db: database.db,
      to,
      sendEmail: async (message, key) => {
        keys.push(key);
        if (mailError) throw mailError;
        mails.push(message);
        return null;
      },
    });

  const at = (hours: number) => start + hours * 60 * 60 * 1000 + 1000;

  type Query = Partial<typeof priceQueries.$inferInsert>;
  async function addAlert(query: Query = {}, status: "active" | "paused" = "active") {
    const { origin, destination, departDate, adults, directOnly } = alertInput;
    const search = { origin, destination, departDate, adults, directOnly, ...query };
    const [saved] = await database.db.insert(priceQueries).values(search).returning();
    const queryId = saved!.id;
    const email = `${queryId}@example.com`;
    const [owner] = await database.db.insert(user).values({ name: "Ayşe", email }).returning();
    await database.db.insert(alerts).values({ queryId, userId: owner!.id, status, createdAt: new Date(start) });
  }

  it("warns once a day while no price arrives", async () => {
    await addAlert();
    const warnings = create();
    await warnings.checkPrices(at(2.9));
    expect(mails).toHaveLength(0);
    await warnings.checkPrices(at(3));
    await warnings.checkPrices(at(4));
    await warnings.checkPrices(at(26));
    expect(mails).toHaveLength(1);
    expect(mails[0]).toMatchObject({ to: "owner@example.com", subject: "Fiyat kontrolü çalışmıyor" });
    await warnings.checkPrices(at(27.1));
    expect(mails).toHaveLength(2);
  });

  it.each(["error", "busy"] as const)("does not take a check that ended with %s for a price", async (lastStatus) => {
    await addAlert({ lastStatus, lastCheckedAt: new Date(at(3)) });
    await create().checkPrices(at(3.5));
    expect(mails).toHaveLength(1);
  });

  it.each(["ok", "no_flights"] as const)("stays quiet after a check that ended with %s", async (lastStatus) => {
    await addAlert({ lastStatus, lastCheckedAt: new Date(at(3)) });
    const warnings = create();
    await warnings.checkPrices(at(5));
    expect(mails).toHaveLength(0);
    await warnings.checkPrices(at(6.1));
    expect(mails).toHaveLength(1);
  });

  it("stays quiet when there is nothing to look up, and gives a resumed alert its time", async () => {
    await addAlert({ departDate: inDays(-1) });
    await addAlert({}, "paused");
    const warnings = create();
    await warnings.checkPrices(at(10));
    await database.db.update(alerts).set({ status: "active" });
    await warnings.checkPrices(at(12));
    expect(mails).toHaveLength(0);
  });

  it("does not take the first price of a new alert for a run of the job", async () => {
    await addAlert({ lastStatus: "ok", lastCheckedAt: new Date(start + 60_000) });
    const warnings = create();
    await warnings.checkPrices(at(3));
    expect(mails).toHaveLength(1);
  });

  it("tries again an hour after a warning that could not be sent, as the same mail", async () => {
    vi.spyOn(console, "error").mockReturnValueOnce();
    const warnings = create();
    start = Date.parse("2030-01-01T06:00:00Z");
    await addAlert({ departDate: inDays(60) });
    mailError = new Error("timeout");
    await warnings.checkPrices(at(4));
    mailError = undefined;
    await warnings.checkPrices(at(4.9));
    expect(keys).toEqual(["warning-prices-2030-01-01"]);
    await warnings.checkPrices(at(5));
    expect(mails).toHaveLength(1);
    expect(keys[1]).toBe(keys[0]);
  });

  it("tells about the first server error of the day, without its stack", async () => {
    const warnings = create();
    await warnings.serverError("GET /api/alerts", "TypeError: <x> is not a function\n    at secret.ts:1");
    await warnings.serverError("GET /api/me", "Error: another");
    expect(mails).toHaveLength(1);
    expect(mails[0]!.text).toContain("GET /api/alerts: TypeError: <x> is not a function");
    expect(mails[0]!.text).not.toContain("secret.ts");
    expect(mails[0]!.html).toContain("&lt;x&gt;");
  });

  it("sends nothing without an address", async () => {
    await addAlert();
    const warnings = createWarnings({ db: database.db, appUrl: "https://app.example", to: undefined, sendEmail: async () => expect.unreachable() });
    await warnings.checkPrices(at(4));
    await warnings.serverError("GET /", "Error");
  });
});
