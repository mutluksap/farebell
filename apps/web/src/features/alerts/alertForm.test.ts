import { expect, it } from "vitest";
import type { Alert } from "@flight-radar/shared";
import { changedFields, emptyForm, formFromAlert, parseAlertForm, parseTargetPrice } from "./alertForm.ts";

const airport = (code: string) => ({ code, city: code, name: code, country: "TR" });
const filled = { ...emptyForm, origin: airport("IST"), destination: airport("BER"), departDate: "2027-03-15" };

it("reads Turkish thousands separators instead of turning 8.000 into 8", () => {
  expect(parseTargetPrice("8.000")).toBe(8000);
  expect(parseTargetPrice("  ")).toBeNull();
  expect(parseTargetPrice("8,5")).toBeNaN();
  expect(parseTargetPrice("8.5")).toBeNaN();
});

it("sends empty return date and target as null", () => {
  expect(parseAlertForm(filled, "2027-01-01")).toEqual({
    input: {
      origin: "IST",
      destination: "BER",
      departDate: "2027-03-15",
      returnDate: null,
      adults: 1,
      directOnly: false,
      withBag: false,
      flexibleDates: false,
      targetPriceTotal: null,
    },
  });
});

it("sends only what changed in an edit", () => {
  const alert = { ...filled, returnDate: null, adults: 2, targetPriceTotal: 8000 } as unknown as Alert;
  const edited = parseAlertForm({ ...formFromAlert(alert), destination: airport("MUC"), targetPrice: "" }, "2027-01-01");
  expect("input" in edited && changedFields(alert, edited.input)).toEqual({ destination: "MUC", targetPriceTotal: null });
});

it("puts each problem next to its field", () => {
  const missing = parseAlertForm({ ...emptyForm, targetPrice: "abc" });
  expect("errors" in missing && Object.keys(missing.errors).sort()).toEqual(
    ["departDate", "destination", "origin", "targetPriceTotal"],
  );
  const same = parseAlertForm({ ...filled, destination: airport("SAW") }, "2027-01-01");
  expect("errors" in same && Object.keys(same.errors)).toEqual(["destination"]);
});
