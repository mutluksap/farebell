import { type Airport, ISTANBUL_ALL } from "@flight-radar/shared";
import data from "./airports.json" with { type: "json" };

/** City in Turkish, its name in the source when different, and size from 0 (large) to 2 (small). */
export type AirportRow = [code: string, name: string, city: string, originalCity: string, country: string, size: number];

const MAX_RESULTS = 8;
// Letters that do not split into a base letter and a mark.
const LETTERS: Record<string, string> = { ı: "i", ß: "ss", ø: "o", ł: "l", đ: "d", æ: "ae", ə: "e" };
const countryNames = new Intl.DisplayNames(["tr"], { type: "region" });

const istanbulAll: AirportRow = [ISTANBUL_ALL, "Bütün havalimanları", "İstanbul", "Istanbul", "TR", 0];

const entries = [istanbulAll, ...(data as AirportRow[])].map(([code, name, city, originalCity, country, size]) => {
  const airport: Airport = { code, name, city, country: countryNames.of(country) ?? country };
  const words = fold([code, city, originalCity, name, airport.country].join(" ")).split(" ");
  return { airport, order: country === "TR" ? -1 : size, words, cities: [fold(city), fold(originalCity)] };
});
const byCode = new Map(entries.map(({ airport }) => [airport.code, airport]));

export const isKnownAirport = (code: string): boolean => byCode.has(code);

/** Alerts keep working if a later version of the data drops their airport. */
export const getAirport = (code: string): Airport => byCode.get(code) ?? { code, name: code, city: code, country: "" };

/**
 * Every word of the query must start a word of the airport. An exact code comes first, then an exact
 * city, then a city that starts with the query. Within each group: Türkiye first, then by size.
 */
export function searchAirports(query: string): Airport[] {
  const folded = fold(query);
  if (!folded) return [];
  const queryWords = folded.split(" ");
  return entries
    .filter(({ words }) => queryWords.every((queryWord) => words.some((word) => word.startsWith(queryWord))))
    .map((entry) => ({ ...entry, rank: rank(entry, folded) }))
    .sort((a, b) => a.rank - b.rank || a.order - b.order) // stable: keeps the order of the data
    .slice(0, MAX_RESULTS)
    .map(({ airport }) => airport);
}

function rank({ airport, cities }: (typeof entries)[number], query: string): number {
  if (airport.code.toLowerCase() === query) return 0;
  if (cities.includes(query)) return 1;
  return cities.some((city) => city.startsWith(query)) ? 2 : 3;
}

/** "İSTANBUL", "ıstanbul" and "istanbul" become the same text, as do "Zürih" and "zurih". */
function fold(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[ıßøłđæə]/g, (letter) => LETTERS[letter]!)
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}
