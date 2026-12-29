import { ALERT_ERRORS, ME_ERRORS } from "@flight-radar/shared";
import { expect, it } from "vitest";
import { errorMessage } from "./errorMessage.ts";

const fallback = errorMessage(undefined);

it("translates Better Auth codes", () => {
  const error = { status: 401, data: { code: "INVALID_EMAIL_OR_PASSWORD", message: "Invalid" } };
  expect(errorMessage(error)).toBe("E-posta veya şifre yanlış.");
  expect(errorMessage({ status: 503, data: { code: "DAILY_EMAILS_USED" } })).toContain("Yarın tekrar dene");
});

it("translates every error of our own endpoints", () => {
  for (const code of [...ME_ERRORS, ...ALERT_ERRORS]) {
    expect(errorMessage({ status: 400, data: { error: code } })).not.toBe(fallback);
  }
});

it("tells how long to wait after too many attempts", () => {
  expect(errorMessage({ status: 429, data: { retryAfter: 30 } })).toContain("30 saniye");
  expect(errorMessage({ status: 429, data: { retryAfter: 3541 } })).toContain("60 dakika");
  expect(errorMessage({ status: 429, data: { retryAfter: 0 } })).toContain("Biraz sonra");
});

it("separates connection problems from unknown errors", () => {
  expect(errorMessage({ status: "FETCH_ERROR" })).toContain("Bağlantı");
  expect(errorMessage({ status: 500, data: { code: "SOMETHING_NEW" } })).toBe(fallback);
});
