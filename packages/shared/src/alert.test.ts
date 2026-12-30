import { expect, it } from "vitest";
import { type AlertInput, alertInputError, alertInputSchema, todayInIstanbul } from "./alert.ts";

const input: AlertInput = {
  origin: "IST",
  destination: "BER",
  departDate: "2027-03-15",
  returnDate: "2027-03-20",
  adults: 2,
  directOnly: false,
  withBag: false,
  targetPriceTotal: null,
  flexibleDates: false,
};
const today = "2027-03-15";

it("accepts a departure today, a return on the same day and one way", () => {
  expect(alertInputError(input, today)).toBeNull();
  expect(alertInputError({ ...input, returnDate: "2027-03-15" }, today)).toBeNull();
  expect(alertInputError({ ...input, returnDate: null }, today)).toBeNull();
});

it.each([
  [{ destination: "IST" }, "same_place"],
  [{ origin: "ISTA", destination: "SAW" }, "same_place"],
  [{ departDate: "2027-03-14" }, "departure_in_past"],
  [{ returnDate: "2027-03-14" }, "return_before_departure"],
])("refuses %j with %s", (change, error) => {
  expect(alertInputError({ ...input, ...change }, today)).toBe(error);
});

it.each([
  { origin: "ist" },
  { origin: "BERA" },
  { departDate: "2027-02-30" },
  { departDate: "15.03.2027" },
  { adults: 0 },
  { adults: 10 },
  { targetPriceTotal: 0 },
  { targetPriceTotal: 99.5 },
])("refuses %j in the schema", (change) => {
  expect(alertInputSchema.safeParse({ ...input, ...change }).success).toBe(false);
});

it("uses the calendar day in Türkiye", () => {
  expect(todayInIstanbul(new Date("2027-03-14T21:30:00Z"))).toBe("2027-03-15");
});
