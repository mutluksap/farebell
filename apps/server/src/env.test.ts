import { describe, expect, it } from "vitest";
import { loadDatabaseUrl, loadEnv, loadJobEnv } from "./env.ts";

const DATABASE_URL = "postgresql://user:hunter2@localhost:5432/app";
const required = {
  DATABASE_URL,
  APP_URL: "http://localhost:5173/",
  BETTER_AUTH_URL: "http://localhost:3000",
  BETTER_AUTH_SECRET: "x".repeat(32),
  FLIGHT_PROVIDERS: "mock",
};
const production = {
  ...required,
  NODE_ENV: "production",
  APP_URL: "https://app.example",
  BETTER_AUTH_URL: "https://app.example",
  GOOGLE_CLIENT_ID: "id",
  GOOGLE_CLIENT_SECRET: "secret",
  RESEND_API_KEY: "key",
  EMAIL_FROM: "Alarm <alarm@example.com>",
  FLIGHT_PROVIDERS: "enuygun, kiwi",
};
const jobDefaults = {
  ENUYGUN_MCP_URL: "https://ai.enuygun.com/mcp",
  KIWI_MCP_URL: "https://mcp.kiwi.com",
  PROVIDER_MIN_INTERVAL_MS: 3000,
  MAX_QUERIES_PER_RUN: 300,
  MIN_DROP_PERCENT: 2,
  EMAIL_DAILY_LIMIT: 100,
  EMAIL_RESERVED_FOR_AUTH: 20,
};

const messageOf = (run: () => unknown) => {
  try {
    run();
  } catch (error) {
    return String(error);
  }
  return "";
};

describe("loadEnv", () => {
  it("takes both VAPID keys or neither", () => {
    const keys = { VAPID_PUBLIC_KEY: "B".repeat(87), VAPID_PRIVATE_KEY: "a".repeat(43) };
    expect(loadEnv({ ...required, ...keys })).toMatchObject(keys);
    expect(messageOf(() => loadJobEnv({ ...production, VAPID_PUBLIC_KEY: keys.VAPID_PUBLIC_KEY }))).toContain("VAPID_PRIVATE_KEY");
    expect(messageOf(() => loadEnv({ ...required, VAPID_PRIVATE_KEY: keys.VAPID_PRIVATE_KEY }))).toContain("VAPID_PUBLIC_KEY");
    expect(messageOf(() => loadEnv({ ...required, ...keys, VAPID_PRIVATE_KEY: "not-a-key" }))).toContain("generate-vapid-keys");
  });

  it("applies defaults, reduces URLs to origins and treats empty values as unset", () => {
    expect(loadEnv({ ...required, PORT: "", RESEND_API_KEY: "" })).toEqual({
      ...required,
      APP_URL: "http://localhost:5173",
      NODE_ENV: "development",
      PORT: 3000,
      FLIGHT_PROVIDERS: ["mock"],
      ...jobDefaults,
    });
  });

  it.each([undefined, "", "mysql://localhost/app"])("names the variable when DATABASE_URL is %j", (value) => {
    expect(() => loadEnv({ ...required, DATABASE_URL: value })).toThrow(/DATABASE_URL/);
  });

  it("does not print rejected values", () => {
    const message = messageOf(() => loadEnv({ ...required, DATABASE_URL: "http://u:hunter2@localhost", BETTER_AUTH_SECRET: "tooshort" }));
    expect(message).toMatch(/DATABASE_URL[^]*BETTER_AUTH_SECRET|BETTER_AUTH_SECRET[^]*DATABASE_URL/);
    expect(message).not.toMatch(/hunter2|tooshort/);
  });

  it("needs Resend settings only in production", () => {
    expect(loadEnv(production).NODE_ENV).toBe("production");
    const message = messageOf(() => loadEnv({ ...required, NODE_ENV: "production" }));
    for (const key of ["RESEND_API_KEY", "EMAIL_FROM"]) expect(message).toContain(key);
  });

  it("runs without Google, but not with half of its settings", () => {
    expect(loadEnv({ ...production, GOOGLE_CLIENT_ID: "", GOOGLE_CLIENT_SECRET: "" }).NODE_ENV).toBe("production");
    expect(() => loadEnv({ ...production, GOOGLE_CLIENT_ID: "" })).toThrow("GOOGLE_CLIENT_ID");
    expect(() => loadEnv({ ...required, GOOGLE_CLIENT_ID: "id" })).toThrow("GOOGLE_CLIENT_SECRET");
  });

  it.each(["", "google", "enuygun,enuygun", "mock,enuygun"])("refuses %j as providers", (FLIGHT_PROVIDERS) => {
    expect(() => loadEnv({ ...required, FLIGHT_PROVIDERS })).toThrow("FLIGHT_PROVIDERS");
  });

  it("lets the hourly job run with only what prices and mails need", () => {
    const source = { ...production, BETTER_AUTH_URL: undefined, GOOGLE_CLIENT_ID: undefined, GOOGLE_CLIENT_SECRET: undefined };
    expect(loadJobEnv(source)).toEqual({ ...source, FLIGHT_PROVIDERS: ["enuygun", "kiwi"], ...jobDefaults });
    for (const key of ["APP_URL", "BETTER_AUTH_SECRET", "RESEND_API_KEY", "EMAIL_FROM"]) {
      expect(() => loadJobEnv({ ...source, [key]: "" })).toThrow(key);
    }
  });

  it("refuses invented prices in production", () => {
    expect(loadEnv(production).FLIGHT_PROVIDERS).toEqual(["enuygun", "kiwi"]);
    expect(() => loadEnv({ ...production, FLIGHT_PROVIDERS: "mock" })).toThrow("FLIGHT_PROVIDERS");
    expect(() => loadJobEnv({ ...production, FLIGHT_PROVIDERS: "mock" })).toThrow("FLIGHT_PROVIDERS");
  });

  it.each(["APP_URL", "BETTER_AUTH_URL"])("refuses an http %s in production", (key) => {
    expect(() => loadEnv({ ...production, [key]: "http://app.example" })).toThrow(key);
  });
});

it("lets migrations run with only the database URL", () => {
  expect(loadDatabaseUrl({ DATABASE_URL })).toBe(DATABASE_URL);
});
