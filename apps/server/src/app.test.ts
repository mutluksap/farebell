import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { buildApp } from "./app.ts";

const db = { execute: vi.fn().mockResolvedValue({ rows: [] }) };

describe("GET /api/health", () => {
  it("returns 200 when the database answers", async () => {
    const response = await buildApp({ db }).inject("/api/health");
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: "ok" });
  });

  it("returns 503 without details when the database is down", async () => {
    db.execute.mockRejectedValueOnce(new Error("connect ECONNREFUSED 10.0.0.1"));
    const response = await buildApp({ db }).inject("/api/health");
    expect(response.statusCode).toBe(503);
    expect(response.json()).toEqual({ status: "error" });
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
    const response = await buildApp({ db, webRoot }).inject({ url, headers: page });
    expect(response.statusCode).toBe(200);
    expect(response.body).toBe("<title>app</title>");
  });

  it.each([
    ["an unknown API path", "/api/nope", page],
    ["a missing asset", "/assets/old.js", { accept: "*/*" }],
  ])("returns 404 for %s", async (_name, url, headers) => {
    const response = await buildApp({ db, webRoot }).inject({ url, headers });
    expect(response.statusCode).toBe(404);
  });

  it("refuses to start without a web build", () => {
    expect(() => buildApp({ db, webRoot: join(webRoot, "missing") })).toThrow(/pnpm build/);
  });
});
