import { addDays } from "@flight-radar/shared";
import { describe, expect, it } from "vitest";
import { addMonths, doneText, isComplete, pickDay, setRoundTrip, startDraft, weeksOf } from "./tripDates.ts";

const today = "2027-01-10";
const empty = startDraft("", "", "depart", today);
const trip = startDraft("2027-03-17", "2027-03-24", "return", today);

describe("months", () => {
  it("starts the week on Monday", () => {
    const weeks = weeksOf("2027-05"); // 1 May 2027 is a Saturday
    expect(weeks[0]).toEqual([null, null, null, null, null, "2027-05-01", "2027-05-02"]);
    expect(weeks.at(-1)).toEqual(["2027-05-31", null, null, null, null, null, null]);
    expect(weeksOf("2028-02").flat().filter(Boolean)).toHaveLength(29);
  });

  it("moves over the end of a month and a year", () => {
    expect(addDays("2027-12-31", 1)).toBe("2028-01-01");
    expect(addDays("2027-03-28", 1)).toBe("2027-03-29"); // summer time starts in Europe
    expect(addMonths("2027-01-31", 1)).toBe("2027-02-28");
    expect(addMonths("2027-01-15", -1)).toBe("2026-12-15");
    expect(addMonths("2027-12-31", 12)).toBe("2028-12-31");
  });
});

describe("choosing the days", () => {
  it("takes the departure and then the return", () => {
    const departed = pickDay(empty, "2027-03-17");
    expect(departed).toEqual({ roundTrip: true, depart: "2027-03-17", return: "", picking: "return" });
    expect(isComplete(departed)).toBe(false);
    const done = pickDay(departed, "2027-03-24");
    expect(isComplete(done)).toBe(true);
    expect(doneText(done)).toBe("Tamam, 7 gece");
    expect(pickDay(done, "2027-03-26").return).toBe("2027-03-26");
  });

  it("starts over when the return is before the departure", () => {
    expect(pickDay(trip, "2027-03-10")).toEqual({ ...trip, depart: "2027-03-10", return: "" });
  });

  it("allows a return on the same day", () => {
    expect(doneText(pickDay(trip, "2027-03-17"))).toBe("Tamam, aynı gün dönüş");
  });

  it("keeps the return while the departure moves, unless it would come first", () => {
    const departure = { ...trip, picking: "depart" as const };
    expect(pickDay(departure, "2027-03-20").return).toBe("2027-03-24");
    expect(pickDay(departure, "2027-03-25").return).toBe("");
  });

  it("drops the return of a one way trip and asks for it again", () => {
    const oneWay = setRoundTrip(trip, false);
    expect(oneWay).toEqual({ roundTrip: false, depart: "2027-03-17", return: "", picking: "depart" });
    expect(isComplete(oneWay)).toBe(true);
    expect(pickDay(oneWay, "2027-04-01")).toEqual({ ...oneWay, depart: "2027-04-01" });
    expect(doneText(setRoundTrip(oneWay, true))).toBe("Dönüş tarihini seç");
  });
});

describe("opening the calendar", () => {
  it("continues with the dates of the form", () => {
    expect(startDraft("2027-03-17", "", "depart", today).roundTrip).toBe(false);
    expect(startDraft("2027-03-17", "", "return", today)).toMatchObject({ roundTrip: true, picking: "return" });
  });

  it("asks for dates again once they are over", () => {
    expect(startDraft("2027-01-05", "2027-01-12", "return", today)).toEqual(empty);
    expect(startDraft("2027-01-05", "", "depart", today)).toEqual({ ...empty, roundTrip: false });
    expect(startDraft("2027-01-05", "", "return", today)).toEqual(empty);
  });
});
