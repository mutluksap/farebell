import type { Alert, NearbyDate } from "@flight-radar/shared";
import { expect, it } from "vitest";
import {
  cheaperDate,
  checkMessage,
  datesAround,
  hasPriceComment,
  httpsUrl,
  nearbyMessage,
  priceComment,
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

/** One price a day at noon, the last one on 20 March 2027. */
const history = (...prices: number[]) =>
  prices.map((totalPrice, i) => ({
    observedAt: new Date(Date.UTC(2027, 2, 20 - prices.length + 1 + i, 9)).toISOString(),
    totalPrice,
    source: "mock",
  }));
const comment = (points: ReturnType<typeof history>) => priceComment(points.at(-1)!, points);

it("compares the price with those of the last two weeks", () => {
  const before = [5000, 5200, 6000, 5500, 5100, 5300];
  expect(comment(history(...before, 4900))).toEqual({ text: "Son 7 günde gördüğümüz en düşük fiyat.", kind: "lowest" });
  expect(comment(history(...before, 5000))).toEqual({ text: "Son 7 günde gördüğümüz en düşük fiyat.", kind: "lowest" });
  expect(comment(history(...before, 5100))).toEqual({ text: "Son 7 günde gördüğümüz en düşüğe yakın.", kind: "other" });
  expect(comment(history(...before, 5850)).text).toBe("Son 7 günde %14,5 daha ucuzunu gördük.");
  expect(comment(history(...before, 6000)).text).toBe("Son 7 günde gördüğümüz en yüksek fiyat.");
});

it("does not praise or blame the usual price", () => {
  const still = [5000, 5000, 5000, 5000, 5000];
  expect(comment(history(5000, ...still, 5000)).text).toBe("Son 7 günde belirgin bir değişim görmedik.");
  expect(comment(history(5099, ...still, 5000)).text).toBe("Son 7 günde belirgin bir değişim görmedik.");
  expect(comment(history(8000, ...still, 5000))).toEqual({ text: "Son 7 günde gördüğümüz en düşük fiyat.", kind: "other" });
  expect(comment(history(4000, ...still, 5000)).text).toBe("Son 7 günde %20 daha ucuzunu gördük.");
});

it("forgets prices from more than two weeks ago", () => {
  const twoWeeks = [6000, 6100, 6200, 6000, 6100, 6200, 6000, 6100, 6200, 6000, 6100, 6200, 6000, 5500];
  expect(comment(history(1100, ...twoWeeks)).text).toBe("Son 14 günde gördüğümüz en düşük fiyat.");
  expect(comment(history(1100, ...twoWeeks.slice(1))).text).toBe("Son 14 günde %80 daha ucuzunu gördük.");
});

it("waits for seven days with a price, however many there are on one day", () => {
  const tooEarly = { text: "Fiyat yorumu için 7 günlük kayıt gerekiyor.", kind: "too_early" };
  const points = history(6000, 5000, 5000, 5000, 5000, 4000);
  const on = (observedAt: string) => ({ ...points[0]!, observedAt });
  // The first price is from the 15th. In İstanbul a day starts at 21:00 UTC.
  expect(comment([on("2027-03-14T21:00:00.000Z"), ...points])).toEqual(tooEarly);
  expect(comment([on("2027-03-14T20:59:00.000Z"), ...points]).text).toBe("Son 7 günde gördüğümüz en düşük fiyat.");
  // Paused for some days: the first price is 13 days old, but only three days have one.
  const [first, ...rest] = history(...Array<number>(12).fill(5000), 4000);
  expect(comment([first!, ...rest.slice(-2)])).toEqual(tooEarly);
});

it("comments only on a fresh price of a flight that has not left", () => {
  const item = flexible([]);
  expect(hasPriceComment(item, created)).toBe(true);
  expect(hasPriceComment({ ...item, status: "paused" }, created)).toBe(true);
  expect(hasPriceComment({ ...item, status: "expired" }, created)).toBe(false);
  expect(hasPriceComment({ ...item, lastStatus: "no_flights" }, created)).toBe(false);
  expect(hasPriceComment(item, created + 24 * 60 * 60 * 1000 + 1)).toBe(false);
  expect(hasPriceComment(alert(), created)).toBe(false);
});
