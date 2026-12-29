import type { Alert } from "@flight-radar/shared";
import { expect, it, vi } from "vitest";
import { checkMessage, httpsUrl, priceChange, searchDeadline, SEARCH_WINDOW_MS, tripText } from "./format.ts";

const createdAt = "2027-01-10T10:00:00.000Z";
const created = Date.parse(createdAt);
const alert = (changes: Partial<Alert> = {}) =>
  ({ status: "active", createdAt, latestFare: null, lastCheckedAt: null, lastStatus: null, ...changes }) as Alert;

it("does not move a flight date in time zones behind UTC", async () => {
  vi.stubEnv("TZ", "America/New_York");
  vi.resetModules(); // the formatters read the time zone when the module loads
  const { formatDate } = await import("./format.ts");
  expect(formatDate("2027-01-01")).toBe("1 Oca 2027");
  vi.unstubAllEnvs();
});

it("writes a trip as short as possible", () => {
  expect(tripText({ departDate: "2027-03-17", returnDate: "2027-03-24" })).toBe("17–24 Mar 2027");
  // The dash has thin spaces around it here.
  expect(tripText({ departDate: "2026-12-27", returnDate: "2027-01-06" })).toMatch(/^27 Ara 2026\s–\s6 Oca 2027$/);
  expect(tripText({ departDate: "2027-03-17", returnDate: "2027-03-17" })).toBe("17 Mar 2027 · Günübirlik");
  expect(tripText({ departDate: "2027-03-17", returnDate: null })).toBe("17 Mar 2027 · Tek yön");
});

it("says which way the price moved since the start", () => {
  expect(priceChange(10_000, 9_550)).toEqual({ direction: "down", text: "%4,5 düştü" });
  expect(priceChange(10_000, 10_200)?.direction).toBe("up");
  expect(priceChange(10_000, 9_999)?.direction).toBe("same");
  expect(priceChange(null, 9_999)).toBeNull();
});

it("expects a first price only for two minutes", () => {
  expect(checkMessage(alert(), created + 1000)).toBe("Fiyat aranıyor…");
  expect(checkMessage(alert(), created + SEARCH_WINDOW_MS)).toBe("İlk fiyat kontrolü bekleniyor");
  expect(searchDeadline(alert({ status: "expired" }))).toBe(0);
  expect(searchDeadline(alert({ lastCheckedAt: createdAt, lastStatus: "no_flights" }))).toBe(0);
});

it("looks for the price of a paused alert after an edit, but promises no later check", () => {
  expect(checkMessage(alert({ status: "paused" }), created + 1000)).toBe("Fiyat aranıyor…");
  expect(checkMessage(alert({ status: "paused" }), created + SEARCH_WINDOW_MS)).toBeNull();
});

it("only links to https addresses", () => {
  expect(httpsUrl("javascript:alert(1)")).toBeNull();
  expect(httpsUrl("http://example.com")).toBeNull();
  expect(httpsUrl("https://example.com/a")).toBe("https://example.com/a");
});
