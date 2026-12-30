import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { account, emailUsage, user } from "../db/schema.ts";
import { alertEmailsLeft, countEmail } from "../notifications/quota.ts";
import { alertInput, APP_URL, describeWithDb, startTestServer, type TestServer } from "../test-server.ts";

describeWithDb("auth", () => {
  let server: TestServer;

  beforeAll(async () => {
    server = await startTestServer();
  });
  afterAll(() => server.stop());
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const accountsOf = async (email: string) => {
    const rows = await server.db
      .select({ userId: user.id, provider: account.providerId })
      .from(user)
      .innerJoin(account, eq(account.userId, user.id))
      .where(eq(user.email, email));
    return { users: new Set(rows.map((row) => row.userId)).size, providers: rows.map((row) => row.provider).sort() };
  };

  const verified = (email: string) => server.browser().signUpVerified(server, email);

  it("signs up, stays unverified and sends a verification email", async () => {
    const browser = server.browser();
    expect((await browser.signUp("new@example.com")).statusCode).toBe(200);
    expect(await browser.user()).toMatchObject({ email: "new@example.com", emailVerified: false, emailAlertsEnabled: true });
    expect(server.emails.filter((email) => email.to === "new@example.com")).toHaveLength(1);
  });

  it("ignores attempts to sign up as verified", async () => {
    const browser = server.browser();
    await browser.post("/api/auth/sign-up/email", {
      name: "Deniz",
      email: "sneaky@example.com",
      password: "correct-horse",
      emailVerified: true,
    });
    expect((await browser.user())?.emailVerified ?? false).toBe(false);
  });

  it("keeps unverified users away from alerts until they verify their address", async () => {
    expect((await server.browser().post("/api/alerts", alertInput)).statusCode).toBe(401);

    const browser = server.browser();
    await browser.signUp("verify@example.com");
    const refused = await browser.post("/api/alerts", alertInput);
    expect([refused.statusCode, refused.json()]).toEqual([403, { error: "email_not_verified" }]);

    expect((await browser.verify(server.emailedLink("verify@example.com"))).statusCode).toBe(200);
    expect((await browser.post("/api/alerts", alertInput)).statusCode).toBe(201);
  });

  it("has no other address where a session can try passwords", async () => {
    const browser = server.browser();
    await browser.signUp("session@example.com");
    expect((await browser.post("/api/auth/verify-password", { password: "correct-horse" })).statusCode).toBe(404);
  });

  it("refuses a wrong password, a taken address and a short password", async () => {
    await server.browser().signUp("taken@example.com");
    expect((await server.browser().signIn("taken@example.com", "wrong-password")).json().code).toBe("INVALID_EMAIL_OR_PASSWORD");
    expect((await server.browser().signUp("TAKEN@example.com")).json().code).toBe("USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL");
    expect((await server.browser().signUp("short@example.com", "1234567")).json().code).toBe("PASSWORD_TOO_SHORT");
  });

  it("signs out", async () => {
    const browser = await verified("out@example.com");
    await browser.post("/api/auth/sign-out");
    expect(await browser.user()).toBeNull();
  });

  it("resets the password and closes every open session", async () => {
    const browser = await verified("reset@example.com");
    const request = { redirectTo: `${APP_URL}/sifre-sifirla` };
    const known = await browser.post("/api/auth/request-password-reset", { email: "reset@example.com", ...request });

    const opened = await server.browser().get(server.emailedLink("reset@example.com"));
    const token = new URL(opened.headers.location!).searchParams.get("token");
    const reset = await server.browser().post("/api/auth/reset-password", { newPassword: "a-new-password", token });
    expect(reset.statusCode).toBe(200);

    expect(await browser.user()).toBeNull();
    expect((await server.browser().signIn("reset@example.com")).statusCode).toBe(401);
    expect((await server.browser().signIn("reset@example.com", "a-new-password")).statusCode).toBe(200);
    expect((await server.browser().post("/api/auth/reset-password", { newPassword: "once-more-1", token })).json().code).toBe("INVALID_TOKEN");

    const unknown = await browser.post("/api/auth/request-password-reset", { email: "nobody@example.com", ...request });
    expect(unknown.json()).toEqual(known.json());
    expect(server.emails.some((email) => email.to === "nobody@example.com")).toBe(false);
  });

  it("refuses links to and requests from other sites", async () => {
    const redirect = { email: "new@example.com", redirectTo: "https://evil.example/steal" };
    expect((await server.browser().post("/api/auth/request-password-reset", redirect)).statusCode).toBe(403);

    const browser = await verified("csrf@example.com");
    browser.headers = { origin: "https://evil.example" };
    expect((await browser.post("/api/auth/sign-out")).statusCode).toBe(403);
    expect((await browser.post("/api/alerts", alertInput)).json()).toEqual({ error: "forbidden" });
  });

  it("does not verify an account that a stranger opened with someone else's address", async () => {
    const attacker = server.browser();
    await attacker.signUp("owner@example.com");
    const link = server.emailedLink("owner@example.com");
    expect(link.origin + link.pathname).toBe(`${APP_URL}/eposta-dogrula`);

    // The owner of the address, or their mail scanner, opens the link without that account's session.
    const signedInElsewhere = await verified("elsewhere@example.com");
    for (const owner of [server.browser(), signedInElsewhere]) {
      const response = await owner.verify(link);
      expect([response.statusCode, response.json().code]).toEqual([403, "INVALID_USER"]);
    }
    expect((await attacker.user()).emailVerified).toBe(false);
    expect((await signInWithGoogle({ email: "owner@example.com" })).location).toBe(`${APP_URL}/giris?error=account_not_linked`);
  });

  it("refuses a broken verification link", async () => {
    const response = await server.browser().verify(new URL(`${APP_URL}/eposta-dogrula?token=broken`));
    expect([response.statusCode, response.json().code]).toEqual([401, "INVALID_TOKEN"]);
  });

  it("answers a double click on sign-up without logging the address", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const responses = await Promise.all([1, 2, 3].map(() => server.browser().signUp("double@example.com")));
    expect(responses.filter((response) => response.statusCode === 200)).toHaveLength(1);
    expect(await accountsOf("double@example.com")).toEqual({ users: 1, providers: ["credential"] });
    expect(log).toHaveBeenCalled();
    expect(JSON.stringify(log.mock.calls)).not.toContain("double@example.com");
  });

  it("logs errors that Better Auth passes in place of a message", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { logger } = await server.auth.$context;
    logger.error(new Error("Failed query: select 1\nparams: secret") as unknown as string, { token: "secret" });
    expect(log).toHaveBeenCalledExactlyOnceWith("Better Auth: Error: Failed query: select 1");
  });

  it("only deletes accounts through /api/me", async () => {
    const browser = await verified("disabled@example.com");
    expect((await browser.post("/api/auth/delete-user")).statusCode).toBe(404);
  });

  it("only links a Google account by signing in with it", async () => {
    const browser = await verified("no-link@example.com");
    expect((await browser.post("/api/auth/link-social", { provider: "google" })).statusCode).toBe(404);
  });

  /** Runs the whole redirect flow, with only Google's token endpoint faked. */
  async function signInWithGoogle(profile: { email: string; email_verified?: boolean; sub?: string; picture?: string }) {
    const browser = server.browser();
    const start = await browser.post("/api/auth/sign-in/social", {
      provider: "google",
      callbackURL: `${APP_URL}/`,
      errorCallbackURL: `${APP_URL}/giris`,
    });
    const state = new URL(start.json().url).searchParams.get("state");

    const claims = { sub: `google-${profile.email}`, name: "Deniz", email_verified: true, ...profile };
    const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
    vi.stubGlobal("fetch", async (input: string | URL | Request) => {
      expect(String(input instanceof Request ? input.url : input)).toBe("https://oauth2.googleapis.com/token");
      const id_token = `${encode({ alg: "RS256" })}.${encode(claims)}.signature`;
      return Response.json({ access_token: "access", token_type: "Bearer", expires_in: 3600, id_token });
    });
    const callback = await browser.get(`/api/auth/callback/google?code=code&state=${state}`);
    return { browser, location: callback.headers.location };
  }

  it("creates a verified user on the first Google sign-in", async () => {
    const { browser, location } = await signInWithGoogle({ email: "google@example.com" });
    expect(location).toBe(`${APP_URL}/`);
    expect(await browser.user()).toMatchObject({ email: "google@example.com", emailVerified: true });
  });

  it("adds Google to an existing verified account instead of creating a second one", async () => {
    await verified("both@example.com");
    const { browser } = await signInWithGoogle({ email: "both@example.com" });
    expect(await browser.user()).toMatchObject({ email: "both@example.com" });
    expect(await accountsOf("both@example.com")).toEqual({ users: 1, providers: ["credential", "google"] });
  });

  it("shows the current picture of the Google account, and keeps the name chosen here", async () => {
    const picture = (name: string) => `https://lh3.googleusercontent.com/a/${name}=s96-c`;
    const email = "picture@example.com";
    await (await verified(email)).post("/api/auth/update-user", { name: "My own name" });

    const linked = await signInWithGoogle({ email, picture: picture("first") });
    expect(await linked.browser.user()).toMatchObject({ name: "My own name", image: picture("first") });
    const again = await signInWithGoogle({ email, picture: picture("second") });
    expect(await again.browser.user()).toMatchObject({ name: "My own name", image: picture("second") });

    const created = await signInWithGoogle({ email: "new-picture@example.com", picture: picture("new") });
    expect(await created.browser.user()).toMatchObject({ name: "Deniz", image: picture("new") });
  });

  it("does not let an unverified sign-up capture the real owner's Google sign-in", async () => {
    const attacker = server.browser();
    await attacker.signUp("victim@example.com", "attacker-password");

    const { browser: victim, location } = await signInWithGoogle({ email: "victim@example.com" });
    expect(location).toBe(`${APP_URL}/giris?error=account_not_linked`);
    expect(await victim.user()).toBeNull();
    expect(await accountsOf("victim@example.com")).toEqual({ users: 1, providers: ["credential"] });

    // The owner takes the address back with a password reset, which locks the attacker out.
    await victim.post("/api/auth/request-password-reset", { email: "victim@example.com", redirectTo: `${APP_URL}/sifre-sifirla` });
    const opened = await victim.get(server.emailedLink("victim@example.com"));
    const token = new URL(opened.headers.location!).searchParams.get("token");
    await victim.post("/api/auth/reset-password", { newPassword: "owner-password", token });
    expect(await attacker.user()).toBeNull();
    expect((await attacker.signIn("victim@example.com", "attacker-password")).statusCode).toBe(401);
    expect((await victim.signIn("victim@example.com", "owner-password")).statusCode).toBe(200);
  });

  it("does not trust an address that Google has not verified", async () => {
    await verified("unproven@example.com");
    const { browser, location } = await signInWithGoogle({ email: "unproven@example.com", email_verified: false });
    expect(location).toBe(`${APP_URL}/giris?error=account_not_linked`);
    expect(await browser.user()).toBeNull();
    expect(await accountsOf("unproven@example.com")).toEqual({ users: 1, providers: ["credential"] });
  });

  it("opens no account for an address that Google has not verified", async () => {
    const { browser, location } = await signInWithGoogle({ email: "stranger@example.com", email_verified: false });
    expect(new URL(location!).searchParams.get("error")).toBe("google_email_not_verified");
    expect(location).toContain(`${APP_URL}/giris?`);
    expect(await browser.user()).toBeNull();
    expect(await accountsOf("stranger@example.com")).toEqual({ users: 0, providers: [] });
    expect(server.emails.some(({ to }) => to === "stranger@example.com")).toBe(false);
  });

  it("explains a Google link that is opened again on the sign-in page", async () => {
    const answer = await server.browser().get("/api/auth/callback/google?code=code&state=used");
    expect(answer.headers.location).toMatch(`${APP_URL}/giris?error=`);
  });
});

describeWithDb("limits on account mails", () => {
  let server: TestServer;
  beforeAll(async () => {
    server = await startTestServer();
  });
  afterAll(() => server.stop());

  const sentTo = (address: string) => server.emails.filter(({ to }) => to === address).length;

  const ask = (path: string, email: unknown) => server.browser().post(`/api/auth/${path}`, { email });

  it.each(["send-verification-email", "request-password-reset"])("sends an address five mails an hour at most: %s", async (path) => {
    const email = `${path}@example.com`;
    await server.browser().signUp(email);
    for (let i = 0; i < 4; i++) expect((await ask(path, email)).statusCode).toBe(200);
    expect((await ask(path, email.toUpperCase())).statusCode).toBe(200);

    const refused = await ask(path, email);
    expect(refused.statusCode).toBe(429);
    expect(Number(refused.headers["x-retry-after"])).toBeGreaterThan(3500);
    expect(sentTo(email)).toBe(1 + 5);
    expect((await ask(path, "calm@example.com")).statusCode).toBe(200);
  });

  it("does not let a stranger use up someone's password mails without sending any", async () => {
    await server.browser().signUpVerified(server, "victim@example.com");
    for (let i = 0; i < 6; i++) {
      await ask("send-verification-email", "victim@example.com");
      await ask("sign-up/email", "victim@example.com");
    }
    expect(sentTo("victim@example.com")).toBe(1);
    expect((await ask("request-password-reset", "victim@example.com")).statusCode).toBe(200);
    expect(sentTo("victim@example.com")).toBe(2);
  });

  it("leaves a body without a usable address to Better Auth", async () => {
    for (let i = 0; i < 6; i++) expect((await ask("request-password-reset", { toString: 1, valueOf: 1 })).statusCode).toBe(400);
  });

  it("does not tell whether an address has an account", async () => {
    for (let i = 0; i < 5; i++) expect((await ask("request-password-reset", "stranger@example.com")).statusCode).toBe(200);
    expect((await ask("request-password-reset", "stranger@example.com")).statusCode).toBe(429);
    expect(sentTo("stranger@example.com")).toBe(0);
  });

  it("keeps half of the daily quota for the price mails", async () => {
    await server.browser().signUp("early@example.com");
    for (let i = 0; i < 50; i++) await countEmail(server.db, "authCount");
    expect(await alertEmailsLeft(server.db, { EMAIL_DAILY_LIMIT: 100, EMAIL_RESERVED_FOR_AUTH: 20 })).toBe(50);

    vi.spyOn(console, "error").mockReturnValue();
    const refused = await server.browser().signUp("late@example.com");
    expect([refused.statusCode, refused.json().code]).toEqual([503, "DAILY_EMAILS_USED"]);
    expect(await server.db.$count(user, eq(user.email, "late@example.com"))).toBe(0);
    expect((await server.browser().signIn("early@example.com")).statusCode).toBe(200);

    await server.db.delete(emailUsage);
    expect((await server.browser().signUp("late@example.com")).statusCode).toBe(200);
  });
});

describeWithDb("auth in production", () => {
  let server: TestServer;
  beforeAll(async () => {
    server = await startTestServer({ NODE_ENV: "production", APP_URL: "https://app.example", BETTER_AUTH_URL: "https://app.example" });
  });
  afterAll(() => server.stop());

  const from = (ip: string, forwardedFor = ip) => {
    const browser = server.browser();
    browser.headers = { origin: "https://app.example", "x-real-ip": ip, "x-forwarded-for": forwardedFor };
    return browser;
  };

  it("limits sign-in attempts per client, not for everyone at once", async () => {
    const attempt = async (ip: string, forwardedFor: string) =>
      (await from(ip, forwardedFor).signIn("nobody@example.com")).statusCode;
    for (let i = 1; i <= 10; i++) expect(await attempt("203.0.113.1", `1.1.1.${i}`)).toBe(401);
    expect(await attempt("203.0.113.1", "1.1.1.11")).toBe(429);
    expect(await attempt("203.0.113.2", "1.1.1.1")).toBe(401);
  });

  it("limits sign-ups per client for an hour", async () => {
    for (let i = 1; i <= 5; i++) expect((await from("203.0.113.3").signUp(`many${i}@example.com`)).statusCode).toBe(200);
    const refused = await from("203.0.113.3").signUp("many6@example.com");
    expect(refused.statusCode).toBe(429);
    expect(Number(refused.headers["x-retry-after"])).toBeGreaterThan(3500);
    expect((await from("203.0.113.4").signUp("many6@example.com")).statusCode).toBe(200);
  });

  it("marks session cookies as secure and out of reach of scripts", async () => {
    const browser = server.browser();
    browser.headers = { origin: "https://app.example", "x-real-ip": "203.0.113.9" };
    const response = await browser.post("/api/auth/sign-up/email", { name: "Deniz", email: "cookie@example.com", password: "correct-horse" });
    expect(response.cookies.find(({ name }) => name.endsWith("session_token"))).toMatchObject({ secure: true, httpOnly: true, sameSite: "Lax" });
  });
});
