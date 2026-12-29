import { DrizzleQueryError } from "drizzle-orm/errors";
import { expect, it } from "vitest";
import { describeError } from "./log.ts";

it("keeps query parameters out of the logs", () => {
  const cause = Object.assign(new Error("duplicate key"), { code: "23505", detail: "Key (email)=(deniz@example.com)" });
  const error = new DrizzleQueryError('insert into "user" values ($1)', ["deniz@example.com"], cause);
  expect(describeError(error)).toBe('Query failed (23505): insert into "user" values ($1)');
  for (const copy of [new Error(error.message), error.message]) {
    expect(describeError(copy)).toContain('insert into "user"');
    expect(describeError(copy)).not.toContain("deniz@example.com");
  }
});

it("keeps the stack of other errors", () => {
  expect(describeError(new TypeError("boom"))).toMatch(/^TypeError: boom\n +at /);
});
