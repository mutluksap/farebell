import { eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { account, alerts, pushDevices, session, user, userPhotos } from "../db/schema.ts";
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

  const device = (name: string, welcome = true) => ({
    endpoint: `https://web.push.apple.com/${name}`,
    keys: { p256dh: "B".repeat(87), auth: "a".repeat(22) },
    welcome,
  });
  const devicesOf = async (id: string) => {
    const rows = await server.db.select().from(pushDevices).where(eq(pushDevices.userId, id));
    return rows.map(({ endpoint }) => endpoint.split("/").at(-1)).sort();
  };

  const jpeg = (content: string) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.from(content)]);

  it("needs a session", async () => {
    const browser = server.browser();
    const responses = [
      await browser.get("/api/me/notifications"),
      await browser.patch("/api/me/notifications", { emailAlertsEnabled: false }),
      await browser.delete("/api/me"),
      await browser.post("/api/me/push", device("nobody")),
      await browser.delete("/api/me/push", { endpoint: device("nobody").endpoint }),
      await browser.put("/api/me/photo", jpeg("nobody"), "image/jpeg"),
      await browser.get("/api/me/photo"),
      await browser.delete("/api/me/photo"),
    ];
    for (const response of responses) expect([response.statusCode, response.json()]).toEqual([401, { error: "unauthorized" }]);
  });

  it("turns alert emails off for this user only", async () => {
    const { browser } = await signedUp("settings@example.com");
    const { browser: other } = await signedUp("other@example.com");

    expect((await browser.get("/api/me/notifications")).json()).toEqual({ emailAlertsEnabled: true, pushKey: "public-key" });
    expect((await browser.patch("/api/me/notifications", { emailAlertsEnabled: false })).statusCode).toBe(200);
    expect((await browser.get("/api/me/notifications")).json()).toMatchObject({ emailAlertsEnabled: false });
    expect((await other.get("/api/me/notifications")).json()).toMatchObject({ emailAlertsEnabled: true });
  });

  it("adds a device with a first notification, and takes it away again", async () => {
    const { browser, id } = await signedUp("phone@example.com");
    expect((await browser.post("/api/me/push", device("phone"))).statusCode).toBe(204);
    expect(server.push.messages.splice(0)).toMatchObject([
      { device: { endpoint: device("phone").endpoint }, message: { title: "Bildirimler açık", path: "/profil" } },
    ]);

    // The app says it again at every start, which must stay silent.
    expect((await browser.post("/api/me/push", device("phone", false))).statusCode).toBe(204);
    expect(server.push.messages).toEqual([]);
    expect(await devicesOf(id)).toEqual(["phone"]);

    const { browser: other } = await signedUp("other-phone@example.com");
    await other.delete("/api/me/push", { endpoint: device("phone").endpoint });
    expect(await devicesOf(id)).toEqual(["phone"]);
    expect((await browser.delete("/api/me/push", { endpoint: device("phone").endpoint })).statusCode).toBe(204);
    expect(await devicesOf(id)).toEqual([]);
  });

  it("keeps the newest photo of a user, and shows it to nobody else", async () => {
    const { browser, id } = await signedUp("photo@example.com");
    const { browser: other } = await signedUp("other-photo@example.com");
    expect((await browser.get("/api/me/photo")).statusCode).toBe(404);
    expect((await browser.user()).photoUpdatedAt).toBeNull();

    expect((await browser.put("/api/me/photo", jpeg("first"), "image/jpeg")).statusCode).toBe(204);
    const firstAt = (await browser.user()).photoUpdatedAt;
    expect((await browser.put("/api/me/photo", jpeg("second"), "image/jpeg")).statusCode).toBe(204);
    expect(Date.parse((await browser.user()).photoUpdatedAt)).toBeGreaterThan(Date.parse(firstAt));

    const shown = await browser.get("/api/me/photo");
    expect(shown.rawPayload).toEqual(jpeg("second"));
    expect(shown.headers).toMatchObject({ "content-type": "image/jpeg", "x-content-type-options": "nosniff" });
    expect(shown.headers["cache-control"]).toContain("private");
    expect((await other.get("/api/me/photo")).statusCode).toBe(404);

    expect((await other.delete("/api/me/photo")).statusCode).toBe(204);
    expect((await browser.get("/api/me/photo")).statusCode).toBe(200);
    expect((await browser.delete("/api/me/photo")).statusCode).toBe(204);
    expect((await browser.get("/api/me/photo")).statusCode).toBe(404);
    expect((await browser.user()).photoUpdatedAt).toBeNull();
    expect(await server.db.$count(userPhotos, eq(userPhotos.userId, id))).toBe(0);
  });

  it("takes only small JPEG files as a photo", async () => {
    const { browser } = await signedUp("wrong-photo@example.com");
    const page = Buffer.from("<script>alert(1)</script>");
    expect((await browser.put("/api/me/photo", page, "image/jpeg")).json()).toEqual({ error: "invalid_input" });
    expect((await browser.put("/api/me/photo", Buffer.from("{}"), "application/json")).json()).toEqual({ error: "invalid_input" });
    expect((await browser.put("/api/me/photo", page, "image/svg+xml")).statusCode).toBe(415);
    expect((await browser.put("/api/me/photo", jpeg("x".repeat(100 * 1024)), "image/jpeg")).statusCode).toBe(413);
    expect((await browser.get("/api/me/photo")).statusCode).toBe(404);
  });

  it("does not keep a device that the first notification does not reach", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { browser, id } = await signedUp("unreachable@example.com");
    server.push.gone.add(device("gone").endpoint);
    server.push.down.add(device("down").endpoint);
    server.push.silent.add(device("silent").endpoint);
    for (const name of ["gone", "down", "silent"]) {
      const response = await browser.post("/api/me/push", device(name));
      expect([response.statusCode, response.json()]).toEqual([502, { error: "push_failed" }]);
    }
    expect(await devicesOf(id)).toEqual([]);
  });

  it("gives a device to whoever signs in on it, and keeps ten for each user", async () => {
    const { browser: first, id: firstId } = await signedUp("first@example.com");
    const { browser: second, id: secondId } = await signedUp("second@example.com");
    await first.post("/api/me/push", device("shared", false));
    await second.post("/api/me/push", device("shared", false));
    expect([await devicesOf(firstId), await devicesOf(secondId)]).toEqual([[], ["shared"]]);
    const addedAt = async () => (await server.db.select().from(pushDevices).where(eq(pushDevices.userId, secondId)))[0]!.createdAt;
    const long = new Date("2026-01-01T00:00:00Z");
    await server.db.update(pushDevices).set({ createdAt: long }).where(eq(pushDevices.userId, secondId));
    await second.post("/api/me/push", device("shared", false));
    expect(await addedAt()).toEqual(long); // the same user, nothing new
    await first.post("/api/me/push", device("shared", false));
    await second.post("/api/me/push", device("shared", false));
    expect(Date.now() - (await addedAt()).getTime()).toBeLessThan(60_000);

    await first.post("/api/me/push", device("oldest", false));
    for (let i = 0; i < 10; i++) await first.post("/api/me/push", device(`new-${i}`, false));
    expect(await devicesOf(firstId)).toEqual(Array.from({ length: 10 }, (_, i) => `new-${i}`));
    expect(await devicesOf(secondId)).toEqual(["shared"]);
  });

  it("sends nothing to addresses outside the push services", async () => {
    const { browser, id } = await signedUp("address@example.com");
    server.push.messages.length = 0;
    const addresses = [
      "http://web.push.apple.com/a",
      "https://web.push.apple.com:8443/a",
      "https://user:pass@web.push.apple.com/a",
      "https://push.apple.com.evil.example/a",
      "https://evilpush.apple.com/a",
      "https://evil.example/#.push.apple.com",
      "https://127.0.0.1/a",
      "postgres.railway.internal",
      "https://web.push.apple.com/\u0000",
      "https://web.push.apple.com/ğ",
    ];
    for (const endpoint of addresses) {
      const response = await browser.post("/api/me/push", { ...device("x"), endpoint });
      expect([endpoint, response.statusCode]).toEqual([endpoint, 400]);
    }
    expect((await browser.post("/api/me/push", { ...device("x"), keys: { p256dh: "short", auth: "a" } })).statusCode).toBe(400);
    expect([await devicesOf(id), server.push.messages]).toEqual([[], []]);
  });

  it("forgets the devices when the password changes or the account goes", async () => {
    const { browser, id } = await signedUp("password@example.com");
    const change = (currentPassword: string, newPassword: string) =>
      browser.post("/api/auth/change-password", { currentPassword, newPassword, revokeOtherSessions: true });
    await browser.post("/api/me/push", device("mine", false));

    expect((await change("wrong-horse", "battery-staple")).statusCode).toBe(400);
    expect(await devicesOf(id)).toEqual(["mine"]);
    expect((await change("correct-horse", "battery-staple")).statusCode).toBe(200);
    expect(await devicesOf(id)).toEqual([]);

    await browser.post("/api/me/push", device("mine", false));
    await browser.post("/api/auth/request-password-reset", { email: "password@example.com", redirectTo: "/sifre-sifirla" });
    const link = await vi.waitFor(() => {
      const found = server.emailedLink("password@example.com");
      if (!found.pathname.includes("reset-password")) throw new Error("No reset mail yet");
      return found;
    });
    const token = link.pathname.split("/").at(-1);
    expect((await browser.post("/api/auth/reset-password", { newPassword: "third-password", token })).statusCode).toBe(200);
    expect(await devicesOf(id)).toEqual([]);

    await browser.signIn("password@example.com", "third-password");
    await browser.post("/api/me/push", device("mine", false));
    expect((await browser.delete("/api/me", { password: "third-password" })).statusCode).toBe(204);
    expect(await server.db.$count(pushDevices, eq(pushDevices.endpoint, device("mine").endpoint))).toBe(0);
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
    await browser.put("/api/me/photo", jpeg("gone"), "image/jpeg");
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
    expect(await server.db.$count(userPhotos, eq(userPhotos.userId, id))).toBe(0);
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
