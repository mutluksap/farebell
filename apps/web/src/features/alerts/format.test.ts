import type { Alert, NearbyDate } from "@flight-radar/shared";
import { expect, it } from "vitest";
import {
  cheaperDate,
  checkMessage,
  datesAround,
  httpsUrl,
  nearbyMessage,
  searchDeadline,
  SEARCH_WINDOW_MS,
  shiftText,
  shortTripText,
} from "./format.ts";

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

it("writes the dates of a trip without the year", () => {
  expect(shortTripText({ departDate: "2027-03-17", returnDate: "2027-03-24" })).toBe("17–24 Mar");
  expect(shortTripText({ departDate: "2027-12-30", returnDate: "2028-01-05" })).toBe("30 Ara – 5 Oca");
  expect(shortTripText({ departDate: "2027-03-17", returnDate: null })).toBe("17 Mar");
  expect(shortTripText({ departDate: "2027-03-17", returnDate: "2027-03-17" })).toBe("17 Mar");
});

/** Days of March 2027 with their prices, or the reason why there is none. */
const march = (days: Record<number, number | NearbyDate["status"]>) =>
  Object.entries(days).map(([day, value]) => ({
    departDate: `2027-03-${day}`,
    returnDate: null,
    status: typeof value === "number" ? "found" : value,
    fare: typeof value === "number" ? { totalPrice: value } : null,
  })) as NearbyDate[];
const flexible = (nearbyDates: NearbyDate[], price: number | null = 5000, changes: Partial<Alert> = {}) =>
  alert({
    departDate: "2027-03-15",
    returnDate: null,
    lastCheckedAt: createdAt,
    lastStatus: "ok",
    latestFare: price === null ? null : ({ totalPrice: price, observedAt: createdAt } as Alert["latestFare"]),
    nearbyDates,
    ...changes,
  });

it("puts the chosen date between the others", () => {
  const dates = (item: Alert) => datesAround(item, created).map(({ departDate, status }) => `${departDate.slice(8)} ${status}`);
  const others = march({ 14: 4000, 16: "failed" });
  expect(dates(flexible(others))).toEqual(["14 found", "15 found", "16 failed"]);
  expect(dates(flexible(others, 5000, { lastStatus: "no_flights" }))[1]).toBe("15 no_flights");
  expect(dates(flexible(others, null, { lastStatus: "error" }))[1]).toBe("15 failed");
  expect(dates(flexible(others, null, { lastStatus: null, lastCheckedAt: null }))[1]).toBe("15 searching");
});

it("only calls another date cheaper from two percent on", () => {
  const cheaper = (item: Alert) => cheaperDate(item, created)?.departDate.slice(8);
  expect(cheaper(flexible(march({ 13: 4900, 14: 4500, 16: 4500, 17: 6000 })))).toBe("14");
  expect(cheaper(flexible(march({ 14: 4900 })))).toBe("14");
  expect(cheaper(flexible(march({ 14: 4901, 16: "failed" })))).toBeUndefined();
  expect(cheaper(flexible(march({ 14: 9000, 16: 9500 }), 5000, { lastStatus: "no_flights" }))).toBe("14");
  expect(cheaper(flexible(march({ 14: 100 }), null))).toBeUndefined(); // nothing to compare with
  expect(cheaper(alert({ nearbyDates: null }))).toBeUndefined();
});

it("does not compare with a price that is older than a day, a paused alert can have one", () => {
  const item = flexible(march({ 14: 4000, 16: 6000 }));
  const later = created + 24 * 60 * 60 * 1000 + 1;
  expect(cheaperDate(item, later - 1)?.departDate).toBe("2027-03-14");
  expect(cheaperDate(item, later)).toBeNull();
  expect(datesAround(item, later)[1]).toMatchObject({ departDate: "2027-03-15", status: "failed", fare: null });
  expect(nearbyMessage(item, later, false)).toBeNull();
});

it("says what is missing on the other dates, without calling a failed check a result", () => {
  const message = (days: Parameters<typeof march>[0], changes: Partial<Alert> = {}, isLate = false) =>
    nearbyMessage(flexible(march(days), 5000, changes), created, isLate);
  expect(message({ 14: 4000, 16: "searching" })).toBe("Yakın tarihlere bakıyoruz…");
  expect(message({ 14: 4000, 16: "searching" }, {}, true)).toBe("Eksik tarihlere bir saat içinde bakacağız.");
  expect(message({ 14: "failed", 16: 6000 })).toMatch("alamadık");
  expect(message({ 14: "searching" }, { status: "paused" })).toMatch("duraklatıldığı");
  expect(message({ 14: "failed" }, { status: "paused" })).toMatch("duraklatıldığı");
  expect(message({ 14: 6000, 16: "no_flights" })).toMatch("daha ucuz bilet yok");
  expect(message({ 14: 4000, 16: 6000 })).toBeNull();
  expect(message({ 14: "no_flights" })).toBe("Yakın tarihlerde uçuş yok.");
  expect(message({ 14: "no_flights" }, { lastStatus: "no_flights" })).toBe("Yakın tarihlerde de uçuş yok.");
  expect(message({ 14: 9000 }, { lastStatus: "no_flights" })).toBeNull();
});
