import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { buildApp as buildRealApp, loggableUrl } from "./app.ts";
import type { Auth } from "./auth/auth.ts";
import type { Db } from "./db/client.ts";

const execute = vi.fn().mockResolvedValue({ rows: [] });
const buildApp = (options: Partial<Parameters<typeof buildRealApp>[0]> = {}) =>
  buildRealApp({
    db: { execute } as unknown as Db,
    auth: {} as Auth,
    authUrl: "http://localhost:3000",
    firstChecks: { add: () => {}, addNearby: () => {} },
    secret: "secret",
    ...options,
  });

describe("GET /api/health", () => {
  it("returns 200 when the database answers", async () => {
    const response = await buildApp().inject("/api/health");
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: "ok" });
  });

  it("returns 503 without details when the database is down", async () => {
    execute.mockRejectedValueOnce(new Error("connect ECONNREFUSED 10.0.0.1"));
    const response = await buildApp().inject("/api/health");
    expect(response.statusCode).toBe(503);
    expect(response.json()).toEqual({ status: "error" });
  });
});

describe("unexpected errors", () => {
  it("are reported, but not to the visitor", async () => {
    const onServerError = vi.fn();
    const app = buildApp({ onServerError });
    app.get("/api/broken", () => Promise.reject(new Error("secret detail")));
    app.get("/api/refused", () => Promise.reject(Object.assign(new Error("bad request"), { statusCode: 400 })));

    const response = await app.inject("/api/broken?token=secret");
    expect([response.statusCode, response.json()]).toEqual([500, { error: "internal_error" }]);
    expect(onServerError).toHaveBeenCalledExactlyOnceWith("GET /api/broken", expect.stringContaining("secret detail"));

    expect((await app.inject("/api/refused")).statusCode).toBe(400);
    expect(onServerError).toHaveBeenCalledOnce();
  });
});

describe("web app", () => {
  let webRoot: string;
  const page = { accept: "text/html" };

  beforeAll(() => {
    webRoot = mkdtempSync(join(tmpdir(), "web-"));
    writeFileSync(join(webRoot, "index.html"), "<title>app</title>");
  });
  afterAll(() => rmSync(webRoot, { recursive: true }));

  it.each(["/", "/alarmlar/1"])("serves index.html for %s", async (url) => {
    const response = await buildApp({ webRoot }).inject({ url, headers: page });
    expect(response.statusCode).toBe(200);
    expect(response.body).toBe("<title>app</title>");
  });

  it.each([
    ["an unknown API path", "/api/nope", page],
    ["a missing asset", "/assets/old.js", { accept: "*/*" }],
  ])("returns 404 for %s", async (_name, url, headers) => {
    const response = await buildApp({ webRoot }).inject({ url, headers });
    expect(response.statusCode).toBe(404);
  });

  describe("at its first address", () => {
    const appUrl = "https://new.example";
    const visit = (url: string, headers: Record<string, string>) =>
      buildApp({ webRoot, appUrl }).inject({ url, headers: { host: "old.example", ...headers } });

    it.each(["/", "/alarm/1?from=mail", "//evil.example"])("sends %s to the new one", async (url) => {
      const response = await visit(url, page);
      expect(response.statusCode).toBe(302);
      expect(response.headers.location).toBe(appUrl + url);
    });

    it("still answers old mails and open pages", async () => {
      expect((await visit("/api/health", page)).statusCode).toBe(200);
      expect((await visit("/index.html", { accept: "image/png" })).statusCode).toBe(200);
    });

    it("leaves visitors of the new one alone", async () => {
      expect((await visit("/", { ...page, host: "new.example" })).statusCode).toBe(200);
    });
  });

  it("refuses to start without a web build", () => {
    expect(() => buildApp({ webRoot: join(webRoot, "missing") })).toThrow(/pnpm build/);
  });
});

describe("loggableUrl", () => {
  it.each([
    ["/api/health", "/api/health"],
    ["/api/auth/verify-email?token=secret&callbackURL=x", "/api/auth/verify-email"],
    ["/api/auth/callback/google?code=secret", "/api/auth/callback/google"],
    ["/api/auth/reset-password/secret?callbackURL=x", "/api/auth/reset-password/***"],
    ["/sifre-sifirla?token=secret", "/sifre-sifirla"],
  ])("logs %s as %s", (url, logged) => expect(loggableUrl(url)).toBe(logged));
});
