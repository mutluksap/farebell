import { expect, it } from "vitest";
import { redirectFor } from "./redirect.ts";

it("sends signed out visitors of private pages to sign in", () => {
  expect(redirectFor("user", false)).toBe("/giris");
  expect(redirectFor("user", true)).toBeNull();
});

it("sends signed in users away from guest pages", () => {
  expect(redirectFor("guest", true)).toBe("/");
  expect(redirectFor("guest", true, "/eposta-dogrula?token=a")).toBe("/eposta-dogrula?token=a");
  expect(redirectFor("guest", false)).toBeNull();
});
