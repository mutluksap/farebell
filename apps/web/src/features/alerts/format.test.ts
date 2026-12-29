import type { Alert, NearbyDates } from "@flight-radar/shared";
import { expect, it } from "vitest";
import { checkMessage, httpsUrl, nearbyMessage, searchDeadline, SEARCH_WINDOW_MS, shiftText } from "./format.ts";

const createdAt = "2027-01-10T10:00:00.000Z";
const created = Date.parse(createdAt);
const alert = (changes: Partial<Alert> = {}) =>
  ({ status: "active", createdAt, latestFare: null, lastCheckedAt: null, lastStatus: null, ...changes }) as Alert;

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

it("tells how far another date is", () => {
  expect(shiftText({ departDate: "2027-03-01" }, { departDate: "2027-02-27" })).toBe("2 gün erken");
  expect(shiftText({ departDate: "2027-03-27" }, { departDate: "2027-03-28" })).toBe("1 gün geç"); // clocks change
});

it("explains why there is no cheaper date, without calling a failed check a result", () => {
  const nearby = (status: NearbyDates["status"], fares: object[] = []) => ({ status, fares }) as NearbyDates;
  const message = (changes: Partial<Alert>, isLate = false) => nearbyMessage(alert({ lastStatus: "ok", ...changes }), isLate);
  expect(message({ nearby: nearby("searching") })).toBe("Yakın tarihlere bakıyoruz…");
  expect(message({ nearby: nearby("searching") }, true)).toBe("Yakın tarihlere bir saat içinde bakacağız.");
  expect(message({ nearby: nearby("searching"), status: "paused" })).toMatch("duraklatıldığı");
  expect(message({ nearby: nearby("incomplete") })).toMatch("alamadık");
  expect(message({ nearby: nearby("incomplete"), status: "paused" })).toMatch("duraklatıldığı");
  expect(message({ nearby: nearby("complete") })).toMatch("daha ucuz bilet yok");
  expect(message({ nearby: nearby("complete"), lastStatus: "no_flights" })).toBe("Yakın tarihlerde de uçuş yok.");
  expect(message({ nearby: nearby("searching", [{}]) })).toBeNull();
  expect(message({ nearby: null })).toBeNull();
});
