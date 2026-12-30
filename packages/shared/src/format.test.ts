import { expect, it, vi } from "vitest";
import type { Baggage } from "./alert.ts";
import { baggageLines, filterText, legText, priceChange, tripText } from "./format.ts";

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

it("writes the passengers and the filters of a search", () => {
  expect(filterText({ adults: 1, directOnly: false, withBag: false })).toBe("1 yolcu");
  expect(filterText({ adults: 2, directOnly: true, withBag: true })).toBe("2 yolcu · Direkt · Valizli");
});

it("writes the local times of a flight and the day it lands on", () => {
  const leg = { from: "IST", to: "BKK", departsAt: "2027-02-28T20:15", arrivesAt: "2027-03-01T09:40" };
  expect(legText({ ...leg, arrivesAt: "2027-02-28T21:20" })).toBe("IST 20:15 → BKK 21:20");
  expect(legText(leg)).toBe("IST 20:15 → BKK 09:40 (+1 gün)");
  expect(legText({ ...leg, arrivesAt: "2027-02-27T23:50" })).toMatch("(-1 gün)"); // over the date line
});

it("writes what a passenger may bring, for each direction if they differ", () => {
  const lines = (...baggage: (Baggage | undefined)[]) =>
    baggageLines(baggage.map((it) => ({ from: "SAW", to: "BER", departsAt: "", arrivesAt: "", baggage: it })));
  const none: Baggage = { checked: null, cabin: { pieces: 1, kg: 8, isHandbag: false } };
  const some: Baggage = { checked: { pieces: 1, kg: 15 }, cabin: { pieces: 1, kg: null, isHandbag: false } };
  expect(lines(none)).toEqual(["Valiz yok, 8 kg el bagajı"]);
  expect(lines(none, { ...none })).toEqual(["Valiz yok, 8 kg el bagajı"]);
  expect(lines(some, none)).toEqual(["Gidiş: 15 kg valiz, 1 el bagajı", "Dönüş: Valiz yok, 8 kg el bagajı"]);
  expect(lines({ checked: { pieces: 2, kg: 23 }, cabin: null })).toEqual(["2 × 23 kg valiz"]);
  expect(lines({ checked: { pieces: 1, kg: null }, cabin: { pieces: 1, kg: 4, isHandbag: true } })).toEqual(["1 valiz, 4 kg el çantası"]);
  expect(lines(undefined, some)).toEqual(["Dönüş: 15 kg valiz, 1 el bagajı"]);
  expect([lines(undefined, undefined), lines()]).toEqual([[], []]);
});

it("says which way the price moved", () => {
  expect(priceChange(10_000, 9_550)).toEqual({ direction: "down", text: "%4,5 düştü" });
  expect(priceChange(10_000, 10_200)?.direction).toBe("up");
  expect(priceChange(10_000, 9_999)?.direction).toBe("same");
  expect(priceChange(null, 9_999)).toBeNull();
});
