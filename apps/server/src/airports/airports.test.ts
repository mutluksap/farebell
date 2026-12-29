import { expect, it } from "vitest";
import { getAirport, isKnownAirport, searchAirports } from "./airports.ts";

const codes = (query: string) => searchAirports(query).map((airport) => airport.code);

it.each(["İstanbul", "istanbul", "ISTANBUL", "ıstanbul", " İSTANBUL "])("offers all of İstanbul and each airport for %j", (query) => {
  expect(codes(query)).toEqual(["ISTA", "IST", "SAW"]);
  expect(searchAirports(query)[0]).toEqual({ code: "ISTA", name: "Bütün havalimanları", city: "İstanbul", country: "Türkiye" });
});

it.each([
  ["izmir", "ADB"],
  ["İzmir", "ADB"],
  ["sanliurfa", "GNY"],
  ["Şanlıurfa", "GNY"],
  ["sabiha gokcen", "SAW"],
  ["Münih", "MUC"],
  ["munich", "MUC"],
  ["dusseldorf", "DUS"],
  ["Londra", "LHR"],
  ["london heathrow", "LHR"],
  ["new york jfk", "JFK"],
  ["lodz", "LCJ"],
  ["bali", "DPS"], // not Kraków, whose airport is in Balice
  ["kars", "KSY"],
  ["trab", "TZX"], // Türkiye before the larger Trablus
])("finds %s as %s", (query, code) => {
  expect(codes(query)[0]).toBe(code);
});

it("puts an exact code before everything that starts with the same letters", () => {
  expect(codes("ist")[0]).toBe("IST");
  expect(codes("ber")[0]).toBe("BER");
});

it("finds airports by country, large ones first", () => {
  expect(searchAirports("almanya").every((airport) => airport.country === "Almanya")).toBe(true);
  expect(codes("almanya")[0]).toBe("BER");
});

it("limits the results and returns nothing for unknown or empty text", () => {
  expect(codes("a")).toHaveLength(8);
  expect(codes("yokboylebiryer")).toEqual([]);
  expect(codes("!?")).toEqual([]);
});

it("knows its own codes and survives one that is gone", () => {
  expect([isKnownAirport("ISTA"), isKnownAirport("IST"), isKnownAirport("QQQ")]).toEqual([true, true, false]);
  expect(getAirport("QQQ")).toEqual({ code: "QQQ", name: "QQQ", city: "QQQ", country: "" });
});
