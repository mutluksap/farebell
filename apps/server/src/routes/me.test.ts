import { eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { account, alerts, session, user } from "../db/schema.ts";
import { alertInput, describeWithDb, startTestServer, type TestServer } from "../test-server.ts";

describeWithDb("/api/me", () => {
  let server: TestServer;
  beforeAll(async () => {
    server = await startTestServer();
  });
  afterAll(() => server.stop());

  const signedUp = async (email: string) => {
    const browser = server.browser();
    await browser.signUp(email);
    const { id } = await browser.user();
    return { browser, id: id as string };
  };

  it("needs a session", async () => {
    const browser = server.browser();
    const responses = [
      await browser.get("/api/me/notifications"),
      await browser.patch("/api/me/notifications", { emailAlertsEnabled: false }),
      await browser.delete("/api/me"),
    ];
    for (const response of responses) expect([response.statusCode, response.json()]).toEqual([401, { error: "unauthorized" }]);
  });

  it("turns alert emails off for this user only", async () => {
    const { browser } = await signedUp("settings@example.com");
    const { browser: other } = await signedUp("other@example.com");

    expect((await browser.get("/api/me/notifications")).json()).toEqual({ emailAlertsEnabled: true });
    expect((await browser.patch("/api/me/notifications", { emailAlertsEnabled: false })).statusCode).toBe(200);
    expect((await browser.get("/api/me/notifications")).json()).toEqual({ emailAlertsEnabled: false });
    expect((await other.get("/api/me/notifications")).json()).toEqual({ emailAlertsEnabled: true });
  });

  it("does not let a session guess the password without end", async () => {
    const { browser, id } = await signedUp("guessed@example.com");
    for (let i = 0; i < 10; i++) expect((await browser.delete("/api/me", { password: `wrong-guess-${i}` })).statusCode).toBe(400);
    expect((await browser.delete("/api/me", { password: "correct-horse" })).statusCode).toBe(429);
    expect(await server.db.$count(user, eq(user.id, id))).toBe(1);
  });

  it("refuses invalid settings and changes nothing else", async () => {
    const { browser } = await signedUp("invalid@example.com");
    expect((await browser.patch("/api/me/notifications", { emailAlertsEnabled: "no" })).json()).toEqual({ error: "invalid_input" });
    await browser.patch("/api/me/notifications", { emailAlertsEnabled: true, emailVerified: true });
    expect((await browser.user()).emailVerified).toBe(false);
  });

  it("refuses changes started by another site", async () => {
    const { browser } = await signedUp("origin@example.com");
    for (const headers of [{ origin: "https://evil.example" }, {}]) {
      browser.headers = headers as Record<string, string>;
      const response = await browser.delete("/api/me", { password: "correct-horse" });
      expect([response.statusCode, response.json()]).toEqual([403, { error: "forbidden" }]);
    }
  });

  it("deletes the account and everything that belongs to it, only with the right password", async () => {
    const { browser, id } = await signedUp("delete@example.com");
    await browser.verify(server.emailedLink("delete@example.com"));
    expect((await browser.post("/api/alerts", alertInput)).statusCode).toBe(201);
    expect((await browser.delete("/api/me")).json()).toEqual({ error: "password_required" });
    expect((await browser.delete("/api/me", { password: "wrong-password" })).json()).toEqual({ error: "invalid_password" });
    expect(await browser.user()).toMatchObject({ id });

    expect((await browser.delete("/api/me", { password: "correct-horse" })).statusCode).toBe(204);
    expect(await browser.user()).toBeNull();
    expect(await server.db.$count(user, eq(user.id, id))).toBe(0);
    expect(await server.db.$count(account, eq(account.userId, id))).toBe(0);
    expect(await server.db.$count(session, eq(session.userId, id))).toBe(0);
    expect(await server.db.$count(alerts, eq(alerts.userId, id))).toBe(0);
    expect((await server.browser().signIn("delete@example.com")).statusCode).toBe(401);
  });

  it("asks users without a password to sign in again when the session is old", async () => {
    const { browser, id } = await signedUp("google-only@example.com");
    await server.db.update(account).set({ providerId: "google", password: null }).where(eq(account.userId, id));

    const twoDaysAgo = new Date(Date.now() - 48 * 60 * 60 * 1000);
    await server.db.update(session).set({ createdAt: twoDaysAgo }).where(eq(session.userId, id));
    const refused = await browser.delete("/api/me");
    expect([refused.statusCode, refused.json()]).toEqual([403, { error: "sign_in_again" }]);

    await server.db.update(session).set({ createdAt: new Date() }).where(eq(session.userId, id));
    expect((await browser.delete("/api/me")).statusCode).toBe(204);
    expect(await server.db.$count(user, eq(user.id, id))).toBe(0);
  });

  it("does not renew the session on its own, the browser would miss the new cookie", async () => {
    const { browser, id } = await signedUp("renew@example.com");
    const almostOver = new Date(Date.now() + 60 * 60 * 1000);
    await server.db.update(session).set({ expiresAt: almostOver }).where(eq(session.userId, id));
    const expiry = async () => (await server.db.select().from(session).where(eq(session.userId, id)))[0]!.expiresAt;

    expect((await browser.get("/api/me/notifications")).statusCode).toBe(200);
    expect(await expiry()).toEqual(almostOver);
    expect((await browser.get("/api/auth/get-session")).cookies).toHaveLength(1);
    expect((await expiry()).getTime()).toBeGreaterThan(almostOver.getTime());
  });
});

describeWithDb("when the database fails", () => {
  it("hides the query from the client and its parameters from the logs", async () => {
    const server = await startTestServer();
    const lines: unknown[] = [];
    for (const level of ["error", "warn", "log"] as const) vi.spyOn(console, level).mockImplementation((...args) => void lines.push(args));
    const browser = server.browser();
    await browser.signUp("broken@example.com");
    await server.db.execute("alter table account rename to gone");
    try {
      const own = await browser.delete("/api/me");
      expect([own.statusCode, own.json()]).toEqual([500, { error: "internal_error" }]);
      const auth = await browser.get("/api/auth/list-accounts");
      expect([auth.statusCode, auth.json()]).toEqual([500, { error: "internal_error" }]);
      expect((await browser.signIn("broken@example.com")).statusCode).toBe(500);
      expect(JSON.stringify(lines)).not.toMatch(/broken@example\.com|params/);
    } finally {
      vi.restoreAllMocks();
      await server.stop();
    }
  });
});
