import { describe, expect, it } from "vitest";
import { loadDatabaseUrl, loadEnv } from "./env.ts";

const DATABASE_URL = "postgresql://user:hunter2@localhost:5432/app";
const required = {
  DATABASE_URL,
  APP_URL: "http://localhost:5173/",
  BETTER_AUTH_URL: "http://localhost:3000",
  BETTER_AUTH_SECRET: "x".repeat(32),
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
  it("applies defaults, reduces URLs to origins and treats empty values as unset", () => {
    expect(loadEnv({ ...required, PORT: "", RESEND_API_KEY: "" })).toEqual({
      ...required,
      APP_URL: "http://localhost:5173",
      NODE_ENV: "development",
      PORT: 3000,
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

  it("needs Google and Resend settings only in production", () => {
    expect(loadEnv(production).NODE_ENV).toBe("production");
    const message = messageOf(() => loadEnv({ ...required, NODE_ENV: "production" }));
    for (const key of ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "RESEND_API_KEY", "EMAIL_FROM"]) expect(message).toContain(key);
  });

  it("refuses invented prices in production", () => {
    expect(loadEnv({ ...required, FLIGHT_PROVIDERS: "mock" }).FLIGHT_PROVIDERS).toBe("mock");
    expect(() => loadEnv({ ...production, FLIGHT_PROVIDERS: "mock" })).toThrow("FLIGHT_PROVIDERS");
  });

  it.each(["APP_URL", "BETTER_AUTH_URL"])("refuses an http %s in production", (key) => {
    expect(() => loadEnv({ ...production, [key]: "http://app.example" })).toThrow(key);
  });
});

it("lets migrations run with only the database URL", () => {
  expect(loadDatabaseUrl({ DATABASE_URL })).toBe(DATABASE_URL);
});
