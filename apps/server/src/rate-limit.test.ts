import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createRateLimit, MINUTE_MS } from "./rate-limit.ts";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it("allows as many uses as the limit within any window", () => {
  const use = createRateLimit(2, 10 * MINUTE_MS);
  expect(use("a")).toBe(0);
  vi.advanceTimersByTime(6 * MINUTE_MS);
  expect(use("a")).toBe(0);
  expect(use("a")).toBe(4 * 60); // until the first use is ten minutes old

  vi.advanceTimersByTime(4 * MINUTE_MS);
  expect(use("a")).toBe(0);
  expect(use("a")).toBe(6 * 60);
});

it("counts every key on its own, and refused uses not at all", () => {
  const use = createRateLimit(1, MINUTE_MS);
  expect(use("a")).toBe(0);
  for (let i = 0; i < 5; i++) expect(use("a")).toBe(60);
  expect(use("b")).toBe(0);
  vi.advanceTimersByTime(MINUTE_MS);
  expect(use("a")).toBe(0);
});
