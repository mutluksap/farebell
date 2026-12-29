import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { alerts, priceQueries, user } from "../db/schema.ts";
import { createToken, readToken, type UnsubscribeTarget } from "../notifications/unsubscribe-token.ts";
import { describeWithDb, inDays, SECRET, startTestServer, type TestServer } from "../test-server.ts";

it("reads only tokens that it signed", () => {
  const target: UnsubscribeTarget = { kind: "alert", id: randomUUID() };
  const token = createToken(SECRET, target);
  expect(readToken(SECRET, token)).toEqual(target);
  const forged = [
    "",
    token.slice(0, -1),
    token.replace("alert", "user"),
    token.replace(target.id, randomUUID()),
    createToken("another secret", target),
  ];
  for (const text of forged) expect(readToken(SECRET, text)).toBeNull();
});

describeWithDb("/api/email/unsubscribe", () => {
  let server: TestServer;
  let userId: string;
  let ids: string[];

  beforeAll(async () => void (server = await startTestServer()));
  afterAll(() => server.stop());
  beforeEach(async () => {
    await server.db.delete(user);
    await server.db.delete(priceQueries);
    const [owner] = await server.db.insert(user).values({ name: "Ayşe", email: "ayse@example.com" }).returning();
    const [query] = await server.db
      .insert(priceQueries)
      .values({ origin: "IST", destination: "BER", departDate: inDays(60), directOnly: false, adults: 1 })
      .returning();
    userId = owner!.id;
    const alert = { userId, queryId: query!.id, createdAt: new Date() };
    ids = (await server.db.insert(alerts).values([alert, alert]).returning()).map(({ id }) => id);
  });

  const url = (kind: UnsubscribeTarget["kind"], id: string) => `/api/email/unsubscribe?token=${createToken(SECRET, { kind, id })}`;
  const statusOf = async (id: string) => (await server.db.select().from(alerts).where(eq(alerts.id, id)))[0]!.status;
  const mailsOn = async () => (await server.db.select().from(user).where(eq(user.id, userId)))[0]!.emailAlertsEnabled;

  it("only asks when the link is opened", async () => {
    const page = await server.app.inject(url("alert", ids[0]!));
    expect(page.statusCode).toBe(200);
    expect(page.headers).toMatchObject({ "content-type": "text/html; charset=utf-8", "referrer-policy": "no-referrer" });
    expect(page.body).toContain("İstanbul (IST) → Berlin (BER)");
    expect(page.body).toContain('<form method="post">');
    await server.app.inject(url("user", userId));
    expect([await statusOf(ids[0]!), await mailsOn()]).toEqual(["active", true]);
  });

  it("stops one alert and nothing else", async () => {
    const page = await server.app.inject({ method: "POST", url: url("alert", ids[0]!) });
    expect(page.statusCode).toBe(200);
    expect(page.body).toContain("Alarm durduruldu");
    expect([await statusOf(ids[0]!), await statusOf(ids[1]!), await mailsOn()]).toEqual(["paused", "active", true]);
  });

  it.each(["application/x-www-form-urlencoded", "multipart/form-data; boundary=x"])(
    "takes the one-click request of a mail program as %s",
    async (type) => {
      const request = { method: "POST", url: url("user", userId), headers: { "content-type": type } } as const;
      expect((await server.app.inject({ ...request, payload: "List-Unsubscribe=One-Click" })).statusCode).toBe(200);
      expect([await mailsOn(), await statusOf(ids[0]!)]).toEqual([false, "active"]);
    },
  );

  it("does not wake up or change an expired alert", async () => {
    await server.db.update(alerts).set({ status: "expired" });
    await server.app.inject({ method: "POST", url: url("alert", ids[0]!) });
    expect(await statusOf(ids[0]!)).toBe("expired");
  });

  it("refuses forged tokens and those of deleted alerts and users", async () => {
    const urls = [
      "/api/email/unsubscribe",
      "/api/email/unsubscribe?token=a&token=b",
      url("alert", ids[0]!).replace(ids[0]!, ids[1]!),
      url("alert", randomUUID()),
      url("user", randomUUID()),
    ];
    for (const address of urls) {
      for (const method of ["GET", "POST"] as const) {
        const page = await server.app.inject({ method, url: address });
        expect([page.statusCode, page.body.includes("Bağlantı geçersiz")]).toEqual([404, true]);
      }
    }
    expect([await statusOf(ids[0]!), await statusOf(ids[1]!)]).toEqual(["active", "active"]);
  });
});
