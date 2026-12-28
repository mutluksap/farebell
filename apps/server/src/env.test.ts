import { describe, expect, it } from "vitest";
import { loadEnv } from "./env.ts";

const DATABASE_URL = "postgresql://user:hunter2@localhost:5432/app";

describe("loadEnv", () => {
  it("applies defaults", () => {
    expect(loadEnv({ DATABASE_URL })).toEqual({ NODE_ENV: "development", PORT: 3000, DATABASE_URL });
  });

  it.each([undefined, "", "mysql://localhost/app"])("names the variable when DATABASE_URL is %j", (value) => {
    expect(() => loadEnv({ DATABASE_URL: value })).toThrow(/DATABASE_URL/);
  });

  it("does not print the rejected value", () => {
    let message = "";
    try {
      loadEnv({ DATABASE_URL: "http://user:hunter2@localhost" });
    } catch (error) {
      message = String(error);
    }
    expect(message).toContain("DATABASE_URL");
    expect(message).not.toContain("hunter2");
  });
});
